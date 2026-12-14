import { WebSocket, WebSocketServer } from 'ws';
import { IncomingMessage } from 'http';
import { prisma } from '../db';

interface ConnectedClient {
  ws: WebSocket;
  userId: string;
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

export class RealtimeHub {
  private static instance: RealtimeHub;
  private wss: WebSocketServer | null = null;
  // Map of client socket to connection info
  private clients: Map<WebSocket, ConnectedClient> = new Map();

  private constructor() {}

  public static getInstance(): RealtimeHub {
    if (!RealtimeHub.instance) {
      RealtimeHub.instance = new RealtimeHub();
    }
    return RealtimeHub.instance;
  }

  public init(server: any) {
    this.wss = new WebSocketServer({ server, path: '/ws/telemetry' });

    this.wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
      const url = new URL(req.url || '', `http://${req.headers.host}`);
      const userId = url.searchParams.get('user_id') || 'anonymous';
      const circleId = url.searchParams.get('circle_id') || '';

      const clientInfo: ConnectedClient = { ws, userId, circleId };
      this.clients.set(ws, clientInfo);

      console.log(`[RealtimeHub] Client connected: user=${userId}, circle=${circleId} (Total: ${this.clients.size})`);

      // Acknowledge connection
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
        console.log(`[RealtimeHub] Client disconnected: user=${userId} (Remaining: ${this.clients.size})`);
      });

      ws.on('error', (err) => {
        console.error(`[RealtimeHub] Client error (user=${userId}):`, err);
        this.clients.delete(ws);
      });
    });
  }

  private async handleClientMessage(ws: WebSocket, client: ConnectedClient, payload: any) {
    // Round-trip latency ACK
    if (payload.type === 'ping' || payload.type === 'LOCATION_PING' || payload.latitude !== undefined) {
      ws.send(
        JSON.stringify({
          type: 'ack',
          server_time: Date.now(),
        })
      );
    }

    // Process Location Ping
    if (payload.type === 'LOCATION_PING' || (payload.latitude && payload.longitude)) {
      const circleId = payload.circleId || client.circleId;
      const userId = payload.userId || client.userId;
      const lat = Number(payload.latitude);
      const lng = Number(payload.longitude);
      const speed = Number(payload.speed || 0);
      const battery = payload.battery ? Number(payload.battery.level !== undefined ? payload.battery.level * 100 : payload.battery) : 100;
      const motionState = payload.motionState || (speed > 5 ? 'AUTOMOTIVE' : speed > 0.5 ? 'WALKING' : 'STATIONARY');

      // Update client circleId if provided
      if (circleId && circleId !== client.circleId) {
        client.circleId = circleId;
      }

      // Check if user has ghost mode enabled
      let isGhost = false;
      let ghostRadiusMeters = 1000;
      const memberRecord = await prisma.circleMember.findFirst({
        where: { circleId, userId },
      });

      if (memberRecord) {
        isGhost = memberRecord.ghostMode;
        ghostRadiusMeters = memberRecord.ghostDiameterMeters;

        // Update member's status and last seen
        await prisma.circleMember.update({
          where: { id: memberRecord.id },
          data: {
            batteryPct: Math.round(battery),
            statusText: speed > 5 ? `Driving · ${Math.round(speed * 3.6)} km/h` : 'Active now',
            lastSeen: new Date(),
          },
        });
      }

      // Save location ping to DB
      if (circleId && userId && userId !== 'anonymous') {
        try {
          await prisma.locationPing.create({
            data: {
              userId,
              circleId,
              latitude: lat,
              longitude: lng,
              speedMps: speed,
              accuracy: Number(payload.accuracy || 5),
              motionState,
              batteryPct: Math.round(battery),
            },
          });
        } catch (dbErr) {
          // Ignore DB save failure if circle doesn't exist yet
        }
      }

      // Fetch circle safe zones to check geofence breaches
      if (circleId) {
        const zones = await prisma.geofence.findMany({
          where: { circleId, isActive: true },
        });

        for (const zone of zones) {
          const dist = getDistanceMeters(lat, lng, zone.latitude, zone.longitude);
          if (dist <= zone.radiusMeters) {
            // User inside zone! Broadcast entry/at-zone notification
            this.broadcastToCircle(circleId, {
              type: 'ZONE_PRESENCE',
              userId,
              zoneId: zone.id,
              zoneName: zone.name,
              color: zone.color,
              timestamp: Date.now(),
            });
          }
        }
      }

      // Broadcast live location to other members of the same circle
      this.broadcastToCircle(
        circleId,
        {
          type: 'MEMBER_LOCATION_UPDATE',
          userId,
          circleId,
          latitude: lat,
          longitude: lng,
          speed,
          statusText: speed > 5 ? `Driving · ${Math.round(speed * 3.6)} km/h` : 'Active now',
          battery: Math.round(battery),
          isGhost,
          ghostRadiusMeters,
          timestamp: Date.now(),
        },
        ws // Exclude sender
      );
    }

    // Emergency SOS Trigger
    if (payload.type === 'SOS_TRIGGER') {
      const circleId = payload.circleId || client.circleId;
      const userId = payload.userId || client.userId;

      console.warn(`[RealtimeHub] !!! SOS TRIGGERED by user ${userId} in circle ${circleId} !!!`);

      // Broadcast SOS immediately to ALL circle members
      this.broadcastToCircle(circleId, {
        type: 'SOS_ALERT',
        userId,
        circleId,
        latitude: payload.latitude,
        longitude: payload.longitude,
        timestamp: Date.now(),
      });
    }

    // Emergency SOS Cancel
    if (payload.type === 'SOS_CANCEL') {
      const circleId = payload.circleId || client.circleId;
      const userId = payload.userId || client.userId;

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
