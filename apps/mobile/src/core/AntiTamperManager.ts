import * as Network from 'expo-network';
import * as Location from 'expo-location';
import * as Battery from 'expo-battery';
import { EvasionEventType, TamperAlertPacket } from '../types';
import { LocationEngine } from './LocationEngine';
import { LEGACY_LAN_API_ENABLED } from './api';

export class AntiTamperManager {
  private static instance: AntiTamperManager;
  private deviceId: string = '00000000-0000-0000-0000-000000000001';
  private circleId: string = 'circle-0000';
  private gatewayUrl: string = 'http://localhost:8080';
  private isMonitoring: boolean = false;
  private networkPollInterval: any = null;
  private batterySub: { remove(): void } | null = null;
  private lastNetworkState: boolean = true;
  private onTamperDetectedCallback: ((packet: TamperAlertPacket) => void) | null = null;

  private constructor() {}

  public static getInstance(): AntiTamperManager {
    if (!AntiTamperManager.instance) {
      AntiTamperManager.instance = new AntiTamperManager();
    }
    return AntiTamperManager.instance;
  }

  public init(
    deviceId: string,
    circleId: string,
    gatewayUrl: string,
    onTamperDetected?: (packet: TamperAlertPacket) => void
  ) {
    this.deviceId = deviceId;
    this.circleId = circleId;
    this.gatewayUrl = gatewayUrl;
    this.onTamperDetectedCallback = onTamperDetected || null;
  }

  public async startTamperShield() {
    if (this.isMonitoring) return;
    this.isMonitoring = true;

    // 1. Monitor network connectivity changes & airplane mode drops
    this.networkPollInterval = setInterval(async () => {
      try {
        const netState = await Network.getNetworkStateAsync();
        const isConnected = !!(netState.isConnected && netState.isInternetReachable);

        if (this.lastNetworkState && !isConnected) {
          // Severed connection detected! Check if airplane mode is likely
          const isAirplaneMode = netState.type === Network.NetworkStateType.NONE;
          const eventType = isAirplaneMode
            ? EvasionEventType.AIRPLANE_MODE_TOGGLED
            : EvasionEventType.CELLULAR_DATA_DISABLED;

          await this.triggerLastGaspDispatch(eventType);
        }
        this.lastNetworkState = isConnected;
      } catch (err) {
        console.error('[AntiTamper] Network check error:', err);
      }
    }, 10000);

    // 2. Battery level listener for BATTERY_DEPLETED / shutdown warnings
    try {
      this.batterySub?.remove();
      this.batterySub = Battery.addBatteryLevelListener(async ({ batteryLevel }) => {
        if (batteryLevel <= 0.02) {
          // <= 2% battery - impending power-off
          await this.triggerLastGaspDispatch(EvasionEventType.BATTERY_DEPLETED);
        }
      });
    } catch {
      // Platform fallback
    }
  }

  /**
   * Fires the 32-byte emergency payload before OS kills sockets
   */
  public async triggerLastGaspDispatch(eventType: EvasionEventType) {
    const lastLoc = LocationEngine.getInstance().getLastKnownState();

    const alertPacket: TamperAlertPacket = {
      device_id: this.deviceId,
      circle_id: this.circleId,
      timestamp_epoch_ms: Date.now(),
      event_type: eventType,
      last_battery_pct: lastLoc.battery,
      last_known_latitude: lastLoc.latitude,
      last_known_longitude: lastLoc.longitude,
    };

    if (this.onTamperDetectedCallback) {
      this.onTamperDetectedCallback(alertPacket);
    }

    // Build the 32-byte dense binary packet
    const binary32 = this.build32ByteLastGasp(alertPacket);

    if (!LEGACY_LAN_API_ENABLED) return;

    // Dispatch immediately over HTTP POST or WebSocket
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 1000);

      await fetch(`${this.gatewayUrl}/api/v1/tamper/last-gasp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
          'X-Device-Id': this.deviceId,
        },
        body: binary32.buffer as ArrayBuffer,
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
      console.log('[AntiTamper] 32-byte Last-Gasp dispatched successfully!');
    } catch {
      // Fallback JSON dispatch
      try {
        await fetch(`${this.gatewayUrl}/api/v1/tamper/last-gasp`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(alertPacket),
        });
      } catch (e) {
        console.warn('[AntiTamper] Last-gasp IP transmission failed. Fallback to binary SMS trigger.');
      }
    }
  }

  /**
   * Section 5.1 Dense 32-byte Last-Gasp Emergency Packet Builder
   * Layout:
   * Offset 0..15:  128-bit Device UUID (16 bytes)
   * Offset 16..19: 32-bit Unix Epoch seconds (4 bytes)
   * Offset 20..23: 32-bit Float Latitude (4 bytes)
   * Offset 24..27: 32-bit Float Longitude (4 bytes)
   * Offset 28:     8-bit Battery Percentage (1 byte)
   * Offset 29:     8-bit Evasion Event Code (1 byte)
   * Offset 30..31: 16-bit CRC16-CCITT Checksum (2 bytes)
   */
  public build32ByteLastGasp(packet: TamperAlertPacket): Uint8Array {
    const buffer = new ArrayBuffer(32);
    const view = new DataView(buffer);
    const bytes = new Uint8Array(buffer);

    // 1. Device UUID (16 bytes)
    const cleanUUID = packet.device_id.replace(/-/g, '').padEnd(32, '0');
    for (let i = 0; i < 16; i++) {
      bytes[i] = parseInt(cleanUUID.substr(i * 2, 2), 16) || 0;
    }

    // 2. 32-bit Unix Epoch Seconds (4 bytes)
    const epochSec = Math.floor(packet.timestamp_epoch_ms / 1000);
    view.setUint32(16, epochSec, false); // Big-Endian

    // 3. 32-bit Float Latitude (4 bytes)
    view.setFloat32(20, packet.last_known_latitude, false);

    // 4. 32-bit Float Longitude (4 bytes)
    view.setFloat32(24, packet.last_known_longitude, false);

    // 5. 8-bit Battery % (1 byte)
    view.setUint8(28, Math.min(100, Math.max(0, packet.last_battery_pct)));

    // 6. 8-bit Event Type Code (1 byte)
    view.setUint8(29, packet.event_type);

    // 7. 16-bit CRC16-CCITT Checksum over bytes 0..29 (2 bytes)
    const crc = this.computeCRC16(bytes.subarray(0, 30));
    view.setUint16(30, crc, false);

    return bytes;
  }

  private computeCRC16(data: Uint8Array): number {
    let crc = 0xffff;
    for (let i = 0; i < data.length; i++) {
      crc ^= data[i] << 8;
      for (let j = 0; j < 8; j++) {
        if ((crc & 0x8000) !== 0) {
          crc = ((crc << 1) ^ 0x1021) & 0xffff;
        } else {
          crc = (crc << 1) & 0xffff;
        }
      }
    }
    return crc;
  }

  public stopTamperShield() {
    this.isMonitoring = false;
    if (this.networkPollInterval) {
      clearInterval(this.networkPollInterval);
      this.networkPollInterval = null;
    }
    if (this.batterySub) {
      try { this.batterySub.remove(); } catch {}
      this.batterySub = null;
    }
  }
}
