import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Modal, TouchableOpacity, TextInput } from 'react-native';
import { Theme } from '../theme';
import { KeyboardSafeView } from '../components/KeyboardSafeView';

interface EmergencySOSModalProps {
  visible: boolean;
  isAmbientStreaming: boolean;
  onCancel: () => void;
  onSendMessage?: (msg: string) => void;
}

const QUICK_SOS_MESSAGES = [
  'Need help right now!',
  'Car accident / breakdown',
  'Unsafe situation — call me!',
];

export const EmergencySOSModal: React.FC<EmergencySOSModalProps> = ({
  visible,
  isAmbientStreaming,
  onCancel,
  onSendMessage,
}) => {
  const [sosMsg, setSosMsg] = useState('');
  const [sentNotice, setSentNotice] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setSosMsg('');
      setSentNotice(null);
    }
  }, [visible]);

  if (!visible) return null;

  const dispatchMsg = async (text: string) => {
    const clean = text.trim();
    if (!clean || !onSendMessage) return;
    try {
      await Promise.resolve(onSendMessage(clean));
      setSentNotice(`Sent: "${clean}"`);
      setSosMsg('');
    } catch {
      setSentNotice('Could not deliver update. SOS remains active.');
    }
  };

  return (
    <Modal visible={visible} transparent statusBarTranslucent animationType="slide" onRequestClose={() => {}}>
      <KeyboardSafeView style={styles.overlay}>
        <View style={styles.container}>
          <View style={styles.pulsingHeader}>
            <View style={styles.beaconDot} />
            <Text style={styles.sosTitle}>EMERGENCY SOS ACTIVE</Text>
          </View>

          <Text style={styles.sosDescription}>
            Full-screen loud alarm sent to your Nest members. Add a quick message below so everyone knows what happened.
          </Text>

          {onSendMessage && (
            <View style={{ width: '100%', gap: 8, marginBottom: 16 }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
                {QUICK_SOS_MESSAGES.map((preset) => (
                  <TouchableOpacity
                    key={preset}
                    style={{
                      backgroundColor: 'rgba(239,68,68,0.22)',
                      borderWidth: 1,
                      borderColor: '#EF4444',
                      borderRadius: 12,
                      paddingHorizontal: 10,
                      paddingVertical: 6,
                    }}
                    onPress={() => dispatchMsg(preset)}
                  >
                    <Text style={{ color: '#FECACA', fontSize: 11.5, fontWeight: '700' }}>{preset}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TextInput
                  style={{
                    flex: 1,
                    backgroundColor: '#2B1519',
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: '#7F1D1D',
                    color: '#FFFFFF',
                    paddingHorizontal: 12,
                    paddingVertical: 9,
                    fontSize: 13.5,
                  }}
                  placeholder="Type SOS message..."
                  placeholderTextColor="#9CA3AF"
                  value={sosMsg}
                  onChangeText={setSosMsg}
                  onSubmitEditing={() => dispatchMsg(sosMsg)}
                />
                <TouchableOpacity
                  style={{
                    backgroundColor: '#DC2626',
                    borderRadius: 12,
                    paddingHorizontal: 14,
                    justifyContent: 'center',
                  }}
                  onPress={() => dispatchMsg(sosMsg)}
                >
                  <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 13 }}>Send</Text>
                </TouchableOpacity>
              </View>
              {sentNotice && (
                <Text style={{ color: '#86EFAC', fontSize: 12, textAlign: 'center', fontWeight: '700' }}>
                  {sentNotice}
                </Text>
              )}
            </View>
          )}

          <View style={styles.channelStatusBox}>
            <View style={styles.statusRow}>
              <Text style={styles.statusLabel}>GPS Real-Time Tracking:</Text>
              <Text style={styles.statusActive}>STREAMING (3s PING)</Text>
            </View>
            <View style={styles.statusRow}>
              <Text style={styles.statusLabel}>Speakerphone Override:</Text>
              <Text style={styles.statusActive}>FORCED 100% GAIN</Text>
            </View>
            <View style={styles.statusRow}>
              <Text style={styles.statusLabel}>Encrypted Ambient Audio:</Text>
              <Text style={isAmbientStreaming ? styles.statusActive : styles.statusWaiting}>
                {isAmbientStreaming ? 'OPUS P2P LIVE (24 kbps)' : 'CONNECTING...'}
              </Text>
            </View>
          </View>

          <TouchableOpacity style={styles.resolveButton} onPress={onCancel}>
            <Text style={styles.resolveText}>I AM SAFE - CANCEL SOS</Text>
          </TouchableOpacity>
        </View>
      </KeyboardSafeView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.94)',
    justifyContent: 'flex-end',
  },
  container: {
    backgroundColor: '#1E1215',
    borderTopLeftRadius: Theme.borderRadius.lg,
    borderTopRightRadius: Theme.borderRadius.lg,
    padding: Theme.spacing.xl,
    borderWidth: 2,
    borderColor: Theme.colors.danger,
    alignItems: 'center',
  },
  pulsingHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: Theme.spacing.md,
  },
  beaconDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: Theme.colors.danger,
    marginRight: 10,
  },
  sosTitle: {
    ...Theme.typography.title,
    color: Theme.colors.danger,
    letterSpacing: 1,
  },
  sosDescription: {
    ...Theme.typography.body,
    textAlign: 'center',
    color: '#D1D5DB',
    marginBottom: Theme.spacing.lg,
  },
  channelStatusBox: {
    width: '100%',
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    borderRadius: Theme.borderRadius.md,
    padding: Theme.spacing.md,
    marginBottom: Theme.spacing.xl,
  },
  statusRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  statusLabel: {
    ...Theme.typography.caption,
    color: Theme.colors.textSecondary,
    fontSize: 12,
  },
  statusActive: {
    ...Theme.typography.caption,
    color: Theme.colors.success,
    fontWeight: '700',
    fontSize: 12,
  },
  statusWaiting: {
    ...Theme.typography.caption,
    color: Theme.colors.warning,
    fontWeight: '700',
    fontSize: 12,
  },
  resolveButton: {
    width: '100%',
    backgroundColor: '#374151',
    paddingVertical: 16,
    borderRadius: Theme.borderRadius.md,
    alignItems: 'center',
  },
  resolveText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 15,
  },
});
