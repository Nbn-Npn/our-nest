import React, { useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Animated,
  PanResponder,
  ScrollView,
  Image,
  Platform,
  useWindowDimensions,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { CircleMember, MotionState } from '../../types';
import { useAppTheme } from '../theme';

interface MapPeopleSheetProps {
  members: CircleMember[];
  currentUserId: string;
  userProfile: {
    name?: string;
    role?: string;
    avatar_url?: string;
    avatarColor?: string;
    initial?: string;
  };
  currentLocation?: {
    latitude: number;
    longitude: number;
    battery_percentage?: number;
    speed_mps?: number;
    motion_state?: MotionState;
  } | null;
  focusedMemberId?: string | null;
  sheetHeightAnim: Animated.Value;
  onExpandedChange?: (expanded: boolean) => void;
  onLocateMember: (member: CircleMember) => void;
  onOpenDetails: (member: CircleMember) => void;
}

const NAV_CLEARANCE = Platform.OS === 'ios' ? 96 : 88;
const PEEK_VISIBLE_CONTENT = 96; // Drag handle + top 1 member row cleanly peeking above floating nav bar
export const MAP_PEOPLE_PEEK_HEIGHT = NAV_CLEARANCE + PEEK_VISIBLE_CONTENT;
const PEEK_HEIGHT = MAP_PEOPLE_PEEK_HEIGHT;

function getBatteryColor(pct: number): string {
  if (pct <= 15) return '#EF4444';
  if (pct <= 30) return '#F59E0B';
  return '#10B981';
}

function getMemberSubtitle(m: CircleMember, isMe: boolean, currentLocation?: MapPeopleSheetProps['currentLocation']): string {
  const loc = isMe && currentLocation ? currentLocation : m.last_location;
  const speedMps = Number(loc?.speed_mps || 0);
  const mph = Math.round(speedMps * 2.23694);
  const motion = loc?.motion_state;

  let motionText = '';
  if (motion === MotionState.FLYING || mph > 85) motionText = `Flying · ${mph} mph`;
  else if (motion === MotionState.DRIVING || mph >= 12) motionText = `Driving · ${mph} mph`;
  else if (motion === MotionState.RUNNING) motionText = mph > 0 ? `Running · ${mph} mph` : 'Running';
  else if (motion === MotionState.WALKING || mph >= 2) motionText = mph > 0 ? `Walking · ${mph} mph` : 'Walking';

  const place = m.location_name && m.location_name !== 'Location pending' ? m.location_name : '';
  if (motionText && place) return `${motionText} · ${place}`;
  if (motionText) return motionText;
  if (place) return place;
  if (m.status_text) return m.status_text;
  return loc?.latitude ? 'Live location active' : 'Location pending';
}

export const MapPeopleSheet: React.FC<MapPeopleSheetProps> = React.memo(({
  members,
  currentUserId,
  userProfile,
  currentLocation,
  focusedMemberId,
  sheetHeightAnim,
  onExpandedChange,
  onLocateMember,
  onOpenDetails,
}) => {
  const { height: winH } = useWindowDimensions();
  const { isDark, colors } = useAppTheme();
  const [isExpanded, setIsExpanded] = useState(false);

  // Build deduplicated Nest people list (other members first, then yourself; focused member surfaced to top when peeking)
  const orderedMembers = useMemo(() => {
    const list: CircleMember[] = [];
    const seen = new Set<string>();

    const addIfNew = (m: CircleMember) => {
      if (!m?.user_id || seen.has(m.user_id)) return;
      seen.add(m.user_id);
      list.push(m);
    };

    const others = (members || []).filter(
      (m) => m.user_id !== currentUserId && m.user_id !== 'user-me' && m.name !== 'YOU'
    );
    const meFromMembers = (members || []).find(
      (m) => m.user_id === currentUserId || m.user_id === 'user-me' || m.name === 'YOU'
    );

    others.forEach(addIfNew);

    if (meFromMembers) {
      addIfNew({
        ...meFromMembers,
        name: userProfile.name || meFromMembers.name || 'You',
        avatar_url: userProfile.avatar_url || meFromMembers.avatar_url,
        avatar_initial: userProfile.initial || (userProfile.name || 'Y').charAt(0).toUpperCase(),
        color: userProfile.avatarColor || meFromMembers.color || '#2F5FD0',
        last_location: currentLocation
          ? {
              ...(meFromMembers.last_location || {}),
              device_id: currentUserId || meFromMembers.user_id,
              circle_id: meFromMembers.circle_id,
              timestamp_epoch_ms: Date.now(),
              latitude: currentLocation.latitude,
              longitude: currentLocation.longitude,
              altitude_meters: 0,
              horizontal_accuracy_meters: 10,
              speed_mps: currentLocation.speed_mps ?? 0,
              heading_degrees: 0,
              battery_percentage: currentLocation.battery_percentage ?? meFromMembers.last_location?.battery_percentage ?? 100,
              motion_state: currentLocation.motion_state ?? MotionState.STATIONARY,
              h3_res10_index: '',
            }
          : meFromMembers.last_location,
      });
    } else if (currentUserId) {
      addIfNew({
        user_id: currentUserId,
        circle_id: '',
        name: userProfile.name || 'You',
        email: '',
        phone_number: '',
        status: 'ONLINE',
        role: (userProfile.role as any) || 'PARENT',
        avatar_url: userProfile.avatar_url,
        avatar_initial: userProfile.initial || (userProfile.name || 'Y').charAt(0).toUpperCase(),
        color: userProfile.avatarColor || '#2F5FD0',
        location_name: currentLocation ? 'Your current location' : 'Location pending',
        last_location: currentLocation
          ? {
              device_id: currentUserId,
              circle_id: '',
              timestamp_epoch_ms: Date.now(),
              latitude: currentLocation.latitude,
              longitude: currentLocation.longitude,
              altitude_meters: 0,
              horizontal_accuracy_meters: 10,
              speed_mps: currentLocation.speed_mps ?? 0,
              heading_degrees: 0,
              battery_percentage: currentLocation.battery_percentage ?? 100,
              motion_state: currentLocation.motion_state ?? MotionState.STATIONARY,
              h3_res10_index: '',
            }
          : undefined,
      });
    }

    if (focusedMemberId) {
      const idx = list.findIndex((m) => m.user_id === focusedMemberId);
      if (idx > 0) {
        const [picked] = list.splice(idx, 1);
        list.unshift(picked);
      }
    }

    return list;
  }, [members, currentUserId, userProfile, currentLocation, focusedMemberId]);

  const expandedHeight = Math.min(
    Math.round(winH * 0.58),
    Math.max(PEEK_HEIGHT + 72, NAV_CLEARANCE + 52 + orderedMembers.length * 76 + 16)
  );
  const expandedRef = useRef(expandedHeight);
  expandedRef.current = expandedHeight;

  const sheetHeight = sheetHeightAnim;
  const currentHeightRef = useRef(PEEK_HEIGHT);

  const onExpandedChangeRef = useRef(onExpandedChange);
  onExpandedChangeRef.current = onExpandedChange;

  const animateTo = (expanded: boolean) => {
    const target = expanded ? expandedRef.current : PEEK_HEIGHT;
    currentHeightRef.current = target;
    setIsExpanded(expanded);
    onExpandedChangeRef.current?.(expanded);
    Animated.spring(sheetHeight, {
      toValue: target,
      useNativeDriver: false,
      tension: 70,
      friction: 11,
    }).start();
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, gs) => Math.abs(gs.dy) > 8 && Math.abs(gs.dy) > Math.abs(gs.dx),
      onPanResponderMove: (_, gs) => {
        const next = Math.max(
          PEEK_HEIGHT - 12,
          Math.min(expandedRef.current + 18, currentHeightRef.current - gs.dy)
        );
        sheetHeight.setValue(next);
      },
      onPanResponderRelease: (_, gs) => {
        const projected = currentHeightRef.current - gs.dy;
        const mid = (PEEK_HEIGHT + expandedRef.current) / 2;
        if (gs.vy < -0.35 || projected > mid) {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          animateTo(true);
        } else {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          animateTo(false);
        }
      },
    })
  ).current;

  if (orderedMembers.length === 0) return null;

  const renderMemberRow = (m: CircleMember, idx: number, isPeekTop: boolean) => {
    const isMe = m.user_id === currentUserId || m.user_id === 'user-me';
    const displayName = isMe ? `${m.name} (You)` : m.name;
    const initial = (m.avatar_initial || m.name?.charAt(0) || 'M').toUpperCase();
    const bg = m.color || '#2F5FD0';
    const battery = Math.max(
      1,
      Math.min(
        100,
        Math.round(
          (isMe ? currentLocation?.battery_percentage : undefined) ??
            m.last_location?.battery_percentage ??
            100
        )
      )
    );
    const subtitle = getMemberSubtitle(m, isMe, currentLocation);
    const isFocused = focusedMemberId === m.user_id;

    return (
      <TouchableOpacity
        key={m.user_id}
        style={[
          styles.memberRow,
          isDark && { backgroundColor: colors.card, borderColor: colors.border },
          isFocused && (isDark ? { backgroundColor: colors.primarySoft, borderColor: colors.primary } : styles.memberRowFocused),
          !isPeekTop && idx > 0 && styles.memberRowBorder,
        ]}
        activeOpacity={0.82}
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          onLocateMember(m);
          if (isExpanded) animateTo(false);
        }}
      >
        <View style={[styles.avatar, { backgroundColor: bg }]}>
          {m.avatar_url ? (
            <Image source={{ uri: m.avatar_url }} style={styles.avatarImg} resizeMode="cover" />
          ) : (
            <Text style={styles.avatarInitial}>{initial}</Text>
          )}
          <View style={[styles.batteryDot, { backgroundColor: getBatteryColor(battery) }]} />
        </View>

        <View style={styles.infoCol}>
          <View style={styles.nameLine}>
            <Text style={[styles.memberName, isDark && { color: colors.textPrimary }]} numberOfLines={1}>
              {displayName}
            </Text>
            <View style={[styles.batteryChip, isDark && { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
              <Text style={[styles.batteryText, { color: getBatteryColor(battery) }]}>{battery}%</Text>
            </View>
          </View>
          <Text style={[styles.memberSub, isDark && { color: colors.textMuted }]} numberOfLines={1}>
            {subtitle}
          </Text>
        </View>

        <TouchableOpacity
          style={[styles.detailsBtn, isDark && { backgroundColor: colors.primarySoft }]}
          activeOpacity={0.75}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          onPress={(e) => {
            e.stopPropagation();
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            onOpenDetails(m);
          }}
        >
          <Text style={[styles.detailsText, isDark && { color: colors.primary }]}>Details</Text>
          <Svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke={isDark ? colors.primary : '#2F5FD0'} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
            <Path d="M9 18l6-6-6-6" />
          </Svg>
        </TouchableOpacity>
      </TouchableOpacity>
    );
  };

  return (
    <Animated.View style={[styles.sheet, { height: sheetHeight }, isDark && { backgroundColor: colors.sheetBg, borderColor: colors.border }]}>
      <View {...panResponder.panHandlers} style={styles.handleArea}>
        <TouchableOpacity
          style={styles.handleTouch}
          activeOpacity={0.8}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            animateTo(!isExpanded);
          }}
        >
          <View style={[styles.handlePill, isDark && { backgroundColor: '#475569' }]} />
          <View style={styles.headerMetaRow}>
            <Text style={[styles.headerLabel, isDark && { color: colors.textMuted }]}>
              {isExpanded ? `Nest People (${orderedMembers.length})` : 'Nest People'}
            </Text>
            {orderedMembers.length > 1 && (
              <View style={[styles.countBadge, isDark && { backgroundColor: colors.surfaceAlt }]}>
                <Text style={[styles.countBadgeText, isDark && { color: colors.textSecondary }]}>
                  {isExpanded ? 'Hide' : `+${orderedMembers.length - 1} more`}
                </Text>
                <Svg
                  width={12}
                  height={12}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke={isDark ? colors.textSecondary : '#4A5372'}
                  strokeWidth={2.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <Path d={isExpanded ? 'M6 9l6 6 6-6' : 'M18 15l-6-6-6 6'} />
                </Svg>
              </View>
            )}
          </View>
        </TouchableOpacity>
      </View>

      {isExpanded ? (
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={{ paddingBottom: NAV_CLEARANCE + 12, paddingHorizontal: 14 }}
          showsVerticalScrollIndicator={false}
          nestedScrollEnabled
        >
          {orderedMembers.map((m, idx) => renderMemberRow(m, idx, false))}
        </ScrollView>
      ) : (
        <View style={styles.peekWrap}>
          {renderMemberRow(orderedMembers[0], 0, true)}
        </View>
      )}
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(255, 252, 246, 0.97)',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderTopWidth: 1,
    borderColor: 'rgba(23, 32, 58, 0.08)',
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.14,
    shadowRadius: 18,
    elevation: 9,
    zIndex: 35,
    overflow: 'hidden',
  },
  handleArea: {
    paddingTop: 8,
    paddingBottom: 4,
    paddingHorizontal: 18,
  },
  handleTouch: {
    alignItems: 'center',
  },
  handlePill: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#CBD5E1',
    marginBottom: 6,
  },
  headerMetaRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerLabel: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 11.5,
    color: '#64748B',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  countBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 10,
  },
  countBadgeText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11,
    color: '#4A5372',
  },
  peekWrap: {
    paddingHorizontal: 14,
  },
  scroll: {
    flex: 1,
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: 'rgba(23, 32, 58, 0.06)',
    marginBottom: 8,
  },
  memberRowFocused: {
    borderColor: 'rgba(47, 95, 208, 0.35)',
    backgroundColor: '#F5F8FF',
  },
  memberRowBorder: {
    marginTop: 2,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    position: 'relative',
  },
  avatarImg: {
    width: 44,
    height: 44,
  },
  avatarInitial: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 18,
    color: '#FFFFFF',
  },
  batteryDot: {
    position: 'absolute',
    right: 2,
    bottom: 2,
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  infoCol: {
    flex: 1,
    marginLeft: 11,
    marginRight: 8,
  },
  nameLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  memberName: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 15.5,
    color: '#17203A',
    maxWidth: '72%',
  },
  batteryChip: {
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  batteryText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 10.5,
  },
  memberSub: {
    fontFamily: 'Nunito-SemiBold',
    fontSize: 12,
    color: '#64748B',
    marginTop: 1,
  },
  detailsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#EFF6FF',
  },
  detailsText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 11.5,
    color: '#2F5FD0',
  },
});
