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
  type: string = 'SAFE'
) {
  return await prisma.geofence.create({
    data: {
      circleId,
      name,
      latitude,
      longitude,
      radiusMeters,
      color,
      type, // 'SAFE' (place to go to) or 'DANGER' (place to avoid)
      isActive: true,
      notifyOnEntry: true,
      notifyOnExit: true,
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
    type?: string;
    isActive?: boolean;
  }
) {
  return await prisma.geofence.update({
    where: { id },
    data,
  });
}

export async function deleteGeofence(id: string) {
  return await prisma.geofence.delete({
    where: { id },
  });
}
