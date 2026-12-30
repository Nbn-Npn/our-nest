import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  StatusBar,
  Platform,
} from 'react-native';
import Svg, { Path, Circle, Rect } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { CircleMember } from '../../types';
import { TravelTrackingService, getLocalDayRange } from '../../core/TravelTrackingService';
import { useGuardian } from '../../context/GuardianContext';
import { ModalScrollView, useModalScrollFix } from '../components/ModalScrollView';
import { useThemedStyles, useAppTheme, adaptColorForDark } from '../theme';

interface DrivingReportModalProps {
  visible: boolean;
  member: CircleMember | null;
  trips?: any[];
  onClose: () => void;
}

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function parseTripTimestamp(t: any): number {
  if (!t) return 0;
  if (typeof t.createdAt?.toMillis === 'function') return t.createdAt.toMillis();
  const parsed = new Date(t.createdAt || t.startTime || 0).getTime();
  return Number.isFinite(parsed) ? parsed : 0;
}

function getTripMiles(t: any): number {
  if (typeof t.distanceMiles === 'number' && Number.isFinite(t.distanceMiles)) return t.distanceMiles;
  if (typeof t.distanceKm === 'number' && Number.isFinite(t.distanceKm)) return t.distanceKm * 0.621371;
  return 0;
}

function getTripTopMph(t: any): number {
  if (typeof t.topSpeedMph === 'number' && Number.isFinite(t.topSpeedMph)) return Math.round(t.topSpeedMph);
  if (typeof t.topSpeedKmh === 'number' && Number.isFinite(t.topSpeedKmh)) return Math.round(t.topSpeedKmh * 0.621371);
  return 0;
}

function getTripAvgMph(t: any): number {
  if (typeof t.avgSpeedMph === 'number' && Number.isFinite(t.avgSpeedMph)) return Math.round(t.avgSpeedMph);
  if (typeof t.avgSpeedKmh === 'number' && Number.isFinite(t.avgSpeedKmh)) return Math.round(t.avgSpeedKmh * 0.621371);
  return 0;
}

function computeTripSafetyScore(t: any): number {
  if (typeof t.safetyScore === 'number' && Number.isFinite(t.safetyScore)) {
    return Math.max(0, Math.min(100, Math.round(t.safetyScore)));
  }
  const br = Number(t.hardBraking || 0);
  const ac = Number(t.rapidAccel || 0);
  const sp = Number(t.highSpeed || 0);
  const ph = Number(t.phoneUsageMin || 0);
  const acc = Number(t.accidents || 0);
  return Math.max(0, Math.min(100, 100 - br * 6 - ac * 4 - sp * 7 - ph * 3 - acc * 25));
}

export const DrivingReportModal: React.FC<DrivingReportModalProps> = (props) => {
  const styles = useThemedStyles(baseStyles);
  const { isDark: __isDark } = useAppTheme();
  if (!props.visible) return null;
  return <DrivingReportModalInner {...props} />;
};

const DrivingReportModalInner: React.FC<DrivingReportModalProps> = ({
  visible,
  member,
  trips: externalTrips = [],
  onClose,
}) => {
  const styles = useThemedStyles(baseStyles);
  const { isDark: __isDark } = useAppTheme();
  const { modalShowTick, handleModalShow } = useModalScrollFix(visible);
  const { deviceId, userProfile } = useGuardian();
  const isMe =
    !member ||
    member.user_id === deviceId ||
    member.user_id === 'user-me' ||
    member.name === 'YOU' ||
    (Boolean(userProfile.name) && member.name === userProfile.name);
  const displayName = isMe ? (userProfile.name || 'YOU') : member?.name || 'Member';

  // Default to Weekly (rolling 7 days) and Today selected (index 6 in oldest->newest array)
  const [timeFilter, setTimeFilter] = useState<'Weekly' | 'Daily'>('Weekly');
  const [selectedDayIdx, setSelectedDayIdx] = useState<number>(6);

  // Deduplicated real trips across local TravelTrackingService and Firestore
  const allTrips = useMemo(() => {
    const localTrips = isMe ? TravelTrackingService.getInstance().getAllTrips() : [];
    const seen = new Set<string>();
    const merged: any[] = [];
    for (const t of [...localTrips, ...externalTrips]) {
      if (!t) continue;
      const key = t.id || `${t.startTime}-${t.distanceKm}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(t);
    }
    return merged.sort((a, b) => parseTripTimestamp(b) - parseTripTimestamp(a));
  }, [isMe, externalTrips]);

  // Rolling last 7 days (index 0 = 6 days ago, index 6 = Today)
  const last7Days = useMemo(() => {
    const arr = [];
    for (let i = 6; i >= 0; i--) {
      const { date, dateKey, dayStart, dayEnd } = getLocalDayRange(i);
      const dayTrips = allTrips.filter((t) => {
        const ts = parseTripTimestamp(t);
        return ts >= dayStart && ts < dayEnd;
      });
      const miles = dayTrips.reduce((s, t) => s + getTripMiles(t), 0);
      const topSpeed = dayTrips.reduce((m, t) => Math.max(m, getTripTopMph(t)), 0);
      const avgScore =
        dayTrips.length > 0
          ? Math.round(dayTrips.reduce((s, t) => s + computeTripSafetyScore(t), 0) / dayTrips.length)
          : 0;
      arr.push({
        dateKey,
        shortDay: i === 0 ? 'Today' : DAY_SHORT[date.getDay()],
        dateLabel: i === 0 ? 'Today' : i === 1 ? 'Yesterday' : `${MONTH_SHORT[date.getMonth()]} ${date.getDate()}`,
        trips: dayTrips,
        tripCount: dayTrips.length,
        miles: Number(miles.toFixed(1)),
        topSpeed,
        score: avgScore,
      });
    }
    return arr;
  }, [allTrips]);

  const selectedDayData = last7Days[selectedDayIdx] || last7Days[6];

  // Filter ALL metrics by Weekly (last 7 days) vs Daily (selected day)
  const activeTrips = useMemo(() => {
    if (timeFilter === 'Daily') return selectedDayData.trips;
    const { dayStart } = getLocalDayRange(6);
    const { dayEnd } = getLocalDayRange(0);
    return allTrips.filter((t) => {
      const ts = parseTripTimestamp(t);
      return ts >= dayStart && ts < dayEnd;
    });
  }, [timeFilter, selectedDayData, allTrips]);

  const hasTrips = activeTrips.length > 0;

  const totalMiles = activeTrips.reduce((s, t) => s + getTripMiles(t), 0);
  const totalTimeMin = activeTrips.reduce((s, t) => s + Number(t.durationMin || 0), 0);
  const totalDrives = activeTrips.length;
  const totalBraking = activeTrips.reduce((s, t) => s + Number(t.hardBraking || 0), 0);
  const totalAccel = activeTrips.reduce((s, t) => s + Number(t.rapidAccel || 0), 0);
  const totalHighSpeed = activeTrips.reduce((s, t) => s + Number(t.highSpeed || 0), 0);
  const totalPhoneMin = activeTrips.reduce((s, t) => s + Number(t.phoneUsageMin || 0), 0);
  const totalAccidents = activeTrips.reduce((s, t) => s + Number(t.accidents || 0), 0);
  const topRecordedSpeed = activeTrips.reduce((m, t) => Math.max(m, getTripTopMph(t)), 0);

  const avgSafetyScore = hasTrips
    ? Math.max(
        0,
        Math.min(
          100,
          Math.round(activeTrips.reduce((s, t) => s + computeTripSafetyScore(t), 0) / activeTrips.length)
        )
      )
    : 0;

  // 5 exact real-data safety pillars (0% when no drives recorded)
  const safeBrakingPct = hasTrips ? Math.max(0, Math.min(100, 100 - totalBraking * 8)) : 0;
  const smoothAccelPct = hasTrips ? Math.max(0, Math.min(100, 100 - totalAccel * 6)) : 0;
  const speedControlPct = hasTrips ? Math.max(0, Math.min(100, 100 - totalHighSpeed * 10)) : 0;
  const phoneFocusPct = hasTrips ? Math.max(0, Math.min(100, 100 - totalPhoneMin * 10)) : 0;
  const crashGuardPct = hasTrips ? Math.max(0, Math.min(100, 100 - totalAccidents * 50)) : 0;

  // Real speed distribution computed strictly from activeTrips
  let cityCount = 0;
  let arterialCount = 0;
  let highwayCount = 0;
  activeTrips.forEach((t) => {
    if (Array.isArray(t.routePoints) && t.routePoints.length > 0) {
      t.routePoints.forEach((pt: any) => {
        const mph = Number(pt?.speedMph || 0);
        if (mph < 25) cityCount += 1;
        else if (mph < 45) arterialCount += 1;
        else highwayCount += 1;
      });
    } else {
      const avg = getTripAvgMph(t);
      if (avg > 0) {
        if (avg < 25) cityCount += 1;
        else if (avg < 45) arterialCount += 1;
        else highwayCount += 1;
      }
    }
  });
  const totalSpeedPts = cityCount + arterialCount + highwayCount;
  const cityPct = totalSpeedPts > 0 ? Math.round((cityCount / totalSpeedPts) * 100) : 0;
  const arterialPct = totalSpeedPts > 0 ? Math.round((arterialCount / totalSpeedPts) * 100) : 0;
  const highwayPct = totalSpeedPts > 0 ? Math.max(0, 100 - cityPct - arterialPct) : 0;

  const displayDistance = hasTrips ? `${totalMiles.toFixed(1)} mi` : '0.0 mi';
  const displayTime =
    !hasTrips
      ? '0m'
      : totalTimeMin >= 60
      ? `${Math.floor(totalTimeMin / 60)}h ${totalTimeMin % 60}m`
      : `${totalTimeMin}m`;
  const displayTopSpeed = hasTrips && topRecordedSpeed > 0 ? `${topRecordedSpeed} mph` : '--';

  const statusBadge = !hasTrips
    ? { label: 'No Drives', bg: '#F1F5F9', color: '#64748B' }
    : avgSafetyScore >= 90
    ? { label: 'Safe Driver', bg: '#DCFCE7', color: '#059669' }
    : avgSafetyScore >= 75
    ? { label: 'Moderate', bg: '#FEF3C7', color: '#D97706' }
    : { label: 'Needs Care', bg: '#FEE2E2', color: '#DC2626' };

  const gaugeCircumference = 2 * Math.PI * 44;
  const gaugeStrokeColor = !hasTrips
    ? '#CBD5E1'
    : avgSafetyScore >= 90
    ? '#10B981'
    : avgSafetyScore >= 75
    ? '#F59E0B'
    : '#EF4444';

  const rangeSubtitle =
    timeFilter === 'Daily'
      ? `${selectedDayData.dateLabel} · ${selectedDayData.dateKey}`
      : 'Last 7 days';

  const pillars = [
    {
      key: 'braking',
      title: 'Safe Braking',
      pct: safeBrakingPct,
      accent: '#EF4444',
      bg: '#FEE2E2',
      sub: hasTrips ? `${totalBraking} hard braking event${totalBraking === 1 ? '' : 's'}` : 'No drives yet',
      icon: (
        <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#EF4444" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
          <Circle cx="12" cy="12" r="9" />
          <Circle cx="12" cy="12" r="3" />
          <Path d="M12 3v3M12 18v3" />
        </Svg>
      ),
    },
    {
      key: 'accel',
      title: 'Smooth Accel',
      pct: smoothAccelPct,
      accent: '#F59E0B',
      bg: '#FEF3C7',
      sub: hasTrips ? `${totalAccel} rapid accel event${totalAccel === 1 ? '' : 's'}` : 'No drives yet',
      icon: (
        <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#D97706" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />
        </Svg>
      ),
    },
    {
      key: 'speed',
      title: 'Speed Control',
      pct: speedControlPct,
      accent: '#7C3AED',
      bg: '#F3E8FF',
      sub: hasTrips
        ? `${totalHighSpeed} high-speed · Peak ${displayTopSpeed}`
        : 'No drives yet',
      icon: (
        <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#7C3AED" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M12 14l4-4" />
          <Path d="M3.34 19a10 10 0 1 1 17.32 0" />
        </Svg>
      ),
    },
    {
      key: 'phone',
      title: 'Phone Focus',
      pct: phoneFocusPct,
      accent: '#2F5FD0',
      bg: '#EFF6FF',
      sub: hasTrips ? `${totalPhoneMin} min screen use moving` : 'No drives yet',
      icon: (
        <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
          <Rect x="6" y="2" width="12" height="20" rx="2.5" />
          <Path d="M12 18h.01" />
        </Svg>
      ),
    },
    {
      key: 'crash',
      title: 'Crash / Accident Guard',
      pct: crashGuardPct,
      accent: '#DC2626',
      bg: '#FEE2E2',
      sub: hasTrips ? `${totalAccidents} impact alert${totalAccidents === 1 ? '' : 's'}` : 'No drives yet',
      icon: (
        <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#DC2626" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
          <Path d="M12 9v4M12 17h.01" />
        </Svg>
      ),
      fullWidth: true,
    },
  ];

  return (
    <Modal visible={true} animationType="slide" onShow={handleModalShow} onRequestClose={onClose}>
      <View style={styles.container}>
        <StatusBar barStyle={__isDark ? "light-content" : "dark-content"} backgroundColor={__isDark ? "#131C31" : "#FFFFFF"} />

        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.iconCircleBtn}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              onClose();
            }}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={__isDark ? '#F1F5F9' : '#17203A'} strokeWidth={2.4}>
              <Path d="M18 6L6 18M6 6l12 12" />
            </Svg>
          </TouchableOpacity>

          <View style={{ alignItems: 'center', flex: 1 }}>
            <Text style={styles.headerTitle}>Driving Telematics</Text>
            <Text style={styles.headerSub}>{displayName}'s real driving analytics</Text>
          </View>

          <View style={{ width: 38 }} />
        </View>

        <ModalScrollView
          refreshTrigger={modalShowTick}
          style={{ flex: 1 }}
          nestedScrollEnabled={true}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
        >
          {/* Weekly vs Daily Filter */}
          <View style={styles.segmentedContainer}>
            {(['Weekly', 'Daily'] as const).map((tab) => {
              const active = timeFilter === tab;
              return (
                <TouchableOpacity
                  key={tab}
                  style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    setTimeFilter(tab);
                  }}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                    {tab === 'Weekly' ? 'Last 7 Days' : `Daily (${selectedDayData.shortDay})`}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* 1. Hero Safety Score Gauge */}
          <View style={styles.card}>
            <View style={styles.heroRow}>
              <View style={styles.gaugeWrap}>
                <Svg width={104} height={104} viewBox="0 0 104 104">
                  <Circle cx={52} cy={52} r={44} stroke="#E2E8F0" strokeWidth={9} fill="none" />
                  <Circle
                    cx={52}
                    cy={52}
                    r={44}
                    stroke={gaugeStrokeColor}
                    strokeWidth={9}
                    strokeDasharray={`${hasTrips ? (avgSafetyScore / 100) * gaugeCircumference : 0} ${gaugeCircumference}`}
                    strokeLinecap="round"
                    fill="none"
                    transform="rotate(-90 52 52)"
                  />
                </Svg>
                <View style={styles.gaugeCenter}>
                  <Text style={styles.gaugeVal}>{hasTrips ? avgSafetyScore : '--'}</Text>
                  <Text style={styles.gaugeMax}>/ 100</Text>
                </View>
              </View>

              <View style={{ flex: 1, gap: 6 }}>
                <View style={[styles.statusPill, { backgroundColor: statusBadge.bg }]}>
                  <Text style={[styles.statusPillText, { color: statusBadge.color }]}>{statusBadge.label}</Text>
                </View>
                <Text style={styles.heroTitle}>
                  {hasTrips
                    ? `${totalDrives} Recorded Drive${totalDrives === 1 ? '' : 's'}`
                    : 'No Drives Recorded'}
                </Text>
                <Text style={styles.heroDesc}>
                  {hasTrips
                    ? `${rangeSubtitle} · Computed strictly from collected GPS and sensor data.`
                    : `${rangeSubtitle} · Drives record automatically once moving above 17 km/h.`}
                </Text>
              </View>
            </View>
          </View>

          {/* 2. Aggregate Stat Cards */}
          <View style={styles.statsGrid}>
            <View style={styles.statBox}>
              <View style={[styles.statIconWrap, { backgroundColor: adaptColorForDark('#EFF6FF', __isDark, 'input') }]}>
                <Svg width={17} height={17} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                  <Path d="M12 21s-7-5.5-7-11a7 7 0 1 1 14 0c0 5.5-7 11-7 11z" />
                  <Circle cx="12" cy="10" r="2.5" />
                </Svg>
              </View>
              <Text style={styles.statVal}>{displayDistance}</Text>
              <Text style={styles.statLbl}>Total Distance</Text>
            </View>

            <View style={styles.statBox}>
              <View style={[styles.statIconWrap, { backgroundColor: adaptColorForDark('#ECFDF5', __isDark, 'input') }]}>
                <Svg width={17} height={17} viewBox="0 0 24 24" fill="none" stroke="#059669" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                  <Circle cx="12" cy="12" r="9" />
                  <Path d="M12 7v5l3 2" />
                </Svg>
              </View>
              <Text style={styles.statVal}>{displayTime}</Text>
              <Text style={styles.statLbl}>Drive Time</Text>
            </View>

            <View style={styles.statBox}>
              <View style={[styles.statIconWrap, { backgroundColor: adaptColorForDark('#F3E8FF', __isDark, 'input') }]}>
                <Svg width={17} height={17} viewBox="0 0 24 24" fill="none" stroke="#7C3AED" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                  <Path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3H5c-.6 0-1.1.4-1.4.9l-1.5 2.8C2 10.9 2 11 2 11.2V16c0 .6.4 1 1 1h2" />
                  <Circle cx="7" cy="17" r="2" />
                  <Circle cx="17" cy="17" r="2" />
                </Svg>
              </View>
              <Text style={styles.statVal}>{totalDrives}</Text>
              <Text style={styles.statLbl}>Drives</Text>
            </View>

            <View style={styles.statBox}>
              <View style={[styles.statIconWrap, { backgroundColor: adaptColorForDark('#FEF3C7', __isDark, 'input') }]}>
                <Svg width={17} height={17} viewBox="0 0 24 24" fill="none" stroke="#D97706" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                  <Path d="M12 14l4-4" />
                  <Path d="M3.34 19a10 10 0 1 1 17.32 0" />
                </Svg>
              </View>
              <Text style={styles.statVal}>{displayTopSpeed}</Text>
              <Text style={styles.statLbl}>Peak Speed</Text>
            </View>
          </View>

          {/* 3. Five Exact Real-Data Safety Pillars */}
          <Text style={styles.sectionTitle}>Driving Safety Pillars</Text>
          <View style={styles.pillarsGrid}>
            {pillars.map((p) => (
              <View
                key={p.key}
                style={[styles.pillarCard, p.fullWidth && { width: '100%' }]}
              >
                <View style={styles.pillarTop}>
                  <View style={[styles.pillarIconCircle, { backgroundColor: p.bg }]}>
                    {p.icon}
                  </View>
                  <Text style={styles.pillarScore}>{hasTrips ? `${p.pct}%` : '--'}</Text>
                </View>
                <Text style={styles.pillarTitle}>{p.title}</Text>
                <View style={styles.pillarTrack}>
                  <View
                    style={[
                      styles.pillarFill,
                      { width: `${hasTrips ? p.pct : 0}%`, backgroundColor: p.accent },
                    ]}
                  />
                </View>
                <Text style={styles.pillarSub}>{p.sub}</Text>
              </View>
            ))}
          </View>

          {/* 4. Rolling Last 7 Days Bar Chart */}
          <View style={styles.card}>
            <View style={styles.cardHeaderRow}>
              <View>
                <Text style={styles.cardTitle}>Last 7 Days Safety Trend</Text>
                <Text style={styles.cardSub}>Tap a day to inspect or filter Daily view</Text>
              </View>
              <View style={styles.avgBadge}>
                <Text style={styles.avgBadgeText}>
                  Avg: {hasTrips ? avgSafetyScore : '--'}
                </Text>
              </View>
            </View>

            <View style={styles.barsContainer}>
              {last7Days.map((item, idx) => {
                const isSelected = idx === selectedDayIdx;
                const barH = item.tripCount > 0 ? Math.max(20, (item.score / 100) * 100) : 8;
                const barColor =
                  item.tripCount === 0
                    ? '#E2E8F0'
                    : item.score >= 90
                    ? '#10B981'
                    : item.score >= 75
                    ? '#F59E0B'
                    : '#EF4444';

                return (
                  <TouchableOpacity
                    key={item.dateKey}
                    style={styles.barCol}
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setSelectedDayIdx(idx);
                    }}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.barScoreLabel, isSelected && { color: '#2F5FD0' }]}>
                      {item.tripCount > 0 ? item.score : '—'}
                    </Text>
                    <View style={styles.barTrack}>
                      <View
                        style={[
                          styles.barPillar,
                          {
                            height: barH,
                            backgroundColor: isSelected && item.tripCount > 0 ? '#2F5FD0' : barColor,
                            borderWidth: isSelected ? 1.5 : 0,
                            borderColor: '#2F5FD0',
                          },
                        ]}
                      />
                    </View>
                    <Text style={[styles.barDayLabel, isSelected && styles.barDayLabelActive]}>
                      {item.shortDay === 'Today' ? 'Today' : item.shortDay}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={styles.snippetBox}>
              <Text style={styles.snippetTitle}>{selectedDayData.dateLabel} ({selectedDayData.dateKey})</Text>
              <View style={styles.snippetRow}>
                <Text style={styles.snippetItem}>{selectedDayData.tripCount} drive{selectedDayData.tripCount === 1 ? '' : 's'}</Text>
                <Text style={styles.snippetDot}>·</Text>
                <Text style={styles.snippetItem}>{selectedDayData.miles} mi</Text>
                <Text style={styles.snippetDot}>·</Text>
                <Text style={styles.snippetItem}>
                  Peak {selectedDayData.topSpeed > 0 ? `${selectedDayData.topSpeed} mph` : '--'}
                </Text>
              </View>
            </View>
          </View>

          {/* 5. Speed Range Distribution */}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Speed Range Distribution</Text>
            <Text style={styles.cardSub}>
              {totalSpeedPts > 0
                ? `Computed from ${totalSpeedPts} recorded GPS speed samples`
                : 'No speed samples recorded for this range yet'}
            </Text>

            <View style={styles.speedBar}>
              {totalSpeedPts > 0 ? (
                <>
                  {cityPct > 0 && <View style={[styles.speedSeg, { flex: cityPct, backgroundColor: '#10B981' }]} />}
                  {arterialPct > 0 && <View style={[styles.speedSeg, { flex: arterialPct, backgroundColor: '#2F5FD0' }]} />}
                  {highwayPct > 0 && <View style={[styles.speedSeg, { flex: highwayPct, backgroundColor: '#F59E0B' }]} />}
                </>
              ) : (
                <View style={[styles.speedSeg, { flex: 1, backgroundColor: '#E2E8F0' }]} />
              )}
            </View>

            <View style={styles.legendCol}>
              <View style={styles.legendRow}>
                <View style={[styles.legendDot, { backgroundColor: '#10B981' }]} />
                <Text style={styles.legendText}>City (0–25 mph)</Text>
                <Text style={styles.legendVal}>{cityPct}%</Text>
              </View>
              <View style={styles.legendRow}>
                <View style={[styles.legendDot, { backgroundColor: '#2F5FD0' }]} />
                <Text style={styles.legendText}>Arterial (25–45 mph)</Text>
                <Text style={styles.legendVal}>{arterialPct}%</Text>
              </View>
              <View style={styles.legendRow}>
                <View style={[styles.legendDot, { backgroundColor: '#F59E0B' }]} />
                <Text style={styles.legendText}>Highway (45+ mph)</Text>
                <Text style={styles.legendVal}>{highwayPct}%</Text>
              </View>
            </View>
          </View>

          {/* 6. Recent Recorded Drives */}
          <Text style={styles.sectionTitle}>Recorded Drives ({activeTrips.length})</Text>
          {activeTrips.length === 0 ? (
            <View style={styles.emptyCard}>
              <View style={styles.emptyIconCircle}>
                <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="#94A3B8" strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round">
                  <Path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3H5c-.6 0-1.1.4-1.4.9l-1.5 2.8C2 10.9 2 11 2 11.2V16c0 .6.4 1 1 1h2" />
                  <Circle cx="7" cy="17" r="2" />
                  <Circle cx="17" cy="17" r="2" />
                </Svg>
              </View>
              <Text style={styles.emptyTitle}>No drives in this period</Text>
              <Text style={styles.emptySub}>
                Completed trips with GPS tracking will appear here with exact duration, distance, speed, and safety flags.
              </Text>
            </View>
          ) : (
            activeTrips.map((t, idx) => {
              const ts = parseTripTimestamp(t);
              const dt = ts > 0 ? new Date(ts) : null;
              const dateText = dt
                ? `${MONTH_SHORT[dt.getMonth()]} ${dt.getDate()} · ${dt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
                : 'Recorded drive';
              const miles = getTripMiles(t).toFixed(1);
              const dur = Number(t.durationMin || 0);
              const top = getTripTopMph(t);
              const score = computeTripSafetyScore(t);
              const flags =
                Number(t.hardBraking || 0) +
                Number(t.rapidAccel || 0) +
                Number(t.highSpeed || 0) +
                Number(t.accidents || 0);

              return (
                <View key={t.id || `trip-${idx}`} style={styles.driveItemCard}>
                  <View style={styles.driveItemTop}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.driveItemTitle}>{t.title || 'Recorded Drive'}</Text>
                      <Text style={styles.driveItemSub}>{dateText}</Text>
                    </View>
                    <View
                      style={[
                        styles.driveScoreBadge,
                        {
                          backgroundColor:
                            score >= 90 ? '#DCFCE7' : score >= 75 ? '#FEF3C7' : '#FEE2E2',
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.driveScoreText,
                          {
                            color: score >= 90 ? '#059669' : score >= 75 ? '#D97706' : '#DC2626',
                          },
                        ]}
                      >
                        {score}/100
                      </Text>
                    </View>
                  </View>

                  <View style={styles.driveMetaRow}>
                    <Text style={styles.driveMetaChip}>{dur} min</Text>
                    <Text style={styles.driveMetaChip}>{miles} mi</Text>
                    <Text style={styles.driveMetaChip}>Peak {top > 0 ? `${top} mph` : '--'}</Text>
                    <Text
                      style={[
                        styles.driveMetaChip,
                        flags > 0 && { backgroundColor: '#FEE2E2', color: '#DC2626' },
                      ]}
                    >
                      {flags} flag{flags === 1 ? '' : 's'}
                    </Text>
                  </View>
                </View>
              );
            })
          )}
        </ModalScrollView>
      </View>
    </Modal>
  );
};

const baseStyles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F3F7FF' },
  header: {
    paddingTop: Platform.OS === 'ios' ? 52 : 14,
    paddingHorizontal: 18,
    paddingBottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  iconCircleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 19, color: '#17203A' },
  headerSub: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#64748B' },
  scrollContent: { padding: 16, paddingBottom: 56, gap: 14 },
  segmentedContainer: {
    flexDirection: 'row',
    backgroundColor: '#E2E8F0',
    borderRadius: 14,
    padding: 4,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 11,
    alignItems: 'center',
  },
  segmentBtnActive: {
    backgroundColor: '#FFFFFF',
    elevation: 2,
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
  },
  segmentText: { fontFamily: 'Nunito-Bold', fontSize: 13, color: '#64748B' },
  segmentTextActive: { fontFamily: 'Nunito-ExtraBold', color: '#17203A' },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    gap: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  cardTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 16.5, color: '#17203A' },
  cardSub: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#64748B' },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  gaugeWrap: { width: 104, height: 104, alignItems: 'center', justifyContent: 'center' },
  gaugeCenter: { position: 'absolute', alignItems: 'center' },
  gaugeVal: { fontFamily: 'Fredoka-Bold', fontSize: 28, color: '#17203A', lineHeight: 31 },
  gaugeMax: { fontFamily: 'Nunito-Bold', fontSize: 11, color: '#94A3B8' },
  statusPill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
  },
  statusPillText: { fontFamily: 'Nunito-ExtraBold', fontSize: 11.5 },
  heroTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 18, color: '#17203A' },
  heroDesc: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#64748B', lineHeight: 17 },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10 },
  statBox: {
    width: '48.5%',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    gap: 6,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  statIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statVal: { fontFamily: 'Fredoka-Bold', fontSize: 20, color: '#17203A' },
  statLbl: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#64748B' },
  sectionTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 16.5, color: '#17203A', marginTop: 2 },
  pillarsGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10 },
  pillarCard: {
    width: '48.5%',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 13,
    gap: 7,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  pillarTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  pillarIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillarScore: { fontFamily: 'Fredoka-Bold', fontSize: 17, color: '#17203A' },
  pillarTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 14.5, color: '#17203A' },
  pillarTrack: { height: 7, borderRadius: 4, backgroundColor: '#F1F5F9', overflow: 'hidden' },
  pillarFill: { height: '100%', borderRadius: 4 },
  pillarSub: { fontFamily: 'Nunito-Bold', fontSize: 11.5, color: '#64748B' },
  avgBadge: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
  },
  avgBadgeText: { fontFamily: 'Nunito-ExtraBold', fontSize: 12, color: '#2F5FD0' },
  barsContainer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    height: 142,
    paddingTop: 8,
  },
  barCol: { flex: 1, alignItems: 'center', gap: 5 },
  barScoreLabel: { fontFamily: 'Nunito-ExtraBold', fontSize: 11, color: '#64748B' },
  barTrack: { height: 100, justifyContent: 'flex-end', alignItems: 'center' },
  barPillar: { width: 22, borderRadius: 7 },
  barDayLabel: { fontFamily: 'Nunito-Bold', fontSize: 11, color: '#64748B' },
  barDayLabelActive: { fontFamily: 'Nunito-ExtraBold', color: '#2F5FD0' },
  snippetBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 2,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  snippetTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 13.5, color: '#17203A' },
  snippetRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  snippetItem: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#475569' },
  snippetDot: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#94A3B8' },
  speedBar: {
    flexDirection: 'row',
    height: 12,
    borderRadius: 6,
    overflow: 'hidden',
    backgroundColor: '#E2E8F0',
  },
  speedSeg: { height: '100%' },
  legendCol: { gap: 8 },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  legendText: { flex: 1, fontFamily: 'Nunito-Bold', fontSize: 12.5, color: '#475569' },
  legendVal: { fontFamily: 'Fredoka-SemiBold', fontSize: 13.5, color: '#17203A' },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  emptyIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 16, color: '#17203A' },
  emptySub: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12.5,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
  },
  driveItemCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    gap: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  driveItemTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  driveItemTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 15.5, color: '#17203A' },
  driveItemSub: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#64748B' },
  driveScoreBadge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10 },
  driveScoreText: { fontFamily: 'Nunito-ExtraBold', fontSize: 12 },
  driveMetaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  driveMetaChip: {
    backgroundColor: '#F1F5F9',
    color: '#334155',
    fontFamily: 'Nunito-Bold',
    fontSize: 11.5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 9,
    overflow: 'hidden',
  },
});
