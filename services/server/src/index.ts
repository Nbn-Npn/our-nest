import express, { Request, Response } from 'express';
import http from 'http';
import cors from 'cors';
import dotenv from 'dotenv';
import { RealtimeHub } from './ws/hub';
import * as authService from './services/authService';
import * as circleService from './services/circleService';
import * as geofenceService from './services/geofenceService';
import { prisma } from './db';
import { seedDatabase } from './seed';

dotenv.config();

const app = express();
const server = http.createServer(app);
const port = process.env.PORT || 8080;

app.use(cors());
app.use(express.json());

// Initialize Realtime WebSocket Telemetry Hub
const realtimeHub = RealtimeHub.getInstance();
realtimeHub.init(server);

// Health Check
app.get('/healthz', (req: Request, res: Response) => {
  res.json({
    status: 'UP',
    service: 'SafeFamily Unified Backend',
    version: '1.0.0',
    timestamp: Date.now(),
  });
});

// ==========================================
// 1. AUTH & USER PROFILE ROUTES
// ==========================================

// Register or Login
app.post('/api/v1/auth/login-or-register', async (req: Request, res: Response) => {
  try {
    const { name, phone, email, role, birthday, avatarColor, avatarUrl } = req.body;
    if (!name) {
      return res.status(400).json({ error: 'Name is required' });
    }

    const user = await authService.loginOrRegister({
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

// Get User Profile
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

// ==========================================
// 2. CIRCLES & MEMBERSHIP ROUTES
// ==========================================

// Create Circle
app.post('/api/v1/circles', async (req: Request, res: Response) => {
  try {
    const { name, userId, role } = req.body;
    if (!name || !userId) {
      return res.status(400).json({ error: 'name and userId are required' });
    }

    const circle = await circleService.createCircle(name, userId, role);
    res.json({ success: true, circle });
  } catch (err: any) {
    console.error('Create circle error:', err);
    res.status(500).json({ error: err.message });
  }
});

// Join Circle by Invite Code
app.post('/api/v1/circles/join', async (req: Request, res: Response) => {
  try {
    const { inviteCode, userId, role } = req.body;
    if (!inviteCode || !userId) {
      return res.status(400).json({ error: 'inviteCode and userId are required' });
    }

    const result = await circleService.joinCircleByCode(inviteCode, userId, role);
    res.json({ success: true, ...result });
  } catch (err: any) {
    console.error('Join circle error:', err);
    res.status(400).json({ error: err.message });
  }
});

// List circles for user
app.get('/api/v1/user/:userId/circles', async (req: Request, res: Response) => {
  try {
    const { userId } = req.params;
    const circles = await circleService.getUserCircles(userId);
    res.json({ success: true, circles });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Get Circle Details & Members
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

// Toggle Ghost Mode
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
// 3. GEOFENCES & PLACES ROUTES
// ==========================================

// Get all places in circle
app.get('/api/v1/circles/:circleId/geofences', async (req: Request, res: Response) => {
  try {
    const { circleId } = req.params;
    const geofences = await geofenceService.getCircleGeofences(circleId);
    res.json({ success: true, geofences });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Add Place
app.post('/api/v1/circles/:circleId/geofences', async (req: Request, res: Response) => {
  try {
    const { circleId } = req.params;
    const { name, latitude, longitude, radiusMeters, color, type } = req.body;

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
      type || 'SAFE'
    );

    res.json({ success: true, geofence: zone });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Update Place
app.put('/api/v1/geofences/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const zone = await geofenceService.updateGeofence(id, req.body);
    res.json({ success: true, geofence: zone });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Delete Place
app.delete('/api/v1/geofences/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    await geofenceService.deleteGeofence(id);
    res.json({ success: true, message: 'Geofence deleted' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 4. TIMELINE & TRIPS ROUTES
// ==========================================

// Log Timeline Event for Circle Member
app.post('/api/v1/circles/:circleId/timeline', async (req: Request, res: Response) => {
  try {
    const { circleId } = req.params;
    const { userId, eventType, title, locationName, startTime, distanceKm, topSpeedKmh } = req.body;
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
      },
    });
    res.json({ success: true, event });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Get Timeline for Circle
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

// Get User's Timeline
app.get('/api/v1/users/:userId/timeline', async (req: Request, res: Response) => {
  try {
    const { userId } = req.params;
    const events = await prisma.timelineEvent.findMany({
      where: { userId },
      orderBy: { startTime: 'desc' },
      take: 20,
    });
    res.json({ success: true, timeline: events });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 5. ALERTS & NOTIFICATIONS ROUTES
// ==========================================

// Get Alerts for Circle
app.get('/api/v1/circles/:circleId/alerts', async (req: Request, res: Response) => {
  try {
    const { circleId } = req.params;
    const alerts = await prisma.alertEvent.findMany({
      where: { circleId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: { user: true },
    });
    res.json({ success: true, alerts });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Broadcast and Save Circle Alert
app.post('/api/v1/circles/:circleId/alerts', async (req: Request, res: Response) => {
  try {
    const { circleId } = req.params;
    const { userId, type, title, subtitle, actionLabel, iconBg, iconStroke } = req.body;

    const savedAlert = await prisma.alertEvent.create({
      data: {
        circleId,
        userId: userId || null,
        type: type || 'arrival',
        title: title || 'Alert',
        subtitle: subtitle || '',
        actionLabel: actionLabel || null,
        iconBg: iconBg || '#E3EBFC',
        iconStroke: iconStroke || '#2F5FD0',
      },
    });

    RealtimeHub.getInstance().broadcastToCircle(circleId, {
      type: 'ALERT_BROADCAST',
      circleId,
      alert: savedAlert,
      timestamp: Date.now(),
    });

    res.json({ success: true, alert: savedAlert });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 6. CHAT & MESSAGING ROUTES
// ==========================================

// Get Circle Messages
app.get('/api/v1/circles/:circleId/messages', async (req: Request, res: Response) => {
  try {
    const { circleId } = req.params;
    const messages = await prisma.chatMessage.findMany({
      where: { circleId },
      orderBy: { createdAt: 'asc' },
      take: 100,
      include: { sender: true },
    });
    res.json({ success: true, messages });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Send Circle Message
app.post('/api/v1/circles/:circleId/messages', async (req: Request, res: Response) => {
  try {
    const { circleId } = req.params;
    const { senderId, senderName, senderRole, text, imageUrl } = req.body;

    if (!senderId || (!text && !imageUrl)) {
      return res.status(400).json({ error: 'senderId and text or imageUrl are required' });
    }

    const message = await prisma.chatMessage.create({
      data: {
        circleId,
        senderId,
        senderName: senderName || 'Member',
        senderRole: senderRole || 'Member',
        text: (text || (imageUrl ? '📷 Photo' : '')).trim(),
        imageUrl: imageUrl || null,
      },
    });

    RealtimeHub.getInstance().broadcastToCircle(circleId, {
      type: 'CHAT_MESSAGE',
      circleId,
      message,
      timestamp: Date.now(),
    });

    res.json({ success: true, message });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 7. DRIVING TRIPS & TELEMETRY ROUTES
// ==========================================

// Get Driving Trips for User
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

// Record Completed Driving Trip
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

// Start Server
server.listen(port, async () => {
  console.log(`[SafeFamily Server] Running on http://localhost:${port}`);
  console.log(`[SafeFamily Server] WebSocket endpoint active at ws://localhost:${port}/ws/telemetry`);

  try {
    await seedDatabase();
  } catch (seedErr) {
    console.error('[SafeFamily Server] Seeding warning:', seedErr);
  }
});
