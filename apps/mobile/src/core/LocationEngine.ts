import * as Location from 'expo-location';
import * as Battery from 'expo-battery';
import { DeviceLocationPing, MotionState } from '../types';
import { startBackgroundLocationUpdates } from './BackgroundLocationTask';

export interface LocationSamplingConfig {
  timeIntervalMs: number;
  distanceIntervalMeters: number;
  accuracy: Location.Accuracy;
}

export function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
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

/**
 * Computes reliable speed in m/s with GPS jitter rejection.
 * Android fused location fixes frequently report speed = 0 or -1; derive speed
 * from coordinate displacement whenever raw GPS speed is missing/near-zero,
 * while ignoring jumps smaller than the accuracy noise floor.
 */
export function computeEffectiveSpeedMps(
  rawSpeed: number,
  prevLat: number,
  prevLng: number,
  prevTimeMs: number,
  lat: number,
  lng: number,
  timeMs: number,
  accuracy: number = 15
): number {
  const safeAcc = Number.isFinite(accuracy) && accuracy > 0 ? accuracy : 25;
  // Never trust coarse cell/Wi-Fi fixes for speed computation
  if (safeAcc > 40) return 0;

  let derived = 0;
  if (prevTimeMs > 0 && (prevLat !== 0 || prevLng !== 0)) {
    const dtSec = (timeMs - prevTimeMs) / 1000;
    if (dtSec >= 2 && dtSec <= 120) {
      const dist = haversineMeters(prevLat, prevLng, lat, lng);
      // Strict noise floor: ignore displacement smaller than accuracy uncertainty
      const noiseFloor = Math.max(10, Math.min(30, safeAcc * 0.85));
      if (dist >= noiseFloor) {
        const d = dist / dtSec;
        if (d <= 250) {
          derived = d;
        }
      }
    }
  }

  const sanitizedRaw = Number.isFinite(rawSpeed) && rawSpeed > 0.35 && rawSpeed <= 250 ? rawSpeed : 0;

  // Prefer hardware Doppler GPS speed when accurate and cross-checked against displacement
  if (sanitizedRaw > 0 && safeAcc <= 28) {
    // Reject obvious indoor Doppler spikes when net displacement is zero
    if (prevTimeMs > 0 && timeMs - prevTimeMs >= 3000 && derived === 0 && sanitizedRaw > 1.8 && safeAcc > 14) {
      return 0;
    }
    // Cap Doppler spikes if wildly higher than real coordinate displacement over >= 4s
    if (derived > 0 && prevTimeMs > 0 && timeMs - prevTimeMs >= 4000) {
      return Math.min(sanitizedRaw, Math.max(derived * 1.65, derived + 4.5));
    }
    return sanitizedRaw;
  }

  return derived;
}

/**
 * Unified, hysteresis-aware motion classifier shared by foreground LocationEngine
 * and headless BackgroundLocationTask. Transitions cleanly both UP and DOWN.
 */
export function classifyMotionState(
  smoothedSpeedMps: number,
  previousState: MotionState,
  lowSpeedDurationSec: number
): MotionState {
  if (!Number.isFinite(smoothedSpeedMps) || smoothedSpeedMps < 0) {
    return MotionState.STATIONARY;
  }

  // Flying (> 55 m/s ≈ 123 mph)
  if (smoothedSpeedMps >= 55) {
    return MotionState.FLYING;
  }

  // Driving (>= 5.5 m/s ≈ 12.3 mph)
  if (smoothedSpeedMps >= 5.5) {
    return MotionState.DRIVING;
  }

  // Hysteresis: stay in DRIVING during brief traffic stops (< 20s) unless clearly stopped
  if (previousState === MotionState.DRIVING) {
    if (smoothedSpeedMps >= 2.2) return MotionState.DRIVING;
    if (lowSpeedDurationSec < 20) return MotionState.DRIVING;
  }

  // Running (2.5 – 5.4 m/s ≈ 5.6 – 12.1 mph)
  if (smoothedSpeedMps >= 2.5) {
    return MotionState.RUNNING;
  }

  // Walking (0.75 – 2.49 m/s ≈ 1.7 – 5.5 mph)
  if (smoothedSpeedMps >= 0.75) {
    return MotionState.WALKING;
  }

  // Hysteresis: stay in WALKING briefly (< 10s) for crosswalks/pauses
  if (
    (previousState === MotionState.WALKING || previousState === MotionState.RUNNING) &&
    lowSpeedDurationSec < 10
  ) {
    return MotionState.WALKING;
  }

  return MotionState.STATIONARY;
}

export class LocationEngine {
  private static instance: LocationEngine;
  private currentMotionState: MotionState = MotionState.STATIONARY;
  private locationSubscription: Location.LocationSubscription | null = null;
  private onLocationCallback: ((ping: DeviceLocationPing) => void) | null = null;
  private deviceId: string = 'device-default-uuid';
  private circleId: string = 'circle-default-uuid';
  private lastLatitude: number = 0;
  private lastLongitude: number = 0;
  private lastBatteryPct: number = 100;
  private prevFixLat: number = 0;
  private prevFixLng: number = 0;
  private prevFixTimeMs: number = 0;
  private lastProcessedTimeMs: number = 0;
  private lastProcessedLat: number = 0;
  private lastProcessedLng: number = 0;
  private recentSpeedsMps: number[] = [];
  private lowSpeedSinceMs: number | null = null;
  private lastSamplingRestartMs: number = 0;
  private isStartingTracking: boolean = false;
  private lastPermissionPromptMs: number = 0;
  private lastStartErrorMs: number = 0;
  private batterySub: { remove(): void } | null = null;

  private constructor() {}

  public static getInstance(): LocationEngine {
    if (!LocationEngine.instance) {
      LocationEngine.instance = new LocationEngine();
    }
    return LocationEngine.instance;
  }

  public init(deviceId: string, circleId: string, onLocation: (ping: DeviceLocationPing) => void) {
    this.deviceId = deviceId;
    this.circleId = circleId;
    this.onLocationCallback = onLocation;

    Battery.getBatteryLevelAsync()
      .then((b) => {
        if (b >= 0) {
          this.lastBatteryPct = Math.max(1, Math.min(100, Math.round(b * 100)));
        }
      })
      .catch(() => {});

    try {
      this.batterySub?.remove();
      this.batterySub = Battery.addBatteryLevelListener(({ batteryLevel }) => {
        if (batteryLevel >= 0) {
          this.lastBatteryPct = Math.max(1, Math.min(100, Math.round(batteryLevel * 100)));
        }
      });
    } catch {}
  }

  public hasForegroundListener(): boolean {
    return this.onLocationCallback !== null;
  }

  public getSamplingConfigForState(state: MotionState): LocationSamplingConfig {
    switch (state) {
      case MotionState.DRIVING:
      case MotionState.FLYING:
        return {
          timeIntervalMs: 2000,
          distanceIntervalMeters: 5,
          accuracy: Location.Accuracy.BestForNavigation,
        };

      case MotionState.WALKING:
      case MotionState.RUNNING:
        return {
          timeIntervalMs: 4000,
          distanceIntervalMeters: 6,
          accuracy: Location.Accuracy.High,
        };

      case MotionState.STATIONARY:
      default:
        return {
          timeIntervalMs: 12000,
          distanceIntervalMeters: 12,
          accuracy: Location.Accuracy.Balanced,
        };
    }
  }

  public isTracking(): boolean {
    return this.locationSubscription !== null;
  }

  public async setMotionState(newState: MotionState) {
    if (this.currentMotionState === newState && this.locationSubscription) {
      return;
    }
    this.currentMotionState = newState;
    const now = Date.now();
    if (now - this.lastSamplingRestartMs > 8000) {
      this.lastSamplingRestartMs = now;
      await this.restartLocationSampling();
    }
  }

  public async startTracking() {
    if (this.isStartingTracking) return;
    if (Date.now() - this.lastStartErrorMs < 15000 && !this.locationSubscription) {
      return;
    }
    this.isStartingTracking = true;
    try {
      // Always check existing permission FIRST so we never spam GrantPermissionsActivity
      const existing = await Location.getForegroundPermissionsAsync();
      let foregroundStatus = existing.status;
      if (foregroundStatus !== 'granted') {
        const canPrompt = existing.canAskAgain !== false && Date.now() - this.lastPermissionPromptMs > 60000;
        if (!canPrompt) {
          throw new Error('Foreground location permission denied');
        }
        this.lastPermissionPromptMs = Date.now();
        const req = await Location.requestForegroundPermissionsAsync();
        foregroundStatus = req.status;
      }
      if (foregroundStatus !== 'granted') {
        throw new Error('Foreground location permission denied');
      }

      // 1. Instant cached fix (within 3 min)
      try {
        const lastKnown = await Location.getLastKnownPositionAsync({ maxAge: 180000 });
        if (lastKnown) {
          await this.handleLocationUpdate(lastKnown);
        }
      } catch {}

      // 2. Start continuous foreground watcher
      await this.restartLocationSampling();

      // 3. Start Android Foreground Service background updates ONLY if background permission was already granted via Prominent Disclosure
      Location.getBackgroundPermissionsAsync()
        .then((res) => {
          if (res.status === 'granted') {
            startBackgroundLocationUpdates().catch(() => {});
          }
        })
        .catch(() => {});

      // 5. Timeout-guarded live fix
      this.fetchQuickFix(6000).catch(() => {});
    } catch (err) {
      this.lastStartErrorMs = Date.now();
      throw err;
    } finally {
      this.isStartingTracking = false;
    }
  }

  public async ingestExternalLocation(loc: Location.LocationObject): Promise<DeviceLocationPing | null> {
    return await this.handleLocationUpdate(loc);
  }

  private async fetchQuickFix(timeoutMs: number): Promise<Location.LocationObject | null> {
    return Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }).then(async (fix) => {
        if (fix) await this.handleLocationUpdate(fix);
        return fix;
      }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs)),
    ]).catch(() => null);
  }

  public async refreshNow(): Promise<DeviceLocationPing | null> {
    try {
      const perm = await Location.getForegroundPermissionsAsync();
      if (perm.status !== 'granted') return null;

      const fix = await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 6000)),
      ]);
      if (fix) {
        return await this.handleLocationUpdate(fix);
      }
      const fallback = await Location.getLastKnownPositionAsync().catch(() => null);
      if (fallback) {
        return await this.handleLocationUpdate(fallback);
      }
      return null;
    } catch {
      return null;
    }
  }

  private async restartLocationSampling() {
    if (this.locationSubscription) {
      this.locationSubscription.remove();
      this.locationSubscription = null;
    }

    const config = this.getSamplingConfigForState(this.currentMotionState);

    try {
      this.locationSubscription = await Location.watchPositionAsync(
        {
          accuracy: config.accuracy,
          timeInterval: config.timeIntervalMs,
          distanceInterval: config.distanceIntervalMeters,
        },
        async (loc) => {
          await this.handleLocationUpdate(loc);
        }
      );
      this.lastStartErrorMs = 0;
    } catch (err) {
      this.lastStartErrorMs = Date.now();
      console.error('[LocationEngine] Error watching position:', err);
    }
  }

  private async handleLocationUpdate(loc: Location.LocationObject): Promise<DeviceLocationPing | null> {
    const lat = loc.coords.latitude;
    const lng = loc.coords.longitude;
    const ts = loc.timestamp || Date.now();
    const accuracy = Number.isFinite(loc.coords.accuracy) && (loc.coords.accuracy || 0) > 0
      ? Number(loc.coords.accuracy)
      : 15;

    if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) {
      return null;
    }

    // Reject noisy cell/Wi-Fi fixes that cause indoor teleporting
    if (accuracy > 65) {
      return null;
    }

    // Deduplicate identical fixes fired simultaneously by foreground watcher and background service
    if (this.lastProcessedTimeMs > 0) {
      const dtMs = Math.abs(ts - this.lastProcessedTimeMs);
      const distM = haversineMeters(this.lastProcessedLat, this.lastProcessedLng, lat, lng);
      if (dtMs < 1200 && distM < 2.5) {
        return null;
      }
      // Reject impossible GPS teleport glitches (> 300 m/s)
      if (dtMs > 0 && distM / (dtMs / 1000) > 300) {
        return null;
      }
    }
    this.lastProcessedTimeMs = ts;
    this.lastProcessedLat = lat;
    this.lastProcessedLng = lng;

    const batteryLevel = this.lastBatteryPct;

    this.lastLatitude = lat;
    this.lastLongitude = lng;

    const rawDoppler =
      Number.isFinite(Number(loc.coords.speed)) && Number(loc.coords.speed) > 0.3 && accuracy <= 25
        ? Number(loc.coords.speed)
        : 0;
    const rawSpeed = computeEffectiveSpeedMps(
      Number(loc.coords.speed),
      this.prevFixLat,
      this.prevFixLng,
      this.prevFixTimeMs,
      lat,
      lng,
      ts,
      accuracy
    );
    const heading = Math.max(0, Number(loc.coords.heading) || 0);

    this.prevFixLat = lat;
    this.prevFixLng = lng;
    this.prevFixTimeMs = ts;

    // 3-sample median smoothing removes single-fix GPS speed spikes
    this.recentSpeedsMps.push(rawSpeed);
    if (this.recentSpeedsMps.length > 3) this.recentSpeedsMps.shift();
    const sortedSpeeds = [...this.recentSpeedsMps].sort((a, b) => a - b);
    const smoothedSpeed = sortedSpeeds[Math.floor(sortedSpeeds.length / 2)] ?? rawSpeed;

    if (smoothedSpeed < 0.75) {
      if (this.lowSpeedSinceMs === null) this.lowSpeedSinceMs = ts;
    } else {
      this.lowSpeedSinceMs = null;
    }
    const lowSpeedSec = this.lowSpeedSinceMs ? Math.max(0, (ts - this.lowSpeedSinceMs) / 1000) : 0;

    const nextMotion = classifyMotionState(smoothedSpeed, this.currentMotionState, lowSpeedSec);
    if (nextMotion !== this.currentMotionState) {
      this.currentMotionState = nextMotion;
      if (ts - this.lastSamplingRestartMs > 12000) {
        this.lastSamplingRestartMs = ts;
        this.restartLocationSampling().catch(() => {});
      }
    }

    const h3Cell = this.computeH3Res10(lat, lng);

    const ping: DeviceLocationPing = {
      device_id: this.deviceId,
      circle_id: this.circleId,
      timestamp_epoch_ms: ts,
      latitude: lat,
      longitude: lng,
      altitude_meters: loc.coords.altitude || 0,
      horizontal_accuracy_meters: accuracy,
      speed_mps: smoothedSpeed,
      raw_doppler_speed_mps: rawDoppler,
      heading_degrees: heading,
      battery_percentage: batteryLevel,
      motion_state: this.currentMotionState,
      h3_res10_index: h3Cell,
    };

    if (this.onLocationCallback) {
      this.onLocationCallback(ping);
    }
    return ping;
  }

  public computeH3Res10(lat: number, lng: number): string {
    const latNorm = Math.floor((lat + 90.0) * 1e7);
    const lngNorm = Math.floor((lng + 180.0) * 1e7);
    const resBits = BigInt(10);
    const combined =
      (resBits << BigInt(60)) |
      (BigInt(latNorm & 0x1ffffff) << BigInt(31)) |
      BigInt(lngNorm & 0x7fffffff);
    return '8a' + combined.toString(16).padStart(13, '0');
  }

  public getLastKnownState() {
    return {
      latitude: this.lastLatitude,
      longitude: this.lastLongitude,
      motionState: this.currentMotionState,
      battery: this.lastBatteryPct,
    };
  }

  public stopTracking() {
    if (this.locationSubscription) {
      this.locationSubscription.remove();
      this.locationSubscription = null;
    }
    if (this.batterySub) {
      try { this.batterySub.remove(); } catch {}
      this.batterySub = null;
    }
    this.recentSpeedsMps = [];
    this.lowSpeedSinceMs = null;
  }
}
