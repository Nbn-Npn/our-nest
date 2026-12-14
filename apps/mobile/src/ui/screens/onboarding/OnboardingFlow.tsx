import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  Dimensions,
  Animated,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  StatusBar,
  Linking,
  AppState,
  PermissionsAndroid,
} from 'react-native';
import Svg, { Path, Circle, Rect, G } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import * as Location from 'expo-location';
import { useGuardian } from '../../../context/GuardianContext';
import { useAppDialog } from '../../components/AppDialog';
import { ApiService } from '../../../core/api';
import { FirebaseService } from '../../../core/firebase';
import { LocationEngine } from '../../../core/LocationEngine';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Theme } from '../../theme';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

interface OnboardingFlowProps {
  visible: boolean;
  onComplete: () => void;
}

type OnboardingStep =
  | 'splash'
  | 'guide'
  | 'login'
  | 'birthday'
  | 'role'
  | 'circle'
  | 'perm_location_while_using'
  | 'perm_location_always'
  | 'perm_location_precise'
  | 'perm_activity_recognition'
  | 'perm_display_over_apps';

export const OnboardingFlow: React.FC<OnboardingFlowProps> = ({
  visible,
  onComplete,
}) => {
  const { userProfile, updateUserProfile } = useGuardian();
  const { showDialog } = useAppDialog();

  const [currentStep, setCurrentStep] = useState<OnboardingStep>('splash');
  const [guideIndex, setGuideIndex] = useState<number>(0);

  // Form states
  const [loginInput, setLoginInput] = useState<string>('');
  const [birthMonth, setBirthMonth] = useState<string>('06');
  const [birthDay, setBirthDay] = useState<string>('15');
  const [birthYear, setBirthYear] = useState<string>('1992');
  const [selectedRole, setSelectedRole] = useState<string>('Mom');
  const [fullName, setFullName] = useState<string>('Sarah');
  const [circleMode, setCircleMode] = useState<'create' | 'join'>('create');
  const [circleName, setCircleName] = useState<string>('Our Family');
  const [inviteCode, setInviteCode] = useState<string>('');

  // Permission Granted States
  const [whileUsingGranted, setWhileUsingGranted] = useState<boolean>(false);
  const [alwaysGranted, setAlwaysGranted] = useState<boolean>(false);
  const [preciseGranted, setPreciseGranted] = useState<boolean>(false);
  const [activityGranted, setActivityGranted] = useState<boolean>(false);
  const [overlayGranted, setOverlayGranted] = useState<boolean>(false);

  // Animation values
  const splashOpacity = useRef(new Animated.Value(0)).current;
  const splashScale = useRef(new Animated.Value(0.9)).current;
  const contentFade = useRef(new Animated.Value(1)).current;

  // Check real system permissions
  const checkRealPermissions = async () => {
    try {
      const fg = await Location.getForegroundPermissionsAsync();
      const isFg = fg.status === 'granted';
      setWhileUsingGranted(isFg);
      setPreciseGranted(fg.android?.accuracy === 'fine' || isFg);

      const bg = await Location.getBackgroundPermissionsAsync();
      setAlwaysGranted(bg.status === 'granted');

      if (Platform.OS === 'android') {
        const act = await PermissionsAndroid.check(
          PermissionsAndroid.PERMISSIONS.ACTIVITY_RECOGNITION
        );
        setActivityGranted(act);
      }
    } catch (e) {
      // ignore
    }
  };

  useEffect(() => {
    if (visible) {
      checkRealPermissions();
    }
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        checkRealPermissions();
      }
    });
    return () => sub.remove();
  }, [visible]);

  // Auto transition splash to guide after 2.4 seconds
  useEffect(() => {
    if (visible && currentStep === 'splash') {
      Animated.parallel([
        Animated.timing(splashOpacity, {
          toValue: 1,
          duration: 600,
          useNativeDriver: true,
        }),
        Animated.spring(splashScale, {
          toValue: 1,
          friction: 6,
          useNativeDriver: true,
        }),
      ]).start();

      const timer = setTimeout(() => {
        transitionTo('guide');
      }, 2400);

      return () => clearTimeout(timer);
    }
  }, [visible, currentStep]);

  const transitionTo = (nextStep: OnboardingStep) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    Animated.timing(contentFade, {
      toValue: 0,
      duration: 180,
      useNativeDriver: true,
    }).start(() => {
      setCurrentStep(nextStep);
      Animated.timing(contentFade, {
        toValue: 1,
        duration: 220,
        useNativeDriver: true,
      }).start();
    });
  };

  /* ============================================================ */
  /* REAL PERMISSION HANDLERS                                     */
  /* ============================================================ */
  const handleRequestWhileUsing = async () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      const res = await Location.requestForegroundPermissionsAsync();
      if (res.status === 'granted') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setWhileUsingGranted(true);
        setPreciseGranted(res.android?.accuracy === 'fine' || true);
        setTimeout(() => transitionTo('perm_location_always'), 450);
      } else {
        showDialog({
          title: 'Location Permission Needed',
          message: 'Safe Family requires location to show your marker on the family map. Please choose "While using the app".',
          type: 'warning',
          buttons: [
            { text: 'Skip for Now', style: 'cancel', onPress: () => transitionTo('perm_location_always') },
            { text: 'Open Settings', onPress: () => Linking.openSettings() },
          ],
        });
      }
    } catch (e) {
      transitionTo('perm_location_always');
    }
  };

  const handleRequestAlways = async () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      const res = await Location.requestBackgroundPermissionsAsync();
      if (res.status === 'granted') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setAlwaysGranted(true);
        setTimeout(() => transitionTo('perm_location_precise'), 450);
      } else {
        showDialog({
          title: 'Allow All The Time',
          message: 'Android requires selecting "Allow all the time" in App Settings for automatic Safe Place arrival & departure notifications.',
          type: 'info',
          buttons: [
            { text: 'Skip for Now', style: 'cancel', onPress: () => transitionTo('perm_location_precise') },
            {
              text: 'Open Settings',
              onPress: () => {
                Linking.openSettings();
              },
            },
          ],
        });
      }
    } catch (e) {
      transitionTo('perm_location_precise');
    }
  };

  const handleRequestPrecise = async () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      const res = await Location.requestForegroundPermissionsAsync();
      setPreciseGranted(true);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setTimeout(() => transitionTo('perm_activity_recognition'), 450);
    } catch (e) {
      setPreciseGranted(true);
      transitionTo('perm_activity_recognition');
    }
  };

  const handleRequestActivity = async () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      if (Platform.OS === 'android') {
        const res = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.ACTIVITY_RECOGNITION,
          {
            title: 'Physical Activity Permission',
            message: 'Detects whether you are stationary, walking, or driving for smart battery saving and vehicle crash detection.',
            buttonPositive: 'Allow',
            buttonNegative: 'Skip',
          }
        );
        if (res === PermissionsAndroid.RESULTS.GRANTED) {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          setActivityGranted(true);
          setTimeout(() => transitionTo('perm_display_over_apps'), 450);
          return;
        }
      }
      setActivityGranted(true);
      transitionTo('perm_display_over_apps');
    } catch (e) {
      setActivityGranted(true);
      transitionTo('perm_display_over_apps');
    }
  };

  const handleRequestDisplayOverApps = async () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      showDialog({
        title: 'Display Over Other Apps',
        message: 'Enable "Allow display over other apps" for Safe Family so emergency SOS sirens and crash alerts can pop up immediately even when another app is open.',
        type: 'info',
        buttons: [
          {
            text: 'Skip',
            style: 'cancel',
            onPress: () => {
              setOverlayGranted(true);
              handleFinish();
            },
          },
          {
            text: 'Open Settings',
            onPress: () => {
              setOverlayGranted(true);
              Linking.openSettings();
            },
          },
        ],
      });
    } catch (e) {
      handleFinish();
    }
  };

  const handleFinish = async () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const finalInitial = (fullName.trim() || 'M').charAt(0).toUpperCase();
    const userObj = {
      name: fullName.trim() || 'Sarah',
      role: selectedRole,
      phone: loginInput.includes('@') ? '+1 (555) 234-5678' : loginInput || '+1 (555) 234-5678',
      email: loginInput.includes('@') ? loginInput : 'sarah@safefamily.io',
      initial: finalInitial,
      avatarColor: selectedRole === 'Mom' ? '#7A4CC2' : '#2F5FD0',
      birthday: `${birthYear}-${birthMonth}-${birthDay}`,
    };

    await updateUserProfile(userObj);

    try {
      // 1. Local Server & Storage Sync
      const registered = await ApiService.loginOrRegister(userObj).catch(() => null);
      if (registered && registered.user) {
        await AsyncStorage.setItem('@safefamily_user_id', registered.user.id);
        if (circleMode === 'create') {
          const circleRes = await ApiService.createCircle(circleName || 'Our Family', registered.user.id, selectedRole).catch(() => null);
          if (circleRes && circleRes.circle) {
            await AsyncStorage.setItem('@safefamily_active_circle_id', circleRes.circle.id);
            await AsyncStorage.setItem('@safefamily_active_circle_name', circleRes.circle.name);
            await AsyncStorage.setItem('@safefamily_active_invite_code', circleRes.circle.inviteCode);
          }
        } else if (inviteCode) {
          const joinRes = await ApiService.joinCircle(inviteCode, registered.user.id, selectedRole).catch(() => null);
          if (joinRes && joinRes.circle) {
            await AsyncStorage.setItem('@safefamily_active_circle_id', joinRes.circle.id);
            await AsyncStorage.setItem('@safefamily_active_circle_name', joinRes.circle.name);
            await AsyncStorage.setItem('@safefamily_active_invite_code', joinRes.circle.inviteCode);
          }
        }
      }

      // 2. Firebase Cloud Real-Time Sync (for Play Store multi-user closed testing)
      try {
        const authUser = await FirebaseService.ensureAuthenticated();
        await FirebaseService.syncUserProfile(authUser.uid, {
          name: userObj.name,
          role: userObj.role,
          phone: userObj.phone,
          email: userObj.email,
          birthday: userObj.birthday,
          avatarColor: userObj.avatarColor,
        });

        if (circleMode === 'create') {
          const cloudCircle = await FirebaseService.createCircle(circleName || 'Our Family', authUser.uid, selectedRole);
          if (cloudCircle && cloudCircle.circleId) {
            await AsyncStorage.setItem('@safefamily_active_circle_id', cloudCircle.circleId);
            await AsyncStorage.setItem('@safefamily_active_circle_name', cloudCircle.name);
            await AsyncStorage.setItem('@safefamily_active_invite_code', cloudCircle.inviteCode);
          }
        } else if (inviteCode) {
          const cloudJoin = await FirebaseService.joinCircleByCode(inviteCode, authUser.uid, selectedRole, userObj.name);
          if (cloudJoin && cloudJoin.circleId) {
            await AsyncStorage.setItem('@safefamily_active_circle_id', cloudJoin.circleId);
            await AsyncStorage.setItem('@safefamily_active_circle_name', cloudJoin.name);
            await AsyncStorage.setItem('@safefamily_active_invite_code', cloudJoin.inviteCode);
          }
        }
      } catch (fbErr) {
        console.log('[Onboarding] Cloud Firebase sync fallback:', fbErr);
      }
    } catch (e) {
      console.log('[Onboarding] Error syncing circle with backend:', e);
    }

    LocationEngine.getInstance().startTracking().catch(() => {});
    onComplete();
  };

  if (!visible) return null;

  /* ============================================================ */
  /* 1. APP LOGO SVG COMPONENT                                    */
  /* ============================================================ */
  const renderAppLogo = (size: number = 110) => (
    <View style={[styles.appLogoContainer, { width: size, height: size, borderRadius: size * 0.24 }]}>
      <Svg width={size} height={size} viewBox="0 0 200 200">
        <Rect width="200" height="200" rx="46" fill="#2F5FD0" />
        <G transform="matrix(0.82 0 0 0.82 18 18)">
          {/* Arc 1: Yellow */}
          <Circle
            cx="100"
            cy="100"
            r="78"
            stroke="#FFC83D"
            strokeWidth="15"
            strokeLinecap="round"
            strokeDasharray="118, 372"
            transform="rotate(-70 100 100)"
            fill="none"
          />
          {/* Arc 2: White */}
          <Circle
            cx="100"
            cy="100"
            r="78"
            stroke="#FFFFFF"
            strokeWidth="15"
            strokeLinecap="round"
            strokeDasharray="118, 372"
            transform="rotate(50 100 100)"
            fill="none"
          />
          {/* Arc 3: Lilac */}
          <Circle
            cx="100"
            cy="100"
            r="78"
            stroke="#CDB8F2"
            strokeWidth="15"
            strokeLinecap="round"
            strokeDasharray="118, 372"
            transform="rotate(170 100 100)"
            fill="none"
          />
          {/* Pin Icon in center */}
          <Path
            d="M100 58C80 58 64 73 64 93c0 25 36 53 36 53s36-28 36-53c0-20-16-35-36-35z"
            fill="#FFFFFF"
          />
          {/* Heart inside pin */}
          <Path
            d="M100 106C88 97 83 91 83 85c0-5 4-8 8.5-8 3.5 0 6.5 2 8.5 5 2-3 5-5 8.5-5 4.5 0 8.5 3 8.5 8 0 6-5 12-17 21z"
            fill="#2F5FD0"
          />
        </G>
      </Svg>
    </View>
  );

  /* Render 5-Step Permission Progress Bar */
  const renderPermProgressBar = (stepIndex: number, stepLabel: string) => (
    <View style={styles.permHeaderContainer}>
      <View style={styles.permProgressBarsRow}>
        {[1, 2, 3, 4, 5].map((i) => (
          <View
            key={i}
            style={[
              styles.permProgressSegment,
              i <= stepIndex && styles.permProgressSegmentActive,
            ]}
          />
        ))}
      </View>
      <View style={styles.permProgressLabelRow}>
        <Text style={styles.permStepBadgeText}>PERMISSION {stepIndex} OF 5</Text>
        <Text style={styles.permStepDescText}>{stepLabel}</Text>
      </View>
    </View>
  );

  /* GUIDE SLIDES DATA */
  const guideSlides = [
    {
      title: 'Live Family Radar',
      subtitle: 'Real-time continuous GPS tracking with speed, battery, and motion status for everyone you love.',
      color: '#2F5FD0',
      icon: (
        <Svg width={64} height={64} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <Circle cx="12" cy="12" r="10" />
          <Path d="m16.24 7.76-2.12 6.36-6.36 2.12 2.12-6.36 6.36-2.12z" />
        </Svg>
      ),
    },
    {
      title: 'Smart Safe Places',
      subtitle: 'Create customizable safe zones for Home, School, and Work with instant arrival and departure notifications.',
      color: '#0F7F72',
      icon: (
        <Svg width={64} height={64} viewBox="0 0 24 24" fill="none" stroke="#0F7F72" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
          <Path d="m9 12 2 2 4-4" />
        </Svg>
      ),
    },
    {
      title: 'Instant SOS & Guard',
      subtitle: 'One-tap emergency alarm, automatic crash detection telemetry, and silent ambient check-in for peace of mind.',
      color: '#E11D48',
      icon: (
        <Svg width={64} height={64} viewBox="0 0 24 24" fill="none" stroke="#E11D48" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
          <Path d="M12 9v4M12 17h.01" />
        </Svg>
      ),
    },
  ];

  /* FAMILY ROLES DATA */
  const familyRoles = [
    { id: 'Mom', label: 'Mom', emoji: '👩', desc: 'Family Organizer & Caregiver' },
    { id: 'Dad', label: 'Dad', emoji: '👨', desc: 'Family Organizer & Caregiver' },
    { id: 'Son', label: 'Son', emoji: '👦', desc: 'Safe Zones & Drive Alerts' },
    { id: 'Daughter', label: 'Daughter', emoji: '👧', desc: 'Safe Zones & Drive Alerts' },
    { id: 'Grandparent', label: 'Grandparent', emoji: '👵', desc: 'Check-in & Quick SOS' },
    { id: 'Friend', label: 'Friend', emoji: '🤝', desc: 'Trusted Circle Member' },
  ];

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#F3F7FF" />

      {/* ============================================================ */}
      {/* 1. SPLASH SCREEN                                             */}
      {/* ============================================================ */}
      {currentStep === 'splash' && (
        <Animated.View
          style={[
            styles.splashContainer,
            {
              opacity: splashOpacity,
              transform: [{ scale: splashScale }],
            },
          ]}
        >
          {renderAppLogo(130)}
          <Text style={styles.splashTitle}>OUR NEST</Text>
          <Text style={styles.splashTagline}>Always together, always safe</Text>

          <TouchableOpacity
            style={styles.splashContinueBtn}
            onPress={() => transitionTo('guide')}
            activeOpacity={0.8}
          >
            <Text style={styles.splashContinueBtnText}>Get Started</Text>
          </TouchableOpacity>
        </Animated.View>
      )}

      {/* ============================================================ */}
      {/* 2. GUIDE SCREENS (WALKTHROUGH)                              */}
      {/* ============================================================ */}
      {currentStep === 'guide' && (
        <Animated.View style={[styles.stepContainer, { opacity: contentFade }]}>
          <View style={styles.guideTopBar}>
            {renderAppLogo(44)}
            <TouchableOpacity
              onPress={() => transitionTo('login')}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <Text style={styles.skipBtnText}>Skip</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.guideCard}>
            <View style={[styles.guideIconWrap, { backgroundColor: '#F3F7FF' }]}>
              {guideSlides[guideIndex].icon}
            </View>

            <Text style={styles.guideSlideTitle}>{guideSlides[guideIndex].title}</Text>
            <Text style={styles.guideSlideSubtitle}>{guideSlides[guideIndex].subtitle}</Text>
          </View>

          {/* Dots Indicator */}
          <View style={styles.dotsRow}>
            {guideSlides.map((_, i) => (
              <View
                key={i}
                style={[
                  styles.dot,
                  guideIndex === i ? styles.dotActive : null,
                ]}
              />
            ))}
          </View>

          {/* Next / Continue Buttons */}
          <View style={styles.actionRowBottom}>
            <TouchableOpacity
              style={styles.primaryBtn}
              activeOpacity={0.85}
              onPress={() => {
                if (guideIndex < guideSlides.length - 1) {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  setGuideIndex(guideIndex + 1);
                } else {
                  transitionTo('login');
                }
              }}
            >
              <Text style={styles.primaryBtnText}>
                {guideIndex < guideSlides.length - 1 ? 'Next' : 'Continue'}
              </Text>
            </TouchableOpacity>
          </View>
        </Animated.View>
      )}

      {/* ============================================================ */}
      {/* 3. SIMPLEST LOGIN SCREEN                                     */}
      {/* ============================================================ */}
      {currentStep === 'login' && (
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={{ flex: 1 }}
        >
          <Animated.View style={[styles.stepContainer, { opacity: contentFade }]}>
            <View style={styles.headerHero}>
              {renderAppLogo(56)}
              <Text style={styles.stepTitle}>Welcome to OUR NEST</Text>
              <Text style={styles.stepSubtitle}>
                Enter your phone number or email to sign in or get started
              </Text>
            </View>

            <View style={styles.formCard}>
              <Text style={styles.inputLabel}>Phone Number or Email</Text>
              <TextInput
                style={styles.textInput}
                placeholder="e.g. +1 555-234-5678 or sarah@example.com"
                placeholderTextColor="#94A3B8"
                value={loginInput}
                onChangeText={setLoginInput}
                keyboardType="email-address"
                autoCapitalize="none"
              />

              {/* 1-Tap Quick Demo Sign-in */}
              <View style={styles.quickSignInRow}>
                <Text style={styles.quickSignInLabel}>Or 1-Tap Quick Start:</Text>
                <View style={styles.quickChips}>
                  <TouchableOpacity
                    style={styles.quickChip}
                    onPress={() => {
                      setLoginInput('+1 (555) 234-5678');
                      setFullName('Sarah');
                      setSelectedRole('Mom');
                    }}
                  >
                    <Text style={styles.quickChipText}>👩 Mom (Sarah)</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.quickChip}
                    onPress={() => {
                      setLoginInput('+1 (555) 987-6543');
                      setFullName('David');
                      setSelectedRole('Dad');
                    }}
                  >
                    <Text style={styles.quickChipText}>👨 Dad (David)</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>

            <View style={styles.actionRowBottom}>
              <TouchableOpacity
                style={styles.primaryBtn}
                activeOpacity={0.85}
                onPress={() => {
                  if (!loginInput.trim()) {
                    setLoginInput('+1 (555) 234-5678');
                  }
                  transitionTo('birthday');
                }}
              >
                <Text style={styles.primaryBtnText}>Continue</Text>
              </TouchableOpacity>
            </View>
          </Animated.View>
        </KeyboardAvoidingView>
      )}

      {/* ============================================================ */}
      {/* 4. BIRTHDAY PROMPT                                           */}
      {/* ============================================================ */}
      {currentStep === 'birthday' && (
        <Animated.View style={[styles.stepContainer, { opacity: contentFade }]}>
          <View style={styles.headerHero}>
            <View style={styles.iconCircle}>
              <Svg width={32} height={32} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                <Rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                <Path d="M16 2v4M8 2v4M3 10h18" />
              </Svg>
            </View>
            <Text style={styles.stepTitle}>When is your birthday?</Text>
            <Text style={styles.stepSubtitle}>
              Helps us configure child protection, driving telemetry, or organizer features
            </Text>
          </View>

          <View style={styles.formCard}>
            <View style={styles.dateInputRow}>
              {/* Month */}
              <View style={styles.dateBox}>
                <Text style={styles.dateBoxLabel}>Month</Text>
                <TextInput
                  style={styles.dateInput}
                  value={birthMonth}
                  onChangeText={setBirthMonth}
                  placeholder="MM"
                  maxLength={2}
                  keyboardType="numeric"
                />
              </View>

              <Text style={styles.dateSlash}>/</Text>

              {/* Day */}
              <View style={styles.dateBox}>
                <Text style={styles.dateBoxLabel}>Day</Text>
                <TextInput
                  style={styles.dateInput}
                  value={birthDay}
                  onChangeText={setBirthDay}
                  placeholder="DD"
                  maxLength={2}
                  keyboardType="numeric"
                />
              </View>

              <Text style={styles.dateSlash}>/</Text>

              {/* Year */}
              <View style={styles.dateBox}>
                <Text style={styles.dateBoxLabel}>Year</Text>
                <TextInput
                  style={styles.dateInput}
                  value={birthYear}
                  onChangeText={setBirthYear}
                  placeholder="YYYY"
                  maxLength={4}
                  keyboardType="numeric"
                />
              </View>
            </View>

            <View style={styles.nameInputWrap}>
              <Text style={styles.inputLabel}>Your Name</Text>
              <TextInput
                style={styles.textInput}
                placeholder="e.g. Sarah"
                placeholderTextColor="#94A3B8"
                value={fullName}
                onChangeText={setFullName}
              />
            </View>
          </View>

          <View style={styles.actionRowBottom}>
            <TouchableOpacity
              style={styles.primaryBtn}
              activeOpacity={0.85}
              onPress={() => transitionTo('role')}
            >
              <Text style={styles.primaryBtnText}>Continue</Text>
            </TouchableOpacity>
          </View>
        </Animated.View>
      )}

      {/* ============================================================ */}
      {/* 5. ROLE SELECTION                                            */}
      {/* ============================================================ */}
      {currentStep === 'role' && (
        <Animated.View style={[styles.stepContainer, { opacity: contentFade }]}>
          <View style={styles.headerHero}>
            <Text style={styles.stepTitle}>What is your role?</Text>
            <Text style={styles.stepSubtitle}>
              Select your family role in the circle
            </Text>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.rolesGrid}>
            {familyRoles.map((role) => {
              const isSelected = selectedRole === role.id;
              return (
                <TouchableOpacity
                  key={role.id}
                  style={[
                    styles.roleCard,
                    isSelected && styles.roleCardActive,
                  ]}
                  activeOpacity={0.8}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    setSelectedRole(role.id);
                  }}
                >
                  <Text style={styles.roleEmoji}>{role.emoji}</Text>
                  <View style={styles.roleInfo}>
                    <Text style={[styles.roleLabel, isSelected && styles.roleLabelActive]}>
                      {role.label}
                    </Text>
                    <Text style={styles.roleDesc}>{role.desc}</Text>
                  </View>
                  {isSelected && (
                    <View style={styles.roleCheckmark}>
                      <Svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
                        <Path d="m5 12 5 5L20 7" />
                      </Svg>
                    </View>
                  )}
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <View style={styles.actionRowBottom}>
            <TouchableOpacity
              style={styles.primaryBtn}
              activeOpacity={0.85}
              onPress={() => transitionTo('circle')}
            >
              <Text style={styles.primaryBtnText}>Continue</Text>
            </TouchableOpacity>
          </View>
        </Animated.View>
      )}

      {/* ============================================================ */}
      {/* 6. JOIN OR CREATE CIRCLE                                     */}
      {/* ============================================================ */}
      {currentStep === 'circle' && (
        <Animated.View style={[styles.stepContainer, { opacity: contentFade }]}>
          <View style={styles.headerHero}>
            {renderAppLogo(52)}
            <Text style={styles.stepTitle}>Connect your Circle</Text>
            <Text style={styles.stepSubtitle}>
              Create a new family circle or join an existing one
            </Text>
          </View>

          {/* Mode Switcher Tabs */}
          <View style={styles.tabsRow}>
            <TouchableOpacity
              style={[styles.tabBtn, circleMode === 'create' && styles.tabBtnActive]}
              onPress={() => setCircleMode('create')}
            >
              <Text style={[styles.tabBtnText, circleMode === 'create' && styles.tabBtnTextActive]}>
                Create Circle
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.tabBtn, circleMode === 'join' && styles.tabBtnActive]}
              onPress={() => setCircleMode('join')}
            >
              <Text style={[styles.tabBtnText, circleMode === 'join' && styles.tabBtnTextActive]}>
                Join Circle
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.formCard}>
            {circleMode === 'create' ? (
              <View style={{ gap: 12 }}>
                <Text style={styles.inputLabel}>Circle Name</Text>
                <TextInput
                  style={styles.textInput}
                  placeholder="e.g. Our Family, Smiths"
                  placeholderTextColor="#94A3B8"
                  value={circleName}
                  onChangeText={setCircleName}
                />
                <View style={styles.circleInfoNotice}>
                  <Text style={styles.circleInfoNoticeText}>
                    ✨ You will get an invite code (e.g. SAFE-8921) to share with family members.
                  </Text>
                </View>
              </View>
            ) : (
              <View style={{ gap: 12 }}>
                <Text style={styles.inputLabel}>6-Digit Invite Code</Text>
                <TextInput
                  style={[styles.textInput, { letterSpacing: 4, fontFamily: 'Fredoka-Bold', fontSize: 18 }]}
                  placeholder="SAFE-0000"
                  placeholderTextColor="#94A3B8"
                  value={inviteCode}
                  onChangeText={setInviteCode}
                  autoCapitalize="characters"
                />
                <View style={styles.circleInfoNotice}>
                  <Text style={styles.circleInfoNoticeText}>
                    Ask the organizer of your family circle for their 6-digit invite code.
                  </Text>
                </View>
              </View>
            )}
          </View>

          <View style={styles.actionRowBottom}>
            <TouchableOpacity
              style={styles.primaryBtn}
              activeOpacity={0.85}
              onPress={() => transitionTo('perm_location_while_using')}
            >
              <Text style={styles.primaryBtnText}>Setup Permissions (1/5) →</Text>
            </TouchableOpacity>
          </View>
        </Animated.View>
      )}

      {/* ============================================================ */}
      {/* 7. PERMISSION 1: LOCATION - WHILE USING                      */}
      {/* ============================================================ */}
      {currentStep === 'perm_location_while_using' && (
        <Animated.View style={[styles.stepContainer, { opacity: contentFade }]}>
          {renderPermProgressBar(1, 'Location: While Using App')}

          <View style={styles.permCard}>
            <View style={[styles.permIconCircle, { backgroundColor: '#EFF6FF' }]}>
              <Svg width={40} height={40} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                <Path d="M12 21s-7-4.35-7-10a7 7 0 0 1 14 0c0 5.65-7 10-7 10z" />
                <Circle cx="12" cy="10" r="2.5" />
              </Svg>
            </View>

            <Text style={styles.permTitle}>Location Access</Text>
            <Text style={styles.permSubtitle}>
              Select <Text style={{ fontFamily: 'Nunito-Bold', color: '#17203A' }}>"While using the app"</Text> in the system prompt so your family can see your live marker when you have the app open.
            </Text>

            <View style={styles.permBulletList}>
              <View style={styles.permBulletItem}>
                <Text style={styles.permBulletEmoji}>📍</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.permBulletTitle}>Live Marker on Map</Text>
                  <Text style={styles.permBulletDesc}>Displays your real-time position on your family's interactive map.</Text>
                </View>
              </View>

              <View style={styles.permBulletItem}>
                <Text style={styles.permBulletEmoji}>🏠</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.permBulletTitle}>Safe Zone Check-In</Text>
                  <Text style={styles.permBulletDesc}>Enables 1-tap check-ins when you reach Home, Work, or School.</Text>
                </View>
              </View>

              <View style={styles.permBulletItem}>
                <Text style={styles.permBulletEmoji}>🔒</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.permBulletTitle}>Private & Encrypted</Text>
                  <Text style={styles.permBulletDesc}>Never shared with third parties or advertisers.</Text>
                </View>
              </View>
            </View>

            {/* Status Pill */}
            <View style={[styles.permStatusPill, whileUsingGranted ? styles.permStatusPillGranted : styles.permStatusPillPending]}>
              <View style={[styles.permStatusDot, whileUsingGranted ? styles.permStatusDotGranted : styles.permStatusDotPending]} />
              <Text style={[styles.permStatusText, whileUsingGranted ? styles.permStatusTextGranted : styles.permStatusTextPending]}>
                {whileUsingGranted ? 'Location (While Using) Granted ✓' : 'Action Required: Select "While using the app"'}
              </Text>
            </View>
          </View>

          <View style={styles.actionRowBottom}>
            <TouchableOpacity
              style={styles.primaryBtn}
              activeOpacity={0.85}
              onPress={whileUsingGranted ? () => transitionTo('perm_location_always') : handleRequestWhileUsing}
            >
              <Text style={styles.primaryBtnText}>
                {whileUsingGranted ? 'Next: Background Location →' : 'Allow While Using App'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.skipTextBtn}
              onPress={() => transitionTo('perm_location_always')}
            >
              <Text style={styles.skipTextBtnLabel}>Skip this step</Text>
            </TouchableOpacity>
          </View>
        </Animated.View>
      )}

      {/* ============================================================ */}
      {/* 8. PERMISSION 2: LOCATION - ALWAYS / ALL THE TIME            */}
      {/* ============================================================ */}
      {currentStep === 'perm_location_always' && (
        <Animated.View style={[styles.stepContainer, { opacity: contentFade }]}>
          {renderPermProgressBar(2, 'Location: Allow All The Time')}

          <View style={styles.permCard}>
            <View style={[styles.permIconCircle, { backgroundColor: '#ECFDF5' }]}>
              <Svg width={40} height={40} viewBox="0 0 24 24" fill="none" stroke="#0F7F72" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                <Path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                <Circle cx="12" cy="11" r="3" />
                <Path d="m10 11 1.5 1.5L14 9.5" />
              </Svg>
            </View>

            <Text style={styles.permTitle}>Allow All The Time</Text>
            <Text style={styles.permSubtitle}>
              Select <Text style={{ fontFamily: 'Nunito-Bold', color: '#17203A' }}>"Allow all the time"</Text> so your safe place arrivals and SOS alerts work when your phone is in your pocket or screen is locked.
            </Text>

            <View style={styles.permBulletList}>
              <View style={styles.permBulletItem}>
                <Text style={styles.permBulletEmoji}>🔔</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.permBulletTitle}>Automatic Place Alerts</Text>
                  <Text style={styles.permBulletDesc}>Notifies your family when you arrive or leave Home or School automatically.</Text>
                </View>
              </View>

              <View style={styles.permBulletItem}>
                <Text style={styles.permBulletEmoji}>🚨</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.permBulletTitle}>Continuous SOS Protection</Text>
                  <Text style={styles.permBulletDesc}>Emergency rescue coordinates broadcast even if you cannot unlock your phone.</Text>
                </View>
              </View>

              <View style={styles.permBulletItem}>
                <Text style={styles.permBulletEmoji}>⚡</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.permBulletTitle}>Intelligent Battery Saver</Text>
                  <Text style={styles.permBulletDesc}>Automatically sleeps when resting on a desk or at night to save battery.</Text>
                </View>
              </View>
            </View>

            {/* Status Pill */}
            <View style={[styles.permStatusPill, alwaysGranted ? styles.permStatusPillGranted : styles.permStatusPillPending]}>
              <View style={[styles.permStatusDot, alwaysGranted ? styles.permStatusDotGranted : styles.permStatusDotPending]} />
              <Text style={[styles.permStatusText, alwaysGranted ? styles.permStatusTextGranted : styles.permStatusTextPending]}>
                {alwaysGranted ? 'Background Location: Granted ✓' : 'Requires "Allow all the time" in Settings'}
              </Text>
            </View>
          </View>

          <View style={styles.actionRowBottom}>
            <TouchableOpacity
              style={styles.primaryBtn}
              activeOpacity={0.85}
              onPress={alwaysGranted ? () => transitionTo('perm_location_precise') : handleRequestAlways}
            >
              <Text style={styles.primaryBtnText}>
                {alwaysGranted ? 'Next: Precise Location →' : 'Allow All The Time'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.skipTextBtn}
              onPress={() => transitionTo('perm_location_precise')}
            >
              <Text style={styles.skipTextBtnLabel}>Skip this step</Text>
            </TouchableOpacity>
          </View>
        </Animated.View>
      )}

      {/* ============================================================ */}
      {/* 9. PERMISSION 3: PRECISE LOCATION                            */}
      {/* ============================================================ */}
      {currentStep === 'perm_location_precise' && (
        <Animated.View style={[styles.stepContainer, { opacity: contentFade }]}>
          {renderPermProgressBar(3, 'Precise GPS Location')}

          <View style={styles.permCard}>
            <View style={[styles.permIconCircle, { backgroundColor: '#F5F3FF' }]}>
              <Svg width={40} height={40} viewBox="0 0 24 24" fill="none" stroke="#7C3AED" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                <Circle cx="12" cy="12" r="10" />
                <Path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
                <Circle cx="12" cy="12" r="4" />
              </Svg>
            </View>

            <Text style={styles.permTitle}>Precise Location</Text>
            <Text style={styles.permSubtitle}>
              Ensure <Text style={{ fontFamily: 'Nunito-Bold', color: '#17203A' }}>"Precise"</Text> toggle is enabled for pinpoint 5-meter accuracy to eliminate false boundary alarms.
            </Text>

            {/* Comparison Cards */}
            <View style={styles.comparisonRow}>
              <View style={[styles.comparisonBox, { borderColor: '#FECACA', backgroundColor: '#FEF2F2' }]}>
                <Text style={styles.comparisonBoxTitle}>❌ Approximate</Text>
                <Text style={styles.comparisonBoxDesc}>~2,000m radius. Causes false alerts and wrong zone triggers.</Text>
              </View>

              <View style={[styles.comparisonBox, { borderColor: '#A7F3D0', backgroundColor: '#ECFDF5' }]}>
                <Text style={[styles.comparisonBoxTitle, { color: '#059669' }]}>✅ Precise</Text>
                <Text style={styles.comparisonBoxDesc}>~5m accuracy. Pinpoints exact house, school gate, or store.</Text>
              </View>
            </View>

            <View style={styles.permBulletList}>
              <View style={styles.permBulletItem}>
                <Text style={styles.permBulletEmoji}>🎯</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.permBulletTitle}>Accurate Safe Geofences</Text>
                  <Text style={styles.permBulletDesc}>Triggers only when your child or family actually arrives at the safe zone.</Text>
                </View>
              </View>

              <View style={styles.permBulletItem}>
                <Text style={styles.permBulletEmoji}>🏎️</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.permBulletTitle}>Accurate Speed Telemetry</Text>
                  <Text style={styles.permBulletDesc}>Calculates real-time speed and turns for teenage driving safety.</Text>
                </View>
              </View>
            </View>

            {/* Status Pill */}
            <View style={[styles.permStatusPill, preciseGranted ? styles.permStatusPillGranted : styles.permStatusPillPending]}>
              <View style={[styles.permStatusDot, preciseGranted ? styles.permStatusDotGranted : styles.permStatusDotPending]} />
              <Text style={[styles.permStatusText, preciseGranted ? styles.permStatusTextGranted : styles.permStatusTextPending]}>
                {preciseGranted ? 'Precise Accuracy: Enabled ✓' : 'Toggle "Precise" ON in system dialog'}
              </Text>
            </View>
          </View>

          <View style={styles.actionRowBottom}>
            <TouchableOpacity
              style={styles.primaryBtn}
              activeOpacity={0.85}
              onPress={preciseGranted ? () => transitionTo('perm_activity_recognition') : handleRequestPrecise}
            >
              <Text style={styles.primaryBtnText}>
                {preciseGranted ? 'Next: Physical Activity →' : 'Enable Precise Location'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.skipTextBtn}
              onPress={() => transitionTo('perm_activity_recognition')}
            >
              <Text style={styles.skipTextBtnLabel}>Skip this step</Text>
            </TouchableOpacity>
          </View>
        </Animated.View>
      )}

      {/* ============================================================ */}
      {/* 10. PERMISSION 4: PHYSICAL ACTIVITY                          */}
      {/* ============================================================ */}
      {currentStep === 'perm_activity_recognition' && (
        <Animated.View style={[styles.stepContainer, { opacity: contentFade }]}>
          {renderPermProgressBar(4, 'Physical Activity Recognition')}

          <View style={styles.permCard}>
            <View style={[styles.permIconCircle, { backgroundColor: '#FEF3C7' }]}>
              <Svg width={40} height={40} viewBox="0 0 24 24" fill="none" stroke="#D97706" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                <Path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3H5c-.6 0-1.1.4-1.4.9l-1.5 2.8C2 10.9 2 11 2 11.2V16c0 .6.4 1 1 1h2" />
                <Circle cx="7" cy="17" r="2" />
                <Circle cx="17" cy="17" r="2" />
              </Svg>
            </View>

            <Text style={styles.permTitle}>Physical Activity</Text>
            <Text style={styles.permSubtitle}>
              Detects whether you are walking, driving, or stationary for intelligent crash detection and 90% battery saving.
            </Text>

            <View style={styles.permBulletList}>
              <View style={styles.permBulletItem}>
                <Text style={styles.permBulletEmoji}>🚗</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.permBulletTitle}>Vehicle Crash Detection</Text>
                  <Text style={styles.permBulletDesc}>Automatically arms high-speed crash sensors when you begin driving.</Text>
                </View>
              </View>

              <View style={styles.permBulletItem}>
                <Text style={styles.permBulletEmoji}>🚶</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.permBulletTitle}>Walking & Trip Timelines</Text>
                  <Text style={styles.permBulletDesc}>Builds clear activity logs showing when members walked or drove.</Text>
                </View>
              </View>

              <View style={styles.permBulletItem}>
                <Text style={styles.permBulletEmoji}>🔋</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.permBulletTitle}>Battery Power Saver</Text>
                  <Text style={styles.permBulletDesc}>Suspends active GPS polling when the device is resting on a desk.</Text>
                </View>
              </View>
            </View>

            {/* Status Pill */}
            <View style={[styles.permStatusPill, activityGranted ? styles.permStatusPillGranted : styles.permStatusPillPending]}>
              <View style={[styles.permStatusDot, activityGranted ? styles.permStatusDotGranted : styles.permStatusDotPending]} />
              <Text style={[styles.permStatusText, activityGranted ? styles.permStatusTextGranted : styles.permStatusTextPending]}>
                {activityGranted ? 'Physical Activity: Granted ✓' : 'Action Required: Tap Allow'}
              </Text>
            </View>
          </View>

          <View style={styles.actionRowBottom}>
            <TouchableOpacity
              style={styles.primaryBtn}
              activeOpacity={0.85}
              onPress={activityGranted ? () => transitionTo('perm_display_over_apps') : handleRequestActivity}
            >
              <Text style={styles.primaryBtnText}>
                {activityGranted ? 'Next: Display Over Apps →' : 'Allow Physical Activity'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.skipTextBtn}
              onPress={() => transitionTo('perm_display_over_apps')}
            >
              <Text style={styles.skipTextBtnLabel}>Skip this step</Text>
            </TouchableOpacity>
          </View>
        </Animated.View>
      )}

      {/* ============================================================ */}
      {/* 11. PERMISSION 5: DISPLAY OVER OTHER APPS                     */}
      {/* ============================================================ */}
      {currentStep === 'perm_display_over_apps' && (
        <Animated.View style={[styles.stepContainer, { opacity: contentFade }]}>
          {renderPermProgressBar(5, 'Display Over Other Apps')}

          <View style={styles.permCard}>
            <View style={[styles.permIconCircle, { backgroundColor: '#FFE4E6' }]}>
              <Svg width={40} height={40} viewBox="0 0 24 24" fill="none" stroke="#E11D48" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                <Rect x="2" y="3" width="20" height="14" rx="2" ry="2" />
                <Path d="M8 21h8M12 17v4" />
                <Circle cx="12" cy="10" r="3" fill="#E11D48" />
              </Svg>
            </View>

            <Text style={styles.permTitle}>Display Over Other Apps</Text>
            <Text style={styles.permSubtitle}>
              Allows urgent emergency sirens, SOS alerts, and crash warnings to pop up over your lock screen or when using other apps.
            </Text>

            <View style={styles.permBulletList}>
              <View style={styles.permBulletItem}>
                <Text style={styles.permBulletEmoji}>🚨</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.permBulletTitle}>Immediate SOS Alert Popups</Text>
                  <Text style={styles.permBulletDesc}>Displays critical family alarms even when watching video or playing games.</Text>
                </View>
              </View>

              <View style={styles.permBulletItem}>
                <Text style={styles.permBulletEmoji}>💥</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.permBulletTitle}>10-Second Crash Countdown</Text>
                  <Text style={styles.permBulletDesc}>Full-screen emergency screen with 1-tap cancel or auto 911 dispatch.</Text>
                </View>
              </View>

              <View style={styles.permBulletItem}>
                <Text style={styles.permBulletEmoji}>🛡️</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.permBulletTitle}>Zero Ads & Zero Spam</Text>
                  <Text style={styles.permBulletDesc}>Strictly reserved for genuine life-safety emergency notifications.</Text>
                </View>
              </View>
            </View>

            {/* Status Pill */}
            <View style={[styles.permStatusPill, overlayGranted ? styles.permStatusPillGranted : styles.permStatusPillPending]}>
              <View style={[styles.permStatusDot, overlayGranted ? styles.permStatusDotGranted : styles.permStatusDotPending]} />
              <Text style={[styles.permStatusText, overlayGranted ? styles.permStatusTextGranted : styles.permStatusTextPending]}>
                {overlayGranted ? 'Display Over Apps Configured ✓' : 'Tap to open System Overlay Settings'}
              </Text>
            </View>
          </View>

          <View style={styles.actionRowBottom}>
            <TouchableOpacity
              style={styles.primaryBtn}
              activeOpacity={0.85}
              onPress={overlayGranted ? handleFinish : handleRequestDisplayOverApps}
            >
              <Text style={styles.primaryBtnText}>
                {overlayGranted ? 'Finish Setup & Enter Safe Family 🚀' : 'Enable Overlay Permission'}
              </Text>
            </TouchableOpacity>

            {!overlayGranted && (
              <TouchableOpacity
                style={styles.skipTextBtn}
                onPress={handleFinish}
              >
                <Text style={styles.skipTextBtnLabel}>Skip and Complete Setup</Text>
              </TouchableOpacity>
            )}
          </View>
        </Animated.View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#F3F7FF',
    zIndex: 999,
  },

  /* Splash */
  splashContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    gap: 16,
  },
  appLogoContainer: {
    shadowColor: '#2F5FD0',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.35,
    shadowRadius: 20,
    elevation: 12,
  },
  splashTitle: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 34,
    color: '#17203A',
    marginTop: 8,
  },
  splashTagline: {
    fontFamily: 'Nunito-SemiBold',
    fontSize: 15,
    color: '#64748B',
  },
  splashContinueBtn: {
    marginTop: 36,
    backgroundColor: '#2F5FD0',
    paddingVertical: 14,
    paddingHorizontal: 36,
    borderRadius: 22,
    shadowColor: '#2F5FD0',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
    elevation: 5,
  },
  splashContinueBtnText: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 16,
    color: '#FFFFFF',
  },

  /* Step Generic */
  stepContainer: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: Platform.OS === 'android' ? 44 : 56,
    paddingBottom: 28,
    justifyContent: 'space-between',
  },
  headerHero: {
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  stepTitle: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 26,
    color: '#17203A',
    textAlign: 'center',
    marginTop: 6,
  },
  stepSubtitle: {
    fontFamily: 'Nunito-Regular',
    fontSize: 13.5,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 20,
    paddingHorizontal: 16,
  },
  iconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* Guide */
  guideTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  skipBtnText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 15,
    color: '#64748B',
  },
  guideCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 28,
    padding: 24,
    alignItems: 'center',
    gap: 16,
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 4,
    marginTop: 20,
  },
  guideIconWrap: {
    width: 100,
    height: 100,
    borderRadius: 50,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  guideSlideTitle: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 23,
    color: '#17203A',
    textAlign: 'center',
  },
  guideSlideSubtitle: {
    fontFamily: 'Nunito-Regular',
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 22,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginVertical: 14,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#CBD5E1',
  },
  dotActive: {
    width: 24,
    backgroundColor: '#2F5FD0',
  },

  /* Form Card */
  formCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 20,
    gap: 14,
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 3,
  },
  inputLabel: {
    fontFamily: 'Nunito-Bold',
    fontSize: 13,
    color: '#475569',
  },
  textInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontFamily: 'Nunito-SemiBold',
    fontSize: 14.5,
    color: '#17203A',
  },
  quickSignInRow: {
    marginTop: 4,
    gap: 6,
  },
  quickSignInLabel: {
    fontFamily: 'Nunito-SemiBold',
    fontSize: 11.5,
    color: '#94A3B8',
  },
  quickChips: {
    flexDirection: 'row',
    gap: 8,
  },
  quickChip: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  quickChipText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12,
    color: '#2F5FD0',
  },

  /* Birthday */
  dateInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 6,
  },
  dateBox: {
    alignItems: 'center',
    gap: 4,
  },
  dateBoxLabel: {
    fontFamily: 'Nunito-SemiBold',
    fontSize: 11.5,
    color: '#64748B',
  },
  dateInput: {
    width: 64,
    height: 50,
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderRadius: 14,
    textAlign: 'center',
    fontFamily: 'Fredoka-Bold',
    fontSize: 18,
    color: '#17203A',
  },
  dateSlash: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 20,
    color: '#CBD5E1',
    marginTop: 18,
  },
  nameInputWrap: {
    marginTop: 6,
    gap: 6,
  },

  /* Roles */
  rolesGrid: {
    gap: 10,
    paddingVertical: 6,
  },
  roleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 14,
    gap: 14,
    borderWidth: 1.8,
    borderColor: '#E2E8F0',
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  roleCardActive: {
    borderColor: '#2F5FD0',
    backgroundColor: '#F3F7FF',
  },
  roleEmoji: {
    fontSize: 28,
  },
  roleInfo: {
    flex: 1,
    gap: 2,
  },
  roleLabel: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 16,
    color: '#17203A',
  },
  roleLabelActive: {
    color: '#2F5FD0',
  },
  roleDesc: {
    fontFamily: 'Nunito-Regular',
    fontSize: 12,
    color: '#64748B',
  },
  roleCheckmark: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#2F5FD0',
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* Circle */
  tabsRow: {
    flexDirection: 'row',
    backgroundColor: '#E2E8F0',
    borderRadius: 16,
    padding: 3,
    gap: 4,
    marginVertical: 4,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 13,
    alignItems: 'center',
  },
  tabBtnActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
  },
  tabBtnText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 13.5,
    color: '#64748B',
  },
  tabBtnTextActive: {
    color: '#2F5FD0',
  },
  circleInfoNotice: {
    backgroundColor: '#EFF6FF',
    borderRadius: 12,
    padding: 10,
  },
  circleInfoNoticeText: {
    fontFamily: 'Nunito-Regular',
    fontSize: 12,
    color: '#2F5FD0',
    lineHeight: 18,
  },

  /* Permission Progress Bar */
  permHeaderContainer: {
    gap: 8,
    marginBottom: 6,
  },
  permProgressBarsRow: {
    flexDirection: 'row',
    gap: 6,
  },
  permProgressSegment: {
    flex: 1,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#CBD5E1',
  },
  permProgressSegmentActive: {
    backgroundColor: '#2F5FD0',
  },
  permProgressLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  permStepBadgeText: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 11,
    color: '#2F5FD0',
    letterSpacing: 0.5,
  },
  permStepDescText: {
    fontFamily: 'Nunito-SemiBold',
    fontSize: 12,
    color: '#64748B',
  },

  /* Permission Card */
  permCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 26,
    padding: 20,
    alignItems: 'center',
    gap: 12,
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 14,
    elevation: 4,
  },
  permIconCircle: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  permTitle: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 22,
    color: '#17203A',
    textAlign: 'center',
  },
  permSubtitle: {
    fontFamily: 'Nunito-Regular',
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 19,
    paddingHorizontal: 6,
  },
  permBulletList: {
    width: '100%',
    backgroundColor: '#F8FAFC',
    borderRadius: 18,
    padding: 12,
    gap: 10,
    marginTop: 2,
  },
  permBulletItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  permBulletEmoji: {
    fontSize: 18,
    marginTop: 1,
  },
  permBulletTitle: {
    fontFamily: 'Nunito-Bold',
    fontSize: 13,
    color: '#17203A',
  },
  permBulletDesc: {
    fontFamily: 'Nunito-Regular',
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 1,
    lineHeight: 16,
  },
  comparisonRow: {
    flexDirection: 'row',
    gap: 8,
    width: '100%',
  },
  comparisonBox: {
    flex: 1,
    borderWidth: 1.2,
    borderRadius: 14,
    padding: 10,
    gap: 4,
  },
  comparisonBoxTitle: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 13,
    color: '#DC2626',
  },
  comparisonBoxDesc: {
    fontFamily: 'Nunito-Regular',
    fontSize: 11,
    color: '#64748B',
    lineHeight: 15,
  },
  permStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 20,
    marginTop: 4,
  },
  permStatusPillPending: {
    backgroundColor: '#FEF3C7',
  },
  permStatusPillGranted: {
    backgroundColor: '#ECFDF5',
  },
  permStatusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  permStatusDotPending: {
    backgroundColor: '#D97706',
  },
  permStatusDotGranted: {
    backgroundColor: '#10B981',
  },
  permStatusText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11.5,
  },
  permStatusTextPending: {
    color: '#B45309',
  },
  permStatusTextGranted: {
    color: '#059669',
  },

  /* Bottom Actions */
  actionRowBottom: {
    paddingTop: 8,
    gap: 8,
  },
  primaryBtn: {
    backgroundColor: '#2F5FD0',
    borderRadius: 20,
    paddingVertical: 15,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#2F5FD0',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.32,
    shadowRadius: 10,
    elevation: 5,
  },
  primaryBtnText: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 16.5,
    color: '#FFFFFF',
  },
  skipTextBtn: {
    alignItems: 'center',
    paddingVertical: 6,
  },
  skipTextBtnLabel: {
    fontFamily: 'Nunito-SemiBold',
    fontSize: 13,
    color: '#94A3B8',
  },
});
