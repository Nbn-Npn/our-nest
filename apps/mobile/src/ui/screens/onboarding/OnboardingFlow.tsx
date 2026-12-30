import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  Animated,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  StatusBar,
  Linking,
  AppState,
  PermissionsAndroid,
  ActivityIndicator,
} from 'react-native';
import Svg, { Path, Circle, Rect, G } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import { Audio } from 'expo-av';
import { useGuardian } from '../../../context/GuardianContext';
import { useAppDialog } from '../../components/AppDialog';
import { LocationEngine } from '../../../core/LocationEngine';
import { NotificationService } from '../../../core/NotificationService';

interface OnboardingFlowProps {
  visible: boolean;
  onComplete: () => void;
}

type OnboardingStep =
  | 'profile'
  | 'role'
  | 'circle'
  | 'perm_location_while_using'
  | 'perm_location_always'
  | 'perm_location_precise'
  | 'perm_notifications'
  | 'perm_microphone'
  | 'perm_activity_recognition'
  | 'perm_display_over_apps';

const TOTAL_PERMS = 7;

const ROLE_OPTIONS = [
  { id: 'Mom', label: 'Mom', desc: 'Family organizer & caregiver' },
  { id: 'Dad', label: 'Dad', desc: 'Family organizer & caregiver' },
  { id: 'Son', label: 'Son', desc: 'Safe zones & driving alerts' },
  { id: 'Daughter', label: 'Daughter', desc: 'Safe zones & driving alerts' },
  { id: 'Grandparent', label: 'Grandparent', desc: 'Daily check-ins & quick SOS' },
  { id: 'Guardian', label: 'Guardian', desc: 'Trusted family member' },
];

export const OnboardingFlow: React.FC<OnboardingFlowProps> = ({
  visible,
  onComplete,
}) => {
  const {
    authUser,
    deviceId,
    userProfile,
    userCircles,
    updateUserProfile,
    createCircle,
    joinCircle,
  } = useGuardian();
  const { showDialog } = useAppDialog();

  const [currentStep, setCurrentStep] = useState<OnboardingStep>('profile');
  const [busy, setBusy] = useState(false);

  // Real user-synced form states (no dummy defaults)
  const [fullName, setFullName] = useState<string>('');
  const [phone, setPhone] = useState<string>('');
  const [birthMonth, setBirthMonth] = useState<string>('');
  const [birthDay, setBirthDay] = useState<string>('');
  const [birthYear, setBirthYear] = useState<string>('');
  const [selectedRole, setSelectedRole] = useState<string>('Mom');
  const [circleMode, setCircleMode] = useState<'create' | 'join'>('create');
  const [circleName, setCircleName] = useState<string>('');
  const [inviteCode, setInviteCode] = useState<string>('');

  // Permission granted states
  const [whileUsingGranted, setWhileUsingGranted] = useState(false);
  const [alwaysGranted, setAlwaysGranted] = useState(false);
  const [preciseGranted, setPreciseGranted] = useState(false);
  const [notifGranted, setNotifGranted] = useState(false);
  const [micGranted, setMicGranted] = useState(false);
  const [activityGranted, setActivityGranted] = useState(false);
  const [overlayDone, setOverlayDone] = useState(false);

  const contentFade = useRef(new Animated.Value(1)).current;

  // Hydrate fields from real signed-in profile whenever flow opens
  useEffect(() => {
    if (!visible) return;
    setCurrentStep('profile');
    setFullName(userProfile.name || authUser?.displayName || '');
    setPhone(userProfile.phone || '');
    setSelectedRole(
      ROLE_OPTIONS.some((r) => r.id === userProfile.role) ? userProfile.role : 'Mom'
    );
    if (userProfile.birthday && userProfile.birthday.includes('-')) {
      const [y, m, d] = userProfile.birthday.split('-');
      setBirthYear(y || '');
      setBirthMonth(m || '');
      setBirthDay(d || '');
    } else {
      setBirthYear('');
      setBirthMonth('');
      setBirthDay('');
    }
  }, [visible, userProfile.email, authUser?.uid]);

  const checkRealPermissions = async () => {
    try {
      const fg = await Location.getForegroundPermissionsAsync();
      const isFg = fg.status === 'granted';
      setWhileUsingGranted(isFg);
      setPreciseGranted(fg.android?.accuracy === 'fine' || (Platform.OS === 'ios' && isFg));

      const bg = await Location.getBackgroundPermissionsAsync();
      setAlwaysGranted(bg.status === 'granted');

      const notif = await Notifications.getPermissionsAsync();
      setNotifGranted(notif.status === 'granted');

      const mic = await Audio.getPermissionsAsync();
      setMicGranted(mic.granted);

      if (Platform.OS === 'android') {
        const act = await PermissionsAndroid.check(
          PermissionsAndroid.PERMISSIONS.ACTIVITY_RECOGNITION
        ).catch(() => false);
        setActivityGranted(act);
      } else {
        setActivityGranted(true);
      }
    } catch {}
  };

  useEffect(() => {
    if (visible) checkRealPermissions();
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && visible) {
        checkRealPermissions();
      }
    });
    return () => sub.remove();
  }, [visible]);

  const transitionTo = (nextStep: OnboardingStep) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    Animated.timing(contentFade, {
      toValue: 0,
      duration: 140,
      useNativeDriver: true,
    }).start(() => {
      setCurrentStep(nextStep);
      Animated.timing(contentFade, {
        toValue: 1,
        duration: 190,
        useNativeDriver: true,
      }).start();
    });
  };

  const handleSaveProfileNext = async () => {
    const cleanName = fullName.trim();
    if (!cleanName) {
      showDialog({
        title: 'Name Required',
        message: 'Please enter your name so your family knows who you are on the map and in chat.',
        type: 'warning',
      });
      return;
    }
    const cleanPhone = phone.trim();
    const birthday =
      birthYear.trim().length === 4 && birthMonth.trim() && birthDay.trim()
        ? `${birthYear.trim()}-${birthMonth.trim().padStart(2, '0')}-${birthDay.trim().padStart(2, '0')}`
        : userProfile.birthday;

    setBusy(true);
    try {
      await updateUserProfile({
        name: cleanName,
        phone: cleanPhone,
        initial: cleanName.charAt(0).toUpperCase(),
        ...(birthday ? { birthday } : {}),
      });
      transitionTo('role');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveRoleNext = async () => {
    setBusy(true);
    try {
      await updateUserProfile({
        role: selectedRole,
        avatarColor: selectedRole === 'Mom' ? '#7A4CC2' : selectedRole === 'Dad' ? '#2F5FD0' : userProfile.avatarColor || '#0F7F72',
      });
      if (userCircles.length === 0) {
        transitionTo('circle');
      } else {
        transitionTo('perm_location_while_using');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCircleContinue = async () => {
    if (circleMode === 'create') {
      const trimmed = circleName.trim();
      if (!trimmed) {
        showDialog({
          title: 'Nest Name Required',
          message: 'Enter a name for your Family Circle (for example, "The Sharma Family").',
          type: 'warning',
        });
        return;
      }
      setBusy(true);
      try {
        const res = await createCircle(trimmed);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        showDialog({
          title: 'Nest Created',
          message: `Your invite code is ${res.inviteCode}. Share it with your family members anytime from the Nest tab.`,
          type: 'success',
          buttons: [{ text: 'Continue Setup', onPress: () => transitionTo('perm_location_while_using') }],
        });
      } catch (err: any) {
        showDialog({
          title: 'Could Not Create Nest',
          message: err?.message || 'Please check your internet connection and try again.',
          type: 'danger',
        });
      } finally {
        setBusy(false);
      }
    } else {
      const code = inviteCode.trim().toUpperCase();
      if (!code) {
        showDialog({
          title: 'Invite Code Required',
          message: 'Enter the invite code shared by your family nest organizer.',
          type: 'warning',
        });
        return;
      }
      setBusy(true);
      try {
        await joinCircle(code);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        transitionTo('perm_location_while_using');
      } catch (err: any) {
        showDialog({
          title: 'Could Not Join Nest',
          message: err?.message || 'Invalid invite code. Please check with your family organizer.',
          type: 'danger',
        });
      } finally {
        setBusy(false);
      }
    }
  };

  // Permission 1: Location While Using
  const handleRequestWhileUsing = async () => {
    try {
      const res = await Location.requestForegroundPermissionsAsync();
      if (res.status === 'granted') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setWhileUsingGranted(true);
        setPreciseGranted(res.android?.accuracy === 'fine' || Platform.OS === 'ios');
        setTimeout(() => transitionTo('perm_location_always'), 300);
      } else {
        showDialog({
          title: 'Location Access Needed',
          message: 'Choose "While using the app" so your family can see your live position on the map.',
          type: 'warning',
          buttons: [
            { text: 'Skip for Now', style: 'cancel', onPress: () => transitionTo('perm_location_always') },
            { text: 'Open Settings', onPress: () => Linking.openSettings() },
          ],
        });
      }
    } catch {
      transitionTo('perm_location_always');
    }
  };

  // Permission 2: Background Location (Always)
  const handleRequestAlways = async () => {
    try {
      const res = await Location.requestBackgroundPermissionsAsync();
      if (res.status === 'granted') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setAlwaysGranted(true);
        setTimeout(() => transitionTo('perm_location_precise'), 300);
      } else {
        showDialog({
          title: 'Allow All The Time',
          message: 'Select "Allow all the time" in Settings so Safe Zone arrival/departure alerts and SOS tracking keep working when your screen is locked.',
          type: 'info',
          buttons: [
            { text: 'Skip for Now', style: 'cancel', onPress: () => transitionTo('perm_location_precise') },
            { text: 'Open Settings', onPress: () => Linking.openSettings() },
          ],
        });
      }
    } catch {
      transitionTo('perm_location_precise');
    }
  };

  // Permission 3: Precise GPS
  const handleRequestPrecise = async () => {
    try {
      const res = await Location.requestForegroundPermissionsAsync();
      const fine = res.android?.accuracy === 'fine' || (Platform.OS === 'ios' && res.status === 'granted');
      setPreciseGranted(fine);
      if (fine) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setTimeout(() => transitionTo('perm_notifications'), 300);
      } else {
        showDialog({
          title: 'Enable Precise Location',
          message: 'Turn on "Use precise location" in App Settings → Permissions → Location for accurate Home/School geofence alerts.',
          type: 'info',
          buttons: [
            { text: 'Continue', style: 'cancel', onPress: () => transitionTo('perm_notifications') },
            { text: 'Open Settings', onPress: () => Linking.openSettings() },
          ],
        });
      }
    } catch {
      transitionTo('perm_notifications');
    }
  };

  // Permission 4: Notifications
  const handleRequestNotifications = async () => {
    try {
      const res = await Notifications.requestPermissionsAsync();
      if (res.status === 'granted') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setNotifGranted(true);
        if (deviceId) NotificationService.initAndRegisterToken(deviceId).catch(() => {});
        setTimeout(() => transitionTo('perm_microphone'), 300);
      } else {
        showDialog({
          title: 'Notifications Recommended',
          message: 'Allow notifications so you never miss SOS alarms, incoming VoIP calls, or family messages.',
          type: 'info',
          buttons: [
            { text: 'Skip for Now', style: 'cancel', onPress: () => transitionTo('perm_microphone') },
            { text: 'Open Settings', onPress: () => Linking.openSettings() },
          ],
        });
      }
    } catch {
      transitionTo('perm_microphone');
    }
  };

  // Permission 5: Microphone (VoIP & Voice Notes)
  const handleRequestMicrophone = async () => {
    try {
      const res = await Audio.requestPermissionsAsync();
      if (res.granted) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setMicGranted(true);
        setTimeout(() => transitionTo('perm_activity_recognition'), 300);
      } else {
        showDialog({
          title: 'Microphone Needed for Calls',
          message: 'Allow microphone access to use Internet VoIP family calls and send voice notes in chat.',
          type: 'info',
          buttons: [
            { text: 'Skip for Now', style: 'cancel', onPress: () => transitionTo('perm_activity_recognition') },
            { text: 'Open Settings', onPress: () => Linking.openSettings() },
          ],
        });
      }
    } catch {
      transitionTo('perm_activity_recognition');
    }
  };

  // Permission 6: Physical Activity Recognition
  const handleRequestActivity = async () => {
    try {
      if (Platform.OS === 'android') {
        const res = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.ACTIVITY_RECOGNITION,
          {
            title: 'Physical Activity Permission',
            message: 'Detects walking, driving, or stationary state for smart battery saving and crash detection.',
            buttonPositive: 'Allow',
            buttonNegative: 'Skip',
          }
        );
        if (res === PermissionsAndroid.RESULTS.GRANTED) {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          setActivityGranted(true);
          setTimeout(() => transitionTo('perm_display_over_apps'), 300);
          return;
        }
      } else {
        setActivityGranted(true);
      }
      transitionTo('perm_display_over_apps');
    } catch {
      transitionTo('perm_display_over_apps');
    }
  };

  // Permission 7: Display Over Other Apps
  const handleRequestOverlay = () => {
    showDialog({
      title: 'Display Over Other Apps',
      message: 'Enable "Display over other apps" for OUR NEST so urgent SOS alarms and crash countdowns can appear over other apps.',
      type: 'info',
      buttons: [
        {
          text: 'Finish Setup',
          style: 'cancel',
          onPress: () => {
            setOverlayDone(true);
            handleFinish();
          },
        },
        {
          text: 'Open Settings',
          onPress: () => {
            setOverlayDone(true);
            Linking.openSettings();
          },
        },
      ],
    });
  };

  const handleFinish = async () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    if (deviceId) {
      NotificationService.initAndRegisterToken(deviceId).catch(() => {});
    }
    LocationEngine.getInstance().startTracking().catch(() => {});
    onComplete();
  };

  if (!visible) return null;

  const renderLogo = (size: number = 50) => (
    <Svg width={size} height={size} viewBox="0 0 200 200">
      <Rect width="200" height="200" rx="46" fill="#2F5FD0" />
      <G transform="matrix(0.82 0 0 0.82 18 18)">
        <Circle cx="100" cy="100" r="78" stroke="#FFC83D" strokeWidth="15" strokeLinecap="round" strokeDasharray="118, 372" transform="rotate(-70 100 100)" fill="none" />
        <Circle cx="100" cy="100" r="78" stroke="#FFFFFF" strokeWidth="15" strokeLinecap="round" strokeDasharray="118, 372" transform="rotate(50 100 100)" fill="none" />
        <Circle cx="100" cy="100" r="78" stroke="#CDB8F2" strokeWidth="15" strokeLinecap="round" strokeDasharray="118, 372" transform="rotate(170 100 100)" fill="none" />
        <Path d="M100 58C80 58 64 73 64 93c0 25 36 53 36 53s36-28 36-53c0-20-16-35-36-35z" fill="#FFFFFF" />
        <Path d="M100 106C88 97 83 91 83 85c0-5 4-8 8.5-8 3.5 0 6.5 2 8.5 5 2-3 5-5 8.5-5 4.5 0 8.5 3 8.5 8 0 6-5 12-17 21z" fill="#2F5FD0" />
      </G>
    </Svg>
  );

  const renderProgress = (index: number, label: string, backTo?: OnboardingStep) => (
    <View style={styles.progressHeader}>
      <View style={styles.progressTopRow}>
        {backTo ? (
          <TouchableOpacity style={styles.backBtn} onPress={() => transitionTo(backTo)} activeOpacity={0.7}>
            <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#17203A" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
              <Path d="m15 18-6-6 6-6" />
            </Svg>
          </TouchableOpacity>
        ) : (
          <View style={{ width: 34 }} />
        )}
        <Text style={styles.stepBadge}>PERMISSION {index} OF {TOTAL_PERMS}</Text>
        <Text style={styles.stepRightLabel}>{label}</Text>
      </View>
      <View style={styles.progressTrack}>
        {Array.from({ length: TOTAL_PERMS }).map((_, i) => (
          <View key={i} style={[styles.progressSeg, i < index && styles.progressSegActive]} />
        ))}
      </View>
    </View>
  );

  const renderPermCard = (opts: {
    stepIndex: number;
    label: string;
    backTo: OnboardingStep;
    iconBg: string;
    icon: React.ReactNode;
    title: string;
    subtitle: string;
    bullets: Array<{ title: string; desc: string }>;
    granted: boolean;
    statusText: string;
    primaryLabel: string;
    onPrimary: () => void;
    onSkip: () => void;
    skipLabel?: string;
  }) => (
    <Animated.View style={[styles.stepContainer, { opacity: contentFade }]}>
      {renderProgress(opts.stepIndex, opts.label, opts.backTo)}
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.permScroll}>
        <View style={styles.card}>
          <View style={[styles.permIconCircle, { backgroundColor: opts.iconBg }]}>{opts.icon}</View>
          <Text style={styles.permTitle}>{opts.title}</Text>
          <Text style={styles.permSubtitle}>{opts.subtitle}</Text>

          <View style={styles.bulletList}>
            {opts.bullets.map((b) => (
              <View key={b.title} style={styles.bulletRow}>
                <View style={styles.bulletCheck}>
                  <Svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="#0F7F72" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
                    <Path d="m5 12 5 5L20 7" />
                  </Svg>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.bulletTitle}>{b.title}</Text>
                  <Text style={styles.bulletDesc}>{b.desc}</Text>
                </View>
              </View>
            ))}
          </View>

          <View style={[styles.statusPill, opts.granted ? styles.statusPillOk : styles.statusPillWait]}>
            <View style={[styles.statusDot, { backgroundColor: opts.granted ? '#10B981' : '#F59E0B' }]} />
            <Text style={[styles.statusText, { color: opts.granted ? '#047857' : '#B45309' }]}>
              {opts.statusText}
            </Text>
          </View>
        </View>
      </ScrollView>

      <View style={styles.bottomActions}>
        <TouchableOpacity style={styles.primaryBtn} onPress={opts.onPrimary} activeOpacity={0.85}>
          <Text style={styles.primaryBtnText}>{opts.primaryLabel}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.skipBtn} onPress={opts.onSkip} activeOpacity={0.7}>
          <Text style={styles.skipBtnText}>{opts.skipLabel || 'Skip for now'}</Text>
        </TouchableOpacity>
      </View>
    </Animated.View>
  );

  const signedInEmail = userProfile.email || authUser?.email || '';

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFF9EF" />

      {/* STEP 1: PROFILE & PHONE (NO EMAIL RE-PROMPT, NO DUMMY SUGGESTIONS) */}
      {currentStep === 'profile' && (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Animated.View style={[styles.stepContainer, { opacity: contentFade }]}>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scrollBody}>
              <View style={styles.hero}>
                {renderLogo(56)}
                <Text style={styles.title}>Complete Your Profile</Text>
                <Text style={styles.subtitle}>
                  Confirm your name and phone number so your family can reach and identify you.
                </Text>
                {signedInEmail ? (
                  <View style={styles.accountPill}>
                    <Svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="#0F7F72" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
                      <Path d="m5 12 5 5L20 7" />
                    </Svg>
                    <Text style={styles.accountPillText}>{signedInEmail}</Text>
                  </View>
                ) : null}
              </View>

              <View style={styles.card}>
                <View style={styles.fieldGroup}>
                  <Text style={styles.label}>Full Name</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Enter your name"
                    placeholderTextColor="#94A3B8"
                    value={fullName}
                    onChangeText={setFullName}
                    autoCapitalize="words"
                  />
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.label}>Phone Number (for emergency dial &amp; SOS)</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="+977 98XXXXXXXX"
                    placeholderTextColor="#94A3B8"
                    value={phone}
                    onChangeText={setPhone}
                    keyboardType="phone-pad"
                  />
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.label}>Birthday (optional)</Text>
                  <View style={styles.dateRow}>
                    <TextInput
                      style={[styles.input, styles.dateInput]}
                      placeholder="MM"
                      placeholderTextColor="#94A3B8"
                      value={birthMonth}
                      onChangeText={setBirthMonth}
                      keyboardType="numeric"
                      maxLength={2}
                    />
                    <Text style={styles.dateSep}>/</Text>
                    <TextInput
                      style={[styles.input, styles.dateInput]}
                      placeholder="DD"
                      placeholderTextColor="#94A3B8"
                      value={birthDay}
                      onChangeText={setBirthDay}
                      keyboardType="numeric"
                      maxLength={2}
                    />
                    <Text style={styles.dateSep}>/</Text>
                    <TextInput
                      style={[styles.input, { flex: 1.5, textAlign: 'center' }]}
                      placeholder="YYYY"
                      placeholderTextColor="#94A3B8"
                      value={birthYear}
                      onChangeText={setBirthYear}
                      keyboardType="numeric"
                      maxLength={4}
                    />
                  </View>
                </View>
              </View>
            </ScrollView>

            <View style={styles.bottomActions}>
              <TouchableOpacity
                style={[styles.primaryBtn, busy && { opacity: 0.7 }]}
                onPress={handleSaveProfileNext}
                disabled={busy}
                activeOpacity={0.85}
              >
                {busy ? <ActivityIndicator color="#FFFFFF" size="small" /> : <Text style={styles.primaryBtnText}>Continue</Text>}
              </TouchableOpacity>
            </View>
          </Animated.View>
        </KeyboardAvoidingView>
      )}

      {/* STEP 2: FAMILY ROLE */}
      {currentStep === 'role' && (
        <Animated.View style={[styles.stepContainer, { opacity: contentFade }]}>
          <View style={styles.topBackRow}>
            <TouchableOpacity style={styles.backBtn} onPress={() => transitionTo('profile')} activeOpacity={0.7}>
              <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#17203A" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
                <Path d="m15 18-6-6 6-6" />
              </Svg>
            </TouchableOpacity>
          </View>
          <View style={[styles.hero, { marginTop: 4 }]}>
            <Text style={styles.title}>Your Family Role</Text>
            <Text style={styles.subtitle}>Helps tailor safety alerts and controls for your nest.</Text>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.rolesList}>
            {ROLE_OPTIONS.map((role) => {
              const active = selectedRole === role.id;
              return (
                <TouchableOpacity
                  key={role.id}
                  style={[styles.roleCard, active && styles.roleCardActive]}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    setSelectedRole(role.id);
                  }}
                  activeOpacity={0.8}
                >
                  <View style={[styles.roleIconBox, active && { backgroundColor: '#2F5FD0' }]}>
                    <Svg width={19} height={19} viewBox="0 0 24 24" fill="none" stroke={active ? '#FFFFFF' : '#2F5FD0'} strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round">
                      <Circle cx="12" cy="8" r="4" />
                      <Path d="M4 20a8 8 0 0 1 16 0" />
                    </Svg>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.roleLabel, active && { color: '#2F5FD0' }]}>{role.label}</Text>
                    <Text style={styles.roleDesc}>{role.desc}</Text>
                  </View>
                  {active && (
                    <View style={styles.roleCheck}>
                      <Svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
                        <Path d="m5 12 5 5L20 7" />
                      </Svg>
                    </View>
                  )}
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <View style={styles.bottomActions}>
            <TouchableOpacity
              style={[styles.primaryBtn, busy && { opacity: 0.7 }]}
              onPress={handleSaveRoleNext}
              disabled={busy}
              activeOpacity={0.85}
            >
              {busy ? <ActivityIndicator color="#FFFFFF" size="small" /> : <Text style={styles.primaryBtnText}>Continue</Text>}
            </TouchableOpacity>
          </View>
        </Animated.View>
      )}

      {/* STEP 3: CREATE OR JOIN CIRCLE (only if user has no circles yet) */}
      {currentStep === 'circle' && (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Animated.View style={[styles.stepContainer, { opacity: contentFade }]}>
            <View style={styles.topBackRow}>
              <TouchableOpacity style={styles.backBtn} onPress={() => transitionTo('role')} activeOpacity={0.7}>
                <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#17203A" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
                  <Path d="m15 18-6-6 6-6" />
                </Svg>
              </TouchableOpacity>
            </View>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scrollBody}>
              <View style={styles.hero}>
                {renderLogo(52)}
                <Text style={styles.title}>Connect Your Nest</Text>
                <Text style={styles.subtitle}>Create a private family nest or join with an invite code.</Text>
              </View>

              <View style={styles.segmentWrap}>
                <TouchableOpacity
                  style={[styles.segmentBtn, circleMode === 'create' && styles.segmentBtnActive]}
                  onPress={() => setCircleMode('create')}
                >
                  <Text style={[styles.segmentText, circleMode === 'create' && styles.segmentTextActive]}>Create Nest</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.segmentBtn, circleMode === 'join' && styles.segmentBtnActive]}
                  onPress={() => setCircleMode('join')}
                >
                  <Text style={[styles.segmentText, circleMode === 'join' && styles.segmentTextActive]}>Join Nest</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.card}>
                {circleMode === 'create' ? (
                  <View style={styles.fieldGroup}>
                    <Text style={styles.label}>Nest Name</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="e.g. The Sharma Family"
                      placeholderTextColor="#94A3B8"
                      value={circleName}
                      onChangeText={setCircleName}
                    />
                    <Text style={styles.helperText}>
                      You will receive a unique invite code to share with your family members.
                    </Text>
                  </View>
                ) : (
                  <View style={styles.fieldGroup}>
                    <Text style={styles.label}>Invite Code</Text>
                    <TextInput
                      style={[styles.input, { letterSpacing: 2, textTransform: 'uppercase' }]}
                      placeholder="e.g. SAFE-XXXX"
                      placeholderTextColor="#94A3B8"
                      value={inviteCode}
                      onChangeText={setInviteCode}
                      autoCapitalize="characters"
                      autoCorrect={false}
                    />
                    <Text style={styles.helperText}>
                      Ask your nest organizer for their invite code.
                    </Text>
                  </View>
                )}
              </View>
            </ScrollView>

            <View style={styles.bottomActions}>
              <TouchableOpacity
                style={[styles.primaryBtn, busy && { opacity: 0.7 }]}
                onPress={handleCircleContinue}
                disabled={busy}
                activeOpacity={0.85}
              >
                {busy ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={styles.primaryBtnText}>
                    {circleMode === 'create' ? 'Create Nest & Setup Permissions' : 'Join Nest & Setup Permissions'}
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          </Animated.View>
        </KeyboardAvoidingView>
      )}

      {/* PERMISSION 1: LOCATION (WHILE USING) */}
      {currentStep === 'perm_location_while_using' &&
        renderPermCard({
          stepIndex: 1,
          label: 'Location',
          backTo: userCircles.length === 0 ? 'circle' : 'role',
          iconBg: '#EFF6FF',
          icon: (
            <Svg width={36} height={36} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round">
              <Path d="M12 21s-7-4.35-7-10a7 7 0 0 1 14 0c0 5.65-7 10-7 10z" />
              <Circle cx="12" cy="10" r="2.5" />
            </Svg>
          ),
          title: 'Location While Using App',
          subtitle: 'Choose "While using the app" so your family can view your live marker when the app is open.',
          bullets: [
            { title: 'Live Family Map', desc: 'Shows your real-time position to invited nest members only.' },
            { title: 'Quick Safe Check-Ins', desc: 'Lets you share arrivals at Home, School, or Work.' },
          ],
          granted: whileUsingGranted,
          statusText: whileUsingGranted ? 'Granted' : 'Tap below to allow',
          primaryLabel: whileUsingGranted ? 'Continue' : 'Allow While Using App',
          onPrimary: whileUsingGranted ? () => transitionTo('perm_location_always') : handleRequestWhileUsing,
          onSkip: () => transitionTo('perm_location_always'),
        })}

      {/* PERMISSION 2: LOCATION (ALWAYS) */}
      {currentStep === 'perm_location_always' &&
        renderPermCard({
          stepIndex: 2,
          label: 'Background',
          backTo: 'perm_location_while_using',
          iconBg: '#ECFDF5',
          icon: (
            <Svg width={36} height={36} viewBox="0 0 24 24" fill="none" stroke="#0F7F72" strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round">
              <Path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              <Path d="m9 12 2 2 4-4" />
            </Svg>
          ),
          title: 'Background Location Disclosure',
          subtitle: 'OUR NEST collects location data to enable live family map sharing, safe-zone arrival alerts, activity routes, and SOS breadcrumbs even when the app is closed or not in use.',
          bullets: [
            { title: 'Automatic Place Alerts', desc: 'Notifies your family when you arrive or leave Home, School, or Danger Zones.' },
            { title: 'Walk-Home & SOS Guard', desc: 'Continues sharing emergency coordinates even when the app is closed or not in use.' },
          ],
          granted: alwaysGranted,
          statusText: alwaysGranted ? 'Granted' : 'Requires "Allow all the time"',
          primaryLabel: alwaysGranted ? 'Continue' : 'Allow All The Time',
          onPrimary: alwaysGranted ? () => transitionTo('perm_location_precise') : handleRequestAlways,
          onSkip: () => transitionTo('perm_location_precise'),
        })}

      {/* PERMISSION 3: PRECISE GPS */}
      {currentStep === 'perm_location_precise' &&
        renderPermCard({
          stepIndex: 3,
          label: 'Precise GPS',
          backTo: 'perm_location_always',
          iconBg: '#F5F3FF',
          icon: (
            <Svg width={36} height={36} viewBox="0 0 24 24" fill="none" stroke="#7C3AED" strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round">
              <Circle cx="12" cy="12" r="9" />
              <Path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
              <Circle cx="12" cy="12" r="3" />
            </Svg>
          ),
          title: 'Precise Location Accuracy',
          subtitle: 'Keep "Precise" turned ON for accurate 5-meter GPS boundaries and driving speed.',
          bullets: [
            { title: 'Eliminates False Alarms', desc: 'Prevents approximate 2km jumps from triggering wrong safe zones.' },
            { title: 'Accurate Speed & Routes', desc: 'Improves trip history and teenage driving alerts.' },
          ],
          granted: preciseGranted,
          statusText: preciseGranted ? 'Precise GPS Enabled' : 'Toggle Precise ON in dialog',
          primaryLabel: preciseGranted ? 'Continue' : 'Enable Precise Location',
          onPrimary: preciseGranted ? () => transitionTo('perm_notifications') : handleRequestPrecise,
          onSkip: () => transitionTo('perm_notifications'),
        })}

      {/* PERMISSION 4: NOTIFICATIONS */}
      {currentStep === 'perm_notifications' &&
        renderPermCard({
          stepIndex: 4,
          label: 'Notifications',
          backTo: 'perm_location_precise',
          iconBg: '#EFF6FF',
          icon: (
            <Svg width={36} height={36} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round">
              <Path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
              <Path d="M13.73 21a2 2 0 0 1-3.46 0" />
            </Svg>
          ),
          title: 'Allow Notifications',
          subtitle: 'Receive instant family alerts, incoming VoIP calls, chat messages, and SOS warnings.',
          bullets: [
            { title: 'Incoming Family Calls', desc: 'Alerts you immediately when someone calls over the internet.' },
            { title: 'Safety & Place Arrivals', desc: 'Instant ping for Home/School arrivals and low battery.' },
          ],
          granted: notifGranted,
          statusText: notifGranted ? 'Granted' : 'Tap below to allow',
          primaryLabel: notifGranted ? 'Continue' : 'Allow Notifications',
          onPrimary: notifGranted ? () => transitionTo('perm_microphone') : handleRequestNotifications,
          onSkip: () => transitionTo('perm_microphone'),
        })}

      {/* PERMISSION 5: MICROPHONE (VOIP & VOICE NOTES) */}
      {currentStep === 'perm_microphone' &&
        renderPermCard({
          stepIndex: 5,
          label: 'Microphone',
          backTo: 'perm_notifications',
          iconBg: '#ECFDF5',
          icon: (
            <Svg width={36} height={36} viewBox="0 0 24 24" fill="none" stroke="#0F7F72" strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round">
              <Path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
              <Path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v4M8 23h8" />
            </Svg>
          ),
          title: 'Allow Microphone Access',
          subtitle: 'Used only when you make Internet VoIP family calls, record voice notes, or activate SOS audio.',
          bullets: [
            { title: 'HD Internet VoIP Calls', desc: 'Talk with family members directly over Wi-Fi or mobile data.' },
            { title: 'Chat Voice Notes', desc: 'Tap the mic icon in any chat to send quick voice clips.' },
          ],
          granted: micGranted,
          statusText: micGranted ? 'Granted' : 'Tap below to allow',
          primaryLabel: micGranted ? 'Continue' : 'Allow Microphone',
          onPrimary: micGranted ? () => transitionTo('perm_activity_recognition') : handleRequestMicrophone,
          onSkip: () => transitionTo('perm_activity_recognition'),
        })}

      {/* PERMISSION 6: PHYSICAL ACTIVITY */}
      {currentStep === 'perm_activity_recognition' &&
        renderPermCard({
          stepIndex: 6,
          label: 'Activity',
          backTo: 'perm_microphone',
          iconBg: '#FEF3C7',
          icon: (
            <Svg width={36} height={36} viewBox="0 0 24 24" fill="none" stroke="#D97706" strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round">
              <Path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3H5c-.6 0-1.1.4-1.4.9l-1.5 2.8C2 10.9 2 11 2 11.2V16c0 .6.4 1 1 1h2" />
              <Circle cx="7" cy="17" r="2" />
              <Circle cx="17" cy="17" r="2" />
            </Svg>
          ),
          title: 'Physical Activity',
          subtitle: 'Detects walking, driving, or resting to arm crash detection and conserve battery life.',
          bullets: [
            { title: 'Vehicle Crash Detection', desc: 'Arms high-G crash detection only while driving.' },
            { title: 'All-Day Battery Saver', desc: 'Reduces GPS polling automatically when your phone is resting.' },
          ],
          granted: activityGranted,
          statusText: activityGranted ? 'Granted' : 'Tap below to allow',
          primaryLabel: activityGranted ? 'Continue' : 'Allow Physical Activity',
          onPrimary: activityGranted ? () => transitionTo('perm_display_over_apps') : handleRequestActivity,
          onSkip: () => transitionTo('perm_display_over_apps'),
        })}

      {/* PERMISSION 7: DISPLAY OVER OTHER APPS */}
      {currentStep === 'perm_display_over_apps' &&
        renderPermCard({
          stepIndex: 7,
          label: 'Emergency Overlay',
          backTo: 'perm_activity_recognition',
          iconBg: '#FFE4E6',
          icon: (
            <Svg width={36} height={36} viewBox="0 0 24 24" fill="none" stroke="#E11D48" strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round">
              <Rect x="2" y="3" width="20" height="14" rx="2" />
              <Path d="M8 21h8M12 17v4" />
              <Circle cx="12" cy="10" r="2.5" />
            </Svg>
          ),
          title: 'Display Over Other Apps',
          subtitle: 'Lets critical SOS alarms and crash countdowns pop up immediately even if another app is open.',
          bullets: [
            { title: 'Urgent SOS Alerts', desc: 'Never miss an emergency siren from a loved one.' },
            { title: 'Strictly Safety Only', desc: 'Zero ads or promotional popups.' },
          ],
          granted: overlayDone,
          statusText: overlayDone ? 'Configured' : 'Optional · Recommended for SOS',
          primaryLabel: overlayDone ? 'Enter OUR NEST' : 'Enable & Finish Setup',
          onPrimary: overlayDone ? handleFinish : handleRequestOverlay,
          onSkip: handleFinish,
          skipLabel: 'Skip & enter OUR NEST',
        })}
    </View>
  );
};

const TOP_PAD = Platform.OS === 'android' ? (StatusBar.currentHeight || 28) + 14 : 56;

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#FFF9EF',
    zIndex: 999,
  },
  stepContainer: {
    flex: 1,
    paddingTop: TOP_PAD,
    paddingHorizontal: 18,
    paddingBottom: 22,
  },
  scrollBody: {
    paddingBottom: 16,
    gap: 16,
  },
  permScroll: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingVertical: 12,
  },
  topBackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  backBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  progressHeader: {
    gap: 8,
    marginBottom: 8,
  },
  progressTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  stepBadge: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 11,
    color: '#2F5FD0',
    letterSpacing: 0.6,
  },
  stepRightLabel: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12,
    color: '#64748B',
  },
  progressTrack: {
    flexDirection: 'row',
    gap: 5,
  },
  progressSeg: {
    flex: 1,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#E2E8F0',
  },
  progressSegActive: {
    backgroundColor: '#2F5FD0',
  },
  hero: {
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
    marginBottom: 6,
  },
  title: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 25,
    color: '#17203A',
    textAlign: 'center',
  },
  subtitle: {
    fontFamily: 'Nunito-Regular',
    fontSize: 13.5,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 19,
    paddingHorizontal: 10,
  },
  accountPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 16,
    marginTop: 4,
  },
  accountPillText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12.5,
    color: '#065F46',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 18,
    gap: 14,
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 3,
  },
  fieldGroup: {
    gap: 5,
  },
  label: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12.5,
    color: '#334155',
    marginLeft: 2,
  },
  helperText: {
    fontFamily: 'Nunito-Regular',
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  input: {
    height: 46,
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    borderWidth: 1.2,
    borderColor: '#E2E8F0',
    paddingHorizontal: 14,
    fontFamily: 'Nunito-SemiBold',
    fontSize: 14.5,
    color: '#17203A',
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dateInput: {
    flex: 1,
    textAlign: 'center',
  },
  dateSep: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 18,
    color: '#94A3B8',
  },
  rolesList: {
    gap: 10,
    paddingVertical: 10,
  },
  roleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    borderWidth: 1.4,
    borderColor: '#E2E8F0',
  },
  roleCardActive: {
    borderColor: '#2F5FD0',
    backgroundColor: '#F3F7FF',
  },
  roleIconBox: {
    width: 40,
    height: 40,
    borderRadius: 13,
    backgroundColor: '#F3F7FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  roleLabel: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 16,
    color: '#17203A',
  },
  roleDesc: {
    fontFamily: 'Nunito-Regular',
    fontSize: 12.5,
    color: '#64748B',
  },
  roleCheck: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#2F5FD0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentWrap: {
    flexDirection: 'row',
    backgroundColor: '#F3F7FF',
    borderRadius: 14,
    padding: 4,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 11,
    alignItems: 'center',
  },
  segmentBtnActive: {
    backgroundColor: '#FFFFFF',
    elevation: 2,
  },
  segmentText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 13.5,
    color: '#64748B',
  },
  segmentTextActive: {
    color: '#2F5FD0',
  },
  permIconCircle: {
    width: 72,
    height: 72,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  permTitle: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 23,
    color: '#17203A',
    textAlign: 'center',
  },
  permSubtitle: {
    fontFamily: 'Nunito-Regular',
    fontSize: 13.5,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 20,
  },
  bulletList: {
    gap: 12,
    marginTop: 4,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  bulletCheck: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#ECFDF5',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  bulletTitle: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 13.5,
    color: '#17203A',
  },
  bulletDesc: {
    fontFamily: 'Nunito-Regular',
    fontSize: 12.5,
    color: '#64748B',
    lineHeight: 17,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 14,
    marginTop: 4,
  },
  statusPillOk: {
    backgroundColor: '#ECFDF5',
  },
  statusPillWait: {
    backgroundColor: '#FFFBEB',
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12.5,
  },
  bottomActions: {
    gap: 8,
    paddingTop: 10,
  },
  primaryBtn: {
    height: 48,
    borderRadius: 14,
    backgroundColor: '#2F5FD0',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#2F5FD0',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.24,
    shadowRadius: 8,
    elevation: 3,
  },
  primaryBtnText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 15,
    color: '#FFFFFF',
  },
  skipBtn: {
    paddingVertical: 8,
    alignItems: 'center',
  },
  skipBtnText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 13,
    color: '#64748B',
  },
});
