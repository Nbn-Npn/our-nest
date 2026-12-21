import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { FirebaseService } from './firebase';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

let channelsInitialized = false;

async function ensureChannels() {
  if (channelsInitialized || Platform.OS !== 'android') return;
  channelsInitialized = true;
  await Promise.all([
    Notifications.setNotificationChannelAsync('sos-critical', {
      name: 'SOS & Emergency Alerts',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 400, 200, 400, 200, 600],
      lightColor: '#DC2626',
      bypassDnd: true,
    }).catch(() => {}),
    Notifications.setNotificationChannelAsync('calls', {
      name: 'Incoming Family Calls',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 500, 300, 500],
      lightColor: '#2F5FD0',
    }).catch(() => {}),
    Notifications.setNotificationChannelAsync('safety-alerts', {
      name: 'Safety & Place Alerts',
      importance: Notifications.AndroidImportance.HIGH,
      lightColor: '#0F7F72',
    }).catch(() => {}),
    Notifications.setNotificationChannelAsync('chat-messages', {
      name: 'Family Chat & Voice Notes',
      importance: Notifications.AndroidImportance.DEFAULT,
      lightColor: '#2F5FD0',
    }).catch(() => {}),
  ]);
}

export const NotificationService = {
  async initAndRegisterToken(userId: string): Promise<string | null> {
    if (!userId) return null;
    try {
      await ensureChannels();
      const existing = await Notifications.getPermissionsAsync();
      let status = existing.status;
      if (status !== 'granted') {
        const req = await Notifications.requestPermissionsAsync();
        status = req.status;
      }
      if (status !== 'granted') return null;

      const deviceToken = await Notifications.getDevicePushTokenAsync().catch(() => null);
      const tokenStr =
        typeof deviceToken?.data === 'string' && deviceToken.data.length > 0
          ? deviceToken.data
          : null;
      if (tokenStr) {
        await FirebaseService.saveUserFcmToken(userId, tokenStr).catch(() => {});
      }
      return tokenStr;
    } catch {
      return null;
    }
  },

  async notifyIncomingMessage(senderName: string, body: string, isVoice: boolean = false) {
    try {
      await ensureChannels();
      await Notifications.scheduleNotificationAsync({
        content: {
          title: isVoice ? `Voice note from ${senderName}` : senderName,
          body: body || (isVoice ? 'Tap to listen' : 'Sent a message'),
          sound: true,
          ...(Platform.OS === 'android' ? { channelId: 'chat-messages' } : {}),
        } as any,
        trigger: null,
      });
    } catch {}
  },

  async notifyIncomingCall(callerName: string) {
    try {
      await ensureChannels();
      await Notifications.scheduleNotificationAsync({
        content: {
          title: `Incoming Family Call`,
          body: `${callerName} is calling you on OUR NEST`,
          sound: true,
          ...(Platform.OS === 'android' ? { channelId: 'calls' } : {}),
        } as any,
        trigger: null,
      });
    } catch {}
  },

  async notifyAlert(title: string, body: string, isCritical: boolean = false) {
    try {
      await ensureChannels();
      await Notifications.scheduleNotificationAsync({
        content: {
          title,
          body,
          sound: true,
          ...(Platform.OS === 'android'
            ? { channelId: isCritical ? 'sos-critical' : 'safety-alerts' }
            : {}),
        } as any,
        trigger: null,
      });
    } catch {}
  },
};
