import express, { Request, Response } from 'express';
import http from 'http';
import cors from 'cors';
import dotenv from 'dotenv';
import { v4 as uuidv4 } from 'uuid';
import { RealtimeHub, getDistanceMeters } from './ws/hub';
import * as authService from './services/authService';
import * as circleService from './services/circleService';
import * as geofenceService from './services/geofenceService';
import { prisma } from './db';
import { seedDatabase } from './seed';

dotenv.config();

const app = express();
const server = http.createServer(app);
const port = Number(process.env.PORT || 8080);

app.use(cors());
// Parse raw binary payload specifically for 32-byte anti-tamper last-gasp endpoint
app.use('/api/v1/tamper/last-gasp', express.raw({ type: 'application/octet-stream', limit: '1kb' }));
app.use(express.json({ limit: '10mb' }));

// Initialize Realtime WebSocket Telemetry + Signaling Hub
const realtimeHub = RealtimeHub.getInstance();
realtimeHub.init(server);

// CRC16-CCITT helper matching AntiTamperManager.ts and Go backend
function computeCRC16(data: Buffer): number {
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

const EVASION_EVENT_NAMES: Record<number, { code: string; label: string }> = {
  0: { code: 'AIRPLANE_MODE_ON', label: 'Airplane Mode Toggled' },
  1: { code: 'CELLULAR_DATA_OFF', label: 'Cellular Data Disabled' },
  2: { code: 'LOCATION_PERM_REVOKED', label: 'Location Permission Revoked' },
  3: { code: 'SYSTEM_SHUTDOWN', label: 'System Shutdown Initiated' },
  4: { code: 'FORCE_STOPPED', label: 'App Force Stopped' },
  5: { code: 'BATTERY_DEPLETED', label: 'Battery Critically Depleted' },
  6: { code: 'WIFI_DISCONNECTED', label: 'Wi-Fi Disconnected' },
};

function bytesToUuid(bytes: Buffer): string {
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

// Health Check
app.get('/healthz', (req: Request, res: Response) => {
  res.json({
    status: 'UP',
    service: 'SafeFamily Unified Backend',
    version: '1.1.0',
    timestamp: Date.now(),
  });
});

// ==========================================
// 1. AUTH & USER PROFILE ROUTES
// ==========================================

app.post('/api/v1/auth/login-or-register', async (req: Request, res: Response) => {
  try {
    const { userId, name, phone, email, role, birthday, avatarColor, avatarUrl } = req.body;
    if (!name) {
      return res.status(400).json({ error: 'Name is required' });
    }

    const user = await authService.loginOrRegister({
      userId,
      name,
      phone,
      email,
      role,
      birthday,
      avatarColor,
      avatarUrl,
    });

    res.json({ success: true, user });
  } catch (err: any) {
    console.error('Auth error:', err);
    res.status(500).json({ error: err.message || 'Internal server error' });
  }
});

app.get('/api/v1/user/:userId/profile', async (req: Request, res: Response) => {
  try {
    const { userId } = req.params;
    const user = await authService.getUserProfile(userId);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json({ success: true, user });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/v1/user/:userId/profile', async (req: Request, res: Response) => {
  try {
    const { userId } = req.params;
    const user = await authService.updateUserProfile(userId, req.body || {});
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json({ success: true, user });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 2. CIRCLES & MEMBERSHIP ROUTES
// ==========================================

app.post('/api/v1/circles', async (req: Request, res: Response) => {
  try {
    const { name, userId, role } = req.body;
    if (!name || !userId) {
      return res.status(400).json({ error: 'name and userId are required' });
    }

    // Ensure user exists before creating circle (prevents FK failures on anonymous devices)
    const existing = await prisma.user.findUnique({ where: { id: userId } });
    if (!existing) {
      await prisma.user.create({
        data: {
          id: userId,
          name: req.body.userName || 'Member',
          role: role || 'Mom',
          initial: (req.body.userName || 'M').charAt(0).toUpperCase(),
        },
      });
    }

    const circle = await circleService.createCircle(name, userId, role);
    res.json({ success: true, circle });
  } catch (err: any) {
    console.error('Create circle error:', err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/v1/circles/join', async (req: Request, res: Response) => {
  try {
    const { inviteCode, userId, role, userName } = req.body;
    if (!inviteCode || !userId) {
      return res.status(400).json({ error: 'inviteCode and userId are required' });
    }

    const existing = await prisma.user.findUnique({ where: { id: userId } });
    if (!existing) {
      await prisma.user.create({
        data: {
          id: userId,
          name: userName || 'Member',
          role: role || 'Son',
          initial: (userName || 'M').charAt(0).toUpperCase(),
        },
      });
    }

    const result = await circleService.joinCircleByCode(inviteCode, userId, role);
    res.json({ success: true, ...result });
  } catch (err: any) {
    console.error('Join circle error:', err);
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/v1/user/:userId/circles', async (req: Request, res: Response) => {
  try {
    const { userId } = req.params;
    const circles = await circleService.getUserCircles(userId);
    res.json({ success: true, circles });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/v1/circles/:circleId', async (req: Request, res: Response) => {
  try {
    const { circleId } = req.params;
    const circle = await circleService.getCircleDetails(circleId);
    if (!circle) {
      return res.status(404).json({ error: 'Circle not found' });
    }
    res.json({ success: true, circle });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/v1/circles/:circleId', async (req: Request, res: Response) => {
  try {
    const { circleId } = req.params;
    const { name } = req.body;
    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: 'Circle name is required' });
    }
    const circle = await circleService.updateCircleName(circleId, String(name));
    realtimeHub.broadcastToCircle(circleId, {
      type: 'CIRCLE_UPDATED',
      circleId,
      circle,
      timestamp: Date.now(),
    });
    res.json({ success: true, circle });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/v1/circles/:circleId', async (req: Request, res: Response) => {
  try {
    const { circleId } = req.params;
    const userId = (req.query.userId as string) || req.body?.userId;
    const result = await circleService.deleteOrLeaveCircle(circleId, userId);
    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(404).json({ error: err.message });
  }
});

app.put('/api/v1/circles/:circleId/members/:userId/ghost-mode', async (req: Request, res: Response) => {
  try {
    const { circleId, userId } = req.params;
    const { ghostMode, ghostDiameterMeters } = req.body;

    const updated = await circleService.updateMemberGhostMode(
      circleId,
      userId,
      Boolean(ghostMode),
      Number(ghostDiameterMeters || 1000)
    );

    res.json({ success: true, member: updated });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 3. TELEMETRY & LIVE LOCATIONS ROUTES
// ==========================================

app.post('/api/v1/telemetry/ping', async (req: Request, res: Response) => {
  try {
    const packet = await realtimeHub.processLocationPing(req.body || {});
    if (!packet) {
      return res.status(400).json({ error: 'Valid latitude and longitude are required' });
    }
    res.json({ success: true, acknowledged: true, location: packet, server_time: Date.now() });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/v1/circles/:circleId/locations/batch', async (req: Request, res: Response) => {
  try {
    const { circleId } = req.params;
    const pings = Array.isArray(req.body?.pings) ? req.body.pings : [];
    let processed = 0;

    for (const p of pings) {
      const result = await realtimeHub.processLocationPing({ ...p, circleId });
      if (result) processed += 1;
    }

    res.json({ success: true, processed, server_time: Date.now() });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/v1/circles/:circleId/locations', async (req: Request, res: Response) => {
  try {
    const { circleId } = req.params;
    const members = await prisma.circleMember.findMany({
      where: { circleId },
      include: { user: true },
    });

    const locations = await Promise.all(
      members.map(async (m) => {
        const latest = await prisma.locationPing.findFirst({
          where: { circleId, userId: m.userId },
          orderBy: { recordedAt: 'desc' },
        });
        if (!latest) return null;
        return {
          userId: m.userId,
          userName: m.user.name,
          role: m.role,
          avatarColor: m.user.avatarColor,
          avatarUrl: m.user.avatarUrl,
          avatarInitial: m.user.initial,
          statusText: m.statusText,
          ghostMode: m.ghostMode,
          ghostDiameterMeters: m.ghostDiameterMeters,
          latitude: latest.latitude,
          longitude: latest.longitude,
          altitude: latest.altitude,
          accuracy: latest.accuracy,
          speedMps: latest.speedMps,
          heading: latest.heading,
          motionState: latest.motionState,
          batteryPct: latest.batteryPct ?? m.batteryPct,
          recordedAt: latest.recordedAt.getTime(),
        };
      })
    );

    res.json({ success: true, locations: locations.filter(Boolean) });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/v1/users/:userId/locations', async (req: Request, res: Response) => {
  try {
    const { userId } = req.params;
    const limit = Math.min(500, Number(req.query.limit || 100));
    const locations = await prisma.locationPing.findMany({
      where: { userId },
      orderBy: { recordedAt: 'desc' },
      take: limit,
    });
    res.json({ success: true, locations });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 4. GEOFENCES & PLACES ROUTES
// ==========================================

app.get('/api/v1/circles/:circleId/geofences', async (req: Request, res: Response) => {
  try {
    const { circleId } = req.params;
    const geofences = await geofenceService.getCircleGeofences(circleId);
    res.json({ success: true, geofences });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/v1/circles/:circleId/geofences', async (req: Request, res: Response) => {
  try {
    const { circleId } = req.params;
    const { name, latitude, longitude, radiusMeters, color, type, icon, notifyOnEntry, notifyOnExit } = req.body;

    if (!name || latitude === undefined || longitude === undefined) {
      return res.status(400).json({ error: 'name, latitude, and longitude are required' });
    }

    const zone = await geofenceService.createGeofence(
      circleId,
      name,
      Number(latitude),
      Number(longitude),
      Number(radiusMeters || 150),
      color || (type === 'DANGER' ? '#EF4444' : '#2F5FD0'),
      type || 'SAFE',
      icon,
      notifyOnEntry !== undefined ? Boolean(notifyOnEntry) : true,
      notifyOnExit !== undefined ? Boolean(notifyOnExit) : true
    );

    realtimeHub.broadcastToCircle(circleId, {
      type: 'GEOFENCE_UPDATED',
      action: 'created',
      circleId,
      geofence: zone,
      timestamp: Date.now(),
    });

    res.json({ success: true, geofence: zone });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/v1/geofences/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const zone = await geofenceService.updateGeofence(id, req.body);
    realtimeHub.broadcastToCircle(zone.circleId, {
      type: 'GEOFENCE_UPDATED',
      action: 'updated',
      circleId: zone.circleId,
      geofence: zone,
      timestamp: Date.now(),
    });
    res.json({ success: true, geofence: zone });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/v1/geofences/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const deleted = await geofenceService.deleteGeofence(id);
    realtimeHub.broadcastToCircle(deleted.circleId, {
      type: 'GEOFENCE_UPDATED',
      action: 'deleted',
      circleId: deleted.circleId,
      geofenceId: id,
      timestamp: Date.now(),
    });
    res.json({ success: true, message: 'Geofence deleted' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 5. TIMELINE & TRIPS ROUTES
// ==========================================

app.post('/api/v1/circles/:circleId/timeline', async (req: Request, res: Response) => {
  try {
    const { circleId } = req.params;
    const { userId, eventType, title, locationName, startTime, distanceKm, topSpeedKmh, safetyScore } = req.body;
    if (!userId || !eventType || !title) {
      return res.status(400).json({ error: 'userId, eventType, and title are required' });
    }
    const event = await prisma.timelineEvent.create({
      data: {
        circleId,
        userId,
        eventType,
        title,
        locationName: locationName || null,
        startTime: startTime ? new Date(startTime) : new Date(),
        distanceKm: distanceKm ? Number(distanceKm) : 0,
        topSpeedKmh: topSpeedKmh ? Number(topSpeedKmh) : 0,
        safetyScore: safetyScore !== undefined ? Number(safetyScore) : 100,
      },
    });
    res.json({ success: true, event });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/v1/circles/:circleId/timeline', async (req: Request, res: Response) => {
  try {
    const { circleId } = req.params;
    const events = await prisma.timelineEvent.findMany({
      where: { circleId },
      orderBy: { startTime: 'desc' },
      take: 50,
      include: { user: true },
    });
    res.json({ success: true, timeline: events });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/v1/users/:userId/timeline', async (req: Request, res: Response) => {
  try {
    const { userId } = req.params;
    const events = await prisma.timelineEvent.findMany({
      where: { userId },
      orderBy: { startTime: 'desc' },
      take: 50,
    });
    res.json({ success: true, timeline: events });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 6. ALERTS & NOTIFICATIONS ROUTES
// ==========================================

app.get('/api/v1/circles/:circleId/alerts', async (req: Request, res: Response) => {
  try {
    const { circleId } = req.params;
    const rows = await prisma.alertEvent.findMany({
      where: { circleId, dismissed: false },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: { user: true },
    });
    const alerts = rows.map((a) => ({
      ...a,
      userName: a.userName || a.user?.name || '',
      timestamp: a.createdAt.getTime(),
    }));
    res.json({ success: true, alerts });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/v1/circles/:circleId/alerts', async (req: Request, res: Response) => {
  try {
    const { circleId } = req.params;
    const { userId, userName, type, title, subtitle, actionLabel, iconBg, iconStroke } = req.body;

    // Ensure userId references an existing user or set null to avoid FK error
    let safeUserId: string | null = userId || null;
    if (safeUserId) {
      const exists = await prisma.user.findUnique({ where: { id: safeUserId } });
      if (!exists) safeUserId = null;
    }

    const savedAlert = await prisma.alertEvent.create({
      data: {
        circleId,
        userId: safeUserId,
        userName: userName || null,
        type: type || 'arrival',
        title: title || 'Alert',
        subtitle: subtitle || '',
        actionLabel: actionLabel || null,
        iconBg: iconBg || '#E3EBFC',
        iconStroke: iconStroke || '#2F5FD0',
      },
    });

    const normalized = {
      ...savedAlert,
      userName: savedAlert.userName || '',
      timestamp: savedAlert.createdAt.getTime(),
    };

    realtimeHub.broadcastToCircle(circleId, {
      type: 'ALERT_BROADCAST',
      circleId,
      alert: normalized,
      timestamp: Date.now(),
    });

    res.json({ success: true, alert: normalized });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/v1/circles/:circleId/alerts/:alertId', async (req: Request, res: Response) => {
  try {
    const { circleId, alertId } = req.params;
    await prisma.alertEvent.updateMany({
      where: { id: alertId, circleId },
      data: { dismissed: true },
    });
    realtimeHub.broadcastToCircle(circleId, {
      type: 'ALERT_DISMISSED',
      circleId,
      alertId,
      timestamp: Date.now(),
    });
    res.json({ success: true, alertId });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 7. CHAT & MESSAGING ROUTES
// ==========================================

app.get('/api/v1/circles/:circleId/messages', async (req: Request, res: Response) => {
  try {
    const { circleId } = req.params;
    const threadId = req.query.threadId as string | undefined;
    const rows = await prisma.chatMessage.findMany({
      where: threadId ? { circleId, threadId } : { circleId },
      orderBy: { createdAt: 'asc' },
      take: 200,
      include: { sender: true },
    });
    const messages = rows.map((m) => ({
      ...m,
      avatarColor: m.avatarColor || m.sender?.avatarColor || '#2F5FD0',
      avatarInitial: m.avatarInitial || m.sender?.initial || (m.senderName || 'M').charAt(0).toUpperCase(),
      timestamp: m.createdAt.getTime(),
    }));
    res.json({ success: true, messages });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/v1/circles/:circleId/messages', async (req: Request, res: Response) => {
  try {
    const { circleId } = req.params;
    const {
      senderId,
      senderName,
      senderRole,
      text,
      imageUrl,
      threadId,
      recipientId,
      avatarColor,
      avatarInitial,
    } = req.body;

    if (!senderId || (!text && !imageUrl)) {
      return res.status(400).json({ error: 'senderId and text or imageUrl are required' });
    }

    // Ensure sender user exists (prevents FK crash for new anonymous users)
    const senderExists = await prisma.user.findUnique({ where: { id: senderId } });
    if (!senderExists) {
      await prisma.user.create({
        data: {
          id: senderId,
          name: senderName || 'Member',
          role: senderRole || 'Member',
          avatarColor: avatarColor || '#2F5FD0',
          initial: avatarInitial || (senderName || 'M').charAt(0).toUpperCase(),
        },
      });
    }

    const message = await prisma.chatMessage.create({
      data: {
        circleId,
        senderId,
        senderName: senderName || 'Member',
        senderRole: senderRole || 'Member',
        threadId: threadId || 'group',
        recipientId: recipientId || null,
        avatarColor: avatarColor || '#2F5FD0',
        avatarInitial: avatarInitial || (senderName || 'M').charAt(0).toUpperCase(),
        text: (text || (imageUrl ? '📷 Photo' : '')).trim(),
        imageUrl: imageUrl || null,
      },
    });

    const normalized = {
      ...message,
      timestamp: message.createdAt.getTime(),
    };

    realtimeHub.broadcastToCircle(circleId, {
      type: 'CHAT_MESSAGE',
      circleId,
      message: normalized,
      timestamp: Date.now(),
    });

    res.json({ success: true, message: normalized });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/v1/circles/:circleId/messages', async (req: Request, res: Response) => {
  try {
    const { circleId } = req.params;
    const threadId = req.query.threadId as string | undefined;
    const result = await prisma.chatMessage.deleteMany({
      where: threadId ? { circleId, threadId } : { circleId },
    });
    res.json({ success: true, deletedCount: result.count });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 8. DRIVING TRIPS & TELEMETRY ROUTES
// ==========================================

app.get('/api/v1/circles/:circleId/trips', async (req: Request, res: Response) => {
  try {
    const { circleId } = req.params;
    const trips = await prisma.drivingTrip.findMany({
      where: { circleId },
      orderBy: { startTime: 'desc' },
      take: 50,
    });
    res.json({ success: true, trips });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/v1/users/:userId/trips', async (req: Request, res: Response) => {
  try {
    const { userId } = req.params;
    const trips = await prisma.drivingTrip.findMany({
      where: { userId },
      orderBy: { startTime: 'desc' },
      take: 30,
    });
    res.json({ success: true, trips });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/v1/circles/:circleId/trips', async (req: Request, res: Response) => {
  try {
    const { circleId } = req.params;
    const {
      userId,
      title,
      startTime,
      endTime,
      durationMin,
      distanceKm,
      topSpeedKmh,
      avgSpeedKmh,
      hardBraking,
      rapidAccel,
      phoneUsageMin,
      safetyScore,
    } = req.body;

    if (!userId) {
      return res.status(400).json({ error: 'userId is required' });
    }

    const trip = await prisma.drivingTrip.create({
      data: {
        circleId,
        userId,
        title: title || 'Driving Trip',
        startTime: startTime ? new Date(startTime) : new Date(),
        endTime: endTime ? new Date(endTime) : new Date(),
        durationMin: Number(durationMin || 0),
        distanceKm: Number(distanceKm || 0),
        topSpeedKmh: Number(topSpeedKmh || 0),
        avgSpeedKmh: Number(avgSpeedKmh || 0),
        hardBraking: Number(hardBraking || 0),
        rapidAccel: Number(rapidAccel || 0),
        phoneUsageMin: Number(phoneUsageMin || 0),
        safetyScore: Number(safetyScore || 100),
      },
    });

    res.json({ success: true, trip });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 9. EMERGENCIES, SOS & VOICE OVERRIDE ROUTES
// ==========================================

app.get('/api/v1/circles/:circleId/emergencies', async (req: Request, res: Response) => {
  try {
    const { circleId } = req.params;
    const emergencies = await prisma.emergencyEvent.findMany({
      where: { circleId },
      orderBy: { triggeredAt: 'desc' },
      take: 30,
      include: { user: true },
    });
    res.json({ success: true, emergencies });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/v1/circles/:circleId/emergencies', async (req: Request, res: Response) => {
  try {
    const { circleId } = req.params;
    const { userId, emergencyType, latitude, longitude, audioStreamSessionId } = req.body;
    if (!userId) {
      return res.status(400).json({ error: 'userId is required' });
    }

    const exists = await prisma.user.findUnique({ where: { id: userId } });
    if (!exists) {
      await prisma.user.create({
        data: { id: userId, name: 'Member', role: 'Member', initial: 'M' },
      });
    }

    const emergency = await prisma.emergencyEvent.create({
      data: {
        circleId,
        userId,
        emergencyType: emergencyType || 'SOS',
        status: 'TRIGGERED',
        latitude: Number(latitude || 0),
        longitude: Number(longitude || 0),
        audioStreamSessionId: audioStreamSessionId || `rtc_${uuidv4().slice(0, 8)}`,
      },
    });

    realtimeHub.broadcastToCircle(circleId, {
      type: 'SOS_ALERT',
      eventId: emergency.id,
      userId,
      circleId,
      emergencyType: emergency.emergencyType,
      latitude: emergency.latitude,
      longitude: emergency.longitude,
      audioStreamSessionId: emergency.audioStreamSessionId,
      timestamp: Date.now(),
    });

    res.status(201).json({ success: true, emergency });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/v1/circles/:circleId/emergencies/cancel', async (req: Request, res: Response) => {
  try {
    const { circleId } = req.params;
    const { userId, emergencyId } = req.body;
    const where: any = { circleId, status: 'TRIGGERED' };
    if (emergencyId) where.id = emergencyId;
    else if (userId) where.userId = userId;

    const updated = await prisma.emergencyEvent.updateMany({
      where,
      data: { status: 'RESOLVED', resolvedAt: new Date() },
    });

    realtimeHub.broadcastToCircle(circleId, {
      type: 'SOS_RESOLVED',
      circleId,
      userId: userId || null,
      emergencyId: emergencyId || null,
      timestamp: Date.now(),
    });

    res.json({ success: true, resolvedCount: updated.count });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/v1/emergency/force-override', async (req: Request, res: Response) => {
  try {
    const {
      requester_user_id,
      target_device_id,
      circle_id,
      enable_speakerphone = true,
      max_volume = true,
      phrase,
    } = req.body || {};

    const sessionId = uuidv4();
    if (circle_id) {
      realtimeHub.broadcastToCircle(circle_id, {
        type: 'VOICE_OVERRIDE',
        session_id: sessionId,
        requester_user_id,
        target_device_id,
        enable_speakerphone: Boolean(enable_speakerphone),
        max_volume: Boolean(max_volume),
        phrase: phrase || null,
        timestamp: Date.now(),
      });
    }

    res.json({
      success: true,
      status: 'DISPATCHED',
      session_id: sessionId,
      timestamp: Date.now(),
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 10. ANTI-TAMPER 32-BYTE LAST-GASP ROUTE
// ==========================================

app.post('/api/v1/tamper/last-gasp', async (req: Request, res: Response) => {
  try {
    let deviceId = (req.headers['x-device-id'] as string) || 'unknown';
    let circleId = 'circle-family-1';
    let eventCode = 0;
    let batteryPct = 0;
    let latitude = 0;
    let longitude = 0;
    let rawHex: string | null = null;
    let timestampMs = Date.now();

    if (Buffer.isBuffer(req.body) && req.body.length === 32) {
      const raw = req.body;
      rawHex = raw.toString('hex');
      const computedCrc = computeCRC16(raw.subarray(0, 30));
      const packetCrc = raw.readUInt16BE(30);
      if (computedCrc !== packetCrc) {
        return res.status(400).json({
          error: `CRC16 mismatch: computed 0x${computedCrc.toString(16)}, got 0x${packetCrc.toString(16)}`,
        });
      }
      deviceId = bytesToUuid(raw.subarray(0, 16));
      timestampMs = raw.readUInt32BE(16) * 1000;
      latitude = Number(raw.readFloatBE(20).toFixed(6));
      longitude = Number(raw.readFloatBE(24).toFixed(6));
      batteryPct = raw.readUInt8(28);
      eventCode = raw.readUInt8(29);
    } else if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
      deviceId = req.body.device_id || req.body.userId || deviceId;
      circleId = req.body.circle_id || req.body.circleId || circleId;
      eventCode = Number(req.body.event_type ?? 0);
      batteryPct = Number(req.body.last_battery_pct ?? 0);
      latitude = Number(req.body.last_known_latitude ?? 0);
      longitude = Number(req.body.last_known_longitude ?? 0);
      timestampMs = Number(req.body.timestamp_epoch_ms ?? Date.now());
    } else {
      return res.status(400).json({ error: 'Expected 32-byte binary payload or JSON tamper packet' });
    }

    const evInfo = EVASION_EVENT_NAMES[eventCode] || { code: 'UNKNOWN_TAMPER', label: 'Connection Tamper' };

    // Resolve circleId from membership if header/binary didn't specify one
    const member = await prisma.circleMember.findFirst({
      where: { userId: deviceId },
    });
    if (member) {
      circleId = member.circleId;
      await prisma.circleMember.update({
        where: { id: member.id },
        data: {
          statusText: evInfo.label,
          batteryPct: Math.max(0, Math.min(100, Math.round(batteryPct))),
          lastSeen: new Date(),
        },
      });
    }

    const circleExists = await prisma.circle.findUnique({ where: { id: circleId } });
    if (circleExists) {
      await prisma.tamperEvent.create({
        data: {
          circleId,
          userId: deviceId,
          eventType: evInfo.code,
          eventCode,
          batteryPct: Math.max(0, Math.min(100, Math.round(batteryPct))),
          latitude,
          longitude,
          rawHex,
        },
      });

      const alert = await prisma.alertEvent.create({
        data: {
          circleId,
          userId: member ? deviceId : null,
          type: eventCode === 0 ? 'airplane' : eventCode === 5 ? 'battery' : 'danger',
          title: `Tamper Alert: ${evInfo.label}`,
          subtitle: `Last known ${latitude.toFixed(4)}, ${longitude.toFixed(4)} · Battery ${batteryPct}%`,
          actionLabel: 'Call Member',
          iconBg: '#FEE2E2',
          iconStroke: '#EF4444',
        },
      });

      const normalizedAlert = { ...alert, timestamp: alert.createdAt.getTime() };
      realtimeHub.broadcastToCircle(circleId, {
        type: 'TAMPER_ALERT',
        deviceId,
        circleId,
        eventCode,
        eventType: evInfo.code,
        batteryPct,
        latitude,
        longitude,
        timestamp: timestampMs,
      });
      realtimeHub.broadcastToCircle(circleId, {
        type: 'ALERT_BROADCAST',
        circleId,
        alert: normalizedAlert,
        timestamp: Date.now(),
      });
    }

    res.json({
      success: true,
      acknowledged: true,
      device_id: deviceId,
      circle_id: circleId,
      dashboard_status_code: evInfo.code,
      battery_pct: batteryPct,
      latitude,
      longitude,
      server_time: Date.now(),
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 11. PAIRED DEVICES ROUTES
// ==========================================

app.get('/api/v1/circles/:circleId/devices', async (req: Request, res: Response) => {
  try {
    const { circleId } = req.params;
    const devices = await prisma.circleDevice.findMany({
      where: { circleId },
      orderBy: { createdAt: 'asc' },
    });
    res.json({ success: true, devices });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/v1/circles/:circleId/devices', async (req: Request, res: Response) => {
  try {
    const { circleId } = req.params;
    const { name, type, assignedTo, battery, status, lastSync } = req.body;
    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: 'Device name is required' });
    }
    const device = await prisma.circleDevice.create({
      data: {
        circleId,
        name: String(name).trim(),
        type: type || 'TRACKER',
        assignedTo: assignedTo || 'Family',
        battery: battery !== undefined ? Number(battery) : 100,
        status: status || 'ONLINE',
        lastSync: lastSync || 'Paired just now',
      },
    });
    res.status(201).json({ success: true, device });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/v1/circles/:circleId/devices/:deviceId/ping', async (req: Request, res: Response) => {
  try {
    const { circleId, deviceId } = req.params;
    const device = await prisma.circleDevice.update({
      where: { id: deviceId },
      data: { lastSync: 'Pinged just now', status: 'ONLINE' },
    });
    realtimeHub.broadcastToCircle(circleId, {
      type: 'DEVICE_PING',
      circleId,
      deviceId,
      deviceName: device.name,
      timestamp: Date.now(),
    });
    res.json({ success: true, device, message: 'Loud ping dispatched' });
  } catch (err: any) {
    res.status(404).json({ error: err.message });
  }
});

app.delete('/api/v1/circles/:circleId/devices/:deviceId', async (req: Request, res: Response) => {
  try {
    const { deviceId } = req.params;
    await prisma.circleDevice.delete({ where: { id: deviceId } });
    res.json({ success: true, message: 'Device unpaired' });
  } catch (err: any) {
    res.status(404).json({ error: err.message });
  }
});

// ==========================================
// 12. ALL-IN-ONE FAMILY HUB STATE ROUTES
// ==========================================

app.get('/api/v1/circles/:circleId/hub', async (req: Request, res: Response) => {
  try {
    const { circleId } = req.params;
    const row = await prisma.circleHubState.findUnique({ where: { circleId } });
    if (!row) {
      return res.json({ success: true, hub: null, updatedAt: null });
    }
    res.json({
      success: true,
      hub: JSON.parse(row.dataJson),
      updatedAt: row.updatedAt.getTime(),
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/v1/circles/:circleId/hub', async (req: Request, res: Response) => {
  try {
    const { circleId } = req.params;
    const hubData = req.body?.hub ?? req.body;
    if (!hubData || typeof hubData !== 'object') {
      return res.status(400).json({ error: 'Valid hub object is required' });
    }
    const serialized = JSON.stringify(hubData);
    const saved = await prisma.circleHubState.upsert({
      where: { circleId },
      update: { dataJson: serialized },
      create: { circleId, dataJson: serialized },
    });

    realtimeHub.broadcastToCircle(circleId, {
      type: 'HUB_UPDATED',
      circleId,
      hub: hubData,
      updatedAt: saved.updatedAt.getTime(),
      timestamp: Date.now(),
    });

    res.json({ success: true, hub: hubData, updatedAt: saved.updatedAt.getTime() });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 13. WALK-HOME / TRANSIT SAFETY TIMERS
// ==========================================

app.get('/api/v1/circles/:circleId/safety-timers', async (req: Request, res: Response) => {
  try {
    const { circleId } = req.params;
    const timers = await prisma.safetyTimer.findMany({
      where: { circleId },
      orderBy: { startedAt: 'desc' },
      take: 30,
    });
    res.json({ success: true, timers });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/v1/circles/:circleId/safety-timers', async (req: Request, res: Response) => {
  try {
    const { circleId } = req.params;
    const { userId, userName, destinationName, destLat, destLng, durationMin = 20, safePin } = req.body || {};
    if (!userId || !destinationName) {
      return res.status(400).json({ error: 'userId and destinationName are required' });
    }
    const mins = Math.max(1, Math.min(720, Number(durationMin || 20)));
    const expiresAt = new Date(Date.now() + mins * 60 * 1000);
    const timer = await prisma.safetyTimer.create({
      data: {
        circleId,
        userId,
        userName: userName || 'Member',
        destinationName: String(destinationName).trim(),
        destLat: destLat !== undefined ? Number(destLat) : null,
        destLng: destLng !== undefined ? Number(destLng) : null,
        durationMin: mins,
        safePin: safePin ? String(safePin).trim() : null,
        status: 'ACTIVE',
        expiresAt,
      },
    });
    realtimeHub.broadcastToCircle(circleId, {
      type: 'SAFETY_TIMER_UPDATED',
      circleId,
      timer,
      timestamp: Date.now(),
    });
    res.status(201).json({ success: true, timer });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/v1/circles/:circleId/safety-timers/:id/checkin', async (req: Request, res: Response) => {
  try {
    const { circleId, id } = req.params;
    const { pin } = req.body || {};
    const existing = await prisma.safetyTimer.findUnique({ where: { id } });
    if (!existing || existing.circleId !== circleId) {
      return res.status(404).json({ error: 'Safety timer not found' });
    }
    if (existing.safePin && String(pin || '').trim() !== existing.safePin) {
      return res.status(403).json({ error: 'Invalid Safety PIN' });
    }
    const timer = await prisma.safetyTimer.update({
      where: { id },
      data: { status: 'COMPLETED', completedAt: new Date() },
    });
    const alert = await prisma.alertEvent.create({
      data: {
        circleId,
        userName: existing.userName,
        type: 'arrival',
        title: `${existing.userName} arrived safely at ${existing.destinationName}`,
        subtitle: 'Walk-Home Guard check-in verified',
        iconBg: '#DDF1EE',
        iconStroke: '#0F7F72',
      },
    });
    realtimeHub.broadcastToCircle(circleId, { type: 'SAFETY_TIMER_UPDATED', circleId, timer, timestamp: Date.now() });
    realtimeHub.broadcastToCircle(circleId, { type: 'ALERT_BROADCAST', circleId, alert: { ...alert, timestamp: alert.createdAt.getTime() }, timestamp: Date.now() });
    res.json({ success: true, timer });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/v1/circles/:circleId/safety-timers/:id/extend', async (req: Request, res: Response) => {
  try {
    const { circleId, id } = req.params;
    const extra = Math.max(1, Math.min(180, Number(req.body?.extraMinutes || 10)));
    const existing = await prisma.safetyTimer.findUnique({ where: { id } });
    if (!existing || existing.circleId !== circleId) {
      return res.status(404).json({ error: 'Safety timer not found' });
    }
    const base = Math.max(Date.now(), existing.expiresAt.getTime());
    const timer = await prisma.safetyTimer.update({
      where: { id },
      data: {
        expiresAt: new Date(base + extra * 60 * 1000),
        durationMin: existing.durationMin + extra,
        status: 'ACTIVE',
      },
    });
    realtimeHub.broadcastToCircle(circleId, { type: 'SAFETY_TIMER_UPDATED', circleId, timer, timestamp: Date.now() });
    res.json({ success: true, timer });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/v1/circles/:circleId/safety-timers/:id/escalate', async (req: Request, res: Response) => {
  try {
    const { circleId, id } = req.params;
    const existing = await prisma.safetyTimer.findUnique({ where: { id } });
    if (!existing || existing.circleId !== circleId) {
      return res.status(404).json({ error: 'Safety timer not found' });
    }
    const timer = await prisma.safetyTimer.update({
      where: { id },
      data: { status: 'ESCALATED' },
    });
    const alert = await prisma.alertEvent.create({
      data: {
        circleId,
        userName: existing.userName,
        type: 'sos',
        title: `🚨 Walk-Home Timer Alert: ${existing.userName} missed check-in`,
        subtitle: `Expected arrival at ${existing.destinationName} — live GPS unlocked`,
        actionLabel: 'Call Member',
        iconBg: '#FEE2E2',
        iconStroke: '#EF4444',
      },
    });
    realtimeHub.broadcastToCircle(circleId, { type: 'SAFETY_TIMER_ESCALATED', circleId, timer, timestamp: Date.now() });
    realtimeHub.broadcastToCircle(circleId, { type: 'ALERT_BROADCAST', circleId, alert: { ...alert, timestamp: alert.createdAt.getTime() }, timestamp: Date.now() });
    res.json({ success: true, timer });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/v1/circles/:circleId/safety-timers/:id', async (req: Request, res: Response) => {
  try {
    const { circleId, id } = req.params;
    const timer = await prisma.safetyTimer.update({
      where: { id },
      data: { status: 'CANCELLED', completedAt: new Date() },
    });
    realtimeHub.broadcastToCircle(circleId, { type: 'SAFETY_TIMER_UPDATED', circleId, timer, timestamp: Date.now() });
    res.json({ success: true });
  } catch (err: any) {
    res.status(404).json({ error: err.message });
  }
});

// ==========================================
// 14. TEMPORARY GUEST PASSES
// ==========================================

app.get('/api/v1/circles/:circleId/guest-passes', async (req: Request, res: Response) => {
  try {
    const { circleId } = req.params;
    const passes = await prisma.guestPass.findMany({
      where: { circleId, isRevoked: false, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ success: true, passes });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/v1/circles/:circleId/guest-passes', async (req: Request, res: Response) => {
  try {
    const { circleId } = req.params;
    const { createdById, createdByName, guestName, scope = 'LIVE_LOCATION', durationMin = 120 } = req.body || {};
    if (!guestName) {
      return res.status(400).json({ error: 'guestName is required' });
    }
    const mins = Math.max(15, Math.min(1440, Number(durationMin || 120)));
    const token = `GUEST-${uuidv4().slice(0, 6).toUpperCase()}`;
    const pass = await prisma.guestPass.create({
      data: {
        circleId,
        createdById: createdById || 'anonymous',
        createdByName: createdByName || 'Member',
        guestName: String(guestName).trim(),
        token,
        scope,
        durationMin: mins,
        expiresAt: new Date(Date.now() + mins * 60 * 1000),
      },
    });
    res.status(201).json({ success: true, pass, sharePath: `/api/v1/guest/${token}` });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/v1/circles/:circleId/guest-passes/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const pass = await prisma.guestPass.update({
      where: { id },
      data: { isRevoked: true },
    });
    res.json({ success: true, pass });
  } catch (err: any) {
    res.status(404).json({ error: err.message });
  }
});

// Public read-only endpoint — strictly exposes current live pin only, ZERO history/alerts/chat
app.get('/api/v1/guest/:token', async (req: Request, res: Response) => {
  try {
    const { token } = req.params;
    const pass = await prisma.guestPass.findUnique({ where: { token } });
    if (!pass) {
      return res.status(404).json({ error: 'Guest pass not found' });
    }
    if (pass.isRevoked || pass.expiresAt.getTime() <= Date.now()) {
      return res.status(410).json({ error: 'Guest pass expired or revoked' });
    }
    const members = await prisma.circleMember.findMany({
      where: { circleId: pass.circleId },
      include: { user: true },
    });
    const liveLocations = await Promise.all(
      members.map(async (m) => {
        const latest = await prisma.locationPing.findFirst({
          where: { circleId: pass.circleId, userId: m.userId },
          orderBy: { recordedAt: 'desc' },
        });
        if (!latest) return null;
        return {
          name: m.user.name,
          statusText: m.statusText,
          latitude: latest.latitude,
          longitude: latest.longitude,
          updatedAt: latest.recordedAt.getTime(),
        };
      })
    );
    res.json({
      success: true,
      pass: {
        guestName: pass.guestName,
        scope: pass.scope,
        expiresAt: pass.expiresAt.toISOString(),
        sharedBy: pass.createdByName,
      },
      liveLocations: liveLocations.filter(Boolean),
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 15. PROACTIVE ELDERLY CARE CHECK-INS
// ==========================================

app.get('/api/v1/circles/:circleId/elderly-checkins', async (req: Request, res: Response) => {
  try {
    const { circleId } = req.params;
    const checkIns = await prisma.elderlyCheckIn.findMany({
      where: { circleId },
      orderBy: { memberName: 'asc' },
    });
    res.json({ success: true, checkIns });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/v1/circles/:circleId/elderly-checkins', async (req: Request, res: Response) => {
  try {
    const { circleId } = req.params;
    const { id, memberUserId, memberName, enabled = true, cutoffHour = 10, cutoffMinute = 0, graceMinutes = 30, caregiverName } = req.body || {};
    if (!memberName) {
      return res.status(400).json({ error: 'memberName is required' });
    }
    const data = {
      circleId,
      memberUserId: memberUserId || `elder-${String(memberName).toLowerCase().replace(/\s+/g, '-')}`,
      memberName: String(memberName).trim(),
      enabled: Boolean(enabled),
      cutoffHour: Math.max(0, Math.min(23, Number(cutoffHour))),
      cutoffMinute: Math.max(0, Math.min(59, Number(cutoffMinute))),
      graceMinutes: Math.max(5, Math.min(240, Number(graceMinutes))),
      caregiverName: caregiverName || null,
    };
    const checkIn = id
      ? await prisma.elderlyCheckIn.update({ where: { id }, data })
      : await prisma.elderlyCheckIn.create({ data: { ...data, status: 'OK' } });

    realtimeHub.broadcastToCircle(circleId, { type: 'ELDERLY_CHECKIN_UPDATED', circleId, checkIn, timestamp: Date.now() });
    res.status(id ? 200 : 201).json({ success: true, checkIn });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/v1/circles/:circleId/elderly-checkins/:id/checkin', async (req: Request, res: Response) => {
  try {
    const { circleId, id } = req.params;
    const checkIn = await prisma.elderlyCheckIn.update({
      where: { id },
      data: {
        lastCheckInAt: new Date(),
        lastActivitySource: req.body?.source || 'MANUAL_TAP',
        status: 'OK',
      },
    });
    realtimeHub.broadcastToCircle(circleId, { type: 'ELDERLY_CHECKIN_UPDATED', circleId, checkIn, timestamp: Date.now() });
    res.json({ success: true, checkIn });
  } catch (err: any) {
    res.status(404).json({ error: err.message });
  }
});

app.post('/api/v1/circles/:circleId/elderly-checkins/:id/nudge', async (req: Request, res: Response) => {
  try {
    const { circleId, id } = req.params;
    const overdue = Boolean(req.body?.escalateToOverdue);
    const checkIn = await prisma.elderlyCheckIn.update({
      where: { id },
      data: { status: overdue ? 'OVERDUE' : 'NUDGE_SENT' },
    });
    const alert = await prisma.alertEvent.create({
      data: {
        circleId,
        userName: checkIn.memberName,
        type: overdue ? 'danger' : 'arrival',
        title: overdue
          ? `Senior Care Alert: ${checkIn.memberName} missed morning check-in`
          : `Gentle check-in nudge sent to ${checkIn.memberName}`,
        subtitle: overdue ? 'Please call or check on them soon' : 'Waiting for morning OK tap',
        actionLabel: 'Call Member',
        iconBg: overdue ? '#FEE2E2' : '#FFF0C2',
        iconStroke: overdue ? '#EF4444' : '#D97706',
      },
    });
    realtimeHub.broadcastToCircle(circleId, { type: 'ELDERLY_CHECKIN_UPDATED', circleId, checkIn, timestamp: Date.now() });
    realtimeHub.broadcastToCircle(circleId, { type: 'ALERT_BROADCAST', circleId, alert: { ...alert, timestamp: alert.createdAt.getTime() }, timestamp: Date.now() });
    res.json({ success: true, checkIn });
  } catch (err: any) {
    res.status(404).json({ error: err.message });
  }
});

app.delete('/api/v1/circles/:circleId/elderly-checkins/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    await prisma.elderlyCheckIn.delete({ where: { id } });
    res.json({ success: true });
  } catch (err: any) {
    res.status(404).json({ error: err.message });
  }
});

// ==========================================
// 16. AI FAMILY HUB ASSISTANT
// ==========================================

app.get('/api/v1/circles/:circleId/ai/pulse', async (req: Request, res: Response) => {
  try {
    const { circleId } = req.params;
    const [members, timers, checkIns, hazards, trips, hubRow] = await Promise.all([
      prisma.circleMember.findMany({ where: { circleId }, include: { user: true } }),
      prisma.safetyTimer.findMany({ where: { circleId, status: { in: ['ACTIVE', 'ESCALATED'] } } }),
      prisma.elderlyCheckIn.findMany({ where: { circleId, enabled: true } }),
      prisma.safetyHazard.findMany({ where: { circleId, expiresAt: { gt: new Date() } } }),
      prisma.drivingTrip.findMany({ where: { circleId }, orderBy: { startTime: 'desc' }, take: 3 }),
      prisma.circleHubState.findUnique({ where: { circleId } }),
    ]);

    const highlights: string[] = [];
    const lowBatt = members.filter((m) => m.batteryPct <= 20);
    if (lowBatt.length > 0) {
      highlights.push(`Low battery: ${lowBatt.map((m) => `${m.user.name} (${m.batteryPct}%)`).join(', ')}`);
    }
    if (timers.length > 0) {
      highlights.push(`${timers.length} active Walk-Home Guard timer${timers.length > 1 ? 's' : ''}`);
    }
    const overdueSeniors = checkIns.filter((c) => c.status !== 'OK');
    if (overdueSeniors.length > 0) {
      highlights.push(`Senior check-in needed for ${overdueSeniors.map((c) => c.memberName).join(', ')}`);
    } else if (checkIns.length > 0) {
      highlights.push(`Senior check-ins OK (${checkIns.map((c) => c.memberName).join(', ')})`);
    }
    if (hazards.length > 0) {
      highlights.push(`${hazards.length} local weather/safety advisor${hazards.length > 1 ? 'ies' : 'y'}`);
    }
    if (trips[0]) {
      highlights.push(`Latest drive score: ${trips[0].safetyScore}/100`);
    }

    let pendingTasksCount = 0;
    if (hubRow?.dataJson) {
      try {
        const parsed = JSON.parse(hubRow.dataJson);
        pendingTasksCount = (parsed.tasks || []).filter((t: any) => !t.done).length;
        if (pendingTasksCount > 0) highlights.push(`${pendingTasksCount} pending family task${pendingTasksCount > 1 ? 's' : ''}`);
      } catch {}
    }

    const summary =
      overdueSeniors.length > 0 || timers.some((t) => t.status === 'ESCALATED')
        ? `Heads up: ${highlights.slice(0, 2).join(' · ')}.`
        : `All ${members.length} family members are accounted for — ${highlights.slice(0, 3).join(', ') || 'smooth day ahead'}.`;

    res.json({
      success: true,
      pulse: { summary, highlights, generatedAt: Date.now() },
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/v1/circles/:circleId/ai/parse-text', async (req: Request, res: Response) => {
  try {
    const { text = '' } = req.body || {};
    const lines = String(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const suggestions: Array<{ target: string; item: any; summary: string }> = [];

    for (const line of lines) {
      const moneyMatch = line.match(/\$\s*(\d+(?:\.\d{1,2})?)/);
      if (moneyMatch) {
        const amount = parseFloat(moneyMatch[1]);
        const title = line.replace(moneyMatch[0], '').trim() || 'Scanned Expense';
        const category = /gas|fuel|uber|shell/i.test(line)
          ? 'Transport'
          : /food|grocer|milk|market|pizza|whole foods/i.test(line)
          ? 'Food'
          : /pharm|med|doctor|vitamin/i.test(line)
          ? 'Health'
          : 'Household';
        suggestions.push({
          target: 'budget',
          summary: `Budget: ${title} ($${amount.toFixed(2)} · ${category})`,
          item: { title, amount, type: 'expense', category, date: new Date().toISOString().split('T')[0] },
        });
        continue;
      }

      const timeMatch = line.match(/(\d{1,2}:\d{2}\s*(?:AM|PM)?)/i);
      const dateMatch = line.match(/(\d{4}-\d{2}-\d{2})/);
      const member = /maya/i.test(line) ? 'Maya' : /sam/i.test(line) ? 'Sam' : /sarah/i.test(line) ? 'Sarah' : 'All Family';
      if (timeMatch || dateMatch) {
        suggestions.push({
          target: 'calendar',
          summary: `Calendar: ${line.slice(0, 48)} (${member})`,
          item: {
            title: line.slice(0, 56),
            date: dateMatch ? dateMatch[1] : new Date().toISOString().split('T')[0],
            time: timeMatch ? timeMatch[1].toUpperCase() : '4:00 PM',
            memberName: member,
            color: '#2F5FD0',
          },
        });
        continue;
      }

      suggestions.push({
        target: 'task',
        summary: `Task: ${line.slice(0, 50)} → ${member}`,
        item: { title: line.slice(0, 72), assignedTo: member, dueTime: 'Today', priority: 'normal' },
      });
    }

    res.json({ success: true, engine: 'deterministic-nlp', suggestions });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 17. NEIGHBORHOOD HAZARDS & WEATHER RADAR
// ==========================================

app.get('/api/v1/circles/:circleId/hazards', async (req: Request, res: Response) => {
  try {
    const { circleId } = req.params;
    const hazards = await prisma.safetyHazard.findMany({
      where: { circleId, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });

    const lat = Number(req.query.lat || 28.1882);
    const lng = Number(req.query.lng || 84.0621);
    let weather: any = { temperatureC: 21, windKmh: 8, condition: 'Partly Cloudy', isSevere: false, source: 'Offline Estimate' };

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2500);
      const resp = await fetch(
        `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,wind_speed_10m,weather_code`,
        { signal: controller.signal }
      );
      clearTimeout(timer);
      if (resp.ok) {
        const data: any = await resp.json();
        const code = Number(data?.current?.weather_code ?? 0);
        const condition =
          code >= 95 ? 'Thunderstorm' : code >= 61 ? 'Rain' : code >= 51 ? 'Drizzle' : code >= 45 ? 'Fog' : code >= 1 ? 'Cloudy' : 'Clear';
        weather = {
          temperatureC: Math.round(Number(data?.current?.temperature_2m ?? 21)),
          windKmh: Math.round(Number(data?.current?.wind_speed_10m ?? 6)),
          condition,
          isSevere: code >= 65 || code >= 95,
          source: 'Open-Meteo',
        };
      }
    } catch {}

    res.json({ success: true, hazards, weather });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/v1/circles/:circleId/hazards', async (req: Request, res: Response) => {
  try {
    const { circleId } = req.params;
    const { title, category = 'WEATHER', severity = 'WARNING', latitude, longitude, radiusMeters = 600, description = '', reportedBy = 'Member', durationHours = 6 } = req.body || {};
    if (!title || latitude === undefined || longitude === undefined) {
      return res.status(400).json({ error: 'title, latitude, and longitude are required' });
    }
    const hazard = await prisma.safetyHazard.create({
      data: {
        circleId,
        title: String(title).trim(),
        category,
        severity,
        latitude: Number(latitude),
        longitude: Number(longitude),
        radiusMeters: Math.max(50, Math.min(50000, Number(radiusMeters))),
        description: String(description),
        reportedBy: String(reportedBy),
        expiresAt: new Date(Date.now() + Math.max(1, Number(durationHours)) * 60 * 60 * 1000),
      },
    });

    // Check if any member's latest ping is inside the hazard zone
    const members = await prisma.circleMember.findMany({ where: { circleId }, include: { user: true } });
    const affectedMembers: string[] = [];
    for (const m of members) {
      const latest = await prisma.locationPing.findFirst({ where: { circleId, userId: m.userId }, orderBy: { recordedAt: 'desc' } });
      if (latest && getDistanceMeters(latest.latitude, latest.longitude, hazard.latitude, hazard.longitude) <= hazard.radiusMeters) {
        affectedMembers.push(m.user.name);
      }
    }

    if (affectedMembers.length > 0) {
      const alert = await prisma.alertEvent.create({
        data: {
          circleId,
          type: 'weather',
          title: `⚠️ Hazard Advisory: ${hazard.title}`,
          subtitle: `Near ${affectedMembers.join(', ')} (${hazard.category})`,
          iconBg: '#FEF3C7',
          iconStroke: '#D97706',
        },
      });
      realtimeHub.broadcastToCircle(circleId, { type: 'ALERT_BROADCAST', circleId, alert: { ...alert, timestamp: alert.createdAt.getTime() }, timestamp: Date.now() });
    }

    realtimeHub.broadcastToCircle(circleId, { type: 'HAZARD_UPDATED', action: 'created', circleId, hazard, timestamp: Date.now() });
    res.status(201).json({ success: true, hazard, affectedMembers });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/v1/circles/:circleId/hazards/:id', async (req: Request, res: Response) => {
  try {
    const { circleId, id } = req.params;
    await prisma.safetyHazard.delete({ where: { id } });
    realtimeHub.broadcastToCircle(circleId, { type: 'HAZARD_UPDATED', action: 'deleted', circleId, hazardId: id, timestamp: Date.now() });
    res.json({ success: true });
  } catch (err: any) {
    res.status(404).json({ error: err.message });
  }
});

// ==========================================
// 18. SMART DEVICE HEALTH & FALL TELEMETRY
// ==========================================

app.post('/api/v1/circles/:circleId/devices/:deviceId/telemetry', async (req: Request, res: Response) => {
  try {
    const { circleId, deviceId } = req.params;
    const { battery, healthSummary, fallDetected, obdFaultCode } = req.body || {};
    const updateData: any = { lastSync: 'Telemetry synced just now', status: 'ONLINE' };
    if (battery !== undefined) updateData.battery = Math.max(0, Math.min(100, Math.round(Number(battery))));
    if (healthSummary !== undefined) updateData.healthSummary = String(healthSummary);
    if (fallDetected !== undefined) updateData.fallDetected = Boolean(fallDetected);

    const device = await prisma.circleDevice.update({ where: { id: deviceId }, data: updateData });

    if (fallDetected || obdFaultCode) {
      const title = fallDetected
        ? `🚨 Fall Detected on ${device.name}`
        : `🔧 Vehicle OBD Alert on ${device.name} (${obdFaultCode})`;
      const alert = await prisma.alertEvent.create({
        data: {
          circleId,
          type: fallDetected ? 'sos' : 'danger',
          title,
          subtitle: healthSummary || (fallDetected ? 'Check in immediately' : `Diagnostic fault code ${obdFaultCode}`),
          actionLabel: 'Call Member',
          iconBg: '#FEE2E2',
          iconStroke: '#EF4444',
        },
      });
      realtimeHub.broadcastToCircle(circleId, { type: 'DEVICE_HEALTH_ALERT', circleId, device, obdFaultCode, fallDetected: Boolean(fallDetected), timestamp: Date.now() });
      realtimeHub.broadcastToCircle(circleId, { type: 'ALERT_BROADCAST', circleId, alert: { ...alert, timestamp: alert.createdAt.getTime() }, timestamp: Date.now() });
    }

    res.json({ success: true, device });
  } catch (err: any) {
    res.status(404).json({ error: err.message });
  }
});

// Background Monitors (.unref() so test scripts and graceful shutdowns exit cleanly)
const timerSweep = setInterval(async () => {
  try {
    const expired = await prisma.safetyTimer.findMany({
      where: { status: 'ACTIVE', expiresAt: { lte: new Date() } },
    });
    for (const t of expired) {
      const updated = await prisma.safetyTimer.update({ where: { id: t.id }, data: { status: 'ESCALATED' } });
      const alert = await prisma.alertEvent.create({
        data: {
          circleId: t.circleId,
          userName: t.userName,
          type: 'sos',
          title: `🚨 Walk-Home Timer Expired: ${t.userName}`,
          subtitle: `Missed check-in for ${t.destinationName}`,
          actionLabel: 'Call Member',
          iconBg: '#FEE2E2',
          iconStroke: '#EF4444',
        },
      });
      realtimeHub.broadcastToCircle(t.circleId, { type: 'SAFETY_TIMER_ESCALATED', circleId: t.circleId, timer: updated, timestamp: Date.now() });
      realtimeHub.broadcastToCircle(t.circleId, { type: 'ALERT_BROADCAST', circleId: t.circleId, alert: { ...alert, timestamp: alert.createdAt.getTime() }, timestamp: Date.now() });
    }
  } catch {}
}, 15000);
timerSweep.unref();

const elderlySweep = setInterval(async () => {
  try {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const schedules = await prisma.elderlyCheckIn.findMany({ where: { enabled: true } });
    for (const s of schedules) {
      const checkedToday = s.lastCheckInAt && s.lastCheckInAt.getTime() >= todayStart;
      if (checkedToday) continue;
      const cutoffMs = new Date(now.getFullYear(), now.getMonth(), now.getDate(), s.cutoffHour, s.cutoffMinute).getTime();
      if (now.getTime() > cutoffMs + s.graceMinutes * 60000 && s.status !== 'OVERDUE') {
        const upd = await prisma.elderlyCheckIn.update({ where: { id: s.id }, data: { status: 'OVERDUE' } });
        realtimeHub.broadcastToCircle(s.circleId, { type: 'ELDERLY_CHECKIN_UPDATED', circleId: s.circleId, checkIn: upd, timestamp: Date.now() });
      } else if (now.getTime() > cutoffMs && s.status === 'OK') {
        const upd = await prisma.elderlyCheckIn.update({ where: { id: s.id }, data: { status: 'NUDGE_SENT' } });
        realtimeHub.broadcastToCircle(s.circleId, { type: 'ELDERLY_CHECKIN_UPDATED', circleId: s.circleId, checkIn: upd, timestamp: Date.now() });
      }
    }
  } catch {}
}, 60000);
elderlySweep.unref();

// Start Server
server.listen(port, async () => {
  console.log(`[SafeFamily Server] Running on http://localhost:${port}`);
  console.log(`[SafeFamily Server] WebSocket telemetry at ws://localhost:${port}/ws/telemetry`);
  console.log(`[SafeFamily Server] WebSocket signaling at ws://localhost:${port}/ws/signaling`);

  try {
    await seedDatabase();
  } catch (seedErr) {
    console.error('[SafeFamily Server] Seeding warning:', seedErr);
  }
});
