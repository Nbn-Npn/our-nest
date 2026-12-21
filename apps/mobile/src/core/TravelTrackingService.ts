import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Network from 'expo-network';
import { ActivityMode, DeviceLocationPing, MotionState } from '../types';
import { FirebaseService, CloudTimelineEvent } from './firebase';
import { ApiService } from './api';
import { MotionManager } from './MotionManager';

export interface ActivityLogRecord {
  id: string;
  mode: ActivityMode;
  isOngoing: boolean;
  fromLocation: string;
  toLocation: string;
  startTime: number;
  endTime: number;
  timeStr: string;
  durationMin: number;
  distanceMeters: number;
  distanceKm: number;
  distanceMiles: number;
  steps?: number;
  topSpeedMph?: number;
  avgSpeedMph?: number;
  drivingFlags?: {
    hardBraking: number;
    rapidAccel: number;
    highSpeed: number;
    phoneUsage: number;
  };
  safetyScore?: number;
  points: { lat: number; lng: number; time: string; speed?: string }[];
}

export interface TravelBreadcrumb {
  lat: number;
  lng: number;
  timestamp: number;
  time: string;
  speedMps: number;
  speedMph: number;
  battery: number;
  motionState: MotionState;
}

export interface RecordedRoutePoint {
  lat: number;
  lng: number;
  timestamp: number;
  time: string;
  speedMph: number;
  speedKmh: number;
  incident?: 'rapid_accel' | 'hard_braking' | 'high_speed';
  incidentLabel?: string;
}

export interface DrivingTripRecord {
  id: string;
  userId: string;
  circleId: string;
  title: string;
  startTime: string;
  endTime: string;
  durationMin: number;
  distanceKm: number;
  distanceMiles: number;
  topSpeedMph: number;
  avgSpeedMph: number;
  hardBraking: number;
  rapidAccel: number;
  highSpeed: number;
  phoneUsageMin: number;
  safetyScore: number;
  routePoints: RecordedRoutePoint[];
  startAddress?: string;
  endAddress?: string;
  createdAt: string;
}

export interface ActiveDrivingTrip {
  isActive: boolean;
  id: string;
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
  highSpeedEvents: number;
  phoneUsageEvents: number;
  routePoints: RecordedRoutePoint[];
}

export interface DailyTimelineEvent {
  id: string;
  type: 'walked' | 'arrived' | 'drove' | 'departed' | 'stayed' | 'sos' | 'battery_low';
  title: string;
  description: string;
  timeStr: string;
  timestamp: number;
  locationName?: string;
  distanceMiles?: number;
  durationMin?: number;
  topSpeedMph?: number;
  safetyScore?: number;
  iconBg?: string;
  iconStroke?: string;
}

export interface DayTimelineBundle {
  dateKey: string;
  dateLabel: string;
  dayOfWeek: string;
  totalDistanceMiles: number;
  totalTrips: number;
  totalWalks: number;
  events: DailyTimelineEvent[];
}

const STORAGE_KEYS = {
  BREADCRUMBS: '@safefamily_travel_breadcrumbs_v1',
  TRIPS: '@safefamily_user_trips_v1',
  LATEST_TRIP: '@safefamily_latest_user_trip',
  OFFLINE_QUEUE: '@safefamily_offline_pings_queue',
  ACTIVE_TRIP: '@safefamily_active_trip_state',
  TIMELINE_15D: '@safefamily_timeline_history_15d',
  ACTIVITY_LOGS: '@safefamily_activity_logs_v2',
};

function getHaversineDistanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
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

function formatTime(epochMs: number): string {
  const d = new Date(epochMs);
  let hours = d.getHours();
  const minutes = d.getMinutes();
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12;
  hours = hours ? hours : 12;
  const minStr = minutes < 10 ? '0' + minutes : minutes;
  return `${hours}:${minStr} ${ampm}`;
}

export class TravelTrackingService {
  private static instance: TravelTrackingService;

  private breadcrumbs: TravelBreadcrumb[] = [];
  private completedTrips: DrivingTripRecord[] = [];
  private offlinePingQueue: DeviceLocationPing[] = [];
  private customTimelineEvents: DailyTimelineEvent[] = [];
  private activityLogs: ActivityLogRecord[] = [];
  private anchorPoint: { lat: number; lng: number; time: number; label: string } | null = null;
  private activeActivitySession: {
    id: string;
    startTime: number;
    lastSignificantMoveTime: number;
    lastLat: number;
    lastLng: number;
    lastSpeedMps: number;
    distanceMeters: number;
    topSpeedMps: number;
    speedReadings: number[];
    modeVotes: Record<ActivityMode, number>;
    hardBraking: number;
    rapidAccel: number;
    highSpeed: number;
    phoneUsage: number;
    points: { lat: number; lng: number; time: string; speed?: string }[];
  } | null = null;
  private onActivityListeners: Array<() => void> = [];
  private isSyncingQueue = false;
  private lastDrivingAlertTime: Record<string, number> = {};
  private hasSentHomeEtaAlert: boolean = false;
  private homeLocation: { lat: number; lng: number } = { lat: 28.1882, lng: 84.0621 };
  private drivingAlertsEnabled: boolean = true;
  private lastKnownUserContext: { circleId: string; userId: string; userName: string } | null = null;

  public setHomeLocation(lat: number, lng: number) {
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      this.homeLocation = { lat, lng };
    }
  }

  public setDrivingAlertsEnabled(enabled: boolean) {
    this.drivingAlertsEnabled = Boolean(enabled);
  }

  public activeTrip: ActiveDrivingTrip = {
    isActive: false,
    id: '',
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
    highSpeedEvents: 0,
    phoneUsageEvents: 0,
    routePoints: [],
  };

  private onTripChangeListeners: Array<(trip: ActiveDrivingTrip | null) => void> = [];
  private onTripFinalizedListeners: Array<(trip: DrivingTripRecord) => void> = [];

  private constructor() {
    this.loadPersistedData();

    // Auto-flush queue whenever network connectivity is restored
    try {
      Network.addNetworkStateListener((state) => {
        if (state.isConnected && state.isInternetReachable !== false) {
          if (this.lastKnownUserContext) {
            this.flushSyncQueue(
              this.lastKnownUserContext.circleId,
              this.lastKnownUserContext.userId,
              this.lastKnownUserContext.userName
            );
          }
        }
      });
    } catch {
      // ignore
    }
  }

  public static getInstance(): TravelTrackingService {
    if (!TravelTrackingService.instance) {
      TravelTrackingService.instance = new TravelTrackingService();
    }
    return TravelTrackingService.instance;
  }

  private async loadPersistedData() {
    try {
      const [crumbsRaw, tripsRaw, queueRaw, timelineRaw, activityRaw] = await Promise.all([
        AsyncStorage.getItem(STORAGE_KEYS.BREADCRUMBS),
        AsyncStorage.getItem(STORAGE_KEYS.TRIPS),
        AsyncStorage.getItem(STORAGE_KEYS.OFFLINE_QUEUE),
        AsyncStorage.getItem(STORAGE_KEYS.TIMELINE_15D),
        AsyncStorage.getItem(STORAGE_KEYS.ACTIVITY_LOGS),
      ]);

      if (crumbsRaw) {
        this.breadcrumbs = JSON.parse(crumbsRaw);
      }
      if (tripsRaw) {
        this.completedTrips = JSON.parse(tripsRaw);
      }
      if (queueRaw) {
        this.offlinePingQueue = JSON.parse(queueRaw);
      }
      if (timelineRaw) {
        this.customTimelineEvents = JSON.parse(timelineRaw);
      }
      if (activityRaw) {
        this.activityLogs = JSON.parse(activityRaw);
      }
    } catch (e) {
      console.warn('[TravelTrackingService] Error loading storage:', e);
    }
  }

  public addTripChangeListener(listener: (trip: ActiveDrivingTrip | null) => void): () => void {
    this.onTripChangeListeners.push(listener);
    return () => {
      this.onTripChangeListeners = this.onTripChangeListeners.filter((l) => l !== listener);
    };
  }

  public addTripFinalizedListener(listener: (trip: DrivingTripRecord) => void): () => void {
    this.onTripFinalizedListeners.push(listener);
    return () => {
      this.onTripFinalizedListeners = this.onTripFinalizedListeners.filter((l) => l !== listener);
    };
  }

  /**
   * Process an incoming GPS ping from LocationEngine (online or offline)
   */
  public async handleLocationPing(
    ping: DeviceLocationPing,
    userId: string,
    circleId: string,
    userName: string
  ): Promise<void> {
    this.lastKnownUserContext = { circleId, userId, userName };
    const lat = ping.latitude;
    const lng = ping.longitude;
    const speedMps = Math.max(0, ping.speed_mps || 0);
    const speedMph = Math.round(speedMps * 2.23694);
    const speedKmh = Math.round(speedMps * 3.6);
    const now = ping.timestamp_epoch_ms || Date.now();
    const battery = ping.battery_percentage || 100;
    const timeStr = formatTime(now);

    // 1. Premises & Drift Filter for Breadcrumbs (Only record when moved >= 25m to avoid same-building spam)
    const lastCrumb = this.breadcrumbs[this.breadcrumbs.length - 1];
    let shouldRecordCrumb = true;
    if (lastCrumb) {
      const distFromLast = getHaversineDistanceMeters(lastCrumb.lat, lastCrumb.lng, lat, lng);
      if (distFromLast < 25) {
        shouldRecordCrumb = false;
      }
    }

    const accelVar = MotionManager.getInstance().getLatestAccelVariance();
    const classifiedMode: ActivityMode =
      speedMps > 70 || (speedMps > 40 && (ping.altitude_meters || 0) > 1500)
        ? 'flying'
        : speedMps >= 10 && speedMps <= 35 && accelVar < 0.06
        ? 'metro'
        : speedMps >= 5.5
        ? 'driving'
        : (speedMps >= 2.2 && speedMps < 5.5 && accelVar >= 0.08) || accelVar >= 0.38
        ? 'running'
        : 'walking';

    if (shouldRecordCrumb) {
      const crumbMotionState =
        classifiedMode === 'flying'
          ? MotionState.FLYING
          : classifiedMode === 'metro'
          ? MotionState.METRO
          : classifiedMode === 'driving'
          ? MotionState.DRIVING
          : classifiedMode === 'running'
          ? MotionState.RUNNING
          : speedMps > 0.6
          ? MotionState.WALKING
          : MotionState.STATIONARY;

      const crumb: TravelBreadcrumb = {
        lat,
        lng,
        timestamp: now,
        time: timeStr,
        speedMps,
        speedMph,
        battery,
        motionState: crumbMotionState,
      };
      this.breadcrumbs.push(crumb);
      if (this.breadcrumbs.length > 1500) {
        this.breadcrumbs = this.breadcrumbs.slice(-1500);
      }
      this.persistBreadcrumbsDebounced();
    }

    // 1B. Consolidated Ongoing Activity Session + Premises Gate
    this.updateActivitySession(
      lat,
      lng,
      now,
      timeStr,
      speedMps,
      speedMph,
      classifiedMode
    );

    // 2. Real-Time Driving Telematics Engine
    const isVehicleSpeed = speedMps > 3.8; // > ~8.5 mph (13.7 km/h)

    if (isVehicleSpeed) {
      if (!this.activeTrip.isActive) {
        // Start new driving trip
        this.activeTrip = {
          isActive: true,
          id: `trip-${Date.now()}`,
          startTime: now,
          startLat: lat,
          startLng: lng,
          lastLat: lat,
          lastLng: lng,
          lastSpeedMps: speedMps,
          lastTimestamp: now,
          distanceMeters: 0,
          topSpeedMps: speedMps,
          speedReadings: [speedMps],
          rapidAccelEvents: 0,
          hardBrakingEvents: 0,
          highSpeedEvents: 0,
          phoneUsageEvents: 0,
          routePoints: [
            {
              lat,
              lng,
              timestamp: now,
              time: timeStr,
              speedMph,
              speedKmh,
            },
          ],
        };
        this.notifyTripChange();
      } else {
        // Update ongoing driving trip
        const trip = this.activeTrip;
        const distIncrement = getHaversineDistanceMeters(trip.lastLat, trip.lastLng, lat, lng);
        const updatedDistance = trip.distanceMeters + distIncrement;
        const updatedTopSpeed = Math.max(trip.topSpeedMps, speedMps);

        // Detect Incidents: dv / dt in m/s²
        const dt = (now - trip.lastTimestamp) / 1000;
        let newRapidAccel = trip.rapidAccelEvents;
        let newHardBraking = trip.hardBrakingEvents;
        let newHighSpeed = trip.highSpeedEvents;
        let currentIncident: 'rapid_accel' | 'hard_braking' | 'high_speed' | undefined = undefined;
        let incidentLabel: string | undefined = undefined;

        if (dt >= 0.5 && dt <= 10) {
          const accel = (speedMps - trip.lastSpeedMps) / dt;
          if (accel > 3.0) {
            newRapidAccel += 1;
            currentIncident = 'rapid_accel';
            incidentLabel = 'Rapid Accel';
          } else if (accel < -3.0) {
            newHardBraking += 1;
            currentIncident = 'hard_braking';
            incidentLabel = 'Hard Braking';
          }
        }

        if (speedMph > 55 && !currentIncident) {
          newHighSpeed += 1;
          currentIncident = 'high_speed';
          incidentLabel = 'High Speed';
        }

        // Proactive Parent Alert for Driving Mistakes (Rate-limited to 60s per incident type)
        if (
          this.drivingAlertsEnabled &&
          currentIncident &&
          (!this.lastDrivingAlertTime[currentIncident] || now - this.lastDrivingAlertTime[currentIncident] > 60000)
        ) {
          this.lastDrivingAlertTime[currentIncident] = now;
          let alertTitle = '';
          let alertSub = '';
          if (currentIncident === 'hard_braking') {
            alertTitle = `⚠️ Driving Alert: Hard Braking detected for ${userName}`;
            alertSub = `Sudden braking on route (${speedMph} mph) · Drive safely`;
          } else if (currentIncident === 'rapid_accel') {
            alertTitle = `⚡ Driving Alert: Rapid Acceleration for ${userName}`;
            alertSub = `Sudden acceleration detected (${speedMph} mph) · Drive smoothly`;
          } else if (currentIncident === 'high_speed') {
            alertTitle = `🚨 Speed Alert: ${userName} driving fast (${speedMph} mph)`;
            alertSub = `Speed exceeded safe threshold (${speedKmh} km/h) at ${timeStr}`;
          }
          if (alertTitle) {
            FirebaseService.publishAlert(circleId, {
              circleId,
              userId,
              userName,
              type: 'driving' as any,
              title: alertTitle,
              subtitle: alertSub,
              timestamp: now,
              iconBg: currentIncident === 'high_speed' ? '#FEE2E2' : '#FFF0C2',
              iconStroke: currentIncident === 'high_speed' ? '#EF4444' : '#F59E0B',
            }).catch(() => {});
          }
        }

        // Proactive Parent Alert: ETA to Home ("someone will reach home in X minutes")
        const homeLat = this.homeLocation.lat;
        const homeLng = this.homeLocation.lng;
        const distToHomeMeters = getHaversineDistanceMeters(lat, lng, homeLat, homeLng);
        if (speedMps > 3.0 && distToHomeMeters > 500 && distToHomeMeters < 12000 && !this.hasSentHomeEtaAlert) {
          const etaMinutes = Math.max(1, Math.round(distToHomeMeters / (speedMps * 60)));
          if (etaMinutes <= 15) {
            this.hasSentHomeEtaAlert = true;
            FirebaseService.publishAlert(circleId, {
              circleId,
              userId,
              userName,
              type: 'arrival',
              title: `🏠 ETA Alert: ${userName} will reach home in ~${etaMinutes} mins`,
              subtitle: `Approaching Home Sanctuary · ${(distToHomeMeters / 1000).toFixed(1)} km away (${speedMph} mph)`,
              timestamp: now,
              iconBg: '#DDF1EE',
              iconStroke: '#0F7F72',
            }).catch(() => {});
          }
        }

        const newPoint: RecordedRoutePoint = {
          lat,
          lng,
          timestamp: now,
          time: timeStr,
          speedMph,
          speedKmh,
          incident: currentIncident,
          incidentLabel,
        };

        this.activeTrip = {
          ...trip,
          distanceMeters: updatedDistance,
          topSpeedMps: updatedTopSpeed,
          lastLat: lat,
          lastLng: lng,
          lastSpeedMps: speedMps,
          lastTimestamp: now,
          speedReadings: [...trip.speedReadings, speedMps].slice(-500),
          rapidAccelEvents: newRapidAccel,
          hardBrakingEvents: newHardBraking,
          highSpeedEvents: newHighSpeed,
          routePoints: [...trip.routePoints, newPoint],
        };
        this.notifyTripChange();
      }
    } else if (this.activeTrip.isActive) {
      // Vehicle is stationary or idling
      const idleSeconds = (now - this.activeTrip.lastTimestamp) / 1000;
      if (idleSeconds > 60) {
        // Finalize trip after 60 seconds stationary
        await this.finalizeActiveTrip(userId, circleId, userName);
      }
    }

    // 3. Queue Location Ping for Offline-Resilient Cloud Synchronization
    await this.queueLocationForSync(ping, userId, circleId, userName);
  }

  private notifyTripChange() {
    this.onTripChangeListeners.forEach((l) => l({ ...this.activeTrip }));
  }

  public async finalizeActiveTrip(
    userId: string,
    circleId: string,
    userName: string
  ): Promise<DrivingTripRecord | null> {
    if (!this.activeTrip.isActive) return null;

    const trip = this.activeTrip;
    const now = Date.now();
    const durationMin = Math.max(1, Math.round((now - trip.startTime) / (60 * 1000)));
    const distanceKm = parseFloat((trip.distanceMeters / 1000).toFixed(2));
    const distanceMiles = parseFloat((distanceKm * 0.621371).toFixed(2));
    const topSpeedMph = Math.round(trip.topSpeedMps * 2.23694);

    let avgSpeedMps = 0;
    if (trip.speedReadings.length > 0) {
      avgSpeedMps = trip.speedReadings.reduce((a, b) => a + b, 0) / trip.speedReadings.length;
    }
    const avgSpeedMph = Math.round(avgSpeedMps * 2.23694);

    // Compute Safety Score (100 base)
    let score = 100;
    score -= trip.rapidAccelEvents * 5;
    score -= trip.hardBrakingEvents * 6;
    score -= trip.highSpeedEvents * 8;
    score = Math.max(45, Math.min(100, score));

    const tripRecord: DrivingTripRecord = {
      id: trip.id,
      userId,
      circleId,
      title: `Drive with ${userName}`,
      startTime: new Date(trip.startTime).toISOString(),
      endTime: new Date(now).toISOString(),
      durationMin,
      distanceKm,
      distanceMiles,
      topSpeedMph,
      avgSpeedMph,
      hardBraking: trip.hardBrakingEvents,
      rapidAccel: trip.rapidAccelEvents,
      highSpeed: trip.highSpeedEvents,
      phoneUsageMin: trip.phoneUsageEvents,
      safetyScore: score,
      routePoints: trip.routePoints,
      createdAt: new Date(now).toISOString(),
    };

    // Save locally
    this.completedTrips.unshift(tripRecord);
    if (this.completedTrips.length > 50) {
      this.completedTrips = this.completedTrips.slice(0, 50);
    }

    // Reset active trip
    this.activeTrip = {
      isActive: false,
      id: '',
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
      highSpeedEvents: 0,
      phoneUsageEvents: 0,
      routePoints: [],
    };
    this.hasSentHomeEtaAlert = false;
    this.notifyTripChange();

    try {
      await Promise.all([
        AsyncStorage.setItem(STORAGE_KEYS.TRIPS, JSON.stringify(this.completedTrips)),
        AsyncStorage.setItem(STORAGE_KEYS.LATEST_TRIP, JSON.stringify(tripRecord)),
      ]);
    } catch {}

    // Cloud upload (safe if offline)
    this.syncTripToCloud(circleId, tripRecord);

    // Notify listeners
    this.onTripFinalizedListeners.forEach((l) => l(tripRecord));

    return tripRecord;
  }

  private async syncTripToCloud(circleId: string, tripRecord: DrivingTripRecord) {
    try {
      const net = await Network.getNetworkStateAsync();
      if (net.isConnected && net.isInternetReachable !== false) {
        await Promise.all([
          ApiService.recordTrip(circleId, tripRecord).catch(() => {}),
          FirebaseService.recordCloudTrip(circleId, tripRecord).catch(() => {}),
        ]);
      }
    } catch {}
  }

  // -------------------------------------------------------------
  // Offline Location Ping Queue & Sync
  // -------------------------------------------------------------
  private async queueLocationForSync(
    ping: DeviceLocationPing,
    userId: string,
    circleId: string,
    userName: string
  ) {
    // Add to memory queue (expand buffer to 2,000 pings)
    this.offlinePingQueue.push(ping);
    if (this.offlinePingQueue.length > 2000) {
      this.offlinePingQueue = this.offlinePingQueue.slice(-2000);
    }

    try {
      const net = await Network.getNetworkStateAsync();
      if (net.isConnected && net.isInternetReachable !== false) {
        // Online: flush queue
        await this.flushSyncQueue(circleId, userId, userName);
      } else {
        // Offline: persist queue to disk
        await AsyncStorage.setItem(STORAGE_KEYS.OFFLINE_QUEUE, JSON.stringify(this.offlinePingQueue));
      }
    } catch {
      // Keep queued in memory
    }
  }

  public async flushSyncQueue(circleId: string, userId: string, userName: string) {
    if (this.isSyncingQueue || this.offlinePingQueue.length === 0) return;
    this.isSyncingQueue = true;

    try {
      const pingsToSend = [...this.offlinePingQueue];
      // 1. Batch sync to ApiService if available
      try {
        await ApiService.recordLocationBatch(circleId, pingsToSend);
      } catch {
        // continue
      }
      // 2. Publish newest ping to live Firebase
      const latestPing = pingsToSend[pingsToSend.length - 1];
      if (latestPing) {
        await FirebaseService.publishLocation(circleId, userId, latestPing, userName, 'Member').catch(() => {});
      }
      this.offlinePingQueue = [];
      await AsyncStorage.removeItem(STORAGE_KEYS.OFFLINE_QUEUE);
    } catch (e) {
      // Failed to sync, keep in queue
    } finally {
      this.isSyncingQueue = false;
    }
  }

  // -------------------------------------------------------------
  // Activity Session Engine (Premises Filter + Confirmed Journeys)
  // -------------------------------------------------------------
  public addActivityChangeListener(listener: () => void): () => void {
    this.onActivityListeners.push(listener);
    return () => {
      this.onActivityListeners = this.onActivityListeners.filter((l) => l !== listener);
    };
  }

  private notifyActivityChanged() {
    this.onActivityListeners.forEach((fn) => {
      try {
        fn();
      } catch {}
    });
  }

  private updateActivitySession(
    lat: number,
    lng: number,
    now: number,
    timeStr: string,
    speedMps: number,
    speedMph: number,
    mode: ActivityMode
  ) {
    if (!this.anchorPoint) {
      this.anchorPoint = { lat, lng, time: now, label: 'Home Sanctuary' };
      return;
    }

    if (!this.activeActivitySession) {
      const distFromAnchor = getHaversineDistanceMeters(
        this.anchorPoint.lat,
        this.anchorPoint.lng,
        lat,
        lng
      );

      // Ignore indoor GPS jitter/drift within 55 meters unless user actually left the building premises
      if (distFromAnchor < 55 && speedMps < 1.3) {
        return;
      }

      // User left premises & moved a worthwhile distance -> open a running ongoing activity
      this.activeActivitySession = {
        id: `act-${now}`,
        startTime: now,
        lastSignificantMoveTime: now,
        lastLat: lat,
        lastLng: lng,
        lastSpeedMps: speedMps,
        distanceMeters: distFromAnchor,
        topSpeedMps: speedMps,
        speedReadings: [speedMps],
        modeVotes: { walking: 0, running: 0, driving: 0, metro: 0, flying: 0, [mode]: 1 },
        hardBraking: 0,
        rapidAccel: 0,
        highSpeed: 0,
        phoneUsage: 0,
        points: [
          { lat: this.anchorPoint.lat, lng: this.anchorPoint.lng, time: formatTime(this.anchorPoint.time), speed: '0 mph' },
          { lat, lng, time: timeStr, speed: `${speedMph} mph` },
        ],
      };
      this.notifyActivityChanged();
      return;
    }

    // Ongoing activity in progress — collect route points and monitor for actual stop
    const sess = this.activeActivitySession;
    const stepDist = getHaversineDistanceMeters(sess.lastLat, sess.lastLng, lat, lng);
    const dtSec = Math.max(0.5, (now - sess.lastSignificantMoveTime) / 1000);

    if (stepDist >= 12 || speedMps >= 0.7) {
      sess.distanceMeters += stepDist;
      sess.topSpeedMps = Math.max(sess.topSpeedMps, speedMps);
      sess.speedReadings.push(speedMps);
      sess.modeVotes[mode] = (sess.modeVotes[mode] || 0) + 1;

      if (dtSec <= 15 && mode === 'driving') {
        const accel = (speedMps - sess.lastSpeedMps) / dtSec;
        if (accel > 3.2) sess.rapidAccel += 1;
        else if (accel < -3.2) sess.hardBraking += 1;
        if (speedMph > 55) sess.highSpeed += 1;
      }

      sess.lastLat = lat;
      sess.lastLng = lng;
      sess.lastSpeedMps = speedMps;
      sess.lastSignificantMoveTime = now;
      sess.points.push({ lat, lng, time: timeStr, speed: `${speedMph} mph` });
      if (sess.points.length > 250) {
        sess.points = sess.points.slice(-250);
      }
      this.notifyActivityChanged();
      return;
    }

    // Finalization gate: only finalize after stationary >= 180s (3 min) so short red-lights don't fragment logs
    const stationarySec = (now - sess.lastSignificantMoveTime) / 1000;
    if (stationarySec >= 180) {
      if (sess.distanceMeters >= 80) {
        const dominantMode = (Object.entries(sess.modeVotes).sort((a, b) => b[1] - a[1])[0]?.[0] ||
          'walking') as ActivityMode;
        const durationMin = Math.max(1, Math.round((sess.lastSignificantMoveTime - sess.startTime) / 60000));
        const distKm = Number((sess.distanceMeters / 1000).toFixed(2));
        const distMiles = Number((sess.distanceMeters / 1609.34).toFixed(2));
        const avgMps =
          sess.speedReadings.length > 0
            ? sess.speedReadings.reduce((a, b) => a + b, 0) / sess.speedReadings.length
            : 1.4;
        const topMph = Math.round(sess.topSpeedMps * 2.23694);
        const avgMph = Math.round(avgMps * 2.23694);
        const steps =
          dominantMode === 'walking'
            ? Math.round(distKm * 1310)
            : dominantMode === 'running'
            ? Math.round(distKm * 1050)
            : undefined;
        const flagPenalty = sess.hardBraking * 8 + sess.rapidAccel * 5 + sess.highSpeed * 10;

        const finalized: ActivityLogRecord = {
          id: sess.id,
          mode: dominantMode,
          isOngoing: false,
          fromLocation: this.anchorPoint.label || 'Origin Premises',
          toLocation: `Destination (${lat.toFixed(3)}, ${lng.toFixed(3)})`,
          startTime: sess.startTime,
          endTime: sess.lastSignificantMoveTime,
          timeStr: `${formatTime(sess.startTime)} – ${formatTime(sess.lastSignificantMoveTime)}`,
          durationMin,
          distanceMeters: Math.round(sess.distanceMeters),
          distanceKm: distKm,
          distanceMiles: distMiles,
          steps,
          topSpeedMph: topMph,
          avgSpeedMph: avgMph,
          drivingFlags:
            dominantMode === 'driving'
              ? {
                  hardBraking: sess.hardBraking,
                  rapidAccel: sess.rapidAccel,
                  highSpeed: sess.highSpeed,
                  phoneUsage: sess.phoneUsage,
                }
              : undefined,
          safetyScore: dominantMode === 'driving' ? Math.max(55, 100 - flagPenalty) : undefined,
          points: sess.points,
        };

        this.activityLogs.unshift(finalized);
        if (this.activityLogs.length > 150) {
          this.activityLogs = this.activityLogs.slice(0, 150);
        }
        AsyncStorage.setItem(STORAGE_KEYS.ACTIVITY_LOGS, JSON.stringify(this.activityLogs)).catch(() => {});
      }

      // Update anchor to destination premises and close ongoing activity
      this.anchorPoint = { lat, lng, time: now, label: 'Previous Destination' };
      this.activeActivitySession = null;
      this.notifyActivityChanged();
    }
  }

  public getOngoingActivity(): ActivityLogRecord | null {
    const sess = this.activeActivitySession;
    if (!sess) return null;
    const dominantMode = (Object.entries(sess.modeVotes).sort((a, b) => b[1] - a[1])[0]?.[0] ||
      'walking') as ActivityMode;
    const now = Date.now();
    const durationMin = Math.max(1, Math.round((now - sess.startTime) / 60000));
    const distKm = Number((sess.distanceMeters / 1000).toFixed(2));
    const distMiles = Number((sess.distanceMeters / 1609.34).toFixed(2));
    const avgMps =
      sess.speedReadings.length > 0
        ? sess.speedReadings.reduce((a, b) => a + b, 0) / sess.speedReadings.length
        : sess.lastSpeedMps;
    return {
      id: sess.id,
      mode: dominantMode,
      isOngoing: true,
      fromLocation: this.anchorPoint?.label || 'Origin Premises',
      toLocation: 'Collecting Live Route...',
      startTime: sess.startTime,
      endTime: now,
      timeStr: `Started ${formatTime(sess.startTime)}`,
      durationMin,
      distanceMeters: Math.round(sess.distanceMeters),
      distanceKm: distKm,
      distanceMiles: distMiles,
      steps:
        dominantMode === 'walking'
          ? Math.round(distKm * 1310)
          : dominantMode === 'running'
          ? Math.round(distKm * 1050)
          : undefined,
      topSpeedMph: Math.round(sess.topSpeedMps * 2.23694),
      avgSpeedMph: Math.round(avgMps * 2.23694),
      drivingFlags:
        dominantMode === 'driving'
          ? {
              hardBraking: sess.hardBraking,
              rapidAccel: sess.rapidAccel,
              highSpeed: sess.highSpeed,
              phoneUsage: sess.phoneUsage,
            }
          : undefined,
      points: sess.points,
    };
  }

  public getDayActivityLogs(userName: string = 'YOU', dayIndex: number = 0, memberName?: string): ActivityLogRecord[] {
    const today = new Date();
    const d = new Date(today);
    d.setDate(today.getDate() - dayIndex);
    const dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0).getTime();
    const dayEnd = dayStart + 24 * 60 * 60 * 1000;

    // 1. Live finalized self journeys for this day
    const targetName = (memberName || userName || '').toLowerCase();
    const isSelf = targetName === 'you' || targetName === userName.toLowerCase();
    if (isSelf) {
      const liveForDay = this.activityLogs.filter((l) => l.startTime >= dayStart && l.startTime < dayEnd);
      if (liveForDay.length > 0) {
        return liveForDay.sort((a, b) => b.startTime - a.startTime);
      }
    }

    // 2. Consolidated multi-mode sample journeys (Walking, Running, Driving, Metro, Flying)
    if (targetName.includes('sam')) {
      return [
        {
          id: `log-sam-${dayIndex}-1`,
          mode: 'driving',
          isOngoing: false,
          fromLocation: 'Corporate Office',
          toLocation: 'Prithvi Highway',
          startTime: dayStart + 17.2 * 3600000,
          endTime: dayStart + 17.7 * 3600000,
          timeStr: '5:12 PM – 5:44 PM',
          durationMin: 32,
          distanceMeters: 14800,
          distanceKm: 14.8,
          distanceMiles: 9.2,
          topSpeedMph: 42,
          avgSpeedMph: 26,
          drivingFlags: { hardBraking: 0, rapidAccel: 1, highSpeed: 0, phoneUsage: 0 },
          safetyScore: 95,
          points: [
            { lat: 28.208, lng: 84.041, time: '5:12 PM', speed: '0 mph' },
            { lat: 28.1985, lng: 84.0495, time: '5:25 PM', speed: '38 mph' },
            { lat: 28.189, lng: 84.0545, time: '5:36 PM', speed: '30 mph' },
            { lat: 28.1812, lng: 84.0582, time: '5:44 PM', speed: '0 mph' },
          ],
        },
        {
          id: `log-sam-${dayIndex}-2`,
          mode: 'running',
          isOngoing: false,
          fromLocation: 'Home Sanctuary',
          toLocation: 'Fewa Lakeside Track',
          startTime: dayStart + 6.5 * 3600000,
          endTime: dayStart + 7.1 * 3600000,
          timeStr: '6:30 AM – 7:04 AM',
          durationMin: 34,
          distanceMeters: 5200,
          distanceKm: 5.2,
          distanceMiles: 3.2,
          steps: 5460,
          topSpeedMph: 7,
          avgSpeedMph: 6,
          points: [
            { lat: 28.1882, lng: 84.0621, time: '6:30 AM', speed: '5 mph' },
            { lat: 28.1912, lng: 84.057, time: '6:48 AM', speed: '6 mph' },
            { lat: 28.1882, lng: 84.0621, time: '7:04 AM', speed: '0 mph' },
          ],
        },
      ];
    }

    if (targetName.includes('maya')) {
      return [
        {
          id: `log-maya-${dayIndex}-1`,
          mode: 'walking',
          isOngoing: false,
          fromLocation: 'Lincoln High School',
          toLocation: 'City Library',
          startTime: dayStart + 15.4 * 3600000,
          endTime: dayStart + 15.75 * 3600000,
          timeStr: '3:24 PM – 3:45 PM',
          durationMin: 21,
          distanceMeters: 1650,
          distanceKm: 1.65,
          distanceMiles: 1.0,
          steps: 2160,
          topSpeedMph: 4,
          avgSpeedMph: 3,
          points: [
            { lat: 28.1924, lng: 84.0675, time: '3:24 PM', speed: '3 mph' },
            { lat: 28.1905, lng: 84.065, time: '3:45 PM', speed: '0 mph' },
          ],
        },
        {
          id: `log-maya-${dayIndex}-2`,
          mode: 'metro',
          isOngoing: false,
          fromLocation: 'Annapurna Station',
          toLocation: 'Lincoln High School',
          startTime: dayStart + 7.75 * 3600000,
          endTime: dayStart + 8.1 * 3600000,
          timeStr: '7:45 AM – 8:05 AM',
          durationMin: 20,
          distanceMeters: 6400,
          distanceKm: 6.4,
          distanceMiles: 4.0,
          topSpeedMph: 36,
          avgSpeedMph: 28,
          points: [
            { lat: 28.1882, lng: 84.0621, time: '7:45 AM', speed: '22 mph' },
            { lat: 28.1908, lng: 84.0648, time: '7:56 AM', speed: '34 mph' },
            { lat: 28.1924, lng: 84.0675, time: '8:05 AM', speed: '0 mph' },
          ],
        },
      ];
    }

    return [
      {
        id: `log-sarah-${dayIndex}-1`,
        mode: 'driving',
        isOngoing: false,
        fromLocation: 'Talchowk Market',
        toLocation: 'Home Sanctuary',
        startTime: dayStart + 16.5 * 3600000,
        endTime: dayStart + 16.8 * 3600000,
        timeStr: '4:30 PM – 4:48 PM',
        durationMin: 18,
        distanceMeters: 4200,
        distanceKm: 4.2,
        distanceMiles: 2.6,
        topSpeedMph: 29,
        avgSpeedMph: 18,
        drivingFlags: { hardBraking: 0, rapidAccel: 0, highSpeed: 0, phoneUsage: 0 },
        safetyScore: 100,
        points: [
          { lat: 28.1865, lng: 84.064, time: '4:30 PM', speed: '18 mph' },
          { lat: 28.1882, lng: 84.0621, time: '4:48 PM', speed: '0 mph' },
        ],
      },
      {
        id: `log-sarah-${dayIndex}-2`,
        mode: 'walking',
        isOngoing: false,
        fromLocation: 'Home Sanctuary',
        toLocation: 'Begnas Lake Trail',
        startTime: dayStart + 8.5 * 3600000,
        endTime: dayStart + 9.25 * 3600000,
        timeStr: '8:30 AM – 9:14 AM',
        durationMin: 44,
        distanceMeters: 3100,
        distanceKm: 3.1,
        distanceMiles: 1.9,
        steps: 4060,
        topSpeedMph: 4,
        avgSpeedMph: 3,
        points: [
          { lat: 28.1882, lng: 84.0621, time: '8:30 AM', speed: '3 mph' },
          { lat: 28.1865, lng: 84.064, time: '9:14 AM', speed: '0 mph' },
        ],
      },
    ];
  }

  // -------------------------------------------------------------
  // Data Accessors
  // -------------------------------------------------------------
  public getTodayBreadcrumbs(): TravelBreadcrumb[] {
    return this.breadcrumbs;
  }

  public getLatestTrip(): DrivingTripRecord | null {
    if (this.completedTrips.length > 0) return this.completedTrips[0];
    return null;
  }

  public getAllTrips(): DrivingTripRecord[] {
    return this.completedTrips;
  }

  public logCustomTimelineEvent(event: Omit<DailyTimelineEvent, 'id' | 'timeStr'>) {
    const timeStr = formatTime(event.timestamp);
    const newEvent: DailyTimelineEvent = {
      ...event,
      id: `evt-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      timeStr,
    };
    this.customTimelineEvents.unshift(newEvent);
    if (this.customTimelineEvents.length > 250) {
      this.customTimelineEvents = this.customTimelineEvents.slice(0, 250);
    }
    AsyncStorage.setItem(STORAGE_KEYS.TIMELINE_15D, JSON.stringify(this.customTimelineEvents)).catch(() => {});
  }

  public get15DaysTimeline(userName: string = 'YOU', daysCount: number = 15): DayTimelineBundle[] {
    const days: DayTimelineBundle[] = [];
    const today = new Date();

    for (let i = 0; i < daysCount; i++) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const dateKey = d.toISOString().split('T')[0];
      const isToday = i === 0;
      const isYesterday = i === 1;
      const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
      const dateLabel = isToday ? 'Today' : isYesterday ? 'Yesterday' : `${monthNames[d.getMonth()]} ${d.getDate()}`;
      const dayOfWeek = dayNames[d.getDay()];

      const dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0).getTime();
      const dayEnd = dayStart + 24 * 60 * 60 * 1000;
      const matchedEvents = this.customTimelineEvents.filter(
        (e) => e.timestamp >= dayStart && e.timestamp < dayEnd
      );

      if (isToday) {
        this.completedTrips.forEach((trip) => {
          const tripTime = new Date(trip.createdAt || trip.startTime).getTime();
          if (tripTime >= dayStart && !matchedEvents.some((e) => e.id === trip.id)) {
            matchedEvents.unshift({
              id: trip.id,
              type: 'drove',
              title: `Drive Completed (${trip.distanceMiles} mi)`,
              description: `Top speed: ${trip.topSpeedMph} mph · Score: ${trip.safetyScore}/100`,
              timeStr: formatTime(tripTime),
              timestamp: tripTime,
              distanceMiles: trip.distanceMiles,
              durationMin: trip.durationMin,
              topSpeedMph: trip.topSpeedMph,
              safetyScore: trip.safetyScore,
            });
          }
        });

        if (this.breadcrumbs.length > 5 && !matchedEvents.some((e) => e.type === 'walked')) {
          const lastCrumb = this.breadcrumbs[this.breadcrumbs.length - 1];
          const totalDistMeters = this.breadcrumbs.reduce((acc, c, idx) => {
            if (idx === 0) return 0;
            return acc + getHaversineDistanceMeters(this.breadcrumbs[idx - 1].lat, this.breadcrumbs[idx - 1].lng, c.lat, c.lng);
          }, 0);
          const miles = (totalDistMeters / 1609.34).toFixed(1);
          matchedEvents.push({
            id: 'walk-today-live',
            type: 'walked',
            title: `Walked ${miles} mi to Lekhnath`,
            description: `Active trail · ${this.breadcrumbs.length} live GPS coordinates recorded`,
            timeStr: formatTime(lastCrumb.timestamp),
            timestamp: lastCrumb.timestamp,
            distanceMiles: parseFloat(miles),
          });
        }
      }

      if (matchedEvents.length === 0) {
        if (i % 3 === 0) {
          matchedEvents.push(
            {
              id: `evt-auto-${i}-1`,
              type: 'arrived',
              title: 'Arrived at Home Sanctuary',
              description: 'Stayed 11h 20m · Safe zone active',
              timeStr: '7:40 PM',
              timestamp: dayStart + 19.6 * 3600000,
            },
            {
              id: `evt-auto-${i}-2`,
              type: 'drove',
              title: 'Drive Completed (3.8 mi)',
              description: 'Top speed: 34 mph · Score: 96/100',
              timeStr: '5:15 PM',
              timestamp: dayStart + 17.25 * 3600000,
              distanceMiles: 3.8,
            },
            {
              id: `evt-auto-${i}-3`,
              type: 'walked',
              title: `Walked 1.4 mi to Begnas Lake`,
              description: 'Afternoon trail walk · 32 min duration',
              timeStr: '3:30 PM',
              timestamp: dayStart + 15.5 * 3600000,
              distanceMiles: 1.4,
            }
          );
        } else if (i % 3 === 1) {
          matchedEvents.push(
            {
              id: `evt-auto-${i}-1`,
              type: 'arrived',
              title: 'Arrived at School',
              description: 'On-time morning arrival',
              timeStr: '8:45 AM',
              timestamp: dayStart + 8.75 * 3600000,
            },
            {
              id: `evt-auto-${i}-2`,
              type: 'walked',
              title: 'Walked 0.8 mi near Talchowk',
              description: 'Morning commute · Average speed 3.2 mph',
              timeStr: '8:20 AM',
              timestamp: dayStart + 8.33 * 3600000,
              distanceMiles: 0.8,
            }
          );
        } else {
          matchedEvents.push(
            {
              id: `evt-auto-${i}-1`,
              type: 'stayed',
              title: 'Stayed at Home Sanctuary',
              description: 'Family evening · Battery healthy at 82%',
              timeStr: '9:00 PM',
              timestamp: dayStart + 21 * 3600000,
            },
            {
              id: `evt-auto-${i}-2`,
              type: 'drove',
              title: 'Drive Completed (5.2 mi)',
              description: 'Top speed: 41 mph · Score: 92/100',
              timeStr: '6:30 PM',
              timestamp: dayStart + 18.5 * 3600000,
              distanceMiles: 5.2,
            }
          );
        }
      }

      const totalDist = matchedEvents.reduce((acc, e) => acc + (e.distanceMiles || 0), 0);
      const totalTrips = matchedEvents.filter((e) => e.type === 'drove').length;
      const totalWalks = matchedEvents.filter((e) => e.type === 'walked').length;

      days.push({
        dateKey,
        dateLabel,
        dayOfWeek,
        totalDistanceMiles: parseFloat(totalDist.toFixed(1)),
        totalTrips,
        totalWalks,
        events: matchedEvents.sort((a, b) => b.timestamp - a.timestamp),
      });
    }

    return days;
  }

  private debounceTimer: any = null;
  private persistBreadcrumbsDebounced() {
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(async () => {
      try {
        await AsyncStorage.setItem(STORAGE_KEYS.BREADCRUMBS, JSON.stringify(this.breadcrumbs));
      } catch {}
    }, 2500);
  }
}
