import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Network from 'expo-network';
import * as Location from 'expo-location';
import { DeviceLocationPing, ActivityMode } from '../types';
import { FirebaseService } from './firebase';
import { haversineMeters } from './LocationEngine';

export interface DrivingIncident {
  id: string;
  type: 'hard_braking' | 'rapid_accel' | 'high_speed' | 'phone_usage' | 'accident';
  label: string;
  time: string;
  timestamp: number;
  lat: number;
  lng: number;
  speedMph: number;
}

export interface ActivityLogRecord {
  id: string;
  mode: ActivityMode;
  isOngoing?: boolean;
  fromLocation: string;
  toLocation: string;
  startTime: number;
  endTime: number;
  timeStr: string;
  durationMin: number;
  distanceMeters: number;
  distanceKm: number;
  steps?: number;
  topSpeedMph: number;
  avgSpeedMph: number;
  safetyScore?: number;
  drivingFlags?: {
    hardBraking: number;
    rapidAccel: number;
    highSpeed: number;
    phoneUsage: number;
    accidents: number;
  };
  incidents?: DrivingIncident[];
  points: Array<{ lat: number; lng: number; time: string; speed?: string; speedMph?: number; timestamp?: number }>;
  dateKey: string; // YYYY-MM-DD
}

export interface TravelBreadcrumb {
  lat: number;
  lng: number;
  timestamp: number;
  time: string;
  speedMph: number;
  accuracy: number;
  motionState: string;
}

export interface DrivingTripRecord {
  id: string;
  userId: string;
  circleId: string;
  title: string;
  startTime: string;
  endTime: string;
  startAddress: string;
  endAddress: string;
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
  incidents?: DrivingIncident[];
  routePoints: Array<{ lat: number; lng: number; time: string; speedMph: number; timestamp?: number }>;
  createdAt: string;
  dateKey: string;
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
  routePoints: Array<{ lat: number; lng: number; time: string; speedMph: number; timestamp?: number }>;
}

export interface DailyTimelineEvent {
  id: string;
  type: 'arrived' | 'departed' | 'drove' | 'walked' | 'stayed' | 'sos' | 'battery' | 'tamper' | 'system';
  title: string;
  subtitle: string;
  description?: string;
  time: string;
  timeStr?: string;
  timestamp: number;
  dateKey: string;
  distanceMiles?: number;
  durationMin?: number;
  topSpeedMph?: number;
  safetyScore?: number;
  lat?: number;
  lng?: number;
  color: string;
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

export interface SavedPlaceZone {
  id: string;
  name: string;
  lat: number;
  lng: number;
  radiusMeters: number;
}

// ============================================================================
// Single-State-Machine Internal Types (STAY <-> MOVING)
// ============================================================================

interface StayAnchor {
  lat: number;
  lng: number;
  arrivedAt: number;
  lastSeenAt: number;
  placeName: string;
  zoneRadiusMeters: number;
}

interface JourneyPoint {
  lat: number;
  lng: number;
  timestamp: number;
  speedMps: number;
  accuracy: number;
}

interface ActiveJourney {
  id: string;
  startTime: number;
  startLat: number;
  startLng: number;
  fromLocation: string;
  points: JourneyPoint[];
  distanceMeters: number;
  topSpeedMps: number;
  // Distance-weighted mode voting (meters spent in each speed band)
  distWalkM: number;
  distRunM: number;
  distDriveM: number;
  distFlyM: number;
  // Pause / stay-end detection
  pauseAnchorLat: number;
  pauseAnchorLng: number;
  pauseSinceMs: number | null;
  lastPingMs: number;
  // Driving telematics
  hardBraking: number;
  rapidAccel: number;
  highSpeed: number;
  phoneUsageMin: number;
  accidents: number;
  incidents: DrivingIncident[];
  highSpeedSinceMs: number | null;
  phoneUseSinceMs: number | null;
}

// ============================================================================
// Storage Keys & Tuned Life360 / FindMyKids Thresholds
// ============================================================================

const STORAGE_KEYS = {
  BREADCRUMBS: '@safefamily_travel_breadcrumbs_v3',
  ACTIVITY_LOGS: '@safefamily_activity_logs_v3',
  TRIPS: '@safefamily_user_trips_v3',
  LATEST_TRIP: '@safefamily_latest_user_trip_v3',
  OFFLINE_QUEUE: '@safefamily_offline_pings_queue_v3',
  STAY_ANCHOR: '@safefamily_stay_anchor_v3',
  ACTIVE_JOURNEY: '@safefamily_active_journey_v3',
  TIMELINE_EVENTS: '@safefamily_timeline_events_v3',
  GEOCODE_CACHE: '@safefamily_geocode_cache_v3',
};

const RETENTION_DAYS = 30;
const RETENTION_MS = RETENTION_DAYS * 24 * 60 * 60 * 1000;

// Departure / Arrival / Stop thresholds
const DEPARTURE_MIN_METERS = 55; // Must move >= 55m from stay anchor (or outside zone + 25m) to start a journey
const PAUSE_RADIUS_METERS = 45; // Staying within 45m counts as paused
const FINALIZE_STOP_DRIVE_MS = 3 * 60 * 1000; // 3 min stationary ends a driving trip (survives red lights)
const FINALIZE_STOP_WALK_MS = 2.5 * 60 * 1000; // 2.5 min stationary ends a walk/run
const STALE_GAP_FINALIZE_MS = 5 * 60 * 1000; // 5 min without any GPS fix finalizes the journey
const MIN_WALK_DISTANCE_M = 80; // Discard phantom < 80m indoor walks
const MIN_DRIVE_DISTANCE_M = 220; // Discard phantom < 220m drives
const MAX_POINTS_PER_JOURNEY = 120; // RDP-simplified max points saved per route

// Driving telematics thresholds
const HARD_BRAKE_MPS2 = -3.8; // ~ -8.5 mph/s
const RAPID_ACCEL_MPS2 = 3.5; // ~ +7.8 mph/s
const HIGH_SPEED_MPS = 32.18; // 72 mph
const HIGH_SPEED_SUSTAIN_MS = 10_000;
const PHONE_USE_MIN_SPEED_MPS = 5.4; // 12 mph
const PHONE_USE_SUSTAIN_MS = 45_000;
const CRASH_FROM_SPEED_MPS = 8.94; // 20 mph
const CRASH_TO_SPEED_MPS = 1.35; // 3 mph
const FLAG_COOLDOWN_MS = 30_000;
const HIGH_SPEED_COOLDOWN_MS = 60_000;

// ============================================================================
// Helpers
// ============================================================================

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

export function toLocalDateKey(dateOrMs: Date | number): string {
  const d = typeof dateOrMs === 'number' ? new Date(dateOrMs) : dateOrMs;
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function getLocalDayRange(dayIndex: number = 0): {
  date: Date;
  dateKey: string;
  dayStart: number;
  dayEnd: number;
} {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dayIndex, 0, 0, 0, 0);
  const dayStart = d.getTime();
  const dayEnd = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 0, 0, 0).getTime();
  return { date: d, dateKey: toLocalDateKey(d), dayStart, dayEnd };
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

/**
 * Ramer-Douglas-Peucker simplification to keep route geometry crisp while capping
 * stored points so Firestore docs and map previews stay lightweight and fast.
 */
function simplifyRoutePoints(points: JourneyPoint[], maxPoints: number = MAX_POINTS_PER_JOURNEY): JourneyPoint[] {
  if (points.length <= maxPoints) return points;

  const perpDistM = (p: JourneyPoint, a: JourneyPoint, b: JourneyPoint): number => {
    const dx = b.lng - a.lng;
    const dy = b.lat - a.lat;
    if (dx === 0 && dy === 0) return haversineMeters(p.lat, p.lng, a.lat, a.lng);
    const t = Math.max(0, Math.min(1, ((p.lng - a.lng) * dx + (p.lat - a.lat) * dy) / (dx * dx + dy * dy)));
    const projLat = a.lat + t * dy;
    const projLng = a.lng + t * dx;
    return haversineMeters(p.lat, p.lng, projLat, projLng);
  };

  const rdp = (pts: JourneyPoint[], epsilonM: number): JourneyPoint[] => {
    if (pts.length <= 2) return pts;
    let maxDist = 0;
    let index = 0;
    const first = pts[0];
    const last = pts[pts.length - 1];
    for (let i = 1; i < pts.length - 1; i++) {
      const d = perpDistM(pts[i], first, last);
      if (d > maxDist) {
        maxDist = d;
        index = i;
      }
    }
    if (maxDist > epsilonM) {
      const left = rdp(pts.slice(0, index + 1), epsilonM);
      const right = rdp(pts.slice(index), epsilonM);
      return [...left.slice(0, -1), ...right];
    }
    return [first, last];
  };

  let eps = 8;
  let simplified = rdp(points, eps);
  while (simplified.length > maxPoints && eps < 200) {
    eps *= 1.6;
    simplified = rdp(points, eps);
  }
  if (simplified.length <= maxPoints) return simplified;

  // Final uniform downsample preserving exact start and end
  const out: JourneyPoint[] = [simplified[0]];
  const step = (simplified.length - 1) / (maxPoints - 1);
  for (let i = 1; i < maxPoints - 1; i++) {
    out.push(simplified[Math.round(i * step)]);
  }
  out.push(simplified[simplified.length - 1]);
  return out;
}

function resolveJourneyMode(j: ActiveJourney): ActivityMode {
  const totalDist = Math.max(1, j.distanceMeters);
  const topMph = j.topSpeedMps * 2.23694;
  const durationHours = Math.max((j.lastPingMs - j.startTime) / 3600000, 1 / 3600);
  const avgMph = (j.distanceMeters / 1609.34) / durationHours;

  if (topMph >= 125 || j.distFlyM / totalDist >= 0.3) return 'flying';
  if (j.distDriveM / totalDist >= 0.25 || topMph >= 20 || avgMph >= 13) return 'driving';
  if (j.distRunM / totalDist >= 0.35 && topMph >= 5.5 && topMph < 18) return 'running';
  return 'walking';
}

// ============================================================================
// TravelTrackingService (Single-Source-of-Truth Engine)
// ============================================================================

export class TravelTrackingService {
  private static instance: TravelTrackingService;

  private breadcrumbs: TravelBreadcrumb[] = [];
  private activityLogs: ActivityLogRecord[] = [];
  private completedTrips: DrivingTripRecord[] = [];
  private customTimelineEvents: DailyTimelineEvent[] = [];
  private offlinePingQueue: DeviceLocationPing[] = [];

  private stayAnchor: StayAnchor | null = null;
  private activeJourney: ActiveJourney | null = null;
  private departureCandidateCount = 0;

  private savedPlaces: SavedPlaceZone[] = [];
  private homeLocation: { lat: number; lng: number; radiusMeters: number } | null = null;
  private geocodeCache: Record<string, string> = {};
  private drivingAlertsEnabled = true;
  private hasSentHomeEtaAlert = false;
  private lastFlagTime: Record<string, number> = {};
  private lastKnownUserContext: { circleId: string; userId: string; userName: string } | null = null;

  private onTripChangeListeners: Array<(trip: ActiveDrivingTrip | null) => void> = [];
  private onTripFinalizedListeners: Array<(trip: DrivingTripRecord) => void> = [];
  private onActivityListeners: Array<() => void> = [];

  private isSyncingQueue = false;
  private persistTimer: any = null;
  private loadPromise: Promise<void>;

  private constructor() {
    this.loadPromise = this.loadPersistedData();
    try {
      Network.addNetworkStateListener((state) => {
        if (state.isConnected && state.isInternetReachable !== false) {
          this.flushOfflineQueue().catch(() => {});
        }
      });
    } catch {}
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

  /**
   * Re-hydrates state from AsyncStorage when returning from background to foreground,
   * ensuring any journeys/points recorded by the headless BackgroundLocationTask are never lost.
   */
  public async reloadFromStorage(): Promise<void> {
    this.loadPromise = this.loadPersistedData();
    await this.loadPromise;
    this.emitActivityChange();
    this.emitTripChange();
  }

  public setHomeLocation(lat: number, lng: number, radiusMeters: number = 120) {
    if (Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) {
      this.homeLocation = {
        lat,
        lng,
        radiusMeters: Math.max(60, Math.min(350, Number(radiusMeters) || 120)),
      };
    }
  }

  public setSavedPlaces(places: SavedPlaceZone[]) {
    if (!Array.isArray(places)) return;
    this.savedPlaces = places.filter(
      (p) => p && p.name && Number.isFinite(p.lat) && Number.isFinite(p.lng) && (p.lat !== 0 || p.lng !== 0)
    );
  }

  public setDrivingAlertsEnabled(enabled: boolean) {
    this.drivingAlertsEnabled = Boolean(enabled);
  }

  public get activeTrip(): ActiveDrivingTrip {
    const j = this.activeJourney;
    if (!j) return this.createEmptyActiveTrip();
    const mode = resolveJourneyMode(j);
    const isDriving = mode === 'driving' || j.topSpeedMps >= 5.5;
    if (!isDriving) return this.createEmptyActiveTrip();

    const last = j.points[j.points.length - 1];
    return {
      isActive: true,
      id: j.id,
      startTime: j.startTime,
      startLat: j.startLat,
      startLng: j.startLng,
      lastLat: last?.lat ?? j.startLat,
      lastLng: last?.lng ?? j.startLng,
      lastSpeedMps: last?.speedMps ?? 0,
      lastTimestamp: j.lastPingMs,
      distanceMeters: j.distanceMeters,
      topSpeedMps: j.topSpeedMps,
      speedReadings: j.points.slice(-30).map((p) => p.speedMps),
      rapidAccelEvents: j.rapidAccel,
      hardBrakingEvents: j.hardBraking,
      highSpeedEvents: j.highSpeed,
      phoneUsageEvents: j.phoneUsageMin,
      accidentEvents: j.accidents,
      routePoints: j.points.slice(-80).map((p) => ({
        lat: p.lat,
        lng: p.lng,
        time: formatTime(p.timestamp),
        speedMph: Math.round(p.speedMps * 2.23694),
        timestamp: p.timestamp,
      })),
    };
  }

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

  // ============================================================================
  // Listeners
  // ============================================================================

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

  public addActivityChangeListener(listener: () => void): () => void {
    this.onActivityListeners.push(listener);
    return () => {
      this.onActivityListeners = this.onActivityListeners.filter((l) => l !== listener);
    };
  }

  private emitTripChange() {
    const active = this.activeTrip;
    const payload = active.isActive ? active : null;
    this.onTripChangeListeners.forEach((l) => {
      try {
        l(payload);
      } catch {}
    });
  }

  private emitActivityChange() {
    this.onActivityListeners.forEach((l) => {
      try {
        l();
      } catch {}
    });
  }

  // ============================================================================
  // Persistence
  // ============================================================================

  private async loadPersistedData() {
    try {
      const [
        rawCrumbs,
        rawLogs,
        rawTrips,
        rawQueue,
        rawStay,
        rawJourney,
        rawTimeline,
        rawGeo,
      ] = await Promise.all([
        AsyncStorage.getItem(STORAGE_KEYS.BREADCRUMBS),
        AsyncStorage.getItem(STORAGE_KEYS.ACTIVITY_LOGS),
        AsyncStorage.getItem(STORAGE_KEYS.TRIPS),
        AsyncStorage.getItem(STORAGE_KEYS.OFFLINE_QUEUE),
        AsyncStorage.getItem(STORAGE_KEYS.STAY_ANCHOR),
        AsyncStorage.getItem(STORAGE_KEYS.ACTIVE_JOURNEY),
        AsyncStorage.getItem(STORAGE_KEYS.TIMELINE_EVENTS),
        AsyncStorage.getItem(STORAGE_KEYS.GEOCODE_CACHE),
      ]);

      const cutoff = Date.now() - RETENTION_MS;

      if (rawCrumbs) {
        const parsed = JSON.parse(rawCrumbs);
        if (Array.isArray(parsed)) {
          this.breadcrumbs = parsed.filter((b) => b && b.timestamp >= cutoff).slice(-2500);
        }
      }
      if (rawLogs) {
        const parsed = JSON.parse(rawLogs);
        if (Array.isArray(parsed)) {
          this.activityLogs = parsed.filter((l) => l && l.startTime >= cutoff && l.distanceMeters >= 0).slice(0, 300);
        }
      }
      if (rawTrips) {
        const parsed = JSON.parse(rawTrips);
        if (Array.isArray(parsed)) {
          this.completedTrips = parsed
            .filter((t) => t && new Date(t.createdAt || 0).getTime() >= cutoff)
            .slice(0, 200);
        }
      }
      if (rawQueue) {
        const parsed = JSON.parse(rawQueue);
        if (Array.isArray(parsed)) this.offlinePingQueue = parsed.slice(-500);
      }
      if (rawStay) {
        this.stayAnchor = JSON.parse(rawStay);
      }
      if (rawJourney) {
        this.activeJourney = JSON.parse(rawJourney);
      }
      if (rawTimeline) {
        const parsed = JSON.parse(rawTimeline);
        if (Array.isArray(parsed)) {
          this.customTimelineEvents = parsed.filter((e) => e && e.timestamp >= cutoff).slice(0, 400);
        }
      }
      if (rawGeo) {
        const parsed = JSON.parse(rawGeo);
        if (parsed && typeof parsed === 'object') this.geocodeCache = parsed;
      }
    } catch (e) {
      console.warn('[TravelTrackingService] Load error:', e);
    }
  }

  private schedulePersist(immediate: boolean = false) {
    if (immediate) {
      if (this.persistTimer) {
        clearTimeout(this.persistTimer);
        this.persistTimer = null;
      }
      this.persistNow().catch(() => {});
      return;
    }
    if (this.persistTimer) return;
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      this.persistNow().catch(() => {});
    }, 2000);
  }

  private async persistNow() {
    const ops: Promise<any>[] = [
      AsyncStorage.setItem(STORAGE_KEYS.BREADCRUMBS, JSON.stringify(this.breadcrumbs.slice(-2500))),
      AsyncStorage.setItem(STORAGE_KEYS.ACTIVITY_LOGS, JSON.stringify(this.activityLogs.slice(0, 300))),
      AsyncStorage.setItem(STORAGE_KEYS.TRIPS, JSON.stringify(this.completedTrips.slice(0, 200))),
    ];
    if (this.stayAnchor) {
      ops.push(AsyncStorage.setItem(STORAGE_KEYS.STAY_ANCHOR, JSON.stringify(this.stayAnchor)));
    } else {
      ops.push(AsyncStorage.removeItem(STORAGE_KEYS.STAY_ANCHOR));
    }
    if (this.activeJourney) {
      ops.push(AsyncStorage.setItem(STORAGE_KEYS.ACTIVE_JOURNEY, JSON.stringify(this.activeJourney)));
    } else {
      ops.push(AsyncStorage.removeItem(STORAGE_KEYS.ACTIVE_JOURNEY));
    }
    await Promise.all(ops).catch(() => {});
  }

  // ============================================================================
  // Smart Place Naming (Saved Geofences First -> Cached Reverse Geocode)
  // ============================================================================

  private matchSavedPlace(lat: number, lng: number): SavedPlaceZone | null {
    for (const z of this.savedPlaces) {
      const dist = haversineMeters(lat, lng, z.lat, z.lng);
      if (dist <= Math.max(60, z.radiusMeters) + 25) {
        return z;
      }
    }
    if (this.homeLocation) {
      const dist = haversineMeters(lat, lng, this.homeLocation.lat, this.homeLocation.lng);
      if (dist <= this.homeLocation.radiusMeters + 25) {
        return {
          id: 'home',
          name: 'Home',
          lat: this.homeLocation.lat,
          lng: this.homeLocation.lng,
          radiusMeters: this.homeLocation.radiusMeters,
        };
      }
    }
    return null;
  }

  private async resolvePlaceName(lat: number, lng: number): Promise<string> {
    const matched = this.matchSavedPlace(lat, lng);
    if (matched) return matched.name;

    // ~200m grid cache key
    const cacheKey = `${lat.toFixed(3)},${lng.toFixed(3)}`;
    if (this.geocodeCache[cacheKey]) {
      return this.geocodeCache[cacheKey];
    }

    try {
      const results = await Promise.race([
        Location.reverseGeocodeAsync({ latitude: lat, longitude: lng }),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 3000)),
      ]);
      if (Array.isArray(results) && results.length > 0) {
        const r = results[0];
        const street = r.street || r.name || '';
        const area = r.district || r.subregion || r.city || '';
        const label =
          street && area && street !== area
            ? `${street}, ${area}`
            : street || area || `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
        const clean = label.slice(0, 64);
        const keys = Object.keys(this.geocodeCache);
        if (keys.length > 250) {
          delete this.geocodeCache[keys[0]];
        }
        this.geocodeCache[cacheKey] = clean;
        AsyncStorage.setItem(STORAGE_KEYS.GEOCODE_CACHE, JSON.stringify(this.geocodeCache)).catch(() => {});
        return clean;
      }
    } catch {}

    return `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
  }

  // ============================================================================
  // Core GPS Ingestion & State Machine (STAY <-> MOVING)
  // ============================================================================

  public async handleLocationPing(
    ping: DeviceLocationPing,
    userId: string,
    circleId: string,
    userName: string = 'Member'
  ): Promise<void> {
    await this.ensureLoaded();

    const lat = ping.latitude;
    const lng = ping.longitude;
    const ts = ping.timestamp_epoch_ms || Date.now();
    const acc = Number.isFinite(ping.horizontal_accuracy_meters) ? ping.horizontal_accuracy_meters : 15;
    const speedMps = Number.isFinite(ping.speed_mps) && ping.speed_mps >= 0 ? ping.speed_mps : 0;

    if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) return;
    if (acc > 60) return;

    this.lastKnownUserContext = { circleId, userId, userName };

    // 1. Check if an active journey went stale across a long GPS gap (>= 5 min)
    if (this.activeJourney && ts - this.activeJourney.lastPingMs >= STALE_GAP_FINALIZE_MS) {
      await this.finalizeActiveJourney(userId, circleId, userName);
    }

    // 2. Append clean breadcrumb (deduped by >= 12m or >= 45s)
    const lastCrumb = this.breadcrumbs[this.breadcrumbs.length - 1];
    const distFromLastCrumb = lastCrumb ? haversineMeters(lastCrumb.lat, lastCrumb.lng, lat, lng) : 9999;
    if (!lastCrumb || distFromLastCrumb >= 12 || ts - lastCrumb.timestamp >= 45_000) {
      this.breadcrumbs.push({
        lat,
        lng,
        timestamp: ts,
        time: formatTime(ts),
        speedMph: Math.round(speedMps * 2.23694),
        accuracy: Math.round(acc),
        motionState: String(ping.motion_state || 'STATIONARY'),
      });
      if (this.breadcrumbs.length > 2500) {
        this.breadcrumbs = this.breadcrumbs.slice(-2500);
      }
    }

    // 3. Offline queue if disconnected
    this.queueIfOffline(ping).catch(() => {});

    // 4. State machine: STAY vs MOVING
    if (!this.activeJourney) {
      // --- STATE: STAY ---
      if (!this.stayAnchor) {
        const matchedZone = this.matchSavedPlace(lat, lng);
        this.stayAnchor = {
          lat,
          lng,
          arrivedAt: ts,
          lastSeenAt: ts,
          placeName: matchedZone?.name || (await this.resolvePlaceName(lat, lng)),
          zoneRadiusMeters: matchedZone ? matchedZone.radiusMeters : 0,
        };
        this.schedulePersist(false);
        return;
      }

      const distFromStay = haversineMeters(this.stayAnchor.lat, this.stayAnchor.lng, lat, lng);
      const departureThreshold = Math.max(
        DEPARTURE_MIN_METERS,
        this.stayAnchor.zoneRadiusMeters > 0 ? this.stayAnchor.zoneRadiusMeters + 25 : 0,
        acc * 1.4
      );

      if (distFromStay < departureThreshold) {
        // Still at the same place — gently refine centroid if accurate and stationary
        this.stayAnchor.lastSeenAt = ts;
        this.departureCandidateCount = 0;
        this.hasSentHomeEtaAlert = false;
        this.schedulePersist(false);
        return;
      }

      // Require 2 consecutive outward fixes (or high-confidence speed >= 3.5 m/s) to ignore single GPS jump
      this.departureCandidateCount += 1;
      if (this.departureCandidateCount < 2 && speedMps < 3.5) {
        return;
      }

      // Transition STAY -> MOVING!
      const startLat = this.stayAnchor.lat;
      const startLng = this.stayAnchor.lng;
      const fromLocation = this.stayAnchor.placeName || (await this.resolvePlaceName(startLat, startLng));
      const initialDist = haversineMeters(startLat, startLng, lat, lng);

      this.activeJourney = {
        id: `route_${ts}_${Math.random().toString(36).slice(2, 7)}`,
        startTime: Math.max(ts - 15_000, this.stayAnchor.lastSeenAt),
        startLat,
        startLng,
        fromLocation,
        points: [
          { lat: startLat, lng: startLng, timestamp: Math.max(ts - 15_000, this.stayAnchor.lastSeenAt), speedMps: 0, accuracy: 15 },
          { lat, lng, timestamp: ts, speedMps, accuracy: acc },
        ],
        distanceMeters: initialDist,
        topSpeedMps: speedMps,
        distWalkM: speedMps < 2.5 ? initialDist : 0,
        distRunM: speedMps >= 2.5 && speedMps < 5.5 ? initialDist : 0,
        distDriveM: speedMps >= 5.5 && speedMps < 55 ? initialDist : 0,
        distFlyM: speedMps >= 55 ? initialDist : 0,
        pauseAnchorLat: lat,
        pauseAnchorLng: lng,
        pauseSinceMs: null,
        lastPingMs: ts,
        hardBraking: 0,
        rapidAccel: 0,
        highSpeed: 0,
        phoneUsageMin: 0,
        accidents: 0,
        incidents: [],
        highSpeedSinceMs: null,
        phoneUseSinceMs: null,
      };
      this.departureCandidateCount = 0;
      this.emitActivityChange();
      this.emitTripChange();
      this.schedulePersist(true);
      return;
    }

    // --- STATE: MOVING ---
    const j = this.activeJourney;
    const prevPt = j.points[j.points.length - 1];
    const dtSec = Math.max(0.5, (ts - prevPt.timestamp) / 1000);
    const stepDist = haversineMeters(prevPt.lat, prevPt.lng, lat, lng);

    // Reject impossible teleport jump (> 280 m/s)
    if (stepDist / dtSec > 280) return;

    // Accumulate real movement distance (ignore sub-accuracy stationary wobble)
    const moveNoise = Math.max(5, Math.min(18, acc * 0.55));
    const effectiveSpeed = speedMps > 0.25 ? speedMps : stepDist >= moveNoise ? stepDist / dtSec : 0;

    if (stepDist >= moveNoise) {
      j.distanceMeters += stepDist;
      if (effectiveSpeed >= 55) j.distFlyM += stepDist;
      else if (effectiveSpeed >= 5.5) j.distDriveM += stepDist;
      else if (effectiveSpeed >= 2.5) j.distRunM += stepDist;
      else j.distWalkM += stepDist;

      j.points.push({ lat, lng, timestamp: ts, speedMps: effectiveSpeed, accuracy: acc });
      if (j.points.length > 600) {
        j.points = simplifyRoutePoints(j.points, 250);
      }
    }

    if (effectiveSpeed > j.topSpeedMps && acc <= 35) {
      j.topSpeedMps = effectiveSpeed;
    }
    j.lastPingMs = ts;

    // Real Driving Telematics (only when moving at vehicle speeds with solid GPS accuracy)
    this.evaluateDrivingTelematics(j, prevPt, lat, lng, ts, effectiveSpeed, acc, dtSec, userId, circleId, userName);

    // Home ETA alert (when driving towards Home, 250m–3500m away)
    this.evaluateHomeEta(j, lat, lng, effectiveSpeed, userId, circleId, userName);

    // Pause / Arrival detection
    const distFromPauseAnchor = haversineMeters(j.pauseAnchorLat, j.pauseAnchorLng, lat, lng);
    if (distFromPauseAnchor <= PAUSE_RADIUS_METERS && effectiveSpeed < 1.2) {
      if (j.pauseSinceMs === null) {
        j.pauseSinceMs = ts;
      } else {
        const pausedMs = ts - j.pauseSinceMs;
        const currentMode = resolveJourneyMode(j);
        const stopThreshold =
          currentMode === 'driving' || currentMode === 'flying'
            ? FINALIZE_STOP_DRIVE_MS
            : FINALIZE_STOP_WALK_MS;
        if (pausedMs >= stopThreshold) {
          await this.finalizeActiveJourney(userId, circleId, userName);
          return;
        }
      }
    } else {
      j.pauseAnchorLat = lat;
      j.pauseAnchorLng = lng;
      j.pauseSinceMs = null;
    }

    this.emitActivityChange();
    this.emitTripChange();
    this.schedulePersist(false);
  }

  private evaluateDrivingTelematics(
    j: ActiveJourney,
    prevPt: JourneyPoint,
    lat: number,
    lng: number,
    ts: number,
    speedMps: number,
    acc: number,
    dtSec: number,
    userId: string,
    circleId: string,
    userName: string
  ) {
    if (acc > 30) return;
    const isVehicle = j.topSpeedMps >= 5.5 || speedMps >= 5.5;
    if (!isVehicle) return;

    const speedMph = Math.round(speedMps * 2.23694);

    // Acceleration / Braking over 1.2s..5s window
    if (dtSec >= 1.2 && dtSec <= 5.0 && (prevPt.speedMps >= 4.0 || speedMps >= 4.0)) {
      const accelMps2 = (speedMps - prevPt.speedMps) / dtSec;

      // 1. Possible Crash / Sudden Impact Stop
      if (
        prevPt.speedMps >= CRASH_FROM_SPEED_MPS &&
        speedMps <= CRASH_TO_SPEED_MPS &&
        dtSec <= 3.2 &&
        ts - (this.lastFlagTime.accident || 0) > 120_000
      ) {
        this.lastFlagTime.accident = ts;
        j.accidents += 1;
        j.incidents.push({
          id: `inc_acc_${ts}`,
          type: 'accident',
          label: 'Sudden Impact Stop',
          time: formatTime(ts),
          timestamp: ts,
          lat,
          lng,
          speedMph,
        });
        if (this.drivingAlertsEnabled && circleId) {
          FirebaseService.publishAlert(circleId, {
            userId,
            userName,
            type: 'sos',
            title: `Possible Crash Detected · ${userName}`,
            subtitle: `Sudden stop from ${Math.round(prevPt.speedMps * 2.23694)} mph`,
            timestamp: ts,
            iconBg: '#FEE2E2',
            iconStroke: '#DC2626',
          }).catch(() => {});
        }
      }
      // 2. Hard Braking
      else if (accelMps2 <= HARD_BRAKE_MPS2 && prevPt.speedMps >= 6.0 && ts - (this.lastFlagTime.brake || 0) > FLAG_COOLDOWN_MS) {
        this.lastFlagTime.brake = ts;
        j.hardBraking += 1;
        j.incidents.push({
          id: `inc_brk_${ts}`,
          type: 'hard_braking',
          label: 'Hard Braking',
          time: formatTime(ts),
          timestamp: ts,
          lat,
          lng,
          speedMph,
        });
      }
      // 3. Rapid Acceleration
      else if (accelMps2 >= RAPID_ACCEL_MPS2 && speedMps >= 6.5 && ts - (this.lastFlagTime.accel || 0) > FLAG_COOLDOWN_MS) {
        this.lastFlagTime.accel = ts;
        j.rapidAccel += 1;
        j.incidents.push({
          id: `inc_acc_${ts}`,
          type: 'rapid_accel',
          label: 'Rapid Acceleration',
          time: formatTime(ts),
          timestamp: ts,
          lat,
          lng,
          speedMph,
        });
      }
    }

    // 4. Sustained High Speed (>= 72 mph for >= 10s)
    if (speedMps >= HIGH_SPEED_MPS) {
      if (j.highSpeedSinceMs === null) {
        j.highSpeedSinceMs = ts;
      } else if (
        ts - j.highSpeedSinceMs >= HIGH_SPEED_SUSTAIN_MS &&
        ts - (this.lastFlagTime.speed || 0) > HIGH_SPEED_COOLDOWN_MS
      ) {
        this.lastFlagTime.speed = ts;
        j.highSpeed += 1;
        j.incidents.push({
          id: `inc_spd_${ts}`,
          type: 'high_speed',
          label: `High Speed (${speedMph} mph)`,
          time: formatTime(ts),
          timestamp: ts,
          lat,
          lng,
          speedMph,
        });
      }
    } else {
      j.highSpeedSinceMs = null;
    }

    // 5. Phone Usage While Driving (app active in foreground while >= 12 mph for >= 45s)
    if (AppState.currentState === 'active' && speedMps >= PHONE_USE_MIN_SPEED_MPS) {
      if (j.phoneUseSinceMs === null) {
        j.phoneUseSinceMs = ts;
      } else if (ts - j.phoneUseSinceMs >= PHONE_USE_SUSTAIN_MS) {
        j.phoneUsageMin += 1;
        j.phoneUseSinceMs = ts;
        j.incidents.push({
          id: `inc_ph_${ts}`,
          type: 'phone_usage',
          label: 'Phone Use While Driving',
          time: formatTime(ts),
          timestamp: ts,
          lat,
          lng,
          speedMph,
        });
      }
    } else {
      j.phoneUseSinceMs = null;
    }
  }

  private evaluateHomeEta(
    j: ActiveJourney,
    lat: number,
    lng: number,
    speedMps: number,
    userId: string,
    circleId: string,
    userName: string
  ) {
    if (this.hasSentHomeEtaAlert || !this.homeLocation || !circleId || speedMps < 5.0) return;
    const distHome = haversineMeters(lat, lng, this.homeLocation.lat, this.homeLocation.lng);
    if (distHome >= 250 && distHome <= 3500) {
      const startDistHome = haversineMeters(j.startLat, j.startLng, this.homeLocation.lat, this.homeLocation.lng);
      if (distHome < startDistHome - 200) {
        this.hasSentHomeEtaAlert = true;
        const etaMin = Math.max(1, Math.round(distHome / Math.max(speedMps, 6) / 60));
        FirebaseService.publishAlert(circleId, {
          userId,
          userName,
          type: 'arrival',
          title: `${userName} will arrive Home in ~${etaMin} min`,
          subtitle: `${(distHome / 1000).toFixed(1)} km away`,
          timestamp: Date.now(),
          iconBg: '#E3EBFC',
          iconStroke: '#2F5FD0',
        }).catch(() => {});
      }
    }
  }

  /**
   * Called periodically by watchdog and when opening MemberDetailModal to close
   * journeys that ended when the user parked/stopped and no new pings arrived.
   */
  public async checkAndFinalizeStaleSessions(
    userId?: string,
    circleId?: string,
    userName?: string
  ): Promise<void> {
    await this.ensureLoaded();
    if (!this.activeJourney) return;

    const now = Date.now();
    const j = this.activeJourney;
    const idleMs = now - j.lastPingMs;
    const pausedMs = j.pauseSinceMs ? now - j.pauseSinceMs : 0;
    const mode = resolveJourneyMode(j);
    const stopThreshold =
      mode === 'driving' || mode === 'flying' ? FINALIZE_STOP_DRIVE_MS : FINALIZE_STOP_WALK_MS;

    if (idleMs >= STALE_GAP_FINALIZE_MS || pausedMs >= stopThreshold) {
      const uid = userId || this.lastKnownUserContext?.userId || '';
      const cid = circleId || this.lastKnownUserContext?.circleId || '';
      const uname = userName || this.lastKnownUserContext?.userName || 'Member';
      await this.finalizeActiveJourney(uid, cid, uname);
    }
  }

  private async finalizeActiveJourney(
    userId: string,
    circleId: string,
    userName: string
  ): Promise<void> {
    const j = this.activeJourney;
    if (!j) return;
    this.activeJourney = null;

    const endPt = j.points[j.points.length - 1] || {
      lat: j.startLat,
      lng: j.startLng,
      timestamp: j.lastPingMs,
      speedMps: 0,
      accuracy: 15,
    };
    const endTime = j.pauseSinceMs && j.pauseSinceMs > j.startTime ? j.pauseSinceMs : endPt.timestamp;
    const durationMin = Math.max(1, Math.round((endTime - j.startTime) / 60_000));
    const mode = resolveJourneyMode(j);

    // Update stay anchor to destination
    const matchedDest = this.matchSavedPlace(endPt.lat, endPt.lng);
    const toLocation = matchedDest?.name || (await this.resolvePlaceName(endPt.lat, endPt.lng));
    this.stayAnchor = {
      lat: endPt.lat,
      lng: endPt.lng,
      arrivedAt: endTime,
      lastSeenAt: Date.now(),
      placeName: toLocation,
      zoneRadiusMeters: matchedDest ? matchedDest.radiusMeters : 0,
    };

    // Discard phantom indoor drift that never met minimum real travel distance
    const minDistance = mode === 'driving' ? MIN_DRIVE_DISTANCE_M : MIN_WALK_DISTANCE_M;
    if (j.distanceMeters < minDistance || j.points.length < 2) {
      this.emitActivityChange();
      this.emitTripChange();
      this.schedulePersist(true);
      return;
    }

    const simplified = simplifyRoutePoints(j.points, MAX_POINTS_PER_JOURNEY);
    const distanceKm = Number((j.distanceMeters / 1000).toFixed(2));
    const distanceMiles = Number((j.distanceMeters / 1609.34).toFixed(2));
    const topSpeedMph = Math.round(j.topSpeedMps * 2.23694);
    const durationHours = Math.max((endTime - j.startTime) / 3600000, 1 / 60);
    const avgSpeedMph = Math.min(topSpeedMph || 999, Math.round(distanceMiles / durationHours));
    const dateKey = toLocalDateKey(j.startTime);

    const drivingFlags =
      mode === 'driving'
        ? {
            hardBraking: j.hardBraking,
            rapidAccel: j.rapidAccel,
            highSpeed: j.highSpeed,
            phoneUsage: j.phoneUsageMin,
            accidents: j.accidents,
          }
        : undefined;

    const safetyScore = drivingFlags ? computeSafetyScore(drivingFlags) : undefined;
    const steps =
      mode === 'walking'
        ? Math.round(j.distanceMeters / 0.74)
        : mode === 'running'
        ? Math.round(j.distanceMeters / 1.05)
        : undefined;

    const formattedPoints = simplified.map((p) => {
      const mph = Math.round(p.speedMps * 2.23694);
      return {
        lat: p.lat,
        lng: p.lng,
        time: formatTime(p.timestamp),
        speed: `${mph} mph`,
        speedMph: mph,
        timestamp: p.timestamp,
      };
    });

    // 1. Canonical ActivityLogRecord
    const activityRecord: ActivityLogRecord = {
      id: j.id,
      mode,
      isOngoing: false,
      fromLocation: j.fromLocation,
      toLocation,
      startTime: j.startTime,
      endTime,
      timeStr: `${formatTime(j.startTime)} – ${formatTime(endTime)}`,
      durationMin,
      distanceMeters: Math.round(j.distanceMeters),
      distanceKm,
      steps,
      topSpeedMph,
      avgSpeedMph,
      safetyScore,
      drivingFlags,
      incidents: j.incidents.length > 0 ? j.incidents : undefined,
      points: formattedPoints,
      dateKey,
    };

    this.activityLogs = [activityRecord, ...this.activityLogs.filter((l) => l.id !== activityRecord.id)].slice(0, 300);

    // 2. If driving, create canonical DrivingTripRecord with the EXACT same ID (zero duplicates!)
    let finalizedTrip: DrivingTripRecord | null = null;
    if (mode === 'driving') {
      finalizedTrip = {
        id: j.id,
        userId,
        circleId,
        title: `${j.fromLocation} → ${toLocation}`,
        startTime: formatTime(j.startTime),
        endTime: formatTime(endTime),
        startAddress: j.fromLocation,
        endAddress: toLocation,
        durationMin,
        distanceKm,
        distanceMiles,
        topSpeedMph,
        avgSpeedMph,
        hardBraking: j.hardBraking,
        rapidAccel: j.rapidAccel,
        highSpeed: j.highSpeed,
        phoneUsageMin: j.phoneUsageMin,
        accidents: j.accidents,
        safetyScore: safetyScore ?? 100,
        incidents: j.incidents.length > 0 ? j.incidents : undefined,
        routePoints: formattedPoints.map((p) => ({
          lat: p.lat,
          lng: p.lng,
          time: p.time,
          speedMph: p.speedMph || 0,
          timestamp: p.timestamp,
        })),
        createdAt: new Date(j.startTime).toISOString(),
        dateKey,
      };

      this.completedTrips = [finalizedTrip, ...this.completedTrips.filter((t) => t.id !== finalizedTrip!.id)].slice(
        0,
        200
      );
      AsyncStorage.setItem(STORAGE_KEYS.LATEST_TRIP, JSON.stringify(finalizedTrip)).catch(() => {});
    }

    this.emitActivityChange();
    this.emitTripChange();
    await this.persistNow();

    // 3. Sync to Firestore so other family members see the exact route & driving report
    if (circleId && userId) {
      const dayLogs = this.activityLogs.filter((l) => l.dateKey === dateKey).slice(0, 40);
      FirebaseService.saveRouteDay(circleId, userId, dateKey, dayLogs).catch(() => {});

      if (finalizedTrip) {
        FirebaseService.recordCloudTrip(circleId, {
          id: finalizedTrip.id,
          userId,
          title: finalizedTrip.title,
          startTime: finalizedTrip.startTime,
          endTime: finalizedTrip.endTime,
          durationMin: finalizedTrip.durationMin,
          distanceKm: finalizedTrip.distanceKm,
          distanceMiles: finalizedTrip.distanceMiles,
          topSpeedKmh: Math.round(finalizedTrip.topSpeedMph * 1.60934),
          avgSpeedKmh: Math.round(finalizedTrip.avgSpeedMph * 1.60934),
          hardBraking: finalizedTrip.hardBraking,
          rapidAccel: finalizedTrip.rapidAccel,
          highSpeed: finalizedTrip.highSpeed,
          accidents: finalizedTrip.accidents,
          phoneUsageMin: finalizedTrip.phoneUsageMin,
          safetyScore: finalizedTrip.safetyScore,
          routePoints: finalizedTrip.routePoints.slice(0, 120),
        }).catch(() => {});

        this.onTripFinalizedListeners.forEach((l) => {
          try {
            l(finalizedTrip!);
          } catch {}
        });
      }
    }
  }

  // ============================================================================
  // Offline Queue
  // ============================================================================

  private async queueIfOffline(ping: DeviceLocationPing) {
    try {
      const net = await Network.getNetworkStateAsync();
      if (!net.isConnected || net.isInternetReachable === false) {
        this.offlinePingQueue.push(ping);
        if (this.offlinePingQueue.length > 500) {
          this.offlinePingQueue = this.offlinePingQueue.slice(-500);
        }
        await AsyncStorage.setItem(STORAGE_KEYS.OFFLINE_QUEUE, JSON.stringify(this.offlinePingQueue));
      }
    } catch {}
  }

  public async flushOfflineQueue(): Promise<void> {
    if (this.isSyncingQueue) return;
    await this.ensureLoaded();
    if (this.offlinePingQueue.length === 0) return;

    this.isSyncingQueue = true;
    try {
      const ctx = this.lastKnownUserContext;
      if (ctx?.circleId && ctx?.userId) {
        const latest = this.offlinePingQueue[this.offlinePingQueue.length - 1];
        if (latest) {
          await FirebaseService.publishLocation(ctx.circleId, ctx.userId, latest, ctx.userName).catch(() => {});
        }
        // Re-sync today's and yesterday's routeDays after regaining connectivity
        for (const dayIdx of [0, 1]) {
          const { dateKey } = getLocalDayRange(dayIdx);
          const dayLogs = this.activityLogs.filter((l) => l.dateKey === dateKey).slice(0, 40);
          if (dayLogs.length > 0) {
            await FirebaseService.saveRouteDay(ctx.circleId, ctx.userId, dateKey, dayLogs).catch(() => {});
          }
        }
      }
      this.offlinePingQueue = [];
      await AsyncStorage.removeItem(STORAGE_KEYS.OFFLINE_QUEUE).catch(() => {});
    } finally {
      this.isSyncingQueue = false;
    }
  }

  // ============================================================================
  // Public Read API (Strictly Real Data — Zero Hardcoded/Fake Records)
  // ============================================================================

  public getOngoingActivity(): ActivityLogRecord | null {
    const j = this.activeJourney;
    if (!j || j.points.length < 2) return null;

    const now = Date.now();
    const mode = resolveJourneyMode(j);
    const durationMin = Math.max(1, Math.round((now - j.startTime) / 60_000));
    const distanceKm = Number((j.distanceMeters / 1000).toFixed(2));
    const distanceMiles = j.distanceMeters / 1609.34;
    const topSpeedMph = Math.round(j.topSpeedMps * 2.23694);
    const avgSpeedMph = Math.min(
      topSpeedMph || 999,
      Math.round(distanceMiles / Math.max((now - j.startTime) / 3600000, 1 / 60))
    );
    const drivingFlags =
      mode === 'driving'
        ? {
            hardBraking: j.hardBraking,
            rapidAccel: j.rapidAccel,
            highSpeed: j.highSpeed,
            phoneUsage: j.phoneUsageMin,
            accidents: j.accidents,
          }
        : undefined;

    return {
      id: j.id,
      mode,
      isOngoing: true,
      fromLocation: j.fromLocation,
      toLocation: 'In Progress',
      startTime: j.startTime,
      endTime: now,
      timeStr: `Started ${formatTime(j.startTime)} · Live`,
      durationMin,
      distanceMeters: Math.round(j.distanceMeters),
      distanceKm,
      steps:
        mode === 'walking'
          ? Math.round(j.distanceMeters / 0.74)
          : mode === 'running'
          ? Math.round(j.distanceMeters / 1.05)
          : undefined,
      topSpeedMph,
      avgSpeedMph,
      safetyScore: drivingFlags ? computeSafetyScore(drivingFlags) : undefined,
      drivingFlags,
      incidents: j.incidents.length > 0 ? j.incidents : undefined,
      points: j.points.slice(-80).map((p) => {
        const mph = Math.round(p.speedMps * 2.23694);
        return {
          lat: p.lat,
          lng: p.lng,
          time: formatTime(p.timestamp),
          speed: `${mph} mph`,
          speedMph: mph,
          timestamp: p.timestamp,
        };
      }),
      dateKey: toLocalDateKey(j.startTime),
    };
  }

  public getDayActivityLogs(
    _userName: string = 'YOU',
    dayIndex: number = 0,
    _memberName?: string
  ): ActivityLogRecord[] {
    const { dateKey } = getLocalDayRange(dayIndex);
    return this.activityLogs
      .filter((l) => l.dateKey === dateKey)
      .sort((a, b) => b.startTime - a.startTime);
  }

  public getAllActivityLogs(maxAgeDays: number = RETENTION_DAYS): ActivityLogRecord[] {
    const cutoff = Date.now() - maxAgeDays * 24 * 60 * 60 * 1000;
    return this.activityLogs.filter((l) => l.startTime >= cutoff);
  }

  public getLatestTrip(): DrivingTripRecord | null {
    return this.completedTrips[0] || null;
  }

  public getAllTrips(): DrivingTripRecord[] {
    return [...this.completedTrips];
  }

  public getTodayBreadcrumbs(): TravelBreadcrumb[] {
    const { dayStart } = getLocalDayRange(0);
    return this.breadcrumbs.filter((b) => b.timestamp >= dayStart);
  }

  public getAllBreadcrumbs(maxAgeDays: number = RETENTION_DAYS): TravelBreadcrumb[] {
    const cutoff = Date.now() - maxAgeDays * 24 * 60 * 60 * 1000;
    return this.breadcrumbs.filter((b) => b.timestamp >= cutoff);
  }

  public logCustomTimelineEvent(event: Omit<DailyTimelineEvent, 'id' | 'dateKey' | 'time'>) {
    const ts = event.timestamp || Date.now();
    const record: DailyTimelineEvent = {
      ...event,
      id: `evt_${ts}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: ts,
      dateKey: toLocalDateKey(ts),
      time: formatTime(ts),
    };
    this.customTimelineEvents = [record, ...this.customTimelineEvents].slice(0, 400);
    AsyncStorage.setItem(STORAGE_KEYS.TIMELINE_EVENTS, JSON.stringify(this.customTimelineEvents)).catch(() => {});
  }

  public get15DaysTimeline(userName: string = 'Member', maxDays: number = 15): DayTimelineBundle[] {
    const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const days: DayTimelineBundle[] = [];

    for (let i = 0; i < maxDays; i++) {
      const { date, dateKey } = getLocalDayRange(i);
      const dateLabel =
        i === 0 ? 'Today' : i === 1 ? 'Yesterday' : `${MONTH_SHORT[date.getMonth()]} ${date.getDate()}`;
      const dayOfWeek = DAY_SHORT[date.getDay()];

      const dayLogs = this.activityLogs.filter((l) => l.dateKey === dateKey);
      const dayCustom = this.customTimelineEvents.filter((e) => e.dateKey === dateKey);

      const events: DailyTimelineEvent[] = [
        ...dayLogs.map((log) => ({
          id: log.id,
          type: (log.mode === 'driving' ? 'drove' : 'walked') as DailyTimelineEvent['type'],
          title:
            log.mode === 'driving'
              ? `${userName} drove to ${log.toLocation}`
              : log.mode === 'running'
              ? `${userName} ran to ${log.toLocation}`
              : log.mode === 'flying'
              ? `${userName} flew to ${log.toLocation}`
              : `${userName} walked to ${log.toLocation}`,
          subtitle: `${log.fromLocation} → ${log.toLocation} · ${log.durationMin} min`,
          description: `${log.fromLocation} → ${log.toLocation} · ${log.durationMin} min`,
          time: log.timeStr,
          timeStr: log.timeStr,
          timestamp: log.startTime,
          dateKey,
          distanceMiles: Number((log.distanceMeters / 1609.34).toFixed(1)),
          durationMin: log.durationMin,
          topSpeedMph: log.topSpeedMph,
          safetyScore: log.safetyScore,
          lat: log.points[log.points.length - 1]?.lat,
          lng: log.points[log.points.length - 1]?.lng,
          color: log.mode === 'driving' ? '#2F5FD0' : log.mode === 'running' ? '#EA580C' : '#10B981',
        })),
        ...dayCustom,
      ].sort((a, b) => b.timestamp - a.timestamp);

      const totalDist = dayLogs.reduce((acc, l) => acc + l.distanceMeters / 1609.34, 0);
      const totalTrips = dayLogs.filter((l) => l.mode === 'driving').length;
      const totalWalks = dayLogs.filter((l) => l.mode === 'walking' || l.mode === 'running').length;

      days.push({
        dateKey,
        dateLabel,
        dayOfWeek,
        totalDistanceMiles: Number(totalDist.toFixed(1)),
        totalTrips,
        totalWalks,
        events,
      });
    }
    return days;
  }

  public async clearLocalState(): Promise<void> {
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    this.breadcrumbs = [];
    this.activityLogs = [];
    this.completedTrips = [];
    this.customTimelineEvents = [];
    this.offlinePingQueue = [];
    this.stayAnchor = null;
    this.activeJourney = null;
    this.departureCandidateCount = 0;
    this.geocodeCache = {};
    this.lastFlagTime = {};
    this.hasSentHomeEtaAlert = false;
    this.lastKnownUserContext = null;
    await AsyncStorage.multiRemove(Object.values(STORAGE_KEYS)).catch(() => {});
  }
}
