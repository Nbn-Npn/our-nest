const admin = require('firebase-admin');
const { onDocumentCreated, onDocumentWritten, onDocumentUpdated } = require('firebase-functions/v2/firestore');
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

async function getTargetTokens(circleId, excludeUid, onlyUid, prefKey) {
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
        const [userSnap, tokenDocsSnap, settingsSnap] = await Promise.all([
          db.doc(`users/${uid}`).get().catch(() => null),
          db.collection(`users/${uid}/fcmTokens`).limit(10).get().catch(() => null),
          prefKey ? db.doc(`users/${uid}/settings/notifications`).get().catch(() => null) : Promise.resolve(null),
        ]);
        // Respect recipient's notification preferences (never suppress critical SOS unless explicitly disabled)
        if (prefKey && settingsSnap?.exists && settingsSnap.data()?.[prefKey] === false) {
          return;
        }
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

    const senderName = String(data.senderName || 'A Nest member').slice(0, 100);
    const message = String(
      data.message || `${senderName} triggered an Emergency SOS. Please respond immediately.`
    ).slice(0, 450);
    const latStr = data.latitude != null ? String(Number(data.latitude).toFixed(5)) : '';
    const lngStr = data.longitude != null ? String(Number(data.longitude).toFixed(5)) : '';
    const phoneStr = data.phone ? String(data.phone).slice(0, 30) : '';

    // Send data-only high-priority on Android so OurNestSosMessagingService always wakes
    // the screen, blasts the loud alarm over lock screen, and shows SosAlarmActivity full-screen
    // even when the app is killed! Keep critical alert notification payload for iOS APNs.
    await sendMulticastAndPrune(targets, {
      data: {
        type: 'SOS',
        circleId: String(circleId),
        emergencyId: String(emergencyId),
        senderName,
        message,
        latitude: latStr,
        longitude: lngStr,
        phone: phoneStr,
      },
      android: {
        priority: 'high',
        ttl: 60000,
      },
      apns: {
        headers: {
          'apns-priority': '10',
        },
        payload: {
          aps: {
            alert: {
              title: `SOS EMERGENCY — ${senderName}`,
              body: message,
            },
            sound: { critical: 1, name: 'default', volume: 1.0 },
            'interruption-level': 'critical',
          },
        },
      },
    });
  }
);

exports.onEmergencyUpdated = onDocumentUpdated(
  'circles/{circleId}/emergencies/{emergencyId}',
  async (event) => {
    const before = event.data?.before?.data();
    const after = event.data?.after?.data();
    if (!before || !after) return;
    if (before.status === 'RESOLVED' || after.status !== 'RESOLVED') return;

    const { circleId, emergencyId } = event.params;
    const targets = await getTargetTokens(circleId, after.userId || null);
    if (targets.length === 0) return;

    await sendMulticastAndPrune(targets, {
      data: {
        type: 'SOS_CANCELLED',
        circleId: String(circleId),
        emergencyId: String(emergencyId),
      },
      android: {
        priority: 'high',
        ttl: 30000,
      },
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

    const prefKey =
      ['arrival', 'departure', 'geofence'].includes(alertType)
        ? 'notifyPlaces'
        : alertType === 'battery'
        ? 'notifyBattery'
        : ['driving', 'speed'].includes(alertType)
        ? 'notifyDriving'
        : ['sos', 'crash', 'emergency', 'danger'].includes(alertType)
        ? 'notifySOS'
        : null;

    const targets = await getTargetTokens(circleId, data.userId || null, null, prefKey);
    if (targets.length === 0) return;

    const isCritical = ['sos', 'crash', 'emergency'].includes(alertType);
    const isHigh =
      isCritical ||
      ['geofence', 'arrival', 'departure', 'speed', 'driving', 'danger', 'join_request'].includes(alertType);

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

function haversineMetersServer(lat1, lon1, lat2, lon2) {
  const R = 6371e3;
  const p1 = (lat1 * Math.PI) / 180;
  const p2 = (lat2 * Math.PI) / 180;
  const dp = ((lat2 - lat1) * Math.PI) / 180;
  const dl = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dp / 2) * Math.sin(dp / 2) +
    Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) * Math.sin(dl / 2);
  return R * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

// Fan out live GPS updates to active Guest Passes AND run server-side Geofence evaluation
exports.onLocationUpdated = onDocumentWritten(
  'circles/{circleId}/locations/{memberId}',
  async (event) => {
    const after = event.data?.after?.data();
    if (!after) return;
    const lat = Number(after.latitude);
    const lng = Number(after.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) return;

    const { circleId, memberId } = event.params;
    const memberName = String(after.userName || after.name || 'A member');
    const nowMs = Date.now();

    // 1. Live Guest Pass Fan-Out (never leak coordinates to public Guest Passes while Ghost Mode is active)
    const isGhost = after.isGhost === true;
    const circlePassesSnap = isGhost
      ? null
      : await db
          .collection(`circles/${circleId}/guestPasses`)
          .where('createdById', '==', memberId)
          .where('isRevoked', '==', false)
          .get()
          .catch(() => null);

    if (circlePassesSnap && !circlePassesSnap.empty) {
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
      if (updates.length > 0) await Promise.all(updates);
    }

    // 2. Server-side Geofence Enter / Exit Evaluation (works even when app is killed!)
    try {
      const [zonesSnap, stateSnap] = await Promise.all([
        db.collection(`circles/${circleId}/geofences`).get().catch(() => null),
        db.doc(`circles/${circleId}/memberStates/${memberId}`).get().catch(() => null),
      ]);
      if (!zonesSnap || zonesSnap.empty) return;

      const prevInside = Array.isArray(stateSnap?.data()?.insideZoneIds)
        ? stateSnap.data().insideZoneIds.map(String)
        : [];
      const hasPrevState = Boolean(stateSnap && stateSnap.exists);
      const currInside = [];
      const alertsToCreate = [];

      zonesSnap.forEach((zDoc) => {
        const z = zDoc.data() || {};
        if (z.is_active === false || z.isActive === false) return;
        const zLat = Number(z.center?.latitude ?? z.centerLat ?? z.latitude);
        const zLng = Number(z.center?.longitude ?? z.centerLng ?? z.longitude);
        const radius = Math.max(30, Number(z.radius_meters ?? z.radiusMeters ?? 150));
        if (!Number.isFinite(zLat) || !Number.isFinite(zLng)) return;

        const dist = haversineMetersServer(lat, lng, zLat, zLng);
        const isInside = dist <= radius;
        if (isInside) currInside.push(zDoc.id);

        if (!hasPrevState) return; // First fix initializes state without spamming alerts
        const wasInside = prevInside.includes(zDoc.id);
        const zoneName = String(z.name || 'Saved Zone');
        const isDanger = String(z.type || z.zoneType || '').toUpperCase().includes('DANGER');

        if (!wasInside && isInside) {
          alertsToCreate.push({
            type: isDanger ? 'danger' : 'arrival',
            title: isDanger
              ? `Danger Zone Alert: ${memberName} entered ${zoneName}`
              : `${memberName} arrived at ${zoneName}`,
            subtitle: isDanger
              ? `Entered restricted/danger area (${Math.round(dist)}m from center)`
              : `Safe zone arrival confirmed automatically`,
            iconBg: isDanger ? '#FEE2E2' : '#DDF1EE',
            iconStroke: isDanger ? '#DC2626' : '#0F7F72',
          });
        } else if (wasInside && !isInside) {
          alertsToCreate.push({
            type: isDanger ? 'danger' : 'departure',
            title: isDanger
              ? `${memberName} left danger zone ${zoneName}`
              : `${memberName} left ${zoneName}`,
            subtitle: isDanger
              ? 'Moved outside danger zone boundary'
              : 'Departed from saved place',
            iconBg: isDanger ? '#ECFDF5' : '#EFF6FF',
            iconStroke: isDanger ? '#059669' : '#2F5FD0',
          });
        }
      });

      const changed =
        !hasPrevState ||
        currInside.length !== prevInside.length ||
        currInside.some((id) => !prevInside.includes(id));

      if (changed) {
        await db.doc(`circles/${circleId}/memberStates/${memberId}`).set(
          {
            insideZoneIds: currInside,
            lastLat: lat,
            lastLng: lng,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      }

      if (alertsToCreate.length > 0) {
        await Promise.all(
          alertsToCreate.map((a) => {
            const ref = db.collection(`circles/${circleId}/alerts`).doc();
            return ref.set({
              id: ref.id,
              circleId,
              userId: memberId,
              userName: memberName,
              ...a,
              timestamp: nowMs,
            }).catch(() => {});
          })
        );
      }
    } catch {}
  }
);

// Approval-Based Circle Join via Invite Code
// Creates a PENDING join request and notifies all existing nest members.
// Anyone in the nest can accept or decline via `respondToJoinRequest`.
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

  // Check if already a member
  const memberIds = Array.isArray(circleData.memberIds) ? circleData.memberIds.map(String) : [];
  const existingMemberSnap = await db.doc(`circles/${circleId}/members/${uid}`).get();
  if (memberIds.includes(uid) || existingMemberSnap.exists || circleData.createdById === uid) {
    // Ensure user's circles link exists
    await db.doc(`users/${uid}/circles/${circleId}`).set(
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
    return {
      status: 'ALREADY_MEMBER',
      circleId,
      name: circleName,
      inviteCode: rawCode,
    };
  }

  const reqRef = db.doc(`circles/${circleId}/joinRequests/${uid}`);
  const existingReq = await reqRef.get();
  const wasAlreadyPending = existingReq.exists && existingReq.data()?.status === 'PENDING';

  const avatarUrl =
    meta.avatarUrl && String(meta.avatarUrl).startsWith('http')
      ? String(meta.avatarUrl).slice(0, 500)
      : null;
  const avatarColor = meta.avatarColor ? String(meta.avatarColor).slice(0, 20) : '#2F5FD0';
  const avatarInitial = meta.initial
    ? String(meta.initial).slice(0, 2)
    : displayName.charAt(0).toUpperCase() || 'M';
  const email = meta.email ? String(meta.email).slice(0, 120) : null;
  const phone = meta.phone ? String(meta.phone).slice(0, 40) : null;
  const nowMs = Date.now();

  const reqPayload = {
    id: uid,
    circleId,
    circleName,
    inviteCode: rawCode,
    requesterId: uid,
    requesterName: displayName,
    requesterRole: role,
    email,
    phone,
    avatarUrl,
    avatarColor,
    avatarInitial,
    status: 'PENDING',
    decidedById: null,
    decidedByName: null,
    timestamp: nowMs,
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  };

  const batch = db.batch();
  batch.set(reqRef, reqPayload, { merge: false });
  batch.set(
    db.doc(`users/${uid}/joinRequests/${circleId}`),
    {
      id: circleId,
      circleId,
      circleName,
      inviteCode: rawCode,
      requesterId: uid,
      status: 'PENDING',
      decidedByName: null,
      timestamp: nowMs,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    },
    { merge: false }
  );

  // Only emit a new alert/push if it wasn't already actively pending (prevents spam on double-tap)
  if (!wasAlreadyPending) {
    const alertRef = db.collection(`circles/${circleId}/alerts`).doc();
    batch.set(alertRef, {
      id: alertRef.id,
      circleId,
      userId: uid,
      userName: displayName,
      type: 'join_request',
      title: `${displayName} wants to join ${circleName}`,
      subtitle: `${role} requested access. Open Alerts or Family Members to accept or decline.`,
      timestamp: nowMs,
      iconBg: '#EFF6FF',
      iconStroke: '#2F5FD0',
      actionLabel: 'Review',
      dismissed: false,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
  }

  await batch.commit();

  return {
    status: 'PENDING',
    circleId,
    name: circleName,
    inviteCode: rawCode,
    requestId: uid,
    alreadyPending: wasAlreadyPending,
  };
});

// Any existing member of the Nest can APPROVE or DECLINE a pending join request.
// First decision wins via Firestore transaction.
exports.respondToJoinRequest = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Sign in required.');
  }
  const callerUid = request.auth.uid;
  const circleId = String(request.data?.circleId || '').trim();
  const requesterId = String(request.data?.requesterId || '').trim();
  const decision = String(request.data?.decision || '').trim().toUpperCase();

  if (!circleId || !requesterId || !['APPROVE', 'DECLINE'].includes(decision)) {
    throw new HttpsError(
      'invalid-argument',
      'circleId, requesterId, and decision (APPROVE or DECLINE) are required.'
    );
  }

  const circleRef = db.doc(`circles/${circleId}`);
  const reqRef = db.doc(`circles/${circleId}/joinRequests/${requesterId}`);
  const userReqRef = db.doc(`users/${requesterId}/joinRequests/${circleId}`);
  const callerMemberRef = db.doc(`circles/${circleId}/members/${callerUid}`);

  const outcome = await db.runTransaction(async (tx) => {
    const [circleSnap, reqSnap, callerMemberSnap, callerUserSnap] = await Promise.all([
      tx.get(circleRef),
      tx.get(reqRef),
      tx.get(callerMemberRef),
      tx.get(db.doc(`users/${callerUid}`)),
    ]);

    if (!circleSnap.exists) {
      throw new HttpsError('not-found', 'This Nest no longer exists.');
    }
    const circleData = circleSnap.data() || {};
    const memberIds = Array.isArray(circleData.memberIds) ? circleData.memberIds.map(String) : [];
    const isCallerMember =
      memberIds.includes(callerUid) ||
      callerMemberSnap.exists ||
      circleData.createdById === callerUid;

    if (!isCallerMember) {
      throw new HttpsError('permission-denied', 'Only members of this Nest can respond to join requests.');
    }

    if (!reqSnap.exists) {
      throw new HttpsError('not-found', 'Join request not found.');
    }

    const reqData = reqSnap.data() || {};
    if (reqData.status && reqData.status !== 'PENDING') {
      return {
        alreadyDecided: true,
        status: String(reqData.status),
        requesterName: String(reqData.requesterName || 'Member'),
        decidedByName: String(reqData.decidedByName || 'A member'),
        circleName: String(circleData.name || reqData.circleName || 'Family Nest'),
      };
    }

    const callerName = String(
      callerMemberSnap.data()?.name || callerUserSnap.data()?.name || 'A Nest member'
    ).trim();
    const circleName = String(circleData.name || reqData.circleName || 'Family Nest');
    const requesterName = String(reqData.requesterName || 'Member').trim();
    const requesterRole = String(reqData.requesterRole || 'Member').trim();
    const inviteCode = String(reqData.inviteCode || circleData.inviteCode || '').trim().toUpperCase();
    const nextStatus = decision === 'APPROVE' ? 'APPROVED' : 'DECLINED';
    const nowMs = Date.now();

    tx.update(reqRef, {
      status: nextStatus,
      decidedById: callerUid,
      decidedByName: callerName,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    tx.set(
      userReqRef,
      {
        id: circleId,
        circleId,
        circleName,
        inviteCode,
        requesterId,
        status: nextStatus,
        decidedByName: callerName,
        timestamp: nowMs,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    if (decision === 'APPROVE') {
      const memberRef = db.doc(`circles/${circleId}/members/${requesterId}`);
      tx.set(
        memberRef,
        {
          id: requesterId,
          circleId,
          userId: requesterId,
          role: requesterRole,
          name: requesterName,
          ...(reqData.email ? { email: String(reqData.email).slice(0, 150) } : {}),
          ...(reqData.phone ? { phone_number: String(reqData.phone).slice(0, 30), phoneNumber: String(reqData.phone).slice(0, 30) } : {}),
          color: reqData.avatarColor || '#2F5FD0',
          ...(reqData.avatarUrl ? { avatar_url: String(reqData.avatarUrl).slice(0, 500), avatarUrl: String(reqData.avatarUrl).slice(0, 500) } : {}),
          avatar_initial: reqData.avatarInitial || requesterName.charAt(0).toUpperCase() || 'M',
          isOrganizer: false,
          statusText: 'Joined nest',
          batteryPct: 100,
          joinedAt: admin.firestore.FieldValue.serverTimestamp(),
          lastSeen: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      tx.update(circleRef, {
        memberIds: admin.firestore.FieldValue.arrayUnion(requesterId),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      tx.set(
        db.doc(`users/${requesterId}/circles/${circleId}`),
        {
          id: circleId,
          circleId,
          name: circleName,
          role: requesterRole,
          inviteCode,
          joinedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      const alertRef = db.collection(`circles/${circleId}/alerts`).doc();
      tx.set(alertRef, {
        id: alertRef.id,
        circleId,
        userId: requesterId,
        userName: requesterName,
        type: 'arrival',
        title: `${requesterName} joined ${circleName}`,
        subtitle: `Accepted by ${callerName}`,
        timestamp: nowMs,
        iconBg: '#DCFCE7',
        iconStroke: '#059669',
        dismissed: false,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    }

    return {
      alreadyDecided: false,
      status: nextStatus,
      requesterName,
      decidedByName: callerName,
      circleName,
    };
  });

  // Direct FCM push notification to the requester
  if (!outcome.alreadyDecided) {
    try {
      const targets = await getTargetTokens(circleId, null, requesterId);
      if (targets.length > 0) {
        const isApproved = outcome.status === 'APPROVED';
        await sendMulticastAndPrune(targets, {
          notification: {
            title: isApproved ? `Welcome to ${outcome.circleName}!` : 'Join Request Declined',
            body: isApproved
              ? `${outcome.decidedByName} accepted your request to join.`
              : `${outcome.decidedByName} declined your request to join ${outcome.circleName}.`,
          },
          data: {
            type: isApproved ? 'JOIN_APPROVED' : 'JOIN_DECLINED',
            circleId,
          },
          android: {
            priority: 'high',
            notification: {
              channelId: 'safety-alerts',
              sound: 'default',
            },
          },
          apns: buildApnsPayload(false, true),
        });
      }
    } catch {}
  }

  return { ok: true, ...outcome };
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
  batch.delete(db.doc(`circles/${circleId}/locations/${uid}`));
  batch.delete(db.doc(`circles/${circleId}/memberStates/${uid}`));
  batch.delete(db.doc(`users/${uid}/circles/${circleId}`));
  batch.update(db.doc(`circles/${circleId}`), {
    memberIds: admin.firestore.FieldValue.arrayRemove(uid),
    organizerIds: admin.firestore.FieldValue.arrayRemove(uid),
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  });
  await batch.commit().catch(() => {});

  // Revoke and remove any active Guest Passes created by the departing member
  try {
    const passesSnap = await db
      .collection(`circles/${circleId}/guestPasses`)
      .where('createdById', '==', uid)
      .get();
    if (!passesSnap.empty) {
      const passBatch = db.batch();
      passesSnap.forEach((docSnap) => {
        const token = String(docSnap.data()?.token || '').trim().toUpperCase();
        passBatch.update(docSnap.ref, {
          isRevoked: true,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        if (token) {
          passBatch.delete(db.doc(`guestPasses/${token}`));
        }
      });
      await passBatch.commit().catch(() => {});
    }
  } catch {}

  return { ok: true };
});

async function deleteByQuery(q) {
  const snap = await q.limit(200).get().catch(() => null);
  if (!snap || snap.empty) return;
  const batch = db.batch();
  snap.forEach((d) => batch.delete(d.ref));
  await batch.commit().catch(() => {});
}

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
    batch.delete(db.doc(`circles/${circleId}/locations/${uid}`));
    batch.delete(db.doc(`circles/${circleId}/memberStates/${uid}`));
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
  await deleteByQuery(db.collection('guestPasses').where('circleId', '==', circleId)).catch(() => {});
  await db.recursiveDelete(circleRef);
  try {
    await admin.storage().bucket().deleteFiles({ prefix: `circles/${circleId}/` });
  } catch {}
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
      ...(t.userId ? { userId: String(t.userId) } : {}),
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

function getLocalTimeInfo(dateObj, timeZone) {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timeZone || 'UTC',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(dateObj);
    const get = (t) => parts.find((p) => p.type === t)?.value || '00';
    const hour = parseInt(get('hour'), 10) % 24;
    const minute = parseInt(get('minute'), 10);
    return {
      dateKey: `${get('year')}-${get('month')}-${get('day')}`,
      minutesOfDay: hour * 60 + minute,
    };
  } catch {
    return {
      dateKey: dateObj.toISOString().split('T')[0],
      minutesOfDay: dateObj.getUTCHours() * 60 + dateObj.getUTCMinutes(),
    };
  }
}

// Scheduled Elderly Care Overdue Check-In Monitor (timezone-aware, runs every 15 minutes)
exports.checkOverdueElderlyCheckIns = onSchedule('every 15 minutes', async () => {
  const snap = await db
    .collectionGroup('elderlyCheckIns')
    .where('enabled', '==', true)
    .where('status', '==', 'OK')
    .get()
    .catch(() => null);

  if (!snap || snap.empty) return;

  const now = new Date();

  for (const docSnap of snap.docs) {
    const ci = docSnap.data() || {};
    const circleId = ci.circleId || docSnap.ref.parent?.parent?.id;
    if (!circleId) continue;

    // Resolve senior member's local IANA timezone (defaults to UTC)
    let tz = ci.timezone || 'UTC';
    if (ci.memberUserId && (!ci.timezone || ci.timezone === 'UTC')) {
      const sSnap = await db.doc(`users/${ci.memberUserId}/settings/notifications`).get().catch(() => null);
      if (sSnap?.exists && sSnap.data()?.timezone) tz = String(sSnap.data().timezone);
    }
    const localNow = getLocalTimeInfo(now, tz);
    const cutoffMin = Number(ci.cutoffHour ?? 10) * 60 + Number(ci.cutoffMinute ?? 0);
    const graceMin = Number(ci.graceMinutes ?? 30);
    if (localNow.minutesOfDay < cutoffMin + graceMin) continue;

    const lastRaw = ci.lastCheckInAt;
    const lastMs =
      lastRaw && typeof lastRaw.toMillis === 'function'
        ? lastRaw.toMillis()
        : lastRaw
        ? new Date(lastRaw).getTime()
        : 0;
    if (lastMs > 0) {
      const localLast = getLocalTimeInfo(new Date(lastMs), tz);
      if (localLast.dateKey === localNow.dateKey) continue;
    }

    await docSnap.ref.update({
      status: 'OVERDUE',
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    }).catch(() => {});

    const memberName = String(ci.memberName || 'Senior member');
    const alertRef = db.collection(`circles/${circleId}/alerts`).doc();
    await alertRef.set({
      id: alertRef.id,
      circleId,
      ...(ci.memberUserId ? { userId: String(ci.memberUserId) } : {}),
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

// Daily TTL cleanup for expired guestPasses, hazards, old calls, and 30d+ history
exports.cleanupExpiredData = onSchedule('every 24 hours', async () => {
  const now = Date.now();
  const oneDayAgo = new Date(now - 24 * 3600000);
  const sevenDaysAgo = new Date(now - 7 * 24 * 3600000);
  const thirtyDaysAgo = new Date(now - 30 * 24 * 3600000);

  await Promise.all([
    deleteByQuery(db.collection('guestPasses').where('expiresAt', '<', admin.firestore.Timestamp.fromDate(oneDayAgo))),
    deleteByQuery(db.collectionGroup('hazards').where('expiresAt', '<', new Date(now).toISOString())),
    deleteByQuery(db.collectionGroup('calls').where('createdAt', '<', admin.firestore.Timestamp.fromDate(sevenDaysAgo))),
    deleteByQuery(db.collectionGroup('trips').where('createdAt', '<', admin.firestore.Timestamp.fromDate(thirtyDaysAgo))),
    deleteByQuery(db.collectionGroup('routeDays').where('updatedAt', '<', admin.firestore.Timestamp.fromDate(thirtyDaysAgo))),
    deleteByQuery(db.collectionGroup('timeline').where('timestamp', '<', thirtyDaysAgo.getTime())),
  ]);
});

// Multimodal AI Family Assistant (Text + Voice Audio via Gemini 2.5 Flash)
exports.aiFamilyAssistant = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Sign in required to use AI Assistant.');
  }
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return { fallbackToLocal: true };
  }

  const message = String(request.data?.message || '').trim();
  const audioBase64 = request.data?.audioBase64 ? String(request.data.audioBase64) : '';
  const rawMime = String(request.data?.audioMimeType || 'audio/mp4').toLowerCase().trim();
  const ALLOWED_AUDIO_MIMES = new Set([
    'audio/mp4',
    'audio/m4a',
    'audio/mpeg',
    'audio/wav',
    'audio/webm',
    'audio/ogg',
    'audio/aac',
  ]);
  const audioMimeType = ALLOWED_AUDIO_MIMES.has(rawMime) ? rawMime : 'audio/mp4';
  const history = Array.isArray(request.data?.history) ? request.data.history.slice(-10) : [];
  const context = request.data?.context || {};

  if (!message && !audioBase64) {
    throw new HttpsError('invalid-argument', 'Provide a text message or voice command audio.');
  }
  if (message.length > 2000) {
    throw new HttpsError('invalid-argument', 'Message exceeds maximum allowed length (2000 characters).');
  }
  if (audioBase64.length > 2_500_000) {
    throw new HttpsError('invalid-argument', 'Voice command audio exceeds maximum allowed size (~1.8 MB).');
  }

  // Enforce per-user daily AI usage quota (25 free / 500 pro)
  const uid = request.auth.uid;
  const dayKey = new Date().toISOString().slice(0, 10);
  const entSnap = await db.doc(`users/${uid}/entitlements/subscription`).get().catch(() => null);
  const ent = entSnap?.exists ? entSnap.data() || {} : {};
  const plan = String(ent.plan || 'free').toLowerCase();
  const isPro = ent.active !== false && (plan === 'pro' || plan === 'family_plus' || plan === 'premium');
  const dailyLimit = isPro ? 500 : 25;
  const usageRef = db.doc(`users/${uid}/aiUsage/${dayKey}`);
  const allowed = await db.runTransaction(async (tx) => {
    const usageSnap = await tx.get(usageRef);
    const count = usageSnap.exists ? Number(usageSnap.data()?.count || 0) : 0;
    if (count >= dailyLimit) return false;
    tx.set(
      usageRef,
      {
        count: count + 1,
        dayKey,
        limit: dailyLimit,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    return true;
  });
  if (!allowed) {
    throw new HttpsError('resource-exhausted', `Daily AI assistant limit (${dailyLimit}) reached. Try again tomorrow.`);
  }

  const systemPrompt = [
    'You are the OUR NEST family app AI assistant. You can answer questions about the family AND execute any app action directly.',
    'Always respond ONLY with valid JSON matching this exact schema (no markdown fences):',
    '{',
    '  "transcript": "string (if audio was given, exact words spoken; else empty)",',
    '  "reply": "string (short friendly response or follow-up question)",',
    '  "action": { "type": "none|add_pantry_item|add_grocery_item|add_task|add_calendar_event|add_expense|add_subscription|add_meal|add_recipe|add_note|add_special_day|add_timetable|add_prescription|add_senior_suggestion|send_message|start_walk_home|toggle_ghost_mode", "payload": {} },',
    '  "needsFollowUp": false',
    '}',
    'Rules:',
    '- If the user asks to add/create something and key details are missing (e.g. "add milk to pantry" without quantity/expiry), set action.type="none", needsFollowUp=true, and ask a crisp follow-up question for the missing details (e.g. quantity, expiry or "skip").',
    '- Once you have enough details (or the user says "skip"), emit the executable action.type and payload.',
    'Family context JSON: ' + JSON.stringify(context).slice(0, 6000),
  ].join('\n');

  const userParts = [];
  if (audioBase64) {
    userParts.push({
      inlineData: {
        mimeType: audioMimeType,
        data: audioBase64,
      },
    });
    userParts.push({
      text: message || 'Transcribe this voice command into "transcript" and respond/act accordingly.',
    });
  } else {
    userParts.push({ text: message });
  }

  const contents = [
    ...history.map((h) => ({
      role: h.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: String(h.text || '').slice(0, 600) }],
    })),
    { role: 'user', parts: userParts },
  ];

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents,
        generationConfig: {
          temperature: 0.3,
          responseMimeType: 'application/json',
        },
      }),
    });
    if (!res.ok) {
      return { fallbackToLocal: true };
    }
    const json = await res.json();
    const text = json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const parsed = JSON.parse(text);
    return {
      fallbackToLocal: false,
      transcript: String(parsed.transcript || ''),
      reply: String(parsed.reply || 'Done!'),
      action: parsed.action || { type: 'none', payload: {} },
      needsFollowUp: Boolean(parsed.needsFollowUp),
    };
  } catch {
    return { fallbackToLocal: true };
  }
});

// Atomic Account Data Deletion (cleans up all circle memberships, locations, subcollections & avatar Storage)
exports.deleteUserAccountData = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Sign in required.');
  }
  const uid = request.auth.uid;
  const passedCircleIds = Array.isArray(request.data?.circleIds) ? request.data.circleIds.map(String) : [];

  const userCirclesSnap = await db.collection(`users/${uid}/circles`).get().catch(() => null);
  const circleIdSet = new Set(passedCircleIds.filter(Boolean));
  if (userCirclesSnap) {
    userCirclesSnap.forEach((d) => {
      const cid = d.data()?.circleId || d.id;
      if (cid) circleIdSet.add(String(cid));
    });
  }

  await Promise.all(
    [...circleIdSet].map(async (cid) => {
      const batch = db.batch();
      batch.delete(db.doc(`circles/${cid}/members/${uid}`));
      batch.delete(db.doc(`circles/${cid}/locations/${uid}`));
      batch.delete(db.doc(`circles/${cid}/memberStates/${uid}`));
      batch.update(db.doc(`circles/${cid}`), {
        memberIds: admin.firestore.FieldValue.arrayRemove(uid),
        organizerIds: admin.firestore.FieldValue.arrayRemove(uid),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
      await batch.commit().catch(() => {});

      // Clean up user-owned routeDays, trips, and guestPasses in this circle
      await Promise.all([
        deleteByQuery(db.collection(`circles/${cid}/routeDays`).where('userId', '==', uid)).catch(() => {}),
        deleteByQuery(db.collection(`circles/${cid}/trips`).where('userId', '==', uid)).catch(() => {}),
        (async () => {
          const passesSnap = await db
            .collection(`circles/${cid}/guestPasses`)
            .where('createdById', '==', uid)
            .get()
            .catch(() => null);
          if (passesSnap && !passesSnap.empty) {
            const pBatch = db.batch();
            passesSnap.forEach((pDoc) => {
              const token = String(pDoc.data()?.token || '').trim().toUpperCase();
              pBatch.delete(pDoc.ref);
              if (token) pBatch.delete(db.doc(`guestPasses/${token}`));
            });
            await pBatch.commit().catch(() => {});
          }
        })(),
      ]);
    })
  );

  // Recursively delete /users/{uid} and all subcollections (circles, fcmTokens, settings, entitlements)
  await db.recursiveDelete(db.doc(`users/${uid}`)).catch(() => {});

  // Delete avatar files from Firebase Storage
  try {
    await admin.storage().bucket().deleteFiles({ prefix: `users/${uid}/avatar/` });
  } catch {}

  return { ok: true, cleanedCircles: circleIdSet.size };
});

// Subscription Entitlements Read Endpoint (Admin SDK / billing webhook writes /entitlements/subscription)
exports.getSubscriptionEntitlements = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Sign in required.');
  }
  const uid = request.auth.uid;
  const snap = await db.doc(`users/${uid}/entitlements/subscription`).get().catch(() => null);
  const d = snap?.exists ? snap.data() || {} : {};
  const plan = String(d.plan || 'free').toLowerCase();
  const active = d.active !== false;
  const isPro = active && (plan === 'pro' || plan === 'family_plus' || plan === 'premium');
  return {
    plan: isPro ? plan : 'free',
    active: true,
    historyDays: isPro ? 30 : 15,
    maxGeofences: isPro ? 50 : 5,
    aiDailyLimit: isPro ? 500 : 25,
    expiresAt: d.expiresAt || null,
  };
});

// Cached server-side Open-Meteo weather proxy (10-min cache per rounded coordinate cell)
const MAX_CACHE_ENTRIES = 500;
function setBoundedCache(map, key, value) {
  if (map.size >= MAX_CACHE_ENTRIES && !map.has(key)) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) map.delete(oldestKey);
  }
  map.set(key, value);
}

const weatherCache = new Map();
exports.getWeatherAndAlerts = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Sign in required.');
  }
  const lat = Number(request.data?.latitude);
  const lng = Number(request.data?.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    throw new HttpsError('invalid-argument', 'Valid latitude (-90..90) and longitude (-180..180) required.');
  }
  const key = `${lat.toFixed(2)},${lng.toFixed(2)}`;
  const cached = weatherCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m&timezone=auto`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new HttpsError('unavailable', 'Weather service temporarily unavailable.');
  }
  const json = await res.json();
  const cur = json.current || {};
  const wcode = Number(cur.weather_code || 0);
  const isSevere = wcode >= 80 || Number(cur.wind_speed_10m || 0) >= 55;
  const payload = {
    temperatureC: Math.round(Number(cur.temperature_2m ?? 0)),
    feelsLikeC: Math.round(Number(cur.apparent_temperature ?? cur.temperature_2m ?? 0)),
    humidityPct: Math.round(Number(cur.relative_humidity_2m ?? 0)),
    windKmh: Math.round(Number(cur.wind_speed_10m ?? 0)),
    precipitationMm: Number(cur.precipitation ?? 0),
    weatherCode: wcode,
    isSevere,
    fetchedAt: Date.now(),
  };
  setBoundedCache(weatherCache, key, { data: payload, expiresAt: Date.now() + 10 * 60 * 1000 });
  return payload;
});

// Cached server-side road routing proxy (supports custom ROUTING_API_URL env var)
const routeCache = new Map();
exports.getRoadRoute = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Sign in required.');
  }
  const coords = Array.isArray(request.data?.coords) ? request.data.coords : [];
  const profile = request.data?.profile === 'walking' ? 'foot' : 'driving';
  if (coords.length < 2) {
    throw new HttpsError('invalid-argument', 'At least 2 coordinates are required.');
  }
  const trimmed = coords.slice(0, 25);
  for (const c of trimmed) {
    const clat = Number(c?.lat);
    const clng = Number(c?.lng);
    if (!Number.isFinite(clat) || !Number.isFinite(clng) || clat < -90 || clat > 90 || clng < -180 || clng > 180) {
      throw new HttpsError('invalid-argument', 'All coordinates must have valid lat (-90..90) and lng (-180..180).');
    }
  }
  const coordStr = trimmed.map((c) => `${Number(c.lng).toFixed(5)},${Number(c.lat).toFixed(5)}`).join(';');
  const cacheKey = `${profile}:${coordStr}`;
  const cached = routeCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }
  const baseUrl = (process.env.ROUTING_API_URL || 'https://router.project-osrm.org').replace(/\/+$/, '');
  const url = `${baseUrl}/route/v1/${profile}/${coordStr}?overview=full&geometries=geojson`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new HttpsError('unavailable', 'Routing service temporarily unavailable.');
  }
  const json = await res.json();
  const points = (json?.routes?.[0]?.geometry?.coordinates || []).map(([lng, lat]) => ({ lat, lng }));
  const payload = { points, distanceMeters: json?.routes?.[0]?.distance || 0, durationSec: json?.routes?.[0]?.duration || 0 };
  setBoundedCache(routeCache, cacheKey, { data: payload, expiresAt: Date.now() + 30 * 60 * 1000 });
  return payload;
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
