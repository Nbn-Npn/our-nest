import { Accelerometer } from 'expo-sensors';
import { MotionState } from '../types';
import { LocationEngine } from './LocationEngine';

export class MotionManager {
  private static instance: MotionManager;
  private currentMotionState: MotionState = MotionState.STATIONARY;
  private accelSubscription: any = null;
  private varianceWindow: number[] = [];
  private readonly WINDOW_SIZE = 8; // 8 samples @ 250ms = 2.0s evaluation cadence
  private latestVariance: number = 0;
  private lastAccelTimestamp: number = 0;
  private gForceSamples: { t: number; g: number }[] = [];
  private lastSpeedMps: number = 0;
  private lastAltitudeM: number = 0;
  private candidateState: MotionState = MotionState.STATIONARY;
  private candidateStreak: number = 0;
  private onStateChangeCallback: ((state: MotionState) => void) | null = null;

  private constructor() {}

  public static getInstance(): MotionManager {
    if (!MotionManager.instance) {
      MotionManager.instance = new MotionManager();
    }
    return MotionManager.instance;
  }

  public init(onStateChange?: (state: MotionState) => void) {
    this.onStateChangeCallback = onStateChange || null;
  }

  public async startMotionMonitoring() {
    // 2 Hz (500ms) keeps JS bridge ultra-light while cleanly classifying stationary/walk/run/drive
    Accelerometer.setUpdateInterval(500);

    this.accelSubscription = Accelerometer.addListener((data) => {
      const now = Date.now();
      const magnitude = Math.sqrt(data.x * data.x + data.y * data.y + data.z * data.z);
      this.lastAccelTimestamp = now;
      this.varianceWindow.push(magnitude);
      this.gForceSamples.push({ t: now, g: magnitude });
      const cutoff = now - 3000;
      if (this.gForceSamples.length > 20 || (this.gForceSamples.length > 0 && this.gForceSamples[0].t < cutoff)) {
        this.gForceSamples = this.gForceSamples.filter((s) => s.t >= cutoff);
      }

      if (this.varianceWindow.length >= this.WINDOW_SIZE) {
        this.evaluateMotionState();
        this.varianceWindow.length = 0; // Reset batch so we evaluate once every 2s cleanly
      }
    });
  }

  /**
   * Fuse real GPS speed & altitude with accelerometer variance
   */
  public updateGpsSample(speedMps: number, altitudeM: number = 0) {
    this.lastSpeedMps = Math.max(0, speedMps || 0);
    this.lastAltitudeM = altitudeM || 0;
  }

  public getLatestAccelVariance(): number {
    return this.latestVariance;
  }

  public isAccelFresh(): boolean {
    return this.lastAccelTimestamp > 0 && Date.now() - this.lastAccelTimestamp < 5000;
  }

  public getPeakGForce(): number {
    const cutoff = Date.now() - 3000;
    let peak = 1;
    for (const s of this.gForceSamples) {
      if (s.t >= cutoff && s.g > peak) peak = s.g;
    }
    return peak;
  }

  private classifyFusedMotion(): MotionState {
    const speed = this.lastSpeedMps;
    const v = this.latestVariance;
    const fresh = this.isAccelFresh();

    // 1. Flight check: high speed (> 65 m/s = ~145 mph) or high altitude sustained cruise
    if (speed > 65 || (speed > 45 && this.lastAltitudeM > 1200)) {
      return MotionState.FLYING;
    }

    // 2. Metro / Rail vs Car Driving (>= 4.8 m/s = ~17.3 km/h)
    if (speed >= 4.8) {
      // Smooth steady glide (12 - 32 m/s) with verified fresh low vibration -> Metro / Train
      if (fresh && speed >= 12 && speed <= 32 && v < 0.025) {
        return MotionState.METRO;
      }
      return MotionState.DRIVING;
    }

    // 3. Running (2.3 - 4.8 m/s with fresh active rhythmic variance)
    if (fresh && speed >= 2.3 && speed < 4.8 && v >= 0.12) {
      return MotionState.RUNNING;
    }

    // 4. Walking (0.45 - 4.8 m/s)
    if (speed >= 0.45) {
      return MotionState.WALKING;
    }

    return MotionState.STATIONARY;
  }

  private evaluateMotionState() {
    if (this.varianceWindow.length === 0) return;

    const mean = this.varianceWindow.reduce((a, b) => a + b, 0) / this.varianceWindow.length;
    const variance =
      this.varianceWindow.reduce((acc, val) => acc + Math.pow(val - mean, 2), 0) /
      this.varianceWindow.length;
    this.latestVariance = variance;

    const detectedState = this.classifyFusedMotion();

    // Debounce state changes across 2 consecutive 2s windows (4s) to prevent GPS restart jitter
    if (detectedState === this.candidateState) {
      this.candidateStreak += 1;
    } else {
      this.candidateState = detectedState;
      this.candidateStreak = 1;
    }

    if (this.candidateStreak >= 2 && detectedState !== this.currentMotionState) {
      this.currentMotionState = detectedState;
      LocationEngine.getInstance().setMotionState(detectedState);
      if (this.onStateChangeCallback) {
        this.onStateChangeCallback(detectedState);
      }
    }
  }

  public getCurrentState(): MotionState {
    return this.currentMotionState;
  }

  public stopMonitoring() {
    if (this.accelSubscription) {
      this.accelSubscription.remove();
      this.accelSubscription = null;
    }
  }
}
