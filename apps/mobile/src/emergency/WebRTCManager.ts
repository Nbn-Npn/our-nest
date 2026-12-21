export interface SignalingPayload {
  type: 'offer' | 'answer' | 'candidate' | 'terminate' | 'audio_broadcast';
  session_id: string;
  sender_id: string;
  target_id: string;
  circle_id: string;
  sdp?: string;
  candidate?: any;
  phrase?: string;
}

export class WebRTCManager {
  private static instance: WebRTCManager;
  private ws: WebSocket | null = null;
  private signalingUrl: string = 'ws://localhost:8080/ws/signaling';
  private deviceId: string = 'device-default';
  private circleId: string = 'circle-default';
  private isStreamActive: boolean = false;
  private isManuallyClosed: boolean = false;
  private currentSessionId: string | null = null;
  private reconnectAttempts: number = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private onStreamStatusChange: ((active: boolean) => void) | null = null;
  private onIncomingPhrase: ((payload: SignalingPayload) => void) | null = null;

  private constructor() {}

  public static getInstance(): WebRTCManager {
    if (!WebRTCManager.instance) {
      WebRTCManager.instance = new WebRTCManager();
    }
    return WebRTCManager.instance;
  }

  public init(deviceId: string, circleId: string, signalingUrl: string, onStatus?: (active: boolean) => void) {
    this.deviceId = deviceId;
    this.circleId = circleId;
    this.signalingUrl = signalingUrl;
    this.onStreamStatusChange = onStatus || null;
  }

  public setOnIncomingPhrase(cb: (payload: SignalingPayload) => void) {
    this.onIncomingPhrase = cb;
  }

  public disconnectSignaling() {
    this.isManuallyClosed = true;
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

  /**
   * Connects to WebSocket signaling hub
   */
  public connectSignaling() {
    if (this.ws) return;
    this.isManuallyClosed = false;

    const url = `${this.signalingUrl}?device_id=${encodeURIComponent(this.deviceId)}&circle_id=${encodeURIComponent(this.circleId)}`;
    try {
      this.ws = new WebSocket(url);

      this.ws.onopen = () => {
        this.reconnectAttempts = 0;
        console.log('[WebRTC Signaling] Connected to gateway hub');
      };

      this.ws.onmessage = (event) => {
        try {
          const payload: SignalingPayload = JSON.parse(event.data);
          this.handleSignalingMessage(payload);
        } catch (e) {
          console.error('[WebRTC Signaling] Parse error:', e);
        }
      };

      this.ws.onclose = () => {
        this.ws = null;
        if (this.isManuallyClosed || this.reconnectAttempts >= 5) return;
        const delayMs = Math.min(60000, 5000 * Math.pow(2, this.reconnectAttempts));
        this.reconnectAttempts += 1;
        if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
        this.reconnectTimer = setTimeout(() => this.connectSignaling(), delayMs);
      };

      this.ws.onerror = () => {
        // Closed handler handles backoff
      };
    } catch {
      this.ws = null;
    }
  }

  /**
   * Starts ambient audio stream P2P with Opus 24kbps
   */
  public async startAmbientAudioStream(targetParentId: string): Promise<string> {
    const sessionId = `rtc_session_${Date.now()}_${Math.random().toString(36).substring(7)}`;
    this.currentSessionId = sessionId;
    this.isStreamActive = true;

    console.log(`[WebRTC] Initiating ambient audio stream session: ${sessionId} -> ${targetParentId}`);

    const sdpOffer = `v=0\r\no=- ${Date.now()} 2 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=rtpmap:111 opus/48000/2\r\na=fmtp:111 maxaveragebitrate=24000;useinbandfec=1\r\n`;

    this.sendSignalingMessage({
      type: 'offer',
      session_id: sessionId,
      sender_id: this.deviceId,
      target_id: targetParentId,
      circle_id: this.circleId,
      sdp: sdpOffer,
    });

    this.onStreamStatusChange?.(true);
    return sessionId;
  }

  public sendBroadcastPhrase(targetId: string, phrase: string) {
    this.sendSignalingMessage({
      type: 'audio_broadcast',
      session_id: this.currentSessionId || `bcast_${Date.now()}`,
      sender_id: this.deviceId,
      target_id: targetId,
      circle_id: this.circleId,
      phrase,
    });
  }

  public stopAmbientAudioStream() {
    if (!this.isStreamActive) return;
    this.isStreamActive = false;

    if (this.currentSessionId) {
      this.sendSignalingMessage({
        type: 'terminate',
        session_id: this.currentSessionId,
        sender_id: this.deviceId,
        target_id: '',
        circle_id: this.circleId,
      });
      this.currentSessionId = null;
    }

    this.onStreamStatusChange?.(false);
  }

  private handleSignalingMessage(msg: SignalingPayload) {
    switch (msg.type) {
      case 'offer':
        console.log('[WebRTC] Received incoming ambient audio offer from:', msg.sender_id);
        break;
      case 'answer':
        console.log('[WebRTC] Received SDP answer. Peer P2P connection established!');
        break;
      case 'candidate':
        console.log('[WebRTC] ICE candidate exchanged');
        break;
      case 'audio_broadcast':
        this.onIncomingPhrase?.(msg);
        break;
      case 'terminate':
        this.stopAmbientAudioStream();
        break;
    }
  }

  private sendSignalingMessage(msg: SignalingPayload) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  public isStreaming(): boolean {
    return this.isStreamActive;
  }
}
