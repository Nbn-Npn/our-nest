import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Platform,
  StatusBar,
  Share,
  Linking,
  Image,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { useGuardian } from '../../../context/GuardianContext';
import { FamilyHubService, FamilyIceCard, FamilyPrescription } from '../../../core/FamilyHubService';
import { useAppDialog } from '../../components/AppDialog';
import { ModalScrollView, useModalScrollFix } from '../../components/ModalScrollView';
import { useThemedStyles, useAppTheme, adaptColorForDark } from '../../theme';

/* ============================================================================
 * 1. WALK-HOME / TRANSIT SAFETY TIMER (DYNAMIC TRANSIT GUARD)
 * ==========================================================================*/
export const WalkHomeTimerModal: React.FC<{ visible: boolean; onClose: () => void }> = ({
  visible,
  onClose,
}) => {
  const styles = useThemedStyles(baseStyles);
  const { isDark: __isDark } = useAppTheme();
  const { modalShowTick, handleModalShow } = useModalScrollFix(visible);
  const {
    safetyTimers,
    startSafetyTimer,
    completeSafetyTimer,
    extendSafetyTimer,
    escalateSafetyTimer,
    cancelSafetyTimer,
    geofences,
  } = useGuardian();
  const { showDialog } = useAppDialog();

  const [destName, setDestName] = useState('Home Sanctuary');
  const [durationMin, setDurationMin] = useState(20);
  const [safePin, setSafePin] = useState('');
  const [pinEntry, setPinEntry] = useState('');
  const [nowMs, setNowMs] = useState(Date.now());

  useEffect(() => {
    if (!visible) return;
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, [visible]);

  if (!visible) return null;

  const activeTimers = (safetyTimers || []).filter(
    (t) => t.status === 'ACTIVE' || t.status === 'CHECK_IN_PENDING' || t.status === 'ESCALATED'
  );
  const destinations = Array.from(
    new Set(['Home Sanctuary', 'High School', 'Train Station', 'Gym', ...geofences.filter((g) => g.type === 'SAFE').map((g) => g.name)])
  ).slice(0, 6);

  const formatRemaining = (expiresAt: string | number) => {
    const exp = new Date(expiresAt).getTime();
    const diffSec = Math.max(0, Math.floor((exp - nowMs) / 1000));
    const m = Math.floor(diffSec / 60);
    const s = diffSec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  const handleStart = async () => {
    if (!destName.trim()) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const zone = geofences.find((g) => g.name.toLowerCase() === destName.trim().toLowerCase());
    await startSafetyTimer({
      destinationName: destName.trim(),
      destLat: zone?.center?.latitude,
      destLng: zone?.center?.longitude,
      durationMin,
      safePin: safePin.trim() || undefined,
    });
    setSafePin('');
    showDialog({
      title: 'Walk-Home Guard Active',
      message: `Your circle will be alerted automatically if you don't check in at "${destName.trim()}" within ${durationMin} min.`,
      type: 'success',
    });
  };

  const handleCheckIn = async (timer: any) => {
    try {
      await completeSafetyTimer(timer.id, timer.safePin ? pinEntry.trim() : undefined);
      setPinEntry('');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showDialog({ title: 'Safe Arrival Confirmed', message: `Checked in safely at ${timer.destinationName}.`, type: 'success' });
    } catch (e: any) {
      showDialog({ title: 'Wrong Safety PIN', message: e?.message || 'Enter the correct PIN to mark yourself safe.', type: 'danger' });
    }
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
            <Text style={styles.headerTitle}>Walk-Home Guard</Text>
            <Text style={styles.headerSub}>Dynamic transit safety timer</Text>
          </View>
          <View style={{ width: 38 }} />
        </View>

        <ModalScrollView refreshTrigger={modalShowTick} style={styles.body}  nestedScrollEnabled={true} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 64, gap: 14 }}>
          {activeTimers.map((timer) => {
            const isEsc = timer.status === 'ESCALATED';
            return (
              <View key={timer.id} style={[styles.card, isEsc && { borderColor: '#EF4444', backgroundColor: '#FEF2F2' }]}>
                <View style={styles.rowBetween}>
                  <View style={[styles.badge, { backgroundColor: isEsc ? '#EF4444' : '#F59E0B' }]}>
                    <Text style={styles.badgeText}>{isEsc ? 'ESCALATED' : 'ACTIVE GUARD'}</Text>
                  </View>
                  <Text style={[styles.countdownBig, isEsc && { color: '#DC2626' }]}>
                    {isEsc ? 'OVERDUE' : formatRemaining(timer.expiresAt)}
                  </Text>
                </View>

                <Text style={styles.cardTitle}>
                  {timer.userName} → {timer.destinationName}
                </Text>
                <Text style={styles.cardSub}>
                  {timer.safePin ? 'Safe PIN required to dismiss' : 'Tap Arrived Safe when you reach your destination'}
                </Text>

                {timer.safePin ? (
                  <TextInput
                    style={styles.input}
                    placeholder="Enter 4-digit Safety PIN..."
                    placeholderTextColor="#94A3B8"
                    value={pinEntry}
                    onChangeText={setPinEntry}
                    keyboardType="numeric"
                    secureTextEntry
                  />
                ) : null}

                <View style={styles.btnRow}>
                  <TouchableOpacity
                    style={[styles.primaryBtn, { flex: 1, backgroundColor: '#10B981' }]}
                    onPress={() => handleCheckIn(timer)}
                  >
                    <Text style={styles.primaryBtnText}>Arrived Safe</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.secondaryBtn, { paddingHorizontal: 14 }]}
                    onPress={() => extendSafetyTimer(timer.id, 10)}
                  >
                    <Text style={styles.secondaryBtnText}>+10m</Text>
                  </TouchableOpacity>
                </View>

                <View style={styles.btnRow}>
                  <TouchableOpacity
                    style={[styles.secondaryBtn, { flex: 1, backgroundColor: '#FEE2E2' }]}
                    onPress={() => escalateSafetyTimer(timer.id)}
                  >
                    <Text style={[styles.secondaryBtnText, { color: '#DC2626' }]}>Escalate Alert</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.secondaryBtn, { flex: 1 }]}
                    onPress={() => cancelSafetyTimer(timer.id)}
                  >
                    <Text style={styles.secondaryBtnText}>Cancel</Text>
                  </TouchableOpacity>
                </View>
              </View>
            );
          })}

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Start New Walk-Home Timer</Text>
            <Text style={styles.cardSub}>
              If you stop unexpectedly or miss your ETA, your family receives an automatic alert with your live GPS coordinates.
            </Text>

            <Text style={styles.fieldLabel}>DESTINATION</Text>
            <TextInput
              style={styles.input}
              value={destName}
              onChangeText={setDestName}
              placeholder="e.g. Home Sanctuary, Dorm, Bus Stop"
              placeholderTextColor="#94A3B8"
            />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {destinations.map((d) => (
                <TouchableOpacity
                  key={d}
                  style={[styles.chip, destName === d && styles.chipActive]}
                  onPress={() => setDestName(d)}
                >
                  <Text style={[styles.chipText, destName === d && styles.chipTextActive]}>{d}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <Text style={styles.fieldLabel}>EXPECTED ARRIVAL WINDOW</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {[10, 15, 20, 30, 45, 60].map((m) => (
                <TouchableOpacity
                  key={m}
                  style={[styles.chip, durationMin === m && styles.chipActive]}
                  onPress={() => setDurationMin(m)}
                >
                  <Text style={[styles.chipText, durationMin === m && styles.chipTextActive]}>{m} min</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.fieldLabel}>OPTIONAL SAFE PIN (ANTI-COERCION)</Text>
            <TextInput
              style={styles.input}
              value={safePin}
              onChangeText={setSafePin}
              placeholder="Leave blank or set 4-digit PIN"
              placeholderTextColor="#94A3B8"
              keyboardType="numeric"
              maxLength={6}
              secureTextEntry
            />

            <TouchableOpacity style={styles.primaryBtn} onPress={handleStart}>
              <Text style={styles.primaryBtnText}>Start Walk-Home Guard ({durationMin}m)</Text>
            </TouchableOpacity>
          </View>
        </ModalScrollView>
      </View>
    </Modal>
  );
};

/* ============================================================================
 * 2. PRIVACY-FIRST ZONE SHARING & TEMPORARY GUEST PASSES
 * ==========================================================================*/
export const GuestPassPrivacyModal: React.FC<{ visible: boolean; onClose: () => void }> = ({
  visible,
  onClose,
}) => {
  const styles = useThemedStyles(baseStyles);
  const { isDark: __isDark } = useAppTheme();
  const { modalShowTick, handleModalShow } = useModalScrollFix(visible);
  const { ghostMode, setGhostMode, guestPasses, createGuestPass, revokeGuestPass } = useGuardian();
  const { showDialog } = useAppDialog();
  const [guestName, setGuestName] = useState('');
  const [durationMin, setDurationMin] = useState(120);
  const [scope, setScope] = useState<'LIVE_LOCATION' | 'ACTIVE_TRIP'>('LIVE_LOCATION');

  if (!visible) return null;

  const activeMode = ghostMode.enabled
    ? (ghostMode.mode || 'fuzzy')
    : 'exact';

  const handleSelectPrivacyMode = async (mode: 'exact' | 'zone_only' | 'fuzzy') => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    await setGhostMode({
      ...ghostMode,
      enabled: mode !== 'exact',
      mode,
    });
  };

  const handleCreatePass = async () => {
    if (!guestName.trim()) {
      showDialog({ title: 'Guest Name Needed', message: 'Enter who you are sharing this temporary pass with (e.g. Babysitter, Coach).', type: 'warning' });
      return;
    }
    try {
      const res = await createGuestPass({ guestName: guestName.trim(), durationMin, scope });
      setGuestName('');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await Share.share({
        title: `Temporary Family Pass for ${res.pass.guestName}`,
        message: `Live safety pass (${Math.round(durationMin / 60 * 10) / 10}h expiry, no history exposed).\nAccess Token: ${res.pass.token}`,
      }).catch(() => {});
    } catch (e: any) {
      showDialog({ title: 'Could Not Create Pass', message: e?.message || 'Check server connection and try again.', type: 'danger' });
    }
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
            <Text style={styles.headerTitle}>Privacy & Guest Passes</Text>
            <Text style={styles.headerSub}>Zero data-selling · expiring links</Text>
          </View>
          <View style={{ width: 38 }} />
        </View>

        <ModalScrollView refreshTrigger={modalShowTick} style={styles.body}  nestedScrollEnabled={true} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 64, gap: 14 }}>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>My Location Privacy Mode</Text>
            <Text style={styles.cardSub}>
              Emergencies (SOS or escalated timers) automatically share exact GPS so help can find you.
            </Text>
            <View style={{ gap: 8 }}>
              {[
                { key: 'exact' as const, title: 'Exact Pinpoint', desc: 'Share live high-precision GPS with nest members.' },
                { key: 'zone_only' as const, title: 'Zone-Only Status', desc: 'Show only "At School" or "In Transit" instead of exact pin.' },
                { key: 'fuzzy' as const, title: 'Fuzzy Ghost Area', desc: `Obfuscate pin within ~${((ghostMode.diameterMeters || 1000) / 1000).toFixed(1)} km zone.` },
              ].map((opt) => {
                const selected = activeMode === opt.key;
                return (
                  <TouchableOpacity
                    key={opt.key}
                    style={[styles.modeOption, selected && styles.modeOptionActive]}
                    onPress={() => handleSelectPrivacyMode(opt.key)}
                  >
                    <Text style={[styles.modeTitle, selected && { color: '#5B21B6' }]}>{opt.title}</Text>
                    <Text style={styles.cardSub}>{opt.desc}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Create Temporary Guest Pass</Text>
            <Text style={styles.cardSub}>
              Share live status with a babysitter, carpool driver, or neighbor — zero location history or messages exposed.
            </Text>
            <TextInput
              style={styles.input}
              placeholder="Recipient (e.g. Coach Alex, Aunt Maya)"
              placeholderTextColor="#94A3B8"
              value={guestName}
              onChangeText={setGuestName}
            />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {[
                { label: '30m', val: 30 },
                { label: '2 Hours', val: 120 },
                { label: '8 Hours', val: 480 },
                { label: '24 Hours', val: 1440 },
              ].map((d) => (
                <TouchableOpacity
                  key={d.val}
                  style={[styles.chip, durationMin === d.val && styles.chipActive]}
                  onPress={() => setDurationMin(d.val)}
                >
                  <Text style={[styles.chipText, durationMin === d.val && styles.chipTextActive]}>{d.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={styles.chipWrapRow}>
              {([
                { key: 'LIVE_LOCATION' as const, label: 'Live Pin Only' },
                { key: 'ACTIVE_TRIP' as const, label: 'Active Trip Only' },
              ]).map((s) => (
                <TouchableOpacity
                  key={s.key}
                  style={[styles.chip, scope === s.key && styles.chipActive]}
                  onPress={() => setScope(s.key)}
                >
                  <Text style={[styles.chipText, scope === s.key && styles.chipTextActive]}>{s.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <TouchableOpacity style={[styles.primaryBtn, { backgroundColor: '#7C3AED' }]} onPress={handleCreatePass}>
              <Text style={styles.primaryBtnText}>Create & Share Guest Pass</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.sectionLabel}>ACTIVE PASSES ({guestPasses.length})</Text>
          {guestPasses.length === 0 ? (
            <View style={styles.emptyCard}><Text style={styles.cardSub}>No active temporary passes.</Text></View>
          ) : (
            guestPasses.map((p) => (
              <View key={p.id} style={styles.rowCard}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>{p.guestName}</Text>
                  <Text style={styles.cardSub}>
                    {p.token} · {p.scope === 'ACTIVE_TRIP' ? 'Trip Only' : 'Live Pin'} · Exp {new Date(p.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </Text>
                </View>
                <TouchableOpacity
                  style={styles.revokeBtn}
                  onPress={() => revokeGuestPass(p.id)}
                >
                  <Text style={styles.revokeBtnText}>Revoke</Text>
                </TouchableOpacity>
              </View>
            ))
          )}
        </ModalScrollView>
      </View>
    </Modal>
  );
};

/* ============================================================================
 * 3. PROACTIVE ELDERLY CARE: CHECK-INS & PRESCRIPTIONS
 * ==========================================================================*/
const RX_FREQUENCIES: FamilyPrescription['frequency'][] = [
  'Daily',
  'Twice Daily',
  'With Meals',
  'Weekly',
  'As Needed',
];

export const ElderlyCareModal: React.FC<{
  visible: boolean;
  circleId?: string;
  prescriptions?: FamilyPrescription[];
  onClose: () => void;
}> = ({ visible, circleId = '', prescriptions = [], onClose }) => {
  const styles = useThemedStyles(baseStyles);
  const { isDark: __isDark } = useAppTheme();
  const { modalShowTick, handleModalShow } = useModalScrollFix(visible);
  const {
    elderlyCheckIns,
    saveElderlyCheckIn,
    confirmElderlyCheckIn,
    nudgeElderlyCheckIn,
    deleteElderlyCheckIn,
    userProfile,
  } = useGuardian();
  const { showDialog } = useAppDialog();
  const [activeSection, setActiveSection] = useState<'checkins' | 'prescriptions'>('checkins');
  const [memberName, setMemberName] = useState('Grandma');
  const [cutoffHour, setCutoffHour] = useState(10);
  const [graceMin, setGraceMin] = useState(30);
  const [isAdding, setIsAdding] = useState(false);

  // Prescription form state
  const [isAddingRx, setIsAddingRx] = useState(false);
  const [rxMember, setRxMember] = useState('Grandma');
  const [rxMedName, setRxMedName] = useState('');
  const [rxDosage, setRxDosage] = useState('');
  const [rxTimes, setRxTimes] = useState('8:00 AM, 8:00 PM');
  const [rxFreq, setRxFreq] = useState<FamilyPrescription['frequency']>('Daily');
  const [rxDoctor, setRxDoctor] = useState('');
  const [rxNotes, setRxNotes] = useState('');
  const [rxPhotoUri, setRxPhotoUri] = useState<string | undefined>(undefined);
  const [viewingPhotoUri, setViewingPhotoUri] = useState<string | null>(null);

  if (!visible) return null;

  const handleAddSchedule = async () => {
    if (!memberName.trim()) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    await saveElderlyCheckIn({
      memberUserId: `elder-${memberName.trim().toLowerCase().replace(/\s+/g, '-')}`,
      memberName: memberName.trim(),
      cutoffHour,
      cutoffMinute: 0,
      graceMinutes: graceMin,
      caregiverName: userProfile.name,
    });
    setIsAdding(false);
  };

  const handlePickRxPhoto = async (source: 'camera' | 'gallery') => {
    try {
      if (source === 'camera') {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          showDialog({ title: 'Permission Needed', message: 'Camera permission is required to photograph prescriptions.', type: 'warning' });
          return;
        }
        const res = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.7 });
        if (!res.canceled && res.assets?.[0]?.uri) setRxPhotoUri(res.assets[0].uri);
      } else {
        const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
        if (!res.canceled && res.assets?.[0]?.uri) setRxPhotoUri(res.assets[0].uri);
      }
    } catch {}
  };

  const handleSavePrescription = async () => {
    if (!rxMedName.trim()) {
      showDialog({ title: 'Medication Required', message: 'Enter the medication or prescription name.', type: 'warning' });
      return;
    }
    if (!circleId) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const newRx: FamilyPrescription = {
      id: `rx-${Date.now()}`,
      memberName: rxMember.trim() || 'Grandma',
      medicationName: rxMedName.trim(),
      dosage: rxDosage.trim() || '1 dose',
      scheduleTimes: rxTimes.trim() || '8:00 AM',
      frequency: rxFreq,
      doctorName: rxDoctor.trim() || undefined,
      notes: rxNotes.trim() || undefined,
      photoUri: rxPhotoUri,
      takenToday: false,
      updatedAt: Date.now(),
    };
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      prescriptions: [newRx, ...(prev.prescriptions || [])],
    }));
    setRxMedName('');
    setRxDosage('');
    setRxDoctor('');
    setRxNotes('');
    setRxPhotoUri(undefined);
    setIsAddingRx(false);
  };

  const handleToggleRxTaken = async (rx: FamilyPrescription) => {
    if (!circleId) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const nextTaken = !rx.takenToday;
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      prescriptions: (prev.prescriptions || []).map((item) =>
        item.id === rx.id
          ? { ...item, takenToday: nextTaken, lastTakenAt: nextTaken ? Date.now() : item.lastTakenAt, updatedAt: Date.now() }
          : item
      ),
    }));
  };

  const handleDeleteRx = async (id: string) => {
    if (!circleId) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      prescriptions: (prev.prescriptions || []).filter((item) => item.id !== id),
    }));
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
            <Text style={styles.headerTitle}>Senior Care</Text>
            <Text style={styles.headerSub}>Check-ins &amp; prescriptions</Text>
          </View>
          <TouchableOpacity
            style={[styles.iconCircleBtn, { backgroundColor: adaptColorForDark('#DCFCE7', __isDark, 'input') }]}
            onPress={() => {
              if (activeSection === 'checkins') setIsAdding(!isAdding);
              else setIsAddingRx(!isAddingRx);
            }}
          >
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#059669" strokeWidth={2.5}>
              <Path d={(activeSection === 'checkins' ? isAdding : isAddingRx) ? 'M18 6L6 18M6 6l12 12' : 'M12 5v14M5 12h14'} />
            </Svg>
          </TouchableOpacity>
        </View>

        {/* Segmented Tabs */}
        <View style={styles.segTabBar}>
          <TouchableOpacity
            style={[styles.segTabBtn, activeSection === 'checkins' && styles.segTabBtnActive]}
            onPress={() => setActiveSection('checkins')}
          >
            <Text style={[styles.segTabText, activeSection === 'checkins' && styles.segTabTextActive]}>
              Check-Ins ({elderlyCheckIns.length})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.segTabBtn, activeSection === 'prescriptions' && styles.segTabBtnActive]}
            onPress={() => setActiveSection('prescriptions')}
          >
            <Text style={[styles.segTabText, activeSection === 'prescriptions' && styles.segTabTextActive]}>
              Prescriptions ({prescriptions.length})
            </Text>
          </TouchableOpacity>
        </View>

        <ModalScrollView refreshTrigger={modalShowTick}
          style={styles.body}
          nestedScrollEnabled={true}
          keyboardShouldPersistTaps="handled"
           contentContainerStyle={{ padding: 16, paddingBottom: 64, gap: 14 }}>
          {activeSection === 'checkins' ? (
            <>
              {isAdding && (
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Add Daily Check-In Routine</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Loved one's name (e.g. Grandma, Grandpa)"
                    placeholderTextColor="#94A3B8"
                    value={memberName}
                    onChangeText={setMemberName}
                  />
                  <Text style={styles.fieldLabel}>DAILY CUTOFF HOUR</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {[8, 9, 10, 11, 12].map((h) => (
                      <TouchableOpacity
                        key={h}
                        style={[styles.chip, cutoffHour === h && styles.chipActive]}
                        onPress={() => setCutoffHour(h)}
                      >
                        <Text style={[styles.chipText, cutoffHour === h && styles.chipTextActive]}>{h}:00 AM</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  <Text style={styles.fieldLabel}>GRACE PERIOD BEFORE CAREGIVER ALERT</Text>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    {[15, 30, 60].map((g) => (
                      <TouchableOpacity
                        key={g}
                        style={[styles.chip, graceMin === g && styles.chipActive]}
                        onPress={() => setGraceMin(g)}
                      >
                        <Text style={[styles.chipText, graceMin === g && styles.chipTextActive]}>{g} min</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  <TouchableOpacity style={[styles.primaryBtn, { backgroundColor: '#059669' }]} onPress={handleAddSchedule}>
                    <Text style={styles.primaryBtnText}>Save Routine</Text>
                  </TouchableOpacity>
                </View>
              )}

              {elderlyCheckIns.length === 0 ? (
                <View style={styles.emptyCard}>
                  <Text style={styles.cardSub}>No daily check-ins scheduled yet. Tap + to add one.</Text>
                </View>
              ) : (
                elderlyCheckIns.map((ci) => {
                  const color = ci.status === 'OVERDUE' ? '#EF4444' : ci.status === 'NUDGE_SENT' ? '#F59E0B' : '#10B981';
                  const lastStr = ci.lastCheckInAt
                    ? new Date(ci.lastCheckInAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                    : 'Not yet today';
                  return (
                    <View key={ci.id} style={styles.card}>
                      <View style={styles.rowBetween}>
                        <Text style={styles.cardTitle}>{ci.memberName}</Text>
                        <View style={[styles.badge, { backgroundColor: color }]}>
                          <Text style={styles.badgeText}>{ci.status === 'OK' ? 'OK' : ci.status === 'NUDGE_SENT' ? 'NUDGED' : 'OVERDUE'}</Text>
                        </View>
                      </View>
                      <Text style={styles.cardSub}>
                        Daily cutoff: {ci.cutoffHour}:{String(ci.cutoffMinute).padStart(2, '0')} AM (+{ci.graceMinutes}m grace)
                      </Text>
                      <Text style={styles.cardSub}>
                        Last activity: {lastStr} ({ci.lastActivitySource || 'MANUAL_TAP'})
                      </Text>

                      <TouchableOpacity
                        style={[styles.primaryBtn, { backgroundColor: '#10B981', minHeight: 48 }]}
                        onPress={() => {
                          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                          confirmElderlyCheckIn(ci.id, 'MANUAL_TAP');
                        }}
                      >
                        <Text style={[styles.primaryBtnText, { fontSize: 15 }]}>I&apos;m OK — Confirm Check-In</Text>
                      </TouchableOpacity>

                      <View style={styles.btnRow}>
                        <TouchableOpacity
                          style={[styles.secondaryBtn, { flex: 1, backgroundColor: '#FEF3C7' }]}
                          onPress={() => nudgeElderlyCheckIn(ci.id, false)}
                        >
                          <Text style={[styles.secondaryBtnText, { color: '#92400E' }]}>Send Gentle Nudge</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.secondaryBtn, { paddingHorizontal: 14 }]}
                          onPress={() => deleteElderlyCheckIn(ci.id)}
                        >
                          <Text style={[styles.secondaryBtnText, { color: '#DC2626' }]}>Remove</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  );
                })
              )}
            </>
          ) : (
            <>
              {isAddingRx && (
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Add Prescription / Medicine</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="For (e.g. Grandma, Grandpa)"
                    placeholderTextColor="#94A3B8"
                    value={rxMember}
                    onChangeText={setRxMember}
                  />
                  <TextInput
                    style={styles.input}
                    placeholder="Medication name (e.g. Metformin, Aspirin)"
                    placeholderTextColor="#94A3B8"
                    value={rxMedName}
                    onChangeText={setRxMedName}
                  />
                  <View style={styles.btnRow}>
                    <TextInput
                      style={[styles.input, { flex: 1 }]}
                      placeholder="Dosage (e.g. 500mg)"
                      placeholderTextColor="#94A3B8"
                      value={rxDosage}
                      onChangeText={setRxDosage}
                    />
                    <TextInput
                      style={[styles.input, { flex: 1 }]}
                      placeholder="Times (e.g. 8 AM, 8 PM)"
                      placeholderTextColor="#94A3B8"
                      value={rxTimes}
                      onChangeText={setRxTimes}
                    />
                  </View>
                  <Text style={styles.fieldLabel}>FREQUENCY</Text>
                  <View style={styles.chipWrapRow}>
                    {RX_FREQUENCIES.map((freq) => (
                      <TouchableOpacity
                        key={freq}
                        style={[styles.chip, rxFreq === freq && styles.chipActive]}
                        onPress={() => setRxFreq(freq)}
                      >
                        <Text style={[styles.chipText, rxFreq === freq && styles.chipTextActive]}>{freq}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  <TextInput
                    style={styles.input}
                    placeholder="Doctor / Pharmacy (optional)"
                    placeholderTextColor="#94A3B8"
                    value={rxDoctor}
                    onChangeText={setRxDoctor}
                  />
                  <TextInput
                    style={[styles.input, { height: 68, paddingTop: 10, textAlignVertical: 'top' }]}
                    placeholder="Instructions, food notes or refill date..."
                    placeholderTextColor="#94A3B8"
                    multiline
                    value={rxNotes}
                    onChangeText={setRxNotes}
                  />

                  <Text style={styles.fieldLabel}>PRESCRIPTION / BOTTLE PHOTO</Text>
                  <View style={styles.btnRow}>
                    <TouchableOpacity
                      style={[styles.secondaryBtn, { flex: 1, backgroundColor: '#EFF6FF' }]}
                      onPress={() => handlePickRxPhoto('camera')}
                    >
                      <Text style={[styles.secondaryBtnText, { color: '#2F5FD0' }]}>Take Photo</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.secondaryBtn, { flex: 1, backgroundColor: '#ECFDF5' }]}
                      onPress={() => handlePickRxPhoto('gallery')}
                    >
                      <Text style={[styles.secondaryBtnText, { color: '#059669' }]}>Upload Photo</Text>
                    </TouchableOpacity>
                  </View>
                  {!!rxPhotoUri && (
                    <Image source={{ uri: rxPhotoUri }} style={styles.rxPhotoPreview} resizeMode="cover" />
                  )}

                  <TouchableOpacity style={[styles.primaryBtn, { backgroundColor: '#059669' }]} onPress={handleSavePrescription}>
                    <Text style={styles.primaryBtnText}>Save Prescription</Text>
                  </TouchableOpacity>
                </View>
              )}

              {prescriptions.length === 0 ? (
                <View style={styles.emptyCard}>
                  <Text style={styles.cardSub}>
                    No prescriptions saved yet. Tap + to store medicines, dosage times, doctor details, and bottle photos.
                  </Text>
                </View>
              ) : (
                prescriptions.map((rx) => (
                  <View key={rx.id} style={styles.card}>
                    <View style={styles.rowBetween}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.cardTitle}>{rx.medicationName}</Text>
                        <Text style={styles.cardSub}>
                          {rx.memberName} · {rx.dosage} · {rx.frequency}
                        </Text>
                      </View>
                      <View style={[styles.badge, { backgroundColor: rx.takenToday ? '#10B981' : '#2F5FD0' }]}>
                        <Text style={styles.badgeText}>{rx.takenToday ? 'TAKEN' : rx.scheduleTimes}</Text>
                      </View>
                    </View>

                    <View style={styles.rxMetaRow}>
                      <Text style={styles.rxTimePill}>Time: {rx.scheduleTimes}</Text>
                      {!!rx.doctorName && <Text style={styles.rxTimePill}>Dr. {rx.doctorName}</Text>}
                    </View>

                    {!!rx.notes && <Text style={styles.cardSub}>{rx.notes}</Text>}

                    {!!rx.photoUri && (
                      <TouchableOpacity onPress={() => setViewingPhotoUri(rx.photoUri!)} activeOpacity={0.85}>
                        <Image source={{ uri: rx.photoUri }} style={styles.rxPhotoThumb} resizeMode="cover" />
                      </TouchableOpacity>
                    )}

                    <View style={styles.btnRow}>
                      <TouchableOpacity
                        style={[
                          styles.primaryBtn,
                          { flex: 1, backgroundColor: rx.takenToday ? '#E2E8F0' : '#059669' },
                        ]}
                        onPress={() => handleToggleRxTaken(rx)}
                      >
                        <Text style={[styles.primaryBtnText, rx.takenToday && { color: '#334155' }]}>
                          {rx.takenToday ? '✓ Taken Today' : 'Mark as Taken'}
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.secondaryBtn, { paddingHorizontal: 14, backgroundColor: '#FEE2E2' }]}
                        onPress={() => handleDeleteRx(rx.id)}
                      >
                        <Text style={[styles.secondaryBtnText, { color: '#DC2626' }]}>Remove</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ))
              )}
            </>
          )}
        </ModalScrollView>

        {!!viewingPhotoUri && (
          <Modal visible={true} transparent animationType="fade" onRequestClose={() => setViewingPhotoUri(null)}>
            <View style={styles.photoLightbox}>
              <Image source={{ uri: viewingPhotoUri }} style={styles.photoLightboxImg} resizeMode="contain" />
              <TouchableOpacity style={styles.photoCloseBtn} onPress={() => setViewingPhotoUri(null)}>
                <Text style={styles.primaryBtnText}>Close</Text>
              </TouchableOpacity>
            </View>
          </Modal>
        )}
      </View>
    </Modal>
  );
};

/* ============================================================================
 * 4. EMERGENCY ICE MEDICAL & INSURANCE LOCK-SCREEN CARD
 * ==========================================================================*/
export const IceMedicalCardModal: React.FC<{
  visible: boolean;
  circleId: string;
  iceCards: FamilyIceCard[];
  onClose: () => void;
}> = ({ visible, circleId, iceCards, onClose }) => {
  const styles = useThemedStyles(baseStyles);
  const { isDark: __isDark } = useAppTheme();
  const { modalShowTick, handleModalShow } = useModalScrollFix(visible);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);

  const [memberName, setMemberName] = useState('');
  const [bloodType, setBloodType] = useState('O+');
  const [allergies, setAllergies] = useState('');
  const [medications, setMedications] = useState('');
  const [insuranceProvider, setInsuranceProvider] = useState('');
  const [insurancePolicyNo, setInsurancePolicyNo] = useState('');
  const [primaryDoctor, setPrimaryDoctor] = useState('');
  const [contactPhone, setContactPhone] = useState('');

  if (!visible) return null;

  const activeCard = iceCards.find((c) => c.id === selectedId) || iceCards[0] || null;

  const handleSaveCard = async () => {
    if (!memberName.trim()) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const newCard: FamilyIceCard = {
      id: `ice-${Date.now()}`,
      memberName: memberName.trim(),
      bloodType: bloodType.trim() || 'Unknown',
      allergies: allergies.trim() || 'None known',
      medications: medications.trim() || 'None',
      conditions: 'None listed',
      insuranceProvider: insuranceProvider.trim() || 'Not specified',
      insurancePolicyNo: insurancePolicyNo.trim() || '-',
      primaryDoctor: primaryDoctor.trim() || 'Not specified',
      emergencyContacts: contactPhone.trim()
        ? [{ name: 'Emergency Contact', relation: 'Family', phone: contactPhone.trim() }]
        : [],
      organDonor: false,
      notes: '',
      updatedAt: Date.now(),
    };
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      iceCards: [newCard, ...(prev.iceCards || [])],
    }));
    setSelectedId(newCard.id);
    setIsEditing(false);
    setMemberName('');
    setAllergies('');
    setMedications('');
    setContactPhone('');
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
            <Text style={styles.headerTitle}>Medical ICE Card</Text>
            <Text style={styles.headerSub}>Emergency responder info</Text>
          </View>
          <TouchableOpacity style={[styles.iconCircleBtn, { backgroundColor: adaptColorForDark('#FEE2E2', __isDark, 'input') }]} onPress={() => setIsEditing(!isEditing)}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#DC2626" strokeWidth={2.5}>
              <Path d={isEditing ? 'M18 6L6 18M6 6l12 12' : 'M12 5v14M5 12h14'} />
            </Svg>
          </TouchableOpacity>
        </View>

        <ModalScrollView refreshTrigger={modalShowTick} style={styles.body}  nestedScrollEnabled={true} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 64, gap: 14 }}>
          {!isEditing && iceCards.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {iceCards.map((c) => {
                const active = activeCard?.id === c.id;
                return (
                  <TouchableOpacity
                    key={c.id}
                    style={[styles.chip, active && { backgroundColor: '#DC2626', borderColor: '#DC2626' }]}
                    onPress={() => setSelectedId(c.id)}
                  >
                    <Text style={[styles.chipText, active && { color: '#FFFFFF' }]}>{c.memberName}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          )}

          {isEditing ? (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Add Emergency Medical Card</Text>
              <TextInput style={styles.input} placeholder="Member Name" placeholderTextColor="#94A3B8" value={memberName} onChangeText={setMemberName} />
              <TextInput style={styles.input} placeholder="Blood Type (e.g. O+, A-, AB+)" placeholderTextColor="#94A3B8" value={bloodType} onChangeText={setBloodType} />
              <TextInput style={styles.input} placeholder="Allergies (e.g. Peanuts, Penicillin)" placeholderTextColor="#94A3B8" value={allergies} onChangeText={setAllergies} />
              <TextInput style={styles.input} placeholder="Medications" placeholderTextColor="#94A3B8" value={medications} onChangeText={setMedications} />
              <TextInput style={styles.input} placeholder="Insurance Provider" placeholderTextColor="#94A3B8" value={insuranceProvider} onChangeText={setInsuranceProvider} />
              <TextInput style={styles.input} placeholder="Policy / Member ID" placeholderTextColor="#94A3B8" value={insurancePolicyNo} onChangeText={setInsurancePolicyNo} />
              <TextInput style={styles.input} placeholder="Primary Doctor & Phone" placeholderTextColor="#94A3B8" value={primaryDoctor} onChangeText={setPrimaryDoctor} />
              <TextInput style={styles.input} placeholder="Emergency Contact Phone" placeholderTextColor="#94A3B8" value={contactPhone} onChangeText={setContactPhone} keyboardType="phone-pad" />
              <TouchableOpacity style={[styles.primaryBtn, { backgroundColor: '#DC2626' }]} onPress={handleSaveCard}>
                <Text style={styles.primaryBtnText}>Save ICE Medical Card</Text>
              </TouchableOpacity>
            </View>
          ) : activeCard ? (
            <View style={[styles.card, { borderColor: '#FCA5A5', borderWidth: 2 }]}>
              <View style={styles.rowBetween}>
                <View>
                  <Text style={{ fontFamily: 'Nunito-ExtraBold', fontSize: 11, color: '#DC2626', letterSpacing: 1 }}>
                    IN CASE OF EMERGENCY (ICE)
                  </Text>
                  <Text style={[styles.cardTitle, { fontSize: 24 }]}>{activeCard.memberName}</Text>
                </View>
                <View style={styles.bloodBadge}>
                  <Text style={styles.bloodBadgeText}>{activeCard.bloodType}</Text>
                </View>
              </View>

              <View style={styles.allergyBox}>
                <Text style={{ fontFamily: 'Nunito-ExtraBold', fontSize: 11, color: '#991B1B' }}>ALLERGIES</Text>
                <Text style={{ fontFamily: 'Nunito-Bold', fontSize: 15, color: '#7F1D1D', marginTop: 2 }}>
                  {activeCard.allergies}
                </Text>
              </View>

              <View style={styles.infoGrid}>
                <Text style={styles.infoLabel}>Medications</Text>
                <Text style={styles.infoVal}>{activeCard.medications}</Text>
                <Text style={styles.infoLabel}>Insurance</Text>
                <Text style={styles.infoVal}>{activeCard.insuranceProvider} · #{activeCard.insurancePolicyNo}</Text>
                <Text style={styles.infoLabel}>Primary Doctor</Text>
                <Text style={styles.infoVal}>{activeCard.primaryDoctor}</Text>
              </View>

              {activeCard.emergencyContacts?.map((c, idx) => (
                <TouchableOpacity
                  key={idx}
                  style={styles.iceCallBtn}
                  onPress={() => Linking.openURL(`tel:${c.phone}`)}
                >
                  <Text style={styles.iceCallBtnText}>Call {c.name} ({c.phone})</Text>
                </TouchableOpacity>
              ))}
            </View>
          ) : null}
        </ModalScrollView>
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
  segTabBar: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  segTabBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
  },
  segTabBtnActive: { backgroundColor: '#059669' },
  segTabText: { fontFamily: 'Nunito-ExtraBold', fontSize: 13, color: '#475569' },
  segTabTextActive: { color: '#FFFFFF' },
  rxMetaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  rxTimePill: {
    backgroundColor: '#EFF6FF',
    color: '#1E40AF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
    fontFamily: 'Nunito-Bold',
    fontSize: 11.5,
  },
  rxPhotoPreview: { width: '100%', height: 150, borderRadius: 12 },
  rxPhotoThumb: { width: '100%', height: 140, borderRadius: 12 },
  photoLightbox: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.94)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
    gap: 16,
  },
  photoLightboxImg: { width: '100%', height: '72%', borderRadius: 16 },
  photoCloseBtn: { backgroundColor: '#2F5FD0', paddingHorizontal: 28, paddingVertical: 12, borderRadius: 14 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 16, gap: 10, borderWidth: 1, borderColor: '#E2E8F0' },
  emptyCard: { backgroundColor: '#FFFFFF', borderRadius: 18, padding: 18, alignItems: 'center' },
  rowCard: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 13, flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: '#E2E8F0' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 16.5, color: '#17203A' },
  rowTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 15, color: '#17203A' },
  cardSub: { fontFamily: 'Nunito-Bold', fontSize: 12.5, color: '#64748B', lineHeight: 18 },
  fieldLabel: { fontFamily: 'Nunito-ExtraBold', fontSize: 11, color: '#64748B', letterSpacing: 0.6, marginTop: 4 },
  input: { height: 44, backgroundColor: '#F8FAFC', borderRadius: 14, borderWidth: 1, borderColor: '#E2E8F0', paddingHorizontal: 14, fontFamily: 'Nunito-Bold', fontSize: 14, color: '#17203A' },
  chipWrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12, backgroundColor: '#F1F5F9' },
  chipActive: { backgroundColor: '#2F5FD0' },
  chipText: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#475569' },
  chipTextActive: { color: '#FFFFFF' },
  primaryBtn: { height: 46, borderRadius: 14, backgroundColor: '#2F5FD0', alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  primaryBtnText: { fontFamily: 'Nunito-ExtraBold', fontSize: 14.5, color: '#FFFFFF' },
  secondaryBtn: { height: 42, borderRadius: 14, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' },
  secondaryBtnText: { fontFamily: 'Nunito-ExtraBold', fontSize: 13, color: '#334155' },
  btnRow: { flexDirection: 'row', gap: 8 },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10 },
  badgeText: { fontFamily: 'Nunito-ExtraBold', fontSize: 10.5, color: '#FFFFFF', letterSpacing: 0.5 },
  countdownBig: { fontFamily: 'Fredoka-Bold', fontSize: 22, color: '#B45309' },
  modeOption: { padding: 12, borderRadius: 16, backgroundColor: '#F8FAFC', borderWidth: 1.5, borderColor: '#E2E8F0', gap: 2 },
  modeOptionActive: { backgroundColor: '#F5F3FF', borderColor: '#7C3AED' },
  modeTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 15, color: '#17203A' },
  revokeBtn: { backgroundColor: '#FEE2E2', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12 },
  revokeBtnText: { fontFamily: 'Nunito-ExtraBold', fontSize: 12, color: '#DC2626' },
  sectionLabel: { fontFamily: 'Nunito-ExtraBold', fontSize: 11.5, color: '#64748B', letterSpacing: 0.6 },
  bloodBadge: { width: 58, height: 58, borderRadius: 29, backgroundColor: '#DC2626', alignItems: 'center', justifyContent: 'center' },
  bloodBadgeText: { fontFamily: 'Fredoka-Bold', fontSize: 20, color: '#FFFFFF' },
  allergyBox: { backgroundColor: '#FEF2F2', borderRadius: 14, padding: 12, borderWidth: 1, borderColor: '#FECACA' },
  infoGrid: { gap: 3, marginTop: 4 },
  infoLabel: { fontFamily: 'Nunito-ExtraBold', fontSize: 11, color: '#64748B', marginTop: 6 },
  infoVal: { fontFamily: 'Nunito-Bold', fontSize: 14, color: '#17203A' },
  iceCallBtn: { backgroundColor: '#DC2626', borderRadius: 14, height: 46, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  iceCallBtnText: { fontFamily: 'Nunito-ExtraBold', fontSize: 14, color: '#FFFFFF' },
});
