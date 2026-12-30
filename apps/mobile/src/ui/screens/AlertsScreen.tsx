import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Linking,
} from 'react-native';
import Svg, { Path, Circle, Rect } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { Theme, useAppTheme, useThemedStyles, adaptColorForDark } from '../theme';
import { useGuardian } from '../../context/GuardianContext';
import { CloudAlert } from '../../core/firebase';
import { CircleMember } from '../../types';
import { useResponsiveLayout } from '../hooks/useResponsiveLayout';
import { ModalScrollView } from '../components/ModalScrollView';
import { useAppDialog } from '../components/AppDialog';

type AlertFilter = 'all' | 'emergency' | 'places' | 'driving' | 'battery';

const FILTER_OPTIONS: Array<{ key: AlertFilter; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'emergency', label: 'SOS & Danger' },
  { key: 'places', label: 'Places' },
  { key: 'driving', label: 'Driving' },
  { key: 'battery', label: 'Battery' },
];

interface AlertsScreenProps {
  isActive?: boolean;
  onOpenMemberChat?: (member: CircleMember) => void;
}

export const AlertsScreen: React.FC<AlertsScreenProps> = React.memo(({ isActive = true, onOpenMemberChat }) => {
  const { alerts, members, startMemberCall, joinRequests, respondToJoinRequest } = useGuardian();
  const { showDialog } = useAppDialog();
  const [busyReqId, setBusyReqId] = useState<string | null>(null);
  const { isLandscape, isWide, contentMaxWidth } = useResponsiveLayout();
  const { isDark, colors: themeColors } = useAppTheme();
  const styles = useThemedStyles(baseStyles);
  const [activeFilter, setActiveFilter] = useState<AlertFilter>('all');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');

  const handleJoinDecision = async (requesterId: string, name: string, decision: 'APPROVE' | 'DECLINE') => {
    setBusyReqId(requesterId);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    try {
      const res = await respondToJoinRequest(requesterId, decision);
      if (res.alreadyDecided) {
        showDialog({
          title: 'Already Handled',
          message: `${res.decidedByName || 'Another member'} already ${res.status === 'APPROVED' ? 'accepted' : 'declined'} ${name}.`,
          type: 'info',
        });
      } else {
        showDialog({
          title: decision === 'APPROVE' ? 'Member Accepted' : 'Request Declined',
          message:
            decision === 'APPROVE'
              ? `${name} has joined your Nest!`
              : `Declined ${name}'s request to join.`,
          type: decision === 'APPROVE' ? 'success' : 'info',
        });
      }
    } catch (err: any) {
      showDialog({
        title: 'Could Not Respond',
        message: err?.message || 'Please check your connection and try again.',
        type: 'danger',
      });
    } finally {
      setBusyReqId(null);
    }
  };

  const renderIcon = (type: CloudAlert['type'], strokeColor: string) => {
    switch (type) {
      case 'airplane':
        return (
          <Svg
            width={24}
            height={24}
            viewBox="0 0 24 24"
            fill="none"
            stroke={strokeColor}
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <Path d="M2 14l8-3V5.5a2 2 0 0 1 4 0V11l8 3v2l-8-1.5V19l2 1.5V22l-4-1-4 1v-1.5l2-1.5v-4.5L2 16z" />
          </Svg>
        );
      case 'route':
        return (
          <Svg
            width={24}
            height={24}
            viewBox="0 0 24 24"
            fill="none"
            stroke={strokeColor}
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <Circle cx={6} cy={18} r={2.5} />
            <Circle cx={18} cy={6} r={2.5} />
            <Path d="M8.5 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.5" />
          </Svg>
        );
      case 'arrival':
        return (
          <Svg
            width={24}
            height={24}
            viewBox="0 0 24 24"
            fill="none"
            stroke={strokeColor}
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <Path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z" />
            <Path d="m9 10 2 2 4-4" />
          </Svg>
        );
      case 'departure':
        return (
          <Svg
            width={24}
            height={24}
            viewBox="0 0 24 24"
            fill="none"
            stroke={strokeColor}
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <Path d="M12 21s-7-6.2-7-11a7 7 0 1 1 14 0c0 4.8-7 11-7 11z" />
            <Path d="M8 10h8M12 6l4 4-4 4" />
          </Svg>
        );
      case 'battery':
        return (
          <Svg
            width={24}
            height={24}
            viewBox="0 0 24 24"
            fill="none"
            stroke={strokeColor}
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <Rect x="2" y="7" width="16" height="10" rx="2" ry="2" />
            <Path d="M22 11v2" />
            <Path d="M6 10v4" stroke="#EF4444" strokeWidth={2.5} />
          </Svg>
        );
      case 'sos':
        return (
          <Svg
            width={24}
            height={24}
            viewBox="0 0 24 24"
            fill="none"
            stroke={strokeColor}
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <Path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
            <Path d="M12 8v4M12 16h.01" strokeWidth={2.6} />
          </Svg>
        );
      case 'danger':
        return (
          <Svg
            width={24}
            height={24}
            viewBox="0 0 24 24"
            fill="none"
            stroke={strokeColor}
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <Path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
            <Path d="M12 9v4M12 17h.01" strokeWidth={2.6} />
          </Svg>
        );
      case 'join_request':
        return (
          <Svg
            width={24}
            height={24}
            viewBox="0 0 24 24"
            fill="none"
            stroke={strokeColor}
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <Path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
            <Circle cx="9" cy="7" r="4" />
            <Path d="M19 8v6M22 11h-6" />
          </Svg>
        );
      case 'weather':
      default:
        return (
          <Svg
            width={24}
            height={24}
            viewBox="0 0 24 24"
            fill="none"
            stroke={strokeColor}
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <Path d="M17 17a4 4 0 0 0 .5-8A6 6 0 0 0 6 10.5 3.5 3.5 0 0 0 7 17" />
            <Path d="m12 11-2 4h4l-2 4" />
          </Svg>
        );
    }
  };

  const formatAlertTime = (timestamp?: number, fallbackTime?: string): string => {
    if (fallbackTime) return fallbackTime;
    if (!timestamp) return 'Just now';
    const d = new Date(timestamp);
    let hours = d.getHours();
    const minutes = d.getMinutes().toString().padStart(2, '0');
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12;
    hours = hours ? hours : 12;
    return `${hours}:${minutes} ${ampm}`;
  };

  const handleAction = (item: CloudAlert) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const targetMember = members.find(
      (m) =>
        (item.userId && m.user_id === item.userId) ||
        (item.userName && m.name.toLowerCase() === item.userName.toLowerCase())
    );
    const phone = targetMember?.phone_number?.trim();

    if (item.type === 'sos') {
      Linking.openURL('tel:911');
    } else if (item.actionLabel?.toLowerCase().includes('call')) {
      if (targetMember) {
        startMemberCall(targetMember).catch(() => {
          if (phone) Linking.openURL(`tel:${phone}`);
        });
      } else if (phone) {
        Linking.openURL(`tel:${phone}`);
      }
    } else if (targetMember && onOpenMemberChat) {
      onOpenMemberChat(targetMember);
    } else if (phone) {
      Linking.openURL(`tel:${phone}`).catch(() => {});
    }
  };

  const renderAlertCard = (item: CloudAlert) => {
    const iconBg = item.iconBg || (
      item.type === 'sos' ? '#FEE2E2' :
      item.type === 'battery' ? '#FEF3C7' :
      item.type === 'arrival' ? '#DDF1EE' :
      item.type === 'departure' ? '#FEE2E2' :
      item.type === 'route' ? '#E3EBFC' :
      '#FFF0C2'
    );
    const iconStroke = item.iconStroke || (
      item.type === 'sos' ? '#EF4444' :
      item.type === 'battery' ? '#D97706' :
      item.type === 'arrival' ? '#0F7F72' :
      item.type === 'departure' ? '#DC2626' :
      item.type === 'route' ? '#2F5FD0' :
      isDark ? '#F1F5F9' : '#17203A'
    );

    return (
      <View key={item.id} style={[styles.card, isWide && { width: '48.8%' }]}>
        <View style={styles.cardHeaderRow}>
          <View style={[styles.iconCircle, { backgroundColor: adaptColorForDark(iconBg, isDark, 'input') }]}>
            {renderIcon(item.type, iconStroke)}
          </View>

          <View style={styles.cardContent}>
            <Text style={styles.cardTitle}>{item.title}</Text>
            <Text style={styles.cardSubtitle}>{item.subtitle}</Text>
          </View>

          <View style={styles.cardMetaRight}>
            <Text style={styles.cardTime}>
              {formatAlertTime(getAlertTimestamp(item), item.time)}
            </Text>
          </View>
        </View>

        {item.actionLabel && (
          <TouchableOpacity
            style={[
              styles.actionButton,
              item.type === 'sos' && { backgroundColor: '#EF4444' },
            ]}
            onPress={() => handleAction(item)}
            activeOpacity={0.85}
          >
            <Text style={styles.actionButtonText}>{item.actionLabel}</Text>
          </TouchableOpacity>
        )}
      </View>
    );
  };

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

  const getAlertTimestamp = (a: CloudAlert): number => {
    if (typeof a.timestamp === 'number' && Number.isFinite(a.timestamp)) return a.timestamp;
    const rawCreated = (a as any).createdAt;
    if (rawCreated) {
      if (typeof rawCreated?.toMillis === 'function') return rawCreated.toMillis();
      const parsed = new Date(rawCreated).getTime();
      if (Number.isFinite(parsed)) return parsed;
    }
    return Date.now();
  };

  const filteredAlerts = useMemo(() => {
    const list = alerts.filter((a) => {
      if (activeFilter === 'all') return true;
      if (activeFilter === 'emergency') return a.type === 'sos' || a.type === 'danger' || a.type === 'airplane';
      if (activeFilter === 'places') return a.type === 'arrival' || a.type === 'departure' || a.type === 'route';
      if (activeFilter === 'driving') return a.type === 'driving';
      if (activeFilter === 'battery') return a.type === 'battery';
      return true;
    });
    return [...list].sort((a, b) =>
      sortOrder === 'newest'
        ? getAlertTimestamp(b) - getAlertTimestamp(a)
        : getAlertTimestamp(a) - getAlertTimestamp(b)
    );
  }, [alerts, activeFilter, sortOrder]);

  const todayAlerts = filteredAlerts.filter((a) => getAlertTimestamp(a) >= startOfToday);
  const earlierAlerts = filteredAlerts.filter((a) => getAlertTimestamp(a) < startOfToday);

  return (
    <View style={[styles.container, isDark && { backgroundColor: themeColors.background }]}>
      <ModalScrollView
        refreshTrigger={isActive}
        contentContainerStyle={[
          styles.scrollContent,
          {
            maxWidth: Math.min(contentMaxWidth, 960),
            width: '100%',
            alignSelf: 'center',
            paddingTop: isLandscape ? 92 : 124,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Header + Sort Toggle */}
        <View style={styles.header}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.title, isDark && { color: themeColors.textPrimary }]}>Alerts</Text>
              <Text style={[styles.subtitle, isDark && { color: themeColors.textMuted }]} numberOfLines={2}>Permanent safety log for your nest.</Text>
            </View>
            <TouchableOpacity
              style={[styles.sortBtn, { flexShrink: 0 }, isDark && { backgroundColor: themeColors.card, borderColor: themeColors.border }]}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                setSortOrder((prev) => (prev === 'newest' ? 'oldest' : 'newest'));
              }}
              activeOpacity={0.75}
            >
              <Svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round">
                <Path d="M3 6h18M7 12h10M10 18h4" />
              </Svg>
              <Text style={styles.sortBtnText}>{sortOrder === 'newest' ? 'Newest' : 'Oldest'}</Text>
            </TouchableOpacity>
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
            {FILTER_OPTIONS.map((f) => {
              const active = activeFilter === f.key;
              return (
                <TouchableOpacity
                  key={f.key}
                  style={[styles.filterChip, active && styles.filterChipActive]}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    setActiveFilter(f.key);
                  }}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                    {f.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {/* Pending Join Requests (Accept / Decline by ANY Nest member) */}
        {joinRequests.length > 0 && (
          <View
            style={{
              backgroundColor: adaptColorForDark('#EFF6FF', isDark, 'bg'),
              borderRadius: 20,
              padding: 14,
              gap: 10,
              borderWidth: 1.5,
              borderColor: isDark ? '#3B82F6' : '#93C5FD',
              marginBottom: 12,
            }}
          >
            <Text style={{ fontFamily: 'Fredoka-Bold', fontSize: 16, color: isDark ? '#93C5FD' : '#1E3A8A' }}>
              Pending Join Requests ({joinRequests.length})
            </Text>
            {joinRequests.map((req) => (
              <View
                key={req.id}
                style={{
                  backgroundColor: isDark ? themeColors.card : '#FFFFFF',
                  borderRadius: 16,
                  padding: 12,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 10,
                  shadowColor: '#17203A',
                  shadowOffset: { width: 0, height: 2 },
                  shadowOpacity: 0.06,
                  shadowRadius: 6,
                  elevation: 2,
                }}
              >
                <View
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 20,
                    backgroundColor: req.avatarColor || '#2F5FD0',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text style={{ color: '#FFFFFF', fontFamily: 'Fredoka-Bold', fontSize: 16 }}>
                    {req.avatarInitial || 'M'}
                  </Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: 'Fredoka-SemiBold', fontSize: 15, color: isDark ? themeColors.textPrimary : '#17203A' }}>
                    {req.requesterName}
                  </Text>
                  <Text style={{ fontFamily: 'Nunito-Bold', fontSize: 12, color: isDark ? themeColors.textMuted : '#64748B' }}>
                    {req.requesterRole} wants to join {req.circleName}
                  </Text>
                </View>
                <TouchableOpacity
                  disabled={busyReqId === req.requesterId}
                  style={{
                    backgroundColor: adaptColorForDark('#FEE2E2', isDark, 'input'),
                    paddingHorizontal: 11,
                    paddingVertical: 8,
                    borderRadius: 11,
                  }}
                  onPress={() => handleJoinDecision(req.requesterId, req.requesterName, 'DECLINE')}
                >
                  <Text style={{ fontFamily: 'Nunito-ExtraBold', fontSize: 12, color: isDark ? '#FCA5A5' : '#DC2626' }}>
                    Decline
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  disabled={busyReqId === req.requesterId}
                  style={{
                    backgroundColor: '#059669',
                    paddingHorizontal: 13,
                    paddingVertical: 8,
                    borderRadius: 11,
                  }}
                  onPress={() => handleJoinDecision(req.requesterId, req.requesterName, 'APPROVE')}
                >
                  <Text style={{ fontFamily: 'Nunito-ExtraBold', fontSize: 12, color: '#FFFFFF' }}>
                    Accept
                  </Text>
                </TouchableOpacity>
              </View>
            ))}
          </View>
        )}

        {/* Empty State */}
        {filteredAlerts.length === 0 ? (
          <View style={styles.emptyCard}>
            <View style={styles.emptyIconCircle}>
              <Svg width={36} height={36} viewBox="0 0 24 24" fill="none" stroke="#10B981" strokeWidth={2.4}>
                <Path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                <Path d="m9 12 2 2 4-4" strokeLinecap="round" strokeLinejoin="round" />
              </Svg>
            </View>
            <Text style={styles.emptyTitle}>{alerts.length === 0 ? 'All is Peaceful' : 'No Matching Alerts'}</Text>
            <Text style={styles.emptySubtitle}>
              {alerts.length === 0
                ? 'Everyone in your Nest is safe and accounted for. New safety alerts, danger zone warnings, and arrivals will appear here and are kept permanently.'
                : 'Try switching the filter chip above to view other alert types.'}
            </Text>
          </View>
        ) : (
          <>
            {/* Today Section */}
            {todayAlerts.length > 0 && (
              <>
                <Text style={styles.sectionHeader}>Today</Text>
                <View style={[styles.cardsGroup, isWide && { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' }]}>
                  {todayAlerts.map(renderAlertCard)}
                </View>
              </>
            )}

            {/* Earlier Section */}
            {earlierAlerts.length > 0 && (
              <>
                <Text style={[styles.sectionHeader, styles.yesterdayHeader]}>
                  Earlier
                </Text>
                <View style={[styles.cardsGroup, isWide && { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' }]}>
                  {earlierAlerts.map(renderAlertCard)}
                </View>
              </>
            )}
          </>
        )}
      </ModalScrollView>
    </View>
  );
});

const baseStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F3F7FF',
  },
  scrollContent: {
    paddingTop: 124, // Accommodates floating TopNavBar
    paddingHorizontal: 24,
    paddingBottom: 110, // Accommodates floating BottomNavBar
  },
  header: {
    marginBottom: 20,
    paddingHorizontal: 4,
  },
  title: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 34,
    lineHeight: 38,
    color: '#17203A',
  },
  subtitle: {
    fontFamily: 'Nunito-Bold',
    fontSize: 15,
    lineHeight: 21,
    color: '#4A5372',
    marginTop: 6,
  },
  sortBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#DCE6FA',
  },
  sortBtnText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12,
    color: '#2F5FD0',
  },
  filterRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 12,
    paddingBottom: 2,
  },
  filterChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  filterChipActive: {
    backgroundColor: '#2F5FD0',
    borderColor: '#2F5FD0',
  },
  filterChipText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12,
    color: '#475569',
  },
  filterChipTextActive: {
    color: '#FFFFFF',
  },
  sectionHeader: {
    fontFamily: 'Fredoka-Medium',
    fontSize: 16,
    color: '#4A5372',
    paddingHorizontal: 8,
    marginBottom: 10,
  },
  yesterdayHeader: {
    marginTop: 22,
  },
  cardsGroup: {
    gap: 12,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 16,
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  iconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  cardContent: {
    flex: 1,
    marginLeft: 14,
    justifyContent: 'center',
  },
  cardTitle: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 18,
    lineHeight: 22,
    color: '#17203A',
  },
  cardSubtitle: {
    fontFamily: 'Nunito-Bold',
    fontSize: 14.5,
    lineHeight: 19.5,
    color: '#4A5372',
    marginTop: 2,
  },
  cardTime: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 13.5,
    color: '#4A5372',
    paddingTop: 2,
  },
  cardMetaRight: {
    alignItems: 'flex-end',
    marginLeft: 8,
    gap: 8,
  },
  dismissBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 28,
    alignItems: 'center',
    marginTop: 20,
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 2,
  },
  emptyIconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#ECFDF5',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  emptyTitle: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 22,
    color: '#17203A',
    marginBottom: 8,
  },
  emptySubtitle: {
    fontFamily: 'Nunito-Medium',
    fontSize: 14.5,
    lineHeight: 22,
    color: '#64748B',
    textAlign: 'center',
  },
  actionButton: {
    alignSelf: 'flex-start',
    marginLeft: 62, // 48px icon + 14px gap = perfectly aligned under text
    marginTop: 12,
    height: 44,
    paddingHorizontal: 20,
    borderRadius: 22,
    backgroundColor: '#2F5FD0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  actionButtonText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 15,
    color: '#FFFFFF',
  },
});
