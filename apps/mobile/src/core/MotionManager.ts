import { Accelerometer } from 'expo-sensors';
import { MotionState } from '../types';
import { LocationEngine } from './LocationEngine';

export class MotionManager {
  private static instance: MotionManager;
  private currentMotionState: MotionState = MotionState.STATIONARY;
  private accelSubscription: any = null;
  private varianceWindow: number[] = [];
  private readonly WINDOW_SIZE = 50; // ~1-2 seconds of accelerometer readings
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
    Accelerometer.setUpdateInterval(100); // 10 Hz sampling for baseline activity classification

    this.accelSubscription = Accelerometer.addListener((data) => {
      // Calculate instantaneous acceleration magnitude: sqrt(x^2 + y^2 + z^2)
      const magnitude = Math.sqrt(data.x * data.x + data.y * data.y + data.z * data.z);
      this.varianceWindow.push(magnitude);

      if (this.varianceWindow.length > this.WINDOW_SIZE) {
        this.varianceWindow.shift();
      }

      if (this.varianceWindow.length === this.WINDOW_SIZE) {
        this.evaluateMotionState();
      }
    });
  }

  private evaluateMotionState() {
    // 1. Calculate variance of acceleration magnitude
    const mean = this.varianceWindow.reduce((a, b) => a + b, 0) / this.varianceWindow.length;
    const variance =
      this.varianceWindow.reduce((acc, val) => acc + Math.pow(val - mean, 2), 0) / this.varianceWindow.length;

    let detectedState = MotionState.STATIONARY;

    if (variance < 0.05) {
      // Stationary: Accel variance < 0.05g
      detectedState = MotionState.STATIONARY;
    } else if (variance >= 0.05 && variance < 0.35) {
      // Walking / jogging activity
      detectedState = MotionState.WALKING;
    } else {
      // High dynamic activity / Vehicle driving
      detectedState = MotionState.DRIVING;
    }

    if (detectedState !== this.currentMotionState) {
      this.currentMotionState = detectedState;
      // Trigger adaptive location matrix shift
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
