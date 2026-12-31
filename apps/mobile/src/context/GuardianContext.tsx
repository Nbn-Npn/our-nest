import React, { createContext, useContext, useEffect, useState, useRef, useMemo, ReactNode } from 'react';
import { Linking, AppState, NativeModules, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as Network from 'expo-network';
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
import { ApiConfig, ApiService } from '../core/api';
import { TravelTrackingService } from '../core/TravelTrackingService';
import { FamilyHubService } from '../core/FamilyHubService';
import { OfflineSmsFallback } from '../core/OfflineSmsFallback';
import { WeatherService, LiveWeatherData } from '../core/WeatherService';
import { NotificationService } from '../core/NotificationService';
import { AppBlockerService } from '../core/AppBlockerService';
import { VoipCallEngine, VoipConnectionState } from '../core/VoipCallEngine';
import { ThemeDarkModeContext } from '../ui/theme';
import {
  saveBackgroundTrackingContext,
  clearBackgroundTrackingContext,
  startBackgroundLocationUpdates,
  stopBackgroundLocationUpdates,
} from '../core/BackgroundLocationTask';
import {
  FirebaseService,
  CloudAlert,
  CloudCallSession,
  CloudChatMessage,
  CloudJoinRequest,
  CloudUserJoinRequest,
  UserCircleItem,
  GOOGLE_WEB_CLIENT_ID,
} from '../core/firebase';
import { GoogleSignin } from '@react-native-google-signin/google-signin';

if (GOOGLE_WEB_CLIENT_ID) {
  GoogleSignin.configure({
    webClientId: GOOGLE_WEB_CLIENT_ID,
    offlineAccess: false,
  });
}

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
  darkMode: boolean;
}

export interface GhostModeSettings {
  enabled: boolean;
  mode?: 'exact' | 'zone_only' | 'fuzzy';
  duration: '2h' | '8h' | 'tomorrow' | 'always';
  diameterMeters: number; // e.g. 1000m
  expiresAt?: number;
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
  highSpeedEvents?: number;
  phoneUsageEvents: number;
  accidentEvents?: number;
}

export interface ConnectedDeviceItem {
  id: string;
  name: string;
  type: 'WATCH' | 'TAG' | 'OBD' | 'TRACKER';
  assignedTo: string;
  battery: number;
  status: 'ONLINE' | 'STANDBY';
  lastSync: string;
  healthSummary?: string;
  fallDetected?: boolean;
}

export interface GuardianContextValue {
  // Device & User Info
  deviceId: string;
  circleId: string;
  circleName: string;
  activeInviteCode: string;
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
  switchCircle: (newCircleId: string, newCircleName: string, inviteCode?: string) => Promise<void>;
  createCircle: (name: string) => Promise<{ circleId: string; inviteCode: string; name: string }>;
  joinCircle: (inviteCode: string) => Promise<{
    status: 'PENDING' | 'ALREADY_MEMBER';
    circleId: string;
    name: string;
    inviteCode: string;
    alreadyPending?: boolean;
  }>;
  joinRequests: CloudJoinRequest[];
  myJoinRequests: CloudUserJoinRequest[];
  respondToJoinRequest: (
    requesterId: string,
    decision: 'APPROVE' | 'DECLINE'
  ) => Promise<{
    ok: boolean;
    alreadyDecided?: boolean;
    status: 'APPROVED' | 'DECLINED';
    requesterName?: string;
    decidedByName?: string;
    circleName?: string;
  }>;
  updateCircleName: (newName: string) => Promise<void>;
  deleteCurrentCircle: () => Promise<void>;

  // Cloud Alerts
  alerts: CloudAlert[];
  dismissAlert: (alertId: string) => void;
  publishAlert: (alert: Omit<CloudAlert, 'id'>) => Promise<void>;

  // Real-time Auth & Account
  authUser: { uid: string; email: string | null; displayName: string | null } | null;
  authLoading: boolean;
  needsCircleSetup: boolean;
  signUpWithEmail: (params: { name: string; email: string; password: string; role: string; phone?: string; avatarColor?: string }) => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;

  // In-App WebRTC VoIP Voice Calling
  activeCall: CloudCallSession | null;
  voipState: VoipConnectionState;
  isCallMuted: boolean;
  isCallSpeaker: boolean;
  toggleCallMute: () => void;
  toggleCallSpeaker: () => void;
  startMemberCall: (member: CircleMember) => Promise<void>;
  acceptIncomingCall: () => Promise<void>;
  declineIncomingCall: () => Promise<void>;
  endActiveCall: () => Promise<void>;

  // Real-time Chat
  messages: CloudChatMessage[];
  sendMessage: (
    text: string,
    imageUrl?: string,
    threadId?: string,
    recipientId?: string,
    media?: { messageType?: 'text' | 'image' | 'voice'; audioUrl?: string; audioDurationSec?: number }
  ) => Promise<void>;
  clearMessages: (threadId?: string) => Promise<void>;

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

  // Family Circle State & Paired Devices
  members: CircleMember[];
  geofences: GeofenceZone[];
  devices: ConnectedDeviceItem[];
  addDevice: (payload: { name: string; type: 'WATCH' | 'TAG' | 'OBD' | 'TRACKER'; assignedTo: string }) => Promise<void>;
  removeDevice: (deviceId: string) => Promise<void>;
  pingDevice: (deviceId: string) => Promise<void>;
  addGeofence: (zone: GeofenceZone) => Promise<void>;
  updateGeofence: (zone: GeofenceZone) => Promise<void>;
  toggleGeofence: (id: string) => Promise<void>;
  deleteGeofence: (id: string) => Promise<void>;

  // Emergency & Safety States
  isCrashAlarmActive: boolean;
  crashFeatures: CrashFeatureVector | null;
  isSOSActive: boolean;
  incomingEmergency: any | null;
  isAmbientAudioStreaming: boolean;
  activeTamperAlert: TamperAlertPacket | null;

  // Actions
  triggerSOS: (customMessage?: string) => Promise<void>;
  cancelSOS: () => Promise<void>;
  updateSosMessage: (message: string) => Promise<void>;
  silenceIncomingSOS: () => void;
  sendOfflineSmsSOS: () => Promise<boolean>;
  cancelCrashAlarm: () => void;
  confirmCrashSOS: () => void;
  triggerParentVoiceOverride: (targetUserId: string, phrase?: string) => Promise<void>;
  startAmbientAudio: (targetParentId: string) => Promise<void>;
  stopAmbientAudio: () => void;
  simulateMotionChange: (state: MotionState) => void;
  simulateTamperEvent: (code: number) => void;

  // Standout Safety, Privacy, Elderly Care, Hazards, AI & Device Health
  safetyTimers: any[];
  startSafetyTimer: (payload: { destinationName: string; destLat?: number; destLng?: number; durationMin: number; safePin?: string }) => Promise<void>;
  completeSafetyTimer: (id: string, pin?: string) => Promise<void>;
  extendSafetyTimer: (id: string, extraMinutes?: number) => Promise<void>;
  escalateSafetyTimer: (id: string) => Promise<void>;
  cancelSafetyTimer: (id: string) => Promise<void>;

  guestPasses: any[];
  createGuestPass: (payload: { guestName: string; durationMin?: number; scope?: 'LIVE_LOCATION' | 'ACTIVE_TRIP' }) => Promise<any>;
  revokeGuestPass: (id: string) => Promise<void>;

  elderlyCheckIns: any[];
  saveElderlyCheckIn: (payload: { id?: string; memberUserId: string; memberName: string; enabled?: boolean; cutoffHour?: number; cutoffMinute?: number; graceMinutes?: number; caregiverName?: string }) => Promise<void>;
  confirmElderlyCheckIn: (id: string, source?: string) => Promise<void>;
  nudgeElderlyCheckIn: (id: string, escalateToOverdue?: boolean) => Promise<void>;
  deleteElderlyCheckIn: (id: string) => Promise<void>;

  hazards: any[];
  liveWeather: LiveWeatherData | null;
  showRadarOverlay: boolean;
  setShowRadarOverlay: (v: boolean) => void;
  reportHazard: (payload: { title: string; category: 'WEATHER' | 'TRAFFIC' | 'CRIME' | 'FLOOD' | 'FIRE'; severity: 'INFO' | 'WARNING' | 'CRITICAL'; latitude: number; longitude: number; radiusMeters?: number; description?: string; durationHours?: number }) => Promise<void>;
  deleteHazard: (id: string) => Promise<void>;
  refreshHazards: () => Promise<void>;
  refreshWeather: () => Promise<void>;
  refreshGpsNow: () => Promise<void>;

  familyPulse: { summary: string; highlights: string[]; generatedAt: number } | null;
  refreshFamilyPulse: () => Promise<void>;

  sendDeviceTelemetry: (deviceId: string, payload: { battery?: number; healthSummary?: string; fallDetected?: boolean; obdFaultCode?: string }) => Promise<void>;
}

const GuardianContext = createContext<GuardianContextValue | null>(null);

const DEFAULT_SETTINGS: AppSettings = {
  crashDetection: true,
  emergencyAlerts: true,
  notifyPlaces: true,
  notifyBattery: true,
  notifyDriving: false,
  notifySOS: true,
  darkMode: false,
};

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

function fuzzCoordinates(userId: string, lat: number, lng: number, diameterMeters: number) {
  const radius = Math.max(250, diameterMeters / 2);
  const bucket = Math.floor(Date.now() / (30 * 60 * 1000));
  const seed = `${userId}:${bucket}`;
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  const angle = ((hash % 360) * Math.PI) / 180;
  const dist = radius * (0.35 + (((hash >>> 8) % 55) / 100));
  const dLat = (dist * Math.cos(angle)) / 111320;
  const dLng = (dist * Math.sin(angle)) / (111320 * Math.max(0.01, Math.cos((lat * Math.PI) / 180)));
  return {
    latitude: Number((lat + dLat).toFixed(6)),
    longitude: Number((lng + dLng).toFixed(6)),
  };
}

function computeGhostExpiry(duration: GhostModeSettings['duration']): number | undefined {
  const now = Date.now();
  if (duration === '2h') return now + 2 * 60 * 60 * 1000;
  if (duration === '8h') return now + 8 * 60 * 60 * 1000;
  if (duration === 'tomorrow') {
    const t = new Date();
    t.setDate(t.getDate() + 1);
    t.setHours(8, 0, 0, 0);
    return t.getTime();
  }
  return undefined;
}

function normalizeServerAlert(a: any): CloudAlert {
  const ts =
    typeof a.timestamp === 'number' && Number.isFinite(a.timestamp)
      ? a.timestamp
      : a.createdAt
      ? new Date(a.createdAt).getTime()
      : Date.now();
  return {
    id: a.id || `alert-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    circleId: a.circleId,
    userId: a.userId || undefined,
    userName: a.userName || a.user?.name || '',
    type: a.type || 'arrival',
    title: a.title || 'Alert',
    subtitle: a.subtitle || '',
    time: a.time || '',
    timestamp: ts,
    iconBg: a.iconBg,
    iconStroke: a.iconStroke,
    actionLabel: a.actionLabel || undefined,
    dismissed: Boolean(a.dismissed),
  };
}

function normalizeServerMessage(m: any, circleId: string): CloudChatMessage {
  const ts =
    typeof m.timestamp === 'number' && Number.isFinite(m.timestamp)
      ? m.timestamp
      : m.createdAt
      ? new Date(m.createdAt).getTime()
      : Date.now();
  return {
    id: m.id || `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    circleId: m.circleId || circleId,
    senderId: m.senderId || 'anonymous',
    senderName: m.senderName || m.sender?.name || 'Member',
    senderRole: m.senderRole || 'Member',
    threadId: m.threadId || 'group',
    recipientId: m.recipientId || undefined,
    avatarColor: m.avatarColor || m.sender?.avatarColor,
    avatarInitial: m.avatarInitial || m.sender?.initial,
    messageType: m.messageType || (m.audioUrl ? 'voice' : m.imageUrl ? 'image' : 'text'),
    text: m.text || '',
    imageUrl: m.imageUrl || undefined,
    audioUrl: m.audioUrl || undefined,
    audioDurationSec: typeof m.audioDurationSec === 'number' ? m.audioDurationSec : undefined,
    timestamp: ts,
  };
}

function normalizeServerGeofence(g: any): GeofenceZone {
  const lat = Number(g.latitude ?? g.center?.latitude ?? 28.1882);
  const lng = Number(g.longitude ?? g.center?.longitude ?? 84.0621);
  return {
    geofence_id: g.id || g.geofence_id,
    circle_id: g.circleId || g.circle_id || 'circle-family-1',
    name: g.name,
    type: (g.type as 'SAFE' | 'DANGER' | 'CUSTOM') || 'SAFE',
    is_active: g.isActive !== undefined ? Boolean(g.isActive) : g.is_active !== false,
    radius_meters: Number(g.radiusMeters ?? g.radius_meters ?? 150),
    color: g.color || (g.type === 'DANGER' ? '#EF4444' : '#2F5FD0'),
    icon: g.icon || (g.type === 'DANGER' ? '⚠️' : '🏠'),
    center: { latitude: lat, longitude: lng },
    coordinates: [
      { latitude: lat - 0.001, longitude: lng - 0.001 },
      { latitude: lat + 0.001, longitude: lng - 0.001 },
      { latitude: lat + 0.001, longitude: lng + 0.001 },
      { latitude: lat - 0.001, longitude: lng + 0.001 },
    ],
    h3_cells: g.h3_cells || [],
  };
}

export const GuardianProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [authUser, setAuthUser] = useState<{ uid: string; email: string | null; displayName: string | null } | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [circlesResolved, setCirclesResolved] = useState(false);

  const [deviceId, setDeviceId] = useState('');
  const [circleId, setCircleId] = useState('');
  const [circleName, setCircleName] = useState('');
  const [activeInviteCode, setActiveInviteCode] = useState('');
  const [currentMotionState, setCurrentMotionState] = useState<MotionState>(MotionState.STATIONARY);
  const [currentLocation, setCurrentLocation] = useState<DeviceLocationPing | null>(null);
  const [telemetryLatencyMs, setTelemetryLatencyMs] = useState<number>(45);

  const [members, setMembers] = useState<CircleMember[]>([]);
  const [geofences, setGeofences] = useState<GeofenceZone[]>([]);
  const [devices, setDevices] = useState<ConnectedDeviceItem[]>([]);

  const geofencesRef = useRef<GeofenceZone[]>([]);
  geofencesRef.current = geofences;

  const [userCircles, setUserCircles] = useState<UserCircleItem[]>([]);
  const [alerts, setAlerts] = useState<CloudAlert[]>([]);
  const [messages, setMessages] = useState<CloudChatMessage[]>([]);
  const [activeCall, setActiveCall] = useState<CloudCallSession | null>(null);
  const [voipState, setVoipState] = useState<VoipConnectionState>('idle');
  const [isCallMuted, setIsCallMuted] = useState(false);
  const [isCallSpeaker, setIsCallSpeaker] = useState(false);
  const dismissedAlertIdsRef = useRef<Set<string>>(new Set());

  const [latestTrip, setLatestTrip] = useState<any | null>(null);
  const [activeTrip, setActiveTrip] = useState<LiveDrivingTrip | null>(null);

  const emptyProfile: UserProfile = {
    name: '',
    phone: '',
    email: '',
    role: 'Parent',
    avatarColor: '#2F5FD0',
    initial: 'M',
    statusText: 'Active now',
  };
  const [userProfile, setUserProfile] = useState<UserProfile>(emptyProfile);
  const userRole: UserRole = (() => {
    const r = String(userProfile.role || '').trim().toUpperCase();
    if (r === 'CHILD' || r === 'SON' || r === 'DAUGHTER' || r === 'TEEN' || r.includes('KID')) return UserRole.CHILD;
    if (r === 'ELDERLY' || r === 'GRANDPARENT' || r === 'SENIOR') return UserRole.GRANDPARENT;
    if (r === 'PET' || r === 'PET_TRACKER') return UserRole.PET;
    return UserRole.PARENT;
  })();
  const userProfileRef = useRef<UserProfile>(emptyProfile);
  userProfileRef.current = userProfile;
  // Single canonical avatar registry per userId so Map, People sheet, and Chat never flicker between photo and initial
  const avatarRegistryRef = useRef<Record<string, string>>({});
  const resolveCanonicalAvatar = (uid?: string, ...candidates: (string | undefined | null)[]): string | undefined => {
    for (const c of candidates) {
      if (typeof c === 'string' && c.trim().length > 0) {
        if (uid) avatarRegistryRef.current[uid] = c.trim();
        return c.trim();
      }
    }
    return uid ? avatarRegistryRef.current[uid] : undefined;
  };

  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const settingsRef = useRef<AppSettings>(DEFAULT_SETTINGS);
  settingsRef.current = settings;

  const [locationPermission, setLocationPermission] = useState<'granted' | 'denied' | 'undetermined'>('granted');

  const [ghostMode, setGhostModeState] = useState<GhostModeSettings>({
    enabled: false,
    mode: 'exact',
    duration: '2h',
    diameterMeters: 1000,
  });
  const ghostModeRef = useRef<GhostModeSettings>(ghostMode);
  ghostModeRef.current = ghostMode;

  const [isCrashAlarmActive, setIsCrashAlarmActive] = useState(false);
  const [crashFeatures, setCrashFeatures] = useState<CrashFeatureVector | null>(null);
  const [isSOSActive, setIsSOSActive] = useState(false);
  const isSOSActiveRef = useRef(false);
  isSOSActiveRef.current = isSOSActive;
  const [incomingEmergency, setIncomingEmergency] = useState<any | null>(null);
  const activeEmergencyIdRef = useRef<string | null>(null);
  const silencedEmergencyIdsRef = useRef<Set<string>>(new Set());
  const [joinRequests, setJoinRequests] = useState<CloudJoinRequest[]>([]);
  const [myJoinRequests, setMyJoinRequests] = useState<CloudUserJoinRequest[]>([]);
  const [isAmbientAudioStreaming, setIsAmbientAudioStreaming] = useState(false);
  const [activeTamperAlert, setActiveTamperAlert] = useState<TamperAlertPacket | null>(null);

  // Standout feature states
  const [safetyTimers, setSafetyTimers] = useState<any[]>([]);
  const safetyTimersRef = useRef<any[]>([]);
  safetyTimersRef.current = safetyTimers;
  const [guestPasses, setGuestPasses] = useState<any[]>([]);
  const [elderlyCheckIns, setElderlyCheckIns] = useState<any[]>([]);
  const [hazards, setHazards] = useState<any[]>([]);
  const [liveWeather, setLiveWeather] = useState<LiveWeatherData | null>(null);
  const lastWeatherFetchRef = useRef<{ time: number; lat: number; lng: number }>({ time: 0, lat: 0, lng: 0 });
  const currentLocationRef = useRef<DeviceLocationPing | null>(null);
  currentLocationRef.current = currentLocation;
  const [showRadarOverlay, setShowRadarOverlay] = useState<boolean>(false);
  const [familyPulse, setFamilyPulse] = useState<{ summary: string; highlights: string[]; generatedAt: number } | null>(null);

  // Helper: merge alerts deduplicating by ID and excluding dismissed alerts
  const mergeAlerts = (incoming: CloudAlert[], replace = false) => {
    setAlerts((prev) => {
      const map = new Map<string, CloudAlert>();
      if (!replace) {
        prev.forEach((a) => {
          if (!dismissedAlertIdsRef.current.has(a.id)) map.set(a.id, a);
        });
      }
      incoming.forEach((a) => {
        if (!a.dismissed && !dismissedAlertIdsRef.current.has(a.id)) {
          map.set(a.id, a);
        }
      });
      return Array.from(map.values()).sort((x, y) => (y.timestamp || 0) - (x.timestamp || 0));
    });
  };

  // Helper: merge messages deduplicating by ID
  const mergeMessages = (incoming: CloudChatMessage[]) => {
    setMessages((prev) => {
      const map = new Map<string, CloudChatMessage>();
      prev.forEach((m) => map.set(m.id, m));
      incoming.forEach((m) => map.set(m.id, m));
      return Array.from(map.values()).sort((x, y) => (x.timestamp || 0) - (y.timestamp || 0));
    });
  };

  // Sync all Saved Places / Geofences into TravelTrackingService for accurate place naming, ETA alerts & indoor filter
  useEffect(() => {
    const places = geofences
      .filter((g) => g.is_active !== false)
      .map((g) => ({
        id: g.geofence_id,
        name: g.name,
        lat: g.center?.latitude ?? g.coordinates?.[0]?.latitude ?? 0,
        lng: g.center?.longitude ?? g.coordinates?.[0]?.longitude ?? 0,
        radiusMeters: g.radius_meters ?? 120,
      }))
      .filter((p) => p.lat !== 0 || p.lng !== 0);

    TravelTrackingService.getInstance().setSavedPlaces(places);

    const home = places.find((p) => p.name.toLowerCase().includes('home'));
    if (home) {
      TravelTrackingService.getInstance().setHomeLocation(home.lat, home.lng, home.radiusMeters);
    }
  }, [geofences]);

  // Sync driving alert preference into TravelTrackingService
  useEffect(() => {
    TravelTrackingService.getInstance().setDrivingAlertsEnabled(settings.notifyDriving);
  }, [settings.notifyDriving]);

  const setGhostMode = async (newSettings: GhostModeSettings) => {
    const expiresAt = newSettings.enabled ? computeGhostExpiry(newSettings.duration) : undefined;
    const normalized: GhostModeSettings = { ...newSettings, expiresAt };
    setGhostModeState(normalized);
    ghostModeRef.current = normalized;
    try {
      await AsyncStorage.setItem('@safefamily_ghost_mode', JSON.stringify(normalized));
      await Promise.all([
        ApiService.updateGhostMode(circleId, deviceId, normalized.enabled, normalized.diameterMeters).catch(() => {}),
        FirebaseService.updateMemberGhostMode(circleId, deviceId, normalized.enabled, normalized.diameterMeters).catch(() => {}),
      ]);
    } catch {}
  };

  // Firebase Auth Session Listener — single source of truth for real user identity & circles
  useEffect(() => {
    let unsubUserCircles: (() => void) | null = null;
    let unsubMyJoinRequests: (() => void) | null = null;

    const unsubAuth = FirebaseService.onAuthStateChanged(async (fbUser) => {
      if (unsubUserCircles) {
        unsubUserCircles();
        unsubUserCircles = null;
      }
      if (unsubMyJoinRequests) {
        unsubMyJoinRequests();
        unsubMyJoinRequests = null;
      }

      if (!fbUser) {
        setAuthUser(null);
        setDeviceId('');
        setCircleId('');
        setCircleName('');
        setActiveInviteCode('');
        setMembers([]);
        setGeofences([]);
        setDevices([]);
        setUserCircles([]);
        setAlerts([]);
        setMessages([]);
        setJoinRequests([]);
        setMyJoinRequests([]);
        setActiveCall(null);
        setUserProfile(emptyProfile);
        userProfileRef.current = emptyProfile;
        setCirclesResolved(true);
        setAuthLoading(false);
        return;
      }

      setAuthUser({
        uid: fbUser.uid,
        email: fbUser.email,
        displayName: fbUser.displayName,
      });
      setDeviceId(fbUser.uid);

      // 1. Instant local hydration (~5ms) so app NEVER blocks on Firestore network latency at launch
      const [cachedProfRaw, savedCircleId] = await Promise.all([
        AsyncStorage.getItem('@safefamily_user_profile').catch(() => null),
        AsyncStorage.getItem(`@safefamily_active_circle_id_${fbUser.uid}`).catch(() => null),
      ]);

      let cachedProf: any = null;
      if (cachedProfRaw) {
        try {
          cachedProf = JSON.parse(cachedProfRaw);
        } catch {}
      }
      const fallbackName =
        cachedProf?.name || fbUser.displayName || (fbUser.email ? fbUser.email.split('@')[0] : 'Member');
      const initialProfile: UserProfile = {
        name: fallbackName,
        phone: cachedProf?.phone || fbUser.phoneNumber || '',
        email: cachedProf?.email || fbUser.email || '',
        role: cachedProf?.role || 'Parent',
        avatarColor: cachedProf?.avatarColor || '#2F5FD0',
        initial: cachedProf?.initial || fallbackName.charAt(0).toUpperCase(),
        statusText: cachedProf?.statusText || 'Active now',
        avatar_url: cachedProf?.avatar_url || fbUser.photoURL || undefined,
        birthday: cachedProf?.birthday || undefined,
      };
      setUserProfile(initialProfile);
      userProfileRef.current = initialProfile;
      if (savedCircleId) {
        setCircleId((prev) => prev || savedCircleId);
      }

      // Unblock UI immediately — never hang on slow network / Firestore cold-start
      setAuthLoading(false);

      // 2. Non-blocking background sync: FCM token, Firestore profile & real-time circle listeners
      NotificationService.initAndRegisterToken(fbUser.uid).catch(() => {});

      FirebaseService.getUserProfile(fbUser.uid)
        .then((cloudProfile) => {
          if (!cloudProfile) return;
          const nextName =
            cloudProfile.name || fbUser.displayName || (fbUser.email ? fbUser.email.split('@')[0] : 'Member');
          const loadedProfile: UserProfile = {
            name: nextName,
            phone: cloudProfile.phone || fbUser.phoneNumber || '',
            email: cloudProfile.email || fbUser.email || '',
            role: cloudProfile.role || 'Parent',
            avatarColor: cloudProfile.avatarColor || '#2F5FD0',
            initial: cloudProfile.initial || nextName.charAt(0).toUpperCase(),
            statusText: cloudProfile.statusText || 'Active now',
            avatar_url: cloudProfile.avatarUrl || fbUser.photoURL || undefined,
            birthday: cloudProfile.birthday || undefined,
          };
          setUserProfile(loadedProfile);
          userProfileRef.current = loadedProfile;
          AsyncStorage.setItem('@safefamily_user_profile', JSON.stringify(loadedProfile)).catch(() => {});
        })
        .catch(() => {});

      unsubUserCircles = FirebaseService.listenUserCircles(fbUser.uid, (cloudCircles) => {
        setUserCircles(cloudCircles);
        setCirclesResolved(true);
        if (cloudCircles.length === 0) {
          setCircleId('');
          setCircleName('');
          setActiveInviteCode('');
          return;
        }
        setCircleId((prevCid) => {
          const stillMember = prevCid && cloudCircles.some((c) => c.id === prevCid);
          if (stillMember) {
            const match = cloudCircles.find((c) => c.id === prevCid)!;
            setCircleName(match.name);
            if (match.inviteCode) setActiveInviteCode(match.inviteCode);
            return prevCid;
          }
          const preferred = (savedCircleId && cloudCircles.find((c) => c.id === savedCircleId)) || cloudCircles[0];
          setCircleName(preferred.name);
          setActiveInviteCode(preferred.inviteCode || '');
          AsyncStorage.setItem(`@safefamily_active_circle_id_${fbUser.uid}`, preferred.id).catch(() => {});
          return preferred.id;
        });
      });

      unsubMyJoinRequests = FirebaseService.listenUserJoinRequests(fbUser.uid, (reqs) => {
        setMyJoinRequests(reqs);
      });
    });

    return () => {
      unsubAuth();
      if (unsubUserCircles) unsubUserCircles();
      if (unsubMyJoinRequests) unsubMyJoinRequests();
    };
  }, []);

  // Load persisted non-account settings on startup
  useEffect(() => {
    (async () => {
      try {
        const [
          storedSettings,
          storedGhost,
          storedTrip,
          storedDismissed,
        ] = await Promise.all([
          AsyncStorage.getItem('@safefamily_app_settings'),
          AsyncStorage.getItem('@safefamily_ghost_mode'),
          AsyncStorage.getItem('@safefamily_latest_user_trip'),
          AsyncStorage.getItem('@safefamily_dismissed_alerts'),
        ]);

        if (storedSettings) setSettings(JSON.parse(storedSettings));
        if (storedGhost) {
          const parsedGhost: GhostModeSettings = JSON.parse(storedGhost);
          if (parsedGhost.expiresAt && parsedGhost.expiresAt < Date.now()) {
            parsedGhost.enabled = false;
            parsedGhost.expiresAt = undefined;
          }
          setGhostModeState(parsedGhost);
        }
        if (storedTrip) setLatestTrip(JSON.parse(storedTrip));
        if (storedDismissed) {
          const arr = JSON.parse(storedDismissed);
          if (Array.isArray(arr)) dismissedAlertIdsRef.current = new Set(arr);
        }

        const { status } = await Location.getForegroundPermissionsAsync();
        setLocationPermission(status === 'granted' ? 'granted' : 'denied');

        AsyncStorage.getItem('@safefamily_last_gps_ping').then((raw) => {
          if (raw) {
            try {
              const savedPing = JSON.parse(raw) as DeviceLocationPing;
              if (Number.isFinite(savedPing?.latitude) && Number.isFinite(savedPing?.longitude)) {
                setCurrentLocation((prev) => prev || savedPing);
              }
            } catch {}
          }
        }).catch(() => {});
        WeatherService.getCachedWeather().then((w) => {
          if (w) setLiveWeather((prev) => prev || w);
        }).catch(() => {});
      } catch (e) {
        console.log('[GuardianContext] Error loading stored state', e);
      }
    })();
  }, []);

  const updateUserProfile = async (updates: Partial<UserProfile>) => {
    const mergedAvatar =
      'avatar_url' in updates
        ? (updates.avatar_url || undefined)
        : userProfileRef.current.avatar_url;
    const updated: UserProfile = {
      ...userProfileRef.current,
      ...updates,
      avatar_url: mergedAvatar,
    };
    if (updates.name && !updates.initial) {
      updated.initial = updates.name.trim().charAt(0).toUpperCase();
    }
    setUserProfile(updated);
    userProfileRef.current = updated;
    if (deviceId) {
      if (updated.avatar_url) avatarRegistryRef.current[deviceId] = updated.avatar_url;
      else delete avatarRegistryRef.current[deviceId];
    }
    // Immediately update local member list so new avatar/name reflects across Map & Nest without waiting
    setMembers((prev) =>
      prev.map((m) =>
        m.user_id === deviceId || m.user_id === 'user-me'
          ? {
              ...m,
              name: updated.name,
              role: (updated.role as any) || m.role,
              avatar_url: updated.avatar_url,
              avatar_initial: updated.initial,
              color: updated.avatarColor || m.color,
            }
          : m
      )
    );
    try {
      await AsyncStorage.setItem('@safefamily_user_profile', JSON.stringify(updated));
      const cloudAvatarVal = updated.avatar_url || '';
      const syncOps: Promise<any>[] = [
        FirebaseService.syncUserProfile(deviceId, {
          name: updated.name,
          phone: updated.phone,
          email: updated.email,
          role: updated.role,
          birthday: updated.birthday,
          avatarColor: updated.avatarColor,
          avatarUrl: cloudAvatarVal,
          initial: updated.initial,
        }).catch(() => {}),
      ];
      if (circleId && deviceId) {
        syncOps.push(
          FirebaseService.updateMemberProfile(circleId, deviceId, {
            name: updated.name,
            role: updated.role,
            phoneNumber: updated.phone,
            email: updated.email,
            color: updated.avatarColor,
            avatarUrl: cloudAvatarVal,
            avatar_url: cloudAvatarVal,
            avatarInitial: updated.initial,
            avatar_initial: updated.initial,
          }).catch(() => {})
        );
      }
      await Promise.all(syncOps);

      // Fire-and-forget legacy REST sync so unreachable REST endpoint never delays Save Changes
      ApiService.updateUserProfile(deviceId, {
        name: updated.name,
        phone: updated.phone,
        email: updated.email,
        role: updated.role,
        birthday: updated.birthday,
        avatarColor: updated.avatarColor,
        avatarUrl: cloudAvatarVal,
        initial: updated.initial,
      }).catch(() => {});
    } catch {}
  };

  const updateSettings = async (key: keyof AppSettings, val: boolean) => {
    const updated = { ...settingsRef.current, [key]: val };
    setSettings(updated);
    settingsRef.current = updated;
    if (key === 'crashDetection') {
      if (val) CrashDetector.getInstance().start();
      else CrashDetector.getInstance().stop();
    }
    if (key === 'notifyDriving') {
      TravelTrackingService.getInstance().setDrivingAlertsEnabled(val);
    }
    try {
      await AsyncStorage.setItem('@safefamily_app_settings', JSON.stringify(updated));
      if (deviceId) {
        FirebaseService.saveUserNotificationSettings(deviceId, updated).catch(() => {});
      }
    } catch {}
  };

  const permRequestInFlightRef = useRef(false);

  const requestLocationPermission = async (): Promise<boolean> => {
    if (permRequestInFlightRef.current) return false;
    permRequestInFlightRef.current = true;
    try {
      const existing = await Location.getForegroundPermissionsAsync();
      let status = existing.status;
      if (status !== 'granted' && existing.canAskAgain !== false) {
        const req = await Location.requestForegroundPermissionsAsync();
        status = req.status;
      }
      const granted = status === 'granted';
      setLocationPermission(granted ? 'granted' : 'denied');

      if (granted) {
        try {
          const existingBg = await Location.getBackgroundPermissionsAsync();
          if (existingBg.status !== 'granted' && existingBg.canAskAgain !== false) {
            await Location.requestBackgroundPermissionsAsync();
          }
        } catch {}
        try {
          const Notifications = require('expo-notifications');
          if (Notifications?.getPermissionsAsync && Notifications?.requestPermissionsAsync) {
            const existingN = await Notifications.getPermissionsAsync();
            if (existingN.status !== 'granted' && existingN.canAskAgain !== false) {
              await Notifications.requestPermissionsAsync();
            }
          }
        } catch {}
        LocationEngine.getInstance().startTracking().catch(() => {});
      }
      return granted;
    } catch {
      return false;
    } finally {
      permRequestInFlightRef.current = false;
    }
  };

  const openAppSettings = () => {
    Linking.openSettings();
  };

  // Main real-time subsystem effect (runs only when signed in AND inside a real circle)
  useEffect(() => {
    if (!deviceId || !circleId) return;

    const wsBase = ApiConfig.getWsUrl();
    const httpBase = ApiConfig.getBaseUrl();

    // 1. Initialize Telemetry WebSocket Pipeline
    const telemetry = TelemetryClient.getInstance();
    telemetry.disconnect();
    telemetry.init(
      `${wsBase}/ws/telemetry?user_id=${encodeURIComponent(deviceId)}&circle_id=${encodeURIComponent(circleId)}`,
      httpBase,
      (latMs) => setTelemetryLatencyMs((prev) => (Math.abs(prev - latMs) >= 15 ? latMs : prev))
    );

    telemetry.setOnMemberLocationUpdate((update) => {
      setMembers((prev) => {
        const existingIndex = prev.findIndex(
          (m) => m.user_id === update.userId || m.device_id === update.userId
        );
        const updatedLocation: DeviceLocationPing = {
          device_id: update.userId,
          circle_id: update.circleId || circleId,
          timestamp_epoch_ms: update.timestamp || Date.now(),
          latitude: update.latitude,
          longitude: update.longitude,
          altitude_meters: update.altitude || 10,
          horizontal_accuracy_meters: update.accuracy || 5,
          speed_mps: update.speed || 0,
          heading_degrees: update.heading || 0,
          battery_percentage: update.battery ?? 100,
          motion_state: update.speed > 5 ? MotionState.DRIVING : update.speed > 0.6 ? MotionState.WALKING : MotionState.STATIONARY,
          h3_res10_index: '',
        };

        if (existingIndex >= 0) {
          const copy = [...prev];
          copy[existingIndex] = {
            ...copy[existingIndex],
            status: 'ONLINE',
            status_text: update.isGhost ? 'Ghost Mode · Approximate area' : (update.statusText || copy[existingIndex].status_text),
            last_location: updatedLocation,
          };
          return copy;
        }
        return [
          {
            user_id: update.userId,
            device_id: update.userId,
            circle_id: update.circleId || circleId,
            name: update.userName || `Member (${String(update.userId).substring(0, 4)})`,
            email: '',
            phone_number: '',
            role: UserRole.SON,
            status: 'ONLINE',
            avatar_initial: (update.userName || 'M').charAt(0).toUpperCase(),
            color: '#2F5FD0',
            status_text: update.isGhost ? 'Ghost Mode · Approximate area' : (update.statusText || 'Active now'),
            location_name: update.isGhost ? 'Approximate Area' : 'Near you',
            last_location: updatedLocation,
          },
          ...prev,
        ];
      });
    });

    telemetry.setOnAlertBroadcast((payload) => {
      if (payload?.alert) mergeAlerts([normalizeServerAlert(payload.alert)]);
    });

    telemetry.setOnAlertDismissed((payload) => {
      if (payload?.alertId) {
        dismissedAlertIdsRef.current.add(payload.alertId);
        setAlerts((prev) => prev.filter((a) => a.id !== payload.alertId));
      }
    });

    telemetry.setOnChatMessage((payload) => {
      if (payload?.message) mergeMessages([normalizeServerMessage(payload.message, circleId)]);
    });

    telemetry.setOnSOSAlert((payload) => {
      if (payload?.type === 'SOS_ALERT') {
        setIncomingEmergency(payload);
        if (payload.userId === deviceId) setIsSOSActive(true);
      } else if (payload?.type === 'SOS_RESOLVED') {
        setIncomingEmergency(null);
        if (!payload.userId || payload.userId === deviceId) setIsSOSActive(false);
      }
    });

    telemetry.setOnHubUpdated((payload) => {
      if (payload?.circleId === circleId && payload?.hub) {
        FamilyHubService.getInstance().applyRemoteHubData(circleId, payload.hub).catch(() => {});
        if (AppBlockerService.isSupported() && Array.isArray(payload.hub.kidAppControls)) {
          AppBlockerService.getEnforcedKidName().then((enforcedName) => {
            if (!enforcedName) return;
            const match = payload.hub.kidAppControls.find(
              (p: any) => String(p?.kidName || '').toLowerCase() === enforcedName.toLowerCase()
            );
            AppBlockerService.syncChildProfileToNative(match || null, Boolean(match)).catch(() => {});
          }).catch(() => {});
        }
      }
    });

    telemetry.setOnGeofenceUpdated((payload) => {
      if (!payload) return;
      if (payload.action === 'deleted' && payload.geofenceId) {
        setGeofences((prev) => {
          const next = prev.filter((g) => g.geofence_id !== payload.geofenceId);
          AsyncStorage.setItem('@safefamily_saved_geofences', JSON.stringify(next)).catch(() => {});
          return next;
        });
      } else if (payload.geofence) {
        const normalized = normalizeServerGeofence(payload.geofence);
        setGeofences((prev) => {
          const exists = prev.some((g) => g.geofence_id === normalized.geofence_id);
          const next = exists
            ? prev.map((g) => (g.geofence_id === normalized.geofence_id ? normalized : g))
            : [normalized, ...prev];
          AsyncStorage.setItem('@safefamily_saved_geofences', JSON.stringify(next)).catch(() => {});
          return next;
        });
      }
    });

    telemetry.setOnTamperAlert((payload) => {
      if (payload?.deviceId) {
        setMembers((prev) =>
          prev.map((m) =>
            m.user_id === payload.deviceId || m.device_id === payload.deviceId || m.last_location?.device_id === payload.deviceId
              ? { ...m, status: 'AIRPLANE_MODE_ON', diagnostic_alert: payload.eventType || 'Tamper Alert' }
              : m
          )
        );
      }
    });

    telemetry.setOnSafetyTimer((payload) => {
      if (!payload) return;
      if (payload.timer) {
        setSafetyTimers((prev) => {
          const exists = prev.some((t) => t.id === payload.timer.id);
          const next = exists
            ? prev.map((t) => (t.id === payload.timer.id ? payload.timer : t))
            : [payload.timer, ...prev];
          AsyncStorage.setItem('@safefamily_safety_timers', JSON.stringify(next)).catch(() => {});
          return next;
        });
      } else if (payload.timerId && payload.action === 'deleted') {
        setSafetyTimers((prev) => {
          const next = prev.filter((t) => t.id !== payload.timerId);
          AsyncStorage.setItem('@safefamily_safety_timers', JSON.stringify(next)).catch(() => {});
          return next;
        });
      }
    });

    telemetry.setOnElderlyCheckIn((payload) => {
      if (!payload) return;
      if (payload.checkIn) {
        setElderlyCheckIns((prev) => {
          const exists = prev.some((c) => c.id === payload.checkIn.id);
          const next = exists
            ? prev.map((c) => (c.id === payload.checkIn.id ? payload.checkIn : c))
            : [payload.checkIn, ...prev];
          AsyncStorage.setItem('@safefamily_elderly_checkins', JSON.stringify(next)).catch(() => {});
          return next;
        });
      } else if (payload.id && payload.action === 'deleted') {
        setElderlyCheckIns((prev) => {
          const next = prev.filter((c) => c.id !== payload.id);
          AsyncStorage.setItem('@safefamily_elderly_checkins', JSON.stringify(next)).catch(() => {});
          return next;
        });
      }
    });

    telemetry.setOnHazardUpdated((payload) => {
      if (!payload) return;
      if (payload.action === 'deleted' && payload.hazardId) {
        setHazards((prev) => {
          const next = prev.filter((h) => h.id !== payload.hazardId);
          AsyncStorage.setItem('@safefamily_hazards', JSON.stringify(next)).catch(() => {});
          return next;
        });
      } else if (payload.hazard) {
        setHazards((prev) => {
          const exists = prev.some((h) => h.id === payload.hazard.id);
          const next = exists
            ? prev.map((h) => (h.id === payload.hazard.id ? payload.hazard : h))
            : [payload.hazard, ...prev];
          AsyncStorage.setItem('@safefamily_hazards', JSON.stringify(next)).catch(() => {});
          return next;
        });
      }
    });

    telemetry.setOnDeviceHealthAlert((payload) => {
      if (payload?.device) {
        setDevices((prev) => {
          const next = prev.map((d) => (d.id === payload.device.id ? { ...d, ...payload.device } : d));
          AsyncStorage.setItem('@safefamily_saved_devices', JSON.stringify(next)).catch(() => {});
          return next;
        });
      }
    });

    telemetry.connect();

    // Hydrate from unified backend REST API
    ApiService.getAlerts(circleId)
      .then((res) => {
        if (res?.alerts && res.alerts.length > 0) {
          mergeAlerts(res.alerts.map(normalizeServerAlert));
        }
      })
      .catch(() => {});

    ApiService.getMessages(circleId)
      .then((res) => {
        if (res?.messages && res.messages.length > 0) {
          mergeMessages(res.messages.map((m) => normalizeServerMessage(m, circleId)));
        }
      })
      .catch(() => {});

    ApiService.getGeofences(circleId)
      .then((res) => {
        if (res?.geofences && res.geofences.length > 0) {
          const normalized = res.geofences.map(normalizeServerGeofence);
          setGeofences(normalized);
          AsyncStorage.setItem('@safefamily_saved_geofences', JSON.stringify(normalized)).catch(() => {});
        }
      })
      .catch(() => {});

    ApiService.getDevices(circleId)
      .then((res) => {
        if (res?.devices && res.devices.length > 0) {
          setDevices(res.devices);
          AsyncStorage.setItem('@safefamily_saved_devices', JSON.stringify(res.devices)).catch(() => {});
        }
      })
      .catch(() => {});

    ApiService.getCircleDetails(circleId)
      .then((res) => {
        if (res?.circle?.inviteCode) {
          setActiveInviteCode(res.circle.inviteCode);
          AsyncStorage.setItem('@safefamily_active_invite_code', res.circle.inviteCode).catch(() => {});
        }
        if (res?.circle?.name) {
          setCircleName(res.circle.name);
        }
      })
      .catch(() => {});

    FamilyHubService.getInstance().syncFromCloud(circleId).catch(() => {});

    // Hydrate standout safety/privacy/elderly/hazards/AI states (server with local fallback)
    AsyncStorage.getItem('@safefamily_safety_timers').then((raw) => {
      if (raw) { try { const p = JSON.parse(raw); if (Array.isArray(p)) setSafetyTimers(p); } catch {} }
    }).catch(() => {});
    AsyncStorage.getItem('@safefamily_guest_passes').then((raw) => {
      if (raw) { try { const p = JSON.parse(raw); if (Array.isArray(p)) setGuestPasses(p); } catch {} }
    }).catch(() => {});
    AsyncStorage.getItem('@safefamily_elderly_checkins').then((raw) => {
      if (raw) { try { const p = JSON.parse(raw); if (Array.isArray(p)) setElderlyCheckIns(p); } catch {} }
    }).catch(() => {});
    AsyncStorage.getItem('@safefamily_hazards').then((raw) => {
      if (raw) { try { const p = JSON.parse(raw); if (Array.isArray(p)) setHazards(p); } catch {} }
    }).catch(() => {});

    ApiService.getSafetyTimers(circleId)
      .then((res) => {
        if (res?.timers) {
          setSafetyTimers(res.timers);
          AsyncStorage.setItem('@safefamily_safety_timers', JSON.stringify(res.timers)).catch(() => {});
        }
      })
      .catch(() => {});

    ApiService.getGuestPasses(circleId)
      .then((res) => {
        if (res?.passes) {
          setGuestPasses(res.passes);
          AsyncStorage.setItem('@safefamily_guest_passes', JSON.stringify(res.passes)).catch(() => {});
        }
      })
      .catch(() => {});

    ApiService.getElderlyCheckIns(circleId)
      .then((res) => {
        if (res?.checkIns) {
          setElderlyCheckIns(res.checkIns);
          AsyncStorage.setItem('@safefamily_elderly_checkins', JSON.stringify(res.checkIns)).catch(() => {});
        }
      })
      .catch(() => {});

    // Fetch real live weather directly from Open-Meteo (works standalone on phone without localhost server)
    const startupLat = currentLocationRef.current?.latitude ?? 28.1882;
    const startupLng = currentLocationRef.current?.longitude ?? 84.0621;
    WeatherService.fetchWeather(startupLat, startupLng)
      .then((w) => {
        if (w) {
          setLiveWeather(w);
          lastWeatherFetchRef.current = { time: Date.now(), lat: startupLat, lng: startupLng };
        }
      })
      .catch(() => {});

    ApiService.getHazards(circleId, startupLat, startupLng)
      .then((res) => {
        if (res?.hazards) {
          setHazards(res.hazards);
          AsyncStorage.setItem('@safefamily_hazards', JSON.stringify(res.hazards)).catch(() => {});
        }
      })
      .catch(() => {});

    ApiService.getAiFamilyPulse(circleId)
      .then((res) => {
        if (res?.pulse) setFamilyPulse(res.pulse);
      })
      .catch(() => {
        // Offline local pulse summary fallback
        setFamilyPulse({
          summary: 'All family members are connected. Tap to scan a flyer/receipt or build a smart grocery list.',
          highlights: [
            `${geofencesRef.current.filter((g) => g.is_active !== false).length} active safe zones monitored`,
            'Offline SMS SOS fallback ready with last GPS breadcrumb',
          ],
          generatedAt: Date.now(),
        });
      });

    // Firebase Cloud Real-Time Synchronization
    let unsubMembers: (() => void) | null = null;
    let unsubLocations: (() => void) | null = null;
    let unsubGeofences: (() => void) | null = null;
    let unsubAlerts: (() => void) | null = null;
    let unsubMessages: (() => void) | null = null;
    let unsubHub: (() => void) | null = null;
    let unsubDevices: (() => void) | null = null;
    let unsubCalls: (() => void) | null = null;
    let unsubSafetyTimers: (() => void) | null = null;
    let unsubElderlyCheckIns: (() => void) | null = null;
    let unsubHazards: (() => void) | null = null;
    let unsubGuestPasses: (() => void) | null = null;
    let unsubJoinRequests: (() => void) | null = null;
    let unsubEmergencies: (() => void) | null = null;

    // Track initial snapshot hydration so app launch doesn't spam old notifications
    let alertsHydrated = false;
    let seenAlertIds = new Set<string>();
    let messagesHydrated = false;
    let seenMessageIds = new Set<string>();
    let callsHydrated = false;
    let seenCallIds = new Set<string>();

    try {
      const prof = userProfileRef.current;
      FirebaseService.syncUserProfile(deviceId, {
        name: prof.name,
        phone: prof.phone,
        email: prof.email,
        role: prof.role,
        birthday: prof.birthday,
        avatarColor: prof.avatarColor,
        avatarUrl: prof.avatar_url,
        initial: prof.initial,
      }).catch(() => {});

      unsubMembers = FirebaseService.listenCircleMembers(circleId, (cloudMembers) => {
        setMembers((prev) => {
          const map = new Map<string, CircleMember>();
          prev.forEach((m) => {
            if (m.user_id !== deviceId) map.set(m.user_id, m);
          });
          cloudMembers.forEach((cm) => {
            if (cm.user_id === deviceId) return;
            const existing = map.get(cm.user_id);
            const resolvedAvatar = resolveCanonicalAvatar(cm.user_id, cm.avatar_url, existing?.avatar_url);
            const resolvedStatus =
              existing?.status_text && existing.status_text !== 'Joined circle' && cm.status_text === 'Joined circle'
                ? existing.status_text
                : (cm.status_text || existing?.status_text || 'Active now');
            map.set(cm.user_id, {
              ...(existing || {}),
              ...cm,
              name: cm.name && cm.name !== 'Family Member' ? cm.name : (existing?.name || cm.name || 'Family Member'),
              avatar_url: resolvedAvatar,
              avatar_initial: cm.avatar_initial || existing?.avatar_initial || (cm.name || existing?.name || 'M').charAt(0).toUpperCase(),
              color: cm.color || existing?.color || '#2F5FD0',
              status_text: resolvedStatus,
              location_name:
                existing?.location_name && existing.location_name !== 'Location pending' && cm.location_name === 'Location pending'
                  ? existing.location_name
                  : (cm.location_name || existing?.location_name || 'Location pending'),
              phone_number: cm.phone_number || existing?.phone_number || '',
              last_location: existing?.last_location || cm.last_location,
            });
          });
          return Array.from(map.values());
        });
      });

      unsubLocations = FirebaseService.listenCircleLocations(circleId, (cloudLocMembers) => {
        setMembers((prev) => {
          const map = new Map<string, CircleMember>();
          prev.forEach((m) => {
            if (m.user_id !== deviceId) map.set(m.user_id, m);
          });
          cloudLocMembers.forEach((cm) => {
            if (cm.user_id === deviceId) return;
            const existing = map.get(cm.user_id);
            const resolvedAvatar = resolveCanonicalAvatar(cm.user_id, existing?.avatar_url, cm.avatar_url);
            map.set(cm.user_id, {
              ...(existing || {}),
              ...cm,
              name: existing?.name && existing.name !== 'Family Member' ? existing.name : (cm.name || 'Family Member'),
              avatar_url: resolvedAvatar,
              avatar_initial: existing?.avatar_initial || cm.avatar_initial || (existing?.name || cm.name || 'M').charAt(0).toUpperCase(),
              color: existing?.color || cm.color || '#2F5FD0',
              phone_number: existing?.phone_number || cm.phone_number || '',
              email: existing?.email || cm.email || '',
              last_location: cm.last_location || existing?.last_location,
            });
          });
          return Array.from(map.values());
        });
      });

      unsubGeofences = FirebaseService.listenGeofences(circleId, (cloudZones) => {
        setGeofences(cloudZones);
      });

      unsubAlerts = FirebaseService.listenCircleAlerts(circleId, (cloudAlerts) => {
        if (cloudAlerts.length > 0) {
          mergeAlerts(cloudAlerts);
        }
        if (!alertsHydrated) {
          cloudAlerts.forEach((a) => seenAlertIds.add(a.id));
          alertsHydrated = true;
        } else {
          cloudAlerts.forEach((a) => {
            if (!seenAlertIds.has(a.id)) {
              seenAlertIds.add(a.id);
              if (a.userId !== deviceId && !a.dismissed) {
                NotificationService.notifyAlert(
                  a.title || 'OUR NEST Alert',
                  a.subtitle || 'Tap to view details',
                  a.type === 'sos' || a.type === 'danger'
                ).catch(() => {});
              }
            }
          });
        }
      });

      unsubMessages = FirebaseService.listenCircleMessages(circleId, (cloudMsgs) => {
        setMessages(cloudMsgs);
        if (!messagesHydrated) {
          cloudMsgs.forEach((m) => seenMessageIds.add(m.id));
          messagesHydrated = true;
        } else {
          cloudMsgs.forEach((m) => {
            if (!seenMessageIds.has(m.id)) {
              seenMessageIds.add(m.id);
              if (m.senderId !== deviceId) {
                NotificationService.notifyIncomingMessage(
                  m.senderName || 'Family Member',
                  m.text || '',
                  m.messageType === 'voice' || Boolean(m.audioUrl)
                ).catch(() => {});
              }
            }
          });
        }
      });

      unsubHub = FirebaseService.listenHubData(circleId, (remoteHub) => {
        if (remoteHub) {
          FamilyHubService.getInstance().applyRemoteHubData(circleId, remoteHub).catch(() => {});
          if (AppBlockerService.isSupported() && Array.isArray(remoteHub.kidAppControls)) {
            AppBlockerService.getEnforcedKidName().then((enforcedName) => {
              if (!enforcedName) return;
              const match = remoteHub.kidAppControls.find(
                (p: any) => String(p?.kidName || '').toLowerCase() === enforcedName.toLowerCase()
              );
              AppBlockerService.syncChildProfileToNative(match || null, Boolean(match)).catch(() => {});
            }).catch(() => {});
          }
        }
      });

      unsubDevices = FirebaseService.listenDevices(circleId, (cloudDevs) => {
        setDevices(cloudDevs as ConnectedDeviceItem[]);
      });

      unsubSafetyTimers = FirebaseService.listenSafetyTimers(circleId, (cloudTimers) => {
        setSafetyTimers(cloudTimers);
        AsyncStorage.setItem('@safefamily_safety_timers', JSON.stringify(cloudTimers)).catch(() => {});
      });

      unsubElderlyCheckIns = FirebaseService.listenElderlyCheckIns(circleId, (cloudCheckIns) => {
        setElderlyCheckIns(cloudCheckIns);
        AsyncStorage.setItem('@safefamily_elderly_checkins', JSON.stringify(cloudCheckIns)).catch(() => {});
      });

      unsubHazards = FirebaseService.listenHazards(circleId, (cloudHazards) => {
        setHazards(cloudHazards);
        AsyncStorage.setItem('@safefamily_hazards', JSON.stringify(cloudHazards)).catch(() => {});
      });

      unsubGuestPasses = FirebaseService.listenGuestPasses(circleId, (cloudPasses) => {
        setGuestPasses(cloudPasses);
        AsyncStorage.setItem('@safefamily_guest_passes', JSON.stringify(cloudPasses)).catch(() => {});
      });

      unsubJoinRequests = FirebaseService.listenCircleJoinRequests(circleId, (reqs) => {
        setJoinRequests(reqs);
      });

      unsubEmergencies = FirebaseService.listenEmergencies(circleId, (emergencies) => {
        const now = Date.now();
        // Find newest active SOS triggered by another member within the last 10 minutes
        const otherActive = emergencies.find(
          (e) =>
            e.userId &&
            e.userId !== deviceId &&
            now - Number(e.timestamp || 0) < 10 * 60 * 1000
        );
        if (otherActive) {
          setIncomingEmergency(otherActive);
          if (!silencedEmergencyIdsRef.current.has(otherActive.id)) {
            if (Platform.OS === 'android') {
              NativeModules.OurNestSos?.startAlarm?.(
                String(otherActive.senderName || 'Family Member'),
                String(otherActive.message || 'Triggered an Emergency SOS! Please respond immediately.'),
                otherActive.latitude != null ? String(Number(otherActive.latitude).toFixed(5)) : '',
                otherActive.longitude != null ? String(Number(otherActive.longitude).toFixed(5)) : '',
                otherActive.phone ? String(otherActive.phone) : '',
                String(otherActive.id || ''),
                String(circleId)
              );
            }
          }
        } else {
          setIncomingEmergency((prev: any) => {
            if (prev && prev.userId && prev.userId !== deviceId) {
              if (Platform.OS === 'android') {
                NativeModules.OurNestSos?.stopAlarm?.();
              }
              return null;
            }
            return prev;
          });
        }
      });

      unsubCalls = FirebaseService.listenCircleCalls(circleId, (cloudCalls) => {
        const now = Date.now();
        if (!callsHydrated) {
          cloudCalls.forEach((c) => seenCallIds.add(c.id));
          callsHydrated = true;
        } else {
          cloudCalls.forEach((c) => {
            if (!seenCallIds.has(c.id)) {
              seenCallIds.add(c.id);
              if (c.calleeId === deviceId && c.status === 'RINGING' && now - (c.timestamp || 0) < 120000) {
                NotificationService.notifyIncomingCall(c.callerName || 'Family Member').catch(() => {});
              }
            }
          });
        }
        // Surface the newest active RINGING/ACCEPTED call involving this user (ignore stale > 2h ACCEPTED calls)
        const live = cloudCalls.find(
          (c) =>
            (c.callerId === deviceId || c.calleeId === deviceId) &&
            ((c.status === 'ACCEPTED' && now - (c.timestamp || 0) < 2 * 60 * 60 * 1000) ||
              (c.status === 'RINGING' && now - (c.timestamp || 0) < 120000))
        );
        setActiveCall((prev) => {
          if (live) return live;
          if (prev) {
            const matched = cloudCalls.find((c) => c.id === prev.id);
            if (matched && matched.status !== 'RINGING' && matched.status !== 'ACCEPTED') {
              VoipCallEngine.endCall().catch(() => {});
              setVoipState('idle');
              setIsCallMuted(false);
              setIsCallSpeaker(false);
              return null;
            }
          }
          return null;
        });
      });
    } catch (e) {
      console.log('[GuardianContext] Firebase sync setup error:', e);
    }

    // 2. TravelTrackingService — SINGLE source of truth for driving trips & route breadcrumbs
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
    let hasSeededGeofenceState = false;
    const insideZonesStorageKey = `@safefamily_inside_zones_${circleId}_${deviceId}`;
    AsyncStorage.getItem(insideZonesStorageKey)
      .then((raw) => {
        if (raw) {
          const arr = JSON.parse(raw);
          if (Array.isArray(arr)) {
            previousInsideZoneIds = new Set(arr.filter((id) => typeof id === 'string'));
            hasSeededGeofenceState = true;
          }
        }
      })
      .catch(() => {});
    let hasAlertedLowBattery = false;
    let lastUiPingLat = 0;
    let lastUiPingLng = 0;
    let lastUiPingTime = 0;

    const locEngine = LocationEngine.getInstance();
    locEngine.init(deviceId, circleId, (ping) => {
      const now = ping.timestamp_epoch_ms || Date.now();
      MotionManager.getInstance().updateGpsSample(ping.speed_mps || 0, ping.altitude_meters || 0);

      // Check Ghost Mode expiration
      const currentGhost = ghostModeRef.current;
      let isGhostActive = currentGhost.enabled;
      if (isGhostActive && currentGhost.expiresAt && currentGhost.expiresAt < now) {
        isGhostActive = false;
        const expiredState: GhostModeSettings = { ...currentGhost, enabled: false, expiresAt: undefined };
        setGhostModeState(expiredState);
        ghostModeRef.current = expiredState;
        AsyncStorage.setItem('@safefamily_ghost_mode', JSON.stringify(expiredState)).catch(() => {});
      }

      // Throttle local React state updates & disk persistence to avoid UI/IO storms while stationary
      const movedFromUi =
        lastUiPingLat !== 0
          ? getHaversineDistance(lastUiPingLat, lastUiPingLng, ping.latitude, ping.longitude)
          : 999;
      if (movedFromUi >= 8 || now - lastUiPingTime >= 15000) {
        lastUiPingLat = ping.latitude;
        lastUiPingLng = ping.longitude;
        lastUiPingTime = now;
        setCurrentLocation(ping);
        OfflineSmsFallback.saveLastBreadcrumb(ping).catch(() => {});
        AsyncStorage.setItem('@safefamily_last_gps_ping', JSON.stringify(ping)).catch(() => {});
      }

      // Keep live weather synced with user's actual GPS (every 10m or >5km move)
      const prevW = lastWeatherFetchRef.current;
      const movedW = prevW.time > 0 ? getHaversineDistance(prevW.lat, prevW.lng, ping.latitude, ping.longitude) : 999999;
      if (now - prevW.time > 10 * 60 * 1000 || movedW > 5000) {
        lastWeatherFetchRef.current = { time: now, lat: ping.latitude, lng: ping.longitude };
        WeatherService.fetchWeather(ping.latitude, ping.longitude)
          .then((w) => { if (w) setLiveWeather(w); })
          .catch(() => {});
      }

      // Emergency bypass: active SOS or escalated Walk-Home timer overrides Ghost Mode privacy fuzzing
      const hasEscalatedTimer = safetyTimersRef.current.some(
        (t) => t.status === 'ESCALATED' && (t.userId === deviceId || t.userName === userProfileRef.current.name)
      );
      const effectivePrivacyMode: 'exact' | 'zone_only' | 'fuzzy' =
        isSOSActiveRef.current || hasEscalatedTimer || !isGhostActive
          ? 'exact'
          : currentGhost.mode || 'fuzzy';

      // Apply Privacy Mode (exact / zone_only / fuzzy) on outbound network telemetry
      let outboundPing: DeviceLocationPing = ping;
      let outboundStatusText: string | undefined = undefined;
      if (effectivePrivacyMode === 'fuzzy') {
        outboundPing = { ...ping, ...fuzzCoordinates(deviceId, ping.latitude, ping.longitude, currentGhost.diameterMeters) };
      } else if (effectivePrivacyMode === 'zone_only') {
        const matchedZone = geofencesRef.current.find((g) => {
          if (g.is_active === false || g.type === 'DANGER') return false;
          const zLat = g.center?.latitude ?? g.coordinates?.[0]?.latitude;
          const zLng = g.center?.longitude ?? g.coordinates?.[0]?.longitude;
          if (zLat === undefined || zLng === undefined) return false;
          return getHaversineDistance(ping.latitude, ping.longitude, zLat, zLng) <= (g.radius_meters || 180);
        });
        if (matchedZone) {
          const zLat = matchedZone.center?.latitude ?? matchedZone.coordinates?.[0]?.latitude ?? ping.latitude;
          const zLng = matchedZone.center?.longitude ?? matchedZone.coordinates?.[0]?.longitude ?? ping.longitude;
          outboundPing = { ...ping, latitude: zLat, longitude: zLng };
          outboundStatusText = `At ${matchedZone.name} (Zone Only)`;
        } else {
          outboundPing = { ...ping, ...fuzzCoordinates(deviceId, ping.latitude, ping.longitude, Math.max(1000, currentGhost.diameterMeters)) };
          outboundStatusText = 'In Transit · Zone Only';
        }
      }

      telemetry.sendLocationPing({
        ...outboundPing,
        ...(outboundStatusText ? { statusText: outboundStatusText } : {}),
        isGhost: effectivePrivacyMode !== 'exact',
      } as any);

      // TravelTrackingService handles breadcrumbs, driving telematics with route points, offline queueing
      travelService
        .handleLocationPing(ping, deviceId, circleId, userProfileRef.current.name)
        .catch(() => {});

      // Stream live GPS coordinates to Firebase Cloud Firestore
      FirebaseService.publishLocation(
        circleId,
        deviceId,
        outboundPing,
        userProfileRef.current.name,
        userProfileRef.current.role,
        userProfileRef.current.avatar_url,
        userProfileRef.current.avatarColor,
        { isGhost: effectivePrivacyMode !== 'exact', ghostRadiusMeters: currentGhost.diameterMeters }
      ).catch(() => {});

      // Do not auto-seed dummy geofences for real authenticated users
      hasAdaptedToUserLocation = true;

      // Live Geofence Evaluation (respecting settings.notifyPlaces) with 25m hysteresis
      const activeGeofences = geofencesRef.current;
      if (ping.latitude && ping.longitude && activeGeofences.length > 0) {
        const currentInsideIds = new Set<string>();
        const userName = userProfileRef.current.name;
        const notifyPlaces = settingsRef.current.notifyPlaces;
        const shouldSuppressAlerts = !hasSeededGeofenceState;

        for (const zone of activeGeofences) {
          if (zone.is_active === false) continue;
          const zLat = zone.center?.latitude ?? zone.coordinates?.[0]?.latitude;
          const zLng = zone.center?.longitude ?? zone.coordinates?.[0]?.longitude;
          if (zLat !== undefined && zLng !== undefined) {
            const dist = getHaversineDistance(ping.latitude, ping.longitude, zLat, zLng);
            const radius = zone.radius_meters || 150;
            const wasInside = previousInsideZoneIds.has(zone.geofence_id);
            const isInside = wasInside ? dist <= radius + 25 : dist <= radius;

            if (isInside) {
              currentInsideIds.add(zone.geofence_id);
              if (!shouldSuppressAlerts && !wasInside && notifyPlaces) {
                const isDanger = zone.type === 'DANGER';
                publishAlert({
                  circleId,
                  userId: deviceId,
                  userName,
                  type: isDanger ? 'danger' : 'arrival',
                  title: isDanger
                    ? `⚠️ WARNING: ${userName} entered Danger Zone!`
                    : `${userName} arrived at ${zone.name}`,
                  subtitle: isDanger
                    ? `Entered "${zone.name}" (Place to avoid)`
                    : 'Right on time · Safe arrival verified',
                  timestamp: Date.now(),
                  iconBg: isDanger ? '#FEE2E2' : '#DDF1EE',
                  iconStroke: isDanger ? '#EF4444' : '#0F7F72',
                  actionLabel: isDanger ? 'Call Member' : undefined,
                }).catch(() => {});

                if (!isDanger) {
                  logTimelineEvent('arrived', `Arrived at ${zone.name}`, `Arrived at ${zone.name}`).catch(() => {});
                }
              }
            }
          }
        }

        if (!shouldSuppressAlerts) {
          previousInsideZoneIds.forEach((prevId) => {
            if (!currentInsideIds.has(prevId) && notifyPlaces) {
              const exitedZone = activeGeofences.find((g) => g.geofence_id === prevId);
              if (exitedZone) {
                publishAlert({
                  circleId,
                  userId: deviceId,
                  userName,
                  type: 'departure',
                  title: `${userName} left ${exitedZone.name}`,
                  subtitle: 'On the move',
                  timestamp: Date.now(),
                  iconBg: '#E3EBFC',
                  iconStroke: '#2F5FD0',
                }).catch(() => {});
              }
            }
          });
        }

        const changed =
          shouldSuppressAlerts ||
          currentInsideIds.size !== previousInsideZoneIds.size ||
          Array.from(currentInsideIds).some((id) => !previousInsideZoneIds.has(id));
        previousInsideZoneIds = currentInsideIds;
        hasSeededGeofenceState = true;
        if (changed) {
          AsyncStorage.setItem(insideZonesStorageKey, JSON.stringify(Array.from(currentInsideIds))).catch(() => {});
        }
      }

      // Low Battery Detection (<= 15%, respecting settings.notifyBattery)
      if (ping.battery_percentage && ping.battery_percentage <= 15 && !hasAlertedLowBattery) {
        if (settingsRef.current.notifyBattery) {
          hasAlertedLowBattery = true;
          publishAlert({
            circleId,
            userId: deviceId,
            userName: userProfileRef.current.name,
            type: 'battery',
            title: `${userProfileRef.current.name}'s battery is critically low (${ping.battery_percentage}%)`,
            subtitle: 'Connect charger soon to keep live sharing active',
            timestamp: Date.now(),
            iconBg: '#FFF0C2',
            iconStroke: '#17203A',
          }).catch(() => {});
        }
      } else if (ping.battery_percentage && ping.battery_percentage > 25) {
        hasAlertedLowBattery = false;
      }
    });
    locEngine.startTracking().catch(() => {});

    // Persist background tracking context so headless Android wakes know who/where to log
    saveBackgroundTrackingContext({
      userId: deviceId,
      circleId,
      userName: userProfileRef.current.name || 'Member',
      role: userProfileRef.current.role,
      avatarColor: userProfileRef.current.avatarColor,
      avatarUrl: userProfileRef.current.avatar_url,
    }).catch(() => {});

    // Re-ensure GPS tracking & background service are alive and finalize stale sessions on foreground
    let bgResumeRetryTimer: ReturnType<typeof setTimeout> | null = null;
    let lastFgRetryMs = 0;
    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        const nowMs = Date.now();
        if (nowMs - lastFgRetryMs < 15000) return;
        lastFgRetryMs = nowMs;
        Location.getForegroundPermissionsAsync().then(({ status }) => {
          setLocationPermission(status === 'granted' ? 'granted' : 'denied');
          if (status === 'granted') {
            if (!LocationEngine.getInstance().isTracking()) {
              LocationEngine.getInstance().startTracking().catch(() => {});
            }
            startBackgroundLocationUpdates().catch(() => {});
            if (bgResumeRetryTimer) clearTimeout(bgResumeRetryTimer);
            bgResumeRetryTimer = setTimeout(() => {
              bgResumeRetryTimer = null;
              startBackgroundLocationUpdates().catch(() => {});
            }, 1500);
          }
        }).catch(() => {});
        TravelTrackingService.getInstance()
          .reloadFromStorage()
          .then(() =>
            TravelTrackingService.getInstance().checkAndFinalizeStaleSessions(
              deviceId,
              circleId,
              userProfileRef.current.name
            )
          )
          .catch(() => {});
      }
    });

    // Periodic 30s watchdog to finalize parked trips/activities even with no new GPS pings
    const finalizeWatchdog = setInterval(() => {
      TravelTrackingService.getInstance()
        .checkAndFinalizeStaleSessions(deviceId, circleId, userProfileRef.current.name)
        .catch(() => {});
    }, 30000);

    // 3. Motion Manager
    const motion = MotionManager.getInstance();
    motion.init((state) => {
      setCurrentMotionState(state);
      LocationEngine.getInstance().setMotionState(state).catch(() => {});
      if (settingsRef.current.crashDetection) {
        CrashDetector.getInstance().setDrivingMode(state === MotionState.DRIVING || state === MotionState.METRO);
      }
    });
    motion.startMotionMonitoring().catch(() => {});

    // 4. Crash Detection Engine (respects settings.crashDetection)
    const crash = CrashDetector.getInstance();
    crash.init((features) => {
      if (!settingsRef.current.crashDetection) return;
      setCrashFeatures(features);
      setIsCrashAlarmActive(true);
    });
    if (settingsRef.current.crashDetection) crash.start();

    // 5. Anti-Tamper Shield
    const tamper = AntiTamperManager.getInstance();
    tamper.init(deviceId, circleId, httpBase, (packet) => {
      setActiveTamperAlert(packet);
      setMembers((prev) =>
        prev.map((m) =>
          m.user_id === packet.device_id ||
          m.device_id === packet.device_id ||
          m.last_location?.device_id === packet.device_id
            ? { ...m, status: 'AIRPLANE_MODE_ON', diagnostic_alert: 'Airplane Mode / Connection Severed' }
            : m
        )
      );

      const userName = userProfileRef.current.name;
      const isAirplane = packet.event_type === EvasionEventType.AIRPLANE_MODE_TOGGLED;
      const isCellDisabled = packet.event_type === EvasionEventType.CELLULAR_DATA_DISABLED;
      const isBattLow = packet.event_type === EvasionEventType.BATTERY_DEPLETED;
      const timeStr = new Date(packet.timestamp_epoch_ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const latStr = (packet.last_known_latitude || 28.1882).toFixed(4);
      const lngStr = (packet.last_known_longitude || 84.0621).toFixed(4);

      let alertTitle = '';
      let alertSubtitle = '';
      if (isAirplane) {
        alertTitle = `✈️ Airplane Mode Alert: ${userName} went on airplane mode!`;
        alertSubtitle = `At ${timeStr} near ${latStr}, ${lngStr} · Offline`;
      } else if (isCellDisabled) {
        alertTitle = `📡 Connection Severed: ${userName} disabled data!`;
        alertSubtitle = `At ${timeStr} near ${latStr}, ${lngStr} · Disconnected`;
      } else if (isBattLow) {
        alertTitle = `🪫 Shutdown Warning: ${userName}'s phone shutting down!`;
        alertSubtitle = `At ${timeStr} near ${latStr}, ${lngStr} · Battery at ${packet.last_battery_pct}%`;
      }

      if (alertTitle && settingsRef.current.emergencyAlerts) {
        publishAlert({
          circleId,
          userId: deviceId,
          userName,
          type: isAirplane ? 'airplane' : isBattLow ? 'battery' : 'danger',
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

    // Location Services Disabled monitor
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
          publishAlert({
            circleId,
            userId: deviceId,
            userName: userProfileRef.current.name,
            type: 'danger',
            title: `🚨 Location Turned Off: ${userProfileRef.current.name} disabled location!`,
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

    // 6. WebRTC Ambient Audio Signaling
    const rtc = WebRTCManager.getInstance();
    rtc.disconnectSignaling();
    rtc.init(deviceId, circleId, `${wsBase}/ws/signaling`, (active) => {
      setIsAmbientAudioStreaming(active);
    });
    rtc.connectSignaling();

    return () => {
      unsubTripChange();
      unsubTripFinalized();
      if (unsubMembers) unsubMembers();
      if (unsubLocations) unsubLocations();
      if (unsubGeofences) unsubGeofences();
      if (unsubAlerts) unsubAlerts();
      if (unsubMessages) unsubMessages();
      if (unsubHub) unsubHub();
      if (unsubDevices) unsubDevices();
      if (unsubCalls) unsubCalls();
      if (unsubSafetyTimers) unsubSafetyTimers();
      if (unsubElderlyCheckIns) unsubElderlyCheckIns();
      if (unsubHazards) unsubHazards();
      if (unsubGuestPasses) unsubGuestPasses();
      if (unsubJoinRequests) unsubJoinRequests();
      if (unsubEmergencies) unsubEmergencies();
      telemetry.disconnect();
      rtc.disconnectSignaling();
      locEngine.stopTracking();
      motion.stopMonitoring();
      crash.stop();
      tamper.stopTamperShield();
      appStateSub.remove();
      if (bgResumeRetryTimer) clearTimeout(bgResumeRetryTimer);
      clearInterval(finalizeWatchdog);
      clearInterval(locationStatusInterval);
    };
  }, [deviceId, circleId]);

  // Auth & Account Actions
  const signUpWithEmail = async (params: {
    name: string;
    email: string;
    password: string;
    role: string;
    phone?: string;
    avatarColor?: string;
  }) => {
    setCirclesResolved(false);
    await FirebaseService.signUpWithEmail(params);
  };

  const signInWithEmail = async (email: string, password: string) => {
    setCirclesResolved(false);
    await FirebaseService.signInWithEmail(email, password);
  };

  const sendPasswordReset = async (email: string) => {
    await FirebaseService.sendPasswordReset(email);
  };

  const signInWithGoogle = async () => {
    setCirclesResolved(false);
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const response = await GoogleSignin.signIn();
    if (response.type === 'cancelled') {
      return;
    }
    const idToken = response.data?.idToken || (response as any)?.idToken;
    if (!idToken) {
      throw new Error('Google Sign-In did not return an ID token. Please try again.');
    }
    await FirebaseService.signInWithGoogleIdToken(idToken);
  };

  const clearAllLocalUserStorage = async () => {
    try {
      await TravelTrackingService.getInstance().clearLocalState();
    } catch {}
    try {
      const allKeys = await AsyncStorage.getAllKeys();
      const appKeys = allKeys.filter(
        (k) => k.startsWith('@safefamily_') || k.startsWith('@ournest_')
      );
      if (appKeys.length > 0) {
        await AsyncStorage.multiRemove(appKeys);
      }
    } catch {}
    dismissedAlertIdsRef.current.clear();
  };

  const signOut = async () => {
    await stopBackgroundLocationUpdates().catch(() => {});
    await clearBackgroundTrackingContext().catch(() => {});
    await GoogleSignin.signOut().catch(() => {});
    await FirebaseService.signOutUser();
    setCirclesResolved(false);
    setActiveCall(null);
    setMembers([]);
    setGeofences([]);
    setAlerts([]);
    setDevices([]);
    setSafetyTimers([]);
    setElderlyCheckIns([]);
    setHazards([]);
    await clearAllLocalUserStorage();
  };

  const deleteAccount = async () => {
    await stopBackgroundLocationUpdates().catch(() => {});
    await clearBackgroundTrackingContext().catch(() => {});
    const cids = userCircles.map((c) => c.id);
    if (circleId && !cids.includes(circleId)) cids.push(circleId);
    await FirebaseService.deleteCurrentAccount(cids);
    setCirclesResolved(false);
    setActiveCall(null);
    setMembers([]);
    setGeofences([]);
    setAlerts([]);
    setDevices([]);
    setSafetyTimers([]);
    setElderlyCheckIns([]);
    setHazards([]);
    await clearAllLocalUserStorage();
  };

  // Member-to-Member WebRTC VoIP Audio Calling Actions
  const toggleCallMute = () => {
    setIsCallMuted((prev) => {
      const next = !prev;
      VoipCallEngine.setMuted(next);
      return next;
    });
  };

  const toggleCallSpeaker = () => {
    setIsCallSpeaker((prev) => {
      const next = !prev;
      VoipCallEngine.setSpeaker(next).catch(() => {});
      return next;
    });
  };

  const startMemberCall = async (member: CircleMember) => {
    if (!circleId || !deviceId) throw new Error('Join a family circle first to call members.');
    setIsCallMuted(false);
    setIsCallSpeaker(false);
    const session = await FirebaseService.startCall(circleId, {
      callerId: deviceId,
      callerName: userProfileRef.current.name || 'Member',
      calleeId: member.user_id,
      calleeName: member.name || 'Family Member',
      callerPhone: userProfileRef.current.phone || undefined,
      calleePhone: member.phone_number || undefined,
    });
    setActiveCall(session);
    VoipCallEngine.startOutgoingCall(circleId, session.id, (st) => {
      setVoipState(st);
    }).catch((err) => {
      console.log('[VoipCallEngine] Outgoing call error:', err?.message || err);
      setVoipState('failed');
    });
  };

  const acceptIncomingCall = async () => {
    if (!activeCall || !circleId) return;
    setIsCallMuted(false);
    setIsCallSpeaker(false);
    setActiveCall({ ...activeCall, status: 'ACCEPTED' });
    try {
      await VoipCallEngine.acceptIncomingCall(circleId, activeCall.id, (st) => {
        setVoipState(st);
      });
    } catch (err: any) {
      console.log('[VoipCallEngine] Accept call error:', err?.message || err);
      setVoipState('failed');
      setActiveCall(null);
      await VoipCallEngine.endCall().catch(() => {});
      await FirebaseService.updateCallStatus(circleId, activeCall.id, 'ENDED').catch(() => {});
    }
  };

  const declineIncomingCall = async () => {
    if (!activeCall || !circleId) return;
    const callId = activeCall.id;
    setActiveCall(null);
    setVoipState('idle');
    setIsCallMuted(false);
    setIsCallSpeaker(false);
    await VoipCallEngine.endCall().catch(() => {});
    await FirebaseService.updateCallStatus(circleId, callId, 'DECLINED');
  };

  const endActiveCall = async () => {
    if (!activeCall || !circleId) return;
    const callId = activeCall.id;
    setActiveCall(null);
    setVoipState('idle');
    setIsCallMuted(false);
    setIsCallSpeaker(false);
    await VoipCallEngine.endCall().catch(() => {});
    await FirebaseService.updateCallStatus(circleId, callId, 'ENDED');
  };

  // Circle CRUD Actions
  const switchCircle = async (newCircleId: string, newCircleName: string, inviteCode?: string) => {
    setCircleId(newCircleId);
    setCircleName(newCircleName);
    setMembers([]);
    setMessages([]);
    setAlerts([]);
    setGeofences([]);
    setDevices([]);
    if (inviteCode) {
      setActiveInviteCode(inviteCode);
      await AsyncStorage.setItem('@safefamily_active_invite_code', inviteCode);
    }
    if (deviceId) {
      await AsyncStorage.setItem(`@safefamily_active_circle_id_${deviceId}`, newCircleId);
    }
    await AsyncStorage.setItem('@safefamily_active_circle_id', newCircleId);
    await AsyncStorage.setItem('@safefamily_active_circle_name', newCircleName);
  };

  const createCircle = async (name: string) => {
    if (!deviceId) throw new Error('Please sign in first.');
    const trimmed = name.trim() || 'Our Family';
    let serverRes: any = null;
    try {
      serverRes = await ApiService.createCircle(trimmed, deviceId, userProfileRef.current.role, userProfileRef.current.name);
    } catch {}

    const prof = userProfileRef.current;
    const fbRes = await FirebaseService.createCircle(
      trimmed,
      deviceId,
      prof.role,
      serverRes?.circle?.inviteCode,
      {
        name: prof.name,
        email: prof.email,
        phone: prof.phone,
        avatarColor: prof.avatarColor,
        avatarUrl: prof.avatar_url,
        initial: prof.initial,
      }
    );

    const finalId = fbRes.circleId;
    const finalCode = fbRes.inviteCode;
    const finalName = fbRes.name;

    setCircleId(finalId);
    setCircleName(finalName);
    setActiveInviteCode(finalCode);
    setCirclesResolved(true);
    setUserCircles((prev) => {
      if (prev.some((c) => c.id === finalId)) return prev;
      return [
        { id: finalId, name: finalName, memberCount: 1, description: `Family Network · ${prof.role}`, inviteCode: finalCode, role: prof.role },
        ...prev,
      ];
    });
    await AsyncStorage.setItem(`@safefamily_active_circle_id_${deviceId}`, finalId);
    await AsyncStorage.setItem('@safefamily_active_circle_id', finalId);
    await AsyncStorage.setItem('@safefamily_active_circle_name', finalName);
    await AsyncStorage.setItem('@safefamily_active_invite_code', finalCode);
    return { circleId: finalId, inviteCode: finalCode, name: finalName };
  };

  // Approval-based Join Nest: sends a PENDING request; ANY member can accept/decline.
  // Requester is NOT added until a member approves (at which point listenUserCircles enters live).
  const joinCircle = async (inviteCode: string) => {
    if (!deviceId) throw new Error('Please sign in first.');
    const code = inviteCode.trim().toUpperCase();
    const prof = userProfileRef.current;
    const result = await FirebaseService.joinCircleByCode(
      code,
      deviceId,
      prof.role,
      prof.name,
      {
        email: prof.email,
        phone: prof.phone,
        avatarColor: prof.avatarColor,
        avatarUrl: prof.avatar_url,
        initial: prof.initial,
      }
    );

    if (result.status === 'ALREADY_MEMBER') {
      setCircleId(result.circleId);
      setCircleName(result.name);
      setActiveInviteCode(result.inviteCode);
      setCirclesResolved(true);
      setUserCircles((prev) => {
        if (prev.some((c) => c.id === result.circleId)) return prev;
        return [
          {
            id: result.circleId,
            name: result.name,
            memberCount: 2,
            description: `Family Network · ${prof.role}`,
            inviteCode: result.inviteCode,
            role: prof.role,
          },
          ...prev,
        ];
      });
      await AsyncStorage.setItem(`@safefamily_active_circle_id_${deviceId}`, result.circleId);
      await AsyncStorage.setItem('@safefamily_active_circle_id', result.circleId);
      await AsyncStorage.setItem('@safefamily_active_circle_name', result.name);
      await AsyncStorage.setItem('@safefamily_active_invite_code', result.inviteCode);
    }

    return result;
  };

  const respondToJoinRequest = async (requesterId: string, decision: 'APPROVE' | 'DECLINE') => {
    if (!circleId) throw new Error('No active Nest.');
    return FirebaseService.respondToJoinRequest(circleId, requesterId, decision);
  };

  const updateCircleName = async (newName: string) => {
    if (!newName.trim()) return;
    const trimmed = newName.trim();
    setCircleName(trimmed);
    setUserCircles((prev) => prev.map((c) => (c.id === circleId ? { ...c, name: trimmed } : c)));
    await AsyncStorage.setItem('@safefamily_active_circle_name', trimmed);
    await Promise.all([
      ApiService.updateCircleName(circleId, trimmed).catch(() => {}),
      FirebaseService.updateCircleName(circleId, deviceId, trimmed).catch(() => {}),
    ]);
  };

  const deleteCurrentCircle = async () => {
    const oldCircleId = circleId;
    await Promise.all([
      ApiService.deleteCircle(oldCircleId, deviceId).catch(() => {}),
      FirebaseService.deleteCircle(oldCircleId, deviceId).catch(() => {}),
    ]);
    const remaining = userCircles.filter((c) => c.id !== oldCircleId);
    setUserCircles(remaining);
    if (remaining.length > 0) {
      const next = remaining[0];
      setCircleId(next.id);
      setCircleName(next.name);
      setActiveInviteCode(next.inviteCode || '');
      if (deviceId) await AsyncStorage.setItem(`@safefamily_active_circle_id_${deviceId}`, next.id);
    } else {
      setCircleId('');
      setCircleName('');
      setActiveInviteCode('');
      setMembers([]);
      setGeofences([]);
      setDevices([]);
      setMessages([]);
      setAlerts([]);
    }
  };

  // Alert Actions
  const publishAlert = async (alert: Omit<CloudAlert, 'id'>) => {
    const optimistic: CloudAlert = {
      ...alert,
      id: `alert-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      circleId,
      timestamp: alert.timestamp || Date.now(),
    };
    mergeAlerts([optimistic]);

    const [fbId, serverRes] = await Promise.all([
      FirebaseService.publishAlert(circleId, alert).catch(() => undefined),
      ApiService.publishAlert(circleId, alert).catch(() => undefined),
    ]);
    const finalId = fbId || serverRes?.alert?.id;
    if (finalId && finalId !== optimistic.id) {
      setAlerts((prev) =>
        prev.map((a) => (a.id === optimistic.id ? { ...a, id: finalId } : a))
      );
    }
  };

  const dismissAlert = (alertId: string) => {
    dismissedAlertIdsRef.current.add(alertId);
    AsyncStorage.setItem(
      '@safefamily_dismissed_alerts',
      JSON.stringify(Array.from(dismissedAlertIdsRef.current).slice(-200))
    ).catch(() => {});
    setAlerts((prev) => prev.filter((a) => a.id !== alertId));
    ApiService.dismissAlert(circleId, alertId).catch(() => {});
    FirebaseService.deleteAlert(circleId, alertId).catch(() => {});
  };

  // Messaging Actions
  const sendMessage = async (
    text: string,
    imageUrl?: string,
    threadId: string = 'group',
    recipientId?: string,
    media?: { messageType?: 'text' | 'image' | 'voice'; audioUrl?: string; audioDurationSec?: number }
  ) => {
    if (!circleId || !deviceId) throw new Error('Join a family circle before sending messages.');
    if (!text?.trim() && !imageUrl && !media?.audioUrl) return;
    const messageType: 'text' | 'image' | 'voice' =
      media?.messageType || (media?.audioUrl ? 'voice' : imageUrl ? 'image' : 'text');
    const cleanText = (text || (messageType === 'voice' ? 'Voice note' : imageUrl ? 'Photo' : '')).trim();
    const prof = userProfileRef.current;

    const optimistic: CloudChatMessage = {
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      circleId,
      senderId: deviceId,
      senderName: prof.name || 'Member',
      senderRole: prof.role,
      threadId,
      recipientId,
      avatarColor: prof.avatarColor,
      avatarInitial: prof.initial,
      messageType,
      text: cleanText,
      imageUrl,
      audioUrl: media?.audioUrl,
      audioDurationSec: media?.audioDurationSec,
      timestamp: Date.now(),
    };
    mergeMessages([optimistic]);

    // Firebase Firestore is the authoritative real-time backend for chat
    const fbMsgId = await FirebaseService.sendChatMessage(circleId, {
      senderId: deviceId,
      senderName: prof.name || 'Member',
      senderRole: prof.role,
      threadId,
      recipientId,
      avatarColor: prof.avatarColor,
      avatarInitial: prof.initial,
      messageType,
      text: cleanText,
      imageUrl,
      audioUrl: media?.audioUrl,
      audioDurationSec: media?.audioDurationSec,
    });
    if (fbMsgId && fbMsgId !== optimistic.id) {
      setMessages((prev) =>
        prev.map((m) => (m.id === optimistic.id ? { ...m, id: fbMsgId } : m))
      );
    }

    // Mirror to REST API best-effort (never blocks or breaks chat)
    ApiService.sendMessage(circleId, {
      senderId: deviceId,
      senderName: prof.name || 'Member',
      senderRole: prof.role,
      threadId,
      recipientId,
      avatarColor: prof.avatarColor,
      avatarInitial: prof.initial,
      text: cleanText,
      imageUrl,
    }).catch(() => {});
  };

  const clearMessages = async (threadId?: string) => {
    setMessages((prev) =>
      threadId ? prev.filter((m) => (m.threadId || 'group') !== threadId) : []
    );
    await FirebaseService.clearChatMessages(circleId, threadId).catch(() => {});
  };

  // Paired Devices CRUD
  const addDevice = async (payload: { name: string; type: 'WATCH' | 'TAG' | 'OBD' | 'TRACKER'; assignedTo: string }) => {
    const tempId = `dev-${Date.now()}`;
    const newDev: ConnectedDeviceItem = {
      id: tempId,
      name: payload.name.trim(),
      type: payload.type,
      assignedTo: payload.assignedTo,
      battery: 100,
      status: 'ONLINE',
      lastSync: 'Paired just now',
    };
    setDevices((prev) => {
      const next = [...prev, newDev];
      AsyncStorage.setItem('@safefamily_saved_devices', JSON.stringify(next)).catch(() => {});
      return next;
    });
    const res = await ApiService.addDevice(circleId, newDev).catch(() => null);
    const finalDev: ConnectedDeviceItem = res?.device ? { ...newDev, ...res.device } : newDev;
    if (finalDev.id !== tempId) {
      setDevices((prev) => {
        const next = prev.map((d) => (d.id === tempId ? finalDev : d));
        AsyncStorage.setItem('@safefamily_saved_devices', JSON.stringify(next)).catch(() => {});
        return next;
      });
    }
    FirebaseService.saveDevice(circleId, finalDev).catch(() => {});
  };

  const removeDevice = async (targetDeviceId: string) => {
    setDevices((prev) => {
      const next = prev.filter((d) => d.id !== targetDeviceId);
      AsyncStorage.setItem('@safefamily_saved_devices', JSON.stringify(next)).catch(() => {});
      return next;
    });
    await Promise.all([
      ApiService.deleteDevice(circleId, targetDeviceId).catch(() => {}),
      FirebaseService.deleteDevice(circleId, targetDeviceId).catch(() => {}),
    ]);
  };

  const pingDevice = async (targetDeviceId: string) => {
    let updatedDev: ConnectedDeviceItem | null = null;
    setDevices((prev) => {
      const next = prev.map((d) => {
        if (d.id === targetDeviceId) {
          updatedDev = { ...d, lastSync: 'Pinged just now', status: 'ONLINE' };
          return updatedDev;
        }
        return d;
      });
      AsyncStorage.setItem('@safefamily_saved_devices', JSON.stringify(next)).catch(() => {});
      return next;
    });
    if (circleId && updatedDev) {
      await FirebaseService.saveDevice(circleId, updatedDev).catch(() => {});
    }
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
      title: `Drive with ${userProfileRef.current.name}`,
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
    await Promise.all([
      FirebaseService.logTimelineEvent(circleId, {
        userId: deviceId,
        userName: userProfileRef.current.name,
        type,
        title,
        description,
        time: timeStr,
        timestamp: Date.now(),
        latitude: currentLocation?.latitude,
        longitude: currentLocation?.longitude,
        speed: currentLocation?.speed_mps,
      }).catch(() => {}),
      ApiService.logTimelineEvent(circleId, {
        userId: deviceId,
        eventType: type.toUpperCase(),
        title,
        locationName: description,
        startTime: new Date().toISOString(),
        distanceKm: 0,
        topSpeedKmh: Math.round((currentLocation?.speed_mps || 0) * 3.6),
      }).catch(() => {}),
    ]);
  };

  const sendOfflineSmsSOS = async (): Promise<boolean> => {
    const crumb = await OfflineSmsFallback.getLastBreadcrumb();
    const lat = currentLocation?.latitude ?? crumb?.latitude ?? 28.1882;
    const lng = currentLocation?.longitude ?? crumb?.longitude ?? 84.0621;
    const battery = currentLocation?.battery_percentage ?? crumb?.batteryPct ?? 100;
    const hub = await FamilyHubService.getInstance().getHubData(circleId).catch(() => null);
    const phones = await OfflineSmsFallback.getEmergencySmsContacts(members, hub?.iceCards || []);
    const body = OfflineSmsFallback.buildSosSmsBody(
      userProfileRef.current.name,
      lat,
      lng,
      battery,
      crumb?.timestamp || Date.now()
    );
    return OfflineSmsFallback.dispatchOfflineSosSms(phones, body);
  };

  const triggerSOS = async (customMessage?: string) => {
    setIsSOSActive(true);
    const lat = currentLocation?.latitude ?? 28.1882;
    const lng = currentLocation?.longitude ?? 84.0621;
    const senderName = userProfileRef.current.name || 'Family Member';
    const message = (
      customMessage || `${senderName} triggered an Emergency SOS! Please respond immediately.`
    ).trim();

    // Automatic offline SMS fallback if device lacks network connectivity
    try {
      const net = await Network.getNetworkStateAsync();
      if (!net.isConnected || net.isInternetReachable === false) {
        sendOfflineSmsSOS().catch(() => {});
      }
    } catch {}

    TelemetryClient.getInstance().triggerSOS(lat, lng, circleId, deviceId);
    ApiService.triggerEmergency(circleId, {
      userId: deviceId,
      emergencyType: 'SOS',
      latitude: lat,
      longitude: lng,
    }).catch(() => {});
    FirebaseService.triggerSOS(circleId, deviceId, lat, lng, {
      senderName,
      message,
      phone: userProfileRef.current.phone,
    })
      .then((id) => {
        activeEmergencyIdRef.current = id;
      })
      .catch(() => {});

    publishAlert({
      circleId,
      userId: deviceId,
      userName: senderName,
      type: 'sos',
      title: `🚨 EMERGENCY: ${senderName} triggered SOS!`,
      subtitle: message,
      timestamp: Date.now(),
      iconBg: '#FEE2E2',
      iconStroke: '#EF4444',
      actionLabel: 'Call 911',
    }).catch(() => {});

    logTimelineEvent('sos', 'SOS Emergency Alert', message).catch(() => {});

    await EmergencyVoiceOverride.getInstance().activateEmergencyOverride({
      enableSpeakerphone: true,
      maxVolume: true,
      callerName: 'GuardianNet SOS',
    });
    await WebRTCManager.getInstance().startAmbientAudioStream('user-parent-1');
  };

  const updateSosMessage = async (message: string) => {
    const clean = message.trim();
    if (!clean || !circleId) return;
    if (activeEmergencyIdRef.current) {
      await FirebaseService.updateEmergencyMessage(circleId, activeEmergencyIdRef.current, clean);
    }
    publishAlert({
      circleId,
      userId: deviceId,
      userName: userProfileRef.current.name || 'Family Member',
      type: 'sos',
      title: `SOS Update from ${userProfileRef.current.name || 'Family Member'}`,
      subtitle: clean,
      timestamp: Date.now(),
      iconBg: '#FEE2E2',
      iconStroke: '#EF4444',
      actionLabel: 'Call 911',
    }).catch(() => {});
  };

  const silenceIncomingSOS = () => {
    if (incomingEmergency?.id) {
      silencedEmergencyIdsRef.current.add(String(incomingEmergency.id));
    }
    setIncomingEmergency(null);
    if (Platform.OS === 'android') {
      NativeModules.OurNestSos?.stopAlarm?.();
    }
  };

  const cancelSOS = async () => {
    const emId = activeEmergencyIdRef.current;
    activeEmergencyIdRef.current = null;
    setIsSOSActive(false);
    setIncomingEmergency(null);
    if (Platform.OS === 'android') {
      NativeModules.OurNestSos?.stopAlarm?.();
    }
    TelemetryClient.getInstance().cancelSOS(circleId, deviceId);
    ApiService.cancelEmergency(circleId, { userId: deviceId }).catch(() => {});
    FirebaseService.resolveSOS(circleId, emId || undefined).catch(() => {});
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

  const triggerParentVoiceOverride = async (targetUserId: string, phrase?: string) => {
    console.log(`[ParentOverride] Dispatching forced call to ${targetUserId}`);
    await ApiService.triggerVoiceOverride({
      requester_user_id: deviceId,
      target_device_id: targetUserId,
      circle_id: circleId,
      enable_speakerphone: true,
      max_volume: true,
      phrase,
    }).catch(() => {});
    if (phrase) {
      WebRTCManager.getInstance().sendBroadcastPhrase(targetUserId, phrase);
    }
  };

  const startAmbientAudio = async (targetParentId: string) => {
    await WebRTCManager.getInstance().startAmbientAudioStream(targetParentId);
  };

  const stopAmbientAudio = () => {
    WebRTCManager.getInstance().stopAmbientAudioStream();
  };

  // Geofence CRUD (immutable updates!)
  const addGeofence = async (zone: GeofenceZone) => {
    const tempId = zone.geofence_id;
    setGeofences((prev) => {
      const next = [zone, ...prev];
      AsyncStorage.setItem('@safefamily_saved_geofences', JSON.stringify(next)).catch(() => {});
      return next;
    });
    try {
      const lat = zone.center?.latitude ?? zone.coordinates?.[0]?.latitude ?? 0;
      const lng = zone.center?.longitude ?? zone.coordinates?.[0]?.longitude ?? 0;
      const [fbId, res] = await Promise.all([
        FirebaseService.addGeofence(circleId, {
          name: zone.name,
          latitude: lat,
          longitude: lng,
          radiusMeters: zone.radius_meters,
          color: zone.color,
          icon: zone.icon,
          type: zone.type,
        }).catch(() => undefined),
        ApiService.createGeofence(circleId, {
          name: zone.name,
          latitude: lat,
          longitude: lng,
          radiusMeters: zone.radius_meters,
          color: zone.color,
          icon: zone.icon,
          type: zone.type,
        }).catch(() => undefined),
      ]);

      const persistedId = res?.geofence?.id || fbId;
      if (persistedId && persistedId !== tempId) {
        setGeofences((prev) => {
          const next = prev.map((g) => (g.geofence_id === tempId ? { ...g, geofence_id: persistedId } : g));
          AsyncStorage.setItem('@safefamily_saved_geofences', JSON.stringify(next)).catch(() => {});
          return next;
        });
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
      const lat = zone.center?.latitude ?? zone.coordinates?.[0]?.latitude ?? 0;
      const lng = zone.center?.longitude ?? zone.coordinates?.[0]?.longitude ?? 0;
      const updates = {
        name: zone.name,
        latitude: lat,
        longitude: lng,
        radiusMeters: zone.radius_meters,
        color: zone.color,
        icon: zone.icon,
        type: zone.type,
        isActive: zone.is_active,
      };
      await Promise.all([
        FirebaseService.updateGeofence(circleId, zone.geofence_id, updates).catch(() => {}),
        ApiService.updateGeofence(zone.geofence_id, updates).catch(() => {}),
      ]);
    } catch (e) {
      console.log('[GuardianContext] Failed updating geofence on backend', e);
    }
  };

  const toggleGeofence = async (id: string) => {
    const target = geofencesRef.current.find((g) => g.geofence_id === id);
    const newActive = target ? !target.is_active : true;
    setGeofences((prev) => {
      const next = prev.map((g) => (g.geofence_id === id ? { ...g, is_active: newActive } : g));
      AsyncStorage.setItem('@safefamily_saved_geofences', JSON.stringify(next)).catch(() => {});
      return next;
    });
    await Promise.all([
      FirebaseService.updateGeofence(circleId, id, { isActive: newActive }).catch(() => {}),
      ApiService.updateGeofence(id, { isActive: newActive }).catch(() => {}),
    ]);
  };

  const deleteGeofence = async (id: string) => {
    setGeofences((prev) => {
      const next = prev.filter((g) => g.geofence_id !== id);
      AsyncStorage.setItem('@safefamily_saved_geofences', JSON.stringify(next)).catch(() => {});
      return next;
    });
    await Promise.all([
      FirebaseService.deleteGeofence(circleId, id).catch(() => {}),
      ApiService.deleteGeofence(id).catch(() => {}),
    ]);
  };

  const simulateMotionChange = (state: MotionState) => {
    setCurrentMotionState(state);
    LocationEngine.getInstance().setMotionState(state);
  };

  const simulateTamperEvent = (code: number) => {
    AntiTamperManager.getInstance().triggerLastGaspDispatch(code);
  };

  // --- Standout Feature Actions ---
  const persistTimers = (next: any[]) => {
    setSafetyTimers(next);
    AsyncStorage.setItem('@safefamily_safety_timers', JSON.stringify(next)).catch(() => {});
  };

  const startSafetyTimer = async (payload: { destinationName: string; destLat?: number; destLng?: number; durationMin: number; safePin?: string }) => {
    const optimistic = {
      id: `timer-local-${Date.now()}`,
      circleId,
      userId: deviceId,
      userName: userProfileRef.current.name,
      destinationName: payload.destinationName,
      destLat: payload.destLat,
      destLng: payload.destLng,
      durationMin: payload.durationMin,
      safePin: payload.safePin || null,
      status: 'ACTIVE',
      expiresAt: new Date(Date.now() + payload.durationMin * 60000).toISOString(),
      createdAt: new Date().toISOString(),
    };
    persistTimers([optimistic, ...safetyTimersRef.current]);
    FirebaseService.saveSafetyTimer(circleId, optimistic).catch(() => {});
    try {
      const res = await ApiService.createSafetyTimer(circleId, {
        userId: deviceId,
        userName: userProfileRef.current.name,
        ...payload,
      });
      if (res?.timer) {
        persistTimers(safetyTimersRef.current.map((t) => (t.id === optimistic.id ? res.timer : t)));
      }
    } catch {}
  };

  const completeSafetyTimer = async (id: string, pin?: string) => {
    const existing = safetyTimersRef.current.find((t) => t.id === id);
    if (existing?.safePin && String(existing.safePin) !== String(pin || '').trim()) {
      throw new Error('Incorrect Safety PIN. Enter the PIN you set when starting this timer.');
    }
    const updatedTimer = existing
      ? { ...existing, status: 'COMPLETED', completedAt: new Date().toISOString() }
      : { id, status: 'COMPLETED', completedAt: new Date().toISOString() };
    FirebaseService.saveSafetyTimer(circleId, updatedTimer).catch(() => {});
    try {
      const res = await ApiService.checkInSafetyTimer(circleId, id, pin);
      if (res?.timer) {
        persistTimers(safetyTimersRef.current.map((t) => (t.id === id ? res.timer : t)));
        return;
      }
    } catch (e: any) {
      if (e?.message && /pin/i.test(e.message)) throw e;
    }
    persistTimers(safetyTimersRef.current.map((t) => (t.id === id ? { ...t, status: 'COMPLETED' } : t)));
  };

  const extendSafetyTimer = async (id: string, extraMinutes: number = 10) => {
    const target = safetyTimersRef.current.find((t) => t.id === id);
    const nextExpiresAt = target
      ? new Date(Math.max(Date.now(), new Date(target.expiresAt).getTime()) + extraMinutes * 60000).toISOString()
      : new Date(Date.now() + extraMinutes * 60000).toISOString();
    persistTimers(
      safetyTimersRef.current.map((t) =>
        t.id === id ? { ...t, status: 'ACTIVE', expiresAt: nextExpiresAt } : t
      )
    );
    if (target) {
      FirebaseService.saveSafetyTimer(circleId, { ...target, status: 'ACTIVE', expiresAt: nextExpiresAt }).catch(() => {});
    }
    try {
      const res = await ApiService.extendSafetyTimer(circleId, id, extraMinutes);
      if (res?.timer) persistTimers(safetyTimersRef.current.map((t) => (t.id === id ? res.timer : t)));
    } catch {}
  };

  const escalateSafetyTimer = async (id: string) => {
    const t = safetyTimersRef.current.find((x) => x.id === id);
    persistTimers(safetyTimersRef.current.map((x) => (x.id === id ? { ...x, status: 'ESCALATED' } : x)));
    if (t) {
      FirebaseService.saveSafetyTimer(circleId, { ...t, status: 'ESCALATED' }).catch(() => {});
    }
    publishAlert({
      circleId,
      userId: deviceId,
      userName: t?.userName || userProfileRef.current.name,
      type: 'sos',
      title: `🚨 Walk-Home Timer Escalated: ${t?.userName || userProfileRef.current.name}`,
      subtitle: `Overdue arriving at ${t?.destinationName || 'destination'} · Live location bypass active`,
      timestamp: Date.now(),
      iconBg: '#FEE2E2',
      iconStroke: '#EF4444',
      actionLabel: 'Check Map',
    }).catch(() => {});
    ApiService.escalateSafetyTimer(circleId, id).catch(() => {});
  };

  const cancelSafetyTimer = async (id: string) => {
    persistTimers(safetyTimersRef.current.filter((t) => t.id !== id));
    FirebaseService.deleteSafetyTimer(circleId, id).catch(() => {});
    ApiService.cancelSafetyTimer(circleId, id).catch(() => {});
  };

  const createGuestPass = async (payload: { guestName: string; durationMin?: number; scope?: 'LIVE_LOCATION' | 'ACTIVE_TRIP' }) => {
    const durationMin = payload.durationMin || 120;
    const randChunk = () => Math.random().toString(36).slice(2, 10).toUpperCase();
    const localToken = `GP-${randChunk()}${randChunk()}${randChunk().slice(0, 4)}`;
    const optimistic = {
      id: `gp-local-${Date.now()}`,
      circleId,
      token: localToken,
      guestName: payload.guestName,
      scope: payload.scope || 'LIVE_LOCATION',
      expiresAt: new Date(Date.now() + durationMin * 60000).toISOString(),
      isRevoked: false,
      createdByName: userProfileRef.current.name,
    };
    const nextOptimistic = [optimistic, ...guestPasses];
    setGuestPasses(nextOptimistic);
    AsyncStorage.setItem('@safefamily_guest_passes', JSON.stringify(nextOptimistic)).catch(() => {});
    const shareUrl = `https://safefamily-safety-app.web.app/guest.html?token=${localToken}`;
    FirebaseService.saveGuestPass(circleId, {
      id: optimistic.id,
      token: localToken,
      guestName: payload.guestName,
      scope: payload.scope || 'LIVE_LOCATION',
      createdById: deviceId,
      createdByName: userProfileRef.current.name || 'Family Member',
      expiresAt: optimistic.expiresAt,
      latitude: currentLocationRef.current?.latitude ?? null,
      longitude: currentLocationRef.current?.longitude ?? null,
    }).catch(() => {});
    try {
      const res = await ApiService.createGuestPass(circleId, {
        createdById: deviceId,
        createdByName: userProfileRef.current.name,
        guestName: payload.guestName,
        scope: payload.scope || 'LIVE_LOCATION',
        durationMin,
      });
      if (res?.pass) {
        setGuestPasses((prev) => {
          const updated = prev.map((p) => (p.id === optimistic.id ? res.pass : p));
          AsyncStorage.setItem('@safefamily_guest_passes', JSON.stringify(updated)).catch(() => {});
          return updated;
        });
        return { ...res, shareUrl };
      }
    } catch {}
    return { pass: optimistic, sharePath: shareUrl, shareUrl };
  };

  const revokeGuestPass = async (id: string) => {
    const target = guestPasses.find((p) => p.id === id);
    setGuestPasses((prev) => {
      const updated = prev.filter((p) => p.id !== id);
      AsyncStorage.setItem('@safefamily_guest_passes', JSON.stringify(updated)).catch(() => {});
      return updated;
    });
    FirebaseService.revokeGuestPass(circleId, id, target?.token).catch(() => {});
    ApiService.revokeGuestPass(circleId, id).catch(() => {});
  };

  const persistElderly = (next: any[]) => {
    setElderlyCheckIns(next);
    AsyncStorage.setItem('@safefamily_elderly_checkins', JSON.stringify(next)).catch(() => {});
  };

  const saveElderlyCheckIn = async (payload: { id?: string; memberUserId: string; memberName: string; enabled?: boolean; cutoffHour?: number; cutoffMinute?: number; graceMinutes?: number; caregiverName?: string }) => {
    const optimistic = {
      id: payload.id || `ci-local-${Date.now()}`,
      circleId,
      memberUserId: payload.memberUserId,
      memberName: payload.memberName,
      enabled: payload.enabled !== false,
      cutoffHour: payload.cutoffHour ?? 10,
      cutoffMinute: payload.cutoffMinute ?? 0,
      graceMinutes: payload.graceMinutes ?? 30,
      caregiverName: payload.caregiverName || userProfileRef.current.name,
      status: 'OK',
      lastCheckInAt: new Date().toISOString(),
      lastActivitySource: 'ROUTINE_CREATED',
    };
    const next = payload.id
      ? elderlyCheckIns.map((c) => (c.id === payload.id ? { ...c, ...optimistic } : c))
      : [optimistic, ...elderlyCheckIns];
    persistElderly(next);
    FirebaseService.saveElderlyCheckIn(circleId, optimistic).catch(() => {});
    try {
      const res = await ApiService.saveElderlyCheckIn(circleId, payload);
      if (res?.checkIn) {
        setElderlyCheckIns((prev) => {
          const updated = prev.map((c) => (c.id === optimistic.id ? res.checkIn : c));
          AsyncStorage.setItem('@safefamily_elderly_checkins', JSON.stringify(updated)).catch(() => {});
          return updated;
        });
      }
    } catch {}
  };

  const confirmElderlyCheckIn = async (id: string, source: string = 'MANUAL_TAP') => {
    const target = elderlyCheckIns.find((c) => c.id === id);
    const updatedItem = target
      ? { ...target, status: 'OK', lastCheckInAt: new Date().toISOString(), lastActivitySource: source }
      : null;
    setElderlyCheckIns((prev) => {
      const updated = prev.map((c) =>
        c.id === id ? { ...c, status: 'OK', lastCheckInAt: new Date().toISOString(), lastActivitySource: source } : c
      );
      AsyncStorage.setItem('@safefamily_elderly_checkins', JSON.stringify(updated)).catch(() => {});
      return updated;
    });
    if (updatedItem) FirebaseService.saveElderlyCheckIn(circleId, updatedItem).catch(() => {});
    ApiService.recordElderlyCheckIn(circleId, id, source).catch(() => {});
  };

  const nudgeElderlyCheckIn = async (id: string, escalateToOverdue: boolean = false) => {
    const target = elderlyCheckIns.find((c) => c.id === id);
    const nextStatus = escalateToOverdue ? 'OVERDUE' : 'NUDGE_SENT';
    setElderlyCheckIns((prev) => {
      const updated = prev.map((c) => (c.id === id ? { ...c, status: nextStatus } : c));
      AsyncStorage.setItem('@safefamily_elderly_checkins', JSON.stringify(updated)).catch(() => {});
      return updated;
    });
    if (target) FirebaseService.saveElderlyCheckIn(circleId, { ...target, status: nextStatus }).catch(() => {});
    publishAlert({
      circleId,
      userId: deviceId,
      userName: target?.memberName || 'Senior Member',
      type: escalateToOverdue ? 'danger' : 'arrival',
      title: escalateToOverdue
        ? `⚠️ Senior Check-In Overdue: ${target?.memberName || 'Member'}`
        : `💛 Gentle check-in reminder sent to ${target?.memberName || 'Member'}`,
      subtitle: escalateToOverdue ? 'No response after grace period' : 'Tap to confirm everything is OK',
      timestamp: Date.now(),
      iconBg: escalateToOverdue ? '#FEE2E2' : '#FEF3C7',
      iconStroke: escalateToOverdue ? '#EF4444' : '#D97706',
    }).catch(() => {});
    ApiService.nudgeElderlyCheckIn(circleId, id, escalateToOverdue).catch(() => {});
  };

  const deleteElderlyCheckIn = async (id: string) => {
    setElderlyCheckIns((prev) => {
      const updated = prev.filter((c) => c.id !== id);
      AsyncStorage.setItem('@safefamily_elderly_checkins', JSON.stringify(updated)).catch(() => {});
      return updated;
    });
    FirebaseService.deleteElderlyCheckIn(circleId, id).catch(() => {});
    ApiService.deleteElderlyCheckIn(circleId, id).catch(() => {});
  };

  const refreshWeather = async () => {
    const lat = currentLocationRef.current?.latitude ?? 28.1882;
    const lng = currentLocationRef.current?.longitude ?? 84.0621;
    const w = await WeatherService.fetchWeather(lat, lng).catch(() => null);
    if (w) {
      setLiveWeather(w);
      lastWeatherFetchRef.current = { time: Date.now(), lat, lng };
    }
  };

  const refreshGpsNow = async () => {
    const { status } = await Location.getForegroundPermissionsAsync();
    if (status !== 'granted') {
      const granted = await requestLocationPermission();
      if (!granted) return;
    }
    const ping = await LocationEngine.getInstance().refreshNow();
    if (ping) {
      setCurrentLocation(ping);
      AsyncStorage.setItem('@safefamily_last_gps_ping', JSON.stringify(ping)).catch(() => {});
    }
  };

  const refreshHazards = async () => {
    const lat = currentLocationRef.current?.latitude ?? 28.1882;
    const lng = currentLocationRef.current?.longitude ?? 84.0621;
    refreshWeather().catch(() => {});
    try {
      const res = await ApiService.getHazards(circleId, lat, lng);
      if (res?.hazards) {
        setHazards(res.hazards);
        AsyncStorage.setItem('@safefamily_hazards', JSON.stringify(res.hazards)).catch(() => {});
      }
    } catch {}
  };

  const reportHazard = async (payload: { title: string; category: 'WEATHER' | 'TRAFFIC' | 'CRIME' | 'FLOOD' | 'FIRE'; severity: 'INFO' | 'WARNING' | 'CRITICAL'; latitude: number; longitude: number; radiusMeters?: number; description?: string; durationHours?: number }) => {
    const optimistic = {
      id: `hz-local-${Date.now()}`,
      circleId,
      ...payload,
      radiusMeters: payload.radiusMeters || 600,
      reportedBy: userProfileRef.current.name,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + (payload.durationHours || 6) * 3600000).toISOString(),
    };
    setHazards((prev) => {
      const next = [optimistic, ...prev];
      AsyncStorage.setItem('@safefamily_hazards', JSON.stringify(next)).catch(() => {});
      return next;
    });
    FirebaseService.saveHazard(circleId, optimistic).catch(() => {});
    try {
      const res = await ApiService.reportHazard(circleId, { ...payload, reportedBy: userProfileRef.current.name });
      if (res?.hazard) {
        setHazards((prev) => {
          const next = prev.map((h) => (h.id === optimistic.id ? res.hazard : h));
          AsyncStorage.setItem('@safefamily_hazards', JSON.stringify(next)).catch(() => {});
          return next;
        });
      }
    } catch {}
  };

  const deleteHazard = async (id: string) => {
    setHazards((prev) => {
      const next = prev.filter((h) => h.id !== id);
      AsyncStorage.setItem('@safefamily_hazards', JSON.stringify(next)).catch(() => {});
      return next;
    });
    FirebaseService.deleteHazard(circleId, id).catch(() => {});
    ApiService.deleteHazard(circleId, id).catch(() => {});
  };

  const refreshFamilyPulse = async () => {
    try {
      const res = await ApiService.getAiFamilyPulse(circleId);
      if (res?.pulse) {
        setFamilyPulse(res.pulse);
        return;
      }
    } catch {}
    const hub = await FamilyHubService.getInstance().getHubData(circleId).catch(() => null);
    const pendingTasks = hub ? hub.tasks.filter((t) => !t.done).length : 0;
    const activeTimerCount = safetyTimersRef.current.filter((t) => t.status === 'ACTIVE' || t.status === 'ESCALATED').length;
    setFamilyPulse({
      summary: `${members.length} family members tracked · ${pendingTasks} open task${pendingTasks === 1 ? '' : 's'} · ${activeTimerCount} active transit guard${activeTimerCount === 1 ? '' : 's'}.`,
      highlights: [
        `${geofencesRef.current.filter((g) => g.is_active !== false).length} safe zones actively monitored`,
        `${hazards.length} active neighborhood/weather advisories`,
        `${elderlyCheckIns.filter((c) => c.status === 'OVERDUE').length} overdue senior check-ins`,
      ],
      generatedAt: Date.now(),
    });
  };

  const sendDeviceTelemetry = async (targetDeviceId: string, payload: { battery?: number; healthSummary?: string; fallDetected?: boolean; obdFaultCode?: string }) => {
    const summaryText = payload.fallDetected
      ? '⚠️ Fall detected — alert dispatched'
      : payload.obdFaultCode
      ? `⚠️ OBD-II Fault: ${payload.obdFaultCode}`
      : payload.healthSummary || 'Diagnostics OK · All sensors nominal';
    let updatedDev: ConnectedDeviceItem | null = null;
    setDevices((prev) => {
      const next = prev.map((d) => {
        if (d.id === targetDeviceId) {
          updatedDev = {
            ...d,
            ...(payload.battery !== undefined ? { battery: payload.battery } : {}),
            healthSummary: summaryText,
            fallDetected: Boolean(payload.fallDetected),
            lastSync: 'Checked just now',
          };
          return updatedDev;
        }
        return d;
      });
      AsyncStorage.setItem('@safefamily_saved_devices', JSON.stringify(next)).catch(() => {});
      return next;
    });
    if (payload.fallDetected || payload.obdFaultCode) {
      publishAlert({
        circleId,
        userId: deviceId,
        userName: userProfileRef.current.name,
        type: 'danger',
        title: payload.fallDetected ? '🚨 Wearable Fall Detected!' : `⚠️ Vehicle Fault: ${payload.obdFaultCode}`,
        subtitle: summaryText,
        timestamp: Date.now(),
        iconBg: '#FEE2E2',
        iconStroke: '#EF4444',
      }).catch(() => {});
    }
    if (circleId && updatedDev) {
      await FirebaseService.saveDevice(circleId, updatedDev).catch(() => {});
    }
  };

  const needsCircleSetup = Boolean(authUser && circlesResolved && userCircles.length === 0 && !circleId);

  const contextValue = useMemo(
    () => ({
      authUser,
      authLoading,
      needsCircleSetup,
      signUpWithEmail,
      signInWithEmail,
      sendPasswordReset,
      signInWithGoogle,
      signOut,
      deleteAccount,
      activeCall,
      voipState,
      isCallMuted,
      isCallSpeaker,
      toggleCallMute,
      toggleCallSpeaker,
      startMemberCall,
      acceptIncomingCall,
      declineIncomingCall,
      endActiveCall,
      deviceId,
      circleId,
      circleName,
      activeInviteCode,
      userCircles,
      switchCircle,
      createCircle,
      joinCircle,
      joinRequests,
      myJoinRequests,
      respondToJoinRequest,
      updateCircleName,
      deleteCurrentCircle,
      alerts,
      dismissAlert,
      publishAlert,
      messages,
      sendMessage,
      clearMessages,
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
      devices,
      addDevice,
      removeDevice,
      pingDevice,
      addGeofence,
      updateGeofence,
      toggleGeofence,
      deleteGeofence,
      isCrashAlarmActive,
      crashFeatures,
      isSOSActive,
      incomingEmergency,
      isAmbientAudioStreaming,
      activeTamperAlert,
      triggerSOS,
      cancelSOS,
      updateSosMessage,
      silenceIncomingSOS,
      sendOfflineSmsSOS,
      cancelCrashAlarm,
      confirmCrashSOS,
      triggerParentVoiceOverride,
      startAmbientAudio,
      stopAmbientAudio,
      simulateMotionChange,
      simulateTamperEvent,
      safetyTimers,
      startSafetyTimer,
      completeSafetyTimer,
      extendSafetyTimer,
      escalateSafetyTimer,
      cancelSafetyTimer,
      guestPasses,
      createGuestPass,
      revokeGuestPass,
      elderlyCheckIns,
      saveElderlyCheckIn,
      confirmElderlyCheckIn,
      nudgeElderlyCheckIn,
      deleteElderlyCheckIn,
      hazards,
      liveWeather,
      showRadarOverlay,
      setShowRadarOverlay,
      reportHazard,
      deleteHazard,
      refreshHazards,
      refreshWeather,
      refreshGpsNow,
      familyPulse,
      refreshFamilyPulse,
      sendDeviceTelemetry,
    }),
    [
      authUser,
      authLoading,
      needsCircleSetup,
      activeCall,
      voipState,
      isCallMuted,
      isCallSpeaker,
      deviceId,
      circleId,
      circleName,
      activeInviteCode,
      userCircles,
      joinRequests,
      myJoinRequests,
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
      devices,
      isCrashAlarmActive,
      crashFeatures,
      isSOSActive,
      incomingEmergency,
      isAmbientAudioStreaming,
      activeTamperAlert,
      safetyTimers,
      guestPasses,
      elderlyCheckIns,
      hazards,
      liveWeather,
      showRadarOverlay,
      familyPulse,
    ]
  );

  return (
    <ThemeDarkModeContext.Provider value={Boolean(settings?.darkMode)}>
      <GuardianContext.Provider value={contextValue}>
        {children}
      </GuardianContext.Provider>
    </ThemeDarkModeContext.Provider>
  );
};

export const useGuardian = () => {
  const context = useContext(GuardianContext);
  if (!context) {
    throw new Error('useGuardian must be used within a GuardianProvider');
  }
  return context;
};
