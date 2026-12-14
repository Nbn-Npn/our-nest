import React, { useState } from 'react';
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
} from 'react-native';
import Svg, { Path, Circle } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import {
  KidAppControlProfile,
  KidAppRule,
  FamilyTaskItem,
  FamilyHubService,
} from '../../../core/FamilyHubService';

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
  }
> = ({ visible, circleId, profiles, initialKidName, onClose }) => {
  const [selectedKid, setSelectedKid] = useState<string>(initialKidName || profiles[0]?.kidName || 'Maya');
  const [isAddingApp, setIsAddingApp] = useState(false);
  const [newAppName, setNewAppName] = useState('');
  const [newAppLimit, setNewAppLimit] = useState('30');
  const [newAppCat, setNewAppCat] = useState<KidAppRule['category']>('Games');

  if (!visible) return null;

  const activeProfile =
    profiles.find((p) => p.kidName.toLowerCase() === selectedKid.toLowerCase()) || profiles[0];

  const totalUsedToday = activeProfile
    ? activeProfile.apps.reduce((sum, a) => sum + a.usedMinutesToday, 0)
    : 0;
  const dailyLimit = activeProfile?.dailyScreenLimitMinutes || 150;
  const usagePct = Math.min(100, Math.round((totalUsedToday / Math.max(1, dailyLimit)) * 100));

  const updateProfile = async (updater: (p: KidAppControlProfile) => KidAppControlProfile) => {
    if (!activeProfile) return;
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
    await updateProfile((p) => ({
      ...p,
      apps: [
        {
          id: `app-${Date.now()}`,
          name: newAppName.trim(),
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
    setIsAddingApp(false);
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent={true}>
      <View style={styles.container}>
        <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" translucent={true} />
        <View style={styles.header}>
          <TouchableOpacity style={styles.iconCircleBtn} onPress={onClose}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#17203A" strokeWidth={2.4}>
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

        <ScrollView style={styles.body} contentContainerStyle={{ paddingBottom: 40, gap: 12 }}>
          {/* Kid Switcher Pills */}
          {profiles.length > 1 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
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
            </ScrollView>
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
                  <Text style={styles.limitBadgeText}>Daily Cap: {formatMins(dailyLimit)}</Text>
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

              {/* Bedtime Lock Toggle */}
              <View style={styles.bedtimeRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.bedtimeTitle}>🌙 Bedtime Device Lock</Text>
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

          {/* Add Custom App Rule Form */}
          {isAddingApp && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Add App Rule</Text>
              <TextInput
                style={styles.fullInput}
                placeholder="App name (e.g. Discord, Snapchat)"
                placeholderTextColor="#94A3B8"
                value={newAppName}
                onChangeText={setNewAppName}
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
          <Text style={styles.sectionLabel}>App Usage & Permissions (Tap limit to adjust)</Text>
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
                    <Text style={styles.usageSubText}>
                      Used today: <Text style={{ color: '#17203A' }}>{formatMins(app.usedMinutesToday)}</Text>
                    </Text>
                    <TouchableOpacity onPress={() => handleCycleLimit(app)}>
                      <Text style={styles.limitTapText}>
                        Limit: {app.dailyLimitMinutes === 0 ? 'Unlimited' : formatMins(app.dailyLimitMinutes)} ✎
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
        </ScrollView>
      </View>
    </Modal>
  );
};

/* ============================================================================
 * 11. DIRECTLY ASSIGNED TASKS & REMINDERS MODAL
 * ==========================================================================*/
export const TasksModal: React.FC<
  HubModalBaseProps & {
    tasks: FamilyTaskItem[];
    memberNames: string[];
  }
> = ({ visible, circleId, tasks, memberNames, onClose }) => {
  const [title, setTitle] = useState('');
  const [dueTime, setDueTime] = useState('Today · 6:00 PM');
  const [assignedTo, setAssignedTo] = useState(memberNames[0] || 'Maya');
  const [priority, setPriority] = useState<'normal' | 'urgent'>('normal');

  if (!visible) return null;

  const handleAddTask = async () => {
    if (!title.trim()) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      tasks: [
        {
          id: `task-${Date.now()}`,
          title: title.trim(),
          assignedTo,
          dueTime: dueTime.trim() || 'Today',
          done: false,
          priority,
          createdAt: Date.now(),
        },
        ...prev.tasks,
      ],
    }));
    setTitle('');
  };

  const handleToggleDone = async (id: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === id ? { ...t, done: !t.done } : t)),
    }));
  };

  const handleDeleteTask = async (id: string) => {
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      tasks: prev.tasks.filter((t) => t.id !== id),
    }));
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent={true}>
      <View style={styles.container}>
        <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" translucent={true} />
        <View style={styles.header}>
          <TouchableOpacity style={styles.iconCircleBtn} onPress={onClose}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#17203A" strokeWidth={2.4}>
              <Path d="M18 6L6 18M6 6l12 12" />
            </Svg>
          </TouchableOpacity>
          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>Tasks & Reminders</Text>
            <Text style={styles.headerSub}>Assign tasks directly to family members</Text>
          </View>
          <View style={{ width: 38 }} />
        </View>

        <ScrollView style={styles.body} contentContainerStyle={{ paddingBottom: 40, gap: 12 }}>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Assign New Task / Reminder</Text>
            <TextInput
              style={styles.fullInput}
              placeholder="e.g. Bring umbrella, Finish math homework"
              placeholderTextColor="#94A3B8"
              value={title}
              onChangeText={setTitle}
            />
            <TextInput
              style={styles.fullInput}
              placeholder="When (e.g. Today · 5:00 PM)"
              placeholderTextColor="#94A3B8"
              value={dueTime}
              onChangeText={setDueTime}
            />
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
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {(['normal', 'urgent'] as const).map((p) => (
                <TouchableOpacity
                  key={p}
                  style={[styles.chip, priority === p && styles.chipActive, { flex: 1, alignItems: 'center' }]}
                  onPress={() => setPriority(p)}
                >
                  <Text style={[styles.chipText, priority === p && styles.chipTextActive]}>
                    {p === 'urgent' ? '🔥 Urgent Reminder' : 'Normal Task'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <TouchableOpacity style={styles.primaryBtn} onPress={handleAddTask}>
              <Text style={styles.primaryBtnText}>Assign Task</Text>
            </TouchableOpacity>
          </View>

          {tasks.map((t) => (
            <View key={t.id} style={styles.taskCard}>
              <TouchableOpacity
                style={[styles.checkbox, t.done && styles.checkboxChecked]}
                onPress={() => handleToggleDone(t.id)}
              >
                {t.done && (
                  <Svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth={3}>
                    <Path d="M5 12l5 5L20 7" />
                  </Svg>
                )}
              </TouchableOpacity>
              <View style={{ flex: 1 }}>
                <Text style={[styles.rowTitle, t.done && styles.taskDoneText]}>{t.title}</Text>
                <Text style={styles.rowSub}>
                  For {t.assignedTo} · {t.dueTime} {t.priority === 'urgent' ? '· 🔥 Urgent' : ''}
                </Text>
              </View>
              <TouchableOpacity onPress={() => handleDeleteTask(t.id)}>
                <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="#94A3B8" strokeWidth={2.2}>
                  <Path d="M18 6L6 18M6 6l12 12" />
                </Svg>
              </TouchableOpacity>
            </View>
          ))}
        </ScrollView>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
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
  body: { flex: 1, padding: 16 },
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
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 14, backgroundColor: '#F1F5F9' },
  chipActive: { backgroundColor: '#2F5FD0' },
  chipText: { fontFamily: 'Nunito-Bold', fontSize: 12.5, color: '#475569' },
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
});
