import { prisma } from '../db';

export async function loginOrRegister(payload: {
  userId?: string;
  name: string;
  phone?: string;
  email?: string;
  role?: string;
  birthday?: string;
  avatarColor?: string;
  avatarUrl?: string;
}) {
  let existingUser = null;
  if (payload.userId) {
    existingUser = await prisma.user.findUnique({ where: { id: payload.userId } });
  }
  if (!existingUser && payload.phone) {
    existingUser = await prisma.user.findUnique({ where: { phone: payload.phone } });
  }
  if (!existingUser && payload.email) {
    existingUser = await prisma.user.findUnique({ where: { email: payload.email } });
  }

  const initial = payload.name.trim().charAt(0).toUpperCase() || 'U';

  if (existingUser) {
    // Update user details safely without triggering unique constraint collisions
    const updateData: any = {
      name: payload.name || existingUser.name,
      role: payload.role || existingUser.role,
      birthday: payload.birthday ?? existingUser.birthday,
      avatarColor: payload.avatarColor || existingUser.avatarColor,
      avatarUrl: payload.avatarUrl ?? existingUser.avatarUrl,
      initial,
    };

    if (payload.phone && payload.phone !== existingUser.phone) {
      const taken = await prisma.user.findUnique({ where: { phone: payload.phone } });
      if (!taken) updateData.phone = payload.phone;
    }
    if (payload.email && payload.email !== existingUser.email) {
      const taken = await prisma.user.findUnique({ where: { email: payload.email } });
      if (!taken) updateData.email = payload.email;
    }

    const updated = await prisma.user.update({
      where: { id: existingUser.id },
      data: updateData,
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

  // Create new user (safely avoid duplicate phone/email)
  let phoneToSave: string | null = payload.phone || null;
  let emailToSave: string | null = payload.email || null;
  if (phoneToSave) {
    const taken = await prisma.user.findUnique({ where: { phone: phoneToSave } });
    if (taken) phoneToSave = null;
  }
  if (emailToSave) {
    const taken = await prisma.user.findUnique({ where: { email: emailToSave } });
    if (taken) emailToSave = null;
  }

  const newUser = await prisma.user.create({
    data: {
      ...(payload.userId ? { id: payload.userId } : {}),
      name: payload.name,
      phone: phoneToSave,
      email: emailToSave,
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

export async function updateUserProfile(
  userId: string,
  payload: {
    name?: string;
    phone?: string;
    email?: string;
    role?: string;
    birthday?: string;
    avatarColor?: string;
    avatarUrl?: string;
    fcmToken?: string;
    initial?: string;
  }
) {
  const existing = await prisma.user.findUnique({ where: { id: userId } });
  if (!existing) {
    return null;
  }

  const updateData: any = {};
  if (payload.name !== undefined && payload.name.trim()) {
    updateData.name = payload.name.trim();
    updateData.initial = payload.initial || payload.name.trim().charAt(0).toUpperCase() || existing.initial;
  } else if (payload.initial !== undefined) {
    updateData.initial = payload.initial;
  }
  if (payload.role !== undefined) updateData.role = payload.role;
  if (payload.birthday !== undefined) updateData.birthday = payload.birthday;
  if (payload.avatarColor !== undefined) updateData.avatarColor = payload.avatarColor;
  if (payload.avatarUrl !== undefined) updateData.avatarUrl = payload.avatarUrl;
  if (payload.fcmToken !== undefined) updateData.fcmToken = payload.fcmToken;

  if (payload.phone !== undefined && payload.phone !== existing.phone) {
    if (!payload.phone) {
      updateData.phone = null;
    } else {
      const taken = await prisma.user.findUnique({ where: { phone: payload.phone } });
      if (!taken || taken.id === userId) updateData.phone = payload.phone;
    }
  }
  if (payload.email !== undefined && payload.email !== existing.email) {
    if (!payload.email) {
      updateData.email = null;
    } else {
      const taken = await prisma.user.findUnique({ where: { email: payload.email } });
      if (!taken || taken.id === userId) updateData.email = payload.email;
    }
  }

  return await prisma.user.update({
    where: { id: userId },
    data: updateData,
    include: {
      circleMembers: {
        include: { circle: true },
      },
    },
  });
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
              devices: true,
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
