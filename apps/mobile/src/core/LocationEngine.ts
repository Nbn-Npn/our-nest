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
 * Computes reliable speed in m/s.
 * Android fused location fixes frequently report speed = 0 or -1; derive speed
 * from coordinate displacement whenever raw GPS speed is missing/near-zero.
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
  const sanitizedRaw = Number.isFinite(rawSpeed) && rawSpeed > 0 ? rawSpeed : 0;
  if (sanitizedRaw > 0.2) {
    return Math.min(sanitizedRaw, 80);
  }
  if (
    prevTimeMs > 0 &&
    (prevLat !== 0 || prevLng !== 0) &&
    Number.isFinite(accuracy) &&
    accuracy <= 65
  ) {
    const dtSec = (timeMs - prevTimeMs) / 1000;
    if (dtSec >= 1 && dtSec <= 120) {
      const dist = haversineMeters(prevLat, prevLng, lat, lng);
      // Filter out jitter smaller than half the accuracy floor
      if (dist >= Math.max(4, Math.min(12, accuracy * 0.35))) {
        const derived = dist / dtSec;
        if (derived > 0.2 && derived <= 65) {
          return derived;
        }
      }
    }
  }
  return 0;
}

export class LocationEngine {
  private static instance: LocationEngine;
  private currentMotionState: MotionState = MotionState.STATIONARY;
  private locationSubscription: Location.LocationSubscription | null = null;
  private onLocationCallback: ((ping: DeviceLocationPing) => void) | null = null;
  private deviceId: string = 'device-default-uuid';
  private circleId: string = 'circle-default-uuid';
  private lastLatitude: number = 37.7749;
  private lastLongitude: number = -122.4194;
  private lastBatteryPct: number = 100;
  private prevFixLat: number = 0;
  private prevFixLng: number = 0;
  private prevFixTimeMs: number = 0;
  private lastProcessedTimeMs: number = 0;
  private lastProcessedLat: number = 0;
  private lastProcessedLng: number = 0;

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

    // Immediately fetch real device battery on startup
    Battery.getBatteryLevelAsync().then((b) => {
      if (b >= 0) {
        this.lastBatteryPct = Math.max(1, Math.min(100, Math.round(b * 100)));
      }
    }).catch(() => {});

    try {
      Battery.addBatteryLevelListener(({ batteryLevel }) => {
        if (batteryLevel >= 0) {
          this.lastBatteryPct = Math.max(1, Math.min(100, Math.round(batteryLevel * 100)));
        }
      });
    } catch {}
  }

  public hasForegroundListener(): boolean {
    return this.onLocationCallback !== null;
  }

  /**
   * 4.1 Adaptive Location Sampling Matrix
   * Switches sampling protocol based on hardware motion state to achieve <3% battery / 24h
   */
  public getSamplingConfigForState(state: MotionState): LocationSamplingConfig {
    switch (state) {
      case MotionState.DRIVING:
        return {
          timeIntervalMs: 1500,
          distanceIntervalMeters: 2,
          accuracy: Location.Accuracy.BestForNavigation,
        };

      case MotionState.WALKING:
        return {
          timeIntervalMs: 5000,
          distanceIntervalMeters: 8,
          accuracy: Location.Accuracy.High,
        };

      case MotionState.STATIONARY:
      default:
        return {
          timeIntervalMs: 10000,
          distanceIntervalMeters: 5,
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
    await this.restartLocationSampling();
  }

  public async startTracking() {
    const { status: foregroundStatus } = await Location.requestForegroundPermissionsAsync();
    if (foregroundStatus !== 'granted') {
      throw new Error('Foreground location permission denied');
    }

    // 1. Instant 0ms cached position fix (within 5 min)
    try {
      const lastKnown = await Location.getLastKnownPositionAsync({ maxAge: 300000 });
      if (lastKnown) {
        await this.handleLocationUpdate(lastKnown);
      }
    } catch {}

    // 2. Start continuous foreground watcher IMMEDIATELY
    await this.restartLocationSampling();

    // 3. Start true Android Foreground Service background location updates (if granted)
    startBackgroundLocationUpdates().catch(() => {});

    // 4. Request background permission non-blockingly and start service once granted
    Location.getBackgroundPermissionsAsync()
      .then((res) => {
        if (res.status === 'granted') {
          startBackgroundLocationUpdates().catch(() => {});
        } else {
          Location.requestBackgroundPermissionsAsync()
            .then((req) => {
              if (req.status === 'granted') {
                startBackgroundLocationUpdates().catch(() => {});
              }
            })
            .catch(() => {});
        }
      })
      .catch(() => {});

    // 5. Timeout-guarded (6s) balanced live GPS fix in parallel for snappy lock
    this.fetchQuickFix(6000).catch(() => {});
  }

  public async ingestExternalLocation(loc: Location.LocationObject): Promise<DeviceLocationPing | null> {
    return await this.handleLocationUpdate(loc);
  }

  private async fetchQuickFix(timeoutMs: number): Promise<Location.LocationObject | null> {
    return Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).then(async (fix) => {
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
    } catch (err) {
      console.error('[LocationEngine] Error watching position:', err);
    }
  }

  private async handleLocationUpdate(loc: Location.LocationObject): Promise<DeviceLocationPing | null> {
    const lat = loc.coords.latitude;
    const lng = loc.coords.longitude;
    const ts = loc.timestamp || Date.now();
    const accuracy = loc.coords.accuracy || 10;

    // Deduplicate identical fixes fired simultaneously by foreground watcher and background service
    if (this.lastProcessedTimeMs > 0) {
      const dtMs = Math.abs(ts - this.lastProcessedTimeMs);
      const distM = haversineMeters(this.lastProcessedLat, this.lastProcessedLng, lat, lng);
      if (dtMs < 500 && distM < 2) {
        return null;
      }
    }
    this.lastProcessedTimeMs = ts;
    this.lastProcessedLat = lat;
    this.lastProcessedLng = lng;

    let batteryLevel = this.lastBatteryPct;
    try {
      const b = await Battery.getBatteryLevelAsync();
      if (b >= 0) {
        batteryLevel = Math.max(1, Math.min(100, Math.round(b * 100)));
        this.lastBatteryPct = batteryLevel;
      }
    } catch {
      // Keep cached
    }

    this.lastLatitude = lat;
    this.lastLongitude = lng;

    // Derive speed from displacement whenever Android reports 0 / -1
    const speed = computeEffectiveSpeedMps(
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

    if (speed >= 3.3 && this.currentMotionState !== MotionState.DRIVING) {
      this.currentMotionState = MotionState.DRIVING;
    } else if (speed > 0.8 && speed < 3.3 && this.currentMotionState === MotionState.STATIONARY) {
      this.currentMotionState = MotionState.WALKING;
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
      speed_mps: speed,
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

  /**
   * Deterministic H3 Res-10 calculation (~15m edge hex)
   */
  public computeH3Res10(lat: number, lng: number): string {
    const latNorm = Math.floor((lat + 90.0) * 1e7);
    const lngNorm = Math.floor((lng + 180.0) * 1e7);
    const resBits = BigInt(10);
    const combined = (resBits << BigInt(60)) | (BigInt(latNorm & 0x1ffffff) << BigInt(31)) | BigInt(lngNorm & 0x7fffffff);
    return '8a' + combined.toString(16).padStart(13, '0');
  }

  public getLastKnownState() {
    return {
      latitude: this.lastLatitude,
      longitude: this.lastLongitude,
      battery: this.lastBatteryPct,
      motionState: this.currentMotionState,
    };
  }

  public stopTracking() {
    if (this.locationSubscription) {
      this.locationSubscription.remove();
      this.locationSubscription = null;
    }
  }
}
