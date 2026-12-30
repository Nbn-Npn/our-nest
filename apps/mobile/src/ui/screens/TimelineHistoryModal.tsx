import React, { useState, useMemo, useEffect } from 'react';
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
import Svg, { Path, Circle, Rect } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { CircleMember } from '../../types';
import { TravelTrackingService, DayTimelineBundle, getLocalDayRange } from '../../core/TravelTrackingService';
import { FirebaseService } from '../../core/firebase';
import { RoutePlaybackModal } from './RoutePlaybackModal';
import { MiniRouteMapPreview } from '../components/MiniRouteMapPreview';
import { TravelPoint } from '../../data/travelHistory';
import { useGuardian } from '../../context/GuardianContext';
import { useAppTheme, useThemedStyles, adaptColorForDark } from '../theme';
import { ModalScrollView, useModalScrollFix } from '../components/ModalScrollView';
import {
  ModeLineIcon,
  HomeLineIcon,
  ExitLineIcon,
  ClockLineIcon,
  AlertLineIcon,
  BatteryLineIcon,
  SpeedLineIcon,
} from '../components/LineArtIcons';

interface TimelineHistoryModalProps {
  visible: boolean;
  member: CircleMember | null;
  onClose: () => void;
}

export const TimelineHistoryModal: React.FC<TimelineHistoryModalProps> = (props) => {
  if (!props.visible) return null;
  return <TimelineHistoryModalInner {...props} />;
};

const TimelineHistoryModalInner: React.FC<TimelineHistoryModalProps> = ({
  visible,
  member,
  onClose,
}) => {
  const { modalShowTick, handleModalShow } = useModalScrollFix(visible);
  const { deviceId, circleId, userProfile } = useGuardian();
  const { isDark, colors: themeColors } = useAppTheme();
  const styles = useThemedStyles(baseStyles);
  const isMe =
    !member ||
    member.user_id === deviceId ||
    member.user_id === 'user-me' ||
    member.name === 'YOU' ||
    (Boolean(userProfile.name) && member.name === userProfile.name);
  const displayName = isMe ? (userProfile.name || 'YOU') : member?.name || 'Member';
  const [planDays, setPlanDays] = useState<15 | 30>(15);
  const [dbRouteDays, setDbRouteDays] = useState<Record<string, any[]>>({});
  const [dbTrips, setDbTrips] = useState<any[]>([]);

  useEffect(() => {
    if (!visible || !member?.user_id) return;
    const targetCid = member.circle_id || circleId;
    if (!targetCid) return;
    const unsubDays = FirebaseService.listenUserRouteDays(targetCid, member.user_id, (daysMap) => {
      setDbRouteDays(daysMap || {});
    });
    const unsubTrips = FirebaseService.listenUserTrips(targetCid, member.user_id, (trips) => {
      if (Array.isArray(trips)) setDbTrips(trips);
    });
    return () => {
      unsubDays();
      unsubTrips();
    };
  }, [visible, member?.user_id, member?.circle_id, circleId]);

  const fmtClockPart = (raw?: string) => {
    if (!raw) return '';
    const s = String(raw).trim();
    if (/^\d{4}-\d{2}-\d{2}T/.test(s)) {
      const ms = new Date(s).getTime();
      if (Number.isFinite(ms)) {
        return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      }
    }
    return s;
  };

  const timelineDays = useMemo(() => {
    const base = TravelTrackingService.getInstance().get15DaysTimeline(displayName, planDays);
    return base.map((bundle, idx) => {
      const { dayStart, dayEnd } = getLocalDayRange(idx);
      const cloudLogs = Array.isArray(dbRouteDays[bundle.dateKey]) ? dbRouteDays[bundle.dateKey] : [];
      const localEvents = isMe ? bundle.events : [];
      const seenIds = new Set<string>(localEvents.map((e) => e.id));

      const cloudEvents = cloudLogs
        .filter((log: any) => {
          const id = log?.id || `${bundle.dateKey}-${log?.startTime}`;
          if (seenIds.has(id)) return false;
          seenIds.add(id);
          return true;
        })
        .map((log: any) => {
          const timeText = fmtClockPart(log.timeStr || '');
          const isDrive = log.mode === 'driving';
          return {
            id: log.id || `${bundle.dateKey}-${log.startTime}`,
            type: (isDrive ? 'drove' : 'walked') as any,
            title: isDrive
              ? `${displayName} drove to ${log.toLocation || 'Destination'}`
              : `${displayName} walked to ${log.toLocation || 'Destination'}`,
            subtitle: `${log.fromLocation || 'Start'} → ${log.toLocation || 'Destination'} · ${log.durationMin || 0} min`,
            description: `${log.fromLocation || 'Start'} → ${log.toLocation || 'Destination'} · ${log.durationMin || 0} min`,
            time: timeText,
            timeStr: timeText,
            timestamp: Number(log.startTime || dayStart),
            dateKey: bundle.dateKey,
            distanceMiles: Number(((log.distanceMeters || (log.distanceKm || 0) * 1000) / 1609.34).toFixed(1)),
            durationMin: Number(log.durationMin || 0),
            topSpeedMph: Number(log.topSpeedMph || 0),
            safetyScore: log.safetyScore,
            color: isDrive ? '#2F5FD0' : '#10B981',
          };
        });

      const tripEvents = dbTrips
        .filter((t: any) => {
          const ts = t.createdAt?.toMillis ? t.createdAt.toMillis() : new Date(t.createdAt || t.startTime || 0).getTime();
          return ts >= dayStart && ts < dayEnd && !seenIds.has(t.id);
        })
        .map((t: any) => {
          const ts = t.createdAt?.toMillis ? t.createdAt.toMillis() : new Date(t.createdAt || t.startTime || 0).getTime();
          const startStr = fmtClockPart(t.startTime);
          const endStr = fmtClockPart(t.endTime);
          const timeText = startStr && endStr ? (startStr === endStr ? startStr : `${startStr} – ${endStr}`) : (startStr || '');
          const distMi = Number(((t.distanceKm || 0) * 0.621371).toFixed(1));
          const topMph = t.topSpeedKmh ? Math.round(t.topSpeedKmh * 0.621371) : Number(t.topSpeedMph || 0);
          return {
            id: t.id || `trip-${ts}`,
            type: 'drove' as any,
            title: t.title || `${displayName} drove to ${t.endAddress || 'Destination'}`,
            subtitle: `${t.startAddress || 'Origin'} → ${t.endAddress || 'Destination'} · ${t.durationMin || 0} min`,
            description: `${t.startAddress || 'Origin'} → ${t.endAddress || 'Destination'} · ${t.durationMin || 0} min`,
            time: timeText,
            timeStr: timeText,
            timestamp: Number.isFinite(ts) ? ts : dayStart,
            dateKey: bundle.dateKey,
            distanceMiles: distMi,
            durationMin: Number(t.durationMin || 0),
            topSpeedMph: topMph,
            safetyScore: t.safetyScore,
            color: '#2F5FD0',
          };
        });

      // Deduplicate identical mode+time+distance entries
      const seenKeys = new Set<string>();
      const events = [...localEvents, ...cloudEvents, ...tripEvents]
        .filter((e: any) => {
          const k = `${e.type}|${e.timeStr || e.time}|${Number(e.distanceMiles || 0).toFixed(1)}`;
          if (seenKeys.has(k)) return false;
          seenKeys.add(k);
          return true;
        })
        .sort((a: any, b: any) => (b.timestamp || 0) - (a.timestamp || 0));

      const totalDist = events.reduce((acc: number, e: any) => acc + Number(e.distanceMiles || 0), 0);
      return {
        ...bundle,
        totalDistanceMiles: Number(totalDist.toFixed(1)),
        totalTrips: events.filter((e: any) => e.type === 'drove').length,
        totalWalks: events.filter((e: any) => e.type === 'walked').length,
        events,
      };
    });
  }, [displayName, visible, planDays, isMe, dbRouteDays, dbTrips]);

  const [selectedDayIndex, setSelectedDayIndex] = useState(0);
  const [isPlaybackOpen, setIsPlaybackOpen] = useState(false);
  const currentBundle: DayTimelineBundle = timelineDays[selectedDayIndex] || timelineDays[0];

  const dayPreviewPoints: TravelPoint[] = useMemo(() => {
    const svc = TravelTrackingService.getInstance();
    const { dateKey, dayStart, dayEnd } = getLocalDayRange(selectedDayIndex);
    const logs = isMe
      ? [
          ...svc.getDayActivityLogs(displayName, selectedDayIndex, member?.name),
          ...(Array.isArray(dbRouteDays[dateKey]) ? dbRouteDays[dateKey] : []),
        ]
      : (Array.isArray(dbRouteDays[dateKey]) ? dbRouteDays[dateKey] : []);
    const collected: TravelPoint[] = [];
    // Activity logs are newest-first; reverse so route preview plays chronologically
    [...logs].reverse().forEach((log: any) => {
      if (Array.isArray(log.points)) {
        log.points.forEach((p: any) => {
          if (typeof p.lat === 'number' && typeof p.lng === 'number' && (p.lat !== 0 || p.lng !== 0)) {
            collected.push({
              lat: p.lat,
              lng: p.lng,
              time: p.time || '',
              speed: p.speed,
            });
          }
        });
      }
    });
    if (collected.length < 2) {
      dbTrips
        .filter((t: any) => {
          const ts = t.createdAt?.toMillis ? t.createdAt.toMillis() : new Date(t.createdAt || t.startTime || 0).getTime();
          return ts >= dayStart && ts < dayEnd;
        })
        .forEach((t: any) => {
          if (Array.isArray(t.routePoints)) {
            t.routePoints.forEach((p: any) => {
              if (typeof p.lat === 'number' && typeof p.lng === 'number' && (p.lat !== 0 || p.lng !== 0)) {
                collected.push({
                  lat: p.lat,
                  lng: p.lng,
                  time: fmtClockPart(p.time || ''),
                  speed: p.speedMph ? `${p.speedMph} mph` : undefined,
                });
              }
            });
          }
        });
    }
    if (collected.length >= 2) return collected;

    if (isMe && selectedDayIndex === 0) {
      const ongoing = svc.getOngoingActivity();
      if (ongoing && Array.isArray(ongoing.points) && ongoing.points.length >= 2) {
        return ongoing.points.map((p) => ({
          lat: p.lat,
          lng: p.lng,
          time: p.time || '',
          speed: p.speed,
        }));
      }
      const crumbs = svc.getTodayBreadcrumbs();
      if (crumbs.length >= 2) {
        return crumbs.map((c) => ({
          lat: c.lat,
          lng: c.lng,
          time: c.time || '',
          speed: `${c.speedMph} mph`,
        }));
      }
    }
    return [];
  }, [displayName, selectedDayIndex, member?.name, isMe, visible, dbRouteDays]);

  return (
    <Modal visible={visible} animationType="slide" statusBarTranslucent={true} onShow={handleModalShow} onRequestClose={onClose}>
      <View style={[styles.container, isDark && { backgroundColor: themeColors.background }]}>
        <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} backgroundColor={isDark ? themeColors.surface : '#FFFFFF'} />

        {/* Header */}
        <View style={[styles.header, isDark && { backgroundColor: themeColors.surface, borderBottomColor: themeColors.border }]}>
          <TouchableOpacity
            style={styles.closeBtn}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              onClose();
            }}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={isDark ? '#F1F5F9' : '#1E293B'} strokeWidth={2.4}>
              <Path d="M18 6L6 18M6 6l12 12" />
            </Svg>
          </TouchableOpacity>

          <View style={styles.headerTitleWrap}>
            <Text style={styles.headerTitle}>Activity Timeline</Text>
            <Text style={styles.headerSub}>{displayName}'s {planDays}-Day History</Text>
          </View>

          <TouchableOpacity
            style={styles.dayBadge}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              setPlanDays((prev) => (prev === 15 ? 30 : 15));
              setSelectedDayIndex(0);
            }}
            activeOpacity={0.75}
          >
            <Text style={styles.dayBadgeText}>{planDays}D</Text>
          </TouchableOpacity>
        </View>

        {/* 15 Days Horizontal Selector */}
        <View style={styles.daysScrollWrap}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.daysScrollContent}
          >
            {timelineDays.map((bundle, idx) => {
              const isSelected = idx === selectedDayIndex;
              return (
                <TouchableOpacity
                  key={bundle.dateKey}
                  style={[styles.dayPill, isSelected && styles.dayPillActive]}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    setSelectedDayIndex(idx);
                  }}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.dayPillText, isSelected && styles.dayPillTextActive]}>
                    {bundle.dateLabel}
                  </Text>
                  {bundle.events.length > 0 && (
                    <View style={[styles.eventCountDot, isSelected && styles.eventCountDotActive]}>
                      <Text style={[styles.eventCountText, isSelected && styles.eventCountTextActive]}>
                        {bundle.events.length}
                      </Text>
                    </View>
                  )}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {/* Main Content */}
        <ModalScrollView
          refreshTrigger={modalShowTick}
          style={{ flex: 1 }}
          nestedScrollEnabled={true}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* Day Summary Card */}
          <View style={styles.daySummaryCard}>
            <View style={styles.dayHeaderRow}>
              <View>
                <Text style={styles.dayDateTitle}>{currentBundle.dateLabel}</Text>
                <Text style={styles.dayDateSub}>{currentBundle.dayOfWeek} · {currentBundle.dateKey}</Text>
              </View>
              <View style={styles.dayBadge}>
                <Text style={styles.dayBadgeText}>
                  {currentBundle.events.length} {currentBundle.events.length === 1 ? 'activity' : 'activities'}
                </Text>
              </View>
            </View>

            <View style={styles.statsRow}>
              <View style={styles.statCol}>
                <Text style={styles.statVal}>{currentBundle.totalDistanceMiles} mi</Text>
                <Text style={styles.statLbl}>Distance</Text>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.statCol}>
                <Text style={styles.statVal}>{currentBundle.totalTrips}</Text>
                <Text style={styles.statLbl}>Drives</Text>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.statCol}>
                <Text style={styles.statVal}>{currentBundle.totalWalks}</Text>
                <Text style={styles.statLbl}>Walks</Text>
              </View>
            </View>
          </View>

          {/* Timeline Events List */}
          <View style={styles.eventsCard}>
            <Text style={styles.eventsSectionTitle}>Chronological Events</Text>

            {currentBundle.events.length === 0 ? (
              <View style={styles.emptyWrap}>
                <View style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: adaptColorForDark('#ECFDF5', isDark, 'input'), alignItems: 'center', justifyContent: 'center', marginBottom: 10 }}>
                  <HomeLineIcon size={26} color="#059669" />
                </View>
                <Text style={styles.emptyTitle}>Stayed in Safe Zone</Text>
                <Text style={styles.emptySub}>No unusual travel or movement registered on this day.</Text>
              </View>
            ) : (
              currentBundle.events.map((evt, index) => {
                const isLast = index === currentBundle.events.length - 1;
                const badgeBg =
                  evt.type === 'walked' ? '#ECFDF5' :
                  evt.type === 'drove' ? '#EFF6FF' :
                  evt.type === 'arrived' ? '#ECFDF5' :
                  evt.type === 'sos' ? '#FEF2F2' :
                  '#FFFBEB';
                const strokeColor =
                  evt.type === 'walked' ? '#10B981' :
                  evt.type === 'drove' ? '#2563EB' :
                  evt.type === 'arrived' ? '#059669' :
                  evt.type === 'sos' ? '#EF4444' :
                  '#D97706';

                const renderEventIcon = () => {
                  if (evt.type === 'walked') return <ModeLineIcon mode="walking" size={17} color={strokeColor} />;
                  if (evt.type === 'drove') return <ModeLineIcon mode="driving" size={17} color={strokeColor} />;
                  if (evt.type === 'arrived') return <HomeLineIcon size={17} color={strokeColor} />;
                  if (evt.type === 'departed') return <ExitLineIcon size={17} color={strokeColor} />;
                  if (evt.type === 'stayed') return <ClockLineIcon size={17} color={strokeColor} />;
                  if (evt.type === 'sos') return <AlertLineIcon size={17} color={strokeColor} />;
                  return <BatteryLineIcon size={17} color={strokeColor} />;
                };

                return (
                  <View key={evt.id} style={styles.eventRow}>
                    <View style={styles.eventLeftCol}>
                      <View style={[styles.eventBadge, { backgroundColor: adaptColorForDark(badgeBg, isDark, 'input'), borderWidth: 1, borderColor: `${strokeColor}33` }]}>
                        {renderEventIcon()}
                      </View>
                      {!isLast && <View style={styles.timelineConnector} />}
                    </View>

                    <View style={styles.eventRightCol}>
                      <View style={styles.eventTimeRow}>
                        <Text style={[styles.eventTimeText, { color: strokeColor }]}>{evt.timeStr}</Text>
                        {evt.safetyScore !== undefined && (
                          <View style={styles.scorePill}>
                            <Text style={styles.scorePillText}>Score {evt.safetyScore}/100</Text>
                          </View>
                        )}
                      </View>
                      <Text style={styles.eventTitleText}>{evt.title}</Text>
                      {evt.description &&
                      !evt.description.toLowerCase().includes(evt.title.toLowerCase()) &&
                      !evt.title.toLowerCase().includes(evt.description.toLowerCase()) ? (
                        <Text style={styles.eventDescText}>{evt.description}</Text>
                      ) : null}

                      {evt.topSpeedMph !== undefined && (
                        <View style={styles.tripMetaRow}>
                          <View style={[styles.tripMetaBadge, { flexDirection: 'row', alignItems: 'center', gap: 4 }]}>
                            <SpeedLineIcon size={12} color={isDark ? '#CBD5E1' : '#475569'} />
                            <Text style={{ fontFamily: 'Nunito-Bold', fontSize: 11.5, color: isDark ? '#CBD5E1' : '#475569' }}>
                              Top: {evt.topSpeedMph} mph
                            </Text>
                          </View>
                          {evt.durationMin ? (
                            <View style={[styles.tripMetaBadge, { flexDirection: 'row', alignItems: 'center', gap: 4 }]}>
                              <ClockLineIcon size={12} color={isDark ? '#CBD5E1' : '#475569'} />
                              <Text style={{ fontFamily: 'Nunito-Bold', fontSize: 11.5, color: isDark ? '#CBD5E1' : '#475569' }}>
                                {evt.durationMin} min
                              </Text>
                            </View>
                          ) : null}
                        </View>
                      )}
                    </View>
                  </View>
                );
              })
            )}

            {/* Real Route Map Preview — shown only when real GPS points were recorded for this day */}
            {dayPreviewPoints.length >= 2 && (
              <View style={{ marginTop: 14 }}>
                <MiniRouteMapPreview
                  points={dayPreviewPoints}
                  color={member?.color || '#2F5FD0'}
                  height={132}
                  onPlay={() => setIsPlaybackOpen(true)}
                />
              </View>
            )}
          </View>
        </ModalScrollView>

        {/* Route Playback Modal when tapping real route preview */}
        {isPlaybackOpen && dayPreviewPoints.length >= 2 && (
          <RoutePlaybackModal
            visible={isPlaybackOpen}
            member={member}
            customPoints={dayPreviewPoints}
            timeRange={currentBundle.dateLabel === 'Today' ? 'Today' : currentBundle.dateKey}
            onClose={() => setIsPlaybackOpen(false)}
          />
        )}
      </View>
    </Modal>
  );
};

const baseStyles = StyleSheet.create({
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
  headerTitleWrap: {
    alignItems: 'center',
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
  daysScrollWrap: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  daysScrollContent: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 8,
  },
  dayPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: '#F1F5F9',
  },
  dayPillActive: {
    backgroundColor: '#2563EB',
  },
  dayPillText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 13,
    color: '#64748B',
  },
  dayPillTextActive: {
    color: '#FFFFFF',
  },
  eventCountDot: {
    backgroundColor: '#E2E8F0',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 10,
  },
  eventCountDotActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.3)',
  },
  eventCountText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11,
    color: '#475569',
  },
  eventCountTextActive: {
    color: '#FFFFFF',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  daySummaryCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  dayHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 14,
  },
  dayDateTitle: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 20,
    color: '#1E293B',
  },
  dayDateSub: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  dayBadge: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  dayBadgeText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12,
    color: '#2563EB',
  },
  statsRow: {
    flexDirection: 'row',
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    paddingVertical: 12,
  },
  statCol: {
    flex: 1,
    alignItems: 'center',
  },
  statDivider: {
    width: 1,
    height: '60%',
    backgroundColor: '#E2E8F0',
    alignSelf: 'center',
  },
  statVal: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 16,
    color: '#1E293B',
  },
  statLbl: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  eventsCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  eventsSectionTitle: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 16,
    color: '#1E293B',
    marginBottom: 16,
  },
  emptyWrap: {
    alignItems: 'center',
    paddingVertical: 32,
  },
  emptyTitle: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 16,
    color: '#1E293B',
  },
  emptySub: {
    fontFamily: 'Nunito-Medium',
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 4,
    paddingHorizontal: 20,
  },
  eventRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    marginBottom: 6,
  },
  eventLeftCol: {
    alignItems: 'center',
    width: 38,
  },
  eventBadge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timelineConnector: {
    width: 2,
    minHeight: 40,
    backgroundColor: '#E2E8F0',
    marginVertical: 4,
  },
  eventRightCol: {
    flex: 1,
    paddingTop: 2,
    paddingBottom: 14,
  },
  eventTimeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  eventTimeText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12,
  },
  scorePill: {
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  scorePillText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11,
    color: '#059669',
  },
  eventTitleText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 14,
    color: '#1E293B',
  },
  eventDescText: {
    fontFamily: 'Nunito-Medium',
    fontSize: 12.5,
    color: '#64748B',
    marginTop: 2,
    lineHeight: 18,
  },
  tripMetaRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 6,
  },
  tripMetaBadge: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11,
    color: '#2563EB',
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },

  /* Merged Route Map Preview inside Day Timeline */
  dayRouteMapCard: {
    marginTop: 18,
    marginBottom: 20,
    borderRadius: 16,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
  },
  dayRouteCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  dayRouteHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  dayRouteIconCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayRouteTitle: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 13,
    color: '#1E293B',
  },
  dayRouteSub: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11,
    color: '#64748B',
    marginTop: 1,
  },
  dayRoutePlayPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    backgroundColor: '#2563EB',
  },
  dayRoutePlayIcon: {
    fontSize: 10,
    color: '#FFFFFF',
  },
  dayRoutePlayText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11.5,
    color: '#FFFFFF',
  },
  dayMiniMapContainer: {
    height: 94,
    backgroundColor: '#E2E8F0',
    position: 'relative',
    overflow: 'hidden',
  },
  dayMiniMapGrid: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#EFF6FF',
  },
  dayMiniRoadH: {
    position: 'absolute',
    top: 44,
    left: 0,
    right: 0,
    height: 10,
    backgroundColor: '#FFFFFF',
  },
  dayMiniRoadV: {
    position: 'absolute',
    left: 120,
    top: 0,
    bottom: 0,
    width: 10,
    backgroundColor: '#FFFFFF',
  },
  dayMiniRoadDiag: {
    position: 'absolute',
    left: 230,
    top: 0,
    bottom: 0,
    width: 8,
    backgroundColor: '#FFFFFF',
    transform: [{ rotate: '25deg' }],
  },
  dayStartBadge: {
    position: 'absolute',
    left: 10,
    bottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  dayEndBadge: {
    position: 'absolute',
    right: 10,
    top: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  microDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  mapPointBadgeText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 10,
    color: '#334155',
  },
  dayOverlayPill: {
    position: 'absolute',
    bottom: 8,
    right: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
  },
  dayOverlayText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 10.5,
    color: '#FFFFFF',
  },
});
