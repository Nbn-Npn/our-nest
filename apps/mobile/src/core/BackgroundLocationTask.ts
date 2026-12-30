import { AppState } from 'react-native';
import * as TaskManager from 'expo-task-manager';
import * as Location from 'expo-location';
import * as Battery from 'expo-battery';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DeviceLocationPing, MotionState } from '../types';
import { LocationEngine, computeEffectiveSpeedMps, classifyMotionState } from './LocationEngine';
import { TravelTrackingService } from './TravelTrackingService';
import { FirebaseService } from './firebase';

export const BACKGROUND_LOCATION_TASK = 'OUR_NEST_BACKGROUND_LOCATION_TASK';
export const BG_TRACKING_CTX_KEY = '@ournest_bg_tracking_ctx';

export interface BackgroundTrackingContext {
  userId: string;
  circleId: string;
  userName: string;
  role?: string;
  avatarColor?: string;
  avatarUrl?: string;
}

export async function saveBackgroundTrackingContext(ctx: BackgroundTrackingContext): Promise<void> {
  if (!ctx.userId || !ctx.circleId) return;
  try {
    await AsyncStorage.setItem(BG_TRACKING_CTX_KEY, JSON.stringify(ctx));
  } catch {}
}

export async function loadBackgroundTrackingContext(): Promise<BackgroundTrackingContext | null> {
  try {
    const raw = await AsyncStorage.getItem(BG_TRACKING_CTX_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.userId && parsed?.circleId) {
      return parsed as BackgroundTrackingContext;
    }
    return null;
  } catch {
    return null;
  }
}

export async function clearBackgroundTrackingContext(): Promise<void> {
  try {
    await AsyncStorage.removeItem(BG_TRACKING_CTX_KEY);
  } catch {}
}

let headlessPrevMotion: MotionState = MotionState.STATIONARY;
let headlessLowSpeedSinceMs: number | null = null;

// Register top-level background task immediately so headless Android wakes can invoke it
TaskManager.defineTask(BACKGROUND_LOCATION_TASK, async ({ data, error }: any) => {
  if (error) {
    console.warn('[BackgroundLocationTask] Task error:', error?.message || error);
    return;
  }

  const locations: Location.LocationObject[] = Array.isArray(data?.locations) ? data.locations : [];
  if (locations.length === 0) return;

  const sorted = [...locations].sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
  const locEngine = LocationEngine.getInstance();

  if (locEngine.hasForegroundListener()) {
    for (const loc of sorted) {
      await locEngine.ingestExternalLocation(loc).catch(() => {});
    }
    return;
  }

  // Headless / background execution when React UI listener is detached
  const ctx = await loadBackgroundTrackingContext();
  if (!ctx) return;

  const travelService = TravelTrackingService.getInstance();
  await travelService.ensureLoaded();

  let batteryPct = 100;
  try {
    const b = await Battery.getBatteryLevelAsync();
    if (b >= 0) batteryPct = Math.max(1, Math.min(100, Math.round(b * 100)));
  } catch {}

  const crumbs = travelService.getTodayBreadcrumbs();
  const lastCrumb = crumbs.length > 0 ? crumbs[crumbs.length - 1] : null;
  let prevLat = lastCrumb?.lat ?? 0;
  let prevLng = lastCrumb?.lng ?? 0;
  let prevTimeMs = lastCrumb?.timestamp ?? 0;

  let newestPing: DeviceLocationPing | null = null;
  let prevMotion: MotionState = headlessPrevMotion;
  let lowSpeedSinceMs: number | null = headlessLowSpeedSinceMs;
  for (const loc of sorted) {
    const lat = loc.coords.latitude;
    const lng = loc.coords.longitude;
    const ts = loc.timestamp || Date.now();
    const accuracy = Number.isFinite(loc.coords.accuracy) && (loc.coords.accuracy || 0) > 0
      ? Number(loc.coords.accuracy)
      : 15;
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0) || accuracy > 65) {
      continue;
    }
    const rawSpeed = Number(loc.coords.speed);
    const rawDoppler = Number.isFinite(rawSpeed) && rawSpeed > 0.3 && accuracy <= 25 ? rawSpeed : 0;
    const speedMps = computeEffectiveSpeedMps(
      rawSpeed,
      prevLat,
      prevLng,
      prevTimeMs,
      lat,
      lng,
      ts,
      accuracy
    );
    const heading = Math.max(0, Number(loc.coords.heading) || 0);
    if (speedMps < 0.75) {
      if (lowSpeedSinceMs === null) lowSpeedSinceMs = ts;
    } else {
      lowSpeedSinceMs = null;
    }
    const lowSpeedSec = lowSpeedSinceMs ? Math.max(0, (ts - lowSpeedSinceMs) / 1000) : 0;
    const motionState = classifyMotionState(speedMps, prevMotion, lowSpeedSec);
    prevMotion = motionState;

    const ping: DeviceLocationPing = {
      device_id: ctx.userId,
      circle_id: ctx.circleId,
      timestamp_epoch_ms: ts,
      latitude: lat,
      longitude: lng,
      altitude_meters: loc.coords.altitude || 0,
      horizontal_accuracy_meters: accuracy,
      speed_mps: speedMps,
      raw_doppler_speed_mps: rawDoppler,
      heading_degrees: heading,
      battery_percentage: batteryPct,
      motion_state: motionState,
      h3_res10_index: locEngine.computeH3Res10(lat, lng),
    };

    prevLat = lat;
    prevLng = lng;
    prevTimeMs = ts;
    newestPing = ping;

    await travelService.handleLocationPing(ping, ctx.userId, ctx.circleId, ctx.userName).catch(() => {});
  }
  headlessPrevMotion = prevMotion;
  headlessLowSpeedSinceMs = lowSpeedSinceMs;

  if (newestPing) {
    // Respect Ghost Mode even during headless background execution
    let shouldPublish = true;
    let publishPing = newestPing;
    let isGhostActive = false;
    let ghostRadiusMeters = 1000;
    try {
      const ghostRaw = await AsyncStorage.getItem('@safefamily_ghost_mode');
      if (ghostRaw) {
        const ghost = JSON.parse(ghostRaw);
        const notExpired = !ghost?.expiresAt || ghost.expiresAt > Date.now();
        if (ghost?.enabled && notExpired) {
          isGhostActive = true;
          ghostRadiusMeters = Math.max(200, Number(ghost.diameterMeters || 1000));
          const radiusM = ghostRadiusMeters / 2;
          const seed = Math.floor(Date.now() / 600000); // stable offset per 10-min window
          const angle = ((seed * 2654435761) % 360) * (Math.PI / 180);
          const dLat = (Math.cos(angle) * radiusM * 0.65) / 111320;
          const dLng = (Math.sin(angle) * radiusM * 0.65) / (111320 * Math.max(0.2, Math.cos((newestPing.latitude * Math.PI) / 180)));
          publishPing = {
            ...newestPing,
            latitude: newestPing.latitude + dLat,
            longitude: newestPing.longitude + dLng,
          };
        }
      }
    } catch {}

    await AsyncStorage.setItem('@safefamily_last_gps_ping', JSON.stringify(newestPing)).catch(() => {});
    if (shouldPublish) {
      await FirebaseService.publishLocation(
        ctx.circleId,
        ctx.userId,
        publishPing,
        ctx.userName,
        ctx.role || 'Member',
        ctx.avatarUrl,
        ctx.avatarColor,
        { isGhost: isGhostActive, ghostRadiusMeters }
      ).catch(() => {});
    }
  }
});

let isStartingBg = false;
let lastBgStartAttemptMs = 0;

export async function startBackgroundLocationUpdates(): Promise<boolean> {
  if (AppState.currentState !== 'active') return false;
  if (isStartingBg || Date.now() - lastBgStartAttemptMs < 2500) return false;
  lastBgStartAttemptMs = Date.now();
  isStartingBg = true;
  try {
    const fg = await Location.getForegroundPermissionsAsync();
    if (fg.status !== 'granted') return false;

    const bg = await Location.getBackgroundPermissionsAsync();
    if (bg.status !== 'granted') return false;

    const alreadyStarted = await Location.hasStartedLocationUpdatesAsync(BACKGROUND_LOCATION_TASK).catch(
      () => false
    );
    if (alreadyStarted) return true;

    await Location.startLocationUpdatesAsync(BACKGROUND_LOCATION_TASK, {
      accuracy: Location.Accuracy.Balanced,
      timeInterval: 12000,
      distanceInterval: 15,
      deferredUpdatesInterval: 15000,
      deferredUpdatesDistance: 20,
      pausesUpdatesAutomatically: false,
      showsBackgroundLocationIndicator: true,
      foregroundService: {
        notificationTitle: 'OUR NEST · Live Safety Tracking',
        notificationBody: 'Recording location, routes & driving safety',
        notificationColor: '#2F5FD0',
        killServiceOnDestroy: false,
      },
    });
    return true;
  } catch (err: any) {
    console.warn('[BackgroundLocationTask] Failed to start updates:', err?.message || err);
    return false;
  } finally {
    isStartingBg = false;
  }
}

export async function stopBackgroundLocationUpdates(): Promise<void> {
  try {
    const started = await Location.hasStartedLocationUpdatesAsync(BACKGROUND_LOCATION_TASK).catch(
      () => false
    );
    if (started) {
      await Location.stopLocationUpdatesAsync(BACKGROUND_LOCATION_TASK);
    }
  } catch {}
}
