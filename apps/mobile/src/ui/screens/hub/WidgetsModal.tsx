import React, { useEffect, useState } from 'react';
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
import AsyncStorage from '@react-native-async-storage/async-storage';
import Svg, { Path } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { WidgetSyncService } from '../../../core/WidgetSyncService';
import { CircleHubData } from '../../../core/FamilyHubService';
import { LiveWeatherData } from '../../../core/WeatherService';
import { useAppDialog } from '../../components/AppDialog';
import { ModalScrollView, useModalScrollFix } from '../../components/ModalScrollView';
import { useThemedStyles, useAppTheme, adaptColorForDark } from '../../theme';

interface WidgetsModalProps {
  visible: boolean;
  circleName: string;
  memberCount: number;
  liveWeather: LiveWeatherData | null;
  hubData: CircleHubData | null;
  activeGuardCount: number;
  onClose: () => void;
}

type WidgetType = 'safety' | 'tasks' | 'lists' | 'combo';
type WidgetSize = 'small' | 'medium' | 'large';
type WidgetThemeId = 'light' | 'midnight' | 'ocean' | 'cream' | 'emerald';

interface CustomWidgetConfig {
  id: string;
  title: string;
  type: WidgetType;
  size: WidgetSize;
  theme: WidgetThemeId;
  showWeather: boolean;
  showMembers: boolean;
  showSos: boolean;
  showWalkHome: boolean;
  showTasks: boolean;
  showGroceries: boolean;
}

const STORAGE_WIDGETS_KEY = '@ournest_custom_widgets_v1';

const THEMES: Record<WidgetThemeId, { label: string; bg: string; cardBg: string; text: string; sub: string; pillBg: string; pillText: string; border: string }> = {
  light: { label: 'Light', bg: '#FFFFFF', cardBg: '#F8FAFC', text: '#17203A', sub: '#64748B', pillBg: '#EFF6FF', pillText: '#2F5FD0', border: '#E2E8F0' },
  midnight: { label: 'Dark', bg: '#0F172A', cardBg: '#1E293B', text: '#F8FAFC', sub: '#94A3B8', pillBg: '#334155', pillText: '#93C5FD', border: '#334155' },
  ocean: { label: 'Ocean', bg: '#1D4ED8', cardBg: '#2563EB', text: '#FFFFFF', sub: '#DBEAFE', pillBg: '#3B82F6', pillText: '#FFFFFF', border: '#60A5FA' },
  cream: { label: 'Cream', bg: '#FFF9EF', cardBg: '#FEF3E2', text: '#4A3018', sub: '#8C6239', pillBg: '#FDE68A', pillText: '#92400E', border: '#EAD8C0' },
  emerald: { label: 'Forest', bg: '#065F46', cardBg: '#047857', text: '#FFFFFF', sub: '#D1FAE5', pillBg: '#10B981', pillText: '#FFFFFF', border: '#34D399' },
};

const STARTER_WIDGETS: CustomWidgetConfig[] = [
  {
    id: 'w-safety',
    title: 'Safety & SOS',
    type: 'safety',
    size: 'medium',
    theme: 'light',
    showWeather: true,
    showMembers: true,
    showSos: true,
    showWalkHome: true,
    showTasks: false,
    showGroceries: false,
  },
  {
    id: 'w-tasks',
    title: 'My Tasks',
    type: 'tasks',
    size: 'medium',
    theme: 'cream',
    showWeather: false,
    showMembers: false,
    showSos: false,
    showWalkHome: false,
    showTasks: true,
    showGroceries: false,
  },
  {
    id: 'w-lists',
    title: 'Quick Lists',
    type: 'lists',
    size: 'small',
    theme: 'ocean',
    showWeather: false,
    showMembers: false,
    showSos: false,
    showWalkHome: false,
    showTasks: false,
    showGroceries: true,
  },
];

const WidgetPreviewBox: React.FC<{
  cfg: CustomWidgetConfig;
  circleName: string;
  memberCount: number;
  liveWeather: LiveWeatherData | null;
  activeGuardCount: number;
  openTasks: { id: string; title: string }[];
  listTitle: string;
  pendingItems: { id: string; text: string }[];
}> = ({ cfg, circleName, memberCount, liveWeather, activeGuardCount, openTasks, listTitle, pendingItems }) => {
  const styles = useThemedStyles(baseStyles);
  const { isDark: __isDark } = useAppTheme();
  const th = THEMES[cfg.theme] || THEMES.light;
  const widthStyle = cfg.size === 'small' ? '64%' : '100%';
  const minH = cfg.size === 'large' ? 185 : cfg.size === 'medium' ? 128 : 118;

  return (
    <View
      style={[
        styles.livePreviewCard,
        {
          width: widthStyle,
          minHeight: minH,
          backgroundColor: th.bg,
          borderColor: th.border,
          alignSelf: 'center',
        },
      ]}
    >
      <View style={styles.rowBetween}>
        <Text style={[styles.previewTitle, { color: th.text }]} numberOfLines={1}>
          {cfg.title || circleName || 'OUR NEST'}
        </Text>
        {cfg.showWeather && (
          <View style={[styles.softPill, { backgroundColor: th.pillBg }]}>
            <Text style={[styles.softPillText, { color: th.pillText }]}>
              {liveWeather ? `${liveWeather.temperatureC}°C` : '24°C'}
            </Text>
          </View>
        )}
      </View>

      {cfg.showMembers && (
        <Text style={[styles.previewSub, { color: th.sub }]} numberOfLines={1}>
          {activeGuardCount > 0 ? `${activeGuardCount} Walk-Home Guard active` : `${memberCount} members protected`}
        </Text>
      )}

      {cfg.showTasks && (
        <View style={{ gap: 2, marginTop: 2 }}>
          <Text style={[styles.previewMicroHeader, { color: th.sub }]}>TASKS ({openTasks.length})</Text>
          {(openTasks.length === 0 ? [{ id: 'd', title: 'All caught up today' }] : openTasks.slice(0, cfg.size === 'large' ? 3 : 2)).map((t) => (
            <Text key={t.id} style={[styles.previewItem, { color: th.text }]} numberOfLines={1}>• {t.title}</Text>
          ))}
        </View>
      )}

      {cfg.showGroceries && (
        <View style={{ gap: 2, marginTop: 2 }}>
          <Text style={[styles.previewMicroHeader, { color: th.sub }]}>{listTitle.toUpperCase()} ({pendingItems.length})</Text>
          {(pendingItems.length === 0 ? [{ id: 'g', text: 'Tap to open lists' }] : pendingItems.slice(0, cfg.size === 'large' ? 3 : 2)).map((g) => (
            <Text key={g.id} style={[styles.previewItem, { color: th.text }]} numberOfLines={1}>○ {g.text}</Text>
          ))}
        </View>
      )}

      {(cfg.showSos || cfg.showWalkHome) && (
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
          {cfg.showSos && (
            <View style={[styles.fakeBtn, { backgroundColor: '#C73A27' }]}>
              <Text style={styles.fakeBtnText}>SOS HELP</Text>
            </View>
          )}
          {cfg.showWalkHome && (
            <View style={[styles.fakeBtn, { backgroundColor: '#2F5FD0' }]}>
              <Text style={styles.fakeBtnText}>Walk-Home</Text>
            </View>
          )}
        </View>
      )}
    </View>
  );
};

export const WidgetsModal: React.FC<WidgetsModalProps> = ({
  visible,
  circleName,
  memberCount,
  liveWeather,
  hubData,
  activeGuardCount,
  onClose,
}) => {
  const styles = useThemedStyles(baseStyles);
  const { isDark: __isDark } = useAppTheme();
  const { showDialog } = useAppDialog();
  const { modalShowTick, handleModalShow } = useModalScrollFix(visible);
  const [widgets, setWidgets] = useState<CustomWidgetConfig[]>(STARTER_WIDGETS);
  const [editing, setEditing] = useState<CustomWidgetConfig | null>(null);

  useEffect(() => {
    if (!visible) return;
    AsyncStorage.getItem(STORAGE_WIDGETS_KEY)
      .then((raw) => {
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > 0) setWidgets(parsed);
        }
      })
      .catch(() => {});
  }, [visible]);

  if (!visible) return null;

  const openTasks = (hubData?.tasks || []).filter((t) => !t.done).slice(0, 4);
  const firstList = hubData?.lists?.[0];
  const pendingItems = (firstList?.items || []).filter((i) => !i.done);

  const persistWidgets = async (next: CustomWidgetConfig[]) => {
    setWidgets(next);
    await AsyncStorage.setItem(STORAGE_WIDGETS_KEY, JSON.stringify(next)).catch(() => {});
  };

  const handleCreateNew = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setEditing({
      id: `w-${Date.now()}`,
      title: `${circleName || 'Nest'} Custom`,
      type: 'combo',
      size: 'large',
      theme: 'midnight',
      showWeather: true,
      showMembers: true,
      showSos: true,
      showWalkHome: true,
      showTasks: true,
      showGroceries: true,
    });
  };

  const syncWidgetPayload = () => {
    WidgetSyncService.sync({
      circleName: circleName || 'OUR NEST',
      safetyStatus: activeGuardCount > 0 ? `${activeGuardCount} Walk-Home Guard active` : `${memberCount} members protected`,
      weatherLabel: liveWeather ? `${liveWeather.temperatureC}°C` : 'Live',
      tasks: openTasks.map((t) => t.title),
      listTitle: firstList?.title || 'Weekly Groceries',
      listPendingCount: pendingItems.length,
      listItems: pendingItems.slice(0, 4).map((i) => i.text),
    });
  };

  const handlePin = async (cfg: CustomWidgetConfig) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    syncWidgetPayload();
    const mappedType: 'safety' | 'tasks' | 'lists' =
      cfg.type === 'tasks' ? 'tasks' : cfg.type === 'lists' ? 'lists' : 'safety';
    const ok = await WidgetSyncService.pinWidget(mappedType);
    if (!ok) {
      showDialog({
        title: `Pin "${cfg.title}" Widget`,
        message: 'Long-press an empty space on your home screen → tap Widgets → find OUR NEST → drag your widget onto the screen.',
        type: 'info',
      });
    }
  };

  const handleSaveEditing = async (alsoPin: boolean) => {
    if (!editing) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const exists = widgets.some((w) => w.id === editing.id);
    const next = exists ? widgets.map((w) => (w.id === editing.id ? editing : w)) : [editing, ...widgets];
    await persistWidgets(next);
    syncWidgetPayload();
    if (alsoPin) {
      await handlePin(editing);
    } else {
      showDialog({ title: 'Widget Saved', message: `"${editing.title}" is saved to your Widgets gallery.`, type: 'success' });
    }
    setEditing(null);
  };

  const handleDeleteWidget = async (id: string) => {
    const next = widgets.filter((w) => w.id !== id);
    await persistWidgets(next.length > 0 ? next : STARTER_WIDGETS);
  };

  return (
    <Modal visible={visible} animationType="slide" statusBarTranslucent={true} onShow={handleModalShow} onRequestClose={() => (editing ? setEditing(null) : onClose())}>
      <View style={styles.container}>
        <StatusBar barStyle={__isDark ? "light-content" : "dark-content"} backgroundColor={__isDark ? "#131C31" : "#FFFFFF"} />
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.iconCircleBtn}
            onPress={() => (editing ? setEditing(null) : onClose())}
          >
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={__isDark ? '#F1F5F9' : '#17203A'} strokeWidth={2.4}>
              <Path d={editing ? 'M15 18l-6-6 6-6' : 'M18 6L6 18M6 6l12 12'} />
            </Svg>
          </TouchableOpacity>
          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>{editing ? 'Widget Editor' : 'Home Widgets'}</Text>
            <Text style={styles.headerSub}>
              {editing ? 'Live preview updates as you customize' : 'Build, preview & pin custom widgets'}
            </Text>
          </View>
          {!editing ? (
            <TouchableOpacity style={[styles.iconCircleBtn, { backgroundColor: adaptColorForDark('#E0F2FE', __isDark, 'input') }]} onPress={handleCreateNew}>
              <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#0284C7" strokeWidth={2.5}>
                <Path d="M12 5v14M5 12h14" />
              </Svg>
            </TouchableOpacity>
          ) : (
            <View style={{ width: 38 }} />
          )}
        </View>

        {editing ? (
          <ModalScrollView
            refreshTrigger={modalShowTick}
            style={styles.body}
            nestedScrollEnabled={true}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ padding: 16, paddingBottom: 64, gap: 14 }}
          >
            {/* Live Preview Stage */}
            <View style={styles.previewStage}>
              <Text style={styles.stageLabel}>LIVE HOME SCREEN PREVIEW ({editing.size.toUpperCase()})</Text>
              <WidgetPreviewBox
                cfg={editing}
                circleName={circleName}
                memberCount={memberCount}
                liveWeather={liveWeather}
                activeGuardCount={activeGuardCount}
                openTasks={openTasks}
                listTitle={firstList?.title || 'Weekly Groceries'}
                pendingItems={pendingItems}
              />
            </View>

            <View style={styles.sectionCard}>
              <Text style={styles.fieldLabel}>WIDGET TITLE</Text>
              <TextInput
                style={styles.input}
                value={editing.title}
                onChangeText={(txt) => setEditing({ ...editing, title: txt })}
                placeholder="e.g. Family Command Center"
                placeholderTextColor="#94A3B8"
              />

              <Text style={styles.fieldLabel}>WIDGET SIZE</Text>
              <View style={styles.chipRow}>
                {([
                  { id: 'small', label: 'Small (2×2)' },
                  { id: 'medium', label: 'Medium (4×2)' },
                  { id: 'large', label: 'Large (4×4)' },
                ] as const).map((s) => (
                  <TouchableOpacity
                    key={s.id}
                    style={[styles.chip, editing.size === s.id && styles.chipActive]}
                    onPress={() => setEditing({ ...editing, size: s.id })}
                  >
                    <Text style={[styles.chipText, editing.size === s.id && styles.chipTextActive]}>{s.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.fieldLabel}>THEME</Text>
              <View style={styles.chipRow}>
                {(Object.keys(THEMES) as WidgetThemeId[]).map((tid) => (
                  <TouchableOpacity
                    key={tid}
                    style={[styles.chip, editing.theme === tid && styles.chipActive]}
                    onPress={() => setEditing({ ...editing, theme: tid })}
                  >
                    <Text style={[styles.chipText, editing.theme === tid && styles.chipTextActive]}>{THEMES[tid].label}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.fieldLabel}>WIDGET TYPE PRESET</Text>
              <View style={styles.chipRow}>
                {([
                  { id: 'safety', label: 'Safety' },
                  { id: 'tasks', label: 'Tasks' },
                  { id: 'lists', label: 'Lists' },
                  { id: 'combo', label: 'Combo' },
                ] as const).map((tp) => (
                  <TouchableOpacity
                    key={tp.id}
                    style={[styles.chip, editing.type === tp.id && styles.chipActive]}
                    onPress={() => {
                      const next = { ...editing, type: tp.id };
                      if (tp.id === 'safety') Object.assign(next, { showSos: true, showWalkHome: true, showMembers: true, showWeather: true, showTasks: false, showGroceries: false });
                      if (tp.id === 'tasks') Object.assign(next, { showSos: false, showWalkHome: false, showMembers: false, showTasks: true, showGroceries: false });
                      if (tp.id === 'lists') Object.assign(next, { showSos: false, showWalkHome: false, showMembers: false, showTasks: false, showGroceries: true });
                      if (tp.id === 'combo') Object.assign(next, { showSos: true, showWalkHome: true, showMembers: true, showWeather: true, showTasks: true, showGroceries: true });
                      setEditing(next);
                    }}
                  >
                    <Text style={[styles.chipText, editing.type === tp.id && styles.chipTextActive]}>{tp.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.fieldLabel}>VISIBLE MODULES</Text>
              {([
                { key: 'showWeather', label: 'Show Weather Pill' },
                { key: 'showMembers', label: 'Show Protected Members' },
                { key: 'showSos', label: 'Show SOS Button' },
                { key: 'showWalkHome', label: 'Show Walk-Home Button' },
                { key: 'showTasks', label: 'Show Daily Tasks' },
                { key: 'showGroceries', label: 'Show Grocery Checklist' },
              ] as const).map((row) => (
                <View key={row.key} style={styles.toggleRow}>
                  <Text style={styles.toggleLabel}>{row.label}</Text>
                  <Switch
                    value={editing[row.key]}
                    onValueChange={(v) => setEditing({ ...editing, [row.key]: v })}
                    trackColor={{ false: '#CBD5E1', true: '#93C5FD' }}
                    thumbColor={editing[row.key] ? '#2F5FD0' : '#FFFFFF'}
                  />
                </View>
              ))}
            </View>

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <TouchableOpacity style={[styles.secondaryBtn, { flex: 1 }]} onPress={() => handleSaveEditing(false)}>
                <Text style={styles.secondaryBtnText}>Save Widget</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.primaryBtn, { flex: 1 }]} onPress={() => handleSaveEditing(true)}>
                <Text style={styles.primaryBtnText}>Save &amp; Pin</Text>
              </TouchableOpacity>
            </View>
          </ModalScrollView>
        ) : (
          <ModalScrollView
            refreshTrigger={modalShowTick}
            style={styles.body}
            nestedScrollEnabled={true}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ padding: 16, paddingBottom: 64, gap: 14 }}
          >
            <TouchableOpacity style={styles.createBannerBtn} onPress={handleCreateNew} activeOpacity={0.86}>
              <Text style={styles.createBannerTitle}>+ Create Custom Widget</Text>
              <Text style={styles.createBannerSub}>Choose size, colors, SOS, weather, tasks &amp; lists with live preview</Text>
            </TouchableOpacity>

            {widgets.map((w) => (
              <View key={w.id} style={styles.sectionCard}>
                <View style={styles.rowBetween}>
                  <Text style={styles.sectionTitle}>{w.title}</Text>
                  <Text style={styles.sizeTag}>{w.size.toUpperCase()} · {THEMES[w.theme].label}</Text>
                </View>
                <WidgetPreviewBox
                  cfg={w}
                  circleName={circleName}
                  memberCount={memberCount}
                  liveWeather={liveWeather}
                  activeGuardCount={activeGuardCount}
                  openTasks={openTasks}
                  listTitle={firstList?.title || 'Weekly Groceries'}
                  pendingItems={pendingItems}
                />
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TouchableOpacity style={[styles.secondaryBtn, { flex: 1 }]} onPress={() => setEditing(w)}>
                    <Text style={styles.secondaryBtnText}>Edit Preview</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[styles.primaryBtn, { flex: 1 }]} onPress={() => handlePin(w)}>
                    <Text style={styles.primaryBtnText}>Add to Home</Text>
                  </TouchableOpacity>
                  {widgets.length > 1 && (
                    <TouchableOpacity
                      style={[styles.secondaryBtn, { paddingHorizontal: 12, backgroundColor: '#FEF2F2', borderColor: '#FECACA' }]}
                      onPress={() => handleDeleteWidget(w.id)}
                    >
                      <Text style={[styles.secondaryBtnText, { color: '#DC2626' }]}>✕</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            ))}
          </ModalScrollView>
        )}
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
  headerCenter: { alignItems: 'center' },
  headerTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 19, color: '#17203A' },
  headerSub: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#64748B' },
  iconCircleBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1 },
  createBannerBtn: {
    backgroundColor: '#2F5FD0',
    borderRadius: 18,
    padding: 16,
    gap: 3,
  },
  createBannerTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 17, color: '#FFFFFF' },
  createBannerSub: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#DBEAFE' },
  previewStage: {
    backgroundColor: '#DCE8F7',
    borderRadius: 22,
    padding: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  stageLabel: { fontFamily: 'Nunito-ExtraBold', fontSize: 10.5, color: '#1E40AF', textAlign: 'center', letterSpacing: 0.6 },
  livePreviewCard: {
    borderRadius: 20,
    padding: 14,
    gap: 6,
    borderWidth: 1.5,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 12,
    elevation: 4,
  },
  sectionCard: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 16, gap: 10, borderWidth: 1, borderColor: '#E2E8F0' },
  sectionTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 16, color: '#17203A' },
  sizeTag: { fontFamily: 'Nunito-ExtraBold', fontSize: 10.5, color: '#64748B' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  previewTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 15, flex: 1 },
  previewSub: { fontFamily: 'Nunito-Bold', fontSize: 11.5 },
  previewMicroHeader: { fontFamily: 'Nunito-ExtraBold', fontSize: 9.5, letterSpacing: 0.5 },
  previewItem: { fontFamily: 'Nunito-Bold', fontSize: 12 },
  softPill: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 10 },
  softPillText: { fontFamily: 'Nunito-ExtraBold', fontSize: 11 },
  fakeBtn: { flex: 1, borderRadius: 10, paddingVertical: 8, alignItems: 'center' },
  fakeBtnText: { fontFamily: 'Nunito-ExtraBold', fontSize: 11.5, color: '#FFFFFF' },
  fieldLabel: { fontFamily: 'Nunito-ExtraBold', fontSize: 11, color: '#64748B', letterSpacing: 0.5, marginTop: 4 },
  input: {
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
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 12, backgroundColor: '#F1F5F9' },
  chipActive: { backgroundColor: '#2F5FD0' },
  chipText: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#475569' },
  chipTextActive: { color: '#FFFFFF' },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  toggleLabel: { fontFamily: 'Nunito-Bold', fontSize: 13.5, color: '#17203A' },
  primaryBtn: { backgroundColor: '#2F5FD0', borderRadius: 14, paddingVertical: 12, alignItems: 'center', justifyContent: 'center' },
  primaryBtnText: { fontFamily: 'Nunito-ExtraBold', fontSize: 13.5, color: '#FFFFFF' },
  secondaryBtn: { backgroundColor: '#EFF6FF', borderRadius: 14, paddingVertical: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#BFDBFE' },
  secondaryBtnText: { fontFamily: 'Nunito-ExtraBold', fontSize: 13.5, color: '#2F5FD0' },
});
