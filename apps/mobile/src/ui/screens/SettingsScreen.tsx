import React from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { useGuardian } from '../../context/GuardianContext';
import { MotionState } from '../../types';
import { Theme , useThemedStyles, useAppTheme } from '../theme';
import { useAppDialog } from '../components/AppDialog';

export const SettingsScreen: React.FC = () => {
  const styles = useThemedStyles(baseStyles);
  const { isDark: __isDark } = useAppTheme();
  const { currentMotionState, simulateMotionChange, simulateTamperEvent } = useGuardian();
  const { showDialog } = useAppDialog();

  const motionStates = [
    { label: 'Stationary (0.1%/hr)', state: MotionState.STATIONARY },
    { label: 'Walking (0.5%/hr)', state: MotionState.WALKING },
    { label: 'Driving (1.5%/hr)', state: MotionState.DRIVING },
  ];

  const handleSimulateTamper = (code: number, label: string) => {
    simulateTamperEvent(code);
    showDialog({
      title: 'Last-Gasp Dispatched',
      message: `Simulated 32-byte emergency payload for ${label}`,
      type: 'warning',
    });
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <Text style={styles.title}>System Diagnostics & Shields</Text>
        <Text style={styles.subtitle}>
          Battery conservation controls, anti-tamper safeguards, and hardware tests.
        </Text>
      </View>

      {/* Adaptive Location Sampling Matrix Control */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Adaptive Battery Sampling Matrix</Text>
        <Text style={styles.sectionDesc}>
          {"Target: <3% battery drop per 24 hours via motion-triggered provider switching."}
        </Text>

        <View style={styles.stateButtonGroup}>
          {motionStates.map((item) => (
            <TouchableOpacity
              key={item.state}
              style={[
                styles.stateBtn,
                currentMotionState === item.state && styles.stateBtnActive,
              ]}
              onPress={() => simulateMotionChange(item.state)}
            >
              <Text
                style={[
                  styles.stateBtnText,
                  currentMotionState === item.state && styles.stateBtnTextActive,
                ]}
              >
                {item.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {/* Teen Anti-Tamper & Evasion Test Bench */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Anti-Tamper & Evasion Subsystem</Text>
        <Text style={styles.sectionDesc}>
          Fires 32-byte dense emergency packet over UDP/HTTP before connection is lost.
        </Text>

        <View style={styles.tamperList}>
          <TouchableOpacity
            style={styles.tamperBtn}
            onPress={() => handleSimulateTamper(0, 'Airplane Mode Toggled')}
          >
            <Text style={styles.tamperBtnText}>✈️ Simulate Airplane Mode (AIRPLANE_MODE_ON)</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.tamperBtn}
            onPress={() => handleSimulateTamper(1, 'Cellular Data Cut')}
          >
            <Text style={styles.tamperBtnText}>📶 Simulate Cellular Data Cut (CELLULAR_DATA_OFF)</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.tamperBtn}
            onPress={() => handleSimulateTamper(5, 'Battery Depleted')}
          >
            <Text style={styles.tamperBtnText}>🪫 Simulate 0% Battery (BATTERY_DEPLETED)</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* SLA Target Reference */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>GuardianNet System Performance SLAs</Text>
        <View style={styles.slaTable}>
          <View style={styles.slaRow}>
            <Text style={styles.slaLabel}>Location Telemetry Latency</Text>
            <Text style={styles.slaVal}>{"< 800ms (P99)"}</Text>
          </View>
          <View style={styles.slaRow}>
            <Text style={styles.slaLabel}>Geofence Breach Event</Text>
            <Text style={styles.slaVal}>{"< 1.5 seconds"}</Text>
          </View>
          <View style={styles.slaRow}>
            <Text style={styles.slaLabel}>Crash Detection Latency</Text>
            <Text style={styles.slaVal}>{"< 300ms"}</Text>
          </View>
          <View style={styles.slaRow}>
            <Text style={styles.slaLabel}>Emergency Voice Override</Text>
            <Text style={styles.slaVal}>{"< 1.0 second"}</Text>
          </View>
          <View style={styles.slaRow}>
            <Text style={styles.slaLabel}>Ambient Audio Stream</Text>
            <Text style={styles.slaVal}>{"< 1.5 seconds"}</Text>
          </View>
        </View>
      </View>
    </ScrollView>
  );
};

const baseStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Theme.colors.background,
  },
  content: {
    paddingTop: 104,
    paddingHorizontal: Theme.spacing.md,
    paddingBottom: 96,
  },
  header: {
    marginBottom: Theme.spacing.lg,
  },
  title: {
    ...Theme.typography.title,
    marginBottom: 4,
  },
  subtitle: {
    ...Theme.typography.body,
    fontSize: 13,
  },
  section: {
    backgroundColor: Theme.colors.surface,
    borderRadius: Theme.borderRadius.md,
    padding: Theme.spacing.md,
    marginBottom: Theme.spacing.lg,
    borderWidth: 1,
    borderColor: Theme.colors.border,
  },
  sectionTitle: {
    ...Theme.typography.heading,
    fontSize: 16,
    marginBottom: 4,
  },
  sectionDesc: {
    ...Theme.typography.caption,
    color: Theme.colors.textSecondary,
    marginBottom: 12,
  },
  stateButtonGroup: {
    gap: 8,
  },
  stateBtn: {
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: Theme.borderRadius.sm,
    backgroundColor: Theme.colors.surfaceElevated,
    borderWidth: 1,
    borderColor: Theme.colors.border,
  },
  stateBtnActive: {
    backgroundColor: 'rgba(59, 130, 246, 0.2)',
    borderColor: Theme.colors.primary,
  },
  stateBtnText: {
    ...Theme.typography.body,
    color: Theme.colors.textSecondary,
    fontSize: 13,
  },
  stateBtnTextActive: {
    color: Theme.colors.primary,
    fontWeight: '700',
  },
  tamperList: {
    gap: 8,
  },
  tamperBtn: {
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: Theme.borderRadius.sm,
    backgroundColor: Theme.colors.surfaceElevated,
    borderWidth: 1,
    borderColor: Theme.colors.border,
  },
  tamperBtnText: {
    ...Theme.typography.body,
    color: Theme.colors.textPrimary,
    fontSize: 13,
  },
  slaTable: {
    borderTopWidth: 1,
    borderColor: Theme.colors.border,
    paddingTop: 8,
  },
  slaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  slaLabel: {
    ...Theme.typography.caption,
    color: Theme.colors.textSecondary,
  },
  slaVal: {
    ...Theme.typography.caption,
    fontWeight: '700',
    color: Theme.colors.success,
  },
});
