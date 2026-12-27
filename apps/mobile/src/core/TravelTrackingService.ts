import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Network from 'expo-network';
import { ActivityMode, DeviceLocationPing, MotionState } from '../types';
import { FirebaseService } from './firebase';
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
    accidents?: number;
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
  incident?: 'rapid_accel' | 'hard_braking' | 'high_speed' | 'accident';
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
  accidents: number;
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
  accidentEvents: number;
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

type ModeFamily = 'foot' | 'vehicle' | 'air';

interface ActiveActivitySessionState {
  id: string;
  startTime: number;
  startLat: number;
  startLng: number;
  maxRadiusMeters: number;
  lastSignificantMoveTime: number;
  lastLat: number;
  lastLng: number;
  lastSpeedMps: number;
  distanceMeters: number;
  topSpeedMps: number;
  speedReadings: number[];
  modeVotes: Record<ActivityMode, number>;
  currentFamily: ModeFamily;
  pendingFamily: ModeFamily | null;
  pendingCount: number;
  pendingStartTime: number;
  hardBraking: number;
  rapidAccel: number;
  highSpeed: number;
  phoneUsage: number;
  accidents: number;
  points: { lat: number; lng: number; time: string; speed?: string }[];
}

const STORAGE_KEYS = {
  BREADCRUMBS: '@safefamily_travel_breadcrumbs_v1',
  TRIPS: '@safefamily_user_trips_v1',
  LATEST_TRIP: '@safefamily_latest_user_trip',
  OFFLINE_QUEUE: '@safefamily_offline_pings_queue',
  ACTIVE_TRIP: '@safefamily_active_trip_state',
  ACTIVE_ACTIVITY: '@safefamily_active_activity_state',
  ANCHOR_POINT: '@safefamily_anchor_point_state',
  TIMELINE_15D: '@safefamily_timeline_history_15d',
  ACTIVITY_LOGS: '@safefamily_activity_logs_v2',
};

const MAX_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const STALE_SESSION_GAP_MS = 4 * 60 * 1000; // 4 minutes without GPS fix closes previous session
const MAX_NON_FLYING_DURATION_MIN = 720; // 12h cap for corrupted legacy records
const MAX_NON_FLYING_SPEED_KMH = 240;

const FLAG_COOLDOWNS_MS: Record<'hard_braking' | 'rapid_accel' | 'high_speed' | 'accident', number> = {
  hard_braking: 15_000,
  rapid_accel: 15_000,
  high_speed: 30_000,
  accident: 60_000,
};

const ALERT_COOLDOWNS_MS = 60_000;

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

export function toLocalDateKey(dateOrMs: Date | number): string {
  const d = typeof dateOrMs === 'number' ? new Date(dateOrMs) : dateOrMs;
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function getLocalDayRange(dayIndex: number = 0): { date: Date; dateKey: string; dayStart: number; dayEnd: number } {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dayIndex, 0, 0, 0, 0);
  const dayStart = d.getTime();
  const dayEnd = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 0, 0, 0).getTime();
  return { date: d, dateKey: toLocalDateKey(d), dayStart, dayEnd };
}

function getModeFamily(mode: ActivityMode): ModeFamily {
  if (mode === 'flying') return 'air';
  if (mode === 'driving' || mode === 'metro') return 'vehicle';
  return 'foot';
}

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
  return `${hours}:${pad2(minutes)} ${ampm}`;
}

function computeSafetyScore(flags: {
  hardBraking: number;
  rapidAccel: number;
  highSpeed: number;
  phoneUsage: number;
  accidents: number;
}): number {
  let score = 100;
  score -= flags.hardBraking * 6;
  score -= flags.rapidAccel * 4;
  score -= flags.highSpeed * 7;
  score -= flags.phoneUsage * 3;
  score -= flags.accidents * 25;
  return Math.max(0, Math.min(100, Math.round(score)));
}

function isCorruptedActivityRecord(log: ActivityLogRecord): boolean {
  if (!log || !Number.isFinite(log.startTime) || !Number.isFinite(log.distanceMeters)) return true;
  if (log.distanceMeters < 0 || log.durationMin < 0) return true;
  if (log.mode !== 'flying') {
    if (log.durationMin > MAX_NON_FLYING_DURATION_MIN) return true;
    const durHours = Math.max(log.durationMin / 60, 1 / 60);
    const impliedKmh = (log.distanceMeters / 1000) / durHours;
    if (impliedKmh > MAX_NON_FLYING_SPEED_KMH && log.distanceMeters > 5000) return true;
    if ((log.topSpeedMph || 0) * 1.60934 > MAX_NON_FLYING_SPEED_KMH) return true;
  }
  return false;
}

function isCorruptedTripRecord(trip: DrivingTripRecord): boolean {
  if (!trip || !Number.isFinite(trip.durationMin) || !Number.isFinite(trip.distanceKm)) return true;
  if (trip.durationMin < 0 || trip.distanceKm < 0) return true;
  if (trip.durationMin > MAX_NON_FLYING_DURATION_MIN) return true;
  const durHours = Math.max(trip.durationMin / 60, 1 / 60);
  const impliedKmh = trip.distanceKm / durHours;
  if (impliedKmh > MAX_NON_FLYING_SPEED_KMH && trip.distanceKm > 5) return true;
  if ((trip.topSpeedMph || 0) * 1.60934 > MAX_NON_FLYING_SPEED_KMH) return true;
  return false;
}

export class TravelTrackingService {
  private static instance: TravelTrackingService;

  private breadcrumbs: TravelBreadcrumb[] = [];
  private completedTrips: DrivingTripRecord[] = [];
  private offlinePingQueue: DeviceLocationPing[] = [];
  private customTimelineEvents: DailyTimelineEvent[] = [];
  private activityLogs: ActivityLogRecord[] = [];
  private anchorPoint: { lat: number; lng: number; time: number; label: string } | null = null;
  private activeActivitySession: ActiveActivitySessionState | null = null;
  private recentSpeeds: number[] = [];
  private lastFlagEventTime: Record<string, number> = {};
  private lastDrivingAlertTime: Record<string, number> = {};
  private phoneDrivingActiveStartMs: number | null = null;
  private onActivityListeners: Array<() => void> = [];
  private isSyncingQueue = false;
  private hasSentHomeEtaAlert: boolean = false;
  private homeLocation: { lat: number; lng: number } = { lat: 28.1882, lng: 84.0621 };
  private homeRadiusMeters: number = 90;
  private departureStreak: number = 0;
  private drivingAlertsEnabled: boolean = true;
  private lastKnownUserContext: { circleId: string; userId: string; userName: string } | null = null;
  private loadPromise: Promise<void>;
  private sessionPersistTimer: any = null;

  public setHomeLocation(lat: number, lng: number, radiusMeters: number = 90) {
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      this.homeLocation = { lat, lng };
      if (Number.isFinite(radiusMeters) && radiusMeters > 20) {
        this.homeRadiusMeters = Math.max(50, Math.min(300, radiusMeters));
      }
    }
  }

  public setDrivingAlertsEnabled(enabled: boolean) {
    this.drivingAlertsEnabled = Boolean(enabled);
  }

  public activeTrip: ActiveDrivingTrip = this.createEmptyActiveTrip();

  private createEmptyActiveTrip(): ActiveDrivingTrip {
    return {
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
      accidentEvents: 0,
      routePoints: [],
    };
  }

  private onTripChangeListeners: Array<(trip: ActiveDrivingTrip | null) => void> = [];
  private onTripFinalizedListeners: Array<(trip: DrivingTripRecord) => void> = [];

  private constructor() {
    this.loadPromise = this.loadPersistedData();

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

  public async ensureLoaded(): Promise<void> {
    await this.loadPromise;
  }

  private async loadPersistedData() {
    try {
      const [crumbsRaw, tripsRaw, queueRaw, timelineRaw, activityRaw, activeTripRaw, activeActRaw, anchorRaw] =
        await Promise.all([
          AsyncStorage.getItem(STORAGE_KEYS.BREADCRUMBS),
          AsyncStorage.getItem(STORAGE_KEYS.TRIPS),
          AsyncStorage.getItem(STORAGE_KEYS.OFFLINE_QUEUE),
          AsyncStorage.getItem(STORAGE_KEYS.TIMELINE_15D),
          AsyncStorage.getItem(STORAGE_KEYS.ACTIVITY_LOGS),
          AsyncStorage.getItem(STORAGE_KEYS.ACTIVE_TRIP),
          AsyncStorage.getItem(STORAGE_KEYS.ACTIVE_ACTIVITY),
          AsyncStorage.getItem(STORAGE_KEYS.ANCHOR_POINT),
        ]);

      const now = Date.now();
      const retentionCutoff = now - MAX_RETENTION_MS;
      let sanitizedStorage = false;

      if (crumbsRaw) {
        const parsed = JSON.parse(crumbsRaw);
        if (Array.isArray(parsed)) {
          this.breadcrumbs = parsed.filter((c) => c && c.timestamp >= retentionCutoff).slice(-4000);
          if (this.breadcrumbs.length !== parsed.length) sanitizedStorage = true;
        }
      }
      if (tripsRaw) {
        const parsed = JSON.parse(tripsRaw);
        if (Array.isArray(parsed)) {
          const clean = parsed
            .filter((t) => {
              const ts = new Date(t?.createdAt || t?.startTime || 0).getTime();
              return ts >= retentionCutoff && !isCorruptedTripRecord(t);
            })
            .map((t) => ({
              ...t,
              highSpeed: Number(t.highSpeed || 0),
              accidents: Number(t.accidents || 0),
              phoneUsageMin: Number(t.phoneUsageMin || 0),
              hardBraking: Number(t.hardBraking || 0),
              rapidAccel: Number(t.rapidAccel || 0),
            }))
            .slice(0, 150);
          if (clean.length !== parsed.length) sanitizedStorage = true;
          this.completedTrips = clean;
        }
      }
      if (queueRaw) {
        const parsed = JSON.parse(queueRaw);
        if (Array.isArray(parsed)) this.offlinePingQueue = parsed;
      }
      if (timelineRaw) {
        const parsed = JSON.parse(timelineRaw);
        if (Array.isArray(parsed)) {
          this.customTimelineEvents = parsed.filter((e) => e && e.timestamp >= retentionCutoff).slice(0, 400);
        }
      }
      if (activityRaw) {
        const parsed = JSON.parse(activityRaw);
        if (Array.isArray(parsed)) {
          const clean = parsed
            .filter((l) => l && l.startTime >= retentionCutoff && !isCorruptedActivityRecord(l))
            .slice(0, 400);
          if (clean.length !== parsed.length) sanitizedStorage = true;
          this.activityLogs = clean;
        }
      }
      if (activeTripRaw) {
        const parsedTrip = JSON.parse(activeTripRaw);
        if (parsedTrip && parsedTrip.isActive) {
          const ageMin = (now - (parsedTrip.startTime || now)) / 60000;
          if (ageMin > MAX_NON_FLYING_DURATION_MIN || parsedTrip.topSpeedMps * 3.6 > MAX_NON_FLYING_SPEED_KMH) {
            // Discard corrupted active trip
            await AsyncStorage.removeItem(STORAGE_KEYS.ACTIVE_TRIP).catch(() => {});
          } else {
            this.activeTrip = {
              ...this.createEmptyActiveTrip(),
              ...parsedTrip,
              accidentEvents: Number(parsedTrip.accidentEvents || 0),
            };
          }
        }
      }
      if (activeActRaw) {
        const parsedAct = JSON.parse(activeActRaw);
        if (parsedAct && parsedAct.id) {
          const dominantMode = this.getDominantMode(parsedAct.modeVotes);
          const ageMin = (now - (parsedAct.startTime || now)) / 60000;
          if (
            dominantMode !== 'flying' &&
            (ageMin > MAX_NON_FLYING_DURATION_MIN || (parsedAct.topSpeedMps || 0) * 3.6 > MAX_NON_FLYING_SPEED_KMH)
          ) {
            await AsyncStorage.removeItem(STORAGE_KEYS.ACTIVE_ACTIVITY).catch(() => {});
          } else {
            this.activeActivitySession = {
              ...parsedAct,
              currentFamily: parsedAct.currentFamily || getModeFamily(dominantMode),
              pendingFamily: parsedAct.pendingFamily || null,
              pendingCount: Number(parsedAct.pendingCount || 0),
              pendingStartTime: Number(parsedAct.pendingStartTime || 0),
              accidents: Number(parsedAct.accidents || 0),
            };
          }
        }
      }
      if (anchorRaw) {
        const parsedAnchor = JSON.parse(anchorRaw);
        if (parsedAnchor && typeof parsedAnchor.lat === 'number' && typeof parsedAnchor.lng === 'number') {
          this.anchorPoint = parsedAnchor;
        }
      }

      if (sanitizedStorage) {
        await Promise.all([
          AsyncStorage.setItem(STORAGE_KEYS.BREADCRUMBS, JSON.stringify(this.breadcrumbs)),
          AsyncStorage.setItem(STORAGE_KEYS.TRIPS, JSON.stringify(this.completedTrips)),
          AsyncStorage.setItem(STORAGE_KEYS.ACTIVITY_LOGS, JSON.stringify(this.activityLogs)),
        ]).catch(() => {});
      }

      // Finalize any sessions that ended while the app was closed/backgrounded
      await this.checkAndFinalizeStaleSessionsInternal();
    } catch (e) {
      console.warn('[TravelTrackingService] Error loading storage:', e);
    }
  }

  private getDominantMode(modeVotes?: Partial<Record<ActivityMode, number>>): ActivityMode {
    if (!modeVotes) return 'walking';
    const sorted = Object.entries(modeVotes).sort((a, b) => (b[1] || 0) - (a[1] || 0));
    return (sorted[0]?.[0] as ActivityMode) || 'walking';
  }

  private persistSessionsDebounced(immediate: boolean = false) {
    const write = async () => {
      try {
        const ops: Promise<any>[] = [];
        if (this.activeTrip.isActive) {
          ops.push(AsyncStorage.setItem(STORAGE_KEYS.ACTIVE_TRIP, JSON.stringify(this.activeTrip)));
        } else {
          ops.push(AsyncStorage.removeItem(STORAGE_KEYS.ACTIVE_TRIP));
        }
        if (this.activeActivitySession) {
          ops.push(
            AsyncStorage.setItem(STORAGE_KEYS.ACTIVE_ACTIVITY, JSON.stringify(this.activeActivitySession))
          );
        } else {
          ops.push(AsyncStorage.removeItem(STORAGE_KEYS.ACTIVE_ACTIVITY));
        }
        if (this.anchorPoint) {
          ops.push(AsyncStorage.setItem(STORAGE_KEYS.ANCHOR_POINT, JSON.stringify(this.anchorPoint)));
        }
        await Promise.all(ops);
      } catch {}
    };

    if (this.sessionPersistTimer) {
      clearTimeout(this.sessionPersistTimer);
      this.sessionPersistTimer = null;
    }
    if (immediate) {
      write();
    } else {
      this.sessionPersistTimer = setTimeout(() => {
        this.sessionPersistTimer = null;
        write();
      }, 2000);
    }
  }

  private finalizeActivitySessionNow(endLat: number, endLng: number, endTimeMs: number): boolean {
    const sess = this.activeActivitySession;
    if (!sess) return false;
    let saved = false;

    const dominantMode = this.getDominantMode(sess.modeVotes);
    const effectiveEnd = Math.max(sess.startTime, Math.min(endTimeMs, sess.lastSignificantMoveTime));
    const durationMin = Math.max(1, Math.round((effectiveEnd - sess.startTime) / 60000));
    const distKm = Number((sess.distanceMeters / 1000).toFixed(2));
    const distMiles = Number((sess.distanceMeters / 1609.34).toFixed(2));
    // Strict travel-only gate: reject indoor house wandering / GPS drift
    const minDistMeters = dominantMode === 'driving' || dominantMode === 'metro' || dominantMode === 'flying' ? 300 : 150;
    const maxRadius = sess.maxRadiusMeters || 0;
    const leftPremises = maxRadius >= 100;

    const isValidDuration = dominantMode === 'flying' || durationMin <= MAX_NON_FLYING_DURATION_MIN;
    const avgMps =
      sess.speedReadings.length > 0
        ? sess.speedReadings.reduce((a, b) => a + b, 0) / sess.speedReadings.length
        : sess.lastSpeedMps;
    const topMph = Math.round(sess.topSpeedMps * 2.23694);
    const avgMph = Math.round(avgMps * 2.23694);
    const isValidSpeed = dominantMode === 'flying' || topMph * 1.60934 <= MAX_NON_FLYING_SPEED_KMH;

    if (sess.distanceMeters >= minDistMeters && leftPremises && isValidDuration && isValidSpeed) {
      const steps =
        dominantMode === 'walking'
          ? Math.round(distKm * 1300)
          : dominantMode === 'running'
          ? Math.round(distKm * 1050)
          : undefined;
      const flags = {
        hardBraking: sess.hardBraking,
        rapidAccel: sess.rapidAccel,
        highSpeed: sess.highSpeed,
        phoneUsage: sess.phoneUsage,
        accidents: sess.accidents,
      };
      const safetyScore = dominantMode === 'driving' ? computeSafetyScore(flags) : undefined;

      const finalized: ActivityLogRecord = {
        id: sess.id,
        mode: dominantMode,
        isOngoing: false,
        fromLocation: this.anchorPoint?.label || 'Origin Premises',
        toLocation: `Destination (${endLat.toFixed(3)}, ${endLng.toFixed(3)})`,
        startTime: sess.startTime,
        endTime: effectiveEnd,
        timeStr: `${formatTime(sess.startTime)} – ${formatTime(effectiveEnd)}`,
        durationMin,
        distanceMeters: Math.round(sess.distanceMeters),
        distanceKm: distKm,
        distanceMiles: distMiles,
        steps,
        topSpeedMph: topMph,
        avgSpeedMph: avgMph,
        drivingFlags: dominantMode === 'driving' ? flags : undefined,
        safetyScore,
        points: sess.points,
      };

      if (!this.activityLogs.some((l) => l.id === finalized.id)) {
        const retentionCutoff = Date.now() - MAX_RETENTION_MS;
        this.activityLogs.unshift(finalized);
        this.activityLogs = this.activityLogs
          .filter((l) => l.startTime >= retentionCutoff)
          .slice(0, 400);
        AsyncStorage.setItem(STORAGE_KEYS.ACTIVITY_LOGS, JSON.stringify(this.activityLogs)).catch(() => {});
        // Sync this day's activity summary to Firestore routeDays so other Nest members see it too
        const ctx = this.lastKnownUserContext;
        if (ctx?.circleId && ctx?.userId) {
          const dayKey = toLocalDateKey(finalized.startTime);
          const dayLogs = this.activityLogs.filter((l) => toLocalDateKey(l.startTime) === dayKey);
          FirebaseService.saveRouteDay(ctx.circleId, ctx.userId, dayKey, dayLogs).catch(() => {});
        }
        saved = true;
      }
    }

    this.anchorPoint = { lat: endLat, lng: endLng, time: effectiveEnd, label: 'Previous Stop' };
    this.activeActivitySession = null;
    this.persistSessionsDebounced(true);
    this.notifyActivityChanged();
    return saved;
  }

  private async checkAndFinalizeStaleSessionsInternal(
    userId?: string,
    circleId?: string,
    userName?: string,
    referenceNowMs?: number
  ): Promise<boolean> {
    let changed = false;
    const now = referenceNowMs || Date.now();

    let uid = userId || this.lastKnownUserContext?.userId || '';
    let cid = circleId || this.lastKnownUserContext?.circleId || '';
    let uname = userName || this.lastKnownUserContext?.userName || 'YOU';
    if (!uid || !cid) {
      try {
        const raw = await AsyncStorage.getItem('@ournest_bg_tracking_ctx');
        if (raw) {
          const ctx = JSON.parse(raw);
          uid = uid || ctx?.userId || '';
          cid = cid || ctx?.circleId || '';
          uname = uname !== 'YOU' ? uname : ctx?.userName || 'YOU';
        }
      } catch {}
    }

    if (this.activeTrip.isActive && now - this.activeTrip.lastTimestamp >= STALE_SESSION_GAP_MS) {
      await this.finalizeActiveTrip(uid || 'self', cid, uname);
      changed = true;
    }

    if (this.activeActivitySession) {
      const staleThresholdMs =
        this.activeActivitySession.currentFamily === 'vehicle'
          ? 210_000 // 3.5 min for driving/metro
          : 150_000; // 2.5 min for walking/running
      if (now - this.activeActivitySession.lastSignificantMoveTime >= staleThresholdMs) {
        this.finalizeActivitySessionNow(
          this.activeActivitySession.lastLat,
          this.activeActivitySession.lastLng,
          this.activeActivitySession.lastSignificantMoveTime
        );
        changed = true;
      }
    }

    return changed;
  }

  public async checkAndFinalizeStaleSessions(
    userId?: string,
    circleId?: string,
    userName?: string
  ): Promise<boolean> {
    await this.ensureLoaded();
    return await this.checkAndFinalizeStaleSessionsInternal(userId, circleId, userName);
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
   * Called by CrashDetector or UI when a crash/impact event is detected.
   */
  public recordAccidentEvent(
    userId?: string,
    circleId?: string,
    userName?: string,
    lat?: number,
    lng?: number
  ) {
    const now = Date.now();
    if (this.lastFlagEventTime.accident && now - this.lastFlagEventTime.accident < FLAG_COOLDOWNS_MS.accident) {
      return;
    }
    this.lastFlagEventTime.accident = now;
    const timeStr = formatTime(now);

    if (this.activeTrip.isActive) {
      this.activeTrip.accidentEvents += 1;
      const pLat = lat ?? this.activeTrip.lastLat;
      const pLng = lng ?? this.activeTrip.lastLng;
      this.activeTrip.routePoints.push({
        lat: pLat,
        lng: pLng,
        timestamp: now,
        time: timeStr,
        speedMph: Math.round(this.activeTrip.lastSpeedMps * 2.23694),
        speedKmh: Math.round(this.activeTrip.lastSpeedMps * 3.6),
        incident: 'accident',
        incidentLabel: 'Possible Impact / Crash',
      });
      this.notifyTripChange();
    }

    if (this.activeActivitySession) {
      this.activeActivitySession.accidents += 1;
      this.notifyActivityChanged();
    }

    this.persistSessionsDebounced(true);

    const cid = circleId || this.lastKnownUserContext?.circleId;
    const uid = userId || this.lastKnownUserContext?.userId;
    const uname = userName || this.lastKnownUserContext?.userName || 'Member';
    if (cid && uid) {
      FirebaseService.publishAlert(cid, {
        circleId: cid,
        userId: uid,
        userName: uname,
        type: 'sos' as any,
        title: `🚨 Possible Crash / Impact detected for ${uname}`,
        subtitle: `High-G impact followed by sudden stop at ${timeStr}`,
        timestamp: now,
        iconBg: '#FEE2E2',
        iconStroke: '#DC2626',
      }).catch(() => {});
    }
  }

  private getSmoothedSpeedMps(rawSpeedMps: number): number {
    this.recentSpeeds.push(rawSpeedMps);
    if (this.recentSpeeds.length > 3) {
      this.recentSpeeds.shift();
    }
    // Use median of last 3 samples to kill single-sample GPS spikes
    const sorted = [...this.recentSpeeds].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
  }

  private classifyMode(speedMps: number, altitudeMeters: number, isCurrentlyDriving: boolean): ActivityMode {
    const motion = MotionManager.getInstance();
    const accelVar = motion.getLatestAccelVariance();
    const accelFresh = motion.isAccelFresh();

    if (speedMps > 65 || (speedMps > 45 && altitudeMeters > 1200)) {
      return 'flying';
    }
    // Metro ONLY when accelerometer is actively live & verified smooth glide
    if (accelFresh && accelVar < 0.025 && speedMps >= 12 && speedMps <= 32) {
      return 'metro';
    }
    if (speedMps >= 4.8 || (isCurrentlyDriving && speedMps >= 3.2)) {
      return 'driving';
    }
    if (accelFresh && speedMps >= 2.3 && speedMps < 4.8 && accelVar >= 0.12) {
      return 'running';
    }
    return 'walking';
  }

  private canTriggerFlag(flag: 'hard_braking' | 'rapid_accel' | 'high_speed' | 'accident', now: number): boolean {
    const last = this.lastFlagEventTime[flag] || 0;
    if (now - last < FLAG_COOLDOWNS_MS[flag]) return false;
    this.lastFlagEventTime[flag] = now;
    return true;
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
    await this.ensureLoaded();
    this.lastKnownUserContext = { circleId, userId, userName };
    const lat = ping.latitude;
    const lng = ping.longitude;
    const now = ping.timestamp_epoch_ms || Date.now();
    const accuracy = Number(ping.horizontal_accuracy_meters ?? 15);

    // Reject inaccurate cell-tower / cold-start fixes immediately
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || !Number.isFinite(accuracy) || accuracy > 65) {
      return;
    }

    // Pre-update stale session check: permanently prevents multi-day 136h sessions!
    await this.checkAndFinalizeStaleSessionsInternal(userId, circleId, userName, now);

    // Check impossible teleport jumps vs previous reference point
    const prevRef = this.activeActivitySession
      ? {
          lat: this.activeActivitySession.lastLat,
          lng: this.activeActivitySession.lastLng,
          ts: this.activeActivitySession.lastSignificantMoveTime,
        }
      : this.anchorPoint
      ? { lat: this.anchorPoint.lat, lng: this.anchorPoint.lng, ts: this.anchorPoint.time }
      : null;

    if (prevRef && prevRef.ts > 0) {
      const dtSec = (now - prevRef.ts) / 1000;
      if (dtSec > 0) {
        const jumpMeters = getHaversineDistanceMeters(prevRef.lat, prevRef.lng, lat, lng);
        const impliedSpeedMps = jumpMeters / dtSec;
        const looksLikeFlight = impliedSpeedMps > 70 && (ping.altitude_meters || 0) > 1200;
        if (!looksLikeFlight && ((jumpMeters > 500 && impliedSpeedMps > 95) || (jumpMeters > 2000 && dtSec < 15))) {
          // Teleport jump detected — discard bad GPS fix
          return;
        }
      }
    }

    // Derived speed fallback if Android fused location returned 0 / -1
    let rawSpeedMps = Math.max(0, Number(ping.speed_mps) || 0);
    if (rawSpeedMps <= 0.2 && prevRef && prevRef.ts > 0) {
      const dtSec = (now - prevRef.ts) / 1000;
      if (dtSec >= 1 && dtSec <= 120) {
        const dist = getHaversineDistanceMeters(prevRef.lat, prevRef.lng, lat, lng);
        if (dist >= Math.max(6, accuracy * 0.4)) {
          const derived = dist / dtSec;
          if (derived > 0.2 && derived <= 65) {
            rawSpeedMps = derived;
          }
        }
      }
    }

    const smoothedSpeedMps = this.getSmoothedSpeedMps(rawSpeedMps);
    const speedMps = rawSpeedMps > 0.2 ? smoothedSpeedMps : rawSpeedMps;
    const speedMph = Math.round(speedMps * 2.23694);
    const speedKmh = Math.round(speedMps * 3.6);
    const battery = ping.battery_percentage || 100;
    const timeStr = formatTime(now);

    const isCurrentlyDriving = this.activeTrip.isActive || this.activeActivitySession?.currentFamily === 'vehicle';
    const classifiedMode = this.classifyMode(speedMps, ping.altitude_meters || 0, isCurrentlyDriving);

    // 1. Premises & Drift Filter for Breadcrumbs (Only record when moved >= 25m)
    const lastCrumb = this.breadcrumbs[this.breadcrumbs.length - 1];
    let shouldRecordCrumb = true;
    if (lastCrumb) {
      const distFromLast = getHaversineDistanceMeters(lastCrumb.lat, lastCrumb.lng, lat, lng);
      if (distFromLast < 25) {
        shouldRecordCrumb = false;
      }
    }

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
          : speedMps >= 0.45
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
      const retentionCutoff = now - MAX_RETENTION_MS;
      if (this.breadcrumbs.length > 4000) {
        this.breadcrumbs = this.breadcrumbs.filter((c) => c.timestamp >= retentionCutoff).slice(-4000);
      }
      this.persistBreadcrumbsDebounced();
    }

    // 2. Real-Time Driving Telematics Engine
    const isVehicleSpeed = speedMps >= 4.8; // >= ~17.3 km/h (10.7 mph)
    const isMovingInActiveTrip = this.activeTrip.isActive && speedMps >= 1.2;
    let currentIncident: RecordedRoutePoint['incident'] = undefined;
    let incidentLabel: string | undefined = undefined;
    let phoneMinIncrement = 0;

    if (isVehicleSpeed || isMovingInActiveTrip) {
      if (!this.activeTrip.isActive) {
        this.phoneDrivingActiveStartMs = null;
        this.activeTrip = {
          isActive: true,
          id: `trip-${now}`,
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
          accidentEvents: 0,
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
        this.persistSessionsDebounced(true);
        this.notifyTripChange();
      } else {
        const trip = this.activeTrip;
        const distIncrement = getHaversineDistanceMeters(trip.lastLat, trip.lastLng, lat, lng);
        const dt = (now - trip.lastTimestamp) / 1000;

        // Guard against impossible segment jump inside trip
        if (dt > 0 && distIncrement / dt > 85) {
          return;
        }

        const updatedDistance = trip.distanceMeters + distIncrement;
        const updatedTopSpeed = Math.max(trip.topSpeedMps, speedMps);

        let newRapidAccel = trip.rapidAccelEvents;
        let newHardBraking = trip.hardBrakingEvents;
        let newHighSpeed = trip.highSpeedEvents;
        let newAccidents = trip.accidentEvents;

        // Accident / Crash Detection: high-G impact while driving + sudden stop
        const peakG = MotionManager.getInstance().getPeakGForce();
        if (peakG >= 3.8 && trip.lastSpeedMps >= 5.0 && speedMps <= 1.5 && this.canTriggerFlag('accident', now)) {
          newAccidents += 1;
          currentIncident = 'accident';
          incidentLabel = 'Possible Crash / Impact';
        }

        // Hard Braking & Rapid Acceleration (works for BOTH foreground 1.5s & background 8-15s intervals!)
        const deltaV = speedMps - trip.lastSpeedMps;
        if (!currentIncident && dt >= 1 && dt <= 15) {
          if (dt <= 4) {
            const accel = deltaV / dt;
            if (accel <= -2.6 && this.canTriggerFlag('hard_braking', now)) {
              newHardBraking += 1;
              currentIncident = 'hard_braking';
              incidentLabel = 'Hard Braking';
            } else if (accel >= 2.5 && this.canTriggerFlag('rapid_accel', now)) {
              newRapidAccel += 1;
              currentIncident = 'rapid_accel';
              incidentLabel = 'Rapid Accel';
            }
          } else {
            if (deltaV <= -9.5 && this.canTriggerFlag('hard_braking', now)) {
              newHardBraking += 1;
              currentIncident = 'hard_braking';
              incidentLabel = 'Hard Braking';
            } else if (deltaV >= 8.5 && this.canTriggerFlag('rapid_accel', now)) {
              newRapidAccel += 1;
              currentIncident = 'rapid_accel';
              incidentLabel = 'Rapid Accel';
            }
          }
        }

        // High Speed (>= 60 mph / 96 km/h)
        if (!currentIncident && speedMph >= 60 && this.canTriggerFlag('high_speed', now)) {
          newHighSpeed += 1;
          currentIncident = 'high_speed';
          incidentLabel = 'High Speed';
        }

        // Phone Usage while driving (>= 15 mph / 6.7 m/s in active foreground for >= 60s)
        if (AppState.currentState === 'active' && speedMps >= 6.7) {
          if (this.phoneDrivingActiveStartMs === null) {
            this.phoneDrivingActiveStartMs = now;
          } else if (now - this.phoneDrivingActiveStartMs >= 60_000) {
            phoneMinIncrement = 1;
            this.phoneDrivingActiveStartMs = now;
          }
        } else {
          this.phoneDrivingActiveStartMs = null;
        }

        // Proactive Parent Alert for Driving Incidents (Rate-limited 60s per incident type)
        if (
          this.drivingAlertsEnabled &&
          currentIncident &&
          (!this.lastDrivingAlertTime[currentIncident] || now - this.lastDrivingAlertTime[currentIncident] > ALERT_COOLDOWNS_MS)
        ) {
          this.lastDrivingAlertTime[currentIncident] = now;
          let alertTitle = '';
          let alertSub = '';
          if (currentIncident === 'accident') {
            alertTitle = `🚨 Possible Crash / Impact detected for ${userName}`;
            alertSub = `High-G impact followed by sudden stop at ${timeStr}`;
          } else if (currentIncident === 'hard_braking') {
            alertTitle = `⚠️ Driving Alert: Hard Braking detected for ${userName}`;
            alertSub = `Sudden deceleration detected (${speedMph} mph) · Drive safely`;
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
              type: (currentIncident === 'accident' ? 'sos' : 'driving') as any,
              title: alertTitle,
              subtitle: alertSub,
              timestamp: now,
              iconBg: currentIncident === 'high_speed' || currentIncident === 'accident' ? '#FEE2E2' : '#FFF0C2',
              iconStroke: currentIncident === 'high_speed' || currentIncident === 'accident' ? '#EF4444' : '#F59E0B',
            }).catch(() => {});
          }
        }

        // Proactive Home ETA Alert
        const distToHomeMeters = getHaversineDistanceMeters(lat, lng, this.homeLocation.lat, this.homeLocation.lng);
        if (speedMps > 3.5 && distToHomeMeters > 500 && distToHomeMeters < 12000 && !this.hasSentHomeEtaAlert) {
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
          speedReadings: [...trip.speedReadings, speedMps].slice(-600),
          rapidAccelEvents: newRapidAccel,
          hardBrakingEvents: newHardBraking,
          highSpeedEvents: newHighSpeed,
          phoneUsageEvents: trip.phoneUsageEvents + phoneMinIncrement,
          accidentEvents: newAccidents,
          routePoints: [...trip.routePoints, newPoint].slice(-500),
        };
        this.persistSessionsDebounced(false);
        this.notifyTripChange();
      }
    } else if (this.activeTrip.isActive) {
      this.phoneDrivingActiveStartMs = null;
      // Keep drive alive across traffic lights: finalize after 210s (3.5 min) stationary
      const idleSeconds = (now - this.activeTrip.lastTimestamp) / 1000;
      if (idleSeconds >= 210) {
        await this.finalizeActiveTrip(userId, circleId, userName);
      }
    }

    // 3. Consolidated Ongoing Activity Session + Smart Mode Transition Split
    this.updateActivitySession(
      lat,
      lng,
      now,
      timeStr,
      speedMps,
      speedMph,
      classifiedMode,
      currentIncident,
      phoneMinIncrement
    );

    // 4. Queue Location Ping for Offline-Resilient Cloud Synchronization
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
    const endTimeMs = trip.lastTimestamp > trip.startTime ? trip.lastTimestamp : Date.now();
    const durationMin = Math.max(1, Math.round((endTimeMs - trip.startTime) / (60 * 1000)));
    const distanceKm = parseFloat((trip.distanceMeters / 1000).toFixed(2));
    const distanceMiles = parseFloat((distanceKm * 0.621371).toFixed(2));
    const topSpeedMph = Math.round(trip.topSpeedMps * 2.23694);

    let avgSpeedMps = 0;
    if (trip.speedReadings.length > 0) {
      avgSpeedMps = trip.speedReadings.reduce((a, b) => a + b, 0) / trip.speedReadings.length;
    }
    const avgSpeedMph = Math.round(avgSpeedMps * 2.23694);

    const score = computeSafetyScore({
      hardBraking: trip.hardBrakingEvents,
      rapidAccel: trip.rapidAccelEvents,
      highSpeed: trip.highSpeedEvents,
      phoneUsage: trip.phoneUsageEvents,
      accidents: trip.accidentEvents,
    });

    const tripRecord: DrivingTripRecord = {
      id: trip.id,
      userId,
      circleId,
      title: `Drive with ${userName}`,
      startTime: new Date(trip.startTime).toISOString(),
      endTime: new Date(endTimeMs).toISOString(),
      durationMin,
      distanceKm,
      distanceMiles,
      topSpeedMph,
      avgSpeedMph,
      hardBraking: trip.hardBrakingEvents,
      rapidAccel: trip.rapidAccelEvents,
      highSpeed: trip.highSpeedEvents,
      phoneUsageMin: trip.phoneUsageEvents,
      accidents: trip.accidentEvents,
      safetyScore: score,
      routePoints: trip.routePoints,
      createdAt: new Date(endTimeMs).toISOString(),
    };

    const isMeaningfulTrip = trip.distanceMeters >= 120 && !isCorruptedTripRecord(tripRecord);
    if (isMeaningfulTrip) {
      const retentionCutoff = Date.now() - MAX_RETENTION_MS;
      this.completedTrips.unshift(tripRecord);
      this.completedTrips = this.completedTrips
        .filter((t) => new Date(t.createdAt || t.startTime).getTime() >= retentionCutoff)
        .slice(0, 150);

      // Ensure Activity Routes log also contains this drive so both views always agree
      const hasMatchingActivity = this.activityLogs.some(
        (l) => l.mode === 'driving' && Math.abs(l.startTime - trip.startTime) <= 2 * 60 * 1000
      );
      if (!hasMatchingActivity) {
        const lastPt = trip.routePoints[trip.routePoints.length - 1];
        const actRecord: ActivityLogRecord = {
          id: trip.id,
          mode: 'driving',
          isOngoing: false,
          fromLocation: this.anchorPoint?.label || 'Origin',
          toLocation: lastPt
            ? `Destination (${lastPt.lat.toFixed(3)}, ${lastPt.lng.toFixed(3)})`
            : 'Destination',
          startTime: trip.startTime,
          endTime: endTimeMs,
          timeStr: `${formatTime(trip.startTime)} – ${formatTime(endTimeMs)}`,
          durationMin,
          distanceMeters: Math.round(trip.distanceMeters),
          distanceKm,
          distanceMiles,
          topSpeedMph,
          avgSpeedMph,
          drivingFlags: {
            hardBraking: trip.hardBrakingEvents,
            rapidAccel: trip.rapidAccelEvents,
            highSpeed: trip.highSpeedEvents,
            phoneUsage: trip.phoneUsageEvents,
            accidents: trip.accidentEvents,
          },
          safetyScore: score,
          points: trip.routePoints.map((p) => ({
            lat: p.lat,
            lng: p.lng,
            time: p.time,
            speed: `${p.speedMph} mph`,
          })),
        };
        this.activityLogs.unshift(actRecord);
        this.activityLogs = this.activityLogs
          .filter((l) => l.startTime >= retentionCutoff)
          .slice(0, 400);
        AsyncStorage.setItem(STORAGE_KEYS.ACTIVITY_LOGS, JSON.stringify(this.activityLogs)).catch(() => {});
        this.notifyActivityChanged();
      }
    }

    this.activeTrip = this.createEmptyActiveTrip();
    this.hasSentHomeEtaAlert = false;
    this.phoneDrivingActiveStartMs = null;
    this.persistSessionsDebounced(true);
    this.notifyTripChange();

    if (!isMeaningfulTrip) {
      return null;
    }

    try {
      await Promise.all([
        AsyncStorage.setItem(STORAGE_KEYS.TRIPS, JSON.stringify(this.completedTrips)),
        AsyncStorage.setItem(STORAGE_KEYS.LATEST_TRIP, JSON.stringify(tripRecord)),
      ]);
    } catch {}

    if (circleId) {
      this.syncTripToCloud(circleId, tripRecord);
    }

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
    this.offlinePingQueue.push(ping);
    if (this.offlinePingQueue.length > 2000) {
      this.offlinePingQueue = this.offlinePingQueue.slice(-2000);
    }

    try {
      const net = await Network.getNetworkStateAsync();
      if (net.isConnected && net.isInternetReachable !== false) {
        await this.flushSyncQueue(circleId, userId, userName);
      } else {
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
      try {
        await ApiService.recordLocationBatch(circleId, pingsToSend);
      } catch {}
      const latestPing = pingsToSend[pingsToSend.length - 1];
      if (latestPing) {
        await FirebaseService.publishLocation(circleId, userId, latestPing, userName, 'Member').catch(() => {});
      }
      this.offlinePingQueue = [];
      await AsyncStorage.removeItem(STORAGE_KEYS.OFFLINE_QUEUE);
    } catch {
      // Failed to sync, keep in queue
    } finally {
      this.isSyncingQueue = false;
    }
  }

  // -------------------------------------------------------------
  // Activity Session Engine (Premises Filter + Mode Split + Real Flags)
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

  private createActivitySession(
    lat: number,
    lng: number,
    now: number,
    timeStr: string,
    speedMps: number,
    speedMph: number,
    mode: ActivityMode,
    initialDistMeters: number
  ): ActiveActivitySessionState {
    // ALWAYS use current departure timestamp (never stale anchorPoint.time from hours ago!)
    return {
      id: `act-${now}`,
      startTime: now,
      startLat: lat,
      startLng: lng,
      maxRadiusMeters: Math.max(0, initialDistMeters),
      lastSignificantMoveTime: now,
      lastLat: lat,
      lastLng: lng,
      lastSpeedMps: speedMps,
      distanceMeters: initialDistMeters,
      topSpeedMps: speedMps,
      speedReadings: [speedMps],
      modeVotes: { walking: 0, running: 0, driving: 0, metro: 0, flying: 0, [mode]: 1 },
      currentFamily: getModeFamily(mode),
      pendingFamily: null,
      pendingCount: 0,
      pendingStartTime: 0,
      hardBraking: 0,
      rapidAccel: 0,
      highSpeed: 0,
      phoneUsage: 0,
      accidents: 0,
      points: [
        { lat, lng, time: timeStr, speed: `${speedMph} mph` },
      ],
    };
  }

  private updateActivitySession(
    lat: number,
    lng: number,
    now: number,
    timeStr: string,
    speedMps: number,
    speedMph: number,
    mode: ActivityMode,
    incident?: RecordedRoutePoint['incident'],
    phoneMinIncrement: number = 0
  ) {
    if (!this.anchorPoint) {
      this.anchorPoint = { lat, lng, time: now, label: 'Origin Premises' };
      this.departureStreak = 0;
      this.persistSessionsDebounced(false);
      return;
    }

    if (!this.activeActivitySession) {
      const distFromAnchor = getHaversineDistanceMeters(
        this.anchorPoint.lat,
        this.anchorPoint.lng,
        lat,
        lng
      );

      const anchorDistFromHome = getHaversineDistanceMeters(
        this.anchorPoint.lat,
        this.anchorPoint.lng,
        this.homeLocation.lat,
        this.homeLocation.lng
      );
      const isAtHome = anchorDistFromHome <= this.homeRadiusMeters + 30;
      const requiredDepartureDist = isAtHome ? Math.max(120, this.homeRadiusMeters + 30) : 120;

      // Ignore indoor house movement & GPS drift strictly!
      if (distFromAnchor < requiredDepartureDist) {
        this.departureStreak = 0;
        return;
      }

      // Require confirmed sustained departure (3 consecutive moving fixes OR speed >= 2.2 m/s across 2 fixes)
      this.departureStreak += 1;
      const confirmedDeparture =
        this.departureStreak >= 3 || (speedMps >= 2.2 && this.departureStreak >= 2);
      if (!confirmedDeparture) {
        return;
      }
      this.departureStreak = 0;

      const safeInitDist = distFromAnchor <= 400 ? distFromAnchor : 0;
      if (distFromAnchor > 400) {
        this.anchorPoint = { lat, lng, time: now, label: 'Origin Premises' };
      }

      this.activeActivitySession = this.createActivitySession(
        lat,
        lng,
        now,
        timeStr,
        speedMps,
        speedMph,
        mode,
        safeInitDist
      );
      this.persistSessionsDebounced(true);
      this.notifyActivityChanged();
      return;
    }

    const sess = this.activeActivitySession;
    const radiusFromStart = getHaversineDistanceMeters(
      sess.startLat ?? sess.lastLat,
      sess.startLng ?? sess.lastLng,
      lat,
      lng
    );
    if (radiusFromStart > (sess.maxRadiusMeters || 0)) {
      sess.maxRadiusMeters = radiusFromStart;
    }
    const stepDist = getHaversineDistanceMeters(sess.lastLat, sess.lastLng, lat, lng);
    const moveThreshold = sess.currentFamily === 'vehicle' ? 35 : 25;
    const isMoving = stepDist >= 12 || speedMps >= (sess.currentFamily === 'vehicle' ? 1.2 : 0.45);

    if (isMoving) {
      const nextFamily = getModeFamily(mode);

      // Detect sustained mode-family switch (e.g. walked -> drove, or drove -> walked)
      if (nextFamily !== sess.currentFamily && speedMps >= 0.6) {
        if (sess.pendingFamily === nextFamily) {
          sess.pendingCount += 1;
        } else {
          sess.pendingFamily = nextFamily;
          sess.pendingCount = 1;
          sess.pendingStartTime = now;
        }
        if (sess.pendingCount >= 4 && now - sess.pendingStartTime >= 25_000) {
          // Cleanly split: finalize previous activity, then start new activity with new mode
          this.finalizeActivitySessionNow(sess.lastLat, sess.lastLng, sess.lastSignificantMoveTime);
          this.activeActivitySession = this.createActivitySession(
            lat,
            lng,
            now,
            timeStr,
            speedMps,
            speedMph,
            mode,
            0
          );
          this.persistSessionsDebounced(true);
          this.notifyActivityChanged();
          return;
        }
      } else {
        sess.pendingFamily = null;
        sess.pendingCount = 0;
        sess.pendingStartTime = 0;
      }

      sess.distanceMeters += stepDist;
      sess.topSpeedMps = Math.max(sess.topSpeedMps, speedMps);
      sess.speedReadings.push(speedMps);
      if (sess.speedReadings.length > 600) sess.speedReadings.shift();
      sess.modeVotes[mode] = (sess.modeVotes[mode] || 0) + 1;

      // Keep driving flags 100% synced with activeTrip telematics engine
      if (this.activeTrip.isActive && sess.currentFamily === 'vehicle') {
        sess.hardBraking = this.activeTrip.hardBrakingEvents;
        sess.rapidAccel = this.activeTrip.rapidAccelEvents;
        sess.highSpeed = this.activeTrip.highSpeedEvents;
        sess.phoneUsage = this.activeTrip.phoneUsageEvents;
        sess.accidents = this.activeTrip.accidentEvents;
      } else {
        if (incident === 'hard_braking') sess.hardBraking += 1;
        else if (incident === 'rapid_accel') sess.rapidAccel += 1;
        else if (incident === 'high_speed') sess.highSpeed += 1;
        else if (incident === 'accident') sess.accidents += 1;
        sess.phoneUsage += phoneMinIncrement;
      }

      // Only advance stationary timer when user moved meaningfully beyond jitter threshold
      if (stepDist >= moveThreshold || speedMps >= 1.2) {
        sess.lastSignificantMoveTime = now;
      }

      sess.lastLat = lat;
      sess.lastLng = lng;
      sess.lastSpeedMps = speedMps;
      sess.points.push({ lat, lng, time: timeStr, speed: `${speedMph} mph` });
      if (sess.points.length > 350) {
        sess.points = sess.points.slice(-350);
      }
      this.persistSessionsDebounced(false);
      this.notifyActivityChanged();
      return;
    }

    // Sustained stillness finalization gate (prevents red-light splits!)
    const stationarySec = (now - sess.lastSignificantMoveTime) / 1000;
    const stopLimitSec = sess.currentFamily === 'vehicle' ? 210 : 150;
    if (stationarySec >= stopLimitSec) {
      this.finalizeActivitySessionNow(lat, lng, sess.lastSignificantMoveTime);
    }
  }

  public getOngoingActivity(): ActivityLogRecord | null {
    const sess = this.activeActivitySession;
    if (!sess) return null;
    const dominantMode = this.getDominantMode(sess.modeVotes);
    const now = Date.now();
    // Guard against displaying stale hours if app just woke up
    if (now - sess.lastSignificantMoveTime >= STALE_SESSION_GAP_MS) {
      return null;
    }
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
          ? Math.round(distKm * 1300)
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
              accidents: sess.accidents,
            }
          : undefined,
      points: sess.points,
    };
  }

  public getDayActivityLogs(userName: string = 'YOU', dayIndex: number = 0, memberName?: string): ActivityLogRecord[] {
    const { dayStart, dayEnd } = getLocalDayRange(dayIndex);
    const targetName = (memberName || userName || '').toLowerCase();
    const isSelf = targetName === 'you' || targetName === userName.toLowerCase();
    if (!isSelf) {
      return [];
    }
    return this.activityLogs
      .filter((l) => l.startTime >= dayStart && l.startTime < dayEnd)
      .sort((a, b) => b.startTime - a.startTime);
  }

  // -------------------------------------------------------------
  // Data Accessors
  // -------------------------------------------------------------
  public getTodayBreadcrumbs(): TravelBreadcrumb[] {
    const { dayStart, dayEnd } = getLocalDayRange(0);
    return this.breadcrumbs.filter((c) => c.timestamp >= dayStart && c.timestamp < dayEnd);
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
    const retentionCutoff = Date.now() - MAX_RETENTION_MS;
    this.customTimelineEvents.unshift(newEvent);
    this.customTimelineEvents = this.customTimelineEvents
      .filter((e) => e.timestamp >= retentionCutoff)
      .slice(0, 400);
    AsyncStorage.setItem(STORAGE_KEYS.TIMELINE_15D, JSON.stringify(this.customTimelineEvents)).catch(() => {});
  }

  public get15DaysTimeline(userName: string = 'YOU', daysCount: number = 15): DayTimelineBundle[] {
    const days: DayTimelineBundle[] = [];
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

    for (let i = 0; i < daysCount; i++) {
      const { date: d, dateKey, dayStart, dayEnd } = getLocalDayRange(i);
      const isToday = i === 0;
      const isYesterday = i === 1;
      const dateLabel = isToday ? 'Today' : isYesterday ? 'Yesterday' : `${monthNames[d.getMonth()]} ${d.getDate()}`;
      const dayOfWeek = dayNames[d.getDay()];

      const matchedEvents: DailyTimelineEvent[] = [
        ...this.customTimelineEvents.filter((e) => e.timestamp >= dayStart && e.timestamp < dayEnd),
      ];

      // Include completed driving trips for EVERY day (not just today!)
      this.completedTrips.forEach((trip) => {
        const tripTime = new Date(trip.createdAt || trip.startTime).getTime();
        if (tripTime >= dayStart && tripTime < dayEnd && !matchedEvents.some((e) => e.id === trip.id)) {
          matchedEvents.push({
            id: trip.id,
            type: 'drove',
            title: `Drive (${trip.distanceMiles.toFixed(1)} mi)`,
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

      // Include recorded activity logs for EVERY day (not just today!)
      this.activityLogs.forEach((log) => {
        if (log.startTime >= dayStart && log.startTime < dayEnd && !matchedEvents.some((e) => e.id === log.id)) {
          if (log.mode === 'driving') {
            matchedEvents.push({
              id: log.id,
              type: 'drove',
              title: `Drive (${log.distanceMiles.toFixed(1)} mi)`,
              description: `${log.durationMin}m · Top ${log.topSpeedMph || 0} mph${log.safetyScore !== undefined ? ` · Score ${log.safetyScore}/100` : ''}`,
              timeStr: log.timeStr,
              timestamp: log.startTime,
              distanceMiles: log.distanceMiles,
              durationMin: log.durationMin,
              topSpeedMph: log.topSpeedMph,
              safetyScore: log.safetyScore,
            });
          } else {
            const label =
              log.mode === 'running'
                ? 'Run'
                : log.mode === 'metro'
                ? 'Metro ride'
                : log.mode === 'flying'
                ? 'Flight'
                : 'Walk';
            matchedEvents.push({
              id: log.id,
              type: 'walked',
              title: `${label} (${log.distanceKm.toFixed(2)} km)`,
              description: `${log.durationMin}m${log.steps ? ` · ${log.steps.toLocaleString()} steps` : ''}`,
              timeStr: log.timeStr,
              timestamp: log.startTime,
              distanceMiles: log.distanceMiles,
              durationMin: log.durationMin,
            });
          }
        }
      });

      // Live breadcrumb summary for today only if no activity log was finalized yet
      if (isToday) {
        const todayCrumbs = this.breadcrumbs.filter((c) => c.timestamp >= dayStart && c.timestamp < dayEnd);
        if (todayCrumbs.length > 5 && matchedEvents.length === 0) {
          const lastCrumb = todayCrumbs[todayCrumbs.length - 1];
          const totalDistMeters = todayCrumbs.reduce((acc, c, idx) => {
            if (idx === 0) return 0;
            const dStep = getHaversineDistanceMeters(todayCrumbs[idx - 1].lat, todayCrumbs[idx - 1].lng, c.lat, c.lng);
            return dStep <= 500 ? acc + dStep : acc;
          }, 0);
          const miles = parseFloat((totalDistMeters / 1609.34).toFixed(2));
          matchedEvents.push({
            id: 'walk-today-live',
            type: 'walked',
            title: `Moved ${miles.toFixed(1)} mi today`,
            description: `Active trail · ${todayCrumbs.length} GPS coordinates recorded`,
            timeStr: formatTime(lastCrumb.timestamp),
            timestamp: lastCrumb.timestamp,
            distanceMiles: miles,
          });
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
