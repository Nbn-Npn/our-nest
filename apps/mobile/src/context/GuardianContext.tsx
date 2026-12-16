import React, { createContext, useContext, useEffect, useState, useRef, useMemo, ReactNode } from 'react';
import { Linking } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import {
  CircleMember,
  CrashFeatureVector,
  DeviceLocationPing,
  EvasionEventType,
  GeofenceZone,
  MotionState,
  TamperAlertPacket,
  UserRole,
} from '../types';
import { LocationEngine } from '../core/LocationEngine';
import { MotionManager } from '../core/MotionManager';
import { AntiTamperManager } from '../core/AntiTamperManager';
import { CrashDetector } from '../crash/CrashDetector';
import { TelemetryClient } from '../telemetry/TelemetryClient';
import { EmergencyVoiceOverride } from '../emergency/EmergencyVoiceOverride';
import { WebRTCManager } from '../emergency/WebRTCManager';
import { ApiService } from '../core/api';
import { TravelTrackingService } from '../core/TravelTrackingService';
import {
  FirebaseService,
  auth,
  CloudAlert,
  CloudTimelineEvent,
  CloudChatMessage,
  UserCircleItem,
} from '../core/firebase';

export interface UserProfile {
  name: string;
  phone: string;
  email: string;
  role: string;
  avatarColor: string;
  initial: string;
  statusText: string;
  avatar_url?: string;
  birthday?: string;
}

export interface AppSettings {
  crashDetection: boolean;
  emergencyAlerts: boolean;
  notifyPlaces: boolean;
  notifyBattery: boolean;
  notifyDriving: boolean;
  notifySOS: boolean;
}

export interface GhostModeSettings {
  enabled: boolean;
  duration: '2h' | '8h' | 'tomorrow' | 'always';
  diameterMeters: number; // e.g. 1000m
}

export interface LiveDrivingTrip {
  isActive: boolean;
  startTime: number;
  startLat: number;
  startLng: number;
  lastLat: number;
  lastLng: number;
  lastSpeedMps: number;
  lastTimestamp: number;
  distanceMeters: number;
  topSpeedMps: number;
  speedReadings: number[];
  rapidAccelEvents: number;
  hardBrakingEvents: number;
  phoneUsageEvents: number;
}

export interface GuardianContextValue {
  // Device & User Info
  deviceId: string;
  circleId: string;
  circleName: string;
  userRole: UserRole;
  currentMotionState: MotionState;
  currentLocation: DeviceLocationPing | null;
  telemetryLatencyMs: number;

  // Real-Time Driving Telematics
  latestTrip: any | null;
  activeTrip: LiveDrivingTrip | null;
  simulateDrivingTest: () => Promise<void>;

  // Multi-Circle Management
  userCircles: UserCircleItem[];
  switchCircle: (newCircleId: string, newCircleName: string) => Promise<void>;
  createCircle: (name: string) => Promise<{ circleId: string; inviteCode: string; name: string }>;
  joinCircle: (inviteCode: string) => Promise<{ circleId: string; name: string; inviteCode: string }>;
  updateCircleName: (newName: string) => Promise<void>;
  deleteCurrentCircle: () => Promise<void>;

  // Cloud Alerts
  alerts: CloudAlert[];
  dismissAlert: (alertId: string) => void;
  publishAlert: (alert: Omit<CloudAlert, 'id'>) => Promise<void>;

  // Real-time Chat
  messages: CloudChatMessage[];
  sendMessage: (text: string, imageUrl?: string) => Promise<void>;

  // Travel Timeline
  logTimelineEvent: (
    type: 'walked' | 'arrived' | 'drove' | 'departed' | 'battery_low' | 'sos',
    title: string,
    description: string
  ) => Promise<void>;

  // User Profile & Settings
  userProfile: UserProfile;
  updateUserProfile: (profile: Partial<UserProfile>) => Promise<void>;
  settings: AppSettings;
  updateSettings: (key: keyof AppSettings, val: boolean) => Promise<void>;
  locationPermission: 'granted' | 'denied' | 'undetermined';
  requestLocationPermission: () => Promise<boolean>;
  openAppSettings: () => void;

  // Ghost Mode Location Obfuscation
  ghostMode: GhostModeSettings;
  setGhostMode: (settings: GhostModeSettings) => Promise<void>;

  // Family Circle State
  members: CircleMember[];
  geofences: GeofenceZone[];
  addGeofence: (zone: GeofenceZone) => Promise<void>;
  updateGeofence: (zone: GeofenceZone) => Promise<void>;
  toggleGeofence: (id: string) => Promise<void>;
  deleteGeofence: (id: string) => Promise<void>;

  // Emergency & Safety States
  isCrashAlarmActive: boolean;
  crashFeatures: CrashFeatureVector | null;
  isSOSActive: boolean;
  isAmbientAudioStreaming: boolean;
  activeTamperAlert: TamperAlertPacket | null;

  // Actions
  triggerSOS: () => Promise<void>;
  cancelSOS: () => Promise<void>;
  cancelCrashAlarm: () => void;
  confirmCrashSOS: () => void;
  triggerParentVoiceOverride: (targetUserId: string) => Promise<void>;
  startAmbientAudio: (targetParentId: string) => Promise<void>;
  stopAmbientAudio: () => void;
  simulateMotionChange: (state: MotionState) => void;
  simulateTamperEvent: (code: number) => void;
}

const GuardianContext = createContext<GuardianContextValue | null>(null);

const DEFAULT_MEMBERS: CircleMember[] = [
  {
    user_id: 'user-maya',
    circle_id: 'circle-family-1',
    name: 'Maya',
    email: 'maya@example.com',
    phone_number: '+15551234567',
    role: UserRole.DAUGHTER,
    status: 'ONLINE',
    avatar_initial: 'M',
    color: '#2F5FD0',
    status_text: 'At School · since 8:10',
    location_name: 'Lincoln High School',
    last_location: {
      device_id: 'user-maya',
      circle_id: 'circle-family-1',
      timestamp_epoch_ms: Date.now() - 120000,
      latitude: 28.1972,
      longitude: 84.0725,
      altitude_meters: 15,
      horizontal_accuracy_meters: 5,
      speed_mps: 0,
      heading_degrees: 0,
      battery_percentage: 88,
      motion_state: MotionState.STATIONARY,
      h3_res10_index: '8a283082a67ffff',
    },
  },
  {
    user_id: 'user-sam',
    circle_id: 'circle-family-1',
    name: 'Sam',
    email: 'sam@example.com',
    phone_number: '+15559876543',
    role: UserRole.SON,
    status: 'ONLINE',
    avatar_initial: 'S',
    color: '#F59E0B',
    status_text: 'Driving · 24 mph',
    location_name: 'Oak Street & 5th Ave',
    last_location: {
      device_id: 'user-sam',
      circle_id: 'circle-family-1',
      timestamp_epoch_ms: Date.now() - 3000,
      latitude: 28.1765,
      longitude: 84.0515,
      altitude_meters: 22,
      horizontal_accuracy_meters: 5,
      speed_mps: 10.7, // ~24 mph
      heading_degrees: 85,
      battery_percentage: 67,
      motion_state: MotionState.DRIVING,
      h3_res10_index: '8a283082a69ffff',
    },
  },
  {
    user_id: 'user-biscuit',
    circle_id: 'circle-family-1',
    name: 'Biscuit',
    email: 'biscuit@example.com',
    phone_number: '+15550000000',
    role: UserRole.PET,
    status: 'ONLINE',
    avatar_initial: 'B',
    color: '#10B981',
    status_text: 'At Lakeside Park',
    location_name: 'Lakeside Park',
    last_location: {
      device_id: 'user-biscuit',
      circle_id: 'circle-family-1',
      timestamp_epoch_ms: Date.now() - 45000,
      latitude: 28.1915,
      longitude: 84.0528,
      altitude_meters: 10,
      horizontal_accuracy_meters: 12,
      speed_mps: 1.2,
      heading_degrees: 180,
      battery_percentage: 98,
      motion_state: MotionState.WALKING,
      h3_res10_index: '8a283082a68ffff',
    },
  },
];

const DEFAULT_USER_PROFILE: UserProfile = {
  name: 'Sarah',
  phone: '+1 (555) 234-5678',
  email: 'sarah@safefamily.io',
  role: 'Mom',
  avatarColor: '#7A4CC2',
  initial: 'S',
  statusText: 'Here · Live GPS',
};

const DEFAULT_SETTINGS: AppSettings = {
  crashDetection: true,
  emergencyAlerts: true,
  notifyPlaces: true,
  notifyBattery: true,
  notifyDriving: false,
  notifySOS: true,
};

const DEFAULT_GEOFENCES: GeofenceZone[] = [
  {
    geofence_id: 'geo-home',
    circle_id: 'circle-family-1',
    name: 'Home Sanctuary',
    type: 'SAFE',
    is_active: true,
    radius_meters: 180,
    color: '#10B981',
    icon: '🏠',
    center: { latitude: 28.1882, longitude: 84.0621 },
    coordinates: [
      { latitude: 28.1872, longitude: 84.0611 },
      { latitude: 28.1892, longitude: 84.0611 },
      { latitude: 28.1892, longitude: 84.0631 },
      { latitude: 28.1872, longitude: 84.0631 },
    ],
    h3_cells: ['8a283082a67ffff', '8a283082a68ffff'],
  },
  {
    geofence_id: 'geo-school',
    circle_id: 'circle-family-1',
    name: 'High School',
    type: 'SAFE',
    is_active: true,
    radius_meters: 180,
    color: '#0F7F72',
    icon: '🎓',
    center: { latitude: 28.1972, longitude: 84.0725 },
    coordinates: [
      { latitude: 28.1962, longitude: 84.0715 },
      { latitude: 28.1982, longitude: 84.0715 },
      { latitude: 28.1982, longitude: 84.0735 },
      { latitude: 28.1962, longitude: 84.0735 },
    ],
    h3_cells: ['8a283082a69ffff'],
  },
];

function getHaversineDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371e3;
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const deltaPhi = ((lat2 - lat1) * Math.PI) / 180;
  const deltaLambda = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export const GuardianProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [deviceId, setDeviceId] = useState('00000000-0000-4000-8000-000000000001');
  const [circleId, setCircleId] = useState('circle-family-1');
  const [circleName, setCircleName] = useState('Our Family');
  const [userRole] = useState<UserRole>(UserRole.PARENT);
  const [currentMotionState, setCurrentMotionState] = useState<MotionState>(MotionState.STATIONARY);
  const [currentLocation, setCurrentLocation] = useState<DeviceLocationPing | null>(null);
  const [telemetryLatencyMs, setTelemetryLatencyMs] = useState<number>(45);

  const [members, setMembers] = useState<CircleMember[]>(DEFAULT_MEMBERS);
  const [geofences, setGeofences] = useState<GeofenceZone[]>(DEFAULT_GEOFENCES);
  const geofencesRef = useRef<GeofenceZone[]>(DEFAULT_GEOFENCES);
  geofencesRef.current = geofences;

  // Multi-Circle, Alerts & Messages State
  const [userCircles, setUserCircles] = useState<UserCircleItem[]>([
    { id: 'circle-family-1', name: 'Our Family', memberCount: 4, description: 'Primary circle · 4 members, 1 pet', role: 'Mom' }
  ]);
  const [alerts, setAlerts] = useState<CloudAlert[]>([]);
  const [messages, setMessages] = useState<CloudChatMessage[]>([]);

  // Real-Time Driving Telematics State
  const [latestTrip, setLatestTrip] = useState<any | null>(null);
  const [activeTrip, setActiveTrip] = useState<LiveDrivingTrip | null>(null);
  const liveTripRef = useRef<LiveDrivingTrip>({
    isActive: false,
    startTime: 0,
    startLat: 0,
    startLng: 0,
    lastLat: 0,
    lastLng: 0,
    lastSpeedMps: 0,
    lastTimestamp: 0,
    distanceMeters: 0,
    topSpeedMps: 0,
    speedReadings: [],
    rapidAccelEvents: 0,
    hardBrakingEvents: 0,
    phoneUsageEvents: 0,
  });

  // User Profile & Settings
  const [userProfile, setUserProfile] = useState<UserProfile>(DEFAULT_USER_PROFILE);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [locationPermission, setLocationPermission] = useState<'granted' | 'denied' | 'undetermined'>('granted');

  // Ghost Mode Location Obfuscation
  const [ghostMode, setGhostModeState] = useState<GhostModeSettings>({
    enabled: false,
    duration: '2h',
    diameterMeters: 1000,
  });

  const setGhostMode = async (newSettings: GhostModeSettings) => {
    setGhostModeState(newSettings);
    try {
      await AsyncStorage.setItem('@safefamily_ghost_mode', JSON.stringify(newSettings));
      await ApiService.updateGhostMode(circleId, deviceId, newSettings.enabled, newSettings.diameterMeters).catch(() => {});
    } catch {}
  };

  // Load persisted userProfile and settings
  useEffect(() => {
    (async () => {
      try {
        const storedProfile = await AsyncStorage.getItem('@safefamily_user_profile');
        if (storedProfile) {
          setUserProfile(JSON.parse(storedProfile));
        }
        const storedSettings = await AsyncStorage.getItem('@safefamily_app_settings');
        if (storedSettings) {
          setSettings(JSON.parse(storedSettings));
        }
        const storedGhost = await AsyncStorage.getItem('@safefamily_ghost_mode');
        if (storedGhost) {
          setGhostModeState(JSON.parse(storedGhost));
        }
        const storedCircleName = await AsyncStorage.getItem('@safefamily_active_circle_name');
        if (storedCircleName) {
          setCircleName(storedCircleName);
        }
        const storedTrip = await AsyncStorage.getItem('@safefamily_latest_user_trip');
        if (storedTrip) {
          setLatestTrip(JSON.parse(storedTrip));
        }
        const storedGeofences = await AsyncStorage.getItem('@safefamily_saved_geofences');
        if (storedGeofences) {
          try {
            const parsed = JSON.parse(storedGeofences);
            if (Array.isArray(parsed) && parsed.length > 0) {
              setGeofences(parsed);
            }
          } catch {}
        }
        // Check actual location permission
        const { status } = await Location.getForegroundPermissionsAsync();
        setLocationPermission(status === 'granted' ? 'granted' : 'denied');
      } catch (e) {
        console.log('[GuardianContext] Error loading stored profile/settings', e);
      }
    })();
  }, []);

  const updateUserProfile = async (updates: Partial<UserProfile>) => {
    const updated = { ...userProfile, ...updates };
    if (updates.name && !updates.initial) {
      updated.initial = updates.name.trim().charAt(0).toUpperCase();
    }
    setUserProfile(updated);
    try {
      await AsyncStorage.setItem('@safefamily_user_profile', JSON.stringify(updated));
      await ApiService.loginOrRegister({
        name: updated.name,
        phone: updated.phone,
        email: updated.email,
        role: updated.role,
        birthday: updated.birthday,
        avatarColor: updated.avatarColor,
        avatarUrl: updated.avatar_url,
      }).catch(() => {});
    } catch {}
  };

  const updateSettings = async (key: keyof AppSettings, val: boolean) => {
    const updated = { ...settings, [key]: val };
    setSettings(updated);
    if (key === 'crashDetection') {
      if (val) {
        CrashDetector.getInstance().start();
      } else {
        CrashDetector.getInstance().stop();
      }
    }
    try {
      await AsyncStorage.setItem('@safefamily_app_settings', JSON.stringify(updated));
    } catch {}
  };

  const requestLocationPermission = async (): Promise<boolean> => {
    try {
      // 1. Request Foreground Location
      const { status } = await Location.requestForegroundPermissionsAsync();
      const granted = status === 'granted';
      setLocationPermission(granted ? 'granted' : 'denied');

      // 2. Request Background Location & Notifications (Take every permission requested by user)
      if (granted) {
        try {
          await Location.requestBackgroundPermissionsAsync();
        } catch {}
        try {
          const Notifications = require('expo-notifications');
          if (Notifications?.requestPermissionsAsync) {
            await Notifications.requestPermissionsAsync();
          }
        } catch {}
        LocationEngine.getInstance().startTracking().catch(() => {});
      }
      return granted;
    } catch {
      return false;
    }
  };

  const openAppSettings = () => {
    Linking.openSettings();
  };

  const [isCrashAlarmActive, setIsCrashAlarmActive] = useState(false);
  const [crashFeatures, setCrashFeatures] = useState<CrashFeatureVector | null>(null);
  const [isSOSActive, setIsSOSActive] = useState(false);
  const [isAmbientAudioStreaming, setIsAmbientAudioStreaming] = useState(false);
  const [activeTamperAlert, setActiveTamperAlert] = useState<TamperAlertPacket | null>(null);

  useEffect(() => {
    // 1. Initialize Telemetry Pipeline
    const telemetry = TelemetryClient.getInstance();
    telemetry.init(
      `ws://localhost:8080/ws/telemetry?user_id=${deviceId}&circle_id=${circleId}`,
      'http://localhost:8080',
      (latMs) => {
        setTelemetryLatencyMs(latMs);
      }
    );

    // Listen for live peer location updates
    telemetry.setOnMemberLocationUpdate((update) => {
      setMembers((prev) => {
        const existingIndex = prev.findIndex((m) => m.user_id === update.userId);
        const updatedLocation: DeviceLocationPing = {
          device_id: update.userId,
          circle_id: update.circleId,
          timestamp_epoch_ms: update.timestamp,
          latitude: update.latitude,
          longitude: update.longitude,
          altitude_meters: 10,
          horizontal_accuracy_meters: 5,
          speed_mps: update.speed || 0,
          heading_degrees: 0,
          battery_percentage: update.battery || 100,
          motion_state: update.speed > 5 ? MotionState.DRIVING : MotionState.STATIONARY,
          h3_res10_index: '',
        };

        if (existingIndex >= 0) {
          const copy = [...prev];
          copy[existingIndex] = {
            ...copy[existingIndex],
            status_text: update.statusText || copy[existingIndex].status_text,
            last_location: updatedLocation,
          };
          return copy;
        } else {
          // Dynamic new member discovered on circle
          const newMember: CircleMember = {
            user_id: update.userId,
            circle_id: update.circleId,
            name: update.userName || `Member (${update.userId.substring(0, 4)})`,
            email: '',
            phone_number: '',
            role: UserRole.SON,
            status: 'ONLINE',
            avatar_initial: (update.userName || 'M').charAt(0).toUpperCase(),
            color: '#2F5FD0',
            status_text: update.statusText || 'Active now',
            location_name: 'Near you',
            last_location: updatedLocation,
          };
          return [newMember, ...prev];
        }
      });
    });

    telemetry.connect();

    // Firebase Cloud Real-Time Synchronization for Play Store testers
    let unsubLocations: (() => void) | null = null;
    let unsubGeofences: (() => void) | null = null;
    let unsubAlerts: (() => void) | null = null;
    let unsubMessages: (() => void) | null = null;
    let unsubUserCircles: (() => void) | null = null;

    (async () => {
      try {
        const authUser = await FirebaseService.ensureAuthenticated();
        if (authUser && authUser.uid) {
          setDeviceId(authUser.uid);
        }

        const storedCircleId = await AsyncStorage.getItem('@safefamily_active_circle_id');
        const activeCircle = storedCircleId || circleId;
        if (storedCircleId) {
          setCircleId(storedCircleId);
        }

        // Sync user profile to Firestore
        await FirebaseService.syncUserProfile(authUser.uid, {
          name: userProfile.name,
          phone: userProfile.phone,
          email: userProfile.email,
          role: userProfile.role,
          birthday: userProfile.birthday,
          avatarColor: userProfile.avatarColor,
          avatarUrl: userProfile.avatar_url,
        }).catch(() => {});

        // Listen for live locations from all circle members in Firestore
        unsubLocations = FirebaseService.listenCircleLocations(activeCircle, (cloudMembers) => {
          if (cloudMembers && cloudMembers.length > 0) {
            setMembers((prev) => {
              const updated = [...prev];
              cloudMembers.forEach((cm) => {
                if (cm.user_id === authUser.uid) return; // Keep local GPS as source of truth for self
                const idx = updated.findIndex((m) => m.user_id === cm.user_id);
                if (idx >= 0) {
                  updated[idx] = {
                    ...updated[idx],
                    ...cm,
                    last_location: cm.last_location || updated[idx].last_location,
                  };
                } else {
                  updated.push(cm);
                }
              });
              return updated;
            });
          }
        });

        // Listen for live geofences from Firestore
        unsubGeofences = FirebaseService.listenGeofences(activeCircle, (cloudZones) => {
          if (cloudZones && cloudZones.length > 0) {
            setGeofences(cloudZones);
          }
        });

        // Listen for live circle alerts from Firestore
        unsubAlerts = FirebaseService.listenCircleAlerts(activeCircle, (cloudAlerts) => {
          if (cloudAlerts && cloudAlerts.length > 0) {
            setAlerts(cloudAlerts);
          }
        });

        // Listen for live chat messages from Firestore
        unsubMessages = FirebaseService.listenCircleMessages(activeCircle, (cloudMsgs) => {
          if (cloudMsgs && cloudMsgs.length > 0) {
            setMessages(cloudMsgs);
          }
        });

        // Listen for user's circles from Firestore
        unsubUserCircles = FirebaseService.listenUserCircles(authUser.uid, (cloudCircles) => {
          if (cloudCircles && cloudCircles.length > 0) {
            setUserCircles(cloudCircles);
          }
        });

        // Initial fetch from backend SQLite fallback if cloud empty
        ApiService.getAlerts(activeCircle).then((res) => {
          if (res?.alerts && res.alerts.length > 0 && alerts.length === 0) {
            setAlerts(res.alerts as any);
          }
        }).catch(() => {});

        ApiService.getMessages(activeCircle).then((res) => {
          if (res?.messages && res.messages.length > 0 && messages.length === 0) {
            setMessages(res.messages as any);
          }
        }).catch(() => {});
      } catch (e) {
        console.log('[GuardianContext] Firebase sync setup error:', e);
      }
    })();

    // 2. Initialize Travel Tracking Service & Driving Telematics
    const travelService = TravelTrackingService.getInstance();
    const unsubTripChange = travelService.addTripChangeListener((active) => {
      if (active && active.isActive) {
        setActiveTrip({
          isActive: true,
          startTime: active.startTime,
          startLat: active.startLat,
          startLng: active.startLng,
          lastLat: active.lastLat,
          lastLng: active.lastLng,
          lastSpeedMps: active.lastSpeedMps,
          lastTimestamp: active.lastTimestamp,
          distanceMeters: active.distanceMeters,
          topSpeedMps: active.topSpeedMps,
          speedReadings: active.speedReadings,
          rapidAccelEvents: active.rapidAccelEvents,
          hardBrakingEvents: active.hardBrakingEvents,
          phoneUsageEvents: active.phoneUsageEvents,
        });
      } else {
        setActiveTrip(null);
      }
    });

    const unsubTripFinalized = travelService.addTripFinalizedListener((completed) => {
      setLatestTrip(completed);
      const distMiles = (completed.distanceMiles || completed.distanceKm * 0.621371).toFixed(1);
      const topMph = completed.topSpeedMph || Math.round(((completed as any).topSpeedKmh || 0) * 0.621371);
      logTimelineEvent(
        'drove',
        `Drive Completed (${distMiles} mi)`,
        `Top speed: ${topMph} mph · Score: ${completed.safetyScore}/100`
      ).catch(() => {});
    });

    let hasAdaptedToUserLocation = false;
    let previousInsideZoneIds = new Set<string>();
    let hasAlertedLowBattery = false;

    const finalizeDrivingTrip = async (trip: LiveDrivingTrip) => {
      if (trip.distanceMeters < 300) return; // Disregard micro-movements
      const durationMin = Math.max(1, Math.round((Date.now() - trip.startTime) / 60000));
      const distanceKm = Number((trip.distanceMeters / 1000).toFixed(2));
      const topSpeedKmh = Math.round(trip.topSpeedMps * 3.6);
      const avgMps = trip.speedReadings.length > 0
        ? trip.speedReadings.reduce((a, b) => a + b, 0) / trip.speedReadings.length
        : trip.topSpeedMps * 0.55;
      const avgSpeedKmh = Math.round(avgMps * 3.6);
      const score = Math.max(50, 100 - (trip.rapidAccelEvents * 5) - (trip.hardBrakingEvents * 8));

      const tripRecord = {
        userId: deviceId,
        circleId,
        title: `Drive with ${userProfile.name}`,
        startTime: new Date(trip.startTime).toISOString(),
        endTime: new Date().toISOString(),
        durationMin,
        distanceKm,
        topSpeedKmh,
        avgSpeedKmh,
        hardBraking: trip.hardBrakingEvents,
        rapidAccel: trip.rapidAccelEvents,
        phoneUsageMin: trip.phoneUsageEvents,
        safetyScore: score,
        createdAt: new Date().toISOString(),
      };

      setLatestTrip(tripRecord);
      await AsyncStorage.setItem('@safefamily_latest_user_trip', JSON.stringify(tripRecord));
      ApiService.recordTrip(circleId, tripRecord).catch(() => {});
      FirebaseService.recordCloudTrip(circleId, tripRecord).catch(() => {});

      const distMiles = (distanceKm * 0.621371).toFixed(1);
      const topMph = Math.round(topSpeedKmh * 0.621371);
      logTimelineEvent(
        'drove',
        `Drive Completed (${distMiles} mi)`,
        `Top speed: ${topMph} mph · Score: ${score}/100`
      ).catch(() => {});
    };

    let lastUiPingLat = 0;
    let lastUiPingLng = 0;
    let lastUiPingTime = 0;

    const locEngine = LocationEngine.getInstance();
    locEngine.init(deviceId, circleId, (ping) => {
      const now = ping.timestamp_epoch_ms || Date.now();
      MotionManager.getInstance().updateGpsSample(ping.speed_mps || 0, ping.altitude_meters || 0);

      // Throttle React context state updates to prevent UI re-render storms while stationary
      const movedFromUi =
        lastUiPingLat !== 0
          ? getHaversineDistance(lastUiPingLat, lastUiPingLng, ping.latitude, ping.longitude)
          : 999;
      if (movedFromUi >= 8 || now - lastUiPingTime >= 5000) {
        lastUiPingLat = ping.latitude;
        lastUiPingLng = ping.longitude;
        lastUiPingTime = now;
        setCurrentLocation(ping);
      }
      telemetry.sendLocationPing(ping);

      // TravelTrackingService handles breadcrumbs, driving telematics with route points, offline queueing
      TravelTrackingService.getInstance()
        .handleLocationPing(ping, deviceId, circleId, userProfile.name)
        .catch(() => {});

      // Real-Time Driving Telematics Engine
      const speedMps = ping.speed_mps || 0;
      const isVehicleSpeed = speedMps > 4.5; // > ~10 mph (16 km/h)

      if (isVehicleSpeed) {
        if (!liveTripRef.current.isActive) {
          liveTripRef.current = {
            isActive: true,
            startTime: now,
            startLat: ping.latitude,
            startLng: ping.longitude,
            lastLat: ping.latitude,
            lastLng: ping.longitude,
            lastSpeedMps: speedMps,
            lastTimestamp: now,
            distanceMeters: 0,
            topSpeedMps: speedMps,
            speedReadings: [speedMps],
            rapidAccelEvents: 0,
            hardBrakingEvents: 0,
            phoneUsageEvents: 0,
          };
          setActiveTrip({ ...liveTripRef.current });
        } else {
          const trip = liveTripRef.current;
          const distIncrement = getHaversineDistance(trip.lastLat, trip.lastLng, ping.latitude, ping.longitude);
          const updatedDistance = trip.distanceMeters + distIncrement;
          const updatedTopSpeed = Math.max(trip.topSpeedMps, speedMps);

          // Acceleration Check (dv / dt in m/s²)
          const dt = (now - trip.lastTimestamp) / 1000;
          let newRapidAccel = trip.rapidAccelEvents;
          let newHardBraking = trip.hardBrakingEvents;

          if (dt >= 0.5 && dt <= 10) {
            const accel = (speedMps - trip.lastSpeedMps) / dt;
            if (accel > 3.8) {
              // Rapid Acceleration (> 3.8 m/s² ~8.5 mph/s)
              newRapidAccel += 1;
            } else if (accel < -3.8) {
              // Hard Braking (decel > 3.8 m/s²)
              newHardBraking += 1;
            }
          }

          liveTripRef.current = {
            ...trip,
            distanceMeters: updatedDistance,
            topSpeedMps: updatedTopSpeed,
            lastLat: ping.latitude,
            lastLng: ping.longitude,
            lastSpeedMps: speedMps,
            lastTimestamp: now,
            speedReadings: [...trip.speedReadings, speedMps].slice(-200),
            rapidAccelEvents: newRapidAccel,
            hardBrakingEvents: newHardBraking,
          };
          setActiveTrip({ ...liveTripRef.current });
        }
      } else if (liveTripRef.current.isActive) {
        // Idle detection (> 75 seconds stationary)
        const idleSeconds = (now - liveTripRef.current.lastTimestamp) / 1000;
        if (idleSeconds > 75) {
          finalizeDrivingTrip(liveTripRef.current);
          liveTripRef.current.isActive = false;
          setActiveTrip(null);
        }
      }

      // Stream live GPS coordinates to Firebase Cloud Firestore
      FirebaseService.publishLocation(
        circleId,
        deviceId,
        ping,
        userProfile.name,
        userProfile.role,
        userProfile.avatar_url,
        userProfile.avatarColor
      ).catch(() => {});

      // Only seed initial home once on brand new installs if no zones exist
      if (!hasAdaptedToUserLocation && ping.latitude && ping.longitude) {
        hasAdaptedToUserLocation = true;
        const lat = ping.latitude;
        const lng = ping.longitude;

        FirebaseService.seedDummyCloudData(circleId, lat, lng).catch(() => {});

        AsyncStorage.getItem('@safefamily_has_seeded_home').then((seeded) => {
          if (!seeded) {
            AsyncStorage.setItem('@safefamily_has_seeded_home', 'true').catch(() => {});
            setGeofences((prev) => {
              if (prev.length > 0 && prev.some((z) => z.center && z.center.latitude && z.geofence_id === 'geo-home')) {
                return prev;
              }
              const initialZones: GeofenceZone[] = [
                {
                  geofence_id: 'geo-home',
                  circle_id: circleId,
                  name: 'Home Sanctuary',
                  type: 'SAFE',
                  is_active: true,
                  radius_meters: 180,
                  color: '#10B981',
                  icon: '🏠',
                  center: { latitude: lat, longitude: lng },
                  coordinates: [
                    { latitude: lat - 0.0015, longitude: lng - 0.0018 },
                    { latitude: lat + 0.0018, longitude: lng - 0.0018 },
                    { latitude: lat + 0.0018, longitude: lng + 0.0018 },
                    { latitude: lat - 0.0015, longitude: lng + 0.0018 },
                  ],
                  h3_cells: [ping.h3_res10_index],
                },
                {
                  geofence_id: 'geo-school',
                  circle_id: circleId,
                  name: 'High School',
                  type: 'SAFE',
                  is_active: true,
                  radius_meters: 180,
                  color: '#0F7F72',
                  icon: '🎓',
                  center: { latitude: lat + 0.0090, longitude: lng + 0.0095 },
                  coordinates: [
                    { latitude: lat + 0.0080, longitude: lng + 0.0085 },
                    { latitude: lat + 0.0100, longitude: lng + 0.0085 },
                    { latitude: lat + 0.0100, longitude: lng + 0.0105 },
                    { latitude: lat + 0.0080, longitude: lng + 0.0105 },
                  ],
                  h3_cells: [ping.h3_res10_index],
                },
              ];
              AsyncStorage.setItem('@safefamily_saved_geofences', JSON.stringify(initialZones)).catch(() => {});
              return initialZones;
            });
          }
        }).catch(() => {});
      }

      // Live Geofence Evaluation (Safe Arrival vs Danger Zone Warning) with Hysteresis
      const activeGeofences = geofencesRef.current.length > 0 ? geofencesRef.current : geofences;
      if (ping.latitude && ping.longitude && activeGeofences.length > 0) {
        const currentInsideIds = new Set<string>();
        for (const zone of activeGeofences) {
          if (zone.is_active === false) continue;
          const zLat = zone.center?.latitude ?? zone.coordinates?.[0]?.latitude;
          const zLng = zone.center?.longitude ?? zone.coordinates?.[0]?.longitude;
          if (zLat !== undefined && zLng !== undefined) {
            const dist = getHaversineDistance(ping.latitude, ping.longitude, zLat, zLng);
            const radius = zone.radius_meters || 150;
            const wasInside = previousInsideZoneIds.has(zone.geofence_id);
            // 25m deadband hysteresis prevents boundary oscillation
            const isInside = wasInside ? (dist <= radius + 25) : (dist <= radius);

            if (isInside) {
              currentInsideIds.add(zone.geofence_id);
              if (!wasInside) {
                // User just entered zone
                const isDanger = zone.type === 'DANGER';
                if (isDanger) {
                  FirebaseService.publishAlert(circleId, {
                    circleId,
                    userId: deviceId,
                    userName: userProfile.name,
                    type: 'danger' as any,
                    title: `⚠️ WARNING: ${userProfile.name} entered Danger Zone!`,
                    subtitle: `Entered "${zone.name}" (Place to avoid)`,
                    timestamp: Date.now(),
                    iconBg: '#FEE2E2',
                    iconStroke: '#EF4444',
                    actionLabel: 'Call Member',
                  }).catch(() => {});
                } else {
                  FirebaseService.publishAlert(circleId, {
                    circleId,
                    userId: deviceId,
                    userName: userProfile.name,
                    type: 'arrival',
                    title: `${userProfile.name} arrived at ${zone.name}`,
                    subtitle: 'Right on time · Safe arrival verified',
                    timestamp: Date.now(),
                    iconBg: '#DDF1EE',
                    iconStroke: '#0F7F72',
                  }).catch(() => {});
                  FirebaseService.logTimelineEvent(circleId, {
                    userId: deviceId,
                    userName: userProfile.name,
                    type: 'arrived',
                    title: `Arrived at ${zone.name}`,
                    description: `Arrived at ${zone.name}`,
                    time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                    timestamp: Date.now(),
                    latitude: ping.latitude,
                    longitude: ping.longitude,
                    placeName: zone.name,
                  }).catch(() => {});
                }
              }
            }
          }
        }

        // Check zone departures
        previousInsideZoneIds.forEach((prevId) => {
          if (!currentInsideIds.has(prevId)) {
            const exitedZone = activeGeofences.find((g) => g.geofence_id === prevId);
            if (exitedZone) {
              FirebaseService.publishAlert(circleId, {
                circleId,
                userId: deviceId,
                userName: userProfile.name,
                type: 'departure',
                title: `${userProfile.name} left ${exitedZone.name}`,
                subtitle: 'On the move',
                timestamp: Date.now(),
                iconBg: '#E3EBFC',
                iconStroke: '#2F5FD0',
              }).catch(() => {});
            }
          }
        });
        previousInsideZoneIds = currentInsideIds;
      }

      // Low Battery Detection (< 15%)
      if (ping.battery_percentage && ping.battery_percentage <= 15 && !hasAlertedLowBattery) {
        hasAlertedLowBattery = true;
        FirebaseService.publishAlert(circleId, {
          circleId,
          userId: deviceId,
          userName: userProfile.name,
          type: 'battery',
          title: `${userProfile.name}'s battery is critically low (${ping.battery_percentage}%)`,
          subtitle: 'Connect charger soon to keep live sharing active',
          timestamp: Date.now(),
          iconBg: '#FFF0C2',
          iconStroke: '#17203A',
        }).catch(() => {});
      }
    });
    locEngine.startTracking().catch(() => {});

    // 3. Initialize Motion Manager (Stationary vs Walking vs Driving)
    const motion = MotionManager.getInstance();
    motion.init((state) => {
      setCurrentMotionState(state);
      LocationEngine.getInstance().setMotionState(state).catch(() => {});
      CrashDetector.getInstance().setDrivingMode(state === MotionState.DRIVING || state === MotionState.METRO);
    });
    motion.startMotionMonitoring().catch(() => {});

    // 4. Initialize Crash Detection Engine
    const crash = CrashDetector.getInstance();
    crash.init((features) => {
      setCrashFeatures(features);
      setIsCrashAlarmActive(true);
    });
    crash.start();

    // 5. Initialize Anti-Tamper Shield
    const tamper = AntiTamperManager.getInstance();
    tamper.init(deviceId, circleId, 'http://localhost:8080', (packet) => {
      setActiveTamperAlert(packet);
      // Update local member badge
      setMembers((prev) =>
        prev.map((m) =>
          m.device_id === packet.device_id
            ? { ...m, status: 'AIRPLANE_MODE_ON', diagnostic_alert: 'Airplane Mode / Connection Severed' }
            : m
        )
      );

      // Publish immediate parent alert for Airplane Mode / Network Severed / Battery Depleted
      const isAirplane = packet.event_type === EvasionEventType.AIRPLANE_MODE_TOGGLED;
      const isCellDisabled = packet.event_type === EvasionEventType.CELLULAR_DATA_DISABLED;
      const isBattLow = packet.event_type === EvasionEventType.BATTERY_DEPLETED;
      const timeStr = new Date(packet.timestamp_epoch_ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const latStr = (packet.last_known_latitude || 28.1882).toFixed(4);
      const lngStr = (packet.last_known_longitude || 84.0621).toFixed(4);

      let alertTitle = '';
      let alertSubtitle = '';
      if (isAirplane) {
        alertTitle = `✈️ Airplane Mode Alert: ${userProfile.name} went on airplane mode!`;
        alertSubtitle = `At ${timeStr} near ${latStr}, ${lngStr} · Offline`;
      } else if (isCellDisabled) {
        alertTitle = `📡 Connection Severed: ${userProfile.name} disabled data!`;
        alertSubtitle = `At ${timeStr} near ${latStr}, ${lngStr} · Disconnected`;
      } else if (isBattLow) {
        alertTitle = `🪫 Shutdown Warning: ${userProfile.name}'s phone shutting down!`;
        alertSubtitle = `At ${timeStr} near ${latStr}, ${lngStr} · Battery at ${packet.last_battery_pct}%`;
      }

      if (alertTitle) {
        FirebaseService.publishAlert(circleId, {
          circleId,
          userId: deviceId,
          userName: userProfile.name,
          type: 'danger' as any,
          title: alertTitle,
          subtitle: alertSubtitle,
          timestamp: packet.timestamp_epoch_ms,
          iconBg: '#FEE2E2',
          iconStroke: '#EF4444',
          actionLabel: 'Call Member',
        }).catch(() => {});
      }
    });
    tamper.startTamperShield().catch(() => {});

    // Monitor for Location Services turned off
    let hasAlertedLocationDisabled = false;
    const locationStatusInterval = setInterval(async () => {
      try {
        const enabled = await Location.hasServicesEnabledAsync();
        if (!enabled && !hasAlertedLocationDisabled) {
          hasAlertedLocationDisabled = true;
          const lastLoc = LocationEngine.getInstance().getLastKnownState();
          const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
          const latStr = (lastLoc?.latitude || 28.1882).toFixed(4);
          const lngStr = (lastLoc?.longitude || 84.0621).toFixed(4);
          FirebaseService.publishAlert(circleId, {
            circleId,
            userId: deviceId,
            userName: userProfile.name,
            type: 'danger' as any,
            title: `🚨 Location Turned Off: ${userProfile.name} disabled location!`,
            subtitle: `Turned off at ${timeStr} near ${latStr}, ${lngStr}`,
            timestamp: Date.now(),
            iconBg: '#FEE2E2',
            iconStroke: '#EF4444',
            actionLabel: 'Call Member',
          }).catch(() => {});
        } else if (enabled) {
          hasAlertedLocationDisabled = false;
        }
      } catch {}
    }, 15000);

    // 6. Initialize WebRTC Ambient Audio
    const rtc = WebRTCManager.getInstance();
    rtc.init(deviceId, circleId, 'ws://localhost:8080/ws/signaling', (active) => {
      setIsAmbientAudioStreaming(active);
    });
    rtc.connectSignaling();

    return () => {
      unsubTripChange();
      unsubTripFinalized();
      if (unsubLocations) unsubLocations();
      if (unsubGeofences) unsubGeofences();
      if (unsubAlerts) unsubAlerts();
      if (unsubMessages) unsubMessages();
      if (unsubUserCircles) unsubUserCircles();
      locEngine.stopTracking();
      motion.stopMonitoring();
      crash.stop();
      tamper.stopTamperShield();
      clearInterval(locationStatusInterval);
    };
  }, [deviceId, circleId]);

  // Actions
  const switchCircle = async (newCircleId: string, newCircleName: string) => {
    setCircleId(newCircleId);
    setCircleName(newCircleName);
    await AsyncStorage.setItem('@safefamily_active_circle_id', newCircleId);
    await AsyncStorage.setItem('@safefamily_active_circle_name', newCircleName);
  };

  const createCircle = async (name: string) => {
    const res = await FirebaseService.createCircle(name, deviceId, userProfile.role);
    setCircleId(res.circleId);
    setCircleName(res.name);
    await AsyncStorage.setItem('@safefamily_active_circle_id', res.circleId);
    await AsyncStorage.setItem('@safefamily_active_circle_name', res.name);
    return res;
  };

  const joinCircle = async (inviteCode: string) => {
    const res = await FirebaseService.joinCircleByCode(inviteCode, deviceId, userProfile.role, userProfile.name);
    setCircleId(res.circleId);
    setCircleName(res.name);
    await AsyncStorage.setItem('@safefamily_active_circle_id', res.circleId);
    await AsyncStorage.setItem('@safefamily_active_circle_name', res.name);
    return res;
  };

  const updateCircleName = async (newName: string) => {
    if (!newName.trim()) return;
    const trimmed = newName.trim();
    setCircleName(trimmed);
    await AsyncStorage.setItem('@safefamily_active_circle_name', trimmed);
    await FirebaseService.updateCircleName(circleId, deviceId, trimmed).catch(() => {});
  };

  const deleteCurrentCircle = async () => {
    await FirebaseService.deleteCircle(circleId, deviceId).catch(() => {});
    const fallbackId = 'circle-family-1';
    const fallbackName = 'Our Family';
    setCircleId(fallbackId);
    setCircleName(fallbackName);
    await AsyncStorage.setItem('@safefamily_active_circle_id', fallbackId);
    await AsyncStorage.setItem('@safefamily_active_circle_name', fallbackName);
  };

  const publishAlert = async (alert: Omit<CloudAlert, 'id'>) => {
    await FirebaseService.publishAlert(circleId, alert);
    ApiService.publishAlert(circleId, alert).catch(() => {});
  };

  const dismissAlert = (alertId: string) => {
    setAlerts((prev) => prev.filter((a) => a.id !== alertId));
  };

  const sendMessage = async (text: string, imageUrl?: string) => {
    if (!text?.trim() && !imageUrl) return;
    await FirebaseService.sendChatMessage(circleId, {
      senderId: deviceId,
      senderName: userProfile.name,
      senderRole: userProfile.role,
      text: (text || (imageUrl ? '📷 Photo' : '')).trim(),
      imageUrl,
    });
    ApiService.sendMessage(circleId, {
      senderId: deviceId,
      senderName: userProfile.name,
      senderRole: userProfile.role,
      text: (text || (imageUrl ? '📷 Photo' : '')).trim(),
    }).catch(() => {});
  };

  const simulateDrivingTest = async () => {
    const baseLat = currentLocation?.latitude || 28.1720;
    const baseLng = currentLocation?.longitude || 84.0580;
    const testPoints = [
      { lat: baseLat, lng: baseLng, timestamp: Date.now() - 1500000, time: '5:50 PM', speedMph: 15, speedKmh: 24 },
      { lat: baseLat + 0.004, lng: baseLng + 0.005, timestamp: Date.now() - 1200000, time: '5:55 PM', speedMph: 28, speedKmh: 45, incident: 'rapid_accel' as const, incidentLabel: 'Rapid Accel' },
      { lat: baseLat + 0.010, lng: baseLng + 0.012, timestamp: Date.now() - 900000, time: '6:00 PM', speedMph: 35, speedKmh: 56 },
      { lat: baseLat + 0.016, lng: baseLng + 0.018, timestamp: Date.now() - 600000, time: '6:05 PM', speedMph: 18, speedKmh: 29, incident: 'hard_braking' as const, incidentLabel: 'Hard Braking' },
      { lat: baseLat + 0.022, lng: baseLng + 0.022, timestamp: Date.now() - 300000, time: '6:10 PM', speedMph: 24, speedKmh: 38 },
      { lat: baseLat + 0.026, lng: baseLng + 0.027, timestamp: Date.now(), time: '6:15 PM', speedMph: 0, speedKmh: 0 },
    ];
    const testTrip = {
      id: `trip-sim-${Date.now()}`,
      userId: deviceId,
      circleId,
      title: `Drive with ${userProfile.name}`,
      startTime: new Date(Date.now() - 1500000).toISOString(),
      endTime: new Date().toISOString(),
      durationMin: 25,
      distanceKm: 6.8,
      distanceMiles: 4.2,
      topSpeedKmh: 68,
      topSpeedMph: 42,
      avgSpeedKmh: 42,
      avgSpeedMph: 26,
      hardBraking: 1,
      rapidAccel: 1,
      highSpeed: 0,
      phoneUsageMin: 0,
      safetyScore: 89,
      routePoints: testPoints,
      createdAt: new Date().toISOString(),
    };
    setLatestTrip(testTrip);
    await AsyncStorage.setItem('@safefamily_latest_user_trip', JSON.stringify(testTrip));
    ApiService.recordTrip(circleId, testTrip).catch(() => {});
    FirebaseService.recordCloudTrip(circleId, testTrip).catch(() => {});
    logTimelineEvent('drove', 'Completed Drive (4.2 mi)', 'Top speed: 42 mph · Score: 89/100').catch(() => {});
  };

  const logTimelineEvent = async (
    type: 'walked' | 'arrived' | 'drove' | 'departed' | 'battery_low' | 'sos',
    title: string,
    description: string
  ) => {
    const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    await FirebaseService.logTimelineEvent(circleId, {
      userId: deviceId,
      userName: userProfile.name,
      type,
      title,
      description,
      time: timeStr,
      timestamp: Date.now(),
      latitude: currentLocation?.latitude,
      longitude: currentLocation?.longitude,
      speed: currentLocation?.speed_mps,
    });
    ApiService.logTimelineEvent(circleId, {
      userId: deviceId,
      eventType: type.toUpperCase(),
      title,
      locationName: description,
      startTime: new Date().toISOString(),
      distanceKm: 0,
      topSpeedKmh: Math.round((currentLocation?.speed_mps || 0) * 3.6),
    }).catch(() => {});
  };

  const triggerSOS = async () => {
    setIsSOSActive(true);
    if (currentLocation) {
      FirebaseService.triggerSOS(circleId, deviceId, currentLocation.latitude, currentLocation.longitude).catch(() => {});
    }
    // Publish SOS alert
    publishAlert({
      circleId,
      userId: deviceId,
      userName: userProfile.name,
      type: 'sos',
      title: `🚨 EMERGENCY: ${userProfile.name} triggered SOS!`,
      subtitle: 'Live location & emergency audio broadcasting',
      timestamp: Date.now(),
      iconBg: '#FEE2E2',
      iconStroke: '#EF4444',
      actionLabel: 'Call Member',
    }).catch(() => {});

    // Log to Timeline
    logTimelineEvent('sos', 'SOS Emergency Alert', 'Triggered high-priority distress signal').catch(() => {});

    await EmergencyVoiceOverride.getInstance().activateEmergencyOverride({
      enableSpeakerphone: true,
      maxVolume: true,
      callerName: 'GuardianNet SOS',
    });
    // Start ambient WebRTC stream
    await WebRTCManager.getInstance().startAmbientAudioStream('user-parent-1');
  };

  const cancelSOS = async () => {
    setIsSOSActive(false);
    await EmergencyVoiceOverride.getInstance().deactivateEmergencyOverride();
    WebRTCManager.getInstance().stopAmbientAudioStream();
  };

  const cancelCrashAlarm = () => {
    setIsCrashAlarmActive(false);
    setCrashFeatures(null);
  };

  const confirmCrashSOS = () => {
    setIsCrashAlarmActive(false);
    triggerSOS();
  };

  const triggerParentVoiceOverride = async (targetUserId: string) => {
    console.log(`[ParentOverride] Dispatching forced call to ${targetUserId}`);
    await fetch('http://localhost:8083/api/v1/emergency/force-override', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requester_user_id: deviceId,
        target_device_id: targetUserId,
        circle_id: circleId,
        enable_speakerphone: true,
        max_volume: true,
      }),
    }).catch(() => {});
  };

  const startAmbientAudio = async (targetParentId: string) => {
    await WebRTCManager.getInstance().startAmbientAudioStream(targetParentId);
  };

  const stopAmbientAudio = () => {
    WebRTCManager.getInstance().stopAmbientAudioStream();
  };

  const addGeofence = async (zone: GeofenceZone) => {
    setGeofences((prev) => {
      const next = [zone, ...prev];
      AsyncStorage.setItem('@safefamily_saved_geofences', JSON.stringify(next)).catch(() => {});
      return next;
    });
    try {
      const lat = zone.center?.latitude ?? (zone.coordinates && zone.coordinates[0] ? zone.coordinates[0].latitude : 0);
      const lng = zone.center?.longitude ?? (zone.coordinates && zone.coordinates[0] ? zone.coordinates[0].longitude : 0);
      await FirebaseService.addGeofence(circleId, {
        name: zone.name,
        latitude: lat,
        longitude: lng,
        radiusMeters: zone.radius_meters,
        color: zone.color,
        type: zone.type as any,
      });
      const res = await ApiService.createGeofence(circleId, {
        name: zone.name,
        latitude: lat,
        longitude: lng,
        radiusMeters: zone.radius_meters,
        color: zone.color,
        type: zone.type as any,
      });
      if (res && res.geofence && res.geofence.id) {
        zone.geofence_id = res.geofence.id;
      }
    } catch (e) {
      console.log('[GuardianContext] Failed saving geofence to backend', e);
    }
  };

  const updateGeofence = async (zone: GeofenceZone) => {
    setGeofences((prev) => {
      const next = prev.map((g) => (g.geofence_id === zone.geofence_id ? zone : g));
      AsyncStorage.setItem('@safefamily_saved_geofences', JSON.stringify(next)).catch(() => {});
      return next;
    });
    try {
      const lat = zone.center?.latitude ?? (zone.coordinates && zone.coordinates[0] ? zone.coordinates[0].latitude : 0);
      const lng = zone.center?.longitude ?? (zone.coordinates && zone.coordinates[0] ? zone.coordinates[0].longitude : 0);
      await FirebaseService.updateGeofence(circleId, zone.geofence_id, {
        name: zone.name,
        latitude: lat,
        longitude: lng,
        radiusMeters: zone.radius_meters,
        color: zone.color,
        type: zone.type,
        isActive: zone.is_active,
      }).catch(() => {});
      await ApiService.updateGeofence(zone.geofence_id, {
        name: zone.name,
        latitude: lat,
        longitude: lng,
        radiusMeters: zone.radius_meters,
        color: zone.color,
        type: zone.type,
        isActive: zone.is_active,
      });
    } catch (e) {
      console.log('[GuardianContext] Failed updating geofence on backend', e);
    }
  };

  const toggleGeofence = async (id: string) => {
    const target = geofences.find((g) => g.geofence_id === id);
    const newActive = target ? !target.is_active : true;
    setGeofences((prev) => {
      const next = prev.map((g) => (g.geofence_id === id ? { ...g, is_active: !g.is_active } : g));
      AsyncStorage.setItem('@safefamily_saved_geofences', JSON.stringify(next)).catch(() => {});
      return next;
    });
    try {
      await FirebaseService.updateGeofence(circleId, id, { isActive: newActive }).catch(() => {});
      await ApiService.updateGeofence(id, { isActive: newActive });
    } catch {}
  };

  const deleteGeofence = async (id: string) => {
    setGeofences((prev) => {
      const next = prev.filter((g) => g.geofence_id !== id);
      AsyncStorage.setItem('@safefamily_saved_geofences', JSON.stringify(next)).catch(() => {});
      return next;
    });
    try {
      await FirebaseService.deleteGeofence(circleId, id).catch(() => {});
      await ApiService.deleteGeofence(id);
    } catch {}
  };

  const simulateMotionChange = (state: MotionState) => {
    setCurrentMotionState(state);
    LocationEngine.getInstance().setMotionState(state);
  };

  const simulateTamperEvent = (code: number) => {
    AntiTamperManager.getInstance().triggerLastGaspDispatch(code);
  };

  const contextValue = useMemo(
    () => ({
      deviceId,
      circleId,
      circleName,
      userCircles,
      switchCircle,
      createCircle,
      joinCircle,
      updateCircleName,
      deleteCurrentCircle,
      alerts,
      dismissAlert,
      publishAlert,
      messages,
      sendMessage,
      logTimelineEvent,
      userRole,
      currentMotionState,
      currentLocation,
      telemetryLatencyMs,
      latestTrip,
      activeTrip,
      simulateDrivingTest,
      userProfile,
      updateUserProfile,
      settings,
      updateSettings,
      locationPermission,
      requestLocationPermission,
      openAppSettings,
      ghostMode,
      setGhostMode,
      members,
      geofences,
      addGeofence,
      updateGeofence,
      toggleGeofence,
      deleteGeofence,
      isCrashAlarmActive,
      crashFeatures,
      isSOSActive,
      isAmbientAudioStreaming,
      activeTamperAlert,
      triggerSOS,
      cancelSOS,
      cancelCrashAlarm,
      confirmCrashSOS,
      triggerParentVoiceOverride,
      startAmbientAudio,
      stopAmbientAudio,
      simulateMotionChange,
      simulateTamperEvent,
    }),
    [
      deviceId,
      circleId,
      circleName,
      userCircles,
      alerts,
      messages,
      userRole,
      currentMotionState,
      currentLocation,
      telemetryLatencyMs,
      latestTrip,
      activeTrip,
      userProfile,
      settings,
      locationPermission,
      ghostMode,
      members,
      geofences,
      isCrashAlarmActive,
      crashFeatures,
      isSOSActive,
      isAmbientAudioStreaming,
      activeTamperAlert,
    ]
  );

  return (
    <GuardianContext.Provider value={contextValue}>
      {children}
    </GuardianContext.Provider>
  );
};

export const useGuardian = () => {
  const context = useContext(GuardianContext);
  if (!context) {
    throw new Error('useGuardian must be used within a GuardianProvider');
  }
  return context;
};
