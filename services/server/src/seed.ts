import { prisma } from './db';

export async function seedDatabase() {
  console.log('[Seed] Checking database seeding status...');

  // Ensure primary test user Sarah exists
  const sarah = await prisma.user.upsert({
    where: { id: 'user-sarah' },
    update: {},
    create: {
      id: 'user-sarah',
      name: 'Sarah',
      email: 'sarah@safefamily.io',
      phone: '+1 (555) 234-5678',
      role: 'Mom',
      avatarColor: '#7A4CC2',
      initial: 'S',
    },
  });

  // Ensure default circle exists
  const circle = await prisma.circle.upsert({
    where: { id: 'circle-family-1' },
    update: {},
    create: {
      id: 'circle-family-1',
      name: 'Our Family',
      inviteCode: 'SAFE-8921',
      createdById: sarah.id,
    },
  });

  // Ensure Sarah is an organizer member
  await prisma.circleMember.upsert({
    where: { circleId_userId: { circleId: circle.id, userId: sarah.id } },
    update: {},
    create: {
      circleId: circle.id,
      userId: sarah.id,
      role: 'Mom',
      isOrganizer: true,
      statusText: 'Here · Live GPS',
      batteryPct: 95,
    },
  });

  // Seed Dummy Members: Maya, Sam, Biscuit
  const dummyUsers = [
    {
      id: 'user-maya',
      name: 'Maya',
      role: 'Daughter',
      avatarColor: '#2F5FD0',
      initial: 'M',
      statusText: 'At School · since 8:10',
      batteryPct: 88,
      lat: 28.1972,
      lng: 84.0725,
      speedMps: 0,
      motionState: 'STATIONARY',
    },
    {
      id: 'user-sam',
      name: 'Sam',
      role: 'Son',
      avatarColor: '#F59E0B',
      initial: 'S',
      statusText: 'Driving · 24 mph',
      batteryPct: 67,
      lat: 28.1765,
      lng: 84.0515,
      speedMps: 10.7,
      motionState: 'AUTOMOTIVE',
    },
    {
      id: 'user-biscuit',
      name: 'Biscuit',
      role: 'Pet',
      avatarColor: '#10B981',
      initial: 'B',
      statusText: 'At Lakeside Park',
      batteryPct: 98,
      lat: 28.1915,
      lng: 84.0528,
      speedMps: 1.2,
      motionState: 'WALKING',
    },
  ];

  const existingPingCount = await prisma.locationPing.count({ where: { circleId: circle.id } });

  for (const du of dummyUsers) {
    const user = await prisma.user.upsert({
      where: { id: du.id },
      update: { name: du.name, role: du.role, avatarColor: du.avatarColor, initial: du.initial },
      create: {
        id: du.id,
        name: du.name,
        role: du.role,
        avatarColor: du.avatarColor,
        initial: du.initial,
      },
    });

    await prisma.circleMember.upsert({
      where: { circleId_userId: { circleId: circle.id, userId: user.id } },
      update: {
        role: du.role,
        statusText: du.statusText,
        batteryPct: du.batteryPct,
      },
      create: {
        circleId: circle.id,
        userId: user.id,
        role: du.role,
        statusText: du.statusText,
        batteryPct: du.batteryPct,
      },
    });

    // Record initial last location only if circle has no pings yet (avoid duplicates on restart)
    if (existingPingCount === 0) {
      await prisma.locationPing.create({
        data: {
          userId: user.id,
          circleId: circle.id,
          latitude: du.lat,
          longitude: du.lng,
          speedMps: du.speedMps,
          motionState: du.motionState,
          batteryPct: du.batteryPct,
        },
      });
    }
  }

  // Seed Geofences (Places): Safe Places to go to vs Danger Places to avoid
  const places = [
    {
      id: 'geo-home',
      name: 'Home Sanctuary',
      type: 'SAFE',
      color: '#10B981',
      latitude: 28.1882,
      longitude: 84.0621,
      radiusMeters: 180,
    },
    {
      id: 'geo-school',
      name: 'High School',
      type: 'SAFE',
      color: '#0F7F72',
      latitude: 28.1972,
      longitude: 84.0725,
      radiusMeters: 180,
    },
    {
      id: 'geo-construction',
      name: 'Highway Construction (Avoid)',
      type: 'DANGER',
      color: '#EF4444',
      latitude: 28.1820,
      longitude: 84.0580,
      radiusMeters: 220,
    },
    {
      id: 'geo-quarry',
      name: 'Old Quarry Pit (Hazard)',
      type: 'DANGER',
      color: '#F59E0B',
      latitude: 28.2040,
      longitude: 84.0810,
      radiusMeters: 250,
    },
  ];

  for (const p of places) {
    await prisma.geofence.upsert({
      where: { id: p.id },
      update: {
        name: p.name,
        type: p.type,
        color: p.color,
        latitude: p.latitude,
        longitude: p.longitude,
        radiusMeters: p.radiusMeters,
      },
      create: {
        id: p.id,
        circleId: circle.id,
        name: p.name,
        type: p.type,
        color: p.color,
        latitude: p.latitude,
        longitude: p.longitude,
        radiusMeters: p.radiusMeters,
      },
    });
  }

  // Seed Initial Chat Messages if empty
  const msgCount = await prisma.chatMessage.count({ where: { circleId: circle.id } });
  if (msgCount === 0) {
    await prisma.chatMessage.createMany({
      data: [
        {
          circleId: circle.id,
          senderId: 'user-maya',
          senderName: 'Maya',
          senderRole: 'Daughter',
          text: 'Hey Mom, made it to 1st period on time! 🎒',
          createdAt: new Date(Date.now() - 3600000 * 2),
        },
        {
          circleId: circle.id,
          senderId: 'user-sam',
          senderName: 'Sam',
          senderRole: 'Son',
          text: 'Headed to Oak Street right now. Traffic is smooth.',
          createdAt: new Date(Date.now() - 1800000),
        },
        {
          circleId: circle.id,
          senderId: 'user-sarah',
          senderName: 'Sarah',
          senderRole: 'Mom',
          text: 'Great, drive safe Sam! Check in when you arrive.',
          createdAt: new Date(Date.now() - 900000),
        },
      ],
    });
  }

  // Seed Initial Alerts if empty
  const alertCount = await prisma.alertEvent.count({ where: { circleId: circle.id } });
  if (alertCount === 0) {
    await prisma.alertEvent.createMany({
      data: [
        {
          circleId: circle.id,
          userId: 'user-sam',
          type: 'airplane',
          title: "Sam's phone is in Airplane Mode",
          subtitle: 'Location paused at 3:15 PM · battery 78%',
          actionLabel: 'Message Sam',
          iconBg: '#FFF0C2',
          iconStroke: '#17203A',
          createdAt: new Date(Date.now() - 1800000),
        },
        {
          circleId: circle.id,
          userId: 'user-sam',
          type: 'route',
          title: 'Sam took a different way home',
          subtitle: 'About 400 m from usual route',
          iconBg: '#E3EBFC',
          iconStroke: '#2F5FD0',
          createdAt: new Date(Date.now() - 3600000),
        },
        {
          circleId: circle.id,
          userId: 'user-maya',
          type: 'arrival',
          title: 'Maya arrived at High School',
          subtitle: 'Right on time',
          iconBg: '#DDF1EE',
          iconStroke: '#0F7F72',
          createdAt: new Date(Date.now() - 7200000),
        },
        {
          circleId: circle.id,
          userId: 'user-biscuit',
          type: 'danger',
          title: 'Warning: Biscuit near Highway Construction Zone',
          subtitle: 'Approached danger area to avoid',
          iconBg: '#FEE2E2',
          iconStroke: '#EF4444',
          createdAt: new Date(Date.now() - 10800000),
        },
      ],
    });
  }

  // Seed Driving Trips if empty
  const tripCount = await prisma.drivingTrip.count({ where: { circleId: circle.id } });
  if (tripCount === 0) {
    await prisma.drivingTrip.createMany({
      data: [
        {
          circleId: circle.id,
          userId: 'user-sam',
          title: 'Morning Commute to Library',
          startTime: new Date(Date.now() - 7200000),
          endTime: new Date(Date.now() - 5400000),
          durationMin: 30,
          distanceKm: 8.4,
          topSpeedKmh: 58.0,
          avgSpeedKmh: 34.0,
          hardBraking: 0,
          rapidAccel: 1,
          phoneUsageMin: 0,
          safetyScore: 94,
        },
        {
          circleId: circle.id,
          userId: 'user-maya',
          title: 'Carpool to High School',
          startTime: new Date(Date.now() - 14400000),
          endTime: new Date(Date.now() - 13200000),
          durationMin: 20,
          distanceKm: 5.2,
          topSpeedKmh: 45.0,
          avgSpeedKmh: 28.0,
          hardBraking: 0,
          rapidAccel: 0,
          phoneUsageMin: 0,
          safetyScore: 99,
        },
      ],
    });
  }

  // Seed Paired Devices if empty
  const deviceCount = await prisma.circleDevice.count({ where: { circleId: circle.id } });
  if (deviceCount === 0) {
    await prisma.circleDevice.createMany({
      data: [
        {
          id: 'dev-1',
          circleId: circle.id,
          name: "Maya's Apple Watch Series 9",
          type: 'WATCH',
          assignedTo: 'Maya',
          battery: 76,
          status: 'ONLINE',
          lastSync: 'Active · 1m ago',
          healthSummary: '72 bpm · Fall Guard Armed',
        },
        {
          id: 'dev-2',
          circleId: circle.id,
          name: "Sam's Galaxy Watch 6",
          type: 'WATCH',
          assignedTo: 'Sam',
          battery: 84,
          status: 'ONLINE',
          lastSync: 'Active · Just now',
          healthSummary: '68 bpm · Fall Guard Armed',
        },
        {
          id: 'dev-3',
          circleId: circle.id,
          name: 'Family SUV OBD-II Diagnostic',
          type: 'OBD',
          assignedTo: 'Family Car',
          battery: 100,
          status: 'ONLINE',
          lastSync: 'CAN-bus Telemetry Active',
          healthSummary: 'Fuel 74% · Battery 12.6V · 0 DTCs',
        },
      ],
    });
  }

  // Seed default SafetyHazard (weather advisory) if empty
  const hazardCount = await prisma.safetyHazard.count({ where: { circleId: circle.id } });
  if (hazardCount === 0) {
    await prisma.safetyHazard.create({
      data: {
        id: 'hazard-storm-1',
        circleId: circle.id,
        title: 'Heavy Rain & Low Visibility Advisory',
        category: 'WEATHER',
        severity: 'WARNING',
        latitude: 28.1925,
        longitude: 84.0695,
        radiusMeters: 900,
        description: 'Passing rain cell along the main school corridor. Drive carefully.',
        reportedBy: 'Weather Radar',
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
    });
  }

  // Seed default ElderlyCheckIn sample entry if empty
  const elderlyCount = await prisma.elderlyCheckIn.count({ where: { circleId: circle.id } });
  if (elderlyCount === 0) {
    await prisma.elderlyCheckIn.create({
      data: {
        id: 'elder-1',
        circleId: circle.id,
        memberUserId: 'user-grandma',
        memberName: 'Grandma',
        enabled: true,
        cutoffHour: 10,
        cutoffMinute: 0,
        graceMinutes: 30,
        lastCheckInAt: new Date(),
        lastActivitySource: 'MORNING_UNLOCK',
        status: 'OK',
        caregiverName: 'Sarah',
      },
    });
  }

  console.log('[Seed] Database seeding completed successfully.');
}
