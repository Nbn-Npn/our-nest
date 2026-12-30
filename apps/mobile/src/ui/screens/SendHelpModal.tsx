import React, { useRef, useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  Pressable,
  Animated,
  PanResponder,
  Platform,
  StatusBar as RNStatusBar,
} from 'react-native';
import Svg, { Path, Circle } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { useGuardian } from '../../context/GuardianContext';
import { FamilyHubService, FamilyIceCard } from '../../core/FamilyHubService';
import { OfflineSmsFallback, StoredBreadcrumb } from '../../core/OfflineSmsFallback';
import { IceMedicalCardModal } from './hub/StandoutSafetyModals';
import { useThemedStyles, useAppTheme } from '../theme';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

interface SendHelpModalProps {
  visible: boolean;
  isSOSActive: boolean;
  onClose: () => void;
  onSendHelp: () => Promise<void> | void;
  onCancelSOS: () => Promise<void> | void;
}

const SLIDER_WIDTH = 310;
const THUMB_SIZE = 50;
const MAX_DRAG = SLIDER_WIDTH - THUMB_SIZE - 10;

// Progress circle dimensions
const SVG_SIZE = 260;
const CENTER = SVG_SIZE / 2; // 130
const RING_RADIUS = 118;
const CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS; // ~741.4

export const SendHelpModal: React.FC<SendHelpModalProps> = ({
  visible,
  isSOSActive,
  onClose,
  onSendHelp,
  onCancelSOS,
}) => {
  const styles = useThemedStyles(baseStyles);
  const { isDark: __isDark } = useAppTheme();
  const { members, circleId, currentLocation, sendOfflineSmsSOS } = useGuardian();
  const [isHolding, setIsHolding] = useState(false);
  const [holdProgress, setHoldProgress] = useState(0);
  const [lastBreadcrumb, setLastBreadcrumb] = useState<StoredBreadcrumb | null>(null);
  const [iceCards, setIceCards] = useState<FamilyIceCard[]>([]);
  const [isIceOpen, setIsIceOpen] = useState(false);
  const memberNamesLabel = (() => {
    const names = (members || []).map((m) => m.name).filter(Boolean);
    if (names.length === 0) return 'your family nest';
    if (names.length === 1) return names[0];
    return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  })();

  // Animated values
  const progressAnim = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const panX = useRef(new Animated.Value(0)).current;
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const onCancelRef = useRef(onCancelSOS);
  onCancelRef.current = onCancelSOS;

  // Concentric Pulse Halo animation
  useEffect(() => {
    if (visible) {
      setIsHolding(false);
      setHoldProgress(0);
      progressAnim.setValue(0);
      panX.setValue(0);
      OfflineSmsFallback.getLastBreadcrumb().then(setLastBreadcrumb).catch(() => {});
      FamilyHubService.getInstance().getHubData(circleId).then((d) => {
        setIceCards(d?.iceCards || []);
      }).catch(() => {});

      const loop = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: 1.16,
            duration: 1100,
            useNativeDriver: true,
          }),
          Animated.timing(pulseAnim, {
            toValue: 1,
            duration: 1100,
            useNativeDriver: true,
          }),
        ])
      );
      loop.start();
      return () => {
        loop.stop();
        if (timerRef.current) {
          clearInterval(timerRef.current);
          timerRef.current = null;
        }
      };
    }
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, [visible, isSOSActive]);

  // Handle Press & Hold on "Send help" button
  const handlePressIn = () => {
    if (isSOSActive) return;
    setIsHolding(true);
    setHoldProgress(0);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    // Track visual percentage
    const startTime = Date.now();
    const DURATION = 1500; // 1.5 seconds hold
    timerRef.current = setInterval(() => {
      const elapsed = Date.now() - startTime;
      const pct = Math.min(100, Math.round((elapsed / DURATION) * 100));
      setHoldProgress(pct);
      if (pct % 30 === 0 && pct > 0) {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      }
    }, 50);

    Animated.timing(progressAnim, {
      toValue: 1,
      duration: DURATION,
      useNativeDriver: false,
    }).start(({ finished }) => {
      if (finished) {
        if (timerRef.current) clearInterval(timerRef.current);
        setIsHolding(false);
        setHoldProgress(100);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        onSendHelp();
      }
    });
  };

  const handlePressOut = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (!isSOSActive) {
      setIsHolding(false);
      setHoldProgress(0);
      Animated.timing(progressAnim, {
        toValue: 0,
        duration: 250,
        useNativeDriver: false,
      }).start();
    }
  };

  // Interpolate strokeDashoffset from CIRCUMFERENCE to 0
  const strokeDashoffset = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [CIRCUMFERENCE, 0],
  });

  // PanResponder for Swipe-to-Cancel Slider
  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderMove: (_, gestureState) => {
        const newX = Math.max(0, Math.min(gestureState.dx, MAX_DRAG));
        panX.setValue(newX);
      },
      onPanResponderRelease: (_, gestureState) => {
        if (gestureState.dx >= MAX_DRAG * 0.72) {
          // Successfully swiped to cancel
          Animated.timing(panX, {
            toValue: MAX_DRAG,
            duration: 120,
            useNativeDriver: true,
          }).start(() => {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            Promise.resolve(onCancelRef.current()).catch(() => {});
            panX.setValue(0);
          });
        } else {
          // Snap back
          Animated.spring(panX, {
            toValue: 0,
            useNativeDriver: true,
            bounciness: 6,
          }).start();
        }
      },
    })
  ).current;

  if (!visible) return null;

  const ANDROID_TOP_OFFSET = RNStatusBar.currentHeight ? RNStatusBar.currentHeight + 12 : 48;

  return (
    <Modal
      visible={visible}
      animationType="fade"
      transparent={false}
      statusBarTranslucent
      onRequestClose={() => {
        if (!isSOSActive) onClose();
      }}
    >
      <View
        style={[
          styles.container,
          isSOSActive ? styles.containerActiveSOS : styles.containerIdle,
        ]}
      >
        {/* Top Close Button (Only present when SOS is idle/not active) */}
        {!isSOSActive && (
          <TouchableOpacity
            style={[styles.closeButton, { top: Platform.OS === 'android' ? ANDROID_TOP_OFFSET : 56 }]}
            onPress={onClose}
            activeOpacity={0.75}
          >
            <Svg
              width={22}
              height={22}
              viewBox="0 0 24 24"
              fill="none"
              stroke={__isDark ? '#F1F5F9' : '#17203A'}
              strokeWidth={2.6}
              strokeLinecap="round"
            >
              <Path d="M6 6l12 12M18 6 6 18" />
            </Svg>
          </TouchableOpacity>
        )}

        {/* Header Block: Title & Instruction */}
        <View style={styles.headerBlock}>
          <Text style={[styles.title, isSOSActive && styles.titleActiveSOS]}>
            {isSOSActive ? 'SOS ACTIVE' : 'Need help?'}
          </Text>
          <Text style={[styles.subtitle, isSOSActive && styles.subtitleActiveSOS]}>
            {isSOSActive
              ? 'Emergency alerts & live location are broadcasting to your family.'
              : 'Press and hold the big button. Your family will know right away, and see where you are.'}
          </Text>
        </View>

        {/* Giant Center SOS Action Area (Strict Concentric Alignment) */}
        <View style={styles.centerArea}>
          <View style={styles.concentricWrapper}>
            {/* 1. Outer Glowing Pulse Halo (Concentric, scales from center) */}
            <Animated.View
              style={[
                styles.pulseHalo,
                isSOSActive ? styles.pulseHaloActive : styles.pulseHaloIdle,
                {
                  transform: [{ scale: pulseAnim }],
                  opacity: isSOSActive ? 0.38 : isHolding ? 0.6 : 0.28,
                },
              ]}
            />

            {/* 2. Concentric Hold-Progress SVG Ring (Shows how much is left) */}
            {!isSOSActive && (
              <Svg width={SVG_SIZE} height={SVG_SIZE} style={styles.svgRingOverlay}>
                {/* Background track circle */}
                <Circle
                  cx={CENTER}
                  cy={CENTER}
                  r={RING_RADIUS}
                  stroke={isHolding ? 'rgba(199, 58, 39, 0.25)' : 'transparent'}
                  strokeWidth={6}
                  fill="none"
                />
                {/* Dynamic animated progress circle */}
                <AnimatedCircle
                  cx={CENTER}
                  cy={CENTER}
                  r={RING_RADIUS}
                  stroke="#C73A27"
                  strokeWidth={7}
                  fill="none"
                  strokeDasharray={`${CIRCUMFERENCE} ${CIRCUMFERENCE}`}
                  strokeDashoffset={strokeDashoffset}
                  strokeLinecap="round"
                  transform={`rotate(-90 ${CENTER} ${CENTER})`}
                />
              </Svg>
            )}

            {/* 3. Main Circular Button (Concentric at center) */}
            <Pressable
              style={({ pressed }) => [
                styles.sendHelpButton,
                isSOSActive ? styles.sendHelpButtonActiveSOS : styles.sendHelpButtonIdle,
                pressed && !isSOSActive && styles.sendHelpButtonPressed,
              ]}
              onPressIn={handlePressIn}
              onPressOut={handlePressOut}
              disabled={isSOSActive}
            >
              <Text
                style={[
                  styles.sendHelpText,
                  isSOSActive ? styles.sendHelpTextActiveSOS : styles.sendHelpTextIdle,
                ]}
              >
                {isSOSActive ? 'SOS\nACTIVE' : isHolding ? 'Keep\nholding' : 'Send\nhelp'}
              </Text>
            </Pressable>
          </View>

          {/* Progress / Holding Hint */}
          {!isSOSActive && (
            <Text style={styles.holdHint}>
              {isHolding ? `Activating SOS... ${holdProgress}%` : 'Hold button for 1.5s to dispatch'}
            </Text>
          )}
        </View>

        {/* Bottom Action Area: Either Swipe-to-Cancel Slider OR Default Notice */}
        <View style={styles.bottomArea}>
          {/* Quick Emergency Fallback Row: Offline SMS SOS + ICE Medical Card */}
          <View style={styles.fallbackRow}>
            <TouchableOpacity
              style={[styles.fallbackBtn, isSOSActive && styles.fallbackBtnActiveSOS]}
              activeOpacity={0.82}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                sendOfflineSmsSOS();
              }}
            >
              <Svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke={isSOSActive ? '#FFFFFF' : '#B91C1C'} strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round">
                <Path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              </Svg>
              <Text style={[styles.fallbackBtnText, isSOSActive && styles.fallbackBtnTextActiveSOS]}>
                Offline SMS SOS
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.fallbackBtn, isSOSActive && styles.fallbackBtnActiveSOS]}
              activeOpacity={0.82}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setIsIceOpen(true);
              }}
            >
              <Svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke={isSOSActive ? '#FFFFFF' : '#B91C1C'} strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round">
                <Path d="M12 5v14M5 12h14" />
              </Svg>
              <Text style={[styles.fallbackBtnText, isSOSActive && styles.fallbackBtnTextActiveSOS]}>
                {iceCards.length > 0 ? `Medical ICE (${iceCards.length})` : 'Set Up Medical ICE'}
              </Text>
            </TouchableOpacity>
          </View>

          <Text style={[styles.breadcrumbText, isSOSActive && { color: 'rgba(255,255,255,0.85)' }]}>
            Last breadcrumb:{' '}
            {(currentLocation?.latitude ?? lastBreadcrumb?.latitude)?.toFixed(4) ?? '—'},{' '}
            {(currentLocation?.longitude ?? lastBreadcrumb?.longitude)?.toFixed(4) ?? '—'} · Battery{' '}
            {Math.round(currentLocation?.battery_percentage ?? lastBreadcrumb?.batteryPct ?? 100)}%
          </Text>

          {isSOSActive ? (
            <View style={styles.swipeContainer}>
              <Text style={styles.swipeTrackText}>Slide to cancel SOS   ➔</Text>
              <Animated.View
                {...panResponder.panHandlers}
                style={[
                  styles.swipeThumb,
                  {
                    transform: [{ translateX: panX }],
                  },
                ]}
              >
                <Svg
                  width={24}
                  height={24}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#C73A27"
                  strokeWidth={2.6}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <Path d="M5 12h14M12 5l7 7-7 7" />
                </Svg>
              </Animated.View>
            </View>
          ) : (
            <Text style={styles.footerText}>
              {memberNamesLabel} will get an alert with your live location.
            </Text>
          )}
        </View>
      </View>

      <IceMedicalCardModal
        visible={isIceOpen}
        circleId={circleId}
        iceCards={iceCards}
        onClose={() => {
          setIsIceOpen(false);
          FamilyHubService.getInstance().getHubData(circleId).then((d) => {
            setIceCards(d?.iceCards || []);
          }).catch(() => {});
        }}
      />
    </Modal>
  );
};

const baseStyles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingBottom: 48,
  },
  /* State 1: Soft light background */
  containerIdle: {
    backgroundColor: '#FDF3F1', // rgb(253, 243, 241)
  },
  /* State 2: Sudden full-screen emergency crimson red */
  containerActiveSOS: {
    backgroundColor: '#C73A27', // rgb(199, 58, 39)
  },

  /* Close Button (Top Left) */
  closeButton: {
    position: 'absolute',
    left: 20,
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 4,
    zIndex: 50,
  },

  /* Header Block */
  headerBlock: {
    marginTop: 130,
    width: '100%',
    maxWidth: 326,
    alignItems: 'center',
  },
  title: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 38,
    lineHeight: 44,
    color: '#17203A',
    textAlign: 'center',
  },
  titleActiveSOS: {
    color: '#FFFFFF',
    letterSpacing: 1,
  },
  subtitle: {
    fontFamily: 'Nunito-Bold',
    fontSize: 17,
    lineHeight: 24,
    color: '#4A5372',
    textAlign: 'center',
    marginTop: 12,
  },
  subtitleActiveSOS: {
    color: 'rgba(255, 255, 255, 0.92)',
  },

  /* Center Area with 100% Geometric Concentricity */
  centerArea: {
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    marginVertical: 12,
  },
  concentricWrapper: {
    width: SVG_SIZE,
    height: SVG_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  /* Pulse Halo shares the exact center coordinates */
  pulseHalo: {
    position: 'absolute',
    width: 230,
    height: 230,
    borderRadius: 115,
  },
  pulseHaloIdle: {
    backgroundColor: '#C73A27',
  },
  pulseHaloActive: {
    backgroundColor: '#FFFFFF',
  },

  /* SVG Progress Ring Overlay */
  svgRingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 3,
    pointerEvents: 'none',
  },

  /* Main Central Button */
  sendHelpButton: {
    width: 220,
    height: 220,
    borderRadius: 110,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 4,
  },
  /* Idle State: Red button with 8px white border */
  sendHelpButtonIdle: {
    backgroundColor: '#C73A27',
    borderWidth: 8,
    borderColor: '#FFFFFF',
    shadowColor: '#C73A27',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.4,
    shadowRadius: 28,
    elevation: 12,
  },
  /* Active SOS State: Inverted pure white button with red glow */
  sendHelpButtonActiveSOS: {
    backgroundColor: '#FFFFFF',
    borderWidth: 8,
    borderColor: 'rgba(255, 255, 255, 0.65)',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.35,
    shadowRadius: 28,
    elevation: 14,
  },
  sendHelpButtonPressed: {
    transform: [{ scale: 0.96 }],
    backgroundColor: '#B32D1C',
  },
  sendHelpText: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 35,
    lineHeight: 38,
    textAlign: 'center',
  },
  sendHelpTextIdle: {
    color: '#FFFFFF',
  },
  sendHelpTextActiveSOS: {
    color: '#C73A27',
  },
  holdHint: {
    marginTop: 18,
    fontFamily: 'Nunito-Bold',
    fontSize: 14,
    color: '#8A92A6',
    textAlign: 'center',
  },

  /* Bottom Area */
  bottomArea: {
    width: '100%',
    maxWidth: 326,
    alignItems: 'center',
    marginBottom: 20,
    gap: 10,
  },
  fallbackRow: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
  },
  fallbackBtn: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#FECACA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fallbackBtnActiveSOS: {
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderColor: 'rgba(255,255,255,0.6)',
  },
  fallbackBtnText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 12.5,
    color: '#B91C1C',
  },
  fallbackBtnTextActiveSOS: {
    color: '#FFFFFF',
  },
  breadcrumbText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11.5,
    color: '#64748B',
    textAlign: 'center',
  },
  footerText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 15,
    lineHeight: 22.4,
    color: '#4A5372',
    textAlign: 'center',
  },

  /* Swipe to Cancel Slider (White on red emergency background) */
  swipeContainer: {
    width: SLIDER_WIDTH,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.65)',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 4,
    position: 'relative',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 6,
  },
  swipeTrackText: {
    position: 'absolute',
    left: 0,
    right: 0,
    textAlign: 'center',
    color: '#FFFFFF',
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 15,
    letterSpacing: 0.3,
  },
  swipeThumb: {
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: THUMB_SIZE / 2,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.3,
    shadowRadius: 5,
    elevation: 6,
  },
});
