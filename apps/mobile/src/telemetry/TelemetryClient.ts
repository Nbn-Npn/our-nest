import { DeviceLocationPing } from '../types';

export class TelemetryClient {
  private static instance: TelemetryClient;
  private ws: WebSocket | null = null;
  private gatewayWsUrl: string = 'ws://localhost:8080/ws/telemetry';
  private gatewayHttpUrl: string = 'http://localhost:8080';
  private offlineQueue: DeviceLocationPing[] = [];
  private isConnected: boolean = false;
  private reconnectAttempts: number = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private roundTripLatencyMs: number = 0;
  private onLatencyUpdateCallback: ((latencyMs: number) => void) | null = null;
  private onMemberLocationCallback: ((update: any) => void) | null = null;
  private onZonePresenceCallback: ((presence: any) => void) | null = null;
  private onSOSAlertCallback: ((sos: any) => void) | null = null;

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

  public connect() {
    if (this.ws) return;
    // Skip local development URLs on physical devices to avoid endless socket retries
    if (this.gatewayWsUrl.includes('localhost') || this.gatewayWsUrl.includes('127.0.0.1')) {
      return;
    }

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
          if (payload.type === 'ack' && payload.server_time) {
            // Measure edge-to-client round-trip latency (< 800ms P99 target)
            const now = Date.now();
            this.roundTripLatencyMs = Math.max(12, now - payload.server_time);
            if (this.onLatencyUpdateCallback) {
              this.onLatencyUpdateCallback(this.roundTripLatencyMs);
            }
          } else if (payload.type === 'MEMBER_LOCATION_UPDATE') {
            if (this.onMemberLocationCallback) {
              this.onMemberLocationCallback(payload);
            }
          } else if (payload.type === 'ZONE_PRESENCE') {
            if (this.onZonePresenceCallback) {
              this.onZonePresenceCallback(payload);
            }
          } else if (payload.type === 'SOS_ALERT' || payload.type === 'SOS_RESOLVED') {
            if (this.onSOSAlertCallback) {
              this.onSOSAlertCallback(payload);
            }
          }
        } catch {}
      };

      this.ws.onclose = () => {
        this.isConnected = false;
        this.ws = null;
        if (this.reconnectAttempts >= 5) return;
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
    if (this.gatewayHttpUrl.includes('localhost') || this.gatewayHttpUrl.includes('127.0.0.1')) {
      return;
    }
    try {
      await fetch(`${this.gatewayHttpUrl}/api/v1/telemetry/ping`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(ping),
      });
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
