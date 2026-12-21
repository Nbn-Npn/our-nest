import { prisma } from '../db';

export async function getCircleGeofences(circleId: string) {
  return await prisma.geofence.findMany({
    where: { circleId },
    orderBy: { createdAt: 'desc' },
  });
}

export async function createGeofence(
  circleId: string,
  name: string,
  latitude: number,
  longitude: number,
  radiusMeters: number = 150,
  color: string = '#2F5FD0',
  type: string = 'SAFE',
  icon?: string,
  notifyOnEntry: boolean = true,
  notifyOnExit: boolean = true
) {
  return await prisma.geofence.create({
    data: {
      circleId,
      name,
      latitude,
      longitude,
      radiusMeters,
      color,
      icon: icon || (type === 'DANGER' ? '⚠️' : '🏠'),
      type, // 'SAFE' (place to go to) or 'DANGER' (place to avoid)
      isActive: true,
      notifyOnEntry,
      notifyOnExit,
    },
  });
}

export async function updateGeofence(
  id: string,
  data: {
    name?: string;
    latitude?: number;
    longitude?: number;
    radiusMeters?: number;
    color?: string;
    icon?: string;
    type?: string;
    isActive?: boolean;
    notifyOnEntry?: boolean;
    notifyOnExit?: boolean;
  }
) {
  const updateData: any = {};
  if (data.name !== undefined) updateData.name = data.name;
  if (data.latitude !== undefined) updateData.latitude = Number(data.latitude);
  if (data.longitude !== undefined) updateData.longitude = Number(data.longitude);
  if (data.radiusMeters !== undefined) updateData.radiusMeters = Number(data.radiusMeters);
  if (data.color !== undefined) updateData.color = data.color;
  if (data.icon !== undefined) updateData.icon = data.icon;
  if (data.type !== undefined) updateData.type = data.type;
  if (data.isActive !== undefined) updateData.isActive = Boolean(data.isActive);
  if (data.notifyOnEntry !== undefined) updateData.notifyOnEntry = Boolean(data.notifyOnEntry);
  if (data.notifyOnExit !== undefined) updateData.notifyOnExit = Boolean(data.notifyOnExit);

  return await prisma.geofence.update({
    where: { id },
    data: updateData,
  });
}

export async function deleteGeofence(id: string) {
  return await prisma.geofence.delete({
    where: { id },
  });
}
