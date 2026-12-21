import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  Platform,
  StatusBar,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { WidgetSyncService } from '../../../core/WidgetSyncService';
import { CircleHubData } from '../../../core/FamilyHubService';
import { LiveWeatherData } from '../../../core/WeatherService';
import { useAppDialog } from '../../components/AppDialog';

interface WidgetsModalProps {
  visible: boolean;
  circleName: string;
  memberCount: number;
  liveWeather: LiveWeatherData | null;
  hubData: CircleHubData | null;
  activeGuardCount: number;
  onClose: () => void;
}

export const WidgetsModal: React.FC<WidgetsModalProps> = ({
  visible,
  circleName,
  memberCount,
  liveWeather,
  hubData,
  activeGuardCount,
  onClose,
}) => {
  const { showDialog } = useAppDialog();
  if (!visible) return null;

  const openTasks = (hubData?.tasks || []).filter((t) => !t.done).slice(0, 3);
  const firstList = hubData?.lists?.[0];
  const pendingItems = (firstList?.items || []).filter((i) => !i.done);

  const handlePin = async (type: 'safety' | 'tasks' | 'lists', label: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const ok = await WidgetSyncService.pinWidget(type);
    if (!ok) {
      showDialog({
        title: `Add ${label} Widget`,
        message: 'Long-press an empty space on your phone home screen, tap Widgets, scroll to OUR NEST, and drag this widget onto your home screen.',
        type: 'info',
      });
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.container}>
        <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" translucent />
        <View style={styles.header}>
          <TouchableOpacity style={styles.iconCircleBtn} onPress={onClose}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#17203A" strokeWidth={2.4}>
              <Path d="M18 6L6 18M6 6l12 12" />
            </Svg>
          </TouchableOpacity>
          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>Home Widgets</Text>
            <Text style={styles.headerSub}>Pin live safety, tasks &amp; lists</Text>
          </View>
          <View style={{ width: 38 }} />
        </View>

        <ScrollView style={styles.body} contentContainerStyle={{ paddingBottom: 40, gap: 14 }}>
          <View style={styles.infoNote}>
            <Text style={styles.infoNoteText}>
              Add widgets to your Android home screen for 1-tap SOS, Walk-Home Guard, daily tasks, and shopping lists.
            </Text>
          </View>

          {/* 1. Safety & SOS Widget Preview */}
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Safety &amp; SOS Widget</Text>
            <View style={styles.previewCard}>
              <View style={styles.rowBetween}>
                <Text style={styles.previewTitle}>{circleName || 'OUR NEST'}</Text>
                <View style={styles.softPill}>
                  <Text style={styles.softPillText}>{liveWeather ? `${liveWeather.temperatureC}°C` : 'Live'}</Text>
                </View>
              </View>
              <Text style={styles.previewSub}>
                {activeGuardCount > 0 ? `${activeGuardCount} Walk-Home Guard active` : `${memberCount} members protected`}
              </Text>
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
                <View style={[styles.fakeBtn, { backgroundColor: '#C73A27' }]}>
                  <Text style={styles.fakeBtnText}>SOS HELP</Text>
                </View>
                <View style={[styles.fakeBtn, { backgroundColor: '#2F5FD0' }]}>
                  <Text style={styles.fakeBtnText}>Walk-Home</Text>
                </View>
              </View>
            </View>
            <TouchableOpacity style={styles.primaryBtn} onPress={() => handlePin('safety', 'Safety & SOS')}>
              <Text style={styles.primaryBtnText}>Add to Home Screen</Text>
            </TouchableOpacity>
          </View>

          {/* 2. Tasks Widget Preview */}
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>My Tasks Widget</Text>
            <View style={styles.previewCard}>
              <View style={styles.rowBetween}>
                <Text style={styles.previewTitle}>My Tasks ({openTasks.length})</Text>
                <View style={styles.softPill}><Text style={styles.softPillText}>+ Task</Text></View>
              </View>
              {openTasks.length === 0 ? (
                <Text style={styles.previewItem}>All caught up for today</Text>
              ) : (
                openTasks.map((t) => (
                  <Text key={t.id} style={styles.previewItem} numberOfLines={1}>• {t.title}</Text>
                ))
              )}
            </View>
            <TouchableOpacity style={styles.primaryBtn} onPress={() => handlePin('tasks', 'My Tasks')}>
              <Text style={styles.primaryBtnText}>Add to Home Screen</Text>
            </TouchableOpacity>
          </View>

          {/* 3. Lists Widget Preview */}
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Quick Lists Widget</Text>
            <View style={styles.previewCard}>
              <View style={styles.rowBetween}>
                <Text style={styles.previewTitle}>{firstList?.title || 'Weekly Groceries'}</Text>
                <View style={styles.softPill}><Text style={styles.softPillText}>{pendingItems.length} left</Text></View>
              </View>
              {pendingItems.length === 0 ? (
                <Text style={styles.previewItem}>Tap to open Family Lists</Text>
              ) : (
                pendingItems.slice(0, 3).map((it) => (
                  <Text key={it.id} style={styles.previewItem} numberOfLines={1}>○ {it.text}</Text>
                ))
              )}
            </View>
            <TouchableOpacity style={styles.primaryBtn} onPress={() => handlePin('lists', 'Quick Lists')}>
              <Text style={styles.primaryBtnText}>Add to Home Screen</Text>
            </TouchableOpacity>
          </View>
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
  headerCenter: { alignItems: 'center' },
  headerTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 19, color: '#17203A' },
  headerSub: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#64748B' },
  iconCircleBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, padding: 16 },
  infoNote: { backgroundColor: '#EFF6FF', borderRadius: 16, padding: 14, borderWidth: 1, borderColor: '#BFDBFE' },
  infoNoteText: { fontFamily: 'Nunito-Bold', fontSize: 12.5, color: '#1E3A8A', lineHeight: 18 },
  sectionCard: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 16, gap: 12, borderWidth: 1, borderColor: '#E2E8F0' },
  sectionTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 16, color: '#17203A' },
  previewCard: { backgroundColor: '#F8FAFC', borderRadius: 16, padding: 14, gap: 6, borderWidth: 1, borderColor: '#E2E8F0' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  previewTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 15, color: '#17203A' },
  previewSub: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#64748B' },
  previewItem: { fontFamily: 'Nunito-Bold', fontSize: 12.5, color: '#334155' },
  softPill: { backgroundColor: '#EFF6FF', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
  softPillText: { fontFamily: 'Nunito-ExtraBold', fontSize: 11, color: '#2F5FD0' },
  fakeBtn: { flex: 1, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  fakeBtnText: { fontFamily: 'Nunito-ExtraBold', fontSize: 12.5, color: '#FFFFFF' },
  primaryBtn: { backgroundColor: '#2F5FD0', borderRadius: 14, paddingVertical: 11, alignItems: 'center' },
  primaryBtnText: { fontFamily: 'Nunito-ExtraBold', fontSize: 14, color: '#FFFFFF' },
});
