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
    Notifications.setNotificationChannelAsync('reminders', {
      name: 'Tasks & Medicine Alarms',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 350, 200, 350],
      lightColor: '#059669',
      sound: 'default',
    }).catch(() => {}),
  ]);
}

let notifInitInFlight = false;
let notifPromptedThisSession = false;

export const NotificationService = {
  async initAndRegisterToken(userId: string): Promise<string | null> {
    if (!userId || notifInitInFlight) return null;
    notifInitInFlight = true;
    try {
      await ensureChannels();
      const existing = await Notifications.getPermissionsAsync();
      let status = existing.status;
      if (status !== 'granted' && existing.canAskAgain !== false && !notifPromptedThisSession) {
        notifPromptedThisSession = true;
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
    } finally {
      notifInitInFlight = false;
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

  async ensureReminderPermission(): Promise<boolean> {
    try {
      await ensureChannels();
      const existing = await Notifications.getPermissionsAsync();
      if (existing.status === 'granted') return true;
      const req = await Notifications.requestPermissionsAsync();
      return req.status === 'granted';
    } catch {
      return false;
    }
  },

  async scheduleTaskReminder(params: {
    title: string;
    assignedTo: string;
    triggerDate: Date;
    repeatRule?: 'none' | 'daily' | 'weekdays' | 'weekly' | 'custom';
    repeatDays?: number[];
  }): Promise<string[]> {
    try {
      const ok = await this.ensureReminderPermission();
      if (!ok) return [];
      const { title, assignedTo, triggerDate, repeatRule = 'none', repeatDays } = params;
      const hour = triggerDate.getHours();
      const minute = triggerDate.getMinutes();
      const dayLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      const uniqueDays = Array.isArray(repeatDays)
        ? Array.from(new Set(repeatDays.filter((d) => d >= 0 && d <= 6))).sort((a, b) => a - b)
        : [];
      const repeatLabel =
        uniqueDays.length === 7
          ? 'Every day'
          : uniqueDays.length > 0
          ? uniqueDays.map((d) => dayLabels[d]).join(', ')
          : repeatRule !== 'none'
          ? repeatRule
          : '';
      const bodyText = `Assigned to ${assignedTo}${repeatLabel ? ` · ${repeatLabel}` : ''}`;

      if (uniqueDays.length === 7) {
        const id = await Notifications.scheduleNotificationAsync({
          content: {
            title: `Task Reminder: ${title}`,
            body: bodyText,
            sound: true,
            ...(Platform.OS === 'android' ? { channelId: 'reminders' } : {}),
          } as any,
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DAILY,
            hour,
            minute,
            channelId: Platform.OS === 'android' ? 'reminders' : undefined,
          } as any,
        });
        return [id];
      }

      if (uniqueDays.length > 0) {
        const ids: string[] = [];
        for (const day of uniqueDays) {
          const id = await Notifications.scheduleNotificationAsync({
            content: {
              title: `Task Reminder: ${title}`,
              body: bodyText,
              sound: true,
              ...(Platform.OS === 'android' ? { channelId: 'reminders' } : {}),
            } as any,
            trigger: {
              type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
              weekday: day + 1,
              hour,
              minute,
              channelId: Platform.OS === 'android' ? 'reminders' : undefined,
            } as any,
          });
          ids.push(id);
        }
        return ids;
      }

      let trigger: any;
      if (repeatRule === 'daily' || repeatRule === 'weekdays') {
        trigger = {
          type: Notifications.SchedulableTriggerInputTypes.DAILY,
          hour,
          minute,
          channelId: Platform.OS === 'android' ? 'reminders' : undefined,
        };
      } else if (repeatRule === 'weekly') {
        trigger = {
          type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
          weekday: triggerDate.getDay() + 1,
          hour,
          minute,
          channelId: Platform.OS === 'android' ? 'reminders' : undefined,
        };
      } else {
        const diffSec = Math.max(5, Math.round((triggerDate.getTime() - Date.now()) / 1000));
        trigger = {
          type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
          seconds: diffSec,
          repeats: false,
          channelId: Platform.OS === 'android' ? 'reminders' : undefined,
        };
      }

      const id = await Notifications.scheduleNotificationAsync({
        content: {
          title: `Task Reminder: ${title}`,
          body: bodyText,
          sound: true,
          ...(Platform.OS === 'android' ? { channelId: 'reminders' } : {}),
        } as any,
        trigger,
      });
      return [id];
    } catch {
      return [];
    }
  },

  async scheduleMedicineReminders(params: {
    memberName: string;
    medicationName: string;
    dosage: string;
    scheduleTimes: string;
  }): Promise<string[]> {
    try {
      const ok = await this.ensureReminderPermission();
      if (!ok) return [];
      const tokens = params.scheduleTimes
        .split(/[,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const ids: string[] = [];

      for (const tok of tokens) {
        const m = tok.match(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?/i);
        if (!m) continue;
        let hr = parseInt(m[1], 10);
        const min = m[2] ? parseInt(m[2], 10) : 0;
        const ap = m[3]?.toUpperCase();
        if (ap === 'PM' && hr < 12) hr += 12;
        if (ap === 'AM' && hr === 12) hr = 0;
        if (hr < 0 || hr > 23 || min < 0 || min > 59) continue;

        const id = await Notifications.scheduleNotificationAsync({
          content: {
            title: `Medicine Alarm: ${params.medicationName}`,
            body: `Time for ${params.memberName}'s dose (${params.dosage}). Open Senior Care to confirm taken.`,
            sound: true,
            ...(Platform.OS === 'android' ? { channelId: 'reminders' } : {}),
          } as any,
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DAILY,
            hour: hr,
            minute: min,
            channelId: Platform.OS === 'android' ? 'reminders' : undefined,
          } as any,
        });
        ids.push(id);
      }
      return ids;
    } catch {
      return [];
    }
  },

  async cancelScheduledNotification(id?: string | null) {
    if (!id) return;
    try {
      await Notifications.cancelScheduledNotificationAsync(id);
    } catch {}
  },

  async cancelScheduledNotifications(ids?: string[]) {
    if (!ids || ids.length === 0) return;
    await Promise.all(ids.map((id) => this.cancelScheduledNotification(id)));
  },
};
