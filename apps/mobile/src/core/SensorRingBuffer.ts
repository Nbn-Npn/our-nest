import { Accelerometer, Gyroscope } from 'expo-sensors';

export interface IMUSample {
  timestampEpochMs: number;
  ax: number;
  ay: number;
  az: number;
  magnitudeA: number; // ||A|| in g-forces
  wx: number;
  wy: number;
  wz: number;
  rotationalNorm: number; // ||Omega|| in rad/s
}

export class SensorRingBuffer {
  private static instance: SensorRingBuffer;
  private readonly CAPACITY = 1000; // 100 Hz * 10 seconds
  private buffer: IMUSample[] = new Array(1000);
  private head: number = 0;
  private count: number = 0;

  private latestGyro: { wx: number; wy: number; wz: number } = { wx: 0, wy: 0, wz: 0 };
  private accelSubscription: any = null;
  private gyroSubscription: any = null;
  private onTriggerCallback: ((sample: IMUSample, bufferWindow: IMUSample[]) => void) | null = null;

  private readonly CRASH_THRESHOLD_G = 3.0; // ||A|| >= 3.0g

  private constructor() {}

  public static getInstance(): SensorRingBuffer {
    if (!SensorRingBuffer.instance) {
      SensorRingBuffer.instance = new SensorRingBuffer();
    }
    return SensorRingBuffer.instance;
  }

  public init(onCrashTrigger?: (sample: IMUSample, bufferWindow: IMUSample[]) => void) {
    this.onTriggerCallback = onCrashTrigger || null;
  }

  public start100HzSampling() {
    // 20 Hz = 50 ms interval (cuts JS bridge traffic by 80% while keeping crash g-force detection responsive)
    Accelerometer.setUpdateInterval(50);
    Gyroscope.setUpdateInterval(50);

    this.gyroSubscription = Gyroscope.addListener((data) => {
      this.latestGyro = {
        wx: data.x,
        wy: data.y,
        wz: data.z,
      };
    });

    this.accelSubscription = Accelerometer.addListener((accel) => {
      const magA = Math.sqrt(accel.x * accel.x + accel.y * accel.y + accel.z * accel.z);
      const rotNorm = Math.sqrt(
        this.latestGyro.wx * this.latestGyro.wx +
          this.latestGyro.wy * this.latestGyro.wy +
          this.latestGyro.wz * this.latestGyro.wz
      );

      const sample: IMUSample = {
        timestampEpochMs: Date.now(),
        ax: accel.x,
        ay: accel.y,
        az: accel.z,
        magnitudeA: magA,
        wx: this.latestGyro.wx,
        wy: this.latestGyro.wy,
        wz: this.latestGyro.wz,
        rotationalNorm: rotNorm,
      };

      // Push into circular buffer
      this.buffer[this.head] = sample;
      this.head = (this.head + 1) % this.CAPACITY;
      if (this.count < this.CAPACITY) {
        this.count++;
      }

      // Check primary impact trigger: ||A|| >= 3.0g
      if (magA >= this.CRASH_THRESHOLD_G) {
        if (this.onTriggerCallback) {
          const snapshot = this.getOrderedSnapshot();
          this.onTriggerCallback(sample, snapshot);
        }
      }
    });
  }

  /**
   * Retrieves chronological window of recent samples
   */
  public getOrderedSnapshot(): IMUSample[] {
    const result: IMUSample[] = [];
    if (this.count < this.CAPACITY) {
      for (let i = 0; i < this.count; i++) {
        result.push(this.buffer[i]);
      }
    } else {
      for (let i = 0; i < this.CAPACITY; i++) {
        const idx = (this.head + i) % this.CAPACITY;
        result.push(this.buffer[idx]);
      }
    }
    return result;
  }

  public stopSampling() {
    if (this.accelSubscription) {
      this.accelSubscription.remove();
      this.accelSubscription = null;
    }
    if (this.gyroSubscription) {
      this.gyroSubscription.remove();
      this.gyroSubscription = null;
    }
  }
}
