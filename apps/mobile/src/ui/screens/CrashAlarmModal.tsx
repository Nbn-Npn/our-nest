import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Modal, TouchableOpacity } from 'react-native';
import { Theme } from '../theme';
import { CrashFeatureVector } from '../../types';

interface CrashAlarmModalProps {
  visible: boolean;
  features: CrashFeatureVector | null;
  onCancel: () => void;
  onConfirmSOS: () => void;
}

export const CrashAlarmModal: React.FC<CrashAlarmModalProps> = ({
  visible,
  features,
  onCancel,
  onConfirmSOS,
}) => {
  const [secondsRemaining, setSecondsRemaining] = useState(30);

  useEffect(() => {
    if (!visible) {
      setSecondsRemaining(30);
      return;
    }

    const interval = setInterval(() => {
      setSecondsRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          onConfirmSOS(); // 30s timeout elapsed -> Auto-dispatch SOS!
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [visible]);

  if (!visible) return null;

  return (
    <Modal visible={visible} transparent animationType="fade">
      <View style={styles.overlay}>
        <View style={styles.container}>
          <View style={styles.header}>
            <Text style={styles.warningTag}>CRITICAL IMPACT DETECTED</Text>
            <Text style={styles.title}>Vehicle Crash Detected</Text>
            <Text style={styles.subtitle}>
              GuardianNet detected a high-impact collision. Emergency contacts will be notified in:
            </Text>
          </View>

          {/* Countdown Clock */}
          <View style={styles.timerCircle}>
            <Text style={styles.countdownNumber}>{secondsRemaining}</Text>
            <Text style={styles.countdownLabel}>SECONDS</Text>
          </View>

          {/* ML Feature Details */}
          {features && (
            <View style={styles.telemetryCard}>
              <View style={styles.metricRow}>
                <Text style={styles.metricLabel}>Peak G-Force:</Text>
                <Text style={styles.metricValue}>{features.peak_g_force}g</Text>
              </View>
              <View style={styles.metricRow}>
                <Text style={styles.metricLabel}>Delta Velocity (Δv):</Text>
                <Text style={styles.metricValue}>{features.delta_velocity_mps} m/s</Text>
              </View>
              <View style={styles.metricRow}>
                <Text style={styles.metricLabel}>Crash Probability:</Text>
                <Text style={styles.metricValueDanger}>
                  {Math.round(features.crash_probability * 100)}% (TFLite)
                </Text>
              </View>
            </View>
          )}

          {/* Action Buttons */}
          <View style={styles.actionButtons}>
            <TouchableOpacity style={styles.cancelButton} onPress={onCancel}>
              <Text style={styles.cancelText}>I AM OK (CANCEL ALARM)</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.dispatchNowButton} onPress={onConfirmSOS}>
              <Text style={styles.dispatchNowText}>DISPATCH SOS NOW</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.92)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: Theme.spacing.lg,
  },
  container: {
    width: '100%',
    backgroundColor: '#1E1B2E',
    borderRadius: Theme.borderRadius.lg,
    padding: Theme.spacing.xl,
    alignItems: 'center',
    borderWidth: 2,
    borderColor: Theme.colors.danger,
  },
  header: {
    alignItems: 'center',
    marginBottom: Theme.spacing.lg,
  },
  warningTag: {
    ...Theme.typography.pill,
    color: Theme.colors.danger,
    letterSpacing: 1.5,
    marginBottom: 6,
  },
  title: {
    ...Theme.typography.title,
    color: '#FFFFFF',
    fontSize: 22,
    textAlign: 'center',
  },
  subtitle: {
    ...Theme.typography.body,
    textAlign: 'center',
    color: Theme.colors.textSecondary,
    marginTop: 6,
  },
  timerCircle: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    borderWidth: 4,
    borderColor: Theme.colors.danger,
    justifyContent: 'center',
    alignItems: 'center',
    marginVertical: Theme.spacing.md,
  },
  countdownNumber: {
    fontSize: 44,
    fontWeight: '900',
    color: Theme.colors.danger,
  },
  countdownLabel: {
    ...Theme.typography.pill,
    fontSize: 10,
    color: Theme.colors.textSecondary,
  },
  telemetryCard: {
    width: '100%',
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderRadius: Theme.borderRadius.md,
    padding: Theme.spacing.md,
    marginVertical: Theme.spacing.md,
  },
  metricRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  metricLabel: {
    ...Theme.typography.body,
    color: Theme.colors.textSecondary,
  },
  metricValue: {
    ...Theme.typography.body,
    fontWeight: '700',
    color: Theme.colors.textPrimary,
  },
  metricValueDanger: {
    ...Theme.typography.body,
    fontWeight: '800',
    color: Theme.colors.danger,
  },
  actionButtons: {
    width: '100%',
    gap: 12,
    marginTop: Theme.spacing.md,
  },
  cancelButton: {
    backgroundColor: '#374151',
    paddingVertical: 14,
    borderRadius: Theme.borderRadius.md,
    alignItems: 'center',
  },
  cancelText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 14,
    letterSpacing: 0.5,
  },
  dispatchNowButton: {
    backgroundColor: Theme.colors.danger,
    paddingVertical: 14,
    borderRadius: Theme.borderRadius.md,
    alignItems: 'center',
  },
  dispatchNowText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 14,
    letterSpacing: 0.5,
  },
});
