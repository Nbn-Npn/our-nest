const admin = require('firebase-admin');
const { onDocumentCreated, onDocumentWritten } = require('firebase-functions/v2/firestore');
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { onSchedule } = require('firebase-functions/v2/scheduler');

admin.initializeApp();
const db = admin.firestore();

const INVALID_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

function buildApnsPayload(isCritical, isHigh) {
  return {
    headers: {
      'apns-priority': isCritical || isHigh ? '10' : '5',
    },
    payload: {
      aps: {
        sound: isCritical ? { critical: 1, name: 'default', volume: 1.0 } : 'default',
        'interruption-level': isCritical ? 'critical' : isHigh ? 'time-sensitive' : 'active',
      },
    },
  };
}

async function getTargetTokens(circleId, excludeUid, onlyUid) {
  if (!circleId) return [];
  let uids = [];
  if (onlyUid) {
    uids = [String(onlyUid)];
  } else {
    const circleSnap = await db.doc(`circles/${circleId}`).get();
    if (!circleSnap.exists) return [];
    const data = circleSnap.data() || {};
    uids = Array.isArray(data.memberIds) ? data.memberIds.map(String) : [];
  }

  const filtered = [...new Set(uids)].filter((uid) => uid && uid !== excludeUid);
  if (filtered.length === 0) return [];

  const targets = [];
  const seenTokens = new Set();

  await Promise.all(
    filtered.map(async (uid) => {
      try {
        const [userSnap, tokenDocsSnap] = await Promise.all([
          db.doc(`users/${uid}`).get().catch(() => null),
          db.collection(`users/${uid}/fcmTokens`).limit(10).get().catch(() => null),
        ]);
        if (tokenDocsSnap && !tokenDocsSnap.empty) {
          tokenDocsSnap.forEach((td) => {
            const tok = td.data()?.token;
            if (typeof tok === 'string' && tok.trim().length > 0 && !seenTokens.has(tok.trim())) {
              seenTokens.add(tok.trim());
              targets.push({ uid, token: tok.trim(), tokenDocId: td.id });
            }
          });
        }
        const legacyTok = userSnap?.exists ? userSnap.data()?.fcmToken : null;
        if (typeof legacyTok === 'string' && legacyTok.trim().length > 0 && !seenTokens.has(legacyTok.trim())) {
          seenTokens.add(legacyTok.trim());
          targets.push({ uid, token: legacyTok.trim(), tokenDocId: null });
        }
      } catch {}
    })
  );
  return targets;
}

async function sendMulticastAndPrune(targets, messagePayload) {
  if (!targets || targets.length === 0) return;
  const tokens = targets.map((t) => t.token);
  const res = await admin.messaging().sendEachForMulticast({
    ...messagePayload,
    tokens,
  });

  const prunePromises = [];
  res.responses.forEach((r, i) => {
    if (!r.success && r.error && INVALID_TOKEN_CODES.has(r.error.code)) {
      const target = targets[i];
      if (target.tokenDocId) {
        prunePromises.push(
          db.doc(`users/${target.uid}/fcmTokens/${target.tokenDocId}`).delete().catch(() => {})
        );
      } else {
        prunePromises.push(
          db.doc(`users/${target.uid}`).update({
            fcmToken: admin.firestore.FieldValue.delete(),
          }).catch(() => {})
        );
      }
    }
  });
  if (prunePromises.length > 0) {
    await Promise.all(prunePromises);
  }
}

exports.onEmergencyCreated = onDocumentCreated(
  'circles/{circleId}/emergencies/{emergencyId}',
  async (event) => {
    const data = event.data?.data();
    if (!data) return;
    const { circleId, emergencyId } = event.params;
    const targets = await getTargetTokens(circleId, data.userId || null);
    if (targets.length === 0) return;

    await sendMulticastAndPrune(targets, {
      notification: {
        title: 'SOS Emergency Alert',
        body: 'A Nest member triggered an emergency SOS. Tap to open OUR NEST now.',
      },
      data: {
        type: 'SOS',
        circleId,
        emergencyId,
      },
      android: {
        priority: 'high',
        notification: {
          channelId: 'sos-critical',
          priority: 'max',
          sound: 'default',
        },
      },
      apns: buildApnsPayload(true, true),
    });
  }
);

exports.onCallCreated = onDocumentCreated(
  'circles/{circleId}/calls/{callId}',
  async (event) => {
    const data = event.data?.data();
    if (!data || data.status !== 'RINGING' || !data.calleeId) return;
    const { circleId, callId } = event.params;
    const targets = await getTargetTokens(circleId, data.callerId || null, data.calleeId);
    if (targets.length === 0) return;

    const callerName = String(data.callerName || 'A family member');
    await sendMulticastAndPrune(targets, {
      notification: {
        title: 'Incoming Family Call',
        body: `${callerName} is calling you on OUR NEST`,
      },
      data: {
        type: 'CALL',
        circleId,
        callId,
        callerName,
      },
      android: {
        priority: 'high',
        ttl: 30000,
        notification: {
          channelId: 'calls',
          priority: 'high',
          sound: 'default',
        },
      },
      apns: buildApnsPayload(false, true),
    });
  }
);

exports.onAlertCreated = onDocumentCreated(
  'circles/{circleId}/alerts/{alertId}',
  async (event) => {
    const data = event.data?.data();
    if (!data) return;
    const { circleId, alertId } = event.params;

    const alertType = String(data.type || '').toLowerCase();
    // Deduplicate: SOS pushes are already dispatched by onEmergencyCreated
    if (alertType === 'sos' && !data.fromServerEscalation) {
      return;
    }

    const targets = await getTargetTokens(circleId, data.userId || null);
    if (targets.length === 0) return;

    const isCritical = ['sos', 'crash', 'emergency'].includes(alertType);
    const isHigh =
      isCritical ||
      ['geofence', 'arrival', 'departure', 'speed', 'driving', 'danger'].includes(alertType);

    await sendMulticastAndPrune(targets, {
      notification: {
        title: String(data.title || 'OUR NEST Alert'),
        body: String(data.subtitle || 'Open OUR NEST to view safety details.'),
      },
      data: {
        type: 'ALERT',
        alertType,
        circleId,
        alertId,
      },
      android: {
        priority: isHigh ? 'high' : 'normal',
        notification: {
          channelId: isCritical ? 'sos-critical' : 'safety-alerts',
          sound: 'default',
        },
      },
      apns: buildApnsPayload(isCritical, isHigh),
    });
  }
);

exports.onMessageCreated = onDocumentCreated(
  'circles/{circleId}/messages/{messageId}',
  async (event) => {
    const data = event.data?.data();
    if (!data) return;
    const { circleId, messageId } = event.params;
    const onlyUid = data.threadId && data.threadId !== 'group' ? data.recipientId || null : null;
    const targets = await getTargetTokens(circleId, data.senderId || null, onlyUid);
    if (targets.length === 0) return;

    const senderName = String(data.senderName || 'Family Member');
    const isVoice = data.messageType === 'voice' || Boolean(data.audioUrl);
    const isImage = data.messageType === 'image' || Boolean(data.imageUrl);
    const body = data.text
      ? String(data.text).slice(0, 140)
      : isVoice
      ? 'Sent a voice note'
      : isImage
      ? 'Sent a photo'
      : 'Sent a message';

    await sendMulticastAndPrune(targets, {
      notification: {
        title: isVoice ? `Voice note from ${senderName}` : senderName,
        body,
      },
      data: {
        type: 'MESSAGE',
        circleId,
        messageId,
        threadId: String(data.threadId || 'group'),
      },
      android: {
        priority: 'normal',
        notification: {
          channelId: 'chat-messages',
          sound: 'default',
        },
      },
      apns: buildApnsPayload(false, false),
    });
  }
);

// Fan out live GPS updates to active non-expired public Guest Passes
exports.onLocationUpdated = onDocumentWritten(
  'circles/{circleId}/locations/{memberId}',
  async (event) => {
    const after = event.data?.after?.data();
    if (!after) return;
    const lat = Number(after.latitude);
    const lng = Number(after.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) return;

    const { circleId, memberId } = event.params;
    const nowMs = Date.now();
    // Look up member's active passes inside the circle (has createdById), then update public mirror
    const circlePassesSnap = await db
      .collection(`circles/${circleId}/guestPasses`)
      .where('createdById', '==', memberId)
      .where('isRevoked', '==', false)
      .get()
      .catch(() => null);

    if (!circlePassesSnap || circlePassesSnap.empty) return;

    const updates = [];
    circlePassesSnap.forEach((docSnap) => {
      const p = docSnap.data() || {};
      const token = p.token ? String(p.token).trim().toUpperCase() : '';
      if (!token) return;
      const rawExp = p.expiresAt;
      const expMs =
        rawExp && typeof rawExp.toMillis === 'function'
          ? rawExp.toMillis()
          : rawExp
          ? new Date(rawExp).getTime()
          : 0;
      if (expMs && expMs < nowMs) return;
      updates.push(
        db.doc(`guestPasses/${token}`)
          .update({
            latitude: lat,
            longitude: lng,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          })
          .catch(() => {})
      );
    });
    if (updates.length > 0) {
      await Promise.all(updates);
    }
  }
);

// Secure Circle Join via Invite Code (enforces non-organizer privilege)
exports.joinCircleByInviteCode = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Sign in required to join a Nest.');
  }
  const uid = request.auth.uid;
  const rawCode = String(request.data?.inviteCode || '').trim().toUpperCase();
  if (!rawCode) {
    throw new HttpsError('invalid-argument', 'Invite code is required.');
  }

  const codeSnap = await db.doc(`inviteCodes/${rawCode}`).get();
  if (!codeSnap.exists) {
    throw new HttpsError('not-found', 'Invalid family invite code.');
  }
  const codeData = codeSnap.data() || {};
  const circleId = String(codeData.circleId || '').trim();
  if (!circleId) {
    throw new HttpsError('not-found', 'Invite code is not linked to an active Nest.');
  }

  const circleRef = db.doc(`circles/${circleId}`);
  const circleSnap = await circleRef.get();
  if (!circleSnap.exists) {
    throw new HttpsError('not-found', 'This Nest no longer exists.');
  }
  const circleData = circleSnap.data() || {};
  const circleName = String(circleData.name || codeData.name || 'Family Nest');
  const displayName = String(request.data?.name || 'Member').trim().slice(0, 100);
  const role = String(request.data?.role || 'Member').trim().slice(0, 40);
  const meta = request.data?.profileMeta || {};

  const isCreator = circleData.createdById === uid || circleData.createdBy === uid;
  const batch = db.batch();

  const memberRef = db.doc(`circles/${circleId}/members/${uid}`);
  batch.set(
    memberRef,
    {
      id: uid,
      circleId,
      userId: uid,
      role,
      name: displayName,
      email: meta.email ? String(meta.email).slice(0, 120) : null,
      phone_number: meta.phone ? String(meta.phone).slice(0, 40) : null,
      color: meta.avatarColor ? String(meta.avatarColor).slice(0, 20) : '#2F5FD0',
      avatar_url: meta.avatarUrl && String(meta.avatarUrl).startsWith('http')
        ? String(meta.avatarUrl).slice(0, 500)
        : null,
      avatar_initial: meta.initial
        ? String(meta.initial).slice(0, 2)
        : displayName.charAt(0).toUpperCase() || 'M',
      isOrganizer: isCreator,
      statusText: 'Joined nest',
      batteryPct: 100,
      joinedAt: admin.firestore.FieldValue.serverTimestamp(),
      lastSeen: admin.firestore.FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

  batch.update(circleRef, {
    memberIds: admin.firestore.FieldValue.arrayUnion(uid),
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  const userCircleRef = db.doc(`users/${uid}/circles/${circleId}`);
  batch.set(
    userCircleRef,
    {
      id: circleId,
      circleId,
      name: circleName,
      role,
      inviteCode: rawCode,
      joinedAt: admin.firestore.FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

  await batch.commit();
  return { circleId, name: circleName, inviteCode: rawCode };
});

// Clean Leave Circle (removes UID from memberIds and deletes member + user link)
exports.leaveCircle = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Sign in required.');
  }
  const uid = request.auth.uid;
  const circleId = String(request.data?.circleId || '').trim();
  if (!circleId) {
    throw new HttpsError('invalid-argument', 'circleId is required.');
  }

  const batch = db.batch();
  batch.delete(db.doc(`circles/${circleId}/members/${uid}`));
  batch.delete(db.doc(`users/${uid}/circles/${circleId}`));
  batch.update(db.doc(`circles/${circleId}`), {
    memberIds: admin.firestore.FieldValue.arrayRemove(uid),
    organizerIds: admin.firestore.FieldValue.arrayRemove(uid),
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  });
  await batch.commit().catch(() => {});
  return { ok: true };
});

// Organizer Delete Circle (recursively removes subcollections, member links & inviteCode)
exports.deleteCircle = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Sign in required.');
  }
  const uid = request.auth.uid;
  const circleId = String(request.data?.circleId || '').trim();
  if (!circleId) {
    throw new HttpsError('invalid-argument', 'circleId is required.');
  }

  const circleRef = db.doc(`circles/${circleId}`);
  const circleSnap = await circleRef.get();
  if (!circleSnap.exists) {
    return { ok: true };
  }
  const data = circleSnap.data() || {};
  const memberSnap = await db.doc(`circles/${circleId}/members/${uid}`).get();
  const isOrganizer =
    data.createdById === uid ||
    data.createdBy === uid ||
    (Array.isArray(data.organizerIds) && data.organizerIds.includes(uid)) ||
    (memberSnap.exists && memberSnap.data()?.isOrganizer === true);

  if (!isOrganizer) {
    // Non-organizer simply leaves cleanly instead of deleting entire family nest
    const batch = db.batch();
    batch.delete(db.doc(`circles/${circleId}/members/${uid}`));
    batch.delete(db.doc(`users/${uid}/circles/${circleId}`));
    batch.update(circleRef, {
      memberIds: admin.firestore.FieldValue.arrayRemove(uid),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    await batch.commit();
    return { ok: true, action: 'left' };
  }

  const memberIds = Array.isArray(data.memberIds) ? data.memberIds : [uid];
  await Promise.all(
    memberIds.map((mUid) => db.doc(`users/${mUid}/circles/${circleId}`).delete().catch(() => {}))
  );
  if (data.inviteCode) {
    await db.doc(`inviteCodes/${String(data.inviteCode).toUpperCase()}`).delete().catch(() => {});
  }
  await db.recursiveDelete(circleRef);
  return { ok: true, action: 'deleted' };
});

// Scheduled Walk-Home Guard Overdue Escalation (runs every minute)
exports.checkOverdueSafetyTimers = onSchedule('every 1 minutes', async () => {
  const nowIso = new Date().toISOString();
  const snap = await db
    .collectionGroup('safetyTimers')
    .where('status', '==', 'ACTIVE')
    .where('expiresAt', '<=', nowIso)
    .get()
    .catch(() => null);

  if (!snap || snap.empty) return;

  for (const docSnap of snap.docs) {
    const t = docSnap.data() || {};
    const circleId = t.circleId || docSnap.ref.parent?.parent?.id;
    if (!circleId) continue;

    await docSnap.ref.update({
      status: 'ESCALATED',
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    }).catch(() => {});

    const userName = String(t.userName || 'A family member');
    const destName = String(t.destinationName || 'destination');
    const alertRef = db.collection(`circles/${circleId}/alerts`).doc();
    await alertRef.set({
      id: alertRef.id,
      circleId,
      userId: t.userId || null,
      userName,
      type: 'sos',
      fromServerEscalation: true,
      title: `Walk-Home Overdue: ${userName}`,
      subtitle: `Did not check in at ${destName} before timer expired.`,
      timestamp: Date.now(),
      iconBg: '#FEE2E2',
      iconStroke: '#DC2626',
    }).catch(() => {});
  }
});

// Scheduled Elderly Care Overdue Check-In Monitor (runs every 15 minutes)
exports.checkOverdueElderlyCheckIns = onSchedule('every 15 minutes', async () => {
  const snap = await db
    .collectionGroup('elderlyCheckIns')
    .where('enabled', '==', true)
    .where('status', '==', 'OK')
    .get()
    .catch(() => null);

  if (!snap || snap.empty) return;

  const now = new Date();
  const nowMin = now.getUTCHours() * 60 + now.getUTCMinutes();
  const todayStartMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());

  for (const docSnap of snap.docs) {
    const ci = docSnap.data() || {};
    const circleId = ci.circleId || docSnap.ref.parent?.parent?.id;
    if (!circleId) continue;

    const cutoffMin = Number(ci.cutoffHour ?? 10) * 60 + Number(ci.cutoffMinute ?? 0);
    const graceMin = Number(ci.graceMinutes ?? 30);
    if (nowMin < cutoffMin + graceMin) continue;

    const lastRaw = ci.lastCheckInAt;
    const lastMs =
      lastRaw && typeof lastRaw.toMillis === 'function'
        ? lastRaw.toMillis()
        : lastRaw
        ? new Date(lastRaw).getTime()
        : 0;
    if (lastMs >= todayStartMs) continue;

    await docSnap.ref.update({
      status: 'OVERDUE',
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    }).catch(() => {});

    const memberName = String(ci.memberName || 'Senior member');
    const alertRef = db.collection(`circles/${circleId}/alerts`).doc();
    await alertRef.set({
      id: alertRef.id,
      circleId,
      userId: ci.memberUserId || null,
      userName: memberName,
      type: 'danger',
      title: `Senior Check-In Overdue: ${memberName}`,
      subtitle: 'No daily check-in received past the scheduled window.',
      timestamp: Date.now(),
      iconBg: '#FEF3C7',
      iconStroke: '#D97706',
    }).catch(() => {});
  }
});

exports.getTurnCredentials = onCall((request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Authentication required to fetch TURN credentials.');
  }
  const turnUrl = (process.env.TURN_URL || '').trim();
  const username = (process.env.TURN_USERNAME || '').trim();
  const credential = (process.env.TURN_CREDENTIAL || '').trim();

  if (turnUrl && username && credential) {
    return {
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        {
          urls: turnUrl.includes(',')
            ? turnUrl.split(',').map((u) => u.trim()).filter(Boolean)
            : turnUrl,
          username,
          credential,
        },
      ],
    };
  }

  return {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      {
        urls: [
          'turn:openrelay.metered.ca:80',
          'turn:openrelay.metered.ca:443',
          'turn:openrelay.metered.ca:443?transport=tcp',
          'turns:openrelay.metered.ca:443?transport=tcp',
        ],
        username: 'openrelayproject',
        credential: 'openrelayproject',
      },
    ],
  };
});
