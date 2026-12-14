import { prisma } from '../db';

export async function loginOrRegister(payload: {
  name: string;
  phone?: string;
  email?: string;
  role?: string;
  birthday?: string;
  avatarColor?: string;
  avatarUrl?: string;
}) {
  const identifier = payload.phone || payload.email;

  let existingUser = null;
  if (payload.phone) {
    existingUser = await prisma.user.findUnique({ where: { phone: payload.phone } });
  } else if (payload.email) {
    existingUser = await prisma.user.findUnique({ where: { email: payload.email } });
  }

  const initial = payload.name.trim().charAt(0).toUpperCase() || 'U';

  if (existingUser) {
    // Update user details if supplied
    const updated = await prisma.user.update({
      where: { id: existingUser.id },
      data: {
        name: payload.name || existingUser.name,
        role: payload.role || existingUser.role,
        birthday: payload.birthday || existingUser.birthday,
        avatarColor: payload.avatarColor || existingUser.avatarColor,
        avatarUrl: payload.avatarUrl || existingUser.avatarUrl,
      },
      include: {
        circleMembers: {
          include: {
            circle: true,
          },
        },
      },
    });
    return updated;
  }

  // Create new user
  const newUser = await prisma.user.create({
    data: {
      name: payload.name,
      phone: payload.phone || null,
      email: payload.email || null,
      role: payload.role || 'Mom',
      birthday: payload.birthday || null,
      avatarColor: payload.avatarColor || '#2F5FD0',
      avatarUrl: payload.avatarUrl || null,
      initial,
    },
    include: {
      circleMembers: {
        include: {
          circle: true,
        },
      },
    },
  });

  return newUser;
}

export async function getUserProfile(userId: string) {
  return await prisma.user.findUnique({
    where: { id: userId },
    include: {
      circleMembers: {
        include: {
          circle: {
            include: {
              geofences: true,
              members: {
                include: { user: true },
              },
            },
          },
        },
      },
    },
  });
}
