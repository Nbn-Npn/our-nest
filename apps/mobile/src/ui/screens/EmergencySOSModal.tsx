import React from 'react';
import { View, Text, StyleSheet, Modal, TouchableOpacity } from 'react-native';
import { Theme } from '../theme';

interface EmergencySOSModalProps {
  visible: boolean;
  isAmbientStreaming: boolean;
  onCancel: () => void;
}

export const EmergencySOSModal: React.FC<EmergencySOSModalProps> = ({
  visible,
  isAmbientStreaming,
  onCancel,
}) => {
  if (!visible) return null;

  return (
    <Modal visible={visible} transparent animationType="slide">
      <View style={styles.overlay}>
        <View style={styles.container}>
          <View style={styles.pulsingHeader}>
            <View style={styles.beaconDot} />
            <Text style={styles.sosTitle}>EMERGENCY SOS ACTIVE</Text>
          </View>

          <Text style={styles.sosDescription}>
            Omni-channel emergency dispatches have been broadcast to your family circle via APNs Critical Alerts and SMS fallback.
          </Text>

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
      </View>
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
