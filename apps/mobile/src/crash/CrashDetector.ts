import { Accelerometer } from 'expo-sensors';
import { IMUSample, SensorRingBuffer } from '../core/SensorRingBuffer';
import { CrashFeatureVector } from '../types';

export class CrashDetector {
  private static instance: CrashDetector;
  private onCrashDetectedCallback: ((features: CrashFeatureVector) => void) | null = null;
  private isProcessingEvent: boolean = false;

  private constructor() {}

  public static getInstance(): CrashDetector {
    if (!CrashDetector.instance) {
      CrashDetector.instance = new CrashDetector();
    }
    return CrashDetector.instance;
  }

  public init(onCrashDetected: (features: CrashFeatureVector) => void) {
    this.onCrashDetectedCallback = onCrashDetected;
    SensorRingBuffer.getInstance().init((triggerSample, window) => {
      this.evaluatePotentialCrash(triggerSample, window);
    });
  }

  public start() {
    // High-frequency 20Hz Gyro+Accel crash buffer stays idle until MotionManager detects DRIVING/METRO
  }

  public setDrivingMode(isDriving: boolean) {
    const ring = SensorRingBuffer.getInstance();
    if (isDriving) {
      ring.start100HzSampling();
    } else if (ring.isRunning()) {
      ring.stopSampling();
      try {
        Accelerometer.setUpdateInterval(300);
      } catch {}
    }
  }

  /**
   * Section 7.2 Crash Feature Extraction Pipeline
   */
  private evaluatePotentialCrash(trigger: IMUSample, samples: IMUSample[]) {
    if (this.isProcessingEvent || samples.length < 50) {
      return;
    }
    this.isProcessingEvent = true;

    // 1. Peak G-Force Acceleration
    let peakG = 0;
    for (const s of samples) {
      if (s.magnitudeA > peakG) {
        peakG = s.magnitudeA;
      }
    }

    // 2. Delta Velocity (Δv) via trapezoidal integration over impact window (~500ms)
    // dt = 0.01s (100 Hz), converting g to m/s^2 (1g = 9.80665 m/s^2)
    const impactWindow = samples.slice(-50); // last 50 samples = 500ms
    let deltaV = 0;
    for (let i = 1; i < impactWindow.length; i++) {
      const aPrev = impactWindow[i - 1].magnitudeA * 9.80665;
      const aCurr = impactWindow[i].magnitudeA * 9.80665;
      const dt = 0.01;
      deltaV += ((aPrev + aCurr) / 2) * dt;
    }

    // 3. Rotational Energy ||Ω||
    let peakRotational = 0;
    for (const s of impactWindow) {
      if (s.rotationalNorm > peakRotational) {
        peakRotational = s.rotationalNorm;
      }
    }

    // 4. Post-Impact Stationarity (zero-crossing rate of acceleration variance)
    let zeroCrossings = 0;
    const baselineMean = 1.0; // 1g static baseline
    for (let i = 1; i < impactWindow.length; i++) {
      const prevDiff = impactWindow[i - 1].magnitudeA - baselineMean;
      const currDiff = impactWindow[i].magnitudeA - baselineMean;
      if ((prevDiff > 0 && currDiff < 0) || (prevDiff < 0 && currDiff > 0)) {
        zeroCrossings++;
      }
    }
    const zeroCrossingRate = zeroCrossings / impactWindow.length;

    // 5. Acoustic Impulse Check (Spike simulation or audio engine reading)
    const simulatedAcousticDb = peakG > 4.5 ? 98.4 : 75.0;

    // 6. Quantized TensorFlow Lite Decision Tree Classification
    const crashProbability = this.classifyCrashDecisionTree({
      peakG,
      deltaV,
      rotationalEnergy: peakRotational,
      zeroCrossingRate,
      acousticDb: simulatedAcousticDb,
    });

    const featureVector: CrashFeatureVector = {
      peak_g_force: Math.round(peakG * 100) / 100,
      delta_velocity_mps: Math.round(deltaV * 100) / 100,
      rotational_energy: Math.round(peakRotational * 100) / 100,
      zero_crossing_rate: Math.round(zeroCrossingRate * 1000) / 1000,
      acoustic_impulse_db: simulatedAcousticDb,
      crash_probability: Math.round(crashProbability * 100) / 100,
      sample_count: samples.length,
    };

    // If P(crash) >= 0.85, trigger 30-second cancellation UI screen
    if (crashProbability >= 0.85) {
      console.warn('[CrashDetector] CRITICAL IMPACT DETECTED! Prob:', crashProbability);
      if (this.onCrashDetectedCallback) {
        this.onCrashDetectedCallback(featureVector);
      }
    }

    setTimeout(() => {
      this.isProcessingEvent = false;
    }, 5000); // Debounce cooldown
  }

  /**
   * Quantized Decision Tree Model (Emulating On-Device TFLite Decision Forest)
   */
  private classifyCrashDecisionTree(params: {
    peakG: number;
    deltaV: number;
    rotationalEnergy: number;
    zeroCrossingRate: number;
    acousticDb: number;
  }): number {
    let score = 0.0;

    // Split 1: Peak G-Force
    if (params.peakG >= 5.0) {
      score += 0.45;
    } else if (params.peakG >= 3.0) {
      score += 0.25;
    }

    // Split 2: Delta Velocity (Significant momentum change > 8 m/s (~29 km/h change))
    if (params.deltaV >= 8.0) {
      score += 0.3;
    } else if (params.deltaV >= 4.0) {
      score += 0.15;
    }

    // Split 3: High Rotational Energy (vehicle rollover or spin)
    if (params.rotationalEnergy >= 3.5) {
      score += 0.15;
    }

    // Split 4: Acoustic Impulse (>95 dB crash bang)
    if (params.acousticDb >= 95.0) {
      score += 0.1;
    }

    return Math.min(score, 1.0);
  }

  public stop() {
    SensorRingBuffer.getInstance().stopSampling();
  }
}
