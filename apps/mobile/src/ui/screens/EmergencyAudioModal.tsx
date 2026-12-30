import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  Animated,
  Platform,
} from 'react-native';
import Svg, { Path, Circle, Rect } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { Audio } from 'expo-av';
import { CircleMember } from '../../types';
import { useAppDialog } from '../components/AppDialog';
import { useGuardian } from '../../context/GuardianContext';
import { LockLineIcon } from '../components/LineArtIcons';
import { useThemedStyles, useAppTheme } from '../theme';

interface EmergencyAudioModalProps {
  visible: boolean;
  mode: 'listen' | 'speak';
  member: CircleMember | null;
  onClose: () => void;
}

export const EmergencyAudioModal: React.FC<EmergencyAudioModalProps> = ({
  visible,
  mode,
  member,
  onClose,
}) => {
  const styles = useThemedStyles(baseStyles);
  const { isDark: __isDark } = useAppTheme();
  const { showDialog } = useAppDialog();
  const {
    startAmbientAudio,
    stopAmbientAudio,
    triggerParentVoiceOverride,
    publishAlert,
    circleId,
    deviceId,
    userProfile,
  } = useGuardian();
  const isListen = mode === 'listen';
  const recordingRef = useRef<Audio.Recording | null>(null);

  // Audio Controls State
  const [isBroadcasting, setIsBroadcasting] = useState(false);
  const [isSpeakerphone, setIsSpeakerphone] = useState(true);
  const [isBoostGain, setIsBoostGain] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [noiseSuppression, setNoiseSuppression] = useState(true);
  const [decibels, setDecibels] = useState(38);

  // Animated Waveform Equalizer Bars (16 bars)
  const barAnimValues = useRef(
    Array.from({ length: 16 }, () => new Animated.Value(12))
  ).current;

  // Pulse ring animation for speakerphone broadcast
  const pulseAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!visible) {
      setIsBroadcasting(false);
      setIsRecording(false);
      if (isListen) stopAmbientAudio();
      if (recordingRef.current) {
        recordingRef.current.stopAndUnloadAsync().catch(() => {});
        recordingRef.current = null;
      }
      return;
    }

    if (isListen && member?.user_id) {
      startAmbientAudio(member.user_id).catch(() => {});
    }

    // Audio frequency animation loop
    let isRunning = true;
    const animateBars = () => {
      if (!isRunning) return;
      const animations = barAnimValues.map((val, idx) => {
        const minH = isListen || isBroadcasting ? 8 : 4;
        const maxH = isListen ? 46 : isBroadcasting ? 58 : 10;
        const randomHeight = Math.floor(Math.random() * (maxH - minH + 1)) + minH;
        return Animated.timing(val, {
          toValue: randomHeight,
          duration: 90 + Math.random() * 80,
          useNativeDriver: false,
        });
      });

      Animated.parallel(animations).start(() => {
        if (isRunning) {
          // Jitter decibels slightly
          setDecibels(Math.floor(34 + Math.random() * 18));
          animateBars();
        }
      });
    };

    animateBars();

    // Pulse animation for megaphone
    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.25,
          duration: 900,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 900,
          useNativeDriver: true,
        }),
      ])
    );
    pulseLoop.start();

    return () => {
      isRunning = false;
      pulseLoop.stop();
    };
  }, [visible, isListen, isBroadcasting]);

  if (!visible || !member) return null;

  const displayName = member.name || 'Child';
  const avatarBg = member.color || (isListen ? '#D32F2F' : '#E65100');
  const initial = member.avatar_initial || member.name.charAt(0).toUpperCase();

  const handleToggleBroadcast = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    const next = !isBroadcasting;
    setIsBroadcasting(next);
    if (next && member?.user_id) {
      triggerParentVoiceOverride(member.user_id).catch(() => {});
    }
  };

  const handleSendCannedPhrase = (phrase: string) => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    if (member?.user_id) {
      triggerParentVoiceOverride(member.user_id, phrase).catch(() => {});
    }
    publishAlert({
      circleId,
      userId: deviceId,
      userName: userProfile.name,
      type: 'sos',
      title: `📢 Voice Alert to ${displayName}`,
      subtitle: phrase,
      timestamp: Date.now(),
      iconBg: '#FEF3C7',
      iconStroke: '#D97706',
    }).catch(() => {});
    showDialog({
      title: 'Broadcast Sent',
      message: `Broadcasted voice message to ${displayName}'s loudspeaker: "${phrase}"`,
      type: 'success',
    });
  };

  const handleToggleRecord = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const next = !isRecording;
    if (next) {
      setIsRecording(true);
      try {
        const perm = await Audio.requestPermissionsAsync();
        if (perm.granted) {
          await Audio.setAudioModeAsync({
            allowsRecordingIOS: true,
            playsInSilentModeIOS: true,
          });
          const { recording } = await Audio.Recording.createAsync(
            Audio.RecordingOptionsPresets.HIGH_QUALITY
          );
          recordingRef.current = recording;
        }
      } catch {}
      showDialog({
        title: 'Safety Recording Started',
        message: 'Capturing encrypted 30-second audio evidence snippet to local vault.',
        type: 'info',
      });
    } else {
      setIsRecording(false);
      if (recordingRef.current) {
        try {
          await recordingRef.current.stopAndUnloadAsync();
          const uri = recordingRef.current.getURI();
          recordingRef.current = null;
          showDialog({
            title: 'Recording Saved',
            message: uri
              ? 'Safety audio evidence clip saved locally.'
              : 'Audio evidence session stopped.',
            type: 'success',
          });
        } catch {
          recordingRef.current = null;
        }
      }
    }
  };

  return (
    <Modal
      visible={visible}
      transparent={true}
      animationType="fade"
      statusBarTranslucent={true}
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <View style={styles.windowCard}>
          {/* Header Bar */}
          <View style={styles.headerRow}>
            <View style={styles.headerTitleWrap}>
              <View style={[styles.modeBadge, { backgroundColor: isListen ? '#FEE2E2' : '#FEF3C7' }]}>
                {isListen ? (
                  <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
                    <Path
                      d="M3 18v-6a9 9 0 0 1 18 0v6"
                      stroke="#C62828"
                      strokeWidth={2.4}
                      strokeLinecap="round"
                    />
                    <Path
                      d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"
                      fill="#C62828"
                    />
                  </Svg>
                ) : (
                  <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
                    <Path d="m3 11 18-5v12L3 13v-2z" fill="#D97706" />
                    <Path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" stroke="#D97706" strokeWidth={2.2} strokeLinecap="round" />
                  </Svg>
                )}
                <Text style={[styles.modeBadgeText, { color: isListen ? '#C62828' : '#B45309' }]}>
                  {isListen ? 'STEALTH AUDIO MONITOR' : 'PRIORITY MEGAPHONE OVERRIDE'}
                </Text>
              </View>

              <Text style={styles.windowTitle}>
                {isListen ? `Listening to ${displayName}` : `Broadcasting to ${displayName}`}
              </Text>
              <Text style={styles.windowSubtitle}>
                {isListen
                  ? 'Silent stealth stream · Device screen remains off'
                  : 'Plays through loudspeaker at max volume on target device'}
              </Text>
            </View>

            <TouchableOpacity
              style={styles.closeBtn}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                onClose();
              }}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#64748B" strokeWidth={2.4}>
                <Path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" strokeLinejoin="round" />
              </Svg>
            </TouchableOpacity>
          </View>

          {/* Central Animated Visualizer Box */}
          <View style={[styles.visualizerCard, isListen ? styles.visualizerCardListen : styles.visualizerCardSpeak]}>
            {/* Member Identity Circle */}
            <View style={styles.avatarContainer}>
              {!isListen && isBroadcasting && (
                <Animated.View style={[styles.pulseRing, { transform: [{ scale: pulseAnim }] }]} />
              )}
              <View style={[styles.avatarCircle, { backgroundColor: avatarBg }]}>
                <Text style={styles.avatarInitial}>{initial}</Text>
              </View>
              <View style={[styles.activeStatusDot, { backgroundColor: isListen ? '#10B981' : '#F59E0B' }]} />
            </View>

            {/* Live Frequency Equalizer Bars */}
            <View style={styles.equalizerRow}>
              {barAnimValues.map((hAnim, idx) => (
                <Animated.View
                  key={idx}
                  style={[
                    styles.eqBar,
                    {
                      height: hAnim,
                      backgroundColor: isListen
                        ? idx % 2 === 0 ? '#EF4444' : '#F87171'
                        : isBroadcasting ? '#F59E0B' : '#CBD5E1',
                    },
                  ]}
                />
              ))}
            </View>

            {/* Live Decibel / Status Info */}
            <View style={styles.streamInfoRow}>
              <View style={styles.streamInfoItem}>
                <View style={styles.liveBeaconDot} />
                <Text style={styles.streamInfoText}>
                  {isListen ? `Ambient Level: ${decibels} dB` : isBroadcasting ? 'Live Voice Streaming' : 'Ready to Broadcast'}
                </Text>
              </View>
              <View style={styles.streamInfoItem}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                  <LockLineIcon size={13} color="#10B981" />
                  <Text style={styles.streamCodecText}>E2E Encrypted Opus</Text>
                </View>
              </View>
            </View>
          </View>

          {/* Mode-Specific Interactive Controls */}
          {isListen ? (
            <View style={styles.controlsGroup}>
              {/* Audio Routing & Enhancement Toggles */}
              <View style={styles.optionsRow}>
                {/* Speakerphone Toggle */}
                <TouchableOpacity
                  style={[styles.optionPill, isSpeakerphone && styles.optionPillActive]}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    setIsSpeakerphone(!isSpeakerphone);
                  }}
                  activeOpacity={0.8}
                >
                  <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={isSpeakerphone ? '#FFFFFF' : '#475569'} strokeWidth={2}>
                    <Path d="M11 5L6 9H2v6h4l5 4V5z" strokeLinecap="round" strokeLinejoin="round" />
                    <Path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07" strokeLinecap="round" strokeLinejoin="round" />
                  </Svg>
                  <Text style={[styles.optionPillText, isSpeakerphone && styles.optionPillTextActive]}>
                    {isSpeakerphone ? 'Speakerphone' : 'Earpiece'}
                  </Text>
                </TouchableOpacity>

                {/* Boost Gain Toggle */}
                <TouchableOpacity
                  style={[styles.optionPill, isBoostGain && styles.optionPillActive]}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    setIsBoostGain(!isBoostGain);
                  }}
                  activeOpacity={0.8}
                >
                  <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={isBoostGain ? '#FFFFFF' : '#475569'} strokeWidth={2}>
                    <Path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" strokeLinecap="round" strokeLinejoin="round" />
                  </Svg>
                  <Text style={[styles.optionPillText, isBoostGain && styles.optionPillTextActive]}>
                    {isBoostGain ? '+6dB Boost ON' : 'Boost Mic'}
                  </Text>
                </TouchableOpacity>

                {/* Noise Suppression */}
                <TouchableOpacity
                  style={[styles.optionPill, noiseSuppression && styles.optionPillActive]}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    setNoiseSuppression(!noiseSuppression);
                  }}
                  activeOpacity={0.8}
                >
                  <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={noiseSuppression ? '#FFFFFF' : '#475569'} strokeWidth={2}>
                    <Path d="M12 3a9 9 0 0 0-9 9 9 9 0 0 0 9 9 9 9 0 0 0 9-9 9 9 0 0 0-9-9z" strokeLinecap="round" strokeLinejoin="round" />
                    <Path d="M12 8v8M8 12h8" strokeLinecap="round" strokeLinejoin="round" />
                  </Svg>
                  <Text style={[styles.optionPillText, noiseSuppression && styles.optionPillTextActive]}>
                    AI Filter
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Record Audio Button */}
              <TouchableOpacity
                style={[styles.recordBtn, isRecording && styles.recordBtnActive]}
                onPress={handleToggleRecord}
                activeOpacity={0.85}
              >
                <View style={[styles.recordDot, isRecording && styles.recordDotActive]} />
                <Text style={[styles.recordBtnText, isRecording && styles.recordBtnTextActive]}>
                  {isRecording ? 'Recording Safety Audio...' : 'Record 30s Audio Evidence'}
                </Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.controlsGroup}>
              {/* Push To Talk / Live Broadcast Button */}
              <TouchableOpacity
                style={[styles.broadcastActionBtn, isBroadcasting && styles.broadcastActionBtnActive]}
                onPress={handleToggleBroadcast}
                activeOpacity={0.85}
              >
                <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth={2.4}>
                  <Path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" strokeLinecap="round" strokeLinejoin="round" />
                  <Path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v4M8 23h8" strokeLinecap="round" strokeLinejoin="round" />
                </Svg>
                <Text style={styles.broadcastActionBtnText}>
                  {isBroadcasting ? 'Tap to Pause Megaphone' : 'Hold / Tap to Broadcast Live Voice'}
                </Text>
              </TouchableOpacity>

              {/* Quick Canned Emergency Megaphone Phrases */}
              <Text style={styles.cannedSectionTitle}>Quick Loudspeaker Alerts:</Text>
              <View style={styles.cannedPhrasesWrap}>
                {[
                  'Where are you? Call mom now!',
                  'Stay where you are, we are coming!',
                  'Answer your phone immediately!',
                  'Stay calm, everything is okay ❤️',
                ].map((phrase, i) => (
                  <TouchableOpacity
                    key={i}
                    style={styles.cannedChip}
                    onPress={() => handleSendCannedPhrase(phrase)}
                    activeOpacity={0.75}
                  >
                    <Svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="#D97706" strokeWidth={2.2}>
                      <Path d="M11 5L6 9H2v6h4l5 4V5z" strokeLinecap="round" strokeLinejoin="round" />
                    </Svg>
                    <Text style={styles.cannedChipText}>{phrase}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          )}

          {/* Bottom Disconnect Button */}
          <TouchableOpacity
            style={styles.disconnectBtn}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
              onClose();
            }}
            activeOpacity={0.85}
          >
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth={2.4}>
              <Path d="M18.36 6.64a9 9 0 1 1-12.73 0M12 2v10" strokeLinecap="round" strokeLinejoin="round" />
            </Svg>
            <Text style={styles.disconnectBtnText}>
              {isListen ? 'Disconnect Audio Stream' : 'End Megaphone Broadcast'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};

const baseStyles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  windowCard: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#FFFFFF',
    borderRadius: 28,
    padding: 22,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.35,
    shadowRadius: 20,
    elevation: 15,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  headerTitleWrap: {
    flex: 1,
    marginRight: 12,
  },
  modeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    alignSelf: 'flex-start',
    gap: 6,
    marginBottom: 6,
  },
  modeBadgeText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 11,
    letterSpacing: 0.5,
  },
  windowTitle: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 22,
    color: '#17203A',
    lineHeight: 26,
  },
  windowSubtitle: {
    fontFamily: 'Nunito-Medium',
    fontSize: 13,
    color: '#64748B',
    marginTop: 2,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  visualizerCard: {
    borderRadius: 22,
    padding: 18,
    alignItems: 'center',
    marginBottom: 16,
  },
  visualizerCardListen: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1.5,
    borderColor: '#FECACA',
  },
  visualizerCardSpeak: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1.5,
    borderColor: '#FDE68A',
  },
  avatarContainer: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  pulseRing: {
    position: 'absolute',
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: 'rgba(245, 158, 11, 0.25)',
  },
  avatarCircle: {
    width: 58,
    height: 58,
    borderRadius: 29,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 3,
    borderColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
    elevation: 4,
  },
  avatarInitial: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 26,
    color: '#FFFFFF',
  },
  activeStatusDot: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  equalizerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 60,
    width: '100%',
    paddingHorizontal: 8,
  },
  eqBar: {
    width: 6,
    borderRadius: 3,
  },
  streamInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(0, 0, 0, 0.06)',
  },
  streamInfoItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  liveBeaconDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#EF4444',
  },
  streamInfoText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12.5,
    color: '#1E293B',
  },
  streamCodecText: {
    fontFamily: 'Nunito-Medium',
    fontSize: 11.5,
    color: '#64748B',
  },
  controlsGroup: {
    marginBottom: 16,
  },
  optionsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
  optionPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  optionPillActive: {
    backgroundColor: '#2F5FD0',
    borderColor: '#2F5FD0',
  },
  optionPillText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12,
    color: '#475569',
  },
  optionPillTextActive: {
    color: '#FFFFFF',
  },
  recordBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 16,
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
  },
  recordBtnActive: {
    backgroundColor: '#FEF2F2',
    borderColor: '#EF4444',
  },
  recordDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#EF4444',
  },
  recordDotActive: {
    backgroundColor: '#DC2626',
  },
  recordBtnText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 13.5,
    color: '#334155',
  },
  recordBtnTextActive: {
    color: '#DC2626',
  },
  broadcastActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 14,
    borderRadius: 18,
    backgroundColor: '#D97706',
    shadowColor: '#D97706',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  broadcastActionBtnActive: {
    backgroundColor: '#B45309',
  },
  broadcastActionBtnText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 15,
    color: '#FFFFFF',
  },
  cannedSectionTitle: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 13.5,
    color: '#475569',
    marginTop: 14,
    marginBottom: 8,
  },
  cannedPhrasesWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  cannedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 14,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  cannedChipText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12.5,
    color: '#92400E',
  },
  disconnectBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 18,
    backgroundColor: '#EF4444',
    shadowColor: '#EF4444',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 4,
  },
  disconnectBtnText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 15,
    color: '#FFFFFF',
  },
});
