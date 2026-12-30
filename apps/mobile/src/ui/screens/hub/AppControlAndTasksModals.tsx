import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Switch,
  Platform,
  StatusBar,
  AppState,
} from 'react-native';
import Svg, { Path, Circle } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import {
  KidAppControlProfile,
  KidAppRule,
  FamilyTaskItem,
  FamilyHubService,
} from '../../../core/FamilyHubService';
import {
  AppBlockerService,
  AppBlockerPermissions,
  InstalledAppInfo,
  resolveKnownPackageName,
} from '../../../core/AppBlockerService';
import { NotificationService } from '../../../core/NotificationService';
import { ModalScrollView, useModalScrollFix } from '../../components/ModalScrollView';
import { useThemedStyles, useAppTheme, adaptColorForDark } from '../../theme';

interface HubModalBaseProps {
  visible: boolean;
  circleId: string;
  onClose: () => void;
}

function formatMins(mins: number): string {
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  }
  return `${mins}m`;
}

/* ============================================================================
 * 10. KIDS APP CONTROL & SCREEN USAGE TIME MODAL
 * ==========================================================================*/
export const AppControlModal: React.FC<
  HubModalBaseProps & {
    profiles: KidAppControlProfile[];
    initialKidName?: string;
    memberNames?: string[];
  }
> = ({ visible, circleId, profiles, initialKidName, memberNames = [], onClose }) => {
  const styles = useThemedStyles(baseStyles);
  const { isDark: __isDark } = useAppTheme();
  const { modalShowTick, handleModalShow } = useModalScrollFix(visible);
  const [selectedKid, setSelectedKid] = useState<string>(initialKidName || profiles[0]?.kidName || '');
  const [isAddingKid, setIsAddingKid] = useState(false);
  const [newKidName, setNewKidName] = useState('');
  const [isAddingApp, setIsAddingApp] = useState(false);
  const [newAppName, setNewAppName] = useState('');
  const [newAppPkg, setNewAppPkg] = useState('');
  const [newAppLimit, setNewAppLimit] = useState('30');
  const [newAppCat, setNewAppCat] = useState<KidAppRule['category']>('Games');
  const [enforcedKidName, setEnforcedKidName] = useState<string | null>(null);
  const [blockerPerms, setBlockerPerms] = useState<AppBlockerPermissions>({
    accessibilityEnabled: false,
    usageStatsEnabled: false,
    overlayEnabled: false,
  });
  const [installedApps, setInstalledApps] = useState<InstalledAppInfo[]>([]);
  const [syncingUsage, setSyncingUsage] = useState(false);
  const [usageNotice, setUsageNotice] = useState<string | null>(null);

  const refreshBlockerState = useCallback(async () => {
    if (!AppBlockerService.isSupported()) return;
    const [perms, kid] = await Promise.all([
      AppBlockerService.getPermissionsStatus(),
      AppBlockerService.getEnforcedKidName(),
    ]);
    setBlockerPerms(perms);
    setEnforcedKidName(kid);
  }, []);

  useEffect(() => {
    if (!visible || !AppBlockerService.isSupported()) return;
    refreshBlockerState();
    AppBlockerService.getInstalledUserApps().then(setInstalledApps).catch(() => {});
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        refreshBlockerState();
      }
    });
    return () => sub.remove();
  }, [visible, refreshBlockerState]);

  useEffect(() => {
    if (!visible || !AppBlockerService.isSupported() || !enforcedKidName) return;
    const match = profiles.find((p) => p.kidName.toLowerCase() === enforcedKidName.toLowerCase());
    if (match) {
      AppBlockerService.syncChildProfileToNative(match, true).catch(() => {});
    }
  }, [visible, profiles, enforcedKidName]);

  if (!visible) return null;

  const activeProfile =
    profiles.find((p) => p.kidName.toLowerCase() === selectedKid.toLowerCase()) || profiles[0];

  const handleCreateKidProfile = async (explicitName?: string) => {
    const cleanName = (explicitName ?? newKidName).trim();
    if (!cleanName) return;
    if (profiles.some((p) => p.kidName.toLowerCase() === cleanName.toLowerCase())) {
      setSelectedKid(cleanName);
      setIsAddingKid(false);
      setNewKidName('');
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const starterProfile: KidAppControlProfile = {
      kidName: cleanName,
      dailyScreenLimitMinutes: 120,
      bedtimeLockEnabled: true,
      bedtimeWindow: '9:30 PM – 6:30 AM',
      apps: [
        { id: `app-yt-${Date.now()}`, name: 'YouTube', packageName: 'com.google.android.youtube', category: 'Video', emoji: 'YT', usedMinutesToday: 0, dailyLimitMinutes: 45, isAllowed: true },
        { id: `app-ig-${Date.now()}`, name: 'Instagram', packageName: 'com.instagram.android', category: 'Social', emoji: 'IG', usedMinutesToday: 0, dailyLimitMinutes: 30, isAllowed: true },
        { id: `app-gm-${Date.now()}`, name: 'Roblox', packageName: 'com.roblox.client', category: 'Games', emoji: 'GM', usedMinutesToday: 0, dailyLimitMinutes: 30, isAllowed: true },
        { id: `app-br-${Date.now()}`, name: 'Chrome Browser', packageName: 'com.android.chrome', category: 'Browser', emoji: 'BR', usedMinutesToday: 0, dailyLimitMinutes: 60, isAllowed: true },
        { id: `app-ed-${Date.now()}`, name: 'Education Apps', category: 'Education', emoji: 'ED', usedMinutesToday: 0, dailyLimitMinutes: 0, isAllowed: true },
      ],
    };
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      kidAppControls: [...(prev.kidAppControls || []), starterProfile],
    }));
    setSelectedKid(cleanName);
    setNewKidName('');
    setIsAddingKid(false);
  };

  const handleDeleteApp = async (appId: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await updateProfile((p) => ({
      ...p,
      apps: p.apps.filter((a) => a.id !== appId),
    }));
  };

  const handleDeleteKidProfile = async (kidName: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (enforcedKidName && enforcedKidName.toLowerCase() === kidName.toLowerCase()) {
      await AppBlockerService.setEnforcedKidName(null);
      await AppBlockerService.syncChildProfileToNative(null, false);
      setEnforcedKidName(null);
    }
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      kidAppControls: (prev.kidAppControls || []).filter((k) => k.kidName !== kidName),
    }));
    setSelectedKid('');
  };

  const isEnforcedHere =
    Boolean(activeProfile && enforcedKidName) &&
    activeProfile!.kidName.toLowerCase() === enforcedKidName!.toLowerCase();

  const handleToggleDeviceEnforcement = async (enabled: boolean) => {
    if (!activeProfile) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (enabled) {
      await AppBlockerService.setEnforcedKidName(activeProfile.kidName);
      setEnforcedKidName(activeProfile.kidName);
      await AppBlockerService.syncChildProfileToNative(activeProfile, true);
      setUsageNotice(`Active on this device for ${activeProfile.kidName}. Enable Accessibility Guard below to block apps.`);
    } else {
      await AppBlockerService.setEnforcedKidName(null);
      setEnforcedKidName(null);
      await AppBlockerService.syncChildProfileToNative(null, false);
      setUsageNotice('Device enforcement paused on this phone.');
    }
  };

  const handleSyncRealUsage = async () => {
    if (!activeProfile) return;
    if (!blockerPerms.usageStatsEnabled) {
      AppBlockerService.openUsageAccessSettings();
      return;
    }
    setSyncingUsage(true);
    setUsageNotice(null);
    try {
      const pkgs = activeProfile.apps
        .map((a) => a.packageName || resolveKnownPackageName(a.name) || '')
        .filter(Boolean);
      const usageMap = await AppBlockerService.getTodayUsageStats(pkgs);
      let updatedCount = 0;
      await updateProfile((p) => ({
        ...p,
        apps: p.apps.map((a) => {
          const pkg = a.packageName || resolveKnownPackageName(a.name);
          if (pkg && typeof usageMap[pkg] === 'number') {
            updatedCount += 1;
            return { ...a, packageName: pkg, usedMinutesToday: usageMap[pkg] };
          }
          return a;
        }),
      }));
      setUsageNotice(
        updatedCount > 0
          ? `Synced real Android usage for ${updatedCount} app${updatedCount === 1 ? '' : 's'}.`
          : 'No usage recorded today for the mapped package names.'
      );
    } catch {
      setUsageNotice('Could not read Android usage stats.');
    } finally {
      setSyncingUsage(false);
    }
  };

  const totalUsedToday = activeProfile
    ? activeProfile.apps.reduce((sum, a) => sum + a.usedMinutesToday, 0)
    : 0;
  const dailyLimit = activeProfile?.dailyScreenLimitMinutes || 150;
  const usagePct = Math.min(100, Math.round((totalUsedToday / Math.max(1, dailyLimit)) * 100));

  const updateProfile = async (updater: (p: KidAppControlProfile) => KidAppControlProfile) => {
    if (!activeProfile) return;
    const nextProfile = updater(activeProfile);
    if (
      AppBlockerService.isSupported() &&
      enforcedKidName &&
      enforcedKidName.toLowerCase() === nextProfile.kidName.toLowerCase()
    ) {
      AppBlockerService.syncChildProfileToNative(nextProfile, true).catch(() => {});
    }
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      kidAppControls: prev.kidAppControls.map((k) =>
        k.kidName === activeProfile.kidName ? updater(k) : k
      ),
    }));
  };

  const handleToggleApp = async (appId: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    await updateProfile((p) => ({
      ...p,
      apps: p.apps.map((a) => (a.id === appId ? { ...a, isAllowed: !a.isAllowed } : a)),
    }));
  };

  const handleCycleLimit = async (app: KidAppRule) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const steps = [15, 30, 45, 60, 120, 0];
    const idx = steps.indexOf(app.dailyLimitMinutes);
    const nextLimit = steps[(idx + 1) % steps.length];
    await updateProfile((p) => ({
      ...p,
      apps: p.apps.map((a) => (a.id === app.id ? { ...a, dailyLimitMinutes: nextLimit } : a)),
    }));
  };

  const handleToggleBedtime = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await updateProfile((p) => ({ ...p, bedtimeLockEnabled: !p.bedtimeLockEnabled }));
  };

  const handleAddCustomApp = async () => {
    if (!newAppName.trim()) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const limitVal = Math.max(0, parseInt(newAppLimit, 10) || 30);
    const emojiMap: Record<KidAppRule['category'], string> = {
      Social: '💬',
      Video: '🎬',
      Games: '🎮',
      Education: '📖',
      Browser: '🌐',
    };
    const resolvedPkg = (newAppPkg.trim() || resolveKnownPackageName(newAppName.trim()) || undefined);
    await updateProfile((p) => ({
      ...p,
      apps: [
        {
          id: `app-${Date.now()}`,
          name: newAppName.trim(),
          packageName: resolvedPkg,
          category: newAppCat,
          emoji: emojiMap[newAppCat],
          usedMinutesToday: 0,
          dailyLimitMinutes: limitVal,
          isAllowed: true,
        },
        ...p.apps,
      ],
    }));
    setNewAppName('');
    setNewAppPkg('');
    setIsAddingApp(false);
  };

  return (
    <Modal visible={visible} animationType="slide" statusBarTranslucent={true} onRequestClose={onClose} onShow={handleModalShow}>
      <View style={styles.container}>
        <StatusBar barStyle={__isDark ? "light-content" : "dark-content"} backgroundColor={__isDark ? "#131C31" : "#FFFFFF"} />
        <View style={styles.header}>
          <TouchableOpacity style={styles.iconCircleBtn} onPress={onClose}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={__isDark ? '#F1F5F9' : '#17203A'} strokeWidth={2.4}>
              <Path d="M18 6L6 18M6 6l12 12" />
            </Svg>
          </TouchableOpacity>
          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>Kids App Control</Text>
            <Text style={styles.headerSub}>Screen time, limits & app blocking</Text>
          </View>
          <TouchableOpacity
            style={[styles.iconCircleBtn, { backgroundColor: '#EDE9FE' }]}
            onPress={() => setIsAddingApp(!isAddingApp)}
          >
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#7C3AED" strokeWidth={2.5}>
              <Path d={isAddingApp ? 'M18 6L6 18M6 6l12 12' : 'M12 5v14M5 12h14'} />
            </Svg>
          </TouchableOpacity>
        </View>

        <ModalScrollView refreshTrigger={modalShowTick} style={styles.body}  nestedScrollEnabled={true} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 64, gap: 12 }}>
          {/* Kid Switcher Pills + Add Kid */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, alignItems: 'center' }}>
            {profiles.map((k) => {
              const active = k.kidName === activeProfile?.kidName;
              return (
                <TouchableOpacity
                  key={k.kidName}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => setSelectedKid(k.kidName)}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{k.kidName}</Text>
                </TouchableOpacity>
              );
            })}
            <TouchableOpacity
              style={[styles.chip, { backgroundColor: adaptColorForDark('#ECFDF5', __isDark, 'input'), borderColor: '#A7F3D0' }]}
              onPress={() => setIsAddingKid(!isAddingKid)}
            >
              <Text style={[styles.chipText, { color: '#0F7F72' }]}>
                {isAddingKid ? 'Close' : '+ Add Child'}
              </Text>
            </TouchableOpacity>
          </ScrollView>

          {/* Add Child Profile Card (or Empty State) */}
          {(isAddingKid || !activeProfile) && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Add Child Device Profile</Text>
              <Text style={styles.usageSubText}>
                Pick a Nest member or enter your child's name to configure screen time limits, bedtime locks, and app blocking (synced live across your Nest via Firestore).
              </Text>
              {memberNames.length > 0 && (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                  {memberNames.map((n) => (
                    <TouchableOpacity
                      key={n}
                      style={[styles.chip, { backgroundColor: adaptColorForDark('#F3F7FF', __isDark, 'input') }]}
                      onPress={() => handleCreateKidProfile(n)}
                    >
                      <Text style={[styles.chipText, { color: '#2F5FD0' }]}>{n}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              )}
              <TextInput
                style={styles.fullInput}
                placeholder="Child's name"
                placeholderTextColor="#94A3B8"
                value={newKidName}
                onChangeText={setNewKidName}
              />
              <TouchableOpacity style={styles.primaryBtn} onPress={() => handleCreateKidProfile()}>
                <Text style={styles.primaryBtnText}>Create Child Profile</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Screen Time Overview Card */}
          {activeProfile && (
            <View style={styles.card}>
              <View style={styles.cardHeaderRow}>
                <View>
                  <Text style={styles.subLabel}>{activeProfile.kidName}'s Screen Time Today</Text>
                  <Text style={styles.bigUsageText}>{formatMins(totalUsedToday)}</Text>
                </View>
                <View style={styles.limitBadge}>
                  <Text style={styles.limitBadgeText}>
                    Daily Cap: {formatMins(dailyLimit)}
                    {activeProfile.bonusMinutesEarned ? ` (+${activeProfile.bonusMinutesEarned}m)` : ''}
                  </Text>
                </View>
              </View>

              <View style={styles.progressTrack}>
                <View
                  style={[
                    styles.progressFill,
                    {
                      width: `${usagePct}%`,
                      backgroundColor: usagePct > 85 ? '#EF4444' : '#7C3AED',
                    },
                  ]}
                />
              </View>

              {/* Quick Parent Controls: Pause All / Daily Cap Stepper / Bonus +15m */}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <TouchableOpacity
                  style={[styles.chip, { backgroundColor: activeProfile.apps.some((a) => a.isAllowed) ? '#FEE2E2' : '#DCFCE7' }]}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                    const anyAllowed = activeProfile.apps.some((a) => a.isAllowed);
                    updateProfile((p) => ({ ...p, apps: p.apps.map((a) => ({ ...a, isAllowed: !anyAllowed })) }));
                  }}
                >
                  <Text style={[styles.chipText, { color: activeProfile.apps.some((a) => a.isAllowed) ? '#DC2626' : '#059669' }]}>
                    {activeProfile.apps.some((a) => a.isAllowed) ? 'Pause All' : 'Resume All'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.chip}
                  onPress={() => updateProfile((p) => ({ ...p, dailyScreenLimitMinutes: Math.max(30, p.dailyScreenLimitMinutes - 15) }))}
                >
                  <Text style={styles.chipText}>-15m</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.chip, { backgroundColor: '#EDE9FE' }]}
                  onPress={() => updateProfile((p) => ({ ...p, dailyScreenLimitMinutes: p.dailyScreenLimitMinutes + 15, bonusMinutesEarned: (p.bonusMinutesEarned || 0) + 15 }))}
                >
                  <Text style={[styles.chipText, { color: '#6D28D9' }]}>+15m Bonus</Text>
                </TouchableOpacity>
              </View>

              {/* Usage Breakdown by Category */}
              {activeProfile.apps.length > 0 && (() => {
                const catMap: Record<string, number> = {};
                activeProfile.apps.forEach((a) => {
                  catMap[a.category] = (catMap[a.category] || 0) + a.usedMinutesToday;
                });
                const entries = Object.entries(catMap).filter(([, m]) => m > 0).sort((a, b) => b[1] - a[1]);
                if (entries.length === 0) return null;
                return (
                  <View style={{ gap: 5, paddingTop: 4 }}>
                    <Text style={styles.subLabel}>Usage by Category</Text>
                    {entries.map(([cat, mins]) => {
                      const share = Math.min(100, Math.round((mins / Math.max(1, totalUsedToday)) * 100));
                      return (
                        <View key={cat} style={{ gap: 2 }}>
                          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                            <Text style={styles.usageSubText}>{cat}</Text>
                            <Text style={styles.usageSubText}>{formatMins(mins)} ({share}%)</Text>
                          </View>
                          <View style={styles.miniBarTrack}>
                            <View style={[styles.miniBarFill, { width: `${share}%`, backgroundColor: '#7C3AED' }]} />
                          </View>
                        </View>
                      );
                    })}
                  </View>
                );
              })()}

              {/* Bedtime Lock Toggle */}
              <View style={styles.bedtimeRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.bedtimeTitle}>Bedtime Device Lock</Text>
                  <Text style={styles.bedtimeSub}>Blocks non-essential apps ({activeProfile.bedtimeWindow})</Text>
                </View>
                <Switch
                  value={activeProfile.bedtimeLockEnabled}
                  onValueChange={handleToggleBedtime}
                  trackColor={{ false: '#CBD5E1', true: '#C4B5FD' }}
                  thumbColor={activeProfile.bedtimeLockEnabled ? '#7C3AED' : '#FFFFFF'}
                />
              </View>
            </View>
          )}

          {/* Native Android OS App Blocking & Screen Time Enforcement Card */}
          {activeProfile && (
            <View style={styles.card}>
              <View style={styles.cardHeaderRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>Android OS Enforcement</Text>
                  <Text style={styles.usageSubText}>
                    {AppBlockerService.isSupported()
                      ? 'Block apps & enforce daily limits system-wide on this phone'
                      : 'System-wide app blocking is supported on Android child devices.'}
                  </Text>
                </View>
                {AppBlockerService.isSupported() && (
                  <Switch
                    value={isEnforcedHere}
                    onValueChange={handleToggleDeviceEnforcement}
                    trackColor={{ false: '#CBD5E1', true: '#BFDBFE' }}
                    thumbColor={isEnforcedHere ? '#2F5FD0' : '#FFFFFF'}
                  />
                )}
              </View>

              {AppBlockerService.isSupported() && (
                <>
                  <View style={styles.bedtimeRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.bedtimeTitle}>Accessibility Guard</Text>
                      <Text style={styles.bedtimeSub}>
                        {blockerPerms.accessibilityEnabled ? 'Active · Blocking blocked/expired apps' : 'Required to pause blocked apps'}
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={[
                        styles.chip,
                        blockerPerms.accessibilityEnabled
                          ? { backgroundColor: '#DCFCE7' }
                          : { backgroundColor: '#EFF6FF' },
                      ]}
                      onPress={() => AppBlockerService.openAccessibilitySettings()}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          { color: blockerPerms.accessibilityEnabled ? '#059669' : '#2F5FD0' },
                        ]}
                      >
                        {blockerPerms.accessibilityEnabled ? 'Enabled' : 'Enable'}
                      </Text>
                    </TouchableOpacity>
                  </View>

                  <View style={styles.bedtimeRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.bedtimeTitle}>Usage Access</Text>
                      <Text style={styles.bedtimeSub}>
                        {blockerPerms.usageStatsEnabled ? 'Active · Reading real daily screen time' : 'Required for real screen-time tracking'}
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={[
                        styles.chip,
                        blockerPerms.usageStatsEnabled
                          ? { backgroundColor: '#DCFCE7' }
                          : { backgroundColor: '#EFF6FF' },
                      ]}
                      onPress={() => AppBlockerService.openUsageAccessSettings()}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          { color: blockerPerms.usageStatsEnabled ? '#059669' : '#2F5FD0' },
                        ]}
                      >
                        {blockerPerms.usageStatsEnabled ? 'Enabled' : 'Enable'}
                      </Text>
                    </TouchableOpacity>
                  </View>

                  <TouchableOpacity
                    style={[styles.primaryBtn, { backgroundColor: '#F3F7FF', borderWidth: 1, borderColor: '#BFDBFE' }]}
                    onPress={handleSyncRealUsage}
                    disabled={syncingUsage}
                  >
                    <Text style={[styles.primaryBtnText, { color: '#2F5FD0' }]}>
                      {syncingUsage
                        ? 'Syncing Screen Time...'
                        : blockerPerms.usageStatsEnabled
                        ? 'Sync Real Screen Time'
                        : 'Grant Usage Access to Sync'}
                    </Text>
                  </TouchableOpacity>

                  {usageNotice ? (
                    <Text style={[styles.usageSubText, { color: '#2F5FD0' }]}>{usageNotice}</Text>
                  ) : null}
                </>
              )}
            </View>
          )}

          {/* Add Custom App Rule Form */}
          {isAddingApp && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Add App Rule</Text>
              {installedApps.length > 0 && (
                <View style={{ gap: 6 }}>
                  <Text style={styles.subLabel}>Pick from installed apps</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                    {installedApps
                      .filter((ia) => {
                        const q = newAppName.trim().toLowerCase();
                        return !q || ia.name.toLowerCase().includes(q) || ia.packageName.toLowerCase().includes(q);
                      })
                      .slice(0, 25)
                      .map((ia) => (
                        <TouchableOpacity
                          key={ia.packageName}
                          style={[
                            styles.chip,
                            newAppPkg === ia.packageName && styles.chipActive,
                          ]}
                          onPress={() => {
                            setNewAppName(ia.name);
                            setNewAppPkg(ia.packageName);
                          }}
                        >
                          <Text
                            style={[
                              styles.chipText,
                              newAppPkg === ia.packageName && styles.chipTextActive,
                            ]}
                          >
                            {ia.name}
                          </Text>
                        </TouchableOpacity>
                      ))}
                  </ScrollView>
                </View>
              )}
              <TextInput
                style={styles.fullInput}
                placeholder="App name (e.g. Discord, Snapchat)"
                placeholderTextColor="#94A3B8"
                value={newAppName}
                onChangeText={(txt) => {
                  setNewAppName(txt);
                  const guessed = resolveKnownPackageName(txt);
                  if (guessed && !newAppPkg) setNewAppPkg(guessed);
                }}
              />
              <TextInput
                style={styles.fullInput}
                placeholder="Android package (e.g. com.google.android.youtube)"
                placeholderTextColor="#94A3B8"
                autoCapitalize="none"
                value={newAppPkg}
                onChangeText={setNewAppPkg}
              />
              <TextInput
                style={styles.fullInput}
                placeholder="Daily limit in mins (0 = Unlimited)"
                placeholderTextColor="#94A3B8"
                keyboardType="numeric"
                value={newAppLimit}
                onChangeText={setNewAppLimit}
              />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {(['Social', 'Video', 'Games', 'Education', 'Browser'] as const).map((c) => (
                  <TouchableOpacity
                    key={c}
                    style={[styles.chip, newAppCat === c && styles.chipActive]}
                    onPress={() => setNewAppCat(c)}
                  >
                    <Text style={[styles.chipText, newAppCat === c && styles.chipTextActive]}>{c}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <TouchableOpacity style={styles.primaryBtn} onPress={handleAddCustomApp}>
                <Text style={styles.primaryBtnText}>Save App Control</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Per-App Usage & Permission Rows */}
          {activeProfile && (
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={styles.sectionLabel}>App Usage & Permissions (Tap limit to adjust)</Text>
              <TouchableOpacity onPress={() => handleDeleteKidProfile(activeProfile.kidName)}>
                <Text style={{ fontFamily: 'Nunito-Bold', fontSize: 12, color: '#DC2626' }}>Remove</Text>
              </TouchableOpacity>
            </View>
          )}
          {activeProfile?.apps.map((app) => {
            const appPct =
              app.dailyLimitMinutes > 0
                ? Math.min(100, Math.round((app.usedMinutesToday / app.dailyLimitMinutes) * 100))
                : Math.min(100, Math.round((app.usedMinutesToday / 120) * 100));
            const overLimit = app.dailyLimitMinutes > 0 && app.usedMinutesToday >= app.dailyLimitMinutes;

            return (
              <View key={app.id} style={[styles.appRowCard, !app.isAllowed && styles.appRowBlocked]}>
                <View style={styles.appEmojiWrap}>
                  <Text style={{ fontSize: 20 }}>{app.emoji}</Text>
                </View>

                <View style={{ flex: 1, gap: 4 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={styles.rowTitle}>{app.name}</Text>
                    <View style={[styles.catPill, !app.isAllowed && { backgroundColor: '#FEE2E2' }]}>
                      <Text style={[styles.catPillText, !app.isAllowed && { color: '#DC2626' }]}>
                        {app.isAllowed ? app.category : 'BLOCKED'}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.miniBarTrack}>
                    <View
                      style={[
                        styles.miniBarFill,
                        {
                          width: `${appPct}%`,
                          backgroundColor: !app.isAllowed ? '#EF4444' : overLimit ? '#F59E0B' : '#2F5FD0',
                        },
                      ]}
                    />
                  </View>

                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <TouchableOpacity onPress={() => handleDeleteApp(app.id)}>
                      <Text style={{ fontFamily: 'Nunito-Bold', fontSize: 11.5, color: '#94A3B8' }}>Delete</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => handleCycleLimit(app)}>
                      <Text style={styles.limitTapText}>
                        Limit: {app.dailyLimitMinutes === 0 ? 'Unlimited' : formatMins(app.dailyLimitMinutes)}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>

                <Switch
                  value={app.isAllowed}
                  onValueChange={() => handleToggleApp(app.id)}
                  trackColor={{ false: '#FCA5A5', true: '#BBF7D0' }}
                  thumbColor={app.isAllowed ? '#10B981' : '#EF4444'}
                />
              </View>
            );
          })}
        </ModalScrollView>
      </View>
    </Modal>
  );
};

/* ============================================================================
 * 11. DIRECTLY ASSIGNED TASKS & REMINDERS MODAL
 * ==========================================================================*/
const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAY_INITIAL = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const HOURS_12 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const MINUTES_60 = Array.from({ length: 60 }, (_, i) => i);

const formatRepeatDaysLabel = (days?: number[], legacyRule?: string): string => {
  if (Array.isArray(days) && days.length > 0) {
    const sorted = Array.from(new Set(days)).sort((a, b) => a - b);
    if (sorted.length === 7) return 'Every day';
    return sorted.map((d) => WEEKDAY_SHORT[d]).join(', ');
  }
  if (legacyRule && legacyRule !== 'none' && legacyRule !== 'custom') {
    return legacyRule.charAt(0).toUpperCase() + legacyRule.slice(1);
  }
  return '';
};

const pad2 = (n: number) => String(n).padStart(2, '0');

export const TasksModal: React.FC<
  HubModalBaseProps & {
    tasks: FamilyTaskItem[];
    memberNames: string[];
    currentUserName?: string;
  }
> = ({ visible, circleId, tasks, memberNames, currentUserName = 'YOU', onClose }) => {
  const styles = useThemedStyles(baseStyles);
  const { isDark: __isDark } = useAppTheme();
  const { modalShowTick, handleModalShow } = useModalScrollFix(visible);
  const [title, setTitle] = useState('');
  const [selectedDate, setSelectedDate] = useState<Date>(() => {
    const d = new Date();
    d.setHours(18, 0, 0, 0);
    return d;
  });
  const [selHour, setSelHour] = useState(6);
  const [selMin, setSelMin] = useState(0);
  const [selAmPm, setSelAmPm] = useState<'AM' | 'PM'>('PM');
  const [repeatDays, setRepeatDays] = useState<number[]>([]);
  const [reminderEnabled, setReminderEnabled] = useState(true);
  const [assignedTo, setAssignedTo] = useState(memberNames[0] || currentUserName || 'All Family');
  const [priority, setPriority] = useState<'normal' | 'urgent'>('normal');
  const [rewardType, setRewardType] = useState<'none' | 'allowance' | 'screen_time'>('none');
  const [rewardAmount, setRewardAmount] = useState<number>(10);
  const [filterMode, setFilterMode] = useState<'all' | 'mine' | 'others'>('all');

  // Picker modal states
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState<Date>(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [draftDate, setDraftDate] = useState<Date>(() => new Date());

  const [showTimePicker, setShowTimePicker] = useState(false);
  const [draftHour, setDraftHour] = useState(6);
  const [draftMin, setDraftMin] = useState(0);
  const [draftAmPm, setDraftAmPm] = useState<'AM' | 'PM'>('PM');

  if (!visible) return null;

  const targetDateObj = (() => {
    const d = new Date(
      selectedDate.getFullYear(),
      selectedDate.getMonth(),
      selectedDate.getDate()
    );
    let h24 = selHour % 12;
    if (selAmPm === 'PM') h24 += 12;
    d.setHours(h24, selMin, 0, 0);
    return d;
  })();

  const formattedDateStr = `${targetDateObj.getFullYear()}-${pad2(targetDateObj.getMonth() + 1)}-${pad2(targetDateObj.getDate())}`;
  const formattedTimeStr = `${pad2(selHour)}:${pad2(selMin)} ${selAmPm}`;
  const dateDisplayLabel = targetDateObj.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const dueDisplay = `${dateDisplayLabel} · ${formattedTimeStr}`;

  const computedRepeatRule: FamilyTaskItem['repeatRule'] =
    repeatDays.length === 0 ? 'none' : repeatDays.length === 7 ? 'daily' : 'custom';
  const repeatSummaryLabel =
    repeatDays.length === 0
      ? 'One-time'
      : repeatDays.length === 7
      ? 'Every day'
      : Array.from(new Set(repeatDays))
          .sort((a, b) => a - b)
          .map((d) => WEEKDAY_SHORT[d])
          .join(', ');

  const openDatePicker = () => {
    setDraftDate(new Date(selectedDate.getFullYear(), selectedDate.getMonth(), selectedDate.getDate()));
    setCalendarMonth(new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1));
    setShowDatePicker(true);
  };

  const openTimePicker = () => {
    setDraftHour(selHour);
    setDraftMin(selMin);
    setDraftAmPm(selAmPm);
    setShowTimePicker(true);
  };

  const toggleRepeatDay = (dayIdx: number) => {
    Haptics.selectionAsync();
    setRepeatDays((prev) =>
      prev.includes(dayIdx)
        ? prev.filter((d) => d !== dayIdx)
        : [...prev, dayIdx].sort((a, b) => a - b)
    );
  };

  // Calendar grid cells for current calendarMonth
  const calYear = calendarMonth.getFullYear();
  const calMonthIdx = calendarMonth.getMonth();
  const firstDayOfWeek = new Date(calYear, calMonthIdx, 1).getDay();
  const daysInMonth = new Date(calYear, calMonthIdx + 1, 0).getDate();
  const calendarCells: (number | null)[] = [
    ...Array.from({ length: firstDayOfWeek }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (calendarCells.length % 7 !== 0) calendarCells.push(null);
  const calendarMonthLabel = calendarMonth.toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });
  const todayRef = new Date();

  const isMineOrByMe = (t: FamilyTaskItem) => {
    const me = currentUserName.trim().toLowerCase();
    const to = (t.assignedTo || '').trim().toLowerCase();
    const by = (t.assignedBy || '').trim().toLowerCase();
    return to === me || to === 'you' || to === 'all family' || by === me || by === 'you';
  };
  const myTasks = tasks.filter(isMineOrByMe);
  const otherTasks = tasks.filter((t) => !isMineOrByMe(t));

  const handleAddTask = async () => {
    if (!title.trim()) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const notifIds = reminderEnabled
      ? await NotificationService.scheduleTaskReminder({
          title: title.trim(),
          assignedTo,
          triggerDate: targetDateObj,
          repeatRule: computedRepeatRule,
          repeatDays,
        })
      : [];

    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      tasks: [
        {
          id: `task-${Date.now()}`,
          title: title.trim(),
          assignedTo,
          assignedBy: currentUserName,
          dueTime: dueDisplay,
          dueDate: formattedDateStr,
          dueTimestamp: targetDateObj.getTime(),
          repeatRule: computedRepeatRule,
          repeatDays: repeatDays.length > 0 ? [...repeatDays].sort((a, b) => a - b) : undefined,
          reminderEnabled,
          notificationId: notifIds[0] || undefined,
          notificationIds: notifIds.length > 0 ? notifIds : undefined,
          done: false,
          priority,
          rewardType,
          rewardAmount: rewardType === 'none' ? 0 : rewardAmount,
          rewardClaimed: false,
          createdAt: Date.now(),
        },
        ...prev.tasks,
      ],
    }));
    setTitle('');
    setRepeatDays([]);
  };

  const handleToggleDone = async (task: FamilyTaskItem) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (!task.done && (task.rewardType === 'allowance' || task.rewardType === 'screen_time') && !task.rewardClaimed) {
      await FamilyHubService.getInstance().approveTaskAndGrantReward(circleId, task.id, 'Parent');
      return;
    }
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === task.id ? { ...t, done: !t.done } : t)),
    }));
  };

  const handleDeleteTask = async (id: string) => {
    const existing = tasks.find((t) => t.id === id);
    if (existing?.notificationIds && existing.notificationIds.length > 0) {
      await NotificationService.cancelScheduledNotifications(existing.notificationIds);
    }
    if (existing?.notificationId) {
      await NotificationService.cancelScheduledNotification(existing.notificationId);
    }
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      tasks: prev.tasks.filter((t) => t.id !== id),
    }));
  };

  const renderTaskCard = (t: FamilyTaskItem) => {
    const repLabel = formatRepeatDaysLabel(t.repeatDays, t.repeatRule);
    return (
      <View key={t.id} style={styles.taskCard}>
        <TouchableOpacity
          style={[styles.checkbox, t.done && styles.checkboxChecked]}
          onPress={() => handleToggleDone(t)}
        >
          {t.done && (
            <Svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth={3}>
              <Path d="M5 12l5 5L20 7" />
            </Svg>
          )}
        </TouchableOpacity>
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={[styles.rowTitle, t.done && styles.taskDoneText]}>{t.title}</Text>
          <Text style={styles.rowSub}>
            For {t.assignedTo}{t.assignedBy ? ` · By ${t.assignedBy}` : ''} · {t.dueTime}
            {repLabel ? ` · Repeats ${repLabel}` : ''}
            {t.reminderEnabled ? ' · Reminder On' : ''}
            {t.priority === 'urgent' ? ' · Urgent' : ''}
          </Text>
          {(t.rewardType === 'allowance' || t.rewardType === 'screen_time') && (t.rewardAmount || 0) > 0 && (
            <Text style={{ fontFamily: 'Nunito-ExtraBold', fontSize: 11.5, color: t.rewardClaimed ? '#059669' : '#7C3AED' }}>
              {t.rewardType === 'allowance' ? `+$${t.rewardAmount} Allowance` : `+${t.rewardAmount}m Screen Time`}
              {t.rewardClaimed ? ' · Granted' : ' · Tap check to grant'}
            </Text>
          )}
        </View>
        <TouchableOpacity onPress={() => handleDeleteTask(t.id)}>
          <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="#94A3B8" strokeWidth={2.2}>
            <Path d="M18 6L6 18M6 6l12 12" />
          </Svg>
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <Modal visible={visible} animationType="slide" statusBarTranslucent={true} onRequestClose={onClose} onShow={handleModalShow}>
      <View style={styles.container}>
        <StatusBar barStyle={__isDark ? "light-content" : "dark-content"} backgroundColor={__isDark ? "#131C31" : "#FFFFFF"} />
        <View style={styles.header}>
          <TouchableOpacity style={styles.iconCircleBtn} onPress={onClose}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={__isDark ? '#F1F5F9' : '#17203A'} strokeWidth={2.4}>
              <Path d="M18 6L6 18M6 6l12 12" />
            </Svg>
          </TouchableOpacity>
          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>Tasks & Reminders</Text>
            <Text style={styles.headerSub}>Assign tasks directly to family members</Text>
          </View>
          <View style={{ width: 38 }} />
        </View>

        <ModalScrollView refreshTrigger={modalShowTick} style={styles.body} nestedScrollEnabled={true} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 64, gap: 12 }}>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Assign New Task / Reminder</Text>
            <TextInput
              style={styles.fullInput}
              placeholder="e.g. Bring umbrella, Finish math homework"
              placeholderTextColor="#94A3B8"
              value={title}
              onChangeText={setTitle}
            />

            {/* Simple Date & Time Selector Buttons */}
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <TouchableOpacity
                style={styles.pickerTriggerBtn}
                onPress={openDatePicker}
                activeOpacity={0.8}
              >
                <Svg width={17} height={17} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                  <Path d="M3 9h18M8 2v4M16 2v4" />
                  <Path d="M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" />
                </Svg>
                <View style={{ flex: 1 }}>
                  <Text style={styles.pickerTriggerLabel}>DATE</Text>
                  <Text style={styles.pickerTriggerValue} numberOfLines={1}>{dateDisplayLabel}</Text>
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.pickerTriggerBtn}
                onPress={openTimePicker}
                activeOpacity={0.8}
              >
                <Svg width={17} height={17} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                  <Circle cx="12" cy="12" r="9" />
                  <Path d="M12 7v5l3 2" />
                </Svg>
                <View style={{ flex: 1 }}>
                  <Text style={styles.pickerTriggerLabel}>TIME</Text>
                  <Text style={styles.pickerTriggerValue} numberOfLines={1}>{formattedTimeStr}</Text>
                </View>
              </TouchableOpacity>
            </View>

            {/* Repeat Days of the Week */}
            <View style={{ gap: 7 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text style={styles.subLabel}>REPEAT ON</Text>
                <Text style={{ fontFamily: 'Nunito-ExtraBold', fontSize: 11.5, color: repeatDays.length > 0 ? '#2F5FD0' : '#94A3B8' }}>
                  {repeatSummaryLabel}
                </Text>
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 6 }}>
                {WEEKDAY_INITIAL.map((letter, idx) => {
                  const active = repeatDays.includes(idx);
                  return (
                    <TouchableOpacity
                      key={WEEKDAY_SHORT[idx]}
                      style={[styles.weekdayCircle, active && styles.weekdayCircleActive]}
                      onPress={() => toggleRepeatDay(idx)}
                      activeOpacity={0.8}
                    >
                      <Text style={[styles.weekdayCircleText, active && styles.weekdayCircleTextActive]}>
                        {letter}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 }}>
              <Text style={{ fontFamily: 'Nunito-Bold', fontSize: 13, color: '#17203A' }}>Send Notification Reminder</Text>
              <Switch
                value={reminderEnabled}
                onValueChange={setReminderEnabled}
                trackColor={{ false: '#CBD5E1', true: '#93C5FD' }}
                thumbColor={reminderEnabled ? '#2F5FD0' : '#FFFFFF'}
              />
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {memberNames.map((m) => (
                <TouchableOpacity
                  key={m}
                  style={[styles.chip, assignedTo === m && styles.chipActive]}
                  onPress={() => setAssignedTo(m)}
                >
                  <Text style={[styles.chipText, assignedTo === m && styles.chipTextActive]}>{m}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {(['normal', 'urgent'] as const).map((p) => (
                <TouchableOpacity
                  key={p}
                  style={[styles.chip, priority === p && (p === 'urgent' ? { backgroundColor: '#DC2626' } : styles.chipActive)]}
                  onPress={() => setPriority(p)}
                >
                  <Text style={[styles.chipText, priority === p && styles.chipTextActive]}>
                    {p === 'urgent' ? 'Urgent' : 'Normal Task'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {([
                { key: 'none' as const, label: 'No Reward' },
                { key: 'allowance' as const, label: 'Allowance' },
                { key: 'screen_time' as const, label: 'Screen Time' },
              ]).map((r) => (
                <TouchableOpacity
                  key={r.key}
                  style={[styles.chip, rewardType === r.key && styles.chipActive]}
                  onPress={() => {
                    setRewardType(r.key);
                    setRewardAmount(r.key === 'allowance' ? 10 : 15);
                  }}
                >
                  <Text style={[styles.chipText, rewardType === r.key && styles.chipTextActive]}>{r.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            {rewardType !== 'none' && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {(rewardType === 'allowance' ? [5, 10, 20] : [15, 30, 45]).map((amt) => (
                  <TouchableOpacity
                    key={amt}
                    style={[styles.chip, rewardAmount === amt && { backgroundColor: '#DCFCE7' }]}
                    onPress={() => setRewardAmount(amt)}
                  >
                    <Text style={[styles.chipText, rewardAmount === amt && { color: '#047857' }]}>
                      {rewardType === 'allowance' ? `+$${amt}` : `+${amt}m`}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
            <TouchableOpacity style={styles.primaryBtn} onPress={handleAddTask}>
              <Text style={styles.primaryBtnText}>Assign Task</Text>
            </TouchableOpacity>
          </View>

          {/* Segmented Filter */}
          <View style={{ flexDirection: 'row', backgroundColor: '#E2E8F0', borderRadius: 12, padding: 3, gap: 3 }}>
            {([
              { id: 'all' as const, label: `All (${tasks.length})` },
              { id: 'mine' as const, label: `Yours (${myTasks.length})` },
              { id: 'others' as const, label: `Others (${otherTasks.length})` },
            ]).map((f) => (
              <TouchableOpacity
                key={f.id}
                style={{ flex: 1, paddingVertical: 6, borderRadius: 10, alignItems: 'center', backgroundColor: filterMode === f.id ? '#FFFFFF' : 'transparent' }}
                onPress={() => setFilterMode(f.id)}
              >
                <Text numberOfLines={1} style={{ fontFamily: 'Nunito-ExtraBold', fontSize: 12, color: filterMode === f.id ? '#17203A' : '#64748B' }}>{f.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {(filterMode === 'all' || filterMode === 'mine') && (
            <>
              <Text style={styles.sectionLabel}>Your Tasks &amp; Assigned By You ({myTasks.length})</Text>
              {myTasks.length === 0 ? (
                <Text style={[styles.rowSub, { paddingVertical: 6 }]}>No tasks assigned to you or by you yet.</Text>
              ) : (
                myTasks.map(renderTaskCard)
              )}
            </>
          )}

          {(filterMode === 'all' || filterMode === 'others') && (
            <>
              <Text style={styles.sectionLabel}>Assigned to Other Family Members ({otherTasks.length})</Text>
              {otherTasks.length === 0 ? (
                <Text style={[styles.rowSub, { paddingVertical: 6 }]}>No tasks assigned exclusively among other members.</Text>
              ) : (
                otherTasks.map(renderTaskCard)
              )}
            </>
          )}
        </ModalScrollView>

        {/* Date Selection Modal Window */}
        <Modal
          visible={showDatePicker}
          transparent
          animationType="fade"
          onRequestClose={() => setShowDatePicker(false)}
        >
          <View style={styles.pickerOverlay}>
            <View style={styles.pickerDialog}>
              <Text style={styles.pickerDialogTitle}>Select Date</Text>
              <View style={styles.calHeaderRow}>
                <TouchableOpacity
                  style={styles.calNavBtn}
                  onPress={() => setCalendarMonth(new Date(calYear, calMonthIdx - 1, 1))}
                >
                  <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={__isDark ? '#F1F5F9' : '#17203A'} strokeWidth={2.5}>
                    <Path d="M15 18l-6-6 6-6" />
                  </Svg>
                </TouchableOpacity>
                <Text style={styles.calMonthText}>{calendarMonthLabel}</Text>
                <TouchableOpacity
                  style={styles.calNavBtn}
                  onPress={() => setCalendarMonth(new Date(calYear, calMonthIdx + 1, 1))}
                >
                  <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={__isDark ? '#F1F5F9' : '#17203A'} strokeWidth={2.5}>
                    <Path d="M9 18l6-6-6-6" />
                  </Svg>
                </TouchableOpacity>
              </View>

              <View style={styles.calWeekRow}>
                {WEEKDAY_SHORT.map((wd) => (
                  <Text key={wd} style={styles.calWeekLabel}>{wd.slice(0, 2)}</Text>
                ))}
              </View>

              <View style={styles.calGrid}>
                {calendarCells.map((dayNum, i) => {
                  if (dayNum === null) {
                    return <View key={`blank-${i}`} style={styles.calDayCell} />;
                  }
                  const isSelected =
                    draftDate.getFullYear() === calYear &&
                    draftDate.getMonth() === calMonthIdx &&
                    draftDate.getDate() === dayNum;
                  const isToday =
                    todayRef.getFullYear() === calYear &&
                    todayRef.getMonth() === calMonthIdx &&
                    todayRef.getDate() === dayNum;
                  return (
                    <TouchableOpacity
                      key={`d-${dayNum}`}
                      style={[
                        styles.calDayCell,
                        isToday && !isSelected && styles.calDayToday,
                        isSelected && styles.calDaySelected,
                      ]}
                      onPress={() => {
                        Haptics.selectionAsync();
                        setDraftDate(new Date(calYear, calMonthIdx, dayNum));
                      }}
                    >
                      <Text
                        style={[
                          styles.calDayText,
                          isToday && !isSelected && { color: '#2F5FD0' },
                          isSelected && styles.calDayTextSelected,
                        ]}
                      >
                        {dayNum}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <View style={styles.pickerActionRow}>
                <TouchableOpacity
                  style={styles.pickerCancelBtn}
                  onPress={() => setShowDatePicker(false)}
                >
                  <Text style={styles.pickerCancelText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.pickerDoneBtn}
                  onPress={() => {
                    setSelectedDate(draftDate);
                    setShowDatePicker(false);
                  }}
                >
                  <Text style={styles.pickerDoneText}>Done</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>

        {/* Time Selection Modal Window */}
        <Modal
          visible={showTimePicker}
          transparent
          animationType="fade"
          onRequestClose={() => setShowTimePicker(false)}
        >
          <View style={styles.pickerOverlay}>
            <View style={styles.pickerDialog}>
              <Text style={styles.pickerDialogTitle}>Select Time</Text>
              <Text style={styles.timePreviewText}>
                {pad2(draftHour)}:{pad2(draftMin)} {draftAmPm}
              </Text>

              <View style={styles.timeColumnsRow}>
                <View style={styles.timeCol}>
                  <Text style={styles.timeColHeader}>HOUR</Text>
                  <ScrollView style={styles.timeScroll} showsVerticalScrollIndicator={false} nestedScrollEnabled>
                    {HOURS_12.map((h) => {
                      const active = draftHour === h;
                      return (
                        <TouchableOpacity
                          key={`h-${h}`}
                          style={[styles.timeItem, active && styles.timeItemActive]}
                          onPress={() => {
                            Haptics.selectionAsync();
                            setDraftHour(h);
                          }}
                        >
                          <Text style={[styles.timeItemText, active && styles.timeItemTextActive]}>
                            {pad2(h)}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>

                <View style={styles.timeCol}>
                  <Text style={styles.timeColHeader}>MIN</Text>
                  <ScrollView style={styles.timeScroll} showsVerticalScrollIndicator={false} nestedScrollEnabled>
                    {MINUTES_60.map((m) => {
                      const active = draftMin === m;
                      return (
                        <TouchableOpacity
                          key={`m-${m}`}
                          style={[styles.timeItem, active && styles.timeItemActive]}
                          onPress={() => {
                            Haptics.selectionAsync();
                            setDraftMin(m);
                          }}
                        >
                          <Text style={[styles.timeItemText, active && styles.timeItemTextActive]}>
                            {pad2(m)}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>

                <View style={[styles.timeCol, { flex: 0.78 }]}>
                  <Text style={styles.timeColHeader}>AM/PM</Text>
                  <View style={{ gap: 8, paddingTop: 6 }}>
                    {(['AM', 'PM'] as const).map((ap) => {
                      const active = draftAmPm === ap;
                      return (
                        <TouchableOpacity
                          key={ap}
                          style={[styles.timeItem, active && styles.timeItemActive]}
                          onPress={() => {
                            Haptics.selectionAsync();
                            setDraftAmPm(ap);
                          }}
                        >
                          <Text style={[styles.timeItemText, active && styles.timeItemTextActive]}>
                            {ap}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              </View>

              <View style={styles.pickerActionRow}>
                <TouchableOpacity
                  style={styles.pickerCancelBtn}
                  onPress={() => setShowTimePicker(false)}
                >
                  <Text style={styles.pickerCancelText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.pickerDoneBtn}
                  onPress={() => {
                    setSelHour(draftHour);
                    setSelMin(draftMin);
                    setSelAmPm(draftAmPm);
                    setShowTimePicker(false);
                  }}
                >
                  <Text style={styles.pickerDoneText}>Done</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      </View>
    </Modal>
  );
};

const baseStyles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F3F7FF' },
  header: {
    paddingTop: Platform.OS === 'ios' ? 52 : (StatusBar.currentHeight || 28) + 12,
    paddingHorizontal: 18,
    paddingBottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  iconCircleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: { alignItems: 'center' },
  headerTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 19, color: '#17203A' },
  headerSub: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#64748B' },
  body: { flex: 1 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cardHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 16.5, color: '#17203A' },
  subLabel: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#64748B' },
  bigUsageText: { fontFamily: 'Fredoka-Bold', fontSize: 28, color: '#17203A' },
  limitBadge: { backgroundColor: '#F3E8FF', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12 },
  limitBadgeText: { fontFamily: 'Nunito-ExtraBold', fontSize: 11.5, color: '#7C3AED' },
  progressTrack: { height: 10, borderRadius: 5, backgroundColor: '#E2E8F0', overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 5 },
  bedtimeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  bedtimeTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 14, color: '#17203A' },
  bedtimeSub: { fontFamily: 'Nunito-Bold', fontSize: 11.5, color: '#64748B' },
  sectionLabel: { fontFamily: 'Fredoka-SemiBold', fontSize: 14.5, color: '#17203A', marginTop: 4 },
  appRowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 13,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  appRowBlocked: { backgroundColor: '#FFF5F5', borderColor: '#FECACA' },
  appEmojiWrap: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  rowTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 15, color: '#17203A' },
  rowSub: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#64748B' },
  catPill: { backgroundColor: '#EFF6FF', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8 },
  catPillText: { fontFamily: 'Nunito-ExtraBold', fontSize: 10, color: '#2F5FD0' },
  miniBarTrack: { height: 6, borderRadius: 3, backgroundColor: '#E2E8F0', overflow: 'hidden' },
  miniBarFill: { height: '100%', borderRadius: 3 },
  usageSubText: { fontFamily: 'Nunito-Bold', fontSize: 11.5, color: '#64748B' },
  limitTapText: { fontFamily: 'Nunito-ExtraBold', fontSize: 11.5, color: '#2F5FD0' },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12, backgroundColor: '#F1F5F9', alignSelf: 'flex-start' },
  chipActive: { backgroundColor: '#2F5FD0' },
  chipText: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#475569' },
  chipTextActive: { color: '#FFFFFF' },
  fullInput: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    fontFamily: 'Nunito-Bold',
    fontSize: 14,
    color: '#17203A',
  },
  primaryBtn: { backgroundColor: '#2F5FD0', borderRadius: 14, paddingVertical: 12, alignItems: 'center' },
  primaryBtnText: { fontFamily: 'Nunito-ExtraBold', fontSize: 14.5, color: '#FFFFFF' },
  taskCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 13,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: { backgroundColor: '#10B981', borderColor: '#10B981' },
  taskDoneText: { textDecorationLine: 'line-through', color: '#94A3B8' },
  pickerTriggerBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  pickerTriggerLabel: { fontFamily: 'Nunito-ExtraBold', fontSize: 10, color: '#64748B', letterSpacing: 0.5 },
  pickerTriggerValue: { fontFamily: 'Fredoka-SemiBold', fontSize: 14, color: '#17203A' },
  weekdayCircle: {
    flex: 1,
    aspectRatio: 1,
    maxWidth: 40,
    borderRadius: 20,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
  },
  weekdayCircleActive: {
    backgroundColor: '#2F5FD0',
    borderColor: '#2F5FD0',
  },
  weekdayCircleText: { fontFamily: 'Nunito-ExtraBold', fontSize: 13, color: '#475569' },
  weekdayCircleTextActive: { color: '#FFFFFF' },
  pickerOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.48)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  pickerDialog: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 18,
    gap: 14,
    elevation: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.18,
    shadowRadius: 16,
  },
  pickerDialogTitle: { fontFamily: 'Fredoka-Bold', fontSize: 19, color: '#17203A', textAlign: 'center' },
  calHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  calNavBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  calMonthText: { fontFamily: 'Fredoka-SemiBold', fontSize: 16, color: '#17203A' },
  calWeekRow: { flexDirection: 'row', justifyContent: 'space-between' },
  calWeekLabel: {
    width: `${100 / 7}%`,
    textAlign: 'center',
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 11.5,
    color: '#94A3B8',
  },
  calGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  calDayCell: {
    width: `${100 / 7}%`,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
  },
  calDayToday: { borderWidth: 1.5, borderColor: '#2F5FD0' },
  calDaySelected: { backgroundColor: '#2F5FD0' },
  calDayText: { fontFamily: 'Nunito-Bold', fontSize: 14, color: '#17203A' },
  calDayTextSelected: { color: '#FFFFFF', fontFamily: 'Nunito-ExtraBold' },
  timePreviewText: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 28,
    color: '#2F5FD0',
    textAlign: 'center',
    backgroundColor: '#EFF6FF',
    borderRadius: 16,
    paddingVertical: 10,
  },
  timeColumnsRow: { flexDirection: 'row', gap: 10, height: 210 },
  timeCol: { flex: 1, backgroundColor: '#F8FAFC', borderRadius: 16, padding: 8, borderWidth: 1, borderColor: '#E2E8F0' },
  timeColHeader: { fontFamily: 'Nunito-ExtraBold', fontSize: 10.5, color: '#64748B', textAlign: 'center', marginBottom: 4, letterSpacing: 0.6 },
  timeScroll: { flex: 1 },
  timeItem: { paddingVertical: 8, borderRadius: 10, alignItems: 'center', marginVertical: 2 },
  timeItemActive: { backgroundColor: '#2F5FD0' },
  timeItemText: { fontFamily: 'Fredoka-SemiBold', fontSize: 16, color: '#334155' },
  timeItemTextActive: { color: '#FFFFFF' },
  pickerActionRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  pickerCancelBtn: { flex: 1, paddingVertical: 11, borderRadius: 14, backgroundColor: '#F1F5F9', alignItems: 'center' },
  pickerCancelText: { fontFamily: 'Nunito-ExtraBold', fontSize: 14, color: '#475569' },
  pickerDoneBtn: { flex: 1, paddingVertical: 11, borderRadius: 14, backgroundColor: '#2F5FD0', alignItems: 'center' },
  pickerDoneText: { fontFamily: 'Nunito-ExtraBold', fontSize: 14, color: '#FFFFFF' },
});
