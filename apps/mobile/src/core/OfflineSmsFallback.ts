import { Linking, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CircleMember, DeviceLocationPing } from '../types';
import { FamilyIceCard } from './FamilyHubService';

const STORAGE_KEYS = {
  SMS_CONTACTS: '@safefamily_offline_sms_contacts',
  LAST_BREADCRUMB: '@safefamily_last_breadcrumb',
};

export interface StoredBreadcrumb {
  latitude: number;
  longitude: number;
  batteryPct: number;
  timestamp: number;
}

export class OfflineSmsFallback {
  public static async saveLastBreadcrumb(ping: DeviceLocationPing): Promise<void> {
    if (!Number.isFinite(ping.latitude) || !Number.isFinite(ping.longitude)) return;
    const payload: StoredBreadcrumb = {
      latitude: Number(ping.latitude.toFixed(6)),
      longitude: Number(ping.longitude.toFixed(6)),
      batteryPct: Math.max(0, Math.min(100, Math.round(ping.battery_percentage ?? 100))),
      timestamp: ping.timestamp_epoch_ms || Date.now(),
    };
    await AsyncStorage.setItem(STORAGE_KEYS.LAST_BREADCRUMB, JSON.stringify(payload)).catch(() => {});
  }

  public static async getLastBreadcrumb(): Promise<StoredBreadcrumb | null> {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEYS.LAST_BREADCRUMB);
      if (!raw) return null;
      return JSON.parse(raw) as StoredBreadcrumb;
    } catch {
      return null;
    }
  }

  public static async saveEmergencySmsContacts(phones: string[]): Promise<void> {
    const cleaned = phones.map((p) => p.trim()).filter(Boolean);
    await AsyncStorage.setItem(STORAGE_KEYS.SMS_CONTACTS, JSON.stringify(cleaned)).catch(() => {});
  }

  public static async getEmergencySmsContacts(
    fallbackMembers: CircleMember[] = [],
    iceCards: FamilyIceCard[] = []
  ): Promise<string[]> {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEYS.SMS_CONTACTS);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}

    const set = new Set<string>();
    fallbackMembers.forEach((m) => {
      const phone = m.phone_number?.trim();
      if (phone && phone !== '+15550000000') set.add(phone);
    });
    iceCards.forEach((card) => {
      (card.emergencyContacts || []).forEach((c) => {
        if (c.phone?.trim()) set.add(c.phone.trim());
      });
    });
    return Array.from(set).slice(0, 5);
  }

  public static buildSosSmsBody(
    userName: string,
    lat: number,
    lng: number,
    batteryPct: number,
    timestamp: number = Date.now()
  ): string {
    const timeStr = new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const mapLink = `https://maps.google.com/?q=${lat.toFixed(6)},${lng.toFixed(6)}`;
    return `SOS EMERGENCY from ${userName} (${timeStr}). Last known GPS: ${lat.toFixed(5)}, ${lng.toFixed(5)} | Battery: ${Math.round(batteryPct)}% | Map: ${mapLink} (Sent via OUR NEST Offline SMS Fallback)`;
  }

  public static async dispatchOfflineSosSms(phones: string[], body: string): Promise<boolean> {
    const recipientStr = phones.filter(Boolean).join(Platform.OS === 'ios' ? ',' : ';');
    const sep = Platform.OS === 'ios' ? '&' : '?';
    const url = `sms:${recipientStr}${sep}body=${encodeURIComponent(body)}`;
    try {
      const can = await Linking.canOpenURL(url);
      if (can) {
        await Linking.openURL(url);
        return true;
      }
      await Linking.openURL(url);
      return true;
    } catch {
      return false;
    }
  }
}
