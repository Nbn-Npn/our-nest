import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { CircleMember } from '../../types';
import { Theme , useThemedStyles, useAppTheme } from '../theme';

interface MemberCardProps {
  member: CircleMember;
  onVoiceOverride?: (userId: string) => void;
  onAmbientAudio?: (userId: string) => void;
}

export const MemberCard: React.FC<MemberCardProps> = ({ member, onVoiceOverride, onAmbientAudio }) => {
  const styles = useThemedStyles(baseStyles);
  const { isDark: __isDark } = useAppTheme();
  const getStatusColor = () => {
    switch (member.status) {
      case 'ONLINE':
        return Theme.colors.success;
      case 'AIRPLANE_MODE_ON':
      case 'CELLULAR_DATA_OFF':
        return Theme.colors.warning;
      case 'SOS_ACTIVE':
      case 'CRASH_DETECTED':
        return Theme.colors.danger;
      default:
        return Theme.colors.textMuted;
    }
  };

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{member.name[0]}</Text>
        </View>

        <View style={styles.nameBlock}>
          <View style={styles.nameRow}>
            <Text style={styles.name}>{member.name}</Text>
            <View style={styles.roleBadge}>
              <Text style={styles.roleText}>{member.role}</Text>
            </View>
          </View>

          <View style={styles.statusRow}>
            <View style={[styles.statusDot, { backgroundColor: getStatusColor() }]} />
            <Text style={styles.statusText}>
              {member.diagnostic_alert || member.status}
            </Text>
          </View>
        </View>

        {member.last_location && (
          <View style={styles.batteryBlock}>
            <Text style={styles.batteryText}>{member.last_location.battery_percentage}%</Text>
            <Text style={styles.batteryLabel}>Battery</Text>
          </View>
        )}
      </View>

      {/* Telemetry info row */}
      {member.last_location && (
        <View style={styles.telemetryRow}>
          <Text style={styles.telemetryText}>
            Speed: {(member.last_location.speed_mps * 3.6).toFixed(1)} km/h
          </Text>
          <Text style={styles.telemetryText}>
            H3: {member.last_location.h3_res10_index.substring(0, 8)}...
          </Text>
        </View>
      )}

      {/* Action buttons (Emergency Override & Ambient Audio) */}
      <View style={styles.actionsRow}>
        <TouchableOpacity
          style={styles.actionBtnSecondary}
          onPress={() => onVoiceOverride && onVoiceOverride(member.user_id)}
          activeOpacity={0.8}
        >
          <Text style={styles.actionBtnTextSec}>Forced Call</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.actionBtnPrimary}
          onPress={() => onAmbientAudio && onAmbientAudio(member.user_id)}
          activeOpacity={0.8}
        >
          <Text style={styles.actionBtnTextPri}>Listen Ambient</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const baseStyles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: Theme.borderRadius.md,
    padding: Theme.spacing.md,
    marginBottom: Theme.spacing.md,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    ...Theme.shadows.card,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#EFF6FF',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  avatarText: {
    ...Theme.typography.heading,
    color: Theme.colors.primary,
  },
  nameBlock: {
    flex: 1,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  name: {
    ...Theme.typography.heading,
    fontSize: 16,
    color: Theme.colors.textPrimary,
    marginRight: 8,
  },
  roleBadge: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: Theme.borderRadius.sm,
  },
  roleText: {
    ...Theme.typography.pill,
    fontSize: 9,
    color: Theme.colors.primary,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    marginRight: 6,
  },
  statusText: {
    ...Theme.typography.caption,
    color: Theme.colors.textSecondary,
    fontSize: 12,
  },
  batteryBlock: {
    alignItems: 'flex-end',
  },
  batteryText: {
    ...Theme.typography.heading,
    fontSize: 15,
    color: Theme.colors.textPrimary,
  },
  batteryLabel: {
    ...Theme.typography.caption,
    fontSize: 10,
    color: Theme.colors.textMuted,
  },
  telemetryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Theme.borderRadius.sm,
    marginTop: 10,
  },
  telemetryText: {
    ...Theme.typography.caption,
    color: Theme.colors.textSecondary,
    fontSize: 11,
  },
  actionsRow: {
    flexDirection: 'row',
    marginTop: 12,
    gap: 8,
  },
  actionBtnSecondary: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: Theme.borderRadius.sm,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: Theme.colors.border,
    alignItems: 'center',
  },
  actionBtnTextSec: {
    ...Theme.typography.caption,
    fontWeight: '700',
    color: Theme.colors.textPrimary,
  },
  actionBtnPrimary: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: Theme.borderRadius.sm,
    backgroundColor: Theme.colors.primary,
    alignItems: 'center',
  },
  actionBtnTextPri: {
    ...Theme.typography.caption,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
