const admin = require('firebase-admin');
const { onDocumentCreated } = require('firebase-functions/v2/firestore');
const { onCall, HttpsError } = require('firebase-functions/v2/https');

admin.initializeApp();
const db = admin.firestore();

const INVALID_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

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

  const userSnaps = await Promise.all(
    filtered.map((uid) => db.doc(`users/${uid}`).get().catch(() => null))
  );

  const targets = [];
  userSnaps.forEach((snap, idx) => {
    if (!snap || !snap.exists) return;
    const token = snap.data()?.fcmToken;
    if (typeof token === 'string' && token.trim().length > 0) {
      targets.push({ uid: filtered[idx], token: token.trim() });
    }
  });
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
      prunePromises.push(
        db.doc(`users/${targets[i].uid}`).update({
          fcmToken: admin.firestore.FieldValue.delete(),
        }).catch(() => {})
      );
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
    });
  }
);

exports.onAlertCreated = onDocumentCreated(
  'circles/{circleId}/alerts/{alertId}',
  async (event) => {
    const data = event.data?.data();
    if (!data) return;
    const { circleId, alertId } = event.params;
    const targets = await getTargetTokens(circleId, data.userId || null);
    if (targets.length === 0) return;

    const alertType = String(data.type || '').toLowerCase();
    const isCritical = ['sos', 'crash', 'emergency'].includes(alertType);
    const isHigh = isCritical || ['geofence', 'arrival', 'departure', 'speed'].includes(alertType);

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
    });
  }
);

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
