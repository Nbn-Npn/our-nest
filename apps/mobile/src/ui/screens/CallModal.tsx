import React, { useEffect, useState } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Linking,
  StatusBar,
  Platform,
} from 'react-native';
import Svg, { Path, Circle } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { CloudCallSession } from '../../core/firebase';
import { VoipConnectionState } from '../../core/VoipCallEngine';

interface CallModalProps {
  call: CloudCallSession | null;
  currentUserId: string;
  voipState?: VoipConnectionState;
  isMuted?: boolean;
  isSpeaker?: boolean;
  onToggleMute?: () => void;
  onToggleSpeaker?: () => void;
  onAccept: () => void;
  onDecline: () => void;
  onEnd: () => void;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

export const CallModal: React.FC<CallModalProps> = ({
  call,
  currentUserId,
  voipState = 'idle',
  isMuted = false,
  isSpeaker = false,
  onToggleMute,
  onToggleSpeaker,
  onAccept,
  onDecline,
  onEnd,
}) => {
  const [elapsedSec, setElapsedSec] = useState(0);

  const isVisible = Boolean(call && (call.status === 'RINGING' || call.status === 'ACCEPTED'));
  const isIncoming = Boolean(call && call.calleeId === currentUserId && call.status === 'RINGING');
  const isAccepted = call?.status === 'ACCEPTED';

  useEffect(() => {
    if (!isVisible || call?.status !== 'RINGING') return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    const pulse = setInterval(() => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }, 1800);
    return () => clearInterval(pulse);
  }, [isVisible, call?.status]);

  useEffect(() => {
    if (!isAccepted || voipState !== 'connected') {
      if (!isAccepted) setElapsedSec(0);
      return;
    }
    const timer = setInterval(() => setElapsedSec((prev) => prev + 1), 1000);
    return () => clearInterval(timer);
  }, [isAccepted, voipState]);

  if (!call || !isVisible) return null;

  const peerName = call.callerId === currentUserId ? call.calleeName : call.callerName;
  const peerPhone = call.callerId === currentUserId ? call.calleePhone : call.callerPhone;
  const initial = (peerName || 'M').trim().charAt(0).toUpperCase();

  const statusLabel = isIncoming
    ? 'Incoming Family VoIP Call'
    : call.status === 'RINGING'
    ? (voipState === 'connecting' ? 'Ringing · Preparing audio...' : 'Calling...')
    : voipState === 'connected'
    ? `Live VoIP Audio · ${formatDuration(elapsedSec)}`
    : voipState === 'reconnecting'
    ? `Reconnecting audio... · ${formatDuration(elapsedSec)}`
    : voipState === 'failed'
    ? 'Audio unavailable · Tap Phone to dial'
    : 'Connecting VoIP audio...';

  const handleCarrierDial = () => {
    if (!peerPhone) return;
    Linking.openURL(`tel:${peerPhone}`).catch(() => {});
  };

  return (
    <Modal visible={isVisible} animationType="fade" transparent={false} onRequestClose={isIncoming ? onDecline : onEnd}>
      <StatusBar barStyle="light-content" backgroundColor="#0F172A" />
      <View style={styles.root}>
        <View style={styles.topPill}>
          <Svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="#93C5FD" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
            <Path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
          </Svg>
          <Text style={styles.topPillText}>OUR NEST · Family Voice Call</Text>
        </View>

        <View style={styles.center}>
          <View style={styles.avatarRingOuter}>
            <View style={styles.avatarCircle}>
              <Text style={styles.avatarText}>{initial}</Text>
            </View>
          </View>
          <Text style={styles.peerName}>{peerName}</Text>
          <Text style={styles.statusText}>{statusLabel}</Text>
          {peerPhone ? <Text style={styles.phoneText}>{peerPhone}</Text> : null}
          {isAccepted && voipState !== 'connected' && (
            <Text style={styles.signalingNote}>
              {voipState === 'failed'
                ? 'Could not establish direct internet audio on this network. Tap Phone to place a carrier call.'
                : 'Establishing direct encrypted WebRTC voice connection over the internet...'}
            </Text>
          )}
          {isAccepted && voipState === 'connected' && (
            <Text style={[styles.signalingNote, { color: '#6EE7B7' }]}>
              HD Internet Voice Connected (WebRTC)
            </Text>
          )}
        </View>

        <View style={styles.controlsArea}>
          {!isIncoming && (
            <View style={styles.secondaryRow}>
              <TouchableOpacity
                style={[styles.secondaryBtn, isMuted && styles.secondaryBtnActive]}
                onPress={() => {
                  Haptics.selectionAsync();
                  onToggleMute?.();
                }}
                activeOpacity={0.8}
              >
                <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                  <Path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                  <Path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v4M8 23h8" />
                  {isMuted && <Path d="M2 2l20 20" stroke="#F87171" strokeWidth={2.4} />}
                </Svg>
                <Text style={styles.secondaryLabel}>{isMuted ? 'Muted' : 'Mute'}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.secondaryBtn, isSpeaker && styles.secondaryBtnActive]}
                onPress={() => {
                  Haptics.selectionAsync();
                  onToggleSpeaker?.();
                }}
                activeOpacity={0.8}
              >
                <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                  <Path d="M11 5L6 9H2v6h4l5 4V5z" />
                  <Path d="M15.54 8.46a5 5 0 0 1 0 7.07M19.07 4.93a10 10 0 0 1 0 14.14" />
                </Svg>
                <Text style={styles.secondaryLabel}>Speaker</Text>
              </TouchableOpacity>

              {peerPhone ? (
                <TouchableOpacity style={styles.secondaryBtn} onPress={handleCarrierDial} activeOpacity={0.8}>
                  <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="#93C5FD" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                    <Path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z" />
                  </Svg>
                  <Text style={styles.secondaryLabel}>Phone</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          )}

          {isIncoming ? (
            <View style={styles.incomingRow}>
              <TouchableOpacity style={styles.declineBtn} onPress={onDecline} activeOpacity={0.85}>
                <Svg width={28} height={28} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                  <Path d="M10.68 13.31a16 16 0 0 0 3.41 2.6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91" />
                  <Path d="M23 1 1 23" />
                </Svg>
                <Text style={styles.actionText}>Decline</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.acceptBtn} onPress={onAccept} activeOpacity={0.85}>
                <Svg width={28} height={28} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                  <Path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z" />
                </Svg>
                <Text style={styles.actionText}>Accept</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity style={styles.endBtn} onPress={onEnd} activeOpacity={0.85}>
              <Svg width={28} height={28} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                <Circle cx="12" cy="12" r="10" stroke="transparent" />
                <Path d="M10.68 13.31a16 16 0 0 0 3.41 2.6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91" />
                <Path d="M23 1 1 23" />
              </Svg>
              <Text style={styles.actionText}>End Call</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    </Modal>
  );
};

const TOP_PAD = Platform.OS === 'android' ? (StatusBar.currentHeight || 28) + 20 : 64;

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0F172A',
    paddingTop: TOP_PAD,
    paddingBottom: 48,
    paddingHorizontal: 24,
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  topPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255,255,255,0.08)',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
  },
  topPillText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12.5,
    color: '#CBD5E1',
  },
  center: {
    alignItems: 'center',
    gap: 8,
  },
  avatarRingOuter: {
    width: 132,
    height: 132,
    borderRadius: 66,
    backgroundColor: 'rgba(47, 95, 208, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  avatarCircle: {
    width: 104,
    height: 104,
    borderRadius: 52,
    backgroundColor: '#2F5FD0',
    borderWidth: 3,
    borderColor: 'rgba(255,255,255,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 44,
    color: '#FFFFFF',
  },
  peerName: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 28,
    color: '#FFFFFF',
  },
  statusText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 15,
    color: '#93C5FD',
  },
  phoneText: {
    fontFamily: 'Nunito-Regular',
    fontSize: 13,
    color: '#94A3B8',
    marginTop: 2,
  },
  signalingNote: {
    fontFamily: 'Nunito-Regular',
    fontSize: 12,
    color: '#94A3B8',
    textAlign: 'center',
    marginTop: 10,
    paddingHorizontal: 18,
    lineHeight: 17,
  },
  controlsArea: {
    width: '100%',
    alignItems: 'center',
    gap: 26,
  },
  secondaryRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 24,
  },
  secondaryBtn: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  secondaryBtnActive: {
    backgroundColor: 'rgba(47, 95, 208, 0.55)',
  },
  secondaryLabel: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11,
    color: '#E2E8F0',
  },
  incomingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 54,
  },
  declineBtn: {
    width: 78,
    height: 78,
    borderRadius: 39,
    backgroundColor: '#DC2626',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  acceptBtn: {
    width: 78,
    height: 78,
    borderRadius: 39,
    backgroundColor: '#16A34A',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  endBtn: {
    width: 168,
    height: 58,
    borderRadius: 29,
    backgroundColor: '#DC2626',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  actionText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 12.5,
    color: '#FFFFFF',
  },
});
