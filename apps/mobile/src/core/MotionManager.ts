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
    // 4 Hz (250ms) dramatically lowers JS bridge load vs 100ms/10ms while keeping activity accurate
    Accelerometer.setUpdateInterval(250);

    this.accelSubscription = Accelerometer.addListener((data) => {
      const magnitude = Math.sqrt(data.x * data.x + data.y * data.y + data.z * data.z);
      this.varianceWindow.push(magnitude);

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

  private classifyFusedMotion(): MotionState {
    const speed = this.lastSpeedMps;
    const v = this.latestVariance;

    // 1. Flight check: high speed (> 70 m/s = ~156 mph) or high altitude sustained cruise
    if (speed > 70 || (speed > 40 && this.lastAltitudeM > 1500)) {
      return MotionState.FLYING;
    }

    // 2. Metro / Rail vs Car Driving (> 5.5 m/s = ~12.3 mph)
    if (speed >= 5.5) {
      // Smooth steady glide (10 - 35 m/s) with low suspension vibration -> Metro / Train
      if (speed >= 10 && speed <= 35 && v < 0.06) {
        return MotionState.METRO;
      }
      return MotionState.DRIVING;
    }

    // 3. Running (2.2 - 5.5 m/s with active cadence OR very high rhythmic variance)
    if ((speed >= 2.2 && speed < 5.5 && v >= 0.08) || v >= 0.38) {
      return MotionState.RUNNING;
    }

    // 4. Walking (0.6 - 2.2 m/s OR moderate step bounce)
    if (speed >= 0.6 || (v >= 0.05 && v < 0.38)) {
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
