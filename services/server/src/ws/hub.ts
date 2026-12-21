import { WebSocket, WebSocketServer } from 'ws';
import { IncomingMessage } from 'http';
import { Duplex } from 'stream';
import { prisma } from '../db';

interface ConnectedClient {
  ws: WebSocket;
  userId: string;
  circleId: string;
}

interface SignalingPeer {
  ws: WebSocket;
  deviceId: string;
  circleId: string;
}

// Haversine formula to compute distance between two lat/lng points in meters
export function getDistanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371e3; // Earth radius in meters
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const deltaPhi = ((lat2 - lat1) * Math.PI) / 180;
  const deltaLambda = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c;
}

/**
 * Deterministic Ghost Mode obfuscation: fuzzes coordinates within diameter/2
 * consistently per user per 30-minute window so peers cannot triangulate exact position.
 */
export function fuzzLocation(
  userId: string,
  lat: number,
  lng: number,
  diameterMeters: number
): { lat: number; lng: number } {
  const radius = Math.max(250, diameterMeters / 2);
  const windowBucket = Math.floor(Date.now() / (30 * 60 * 1000));
  const seedStr = `${userId}:${windowBucket}`;
  let hash = 0;
  for (let i = 0; i < seedStr.length; i++) {
    hash = (hash * 31 + seedStr.charCodeAt(i)) >>> 0;
  }
  const angle = ((hash % 360) * Math.PI) / 180;
  const distFactor = 0.35 + (((hash >>> 8) % 55) / 100); // 35% to 90% of radius
  const dist = radius * distFactor;

  const dLat = (dist * Math.cos(angle)) / 111320;
  const cosLat = Math.max(0.01, Math.cos((lat * Math.PI) / 180));
  const dLng = (dist * Math.sin(angle)) / (111320 * cosLat);
  return {
    lat: Number((lat + dLat).toFixed(6)),
    lng: Number((lng + dLng).toFixed(6)),
  };
}

export function normalizeMotionState(raw: any, speedMps: number): string {
  if (typeof raw === 'string' && raw.length > 0) {
    return raw.toUpperCase();
  }
  switch (raw) {
    case 0:
      return 'STATIONARY';
    case 1:
      return 'WALKING';
    case 2:
      return 'AUTOMOTIVE';
    case 3:
    case 5:
      return 'METRO';
    case 4:
      return 'RUNNING';
    case 6:
      return 'FLYING';
    default:
      return speedMps > 5 ? 'AUTOMOTIVE' : speedMps > 0.5 ? 'WALKING' : 'STATIONARY';
  }
}

export class RealtimeHub {
  private static instance: RealtimeHub;
  private telemetryWss: WebSocketServer | null = null;
  private signalingWss: WebSocketServer | null = null;
  private clients: Map<WebSocket, ConnectedClient> = new Map();
  private signalingPeers: Map<string, SignalingPeer> = new Map();
  // Tracks which geofence IDs a user is currently inside (key: `${circleId}:${userId}`)
  private zonePresence: Map<string, Set<string>> = new Map();

  private constructor() {}

  public static getInstance(): RealtimeHub {
    if (!RealtimeHub.instance) {
      RealtimeHub.instance = new RealtimeHub();
    }
    return RealtimeHub.instance;
  }

  public init(server: any) {
    this.telemetryWss = new WebSocketServer({ noServer: true });
    this.signalingWss = new WebSocketServer({ noServer: true });

    server.on('upgrade', (request: IncomingMessage, socket: Duplex, head: Buffer) => {
      const host = request.headers.host || 'localhost';
      const parsed = new URL(request.url || '/', `http://${host}`);

      if (parsed.pathname === '/ws/telemetry') {
        this.telemetryWss!.handleUpgrade(request, socket, head, (ws) => {
          this.telemetryWss!.emit('connection', ws, request);
        });
      } else if (parsed.pathname === '/ws/signaling') {
        this.signalingWss!.handleUpgrade(request, socket, head, (ws) => {
          this.signalingWss!.emit('connection', ws, request);
        });
      } else {
        socket.destroy();
      }
    });

    // 1. Telemetry WebSocket Hub
    this.telemetryWss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      const userId = url.searchParams.get('user_id') || 'anonymous';
      const circleId = url.searchParams.get('circle_id') || '';

      const clientInfo: ConnectedClient = { ws, userId, circleId };
      this.clients.set(ws, clientInfo);

      console.log(`[RealtimeHub] Telemetry client connected: user=${userId}, circle=${circleId} (Total: ${this.clients.size})`);

      ws.send(
        JSON.stringify({
          type: 'ack',
          server_time: Date.now(),
          connected: true,
        })
      );

      ws.on('message', async (data: string) => {
        try {
          const payload = JSON.parse(data.toString());
          await this.handleClientMessage(ws, clientInfo, payload);
        } catch (err) {
          console.error('[RealtimeHub] Message parse error:', err);
        }
      });

      ws.on('close', () => {
        this.clients.delete(ws);
        console.log(`[RealtimeHub] Telemetry client disconnected: user=${userId} (Remaining: ${this.clients.size})`);
      });

      ws.on('error', (err) => {
        console.error(`[RealtimeHub] Telemetry client error (user=${userId}):`, err);
        this.clients.delete(ws);
      });
    });

    // 2. WebRTC Signaling WebSocket Hub
    this.signalingWss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      const deviceId = url.searchParams.get('device_id') || `peer_${Date.now()}`;
      const circleId = url.searchParams.get('circle_id') || '';

      const peer: SignalingPeer = { ws, deviceId, circleId };
      this.signalingPeers.set(deviceId, peer);

      console.log(`[SignalingHub] Peer connected: device=${deviceId}, circle=${circleId} (Total: ${this.signalingPeers.size})`);

      ws.send(
        JSON.stringify({
          type: 'ack',
          device_id: deviceId,
          server_time: Date.now(),
          connected: true,
        })
      );

      ws.on('message', (raw: string) => {
        try {
          const msg = JSON.parse(raw.toString());
          const targetId = msg.target_id || msg.targetId || '';
          const msgCircleId = msg.circle_id || msg.circleId || circleId;

          const out = JSON.stringify({ ...msg, server_time: Date.now() });

          if (targetId && this.signalingPeers.has(targetId)) {
            const target = this.signalingPeers.get(targetId)!;
            if (target.ws.readyState === WebSocket.OPEN) {
              target.ws.send(out);
            }
          } else if (msgCircleId) {
            // Relay to other peers in the same circle if target peer not directly connected
            this.signalingPeers.forEach((otherPeer, otherId) => {
              if (
                otherId !== deviceId &&
                otherPeer.circleId === msgCircleId &&
                otherPeer.ws.readyState === WebSocket.OPEN
              ) {
                otherPeer.ws.send(out);
              }
            });
          }
        } catch (err) {
          console.error('[SignalingHub] Invalid message:', err);
        }
      });

      ws.on('close', () => {
        if (this.signalingPeers.get(deviceId)?.ws === ws) {
          this.signalingPeers.delete(deviceId);
        }
        console.log(`[SignalingHub] Peer disconnected: device=${deviceId}`);
      });

      ws.on('error', () => {
        if (this.signalingPeers.get(deviceId)?.ws === ws) {
          this.signalingPeers.delete(deviceId);
        }
      });
    });
  }

  public async processLocationPing(payload: any, excludeWs?: WebSocket) {
    const circleId = payload.circleId || payload.circle_id || '';
    const userId = payload.userId || payload.user_id || payload.device_id || 'anonymous';
    const lat = Number(payload.latitude);
    const lng = Number(payload.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

    const speed = Number(payload.speed ?? payload.speed_mps ?? payload.speedMps ?? 0);
    const heading = Number(payload.heading ?? payload.heading_degrees ?? 0);
    const altitude = Number(payload.altitude ?? payload.altitude_meters ?? 0);
    const accuracy = Number(payload.accuracy ?? payload.horizontal_accuracy_meters ?? 5);

    let battery = 100;
    if (payload.battery !== undefined && payload.battery !== null) {
      battery =
        typeof payload.battery === 'object' && payload.battery.level !== undefined
          ? Number(payload.battery.level) * 100
          : Number(payload.battery);
    } else if (payload.battery_percentage !== undefined) {
      battery = Number(payload.battery_percentage);
    } else if (payload.batteryPct !== undefined) {
      battery = Number(payload.batteryPct);
    }
    battery = Math.max(0, Math.min(100, Math.round(Number.isFinite(battery) ? battery : 100)));

    const motionState = normalizeMotionState(payload.motionState ?? payload.motion_state, speed);
    const recordedAt = payload.timestamp_epoch_ms
      ? new Date(Number(payload.timestamp_epoch_ms))
      : new Date();
    const statusText = speed > 5 ? `Driving · ${Math.round(speed * 3.6)} km/h` : 'Active now';

    // Check if user has ghost mode enabled
    let isGhost = Boolean(payload.isGhost);
    let ghostRadiusMeters = Number(payload.ghostDiameterMeters ?? payload.ghostRadiusMeters ?? 1000);
    let memberName = payload.userName || payload.user_name || '';

    if (circleId && userId && userId !== 'anonymous') {
      const memberRecord = await prisma.circleMember.findFirst({
        where: { circleId, userId },
        include: { user: true },
      });

      if (memberRecord) {
        isGhost = memberRecord.ghostMode || isGhost;
        ghostRadiusMeters = memberRecord.ghostDiameterMeters || ghostRadiusMeters;
        if (!memberName) memberName = memberRecord.user?.name || '';

        await prisma.circleMember.update({
          where: { id: memberRecord.id },
          data: {
            batteryPct: battery,
            statusText,
            lastSeen: new Date(),
          },
        });
      }

      // Persist raw ping (best-effort; skips if FK missing)
      try {
        await prisma.locationPing.create({
          data: {
            userId,
            circleId,
            latitude: lat,
            longitude: lng,
            altitude,
            accuracy,
            speedMps: speed,
            heading,
            motionState,
            batteryPct: battery,
            recordedAt,
          },
        });
      } catch {
        // Ignore FK failure if user/circle not yet created
      }
    }

    // Check geofences with transition tracking (emit ONLY on enter/exit)
    if (circleId && userId !== 'anonymous') {
      const zones = await prisma.geofence.findMany({
        where: { circleId, isActive: true },
      });

      const key = `${circleId}:${userId}`;
      const prevSet = this.zonePresence.get(key) || new Set<string>();
      const currSet = new Set<string>();

      for (const zone of zones) {
        const dist = getDistanceMeters(lat, lng, zone.latitude, zone.longitude);
        const wasInside = prevSet.has(zone.id);
        const isInside = wasInside ? dist <= zone.radiusMeters + 25 : dist <= zone.radiusMeters;

        if (isInside) {
          currSet.add(zone.id);
          if (!wasInside) {
            this.broadcastToCircle(circleId, {
              type: 'ZONE_PRESENCE',
              event: 'ENTER',
              userId,
              userName: memberName || userId,
              zoneId: zone.id,
              zoneName: zone.name,
              zoneType: zone.type,
              color: zone.color,
              timestamp: Date.now(),
            });

            if (zone.notifyOnEntry) {
              const isDanger = zone.type === 'DANGER';
              try {
                const alert = await prisma.alertEvent.create({
                  data: {
                    circleId,
                    userId,
                    userName: memberName || userId,
                    type: isDanger ? 'danger' : 'arrival',
                    title: isDanger
                      ? `Warning: ${memberName || 'Member'} entered ${zone.name}`
                      : `${memberName || 'Member'} arrived at ${zone.name}`,
                    subtitle: isDanger
                      ? 'Entered danger area to avoid'
                      : 'Safe arrival verified',
                    iconBg: isDanger ? '#FEE2E2' : '#DDF1EE',
                    iconStroke: isDanger ? '#EF4444' : '#0F7F72',
                  },
                });
                this.broadcastToCircle(circleId, {
                  type: 'ALERT_BROADCAST',
                  circleId,
                  alert: { ...alert, timestamp: alert.createdAt.getTime() },
                  timestamp: Date.now(),
                });
              } catch {
                // Ignore FK failure if user doesn't exist in DB
              }
            }
          }
        }
      }

      // Check exits
      for (const prevZoneId of prevSet) {
        if (!currSet.has(prevZoneId)) {
          const exited = zones.find((z) => z.id === prevZoneId);
          if (exited) {
            this.broadcastToCircle(circleId, {
              type: 'ZONE_PRESENCE',
              event: 'EXIT',
              userId,
              userName: memberName || userId,
              zoneId: exited.id,
              zoneName: exited.name,
              zoneType: exited.type,
              color: exited.color,
              timestamp: Date.now(),
            });

            if (exited.notifyOnExit) {
              try {
                const alert = await prisma.alertEvent.create({
                  data: {
                    circleId,
                    userId,
                    userName: memberName || userId,
                    type: 'departure',
                    title: `${memberName || 'Member'} left ${exited.name}`,
                    subtitle: 'On the move',
                    iconBg: '#E3EBFC',
                    iconStroke: '#2F5FD0',
                  },
                });
                this.broadcastToCircle(circleId, {
                  type: 'ALERT_BROADCAST',
                  circleId,
                  alert: { ...alert, timestamp: alert.createdAt.getTime() },
                  timestamp: Date.now(),
                });
              } catch {
                // Ignore FK failure
              }
            }
          }
        }
      }

      this.zonePresence.set(key, currSet);
    }

    // Check privacy mode & emergency bypass (active SOS or escalated safety timer overrides privacy)
    const privacyMode: string = isGhost ? 'fuzzy' : (payload.privacyMode || 'exact');
    let emergencyBypass = false;
    if (circleId && userId !== 'anonymous' && (isGhost || privacyMode === 'zone_only')) {
      const [activeSos, activeEscalatedTimer] = await Promise.all([
        prisma.emergencyEvent.findFirst({ where: { circleId, userId, status: 'TRIGGERED' } }).catch(() => null),
        prisma.safetyTimer.findFirst({ where: { circleId, userId, status: 'ESCALATED' } }).catch(() => null),
      ]);
      emergencyBypass = Boolean(activeSos || activeEscalatedTimer);
    }

    let broadcastCoords = { lat, lng };
    let broadcastStatus = statusText;
    let effectivePrivacyMode = emergencyBypass ? 'exact' : privacyMode;

    if (!emergencyBypass && circleId && privacyMode === 'zone_only') {
      const safeZones = await prisma.geofence.findMany({
        where: { circleId, isActive: true, type: 'SAFE' },
      });
      const containing = safeZones.find(
        (z) => getDistanceMeters(lat, lng, z.latitude, z.longitude) <= z.radiusMeters + 25
      );
      if (containing) {
        broadcastCoords = { lat: containing.latitude, lng: containing.longitude };
        broadcastStatus = `At ${containing.name} (Zone-Only Privacy)`;
      } else {
        broadcastCoords = fuzzLocation(userId, lat, lng, Math.max(1000, ghostRadiusMeters));
        broadcastStatus = 'In Transit (Privacy Protected)';
      }
    } else if (!emergencyBypass && isGhost) {
      broadcastCoords = fuzzLocation(userId, lat, lng, ghostRadiusMeters);
      broadcastStatus = 'Ghost Mode · Approximate area';
    }

    const updatePacket = {
      type: 'MEMBER_LOCATION_UPDATE',
      userId,
      userName: memberName || undefined,
      circleId,
      latitude: broadcastCoords.lat,
      longitude: broadcastCoords.lng,
      speed,
      heading,
      altitude,
      accuracy,
      motionState,
      statusText: broadcastStatus,
      battery,
      isGhost: !emergencyBypass && isGhost,
      privacyMode: effectivePrivacyMode,
      ghostRadiusMeters: !emergencyBypass && isGhost ? ghostRadiusMeters : 0,
      timestamp: Date.now(),
    };

    if (circleId) {
      this.broadcastToCircle(circleId, updatePacket, excludeWs);
    }

    return updatePacket;
  }

  private async handleClientMessage(ws: WebSocket, client: ConnectedClient, payload: any) {
    // Round-trip latency ACK
    if (
      payload.type === 'ping' ||
      payload.type === 'LOCATION_PING' ||
      payload.latitude !== undefined
    ) {
      ws.send(
        JSON.stringify({
          type: 'ack',
          server_time: Date.now(),
        })
      );
    }

    // Process Location Ping (supports snake_case and camelCase)
    if (
      payload.type === 'LOCATION_PING' ||
      (payload.latitude !== undefined && payload.longitude !== undefined && payload.type !== 'SOS_TRIGGER')
    ) {
      const circleId = payload.circleId || payload.circle_id || client.circleId;
      const userId = payload.userId || payload.user_id || payload.device_id || client.userId;

      if (circleId && circleId !== client.circleId) {
        client.circleId = circleId;
      }
      if (userId && userId !== 'anonymous' && client.userId === 'anonymous') {
        client.userId = userId;
      }

      await this.processLocationPing(
        { ...payload, circleId, userId },
        ws
      );
    }

    // Emergency SOS Trigger
    if (payload.type === 'SOS_TRIGGER') {
      const circleId = payload.circleId || payload.circle_id || client.circleId;
      const userId = payload.userId || payload.user_id || client.userId;
      const lat = Number(payload.latitude || 0);
      const lng = Number(payload.longitude || 0);

      console.warn(`[RealtimeHub] !!! SOS TRIGGERED by user ${userId} in circle ${circleId} !!!`);

      let eventId = `sos-${Date.now()}`;
      if (circleId && userId && userId !== 'anonymous') {
        try {
          const ev = await prisma.emergencyEvent.create({
            data: {
              circleId,
              userId,
              emergencyType: payload.emergencyType || 'SOS',
              status: 'TRIGGERED',
              latitude: lat,
              longitude: lng,
            },
          });
          eventId = ev.id;
          await prisma.alertEvent.create({
            data: {
              circleId,
              userId,
              type: 'sos',
              title: `🚨 EMERGENCY SOS triggered!`,
              subtitle: `Live location broadcasting (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
              actionLabel: 'Call 911',
              iconBg: '#FEE2E2',
              iconStroke: '#EF4444',
            },
          });
        } catch {
          // Best-effort persistence
        }
      }

      this.broadcastToCircle(circleId, {
        type: 'SOS_ALERT',
        eventId,
        userId,
        circleId,
        latitude: lat,
        longitude: lng,
        timestamp: Date.now(),
      });
    }

    // Emergency SOS Cancel
    if (payload.type === 'SOS_CANCEL') {
      const circleId = payload.circleId || payload.circle_id || client.circleId;
      const userId = payload.userId || payload.user_id || client.userId;

      if (circleId && userId && userId !== 'anonymous') {
        try {
          await prisma.emergencyEvent.updateMany({
            where: { circleId, userId, status: 'TRIGGERED' },
            data: { status: 'RESOLVED', resolvedAt: new Date() },
          });
        } catch {
          // Best-effort persistence
        }
      }

      this.broadcastToCircle(circleId, {
        type: 'SOS_RESOLVED',
        userId,
        circleId,
        timestamp: Date.now(),
      });
    }
  }

  public broadcastToCircle(circleId: string, message: any, excludeWs?: WebSocket) {
    if (!circleId) return;
    const str = JSON.stringify(message);

    this.clients.forEach((client, socket) => {
      if (socket !== excludeWs && client.circleId === circleId && socket.readyState === WebSocket.OPEN) {
        socket.send(str);
      }
    });
  }
}
