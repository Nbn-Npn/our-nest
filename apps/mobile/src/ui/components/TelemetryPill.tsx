import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Theme , useThemedStyles, useAppTheme } from '../theme';

interface TelemetryPillProps {
  latencyMs: number;
  h3Cell?: string;
  motionState: string;
}

export const TelemetryPill: React.FC<TelemetryPillProps> = ({ latencyMs, h3Cell, motionState }) => {
  const styles = useThemedStyles(baseStyles);
  const { isDark: __isDark } = useAppTheme();
  const isOptimalLatency = latencyMs < 800;

  return (
    <View style={styles.container}>
      <View style={styles.metricItem}>
        <View style={[styles.dot, { backgroundColor: isOptimalLatency ? Theme.colors.success : Theme.colors.warning }]} />
        <Text style={styles.metricText}>{latencyMs}ms</Text>
      </View>

      <View style={styles.divider} />

      <View style={styles.metricItem}>
        <Text style={styles.stateBadge}>{motionState}</Text>
      </View>

      {h3Cell && (
        <>
          <View style={styles.divider} />
          <View style={styles.metricItem}>
            <Text style={styles.h3Text}>H3: {h3Cell.substring(0, 7)}...</Text>
          </View>
        </>
      )}
    </View>
  );
};

const baseStyles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Theme.borderRadius.full,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    ...Theme.shadows.card,
  },
  metricItem: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    marginRight: 6,
  },
  metricText: {
    ...Theme.typography.caption,
    color: Theme.colors.textPrimary,
    fontWeight: '700',
  },
  divider: {
    width: 1,
    height: 12,
    backgroundColor: Theme.colors.border,
    marginHorizontal: 8,
  },
  stateBadge: {
    ...Theme.typography.pill,
    color: Theme.colors.primary,
    fontSize: 10,
  },
  h3Text: {
    ...Theme.typography.caption,
    color: Theme.colors.accentPurple,
    fontSize: 10,
    fontFamily: 'monospace',
    fontWeight: '600',
  },
});
