import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Linking,
  Modal,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import * as Haptics from 'expo-haptics';

interface IncomingSosAlarmModalProps {
  visible: boolean;
  emergency: any | null;
  onSilence: () => void;
  onOpenMap: () => void;
}

export const IncomingSosAlarmModal: React.FC<IncomingSosAlarmModalProps> = ({
  visible,
  emergency,
  onSilence,
  onOpenMap,
}) => {
  const pulse = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!visible) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1.12, duration: 500, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 500, useNativeDriver: true }),
      ])
    );
    loop.start();
    const vibTimer = setInterval(() => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    }, 1200);
    return () => {
      loop.stop();
      clearInterval(vibTimer);
    };
  }, [visible, pulse]);

  if (!visible || !emergency) return null;

  const senderName = String(emergency.senderName || 'Family Member');
  const message = String(
    emergency.message || `${senderName} triggered an Emergency SOS. Please respond immediately.`
  );
  const rawLat = emergency.latitude !== undefined && emergency.latitude !== null && String(emergency.latitude).trim() !== '' ? Number(emergency.latitude) : NaN;
  const rawLng = emergency.longitude !== undefined && emergency.longitude !== null && String(emergency.longitude).trim() !== '' ? Number(emergency.longitude) : NaN;
  const hasValidCoords = Number.isFinite(rawLat) && Number.isFinite(rawLng) && !(rawLat === 0 && rawLng === 0);
  const phone = emergency.phone ? String(emergency.phone).trim() : '';

  return (
    <Modal visible={visible} statusBarTranslucent animationType="fade" onRequestClose={() => {}}>
      <StatusBar barStyle="light-content" backgroundColor="#7F1D1D" />
      <View style={styles.root}>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>SOS EMERGENCY</Text>
        </View>

        <Animated.View style={[styles.sirenCircle, { transform: [{ scale: pulse }] }]}>
          <Svg width={56} height={56} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round">
            <Path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
            <Path d="M12 8v4M12 16h.01" />
          </Svg>
        </Animated.View>

        <Text style={styles.senderTitle}>{senderName} needs help!</Text>

        <View style={styles.msgCard}>
          <Text style={styles.msgLabel}>SOS MESSAGE</Text>
          <Text style={styles.msgText}>{message}</Text>
          {hasValidCoords && (
            <Text style={styles.coordsText}>
              GPS: {rawLat.toFixed(5)}, {rawLng.toFixed(5)}
            </Text>
          )}
        </View>

        <View style={styles.bottomActions}>
          <TouchableOpacity style={styles.primaryBtn} onPress={onOpenMap} activeOpacity={0.86}>
            <Text style={styles.primaryBtnText}>OPEN LIVE MAP &amp; RESPOND</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.callBtn}
            activeOpacity={0.86}
            onPress={() => {
              onSilence();
              Linking.openURL(`tel:${phone || '911'}`).catch(() => {});
            }}
          >
            <Text style={styles.callBtnText}>
              {phone ? `CALL ${senderName.toUpperCase()}` : 'CALL EMERGENCY (911)'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.silenceBtn} onPress={onSilence} activeOpacity={0.82}>
            <Text style={styles.silenceBtnText}>SILENCE ALARM</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#7F1D1D',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingTop: 62,
    paddingBottom: 42,
  },
  badge: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 20,
  },
  badgeText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 13,
    color: '#7F1D1D',
    letterSpacing: 1.5,
  },
  sirenCircle: {
    width: 118,
    height: 118,
    borderRadius: 59,
    backgroundColor: '#DC2626',
    borderWidth: 4,
    borderColor: '#FCA5A5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  senderTitle: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 29,
    color: '#FFFFFF',
    textAlign: 'center',
  },
  msgCard: {
    width: '100%',
    backgroundColor: '#450A0A',
    borderRadius: 22,
    borderWidth: 2,
    borderColor: '#F87171',
    padding: 20,
    alignItems: 'center',
    gap: 8,
  },
  msgLabel: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 11,
    letterSpacing: 1.4,
    color: '#FCA5A5',
  },
  msgText: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 20,
    color: '#FFFFFF',
    textAlign: 'center',
    lineHeight: 27,
  },
  coordsText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 13,
    color: '#FECACA',
    marginTop: 4,
  },
  bottomActions: {
    width: '100%',
    gap: 12,
  },
  primaryBtn: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingVertical: 16,
    alignItems: 'center',
  },
  primaryBtnText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 15.5,
    color: '#7F1D1D',
  },
  callBtn: {
    backgroundColor: '#DC2626',
    borderRadius: 16,
    borderWidth: 2,
    borderColor: '#FCA5A5',
    paddingVertical: 15,
    alignItems: 'center',
  },
  callBtnText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 15,
    color: '#FFFFFF',
  },
  silenceBtn: {
    backgroundColor: '#450A0A',
    borderRadius: 16,
    borderWidth: 2,
    borderColor: '#991B1B',
    paddingVertical: 14,
    alignItems: 'center',
  },
  silenceBtnText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 14.5,
    color: '#FECACA',
  },
});
