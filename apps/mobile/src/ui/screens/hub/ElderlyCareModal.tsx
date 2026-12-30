import React, { useState } from 'react';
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
  Image,
  Switch,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { useGuardian } from '../../../context/GuardianContext';
import {
  FamilyHubService,
  FamilyPrescription,
  SeniorCareSuggestion,
  SeniorCareHistoryEntry,
} from '../../../core/FamilyHubService';
import { FirebaseService } from '../../../core/firebase';
import { NotificationService } from '../../../core/NotificationService';
import { useAppDialog } from '../../components/AppDialog';
import { ModalScrollView, useModalScrollFix } from '../../components/ModalScrollView';
import { useThemedStyles, useAppTheme, adaptColorForDark } from '../../theme';

const RX_FREQUENCIES: FamilyPrescription['frequency'][] = [
  'Daily',
  'Twice Daily',
  'With Meals',
  'Weekly',
  'As Needed',
];

const SUGGESTION_CATS: SeniorCareSuggestion['category'][] = [
  'Health',
  'Meal',
  'Activity',
  'Reminder',
  'General',
];

export const ElderlyCareModal: React.FC<{
  visible: boolean;
  circleId?: string;
  prescriptions?: FamilyPrescription[];
  suggestions?: SeniorCareSuggestion[];
  history?: SeniorCareHistoryEntry[];
  memberNames?: string[];
  currentUserName?: string;
  currentUserId?: string;
  onClose: () => void;
}> = ({
  visible,
  circleId = '',
  prescriptions = [],
  suggestions = [],
  history = [],
  memberNames = [],
  currentUserName = 'Member',
  currentUserId = 'me',
  onClose,
}) => {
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
  const [showHistory, setShowHistory] = useState(false);
  const [memberName, setMemberName] = useState('Grandma');
  const [cutoffHour, setCutoffHour] = useState(10);
  const [graceMin, setGraceMin] = useState(30);
  const [isAdding, setIsAdding] = useState(false);

  // Suggestions form
  const [sugText, setSugText] = useState('');
  const [sugCat, setSugCat] = useState<SeniorCareSuggestion['category']>('Health');

  // Prescription form
  const [isAddingRx, setIsAddingRx] = useState(false);
  const [rxMember, setRxMember] = useState('Grandma');
  const [rxAssignedTo, setRxAssignedTo] = useState(memberNames[0] || currentUserName);
  const [rxMedName, setRxMedName] = useState('');
  const [rxDosage, setRxDosage] = useState('');
  const [rxTimes, setRxTimes] = useState('8:00 AM, 8:00 PM');
  const [rxFreq, setRxFreq] = useState<FamilyPrescription['frequency']>('Daily');
  const [rxDoctor, setRxDoctor] = useState('');
  const [rxNotes, setRxNotes] = useState('');
  const [rxAlarmEnabled, setRxAlarmEnabled] = useState(true);
  const [rxPhotoUri, setRxPhotoUri] = useState<string | undefined>(undefined);
  const [viewingPhotoUri, setViewingPhotoUri] = useState<string | null>(null);

  if (!visible) return null;

  const appendHistory = async (entry: Omit<SeniorCareHistoryEntry, 'id' | 'timestamp'>) => {
    if (!circleId) return;
    const item: SeniorCareHistoryEntry = {
      ...entry,
      id: `sch-${Date.now()}-${Math.floor(Math.random() * 100)}`,
      timestamp: Date.now(),
    };
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      seniorHistory: [item, ...(prev.seniorHistory || [])].slice(0, 120),
    }));
  };

  const handleBigCheckIn = async () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const primary = elderlyCheckIns[0];
    if (primary) {
      await confirmElderlyCheckIn(primary.id, 'MANUAL_TAP');
    }
    const targetName = primary?.memberName || currentUserName || 'Senior';
    await appendHistory({
      type: 'check_in',
      title: `${targetName} checked in OK`,
      memberName: targetName,
      actorName: currentUserName,
      notes: 'Confirmed safe via Senior Care check-in button',
    });
    if (circleId) {
      FirebaseService.publishAlert(circleId, {
        circleId,
        userId: currentUserId,
        userName: targetName,
        type: 'arrival',
        title: `Senior Check-In: ${targetName} is OK`,
        subtitle: `Confirmed by ${currentUserName} at ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
        timestamp: Date.now(),
        iconBg: '#DCFCE7',
        iconStroke: '#059669',
      }).catch(() => {});
    }
    showDialog({
      title: 'Check-In Recorded',
      message: `${targetName} is marked OK and your family has been alerted.`,
      type: 'success',
    });
  };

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

  const handleAddSuggestion = async () => {
    if (!sugText.trim() || !circleId) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const item: SeniorCareSuggestion = {
      id: `sug-${Date.now()}`,
      memberName: currentUserName || 'Family Member',
      text: sugText.trim(),
      category: sugCat,
      createdAt: Date.now(),
    };
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      seniorSuggestions: [item, ...(prev.seniorSuggestions || [])],
    }));
    setSugText('');
  };

  const handleDeleteSuggestion = async (id: string) => {
    if (!circleId) return;
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      seniorSuggestions: (prev.seniorSuggestions || []).filter((s) => s.id !== id),
    }));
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
    const medName = rxMedName.trim();
    const dosage = rxDosage.trim() || '1 dose';
    const times = rxTimes.trim() || '8:00 AM';
    const targetMember = rxMember.trim() || 'Grandma';

    const reminderIds = rxAlarmEnabled
      ? await NotificationService.scheduleMedicineReminders({
          memberName: targetMember,
          medicationName: medName,
          dosage,
          scheduleTimes: times,
        })
      : [];

    const uploadedPhotoUri = rxPhotoUri
      ? await FirebaseService.uploadCircleMedia(circleId, 'prescriptions', rxPhotoUri)
      : undefined;

    const newRx: FamilyPrescription = {
      id: `rx-${Date.now()}`,
      memberName: targetMember,
      assignedTo: rxAssignedTo || currentUserName,
      medicationName: medName,
      dosage,
      scheduleTimes: times,
      frequency: rxFreq,
      doctorName: rxDoctor.trim() || undefined,
      notes: rxNotes.trim() || undefined,
      photoUri: uploadedPhotoUri,
      reminderEnabled: rxAlarmEnabled,
      reminderIds,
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
    showDialog({
      title: rxAlarmEnabled ? 'Prescription & Alarm Saved' : 'Prescription Saved',
      message: rxAlarmEnabled
        ? `Scheduled daily alarm(s) for ${medName} (${times}).`
        : `${medName} added to Senior Care.`,
      type: 'success',
    });
  };

  const handleConfirmMedicineTaken = async (rx: FamilyPrescription) => {
    if (!circleId) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const nextTaken = !rx.takenToday;
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      prescriptions: (prev.prescriptions || []).map((item) =>
        item.id === rx.id
          ? { ...item, takenToday: nextTaken, lastTakenAt: nextTaken ? Date.now() : item.lastTakenAt, updatedAt: Date.now() }
          : item
      ),
    }));

    if (nextTaken) {
      const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const caregiver = rx.assignedTo || 'Family';
      await appendHistory({
        type: 'medication',
        title: `Took ${rx.medicationName} (${rx.dosage})`,
        memberName: rx.memberName,
        actorName: currentUserName,
        notes: `Alert sent to ${caregiver}`,
      });
      FirebaseService.publishAlert(circleId, {
        circleId,
        userId: currentUserId,
        userName: rx.memberName,
        type: 'arrival',
        title: `Medicine Taken: ${rx.memberName} took ${rx.medicationName}`,
        subtitle: `${rx.dosage} at ${timeStr} · Notifying ${caregiver}`,
        timestamp: Date.now(),
        iconBg: '#DCFCE7',
        iconStroke: '#059669',
      }).catch(() => {});
      showDialog({
        title: 'Family Alerted',
        message: `${rx.memberName}'s dose of ${rx.medicationName} is recorded and alerted to ${caregiver}.`,
        type: 'success',
      });
    }
  };

  const handleDeleteRx = async (rx: FamilyPrescription) => {
    if (!circleId) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    await NotificationService.cancelScheduledNotifications(rx.reminderIds);
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      prescriptions: (prev.prescriptions || []).filter((item) => item.id !== rx.id),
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
            <Text style={styles.headerSub}>Check-in, suggestions &amp; prescriptions</Text>
          </View>
          <TouchableOpacity
            style={[styles.iconCircleBtn, { backgroundColor: adaptColorForDark('#DCFCE7', __isDark, 'input') }]}
            onPress={() => setIsAddingRx((v) => !v)}
          >
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#059669" strokeWidth={2.5}>
              <Path d={isAddingRx ? 'M18 6L6 18M6 6l12 12' : 'M12 5v14M5 12h14'} />
            </Svg>
          </TouchableOpacity>
        </View>

        <ModalScrollView refreshTrigger={modalShowTick}
          style={styles.body}
          nestedScrollEnabled={true}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 16, paddingBottom: 72, gap: 14 }}
        >
          {/* BIG HIGHLIGHTED CHECK-IN BUTTON + SMALL HISTORY BUTTON */}
          <View style={styles.seniorHeroCard}>
            <TouchableOpacity style={styles.bigCheckInBtn} onPress={handleBigCheckIn} activeOpacity={0.86}>
              <Svg width={28} height={28} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth={2.8} strokeLinecap="round" strokeLinejoin="round">
                <Path d="M20 6L9 17l-5-5" />
              </Svg>
              <View>
                <Text style={styles.bigCheckInTitle}>I&apos;m OK — Check In</Text>
                <Text style={styles.bigCheckInSub}>Tap to alert family you&apos;re safe today</Text>
              </View>
            </TouchableOpacity>

            <View style={styles.heroMiniRow}>
              <TouchableOpacity style={styles.smallHistoryBtn} onPress={() => setShowHistory(true)} activeOpacity={0.8}>
                <Svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round">
                  <Path d="M3 3v5h5" />
                  <Path d="M3.05 13A9 9 0 1 0 6 5.3L3 8" />
                  <Path d="M12 7v5l4 2" />
                </Svg>
                <Text style={styles.smallHistoryText}>History ({history.length})</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.smallHistoryBtn, { backgroundColor: '#F1F5F9', borderColor: '#E2E8F0' }]}
                onPress={() => setIsAdding((v) => !v)}
                activeOpacity={0.8}
              >
                <Text style={[styles.smallHistoryText, { color: '#334155' }]}>
                  {isAdding ? 'Close Routine' : '+ Routine'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>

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
                  <TouchableOpacity key={h} style={[styles.chip, cutoffHour === h && styles.chipActive]} onPress={() => setCutoffHour(h)}>
                    <Text style={[styles.chipText, cutoffHour === h && styles.chipTextActive]}>{h}:00 AM</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={styles.fieldLabel}>GRACE PERIOD</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {[15, 30, 60].map((g) => (
                  <TouchableOpacity key={g} style={[styles.chip, graceMin === g && styles.chipActive]} onPress={() => setGraceMin(g)}>
                    <Text style={[styles.chipText, graceMin === g && styles.chipTextActive]}>{g} min</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <TouchableOpacity style={[styles.primaryBtn, { backgroundColor: '#059669' }]} onPress={handleAddSchedule}>
                <Text style={styles.primaryBtnText}>Save Routine</Text>
              </TouchableOpacity>
            </View>
          )}

          {elderlyCheckIns.map((ci) => {
            const color = ci.status === 'OVERDUE' ? '#EF4444' : ci.status === 'NUDGE_SENT' ? '#F59E0B' : '#10B981';
            const lastStr = ci.lastCheckInAt
              ? new Date(ci.lastCheckInAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
              : 'Not yet today';
            return (
              <View key={ci.id} style={styles.rowCard}>
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={styles.rowTitle}>{ci.memberName}</Text>
                    <View style={[styles.badge, { backgroundColor: color }]}>
                      <Text style={styles.badgeText}>{ci.status === 'OK' ? 'OK' : ci.status === 'NUDGE_SENT' ? 'NUDGED' : 'OVERDUE'}</Text>
                    </View>
                  </View>
                  <Text style={styles.cardSub}>Cutoff {ci.cutoffHour}:00 AM · Last: {lastStr}</Text>
                </View>
                <TouchableOpacity
                  style={[styles.smallHistoryBtn, { backgroundColor: '#FEF3C7', borderColor: '#FDE68A' }]}
                  onPress={() => nudgeElderlyCheckIn(ci.id, false)}
                >
                  <Text style={[styles.smallHistoryText, { color: '#92400E' }]}>Nudge</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => deleteElderlyCheckIn(ci.id)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                  <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="#94A3B8" strokeWidth={2.2}>
                    <Path d="M18 6L6 18M6 6l12 12" />
                  </Svg>
                </TouchableOpacity>
              </View>
            );
          })}

          {/* SUGGESTIONS FROM OTHER FAMILY MEMBERS */}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Suggestions from Family ({suggestions.length})</Text>
            <Text style={styles.cardSub}>Share gentle care tips, meal ideas, or reminders with your senior.</Text>
            <TextInput
              style={styles.input}
              placeholder="Write a suggestion (e.g. Drink warm water after lunch)"
              placeholderTextColor="#94A3B8"
              value={sugText}
              onChangeText={setSugText}
            />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {SUGGESTION_CATS.map((cat) => (
                <TouchableOpacity key={cat} style={[styles.chip, sugCat === cat && styles.chipActive]} onPress={() => setSugCat(cat)}>
                  <Text style={[styles.chipText, sugCat === cat && styles.chipTextActive]}>{cat}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <TouchableOpacity style={styles.primaryBtn} onPress={handleAddSuggestion}>
              <Text style={styles.primaryBtnText}>Post Suggestion</Text>
            </TouchableOpacity>

            {suggestions.length === 0 ? (
              <Text style={[styles.cardSub, { paddingTop: 4 }]}>No care suggestions yet.</Text>
            ) : (
              suggestions.map((s) => (
                <View key={s.id} style={styles.suggestionRow}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.suggestionText}>{s.text}</Text>
                    <Text style={styles.suggestionMeta}>
                      From {s.memberName} · {s.category} · {new Date(s.createdAt).toLocaleDateString()}
                    </Text>
                  </View>
                  <TouchableOpacity onPress={() => handleDeleteSuggestion(s.id)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                    <Svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="#94A3B8" strokeWidth={2.2}>
                      <Path d="M18 6L6 18M6 6l12 12" />
                    </Svg>
                  </TouchableOpacity>
                </View>
              ))
            )}
          </View>

          {/* PRESCRIPTIONS & MEDICINE ALARMS (SAME WINDOW) */}
          <View style={styles.rowBetween}>
            <Text style={[styles.cardTitle, { fontSize: 17 }]}>Prescriptions &amp; Alarms ({prescriptions.length})</Text>
            <TouchableOpacity
              style={[styles.smallHistoryBtn, { backgroundColor: '#DCFCE7', borderColor: '#86EFAC' }]}
              onPress={() => setIsAddingRx((v) => !v)}
            >
              <Text style={[styles.smallHistoryText, { color: '#059669' }]}>
                {isAddingRx ? 'Close Form' : '+ Add Rx'}
              </Text>
            </TouchableOpacity>
          </View>

          {isAddingRx && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>New Prescription &amp; Medicine Alarm</Text>
              <TextInput style={styles.input} placeholder="For (e.g. Grandma, Grandpa)" placeholderTextColor="#94A3B8" value={rxMember} onChangeText={setRxMember} />
              <TextInput style={styles.input} placeholder="Medication name (e.g. Metformin, Aspirin)" placeholderTextColor="#94A3B8" value={rxMedName} onChangeText={setRxMedName} />
              <View style={styles.btnRow}>
                <TextInput style={[styles.input, { flex: 1 }]} placeholder="Dosage (e.g. 500mg)" placeholderTextColor="#94A3B8" value={rxDosage} onChangeText={setRxDosage} />
                <TextInput style={[styles.input, { flex: 1 }]} placeholder="Times (e.g. 8:00 AM, 8:00 PM)" placeholderTextColor="#94A3B8" value={rxTimes} onChangeText={setRxTimes} />
              </View>
              <Text style={styles.fieldLabel}>FREQUENCY</Text>
              <View style={styles.chipWrapRow}>
                {RX_FREQUENCIES.map((freq) => (
                  <TouchableOpacity key={freq} style={[styles.chip, rxFreq === freq && styles.chipActive]} onPress={() => setRxFreq(freq)}>
                    <Text style={[styles.chipText, rxFreq === freq && styles.chipTextActive]}>{freq}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={styles.fieldLabel}>ALERT THIS MEMBER WHEN TAKEN</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {['All Family', ...memberNames].map((m) => (
                  <TouchableOpacity key={m} style={[styles.chip, rxAssignedTo === m && styles.chipActive]} onPress={() => setRxAssignedTo(m)}>
                    <Text style={[styles.chipText, rxAssignedTo === m && styles.chipTextActive]}>{m}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <View style={styles.alarmSwitchRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>Enable Daily Medicine Alarm</Text>
                  <Text style={styles.cardSub}>Sends notification reminder at scheduled times</Text>
                </View>
                <Switch
                  value={rxAlarmEnabled}
                  onValueChange={setRxAlarmEnabled}
                  trackColor={{ false: '#CBD5E1', true: '#86EFAC' }}
                  thumbColor={rxAlarmEnabled ? '#059669' : '#FFFFFF'}
                />
              </View>
              <TextInput style={styles.input} placeholder="Doctor / Pharmacy (optional)" placeholderTextColor="#94A3B8" value={rxDoctor} onChangeText={setRxDoctor} />
              <TextInput style={[styles.input, { height: 64, paddingTop: 10, textAlignVertical: 'top' }]} placeholder="Instructions, food notes or refill date..." placeholderTextColor="#94A3B8" multiline value={rxNotes} onChangeText={setRxNotes} />
              <View style={styles.btnRow}>
                <TouchableOpacity style={[styles.secondaryBtn, { flex: 1, backgroundColor: '#EFF6FF' }]} onPress={() => handlePickRxPhoto('camera')}>
                  <Text style={[styles.secondaryBtnText, { color: '#2F5FD0' }]}>Take Photo</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.secondaryBtn, { flex: 1, backgroundColor: '#ECFDF5' }]} onPress={() => handlePickRxPhoto('gallery')}>
                  <Text style={[styles.secondaryBtnText, { color: '#059669' }]}>Upload Photo</Text>
                </TouchableOpacity>
              </View>
              {!!rxPhotoUri && <Image source={{ uri: rxPhotoUri }} style={styles.rxPhotoPreview} resizeMode="cover" />}
              <TouchableOpacity style={[styles.primaryBtn, { backgroundColor: '#059669' }]} onPress={handleSavePrescription}>
                <Text style={styles.primaryBtnText}>Save Prescription &amp; Alarm</Text>
              </TouchableOpacity>
            </View>
          )}

          {prescriptions.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.cardSub}>
                No prescriptions yet. Tap + Add Rx to save medicine schedules, alarms, doctor info, and bottle photos.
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
                  <Text style={styles.rxTimePill}>Alarm: {rx.scheduleTimes}</Text>
                  {rx.reminderEnabled && <Text style={[styles.rxTimePill, { backgroundColor: '#ECFDF5', color: '#059669' }]}>Reminder On</Text>}
                  {!!rx.assignedTo && <Text style={styles.rxTimePill}>Alerts: {rx.assignedTo}</Text>}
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
                    style={[styles.primaryBtn, { flex: 1, backgroundColor: rx.takenToday ? '#E2E8F0' : '#059669' }]}
                    onPress={() => handleConfirmMedicineTaken(rx)}
                  >
                    <Text style={[styles.primaryBtnText, rx.takenToday && { color: '#334155' }]}>
                      {rx.takenToday ? '✓ Taken Today (Tap to undo)' : 'I Have Taken It'}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.secondaryBtn, { paddingHorizontal: 14, backgroundColor: '#FEE2E2' }]}
                    onPress={() => handleDeleteRx(rx)}
                  >
                    <Text style={[styles.secondaryBtnText, { color: '#DC2626' }]}>Remove</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))
          )}
        </ModalScrollView>

        {/* History Modal */}
        {showHistory && (
          <Modal visible={true} animationType="slide" onShow={handleModalShow} onRequestClose={() => setShowHistory(false)}>
            <View style={styles.container}>
              <View style={styles.header}>
                <TouchableOpacity style={styles.iconCircleBtn} onPress={() => setShowHistory(false)}>
                  <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={__isDark ? '#F1F5F9' : '#17203A'} strokeWidth={2.4}>
                    <Path d="M18 6L6 18M6 6l12 12" />
                  </Svg>
                </TouchableOpacity>
                <View style={styles.headerCenter}>
                  <Text style={styles.headerTitle}>Senior Care History</Text>
                  <Text style={styles.headerSub}>Check-ins &amp; taken medications</Text>
                </View>
                <View style={{ width: 38 }} />
              </View>
              <ModalScrollView refreshTrigger={modalShowTick} style={styles.body} nestedScrollEnabled={true} contentContainerStyle={{ padding: 16, paddingBottom: 64, gap: 10 }}>
                {history.length === 0 ? (
                  <View style={styles.emptyCard}>
                    <Text style={styles.cardSub}>No check-in or medication logs recorded yet.</Text>
                  </View>
                ) : (
                  history.map((h) => (
                    <View key={h.id} style={styles.rowCard}>
                      <View style={[styles.badge, { backgroundColor: h.type === 'medication' ? '#2F5FD0' : '#059669' }]}>
                        <Text style={styles.badgeText}>{h.type === 'medication' ? 'RX' : 'OK'}</Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.rowTitle}>{h.title}</Text>
                        <Text style={styles.cardSub}>
                          {new Date(h.timestamp).toLocaleString()}
                          {h.actorName ? ` · by ${h.actorName}` : ''}
                        </Text>
                        {!!h.notes && <Text style={styles.cardSub}>{h.notes}</Text>}
                      </View>
                    </View>
                  ))
                )}
              </ModalScrollView>
            </View>
          </Modal>
        )}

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
  seniorHeroCard: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 14, gap: 10, borderWidth: 1, borderColor: '#BBF7D0' },
  bigCheckInBtn: {
    backgroundColor: '#059669',
    borderRadius: 16,
    paddingVertical: 18,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    shadowColor: '#059669',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.28,
    shadowRadius: 8,
    elevation: 4,
  },
  bigCheckInTitle: { fontFamily: 'Fredoka-Bold', fontSize: 19, color: '#FFFFFF' },
  bigCheckInSub: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#DCFCE7' },
  heroMiniRow: { flexDirection: 'row', gap: 8 },
  smallHistoryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 12,
  },
  smallHistoryText: { fontFamily: 'Nunito-ExtraBold', fontSize: 12, color: '#2F5FD0' },
  card: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 16, gap: 10, borderWidth: 1, borderColor: '#E2E8F0' },
  emptyCard: { backgroundColor: '#FFFFFF', borderRadius: 18, padding: 18, alignItems: 'center' },
  rowCard: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 13, flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: '#E2E8F0' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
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
  suggestionRow: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 12, backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0' },
  suggestionText: { fontFamily: 'Nunito-Bold', fontSize: 13.5, color: '#17203A' },
  suggestionMeta: { fontFamily: 'Nunito-Bold', fontSize: 11, color: '#64748B' },
  alarmSwitchRow: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#F8FAFC', borderRadius: 14, padding: 12, borderWidth: 1, borderColor: '#E2E8F0' },
  rxMetaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  rxTimePill: { backgroundColor: '#EFF6FF', color: '#1E40AF', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10, fontFamily: 'Nunito-Bold', fontSize: 11.5 },
  rxPhotoPreview: { width: '100%', height: 150, borderRadius: 12 },
  rxPhotoThumb: { width: '100%', height: 140, borderRadius: 12 },
  photoLightbox: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.94)', justifyContent: 'center', alignItems: 'center', padding: 20, gap: 16 },
  photoLightboxImg: { width: '100%', height: '72%', borderRadius: 16 },
  photoCloseBtn: { backgroundColor: '#2F5FD0', paddingHorizontal: 28, paddingVertical: 12, borderRadius: 14 },
});
