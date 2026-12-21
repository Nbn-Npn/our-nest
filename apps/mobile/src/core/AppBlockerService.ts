import { NativeModules, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { KidAppControlProfile } from './FamilyHubService';

const STORAGE_KEY_ENFORCED_KID = '@ournest_enforced_kid_profile';

export interface AppBlockerPermissions {
  accessibilityEnabled: boolean;
  usageStatsEnabled: boolean;
  overlayEnabled: boolean;
}

export interface InstalledAppInfo {
  name: string;
  packageName: string;
}

interface NativeAppBlockerBridge {
  getPermissionsStatus(): Promise<AppBlockerPermissions>;
  openAccessibilitySettings(): void;
  openUsageAccessSettings(): void;
  openOverlaySettings(): void;
  syncPolicy(policyJson: string): Promise<boolean>;
  getTodayUsageStats(packageNamesJson: string): Promise<string>;
  getInstalledUserApps(): Promise<string>;
}

const nativeBridge: NativeAppBlockerBridge | undefined =
  Platform.OS === 'android' ? NativeModules.OurNestAppBlocker : undefined;

const KNOWN_PACKAGES: Array<{ match: RegExp; pkg: string }> = [
  { match: /youtube\s*kids/i, pkg: 'com.google.android.apps.youtube.kids' },
  { match: /youtube/i, pkg: 'com.google.android.youtube' },
  { match: /instagram/i, pkg: 'com.instagram.android' },
  { match: /tiktok|musically/i, pkg: 'com.zhiliaoapp.musically' },
  { match: /snapchat/i, pkg: 'com.snapchat.android' },
  { match: /roblox/i, pkg: 'com.roblox.client' },
  { match: /minecraft/i, pkg: 'com.mojang.minecraftpe' },
  { match: /free\s*fire/i, pkg: 'com.dts.freefireth' },
  { match: /pubg|bgmi/i, pkg: 'com.tencent.ig' },
  { match: /clash\s*royale/i, pkg: 'com.supercell.clashroyale' },
  { match: /brawl\s*stars/i, pkg: 'com.supercell.brawlstars' },
  { match: /discord/i, pkg: 'com.discord' },
  { match: /facebook|fb\b/i, pkg: 'com.facebook.katana' },
  { match: /messenger/i, pkg: 'com.facebook.orca' },
  { match: /whatsapp/i, pkg: 'com.whatsapp' },
  { match: /telegram/i, pkg: 'org.telegram.messenger' },
  { match: /twitter|\bx\b/i, pkg: 'com.twitter.android' },
  { match: /reddit/i, pkg: 'com.reddit.frontpage' },
  { match: /netflix/i, pkg: 'com.netflix.mediaclient' },
  { match: /disney/i, pkg: 'com.disney.disneyplus' },
  { match: /prime\s*video/i, pkg: 'com.amazon.avod.thirdpartyclient' },
  { match: /twitch/i, pkg: 'tv.twitch.android.app' },
  { match: /spotify/i, pkg: 'com.spotify.music' },
  { match: /chrome|browser/i, pkg: 'com.android.chrome' },
  { match: /firefox/i, pkg: 'org.mozilla.firefox' },
  { match: /duolingo/i, pkg: 'com.duolingo' },
  { match: /khan\s*academy/i, pkg: 'org.khanacademy.android' },
  { match: /pinterest/i, pkg: 'com.pinterest' },
];

export function resolveKnownPackageName(appName: string): string | undefined {
  const clean = appName.trim();
  if (!clean) return undefined;
  if (/^[a-z][a-z0-9_]*(\.[a-z0-9_]+)+$/i.test(clean)) {
    return clean;
  }
  const hit = KNOWN_PACKAGES.find((entry) => entry.match.test(clean));
  return hit?.pkg;
}

function parseClockToMinutes(raw: string): number | null {
  const m = raw.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?$/i);
  if (!m) return null;
  let hour = parseInt(m[1], 10);
  const minute = m[2] ? parseInt(m[2], 10) : 0;
  const period = m[3]?.toUpperCase();
  if (Number.isNaN(hour) || Number.isNaN(minute) || minute < 0 || minute > 59) return null;
  if (period === 'PM' && hour < 12) hour += 12;
  if (period === 'AM' && hour === 12) hour = 0;
  if (hour < 0 || hour > 23) return null;
  return hour * 60 + minute;
}

export function parseBedtimeWindow(windowStr?: string): { startMinutes: number; endMinutes: number } {
  const fallback = { startMinutes: 21 * 60 + 30, endMinutes: 6 * 60 + 30 };
  if (!windowStr) return fallback;
  const parts = windowStr.split(/\s*[–—-]\s*/);
  if (parts.length !== 2) return fallback;
  const start = parseClockToMinutes(parts[0]);
  const end = parseClockToMinutes(parts[1]);
  if (start === null || end === null) return fallback;
  return { startMinutes: start, endMinutes: end };
}

export const AppBlockerService = {
  isSupported(): boolean {
    return Platform.OS === 'android' && Boolean(nativeBridge);
  },

  async getEnforcedKidName(): Promise<string | null> {
    try {
      const value = await AsyncStorage.getItem(STORAGE_KEY_ENFORCED_KID);
      return value && value.trim().length > 0 ? value.trim() : null;
    } catch {
      return null;
    }
  },

  async setEnforcedKidName(kidName: string | null): Promise<void> {
    try {
      if (kidName && kidName.trim().length > 0) {
        await AsyncStorage.setItem(STORAGE_KEY_ENFORCED_KID, kidName.trim());
      } else {
        await AsyncStorage.removeItem(STORAGE_KEY_ENFORCED_KID);
      }
    } catch {}
  },

  async getPermissionsStatus(): Promise<AppBlockerPermissions> {
    if (!nativeBridge) {
      return { accessibilityEnabled: false, usageStatsEnabled: false, overlayEnabled: false };
    }
    try {
      return await nativeBridge.getPermissionsStatus();
    } catch {
      return { accessibilityEnabled: false, usageStatsEnabled: false, overlayEnabled: false };
    }
  },

  openAccessibilitySettings(): void {
    nativeBridge?.openAccessibilitySettings();
  },

  openUsageAccessSettings(): void {
    nativeBridge?.openUsageAccessSettings();
  },

  openOverlaySettings(): void {
    nativeBridge?.openOverlaySettings();
  },

  async syncChildProfileToNative(
    profile: KidAppControlProfile | null,
    enforcedOnThisDevice: boolean
  ): Promise<boolean> {
    if (!nativeBridge) return false;
    try {
      if (!enforcedOnThisDevice || !profile) {
        return await nativeBridge.syncPolicy(
          JSON.stringify({
            enforcementEnabled: false,
            kidName: '',
            dailyScreenLimitMinutes: 0,
            bedtimeLockEnabled: false,
            bedtimeStartMinutes: 21 * 60 + 30,
            bedtimeEndMinutes: 6 * 60 + 30,
            apps: [],
          })
        );
      }

      const { startMinutes, endMinutes } = parseBedtimeWindow(profile.bedtimeWindow);
      const apps = (profile.apps || [])
        .map((a) => ({
          packageName: (a.packageName || resolveKnownPackageName(a.name) || '').trim(),
          name: a.name,
          isAllowed: a.isAllowed !== false,
          dailyLimitMinutes: Math.max(0, Math.round(a.dailyLimitMinutes || 0)),
        }))
        .filter((a) => a.packageName.length > 0);

      const policy = {
        enforcementEnabled: true,
        kidName: profile.kidName,
        dailyScreenLimitMinutes: Math.max(0, Math.round(profile.dailyScreenLimitMinutes || 0)),
        bedtimeLockEnabled: Boolean(profile.bedtimeLockEnabled),
        bedtimeStartMinutes: startMinutes,
        bedtimeEndMinutes: endMinutes,
        apps,
      };
      return await nativeBridge.syncPolicy(JSON.stringify(policy));
    } catch {
      return false;
    }
  },

  async getTodayUsageStats(packageNames: string[]): Promise<Record<string, number>> {
    if (!nativeBridge) return {};
    try {
      const raw = await nativeBridge.getTodayUsageStats(JSON.stringify(packageNames));
      const parsed = JSON.parse(raw || '{}');
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  },

  async getInstalledUserApps(): Promise<InstalledAppInfo[]> {
    if (!nativeBridge) return [];
    try {
      const raw = await nativeBridge.getInstalledUserApps();
      const parsed = JSON.parse(raw || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },
};
