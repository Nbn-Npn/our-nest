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
  private isSampling: boolean = false;
  private onTriggerCallback: ((sample: IMUSample, bufferWindow: IMUSample[]) => void) | null = null;

  private readonly CRASH_THRESHOLD_G = 3.0; // ||A|| >= 3.0g

  private constructor() {
    for (let i = 0; i < this.CAPACITY; i++) {
      this.buffer[i] = {
        timestampEpochMs: 0,
        ax: 0,
        ay: 0,
        az: 0,
        magnitudeA: 1,
        wx: 0,
        wy: 0,
        wz: 0,
        rotationalNorm: 0,
      };
    }
  }

  public isRunning(): boolean {
    return this.isSampling;
  }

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
    if (this.isSampling) return;
    this.isSampling = true;
    // 20 Hz = 50 ms interval (engaged only when driving/transit to save battery & JS bridge traffic)
    Accelerometer.setUpdateInterval(50);
    Gyroscope.setUpdateInterval(50);

    this.gyroSubscription = Gyroscope.addListener((data) => {
      this.latestGyro.wx = data.x;
      this.latestGyro.wy = data.y;
      this.latestGyro.wz = data.z;
    });

    this.accelSubscription = Accelerometer.addListener((accel) => {
      const magA = Math.sqrt(accel.x * accel.x + accel.y * accel.y + accel.z * accel.z);
      const { wx, wy, wz } = this.latestGyro;
      const rotNorm = Math.sqrt(wx * wx + wy * wy + wz * wz);

      // Mutate pre-allocated slot in place to avoid GC churn
      const slot = this.buffer[this.head];
      slot.timestampEpochMs = Date.now();
      slot.ax = accel.x;
      slot.ay = accel.y;
      slot.az = accel.z;
      slot.magnitudeA = magA;
      slot.wx = wx;
      slot.wy = wy;
      slot.wz = wz;
      slot.rotationalNorm = rotNorm;

      this.head = (this.head + 1) % this.CAPACITY;
      if (this.count < this.CAPACITY) {
        this.count++;
      }

      // Check primary impact trigger: ||A|| >= 3.0g
      if (magA >= this.CRASH_THRESHOLD_G && this.onTriggerCallback) {
        const snapshot = this.getOrderedSnapshot();
        this.onTriggerCallback({ ...slot }, snapshot);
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
    this.isSampling = false;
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
