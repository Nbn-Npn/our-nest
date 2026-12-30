import { DeviceLocationPing } from '../types';
import { LEGACY_LAN_API_ENABLED } from '../core/api';

export class TelemetryClient {
  private static instance: TelemetryClient;
  private ws: WebSocket | null = null;
  private gatewayWsUrl: string = 'ws://localhost:8080/ws/telemetry';
  private gatewayHttpUrl: string = 'http://localhost:8080';
  private offlineQueue: DeviceLocationPing[] = [];
  private isConnected: boolean = false;
  private isManuallyClosed: boolean = false;
  private reconnectAttempts: number = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private roundTripLatencyMs: number = 0;

  private onLatencyUpdateCallback: ((latencyMs: number) => void) | null = null;
  private onMemberLocationCallback: ((update: any) => void) | null = null;
  private onZonePresenceCallback: ((presence: any) => void) | null = null;
  private onSOSAlertCallback: ((sos: any) => void) | null = null;
  private onAlertBroadcastCallback: ((alert: any) => void) | null = null;
  private onAlertDismissedCallback: ((payload: any) => void) | null = null;
  private onChatMessageCallback: ((message: any) => void) | null = null;
  private onHubUpdatedCallback: ((payload: any) => void) | null = null;
  private onGeofenceUpdatedCallback: ((payload: any) => void) | null = null;
  private onVoiceOverrideCallback: ((payload: any) => void) | null = null;
  private onTamperAlertCallback: ((payload: any) => void) | null = null;
  private onDevicePingCallback: ((payload: any) => void) | null = null;
  private onSafetyTimerCallback: ((payload: any) => void) | null = null;
  private onElderlyCheckInCallback: ((payload: any) => void) | null = null;
  private onHazardUpdatedCallback: ((payload: any) => void) | null = null;
  private onDeviceHealthCallback: ((payload: any) => void) | null = null;

  private constructor() {}

  public static getInstance(): TelemetryClient {
    if (!TelemetryClient.instance) {
      TelemetryClient.instance = new TelemetryClient();
    }
    return TelemetryClient.instance;
  }

  public init(wsUrl: string, httpUrl: string, onLatency?: (latencyMs: number) => void) {
    this.gatewayWsUrl = wsUrl;
    this.gatewayHttpUrl = httpUrl;
    this.onLatencyUpdateCallback = onLatency || null;
  }

  public setOnMemberLocationUpdate(cb: (update: any) => void) {
    this.onMemberLocationCallback = cb;
  }

  public setOnZonePresence(cb: (presence: any) => void) {
    this.onZonePresenceCallback = cb;
  }

  public setOnSOSAlert(cb: (sos: any) => void) {
    this.onSOSAlertCallback = cb;
  }

  public setOnAlertBroadcast(cb: (alert: any) => void) {
    this.onAlertBroadcastCallback = cb;
  }

  public setOnAlertDismissed(cb: (payload: any) => void) {
    this.onAlertDismissedCallback = cb;
  }

  public setOnChatMessage(cb: (message: any) => void) {
    this.onChatMessageCallback = cb;
  }

  public setOnHubUpdated(cb: (payload: any) => void) {
    this.onHubUpdatedCallback = cb;
  }

  public setOnGeofenceUpdated(cb: (payload: any) => void) {
    this.onGeofenceUpdatedCallback = cb;
  }

  public setOnVoiceOverride(cb: (payload: any) => void) {
    this.onVoiceOverrideCallback = cb;
  }

  public setOnTamperAlert(cb: (payload: any) => void) {
    this.onTamperAlertCallback = cb;
  }

  public setOnDevicePing(cb: (payload: any) => void) {
    this.onDevicePingCallback = cb;
  }

  public setOnSafetyTimer(cb: (payload: any) => void) {
    this.onSafetyTimerCallback = cb;
  }

  public setOnElderlyCheckIn(cb: (payload: any) => void) {
    this.onElderlyCheckInCallback = cb;
  }

  public setOnHazardUpdated(cb: (payload: any) => void) {
    this.onHazardUpdatedCallback = cb;
  }

  public setOnDeviceHealthAlert(cb: (payload: any) => void) {
    this.onDeviceHealthCallback = cb;
  }

  public triggerSOS(latitude: number, longitude: number, circleId: string, userId: string) {
    if (this.isConnected && this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({
        type: 'SOS_TRIGGER',
        circleId,
        userId,
        latitude,
        longitude,
        timestamp: Date.now(),
      }));
    }
  }

  public cancelSOS(circleId: string, userId: string) {
    if (this.isConnected && this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({
        type: 'SOS_CANCEL',
        circleId,
        userId,
        timestamp: Date.now(),
      }));
    }
  }

  public disconnect() {
    this.isManuallyClosed = true;
    this.isConnected = false;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.onclose = null;
        this.ws.close();
      } catch {}
      this.ws = null;
    }
  }

  public connect() {
    if (!LEGACY_LAN_API_ENABLED) return;
    if (this.ws) return;
    this.isManuallyClosed = false;

    try {
      this.ws = new WebSocket(this.gatewayWsUrl);

      this.ws.onopen = () => {
        this.isConnected = true;
        this.reconnectAttempts = 0;
        console.log('[TelemetryClient] WebSocket connected. Flushing offline queue...');
        this.flushOfflineQueue();
      };

      this.ws.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data);
          switch (payload.type) {
            case 'ack':
              if (payload.server_time) {
                const now = Date.now();
                this.roundTripLatencyMs = Math.max(8, Math.abs(now - payload.server_time));
                this.onLatencyUpdateCallback?.(this.roundTripLatencyMs);
              }
              break;
            case 'MEMBER_LOCATION_UPDATE':
              this.onMemberLocationCallback?.(payload);
              break;
            case 'ZONE_PRESENCE':
              this.onZonePresenceCallback?.(payload);
              break;
            case 'SOS_ALERT':
            case 'SOS_RESOLVED':
              this.onSOSAlertCallback?.(payload);
              break;
            case 'ALERT_BROADCAST':
              this.onAlertBroadcastCallback?.(payload);
              break;
            case 'ALERT_DISMISSED':
              this.onAlertDismissedCallback?.(payload);
              break;
            case 'CHAT_MESSAGE':
              this.onChatMessageCallback?.(payload);
              break;
            case 'HUB_UPDATED':
              this.onHubUpdatedCallback?.(payload);
              break;
            case 'GEOFENCE_UPDATED':
              this.onGeofenceUpdatedCallback?.(payload);
              break;
            case 'VOICE_OVERRIDE':
              this.onVoiceOverrideCallback?.(payload);
              break;
            case 'TAMPER_ALERT':
              this.onTamperAlertCallback?.(payload);
              break;
            case 'DEVICE_PING':
              this.onDevicePingCallback?.(payload);
              break;
            case 'SAFETY_TIMER_UPDATED':
            case 'SAFETY_TIMER_ESCALATED':
              this.onSafetyTimerCallback?.(payload);
              break;
            case 'ELDERLY_CHECKIN_UPDATED':
              this.onElderlyCheckInCallback?.(payload);
              break;
            case 'HAZARD_UPDATED':
              this.onHazardUpdatedCallback?.(payload);
              break;
            case 'DEVICE_HEALTH_ALERT':
              this.onDeviceHealthCallback?.(payload);
              break;
          }
        } catch {}
      };

      this.ws.onclose = () => {
        this.isConnected = false;
        this.ws = null;
        if (this.isManuallyClosed || this.reconnectAttempts >= 5) return;
        const delayMs = Math.min(60000, 5000 * Math.pow(2, this.reconnectAttempts));
        this.reconnectAttempts += 1;
        if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
        this.reconnectTimer = setTimeout(() => this.connect(), delayMs);
      };

      this.ws.onerror = () => {
        this.isConnected = false;
      };
    } catch {
      this.isConnected = false;
    }
  }

  /**
   * Dispatches high-frequency location ping over WebSocket or HTTP fallback
   */
  public sendLocationPing(ping: DeviceLocationPing) {
    if (!LEGACY_LAN_API_ENABLED) return;
    if (this.isConnected && this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(ping));
    } else {
      // Buffer in offline queue
      this.offlineQueue.push(ping);
      if (this.offlineQueue.length > 500) {
        this.offlineQueue.shift(); // Evict oldest to preserve memory
      }
      this.dispatchHttpFallback(ping);
    }
  }

  private async dispatchHttpFallback(ping: DeviceLocationPing) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3000);
      await fetch(`${this.gatewayHttpUrl}/api/v1/telemetry/ping`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(ping),
        signal: controller.signal,
      });
      clearTimeout(timer);
    } catch {}
  }

  private flushOfflineQueue() {
    if (!this.isConnected || !this.ws || this.offlineQueue.length === 0) return;

    while (this.offlineQueue.length > 0 && this.ws.readyState === WebSocket.OPEN) {
      const item = this.offlineQueue.shift();
      if (item) {
        this.ws.send(JSON.stringify(item));
      }
    }
  }

  public getLatency(): number {
    return this.roundTripLatencyMs;
  }
}
