import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  StatusBar,
  Dimensions,
  Platform,
} from 'react-native';
import Svg, { Path, Circle, Rect, Line } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { CircleMember } from '../../types';
import { TravelTrackingService } from '../../core/TravelTrackingService';
import { useGuardian } from '../../context/GuardianContext';

interface DrivingReportModalProps {
  visible: boolean;
  member: CircleMember | null;
  trips?: any[];
  onClose: () => void;
}

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const DrivingReportModal: React.FC<DrivingReportModalProps> = (props) => {
  if (!props.visible) return null;
  return <DrivingReportModalInner {...props} />;
};

const DrivingReportModalInner: React.FC<DrivingReportModalProps> = ({
  visible,
  member,
  trips: externalTrips = [],
  onClose,
}) => {
  const { deviceId, userProfile } = useGuardian();
  const isMe =
    !member ||
    member.user_id === deviceId ||
    member.user_id === 'user-me' ||
    member.name === 'YOU' ||
    (Boolean(userProfile.name) && member.name === userProfile.name);
  const displayName = isMe ? (userProfile.name || 'YOU') : member?.name || 'Member';

  const [timeFilter, setTimeFilter] = useState<'Weekly' | 'Daily'>('Weekly');
  const [selectedDay, setSelectedDay] = useState<number>(new Date().getDay());

  const localTrips = isMe ? TravelTrackingService.getInstance().getAllTrips() : [];
  const completedTrips = [...externalTrips, ...localTrips].reduce((acc: any[], t: any) => {
    if (!t) return acc;
    if (t.id && acc.some((x) => x.id === t.id)) return acc;
    acc.push(t);
    return acc;
  }, []);
  const hasTrips = completedTrips.length > 0;

  const totalRecordedMiles = completedTrips.reduce(
    (acc, t) => acc + (t.distanceMiles || (t.distanceKm ? t.distanceKm * 0.621371 : 0) || 0),
    0
  );
  const totalRecordedTimeMin = completedTrips.reduce((acc, t) => acc + (t.durationMin || 0), 0);
  const totalRecordedTrips = completedTrips.length;
  const totalRecordedPhone = completedTrips.reduce((acc, t) => acc + (t.phoneUsageMin || 0), 0);
  const totalRecordedBraking = completedTrips.reduce((acc, t) => acc + (t.hardBraking || 0), 0);
  const totalRecordedAccel = completedTrips.reduce((acc, t) => acc + (t.rapidAccel || 0), 0);
  const topRecordedSpeed = completedTrips.reduce(
    (max, t) => Math.max(max, t.topSpeedMph || (t.topSpeedKmh ? Math.round(t.topSpeedKmh * 0.621371) : 0)),
    0
  );

  const displayDistance = hasTrips ? `${totalRecordedMiles.toFixed(1)} mi` : '0.0 mi';
  const displayTrips = `${totalRecordedTrips}`;
  const displayTime = hasTrips
    ? `${Math.floor(totalRecordedTimeMin / 60)}h ${totalRecordedTimeMin % 60}m`
    : '0m';
  const displayTopSpeed = hasTrips && topRecordedSpeed > 0 ? `${topRecordedSpeed} mph` : '--';

  // Average safety score & dynamic pillars from real trips only
  const avgSafetyScore = hasTrips
    ? Math.round(completedTrips.reduce((acc, t) => acc + (t.safetyScore || 90), 0) / completedTrips.length)
    : 0;

  const smoothnessPct = hasTrips
    ? Math.max(40, Math.min(100, 100 - totalRecordedAccel * 4 - totalRecordedBraking * 4))
    : 0;
  const noPhonePct = hasTrips
    ? Math.max(40, Math.min(100, 100 - totalRecordedPhone * 8))
    : 0;
  const speedDisciplinePct = hasTrips
    ? Math.max(40, Math.min(100, topRecordedSpeed > 65 ? 82 : topRecordedSpeed > 55 ? 90 : 97))
    : 0;
  const safeBrakingPct = hasTrips
    ? Math.max(40, Math.min(100, 100 - totalRecordedBraking * 6))
    : 0;

  // Build real 7-day breakdown from recorded trips
  const now = new Date();
  const weekStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay(), 0, 0, 0).getTime();
  const weekScores = DAY_LABELS.map((day, idx) => {
    const start = weekStart + idx * 86400000;
    const end = start + 86400000;
    const dayTrips = completedTrips.filter((t) => {
      const ts = t.createdAt?.toMillis
        ? t.createdAt.toMillis()
        : new Date(t.createdAt || t.startTime || 0).getTime();
      return ts >= start && ts < end;
    });
    const score =
      dayTrips.length > 0
        ? Math.round(dayTrips.reduce((a, t) => a + (t.safetyScore || 90), 0) / dayTrips.length)
        : 0;
    const miles = Number(
      dayTrips
        .reduce((a, t) => a + (t.distanceMiles || (t.distanceKm ? t.distanceKm * 0.621371 : 0) || 0), 0)
        .toFixed(1)
    );
    const speed = dayTrips.reduce(
      (m, t) => Math.max(m, t.topSpeedMph || (t.topSpeedKmh ? Math.round(t.topSpeedKmh * 0.621371) : 0)),
      0
    );
    return { day, score, trips: dayTrips.length, miles, speed };
  });

  // Compute real speed distribution from recorded trip routePoints (if any)
  let cityCount = 0;
  let arterialCount = 0;
  let highwayCount = 0;
  completedTrips.forEach((t) => {
    if (Array.isArray(t.routePoints)) {
      t.routePoints.forEach((pt: any) => {
        const mph = Number(pt?.speedMph || 0);
        if (mph < 25) cityCount += 1;
        else if (mph < 45) arterialCount += 1;
        else highwayCount += 1;
      });
    } else if (t.avgSpeedMph || t.avgSpeedKmh) {
      const mph = t.avgSpeedMph || Math.round(t.avgSpeedKmh * 0.621371);
      if (mph < 25) cityCount += 1;
      else if (mph < 45) arterialCount += 1;
      else highwayCount += 1;
    }
  });
  const totalSpeedPts = cityCount + arterialCount + highwayCount;
  const cityPct = totalSpeedPts > 0 ? Math.round((cityCount / totalSpeedPts) * 100) : 0;
  const arterialPct = totalSpeedPts > 0 ? Math.round((arterialCount / totalSpeedPts) * 100) : 0;
  const highwayPct = totalSpeedPts > 0 ? Math.max(0, 100 - cityPct - arterialPct) : 0;

  const selectedDayData = weekScores[selectedDay] || weekScores[new Date().getDay()];

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent={true}>
      <View style={styles.container}>
        <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" translucent={true} />

        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.closeBtn}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              onClose();
            }}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="#1E293B" strokeWidth={2.4}>
              <Path d="M18 6L6 18M6 6l12 12" />
            </Svg>
          </TouchableOpacity>

          <View style={{ alignItems: 'center' }}>
            <Text style={styles.headerTitle}>Driving Telematics</Text>
            <Text style={styles.headerSub}>{displayName}'s Driving Analytics</Text>
          </View>

          <View style={{ width: 32 }} />
        </View>

        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* Time Filter Pills */}
          <View style={styles.segmentedContainer}>
            <TouchableOpacity
              style={[styles.segmentBtn, timeFilter === 'Weekly' && styles.segmentBtnActive]}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setTimeFilter('Weekly');
              }}
              activeOpacity={0.8}
            >
              <Text style={[styles.segmentText, timeFilter === 'Weekly' && styles.segmentTextActive]}>
                Weekly Summary
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.segmentBtn, timeFilter === 'Daily' && styles.segmentBtnActive]}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setTimeFilter('Daily');
              }}
              activeOpacity={0.8}
            >
              <Text style={[styles.segmentText, timeFilter === 'Daily' && styles.segmentTextActive]}>
                Daily Insights
              </Text>
            </TouchableOpacity>
          </View>

          {/* 1. HERO INFOGRAPHIC: SAFETY SCORE CIRCLE */}
          <View style={styles.heroInfographicCard}>
            <View style={styles.heroScoreRow}>
              {/* Circular Gauge Svg */}
              <View style={styles.circleGaugeWrap}>
                <Svg width={110} height={110} viewBox="0 0 110 110">
                  <Circle
                    cx={55}
                    cy={55}
                    r={45}
                    stroke="#E2E8F0"
                    strokeWidth={10}
                    fill="none"
                  />
                  <Circle
                    cx={55}
                    cy={55}
                    r={45}
                    stroke="#2563EB"
                    strokeWidth={10}
                    strokeDasharray={`${(avgSafetyScore / 100) * 282} 282`}
                    strokeLinecap="round"
                    fill="none"
                    transform="rotate(-90 55 55)"
                  />
                </Svg>
                <View style={styles.circleGaugeCenter}>
                  <Text style={styles.circleScoreVal}>{hasTrips ? avgSafetyScore : '--'}</Text>
                  <Text style={styles.circleScoreMax}>/ 100</Text>
                </View>
              </View>

              {/* Title & Rank */}
              <View style={styles.heroTextCol}>
                <View style={styles.rankPill}>
                  <Text style={styles.rankPillEmoji}>{hasTrips ? '🏆' : '🧭'}</Text>
                  <Text style={styles.rankPillText}>
                    {!hasTrips
                      ? 'Waiting for Drives'
                      : avgSafetyScore >= 90
                      ? 'Elite Safe Driver'
                      : avgSafetyScore >= 80
                      ? 'Safe Driver'
                      : 'Needs Attention'}
                  </Text>
                </View>
                <Text style={styles.heroTitle}>
                  {hasTrips ? `${totalRecordedTrips} Recorded Drive${totalRecordedTrips === 1 ? '' : 's'}` : 'No Drives Recorded Yet'}
                </Text>
                <Text style={styles.heroDesc}>
                  {hasTrips
                    ? `Live analytics computed from ${totalRecordedTrips} completed drive${totalRecordedTrips === 1 ? '' : 's'}.`
                    : 'Keep Location set to Always Allow. Drives start automatically once moving above 12 km/h.'}
                </Text>
              </View>
            </View>

            {/* Eco Efficiency Strip */}
            <View style={styles.ecoStrip}>
              <Text style={{ fontSize: 16 }}>🌿</Text>
              <Text style={styles.ecoStripText}>
                {hasTrips
                  ? `Average safety score: ${avgSafetyScore}/100 across ${totalRecordedMiles.toFixed(1)} mi.`
                  : 'Driving insights update automatically after your first recorded trip.'}
              </Text>
            </View>
          </View>

          {/* 2. INFOGRAPHICS GRID: 4 SAFETY PILLARS */}
          <Text style={styles.sectionHeaderTitle}>Driving Safety Pillars</Text>
          <View style={styles.pillarsGrid}>
            {/* Smooth Driving */}
            <View style={styles.pillarCard}>
              <View style={styles.pillarTop}>
                <Text style={{ fontSize: 20 }}>🛡️</Text>
                <Text style={styles.pillarScore}>{smoothnessPct}%</Text>
              </View>
              <Text style={styles.pillarTitle}>Smoothness</Text>
              <View style={styles.pillarBar}>
                <View style={[styles.pillarBarFill, { width: `${smoothnessPct}%`, backgroundColor: '#10B981' }]} />
              </View>
              <Text style={styles.pillarSub}>{hasTrips ? `${totalRecordedAccel} rapid accel events` : 'Zero jerks or sudden yaw'}</Text>
            </View>

            {/* Phone Focus */}
            <View style={styles.pillarCard}>
              <View style={styles.pillarTop}>
                <Text style={{ fontSize: 20 }}>📱</Text>
                <Text style={styles.pillarScore}>{noPhonePct}%</Text>
              </View>
              <Text style={styles.pillarTitle}>No Phone</Text>
              <View style={styles.pillarBar}>
                <View style={[styles.pillarBarFill, { width: `${noPhonePct}%`, backgroundColor: '#2563EB' }]} />
              </View>
              <Text style={styles.pillarSub}>{totalRecordedPhone} min screen use in motion</Text>
            </View>

            {/* Speed Discipline */}
            <View style={styles.pillarCard}>
              <View style={styles.pillarTop}>
                <Text style={{ fontSize: 20 }}>🏎️</Text>
                <Text style={styles.pillarScore}>{speedDisciplinePct}%</Text>
              </View>
              <Text style={styles.pillarTitle}>Speed Control</Text>
              <View style={styles.pillarBar}>
                <View style={[styles.pillarBarFill, { width: `${speedDisciplinePct}%`, backgroundColor: '#8B5CF6' }]} />
              </View>
              <Text style={styles.pillarSub}>Peak {displayTopSpeed}</Text>
            </View>

            {/* Safe Braking */}
            <View style={styles.pillarCard}>
              <View style={styles.pillarTop}>
                <Text style={{ fontSize: 20 }}>🛑</Text>
                <Text style={styles.pillarScore}>{safeBrakingPct}%</Text>
              </View>
              <Text style={styles.pillarTitle}>Safe Braking</Text>
              <View style={styles.pillarBar}>
                <View style={[styles.pillarBarFill, { width: `${safeBrakingPct}%`, backgroundColor: '#F59E0B' }]} />
              </View>
              <Text style={styles.pillarSub}>{hasTrips ? `${totalRecordedBraking} hard braking events` : 'Smooth stopping distance'}</Text>
            </View>
          </View>

          {/* 3. CHART: 7-DAY SAFETY SCORE BAR CHART */}
          <View style={styles.chartCard}>
            <View style={styles.chartHeaderRow}>
              <View>
                <Text style={styles.chartTitle}>7-Day Safety Score Trend</Text>
                <Text style={styles.chartSub}>Tap any bar to inspect daily telematics</Text>
              </View>
              <View style={styles.avgBadge}>
                <Text style={styles.avgBadgeText}>Avg: {hasTrips ? avgSafetyScore : '--'}</Text>
              </View>
            </View>

            {/* Bar columns */}
            <View style={styles.barsContainer}>
              {weekScores.map((item, idx) => {
                const isSelected = idx === selectedDay;
                const barH = item.trips > 0 ? Math.max(24, (item.score / 100) * 110) : 10;
                const barColor =
                  item.trips === 0
                    ? '#CBD5E1'
                    : item.score >= 95
                    ? '#10B981'
                    : item.score >= 90
                    ? '#2563EB'
                    : '#F59E0B';

                return (
                  <TouchableOpacity
                    key={item.day}
                    style={styles.barCol}
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setSelectedDay(idx);
                    }}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.barScoreLabel, isSelected && { color: '#2563EB', fontWeight: '800' }]}>
                      {item.trips > 0 ? item.score : '—'}
                    </Text>
                    <View style={styles.barTrack}>
                      <View
                        style={[
                          styles.barPillar,
                          {
                            height: barH,
                            backgroundColor: isSelected ? '#2563EB' : barColor,
                            opacity: isSelected ? 1 : 0.8,
                          },
                        ]}
                      />
                    </View>
                    <Text style={[styles.barDayLabel, isSelected && styles.barDayLabelActive]}>
                      {item.day}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Selected Day Infographic Snippet */}
            <View style={styles.selectedDaySnippet}>
              <Text style={styles.snippetTitle}>
                {selectedDayData.day} Breakdown:
              </Text>
              <View style={styles.snippetRow}>
                <Text style={styles.snippetItem}>🚗 {selectedDayData.trips} trips</Text>
                <Text style={styles.snippetItem}>📍 {selectedDayData.miles} miles</Text>
                <Text style={styles.snippetItem}>🏎️ Max {selectedDayData.speed} mph</Text>
              </View>
            </View>
          </View>

          {/* 4. SPEED DISTRIBUTION SPECTRUM (CHART HEAVY) */}
          <View style={styles.chartCard}>
            <Text style={styles.chartTitle}>Speed Range Distribution</Text>
            <Text style={styles.chartSub}>Driving time allocated across speed brackets</Text>

            {/* Segmented bar */}
            <View style={styles.speedSpectrumBar}>
              {totalSpeedPts > 0 ? (
                <>
                  {cityPct > 0 && <View style={[styles.spectrumSegment, { flex: cityPct, backgroundColor: '#10B981' }]} />}
                  {arterialPct > 0 && <View style={[styles.spectrumSegment, { flex: arterialPct, backgroundColor: '#2563EB' }]} />}
                  {highwayPct > 0 && <View style={[styles.spectrumSegment, { flex: highwayPct, backgroundColor: '#F59E0B' }]} />}
                </>
              ) : (
                <View style={[styles.spectrumSegment, { flex: 1, backgroundColor: '#E2E8F0' }]} />
              )}
            </View>

            {/* Legend with percentages */}
            <View style={styles.spectrumLegendRow}>
              <View style={styles.spectrumLegendItem}>
                <View style={[styles.legendDot, { backgroundColor: '#10B981' }]} />
                <Text style={styles.legendLbl}>City (0-25 mph): <Text style={{ fontWeight: '700' }}>{cityPct}%</Text></Text>
              </View>
              <View style={styles.spectrumLegendItem}>
                <View style={[styles.legendDot, { backgroundColor: '#2563EB' }]} />
                <Text style={styles.legendLbl}>Arterial (25-45 mph): <Text style={{ fontWeight: '700' }}>{arterialPct}%</Text></Text>
              </View>
              <View style={styles.spectrumLegendItem}>
                <View style={[styles.legendDot, { backgroundColor: '#F59E0B' }]} />
                <Text style={styles.legendLbl}>Highway (45+ mph): <Text style={{ fontWeight: '700' }}>{highwayPct}%</Text></Text>
              </View>
            </View>
          </View>

          {/* 5. AGGREGATE STATS CARDS */}
          <View style={styles.statsSummaryGrid}>
            <View style={styles.summaryStatBox}>
              <Text style={styles.summaryStatIcon}>🛣️</Text>
              <Text style={styles.summaryStatValue}>{displayDistance}</Text>
              <Text style={styles.summaryStatLabel}>Total Distance</Text>
            </View>

            <View style={styles.summaryStatBox}>
              <Text style={styles.summaryStatIcon}>⏱️</Text>
              <Text style={styles.summaryStatValue}>{displayTime}</Text>
              <Text style={styles.summaryStatLabel}>Total Drive Time</Text>
            </View>

            <View style={styles.summaryStatBox}>
              <Text style={styles.summaryStatIcon}>🚗</Text>
              <Text style={styles.summaryStatValue}>{displayTrips}</Text>
              <Text style={styles.summaryStatLabel}>Completed Drives</Text>
            </View>

            <View style={styles.summaryStatBox}>
              <Text style={styles.summaryStatIcon}>⚡</Text>
              <Text style={styles.summaryStatValue}>{displayTopSpeed}</Text>
              <Text style={styles.summaryStatLabel}>Top Safe Speed</Text>
            </View>
          </View>

          {/* 6. AI DRIVING COACHING & RECOMMENDATIONS */}
          <View style={styles.coachingCard}>
            <View style={styles.coachingHeader}>
              <Text style={{ fontSize: 20 }}>💡</Text>
              <Text style={styles.coachingTitle}>AI Safety Insights</Text>
            </View>

            <View style={styles.tipRow}>
              <Text style={styles.tipCheck}>✓</Text>
              <Text style={styles.tipText}>
                {hasTrips
                  ? `Recorded ${totalRecordedTrips} drive${totalRecordedTrips === 1 ? '' : 's'} totaling ${totalRecordedMiles.toFixed(1)} mi with peak speed ${displayTopSpeed}.`
                  : 'Ensure Android Background Location is set to "Allow all the time" and battery optimization is disabled for OUR NEST.'}
              </Text>
            </View>

            <View style={styles.tipRow}>
              <Text style={styles.tipCheck}>✓</Text>
              <Text style={styles.tipText}>
                {hasTrips
                  ? `${totalRecordedBraking} hard braking event${totalRecordedBraking === 1 ? '' : 's'} and ${totalRecordedAccel} rapid acceleration event${totalRecordedAccel === 1 ? '' : 's'} detected.`
                  : 'Background foreground service keeps GPS routes active even when your screen is locked.'}
              </Text>
            </View>

            <View style={styles.tipRow}>
              <Text style={styles.tipCheck}>✓</Text>
              <Text style={styles.tipText}>
                {hasTrips
                  ? `Phone usage while driving: ${totalRecordedPhone} min across recorded trips.`
                  : 'Parked trips automatically finalize and appear in both Activity Routes and Driving Summary.'}
              </Text>
            </View>
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  header: {
    paddingTop: Platform.OS === 'ios' ? 52 : (StatusBar.currentHeight || 28) + 12,
    paddingHorizontal: 20,
    paddingBottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  closeBtn: {
    padding: 6,
  },
  headerTitle: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 18,
    color: '#1E293B',
  },
  headerSub: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12,
    color: '#64748B',
    marginTop: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  segmentedContainer: {
    flexDirection: 'row',
    backgroundColor: '#E2E8F0',
    borderRadius: 24,
    padding: 4,
    alignSelf: 'center',
    width: 240,
    marginBottom: 16,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 20,
    alignItems: 'center',
  },
  segmentBtnActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
  },
  segmentText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12,
    color: '#64748B',
  },
  segmentTextActive: {
    color: '#1E293B',
  },
  heroInfographicCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 18,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  heroScoreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  circleGaugeWrap: {
    width: 110,
    height: 110,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleGaugeCenter: {
    position: 'absolute',
    alignItems: 'center',
  },
  circleScoreVal: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 28,
    color: '#1E293B',
  },
  circleScoreMax: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11,
    color: '#94A3B8',
    marginTop: -2,
  },
  heroTextCol: {
    flex: 1,
  },
  rankPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    alignSelf: 'flex-start',
    marginBottom: 6,
  },
  rankPillEmoji: {
    fontSize: 11,
  },
  rankPillText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11.5,
    color: '#2563EB',
  },
  heroTitle: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 18,
    color: '#1E293B',
    marginBottom: 4,
  },
  heroDesc: {
    fontFamily: 'Nunito-Medium',
    fontSize: 12.5,
    color: '#64748B',
    lineHeight: 17,
  },
  ecoStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#ECFDF5',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginTop: 14,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  ecoStripText: {
    fontFamily: 'Nunito-Medium',
    fontSize: 12,
    color: '#065F46',
  },
  sectionHeaderTitle: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 16,
    color: '#1E293B',
    marginBottom: 10,
  },
  pillarsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 16,
  },
  pillarCard: {
    width: (Dimensions.get('window').width - 42) / 2,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  pillarTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  pillarScore: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 16,
    color: '#1E293B',
  },
  pillarTitle: {
    fontFamily: 'Nunito-Bold',
    fontSize: 13,
    color: '#1E293B',
    marginBottom: 6,
  },
  pillarBar: {
    height: 6,
    backgroundColor: '#F1F5F9',
    borderRadius: 3,
    overflow: 'hidden',
    marginBottom: 6,
  },
  pillarBarFill: {
    height: '100%',
    borderRadius: 3,
  },
  pillarSub: {
    fontFamily: 'Nunito-Regular',
    fontSize: 11,
    color: '#64748B',
  },
  chartCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  chartHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 14,
  },
  chartTitle: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 16,
    color: '#1E293B',
  },
  chartSub: {
    fontFamily: 'Nunito-Medium',
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  avgBadge: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  avgBadgeText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12,
    color: '#2563EB',
  },
  barsContainer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    height: 140,
    paddingTop: 10,
    paddingBottom: 6,
  },
  barCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  barScoreLabel: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11,
    color: '#94A3B8',
    marginBottom: 4,
  },
  barTrack: {
    width: 22,
    height: 110,
    backgroundColor: '#F1F5F9',
    borderRadius: 11,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  barPillar: {
    width: '100%',
    borderRadius: 11,
  },
  barDayLabel: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11,
    color: '#64748B',
    marginTop: 6,
  },
  barDayLabelActive: {
    color: '#2563EB',
    fontWeight: '800',
  },
  selectedDaySnippet: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 10,
    marginTop: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  snippetTitle: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12,
    color: '#1E293B',
    marginBottom: 4,
  },
  snippetRow: {
    flexDirection: 'row',
    gap: 12,
  },
  snippetItem: {
    fontFamily: 'Nunito-Medium',
    fontSize: 11.5,
    color: '#64748B',
  },
  speedSpectrumBar: {
    flexDirection: 'row',
    height: 14,
    borderRadius: 7,
    overflow: 'hidden',
    marginTop: 12,
    marginBottom: 12,
  },
  spectrumSegment: {
    height: '100%',
  },
  spectrumLegendRow: {
    gap: 6,
  },
  spectrumLegendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  legendLbl: {
    fontFamily: 'Nunito-Medium',
    fontSize: 12,
    color: '#475569',
  },
  statsSummaryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 16,
  },
  summaryStatBox: {
    width: (Dimensions.get('window').width - 42) / 2,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
  },
  summaryStatIcon: {
    fontSize: 22,
    marginBottom: 4,
  },
  summaryStatValue: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 17,
    color: '#1E293B',
  },
  summaryStatLabel: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 2,
  },
  coachingCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  coachingHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  coachingTitle: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 16,
    color: '#1E293B',
  },
  tipRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginBottom: 8,
  },
  tipCheck: {
    fontSize: 14,
    color: '#10B981',
    fontWeight: '800',
    marginTop: 1,
  },
  tipText: {
    flex: 1,
    fontFamily: 'Nunito-Medium',
    fontSize: 12.5,
    color: '#475569',
    lineHeight: 18,
  },
});
