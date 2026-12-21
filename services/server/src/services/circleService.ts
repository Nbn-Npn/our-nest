import { prisma } from '../db';

// Helper to generate a friendly 6-8 character invite code like SAFE-9824
export function generateInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let randomPart = '';
  for (let i = 0; i < 4; i++) {
    randomPart += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `SAFE-${randomPart}`;
}

export async function createCircle(name: string, userId: string, userRole: string = 'Mom') {
  let inviteCode = generateInviteCode();
  // Ensure uniqueness
  while (await prisma.circle.findUnique({ where: { inviteCode } })) {
    inviteCode = generateInviteCode();
  }

  const circle = await prisma.circle.create({
    data: {
      name,
      inviteCode,
      createdById: userId,
      members: {
        create: {
          userId,
          role: userRole,
          isOrganizer: true,
          statusText: 'Active now',
        },
      },
    },
    include: {
      members: {
        include: { user: true },
      },
    },
  });

  return circle;
}

export async function joinCircleByCode(inviteCode: string, userId: string, role: string = 'Son') {
  const circle = await prisma.circle.findUnique({
    where: { inviteCode: inviteCode.trim().toUpperCase() },
  });

  if (!circle) {
    throw new Error('Invalid invite code. Please check and try again.');
  }

  // Check if user is already in circle
  const existingMember = await prisma.circleMember.findUnique({
    where: {
      circleId_userId: {
        circleId: circle.id,
        userId,
      },
    },
  });

  if (existingMember) {
    return { circle, member: existingMember, message: 'Already a member of this circle.' };
  }

  const member = await prisma.circleMember.create({
    data: {
      circleId: circle.id,
      userId,
      role,
      isOrganizer: false,
      statusText: 'Joined circle',
    },
    include: {
      circle: true,
      user: true,
    },
  });

  return { circle, member, message: 'Successfully joined circle.' };
}

export async function getCircleDetails(circleId: string) {
  const circle = await prisma.circle.findUnique({
    where: { id: circleId },
    include: {
      members: {
        include: {
          user: true,
        },
      },
      geofences: true,
      devices: true,
    },
  });

  if (!circle) return null;

  // Attach latest LocationPing per member
  const membersWithLocation = await Promise.all(
    circle.members.map(async (m) => {
      const lastLocation = await prisma.locationPing.findFirst({
        where: { circleId, userId: m.userId },
        orderBy: { recordedAt: 'desc' },
      });
      return {
        ...m,
        lastLocation: lastLocation || null,
      };
    })
  );

  return {
    ...circle,
    members: membersWithLocation,
  };
}

export async function updateCircleName(circleId: string, name: string) {
  return await prisma.circle.update({
    where: { id: circleId },
    data: { name: name.trim() },
  });
}

export async function deleteOrLeaveCircle(circleId: string, userId?: string) {
  const circle = await prisma.circle.findUnique({ where: { id: circleId } });
  if (!circle) {
    throw new Error('Circle not found');
  }
  if (!userId || circle.createdById === userId) {
    await prisma.circle.delete({ where: { id: circleId } });
    return { action: 'deleted', circleId };
  }
  await prisma.circleMember.deleteMany({
    where: { circleId, userId },
  });
  return { action: 'left', circleId };
}

export async function getUserCircles(userId: string) {
  const memberships = await prisma.circleMember.findMany({
    where: { userId },
    include: {
      circle: {
        include: {
          _count: {
            select: { members: true },
          },
        },
      },
    },
  });

  return memberships.map((m) => ({
    ...m.circle,
    role: m.role,
    isOrganizer: m.isOrganizer,
    memberCount: m.circle._count.members,
  }));
}

export async function updateMemberGhostMode(
  circleId: string,
  userId: string,
  ghostMode: boolean,
  ghostDiameterMeters: number = 1000
) {
  return await prisma.circleMember.update({
    where: {
      circleId_userId: {
        circleId,
        userId,
      },
    },
    data: {
      ghostMode,
      ghostDiameterMeters,
    },
  });
}
