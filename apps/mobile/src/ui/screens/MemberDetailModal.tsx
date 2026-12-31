import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Linking,
  Animated,
  PanResponder,
  Dimensions,
  useWindowDimensions,
  Share,
  Image,
  BackHandler,
} from 'react-native';
import Svg, { Path, Circle, Rect } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import * as Battery from 'expo-battery';
import { CircleMember, UserRole, MotionState, ActivityMode } from '../../types';
import { Theme, useAppTheme, useThemedStyles, adaptColorForDark } from '../theme';
import { TravelPoint } from '../../data/travelHistory';
import { useGuardian } from '../../context/GuardianContext';
import { GhostModeModal } from './GhostModeModal';
import { RoutePlaybackModal } from './RoutePlaybackModal';
import { MemberHeatmapModal } from './MemberHeatmapModal';
import { MiniRouteMapPreview } from '../components/MiniRouteMapPreview';
import { useAppDialog } from '../components/AppDialog';
import { ApiService } from '../../core/api';
import { FirebaseService, CloudTimelineEvent } from '../../core/firebase';
import { EmergencyAudioModal } from './EmergencyAudioModal';
import { ModalScrollView, useModalScrollFix } from '../components/ModalScrollView';
import { DrivingRouteMapModal } from './DrivingRouteMapModal';
import { DrivingReportModal } from './DrivingReportModal';
import { TimelineHistoryModal } from './TimelineHistoryModal';
import { TravelTrackingService, ActivityLogRecord, TopSpeedPoint, DrivingIncident, getLocalDayRange } from '../../core/TravelTrackingService';
import {
  ModeLineIcon,
  motionStateToMode,
  ClockLineIcon,
  DistanceLineIcon,
  StepsLineIcon,
  FlagLineIcon,
  SpeedLineIcon,
  ZapLineIcon,
  CheckLineIcon,
} from '../components/LineArtIcons';
import { FamilyHubService, KidAppControlProfile } from '../../core/FamilyHubService';
import { AppControlModal } from './hub/AppControlAndTasksModals';

interface MemberEventSegment {
  id: string;
  mode: ActivityMode;
  isOngoing?: boolean;
  fromLocation: string;
  toLocation: string;
  time: string;
  color: string;
  durationMin: number;
  distanceKm: number;
  steps?: number;
  topSpeedMph?: number;
  avgSpeedMph?: number;
  topSpeedPoint?: TopSpeedPoint;
  incidents?: DrivingIncident[];
  drivingFlags?: {
    hardBraking: number;
    rapidAccel: number;
    highSpeed: number;
    phoneUsage: number;
    accidents?: number;
  };
  points: TravelPoint[];
}

interface MemberDetailModalProps {
  visible: boolean;
  member: CircleMember | null;
  initialExpanded?: boolean;
  onClose: () => void;
  onDirections?: (member: CircleMember) => void;
  onOpenChat?: (member: CircleMember) => void;
  onToggleTravelRoute?: (member: CircleMember, timeRange: string, active: boolean) => void;
  isTravelRouteActive?: boolean;
}

const SCREEN_HEIGHT = Dimensions.get('window').height;
// Peek height: shows name banner, status ribbon, and the quick actions row (Directions, Message, Ring, Share)
const PEEK_SHEET_HEIGHT = Math.max(265, Math.round(SCREEN_HEIGHT * 0.33));
const EXPANDED_SHEET_HEIGHT = Math.round(SCREEN_HEIGHT * 0.85);
const TIME_RANGES = ['Today', 'Past 24h', 'Yesterday', 'Past 7 days'];

export const MemberDetailModal: React.FC<MemberDetailModalProps> = (props) => {
  if (!props.member) return null;
  return <MemberDetailModalInner {...props} member={props.member} />;
};

const MemberDetailModalInner: React.FC<Omit<MemberDetailModalProps, 'member'> & { member: CircleMember }> = ({
  visible,
  member,
  initialExpanded = false,
  onClose,
  onDirections,
  onOpenChat,
  onToggleTravelRoute,
  isTravelRouteActive = false,
}) => {
  const { modalShowTick } = useModalScrollFix(visible);
  const { width: winW, height: winH } = useWindowDimensions();
  const isWide = winW >= 600;
  const peekHeight = Math.max(220, Math.round(winH * (winW > winH ? 0.44 : 0.33)));
  const expandedHeight = Math.round(winH * (winW > winH ? 0.88 : 0.85));
  const peekRef = useRef(peekHeight);
  const expandedRef = useRef(expandedHeight);
  peekRef.current = peekHeight;
  expandedRef.current = expandedHeight;
  const {
    deviceId,
    circleId,
    ghostMode,
    setGhostMode,
    latestTrip,
    activeTrip,
    currentLocation,
    currentMotionState,
    userProfile,
  } = useGuardian();
  const { showDialog } = useAppDialog();
  const { isDark, colors: themeColors } = useAppTheme();
  const styles = useThemedStyles(baseStyles);

  const isMe =
    member.user_id === deviceId ||
    member.user_id === 'user-me' ||
    member.name === 'YOU' ||
    (!!userProfile.name && member.name === userProfile.name);
  const displayName = isMe ? (userProfile.name || 'YOU') : member.name;
  const initial = isMe ? (userProfile.initial || userProfile.name?.charAt(0).toUpperCase() || 'M') : (member.avatar_initial || member.name?.charAt(0).toUpperCase() || 'M');
  const avatarBg = isMe ? (userProfile.avatarColor || member.color || '#7A4CC2') : (member.color || Theme.colors.primary);
  const avatarUrl = isMe ? (userProfile.avatar_url || member.avatar_url) : member.avatar_url;
  const statusText = isMe ? '' : (member.status_text || '');
  const locationName = member.location_name || 'Location pending';
  
  const [deviceBattery, setDeviceBattery] = useState<number | null>(null);
  useEffect(() => {
    let isMounted = true;
    Battery.getBatteryLevelAsync()
      .then((lvl) => {
        if (lvl >= 0 && isMounted) {
          setDeviceBattery(Math.max(1, Math.min(100, Math.round(lvl * 100))));
        }
      })
      .catch(() => {});

    let sub: { remove: () => void } | null = null;
    try {
      sub = Battery.addBatteryLevelListener(({ batteryLevel }) => {
        if (batteryLevel >= 0 && isMounted) {
          setDeviceBattery(Math.max(1, Math.min(100, Math.round(batteryLevel * 100))));
        }
      });
    } catch {}

    return () => {
      isMounted = false;
      if (sub) sub.remove();
    };
  }, []);

  const rawBattery = (isMe && deviceBattery !== null) ? deviceBattery : (member.last_location?.battery_percentage ?? 88);
  const battery = Math.max(1, Math.min(100, rawBattery));
  const batteryColor = battery <= 15 ? '#EF4444' : battery <= 30 ? '#F59E0B' : '#10B981';

  const effectiveSpeedMps = isMe
    ? (currentLocation?.speed_mps ?? member.last_location?.speed_mps ?? 0)
    : (member.last_location?.speed_mps ?? 0);
  const speed = Math.round(effectiveSpeedMps * 2.23694); // m/s to mph

  const effectiveMotion = isMe
    ? (currentMotionState ?? (effectiveSpeedMps > 3.8 ? MotionState.DRIVING : effectiveSpeedMps > 0.6 ? MotionState.WALKING : MotionState.STATIONARY))
    : (member.last_location?.motion_state ?? (effectiveSpeedMps > 3.8 ? MotionState.DRIVING : effectiveSpeedMps > 0.6 ? MotionState.WALKING : MotionState.STATIONARY));

  const isDriving = effectiveMotion === MotionState.DRIVING || speed > 8.5;

  let motionLabel = 'Stationary';
  const motionMode = motionStateToMode(effectiveMotion, effectiveSpeedMps);
  if (motionMode === 'flying') {
    motionLabel = `Flying · ${speed} mph`;
  } else if (motionMode === 'metro') {
    motionLabel = `Metro · ${speed} mph`;
  } else if (motionMode === 'driving') {
    motionLabel = `Driving · ${speed} mph`;
  } else if (motionMode === 'running') {
    motionLabel = speed > 0 ? `Running · ${speed} mph` : 'Running';
  } else if (motionMode === 'walking') {
    motionLabel = speed > 0 ? `Walking · ${speed} mph` : 'Walking';
  } else {
    motionLabel = 'Stationary';
  }

  // Kid detection
  const roleStr = String(member.role || '').toUpperCase();
  const isKid = !isMe && (
    roleStr === 'CHILD' ||
    roleStr === 'TEEN' ||
    roleStr === 'SON' ||
    roleStr === 'DAUGHTER' ||
    roleStr.includes('KID')
  );

  const [isGhostModalOpen, setIsGhostModalOpen] = useState<boolean>(false);
  const [isHeatmapModalOpen, setIsHeatmapModalOpen] = useState<boolean>(false);
  const [isAppControlModalOpen, setIsAppControlModalOpen] = useState<boolean>(false);
  const [kidAppProfiles, setKidAppProfiles] = useState<KidAppControlProfile[]>([]);

  useEffect(() => {
    if (!visible || !isKid) return;
    const cid = member?.circle_id || circleId;
    if (!cid) return;
    let mounted = true;
    FamilyHubService.getInstance().getHubData(cid).then((d) => {
      if (mounted) setKidAppProfiles(d.kidAppControls || []);
    });
    const unsub = FamilyHubService.getInstance().subscribe((updatedCid, nextData) => {
      if (mounted && updatedCid === cid) {
        setKidAppProfiles(nextData.kidAppControls || []);
      }
    });
    return () => {
      mounted = false;
      unsub();
    };
  }, [visible, isKid, member?.circle_id, circleId]);
  const [isRoutePlaybackOpen, setIsRoutePlaybackOpen] = useState<boolean>(false);
  const [playbackEventPoints, setPlaybackEventPoints] = useState<TravelPoint[] | undefined>(undefined);
  const [playbackEventMode, setPlaybackEventMode] = useState<'driving' | 'walking'>('driving');
  const [playbackTopSpeedPoint, setPlaybackTopSpeedPoint] = useState<TopSpeedPoint | undefined>(undefined);
  const [playbackIncidents, setPlaybackIncidents] = useState<DrivingIncident[] | undefined>(undefined);
  const [isTimelineHistoryModalOpen, setIsTimelineHistoryModalOpen] = useState<boolean>(false);
  const [planDays, setPlanDays] = useState<15 | 30>(15);
  const [selectedDayIndex, setSelectedDayIndex] = useState<number>(0);
  const [visibleRoutesLimit, setVisibleRoutesLimit] = useState<number>(10);

  useEffect(() => {
    setVisibleRoutesLimit(10);
  }, [selectedDayIndex, member?.user_id]);

  // Travel History State
  const [selectedTimeRange, setSelectedTimeRange] = useState<string>('Today');
  const [isRouteActive, setIsRouteActive] = useState<boolean>(isTravelRouteActive);

  // Kid Emergency Feature States
  const [isListening, setIsListening] = useState<boolean>(false);
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);
  const [isAudioModalOpen, setIsAudioModalOpen] = useState<boolean>(false);
  const [audioModalMode, setAudioModalMode] = useState<'listen' | 'speak'>('listen');

  // Driving Route & Report Modal States
  const [isDrivingRouteModalOpen, setIsDrivingRouteModalOpen] = useState<boolean>(false);
  const [isDrivingReportModalOpen, setIsDrivingReportModalOpen] = useState<boolean>(false);

  // Live Database Trips, RouteDays & Timeline Events
  const [dbTrips, setDbTrips] = useState<any[]>([]);
  const [dbRouteDays, setDbRouteDays] = useState<Record<string, any[]>>({});
  const [cloudTimeline, setCloudTimeline] = useState<CloudTimelineEvent[]>([]);

  const [activityTick, setActivityTick] = useState(0);
  useEffect(() => {
    if (!visible) return;
    TravelTrackingService.getInstance()
      .ensureLoaded()
      .then(() =>
        TravelTrackingService.getInstance().checkAndFinalizeStaleSessions(
          deviceId,
          circleId,
          userProfile.name
        )
      )
      .then(() => setActivityTick((t) => t + 1))
      .catch(() => {});
    return TravelTrackingService.getInstance().addActivityChangeListener(() => {
      setActivityTick((t) => t + 1);
    });
  }, [visible, deviceId, circleId, userProfile.name]);

  const ongoingActivity: ActivityLogRecord | null = useMemo(() => {
    if (!isMe || selectedDayIndex !== 0) return null;
    return TravelTrackingService.getInstance().getOngoingActivity();
  }, [isMe, selectedDayIndex, activityTick]);

  const liveTimelineDays = useMemo(() => {
    const baseDays = TravelTrackingService.getInstance().get15DaysTimeline(displayName, planDays);
    if (isMe) return baseDays;
    // For other Nest members, compute accurate per-day event counts strictly from their Firestore routeDays & trips
    return baseDays.map((bundle, idx) => {
      const cloudLogs = Array.isArray(dbRouteDays[bundle.dateKey]) ? dbRouteDays[bundle.dateKey] : [];
      const { dayStart, dayEnd } = getLocalDayRange(idx);
      const dayTrips = dbTrips.filter((t) => {
        const ts = t.createdAt?.toMillis ? t.createdAt.toMillis() : new Date(t.createdAt || t.startTime || 0).getTime();
        return ts >= dayStart && ts < dayEnd && !cloudLogs.some((c: any) => c.id === t.id);
      });
      const events = [
        ...cloudLogs.map((l: any) => ({
          id: l.id || `${bundle.dateKey}-${l.startTime}`,
          type: (l.mode === 'driving' ? 'drove' : 'walked') as any,
          title: `${displayName} ${l.mode === 'driving' ? 'drove' : 'walked'} to ${l.toLocation || 'Destination'}`,
          subtitle: `${l.fromLocation || 'Start'} → ${l.toLocation || 'Destination'}`,
          time: l.timeStr || '',
          timestamp: Number(l.startTime || dayStart),
          dateKey: bundle.dateKey,
          color: l.mode === 'driving' ? '#2F5FD0' : '#10B981',
        })),
        ...dayTrips.map((t: any) => ({
          id: t.id || `trip-${t.startTime}`,
          type: 'drove' as any,
          title: t.title || `${displayName} drove`,
          subtitle: `${t.durationMin || 0} min`,
          time: t.startTime || '',
          timestamp: t.createdAt?.toMillis ? t.createdAt.toMillis() : dayStart,
          dateKey: bundle.dateKey,
          color: '#2F5FD0',
        })),
      ];
      return {
        ...bundle,
        totalTrips: cloudLogs.filter((l: any) => l.mode === 'driving').length + dayTrips.length,
        totalWalks: cloudLogs.filter((l: any) => l.mode === 'walking' || l.mode === 'running').length,
        events,
      };
    });
  }, [displayName, visible, planDays, activityTick, isMe, dbRouteDays, dbTrips]);
  const selectedDayBundle = liveTimelineDays[selectedDayIndex] || liveTimelineDays[0];

  const getModeColor = (m: ActivityMode) =>
    m === 'walking'
      ? '#10B981'
      : m === 'running'
      ? '#EA580C'
      : m === 'metro'
      ? '#0EA5E9'
      : m === 'flying'
      ? '#8B5CF6'
      : avatarBg;

  const dayActivityLogs = useMemo(() => {
    const { dateKey } = getLocalDayRange(selectedDayIndex);
    const cloudLogs = Array.isArray(dbRouteDays[dateKey]) ? (dbRouteDays[dateKey] as ActivityLogRecord[]) : [];
    const safeKey = (l: ActivityLogRecord, idx: number, prefix: string) =>
      l?.id || `${prefix}_${dateKey}_${l?.startTime || 0}_${l?.mode || 'walk'}_${idx}`;
    if (!isMe) {
      return [...cloudLogs].sort((a, b) => (b.startTime || 0) - (a.startTime || 0));
    }
    const localLogs = TravelTrackingService.getInstance().getDayActivityLogs(displayName, selectedDayIndex, member.name);
    const byId = new Map<string, ActivityLogRecord>();
    cloudLogs.forEach((l, idx) => {
      if (l) byId.set(safeKey(l, idx, 'c'), l);
    });
    localLogs.forEach((l, idx) => {
      if (l) byId.set(safeKey(l, idx, 'l'), l);
    });
    return Array.from(byId.values()).sort((a, b) => (b.startTime || 0) - (a.startTime || 0));
  }, [isMe, displayName, selectedDayIndex, member.name, activityTick, dbRouteDays]);

  const eventSegments: MemberEventSegment[] = useMemo(() => {
    const localSegments: MemberEventSegment[] = dayActivityLogs.map((log) => ({
      id: log.id,
      mode: log.mode,
      isOngoing: log.isOngoing,
      fromLocation: log.fromLocation,
      toLocation: log.toLocation,
      time: log.timeStr,
      color: getModeColor(log.mode),
      durationMin: log.durationMin,
      distanceKm: log.distanceKm,
      steps: log.steps,
      topSpeedMph: log.topSpeedMph,
      avgSpeedMph: log.avgSpeedMph,
      topSpeedPoint: log.topSpeedPoint,
      incidents: log.incidents,
      drivingFlags: log.drivingFlags,
      points: log.points,
    }));

    // Merge real Firestore driving trips for the selected day (works for other Nest members too!)
    const { dayStart, dayEnd } = getLocalDayRange(selectedDayIndex);
    const fmtClock = (ms: number) =>
      new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    const fmtClockPart = (raw?: string) => {
      if (!raw) return '';
      const s = String(raw).trim();
      if (/^\d{4}-\d{2}-\d{2}T/.test(s)) {
        const ms = new Date(s).getTime();
        if (Number.isFinite(ms)) return fmtClock(ms);
      }
      return s;
    };
    const fmtRange = (rawRange: string) => {
      const parts = String(rawRange || '')
        .split(/\s*[–—-]\s*(?=\d)/)
        .map((p) => p.trim())
        .filter(Boolean);
      if (parts.length === 2 && (parts[0].includes('T') || parts[1].includes('T'))) {
        const a = fmtClockPart(parts[0]);
        const b = fmtClockPart(parts[1]);
        return a === b ? a : `${a} – ${b}`;
      }
      return fmtClockPart(rawRange);
    };

    const normalizeSegment = (seg: MemberEventSegment): MemberEventSegment => {
      let fromLoc = (seg.fromLocation || '').trim();
      let toLoc = (seg.toLocation || '').trim();
      if ((!fromLoc || fromLoc === 'Origin') && toLoc.includes('→')) {
        const parts = toLoc.split('→').map((s) => s.trim()).filter(Boolean);
        if (parts.length >= 2) {
          fromLoc = parts[0];
          toLoc = parts[parts.length - 1];
        }
      }
      if (toLoc.includes('→')) {
        const parts = toLoc.split('→').map((s) => s.trim()).filter(Boolean);
        if (parts.length >= 2) toLoc = parts[parts.length - 1];
      }

      let durationMin = seg.durationMin;
      let timeLabel = fmtRange(seg.time);
      let topSpeedMph = seg.topSpeedMph || 0;
      const pts = Array.isArray(seg.points) ? seg.points : [];

      if (pts.length >= 2) {
        const firstTs = Number((pts[0] as any)?.timestamp || 0);
        const lastTs = Number((pts[pts.length - 1] as any)?.timestamp || 0);
        if (firstTs > 0 && lastTs > firstTs) {
          const spanMin = Math.max(1, Math.round((lastTs - firstTs) / 60000));
          if (durationMin <= 1 && spanMin > 1) {
            durationMin = spanMin;
          }
          const parts = String(timeLabel || '').split('–').map((s) => s.trim());
          if (parts.length === 2 && parts[0] === parts[1] && spanMin > 1) {
            timeLabel = `${fmtClock(firstTs)} – ${fmtClock(lastTs)}`;
          }
        }
        // Recompute realistic top speed from routePoints if recorded topSpeed is bogus (< 2 mph on a > 0.3km drive)
        if (seg.mode === 'driving' && seg.distanceKm >= 0.3 && topSpeedMph < 2) {
          let maxMps = 0;
          for (const p of pts) {
            const sp = Number((p as any)?.speedMps || 0);
            if (sp > maxMps && sp < 65) maxMps = sp;
          }
          if (maxMps > 1) {
            topSpeedMph = Math.round(maxMps * 2.23694);
          } else if (durationMin > 0) {
            const estMph = Math.round(((seg.distanceKm * 0.621371) / (durationMin / 60)) * 1.25);
            if (estMph >= 2 && estMph <= 95) topSpeedMph = estMph;
          }
        }
      }

      const cleanPlace = (raw: string, fallback: string) => {
        const s = (raw || '').trim();
        if (!s) return fallback;
        // Replace raw "Destination (27.668, 85.369)" or bare coordinates with clean readable label
        if (/^(Origin|Destination)\s*\(\s*-?\d+\.\d+\s*,\s*-?\d+\.\d+\s*\)$/i.test(s)) {
          return s.toLowerCase().startsWith('origin') ? 'Starting Point' : 'Recorded Stop';
        }
        if (/^-?\d+\.\d+\s*,\s*-?\d+\.\d+$/.test(s)) {
          return fallback;
        }
        return s;
      };

      return {
        ...seg,
        fromLocation: cleanPlace(fromLoc, 'Start'),
        toLocation: cleanPlace(toLoc, 'Destination'),
        durationMin,
        time: timeLabel,
        topSpeedMph,
      };
    };

    const tripSegments: MemberEventSegment[] = dbTrips
      .filter((t) => {
        const ts = t.createdAt?.toMillis ? t.createdAt.toMillis() : new Date(t.createdAt || t.startTime || 0).getTime();
        return ts >= dayStart && ts < dayEnd && !localSegments.some((s) => s.id === t.id);
      })
      .map((t) => {
        const startStr = fmtClockPart(t.startTime);
        const endStr = fmtClockPart(t.endTime);
        return {
          id: t.id || `trip-${Math.random().toString(36).slice(2, 7)}`,
          mode: 'driving' as ActivityMode,
          fromLocation: t.startAddress || 'Origin',
          toLocation: t.endAddress || t.title || 'Destination',
          time: startStr && endStr ? (startStr === endStr ? startStr : `${startStr} – ${endStr}`) : (startStr || 'Recorded trip'),
          color: avatarBg,
          durationMin: Number(t.durationMin || 0),
          distanceKm: Number(t.distanceKm || 0),
          topSpeedMph: t.topSpeedKmh ? Math.round(t.topSpeedKmh * 0.621371) : Number(t.topSpeedMph || 0),
          avgSpeedMph: t.avgSpeedKmh ? Math.round(t.avgSpeedKmh * 0.621371) : Number(t.avgSpeedMph || 0),
          drivingFlags: {
            hardBraking: Number(t.hardBraking || 0),
            rapidAccel: Number(t.rapidAccel || 0),
            highSpeed: Number(t.highSpeed || 0),
            phoneUsage: Number(t.phoneUsageMin || 0),
            accidents: Number(t.accidents || 0),
          },
          points: Array.isArray(t.routePoints) ? t.routePoints : [],
        };
      });

    // Normalize & deduplicate segments with identical time + distance + mode
    const seenKeys = new Set<string>();
    const combined: MemberEventSegment[] = [];
    for (const rawSeg of [...localSegments, ...tripSegments]) {
      const seg = normalizeSegment(rawSeg);
      const dedupeKey = `${seg.mode}|${seg.time}|${seg.distanceKm.toFixed(1)}`;
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);
      combined.push(seg);
    }
    return combined;
  }, [dayActivityLogs, dbTrips, selectedDayIndex, avatarBg]);

  useEffect(() => {
    if (!visible || !member) return;
    const targetCircleId = member.circle_id || circleId;
    if (!targetCircleId) return;

    // 1. Real-time Firestore driving trips listener
    const unsubTrips = FirebaseService.listenUserTrips(targetCircleId, member.user_id, (trips) => {
      if (Array.isArray(trips)) setDbTrips(trips);
    });

    // 2. Fallback REST trips fetch
    ApiService.getUserTrips(member.user_id)
      .then((res) => {
        const list = Array.isArray(res) ? res : res?.trips;
        if (Array.isArray(list) && list.length > 0) {
          setDbTrips((prev) => (prev.length > 0 ? prev : list));
        }
      })
      .catch(() => {});

    // 3. Real-time Firebase timeline listener
    const unsubTimeline = FirebaseService.listenUserTimeline(targetCircleId, member.user_id, (events: CloudTimelineEvent[]) => {
      setCloudTimeline(events || []);
    });

    // 4. Real-time Firebase routeDays listener (15/30-day activity routes for other members!)
    const unsubRouteDays = FirebaseService.listenUserRouteDays(targetCircleId, member.user_id, (daysMap) => {
      setDbRouteDays(daysMap || {});
    });

    return () => {
      unsubTrips();
      unsubTimeline();
      unsubRouteDays();
    };
  }, [visible, member?.user_id, member?.circle_id, circleId]);

  // Driving Summary Telemetry Data (STRICTLY real data for the selected day + live active trip)
  const dayDrivingLogs = useMemo(
    () => eventSegments.filter((l) => l.mode === 'driving'),
    [eventSegments]
  );
  const aggregatedDrive = useMemo(() => {
    if (dayDrivingLogs.length === 0) return null;
    const totalDistKm = dayDrivingLogs.reduce((acc, d) => acc + (d.distanceKm || 0), 0);
    const totalMin = dayDrivingLogs.reduce((acc, d) => acc + (d.durationMin || 0), 0);
    const maxMph = Math.max(...dayDrivingLogs.map((d) => d.topSpeedMph || 0));
    const avgList = dayDrivingLogs.filter((d) => (d.avgSpeedMph || 0) > 0);
    const avgMph =
      avgList.length > 0
        ? Math.round(avgList.reduce((acc, d) => acc + (d.avgSpeedMph || 0), 0) / avgList.length)
        : 0;
    const hardBraking = dayDrivingLogs.reduce((acc, d) => acc + (d.drivingFlags?.hardBraking || 0), 0);
    const rapidAccel = dayDrivingLogs.reduce((acc, d) => acc + (d.drivingFlags?.rapidAccel || 0), 0);
    const highSpeed = dayDrivingLogs.reduce((acc, d) => acc + (d.drivingFlags?.highSpeed || 0), 0);
    const phoneUsage = dayDrivingLogs.reduce((acc, d) => acc + (d.drivingFlags?.phoneUsage || 0), 0);
    const accidents = dayDrivingLogs.reduce((acc, d) => acc + (d.drivingFlags?.accidents || 0), 0);
    const score = Math.max(
      0,
      Math.min(100, 100 - hardBraking * 6 - rapidAccel * 4 - highSpeed * 7 - phoneUsage * 3 - accidents * 25)
    );
    return { totalDistKm, totalMin, maxMph, avgMph, hardBraking, rapidAccel, highSpeed, phoneUsage, accidents, score };
  }, [dayDrivingLogs]);

  const isMeDriving = isMe && selectedDayIndex === 0 && activeTrip && activeTrip.isActive;
  const userTripToDisplay = isMe
    ? (latestTrip || (dbTrips.length > 0 ? dbTrips[0] : null))
    : (dbTrips.length > 0 ? dbTrips[0] : null);
  const hasDayDrives = Boolean(isMeDriving || aggregatedDrive);

  const liveSafetyScore = isMeDriving
    ? Math.max(
        0,
        Math.min(
          100,
          100 -
            (activeTrip!.hardBrakingEvents || 0) * 6 -
            (activeTrip!.rapidAccelEvents || 0) * 4 -
            (activeTrip!.highSpeedEvents || 0) * 7 -
            (activeTrip!.phoneUsageEvents || 0) * 3 -
            (activeTrip!.accidentEvents || 0) * 25
        )
      )
    : aggregatedDrive
    ? aggregatedDrive.score
    : null;

  const drivingSummary = {
    tripRange: isMeDriving
      ? 'Current Drive · Live Telematics'
      : aggregatedDrive
      ? `${selectedDayBundle?.dateLabel || 'Today'} · ${dayDrivingLogs.length} drive${dayDrivingLogs.length > 1 ? 's' : ''}`
      : `${selectedDayBundle?.dateLabel || 'Today'} · No drives recorded`,
    phoneUsage: isMeDriving
      ? activeTrip!.phoneUsageEvents || 0
      : aggregatedDrive?.phoneUsage ?? 0,
    hardBraking: isMeDriving
      ? activeTrip!.hardBrakingEvents || 0
      : aggregatedDrive?.hardBraking ?? 0,
    rapidAccel: isMeDriving
      ? activeTrip!.rapidAccelEvents || 0
      : aggregatedDrive?.rapidAccel ?? 0,
    highSpeed: isMeDriving
      ? activeTrip!.highSpeedEvents || 0
      : aggregatedDrive?.highSpeed ?? 0,
    accidents: isMeDriving
      ? activeTrip!.accidentEvents || 0
      : aggregatedDrive?.accidents ?? 0,
    totalDistance: isMeDriving
      ? `${((activeTrip!.distanceMeters || 0) / 1609.34).toFixed(1)} mi`
      : aggregatedDrive
      ? `${(aggregatedDrive.totalDistKm * 0.621371).toFixed(1)} mi`
      : '0.0 mi',
    totalTime: isMeDriving
      ? `${Math.max(1, Math.round((Date.now() - activeTrip!.startTime) / 60000))} min`
      : aggregatedDrive
      ? `${aggregatedDrive.totalMin} min`
      : '0 min',
    maxSpeed: isMeDriving
      ? `${Math.round(activeTrip!.topSpeedMps * 2.23694)} mph`
      : aggregatedDrive
      ? `${aggregatedDrive.maxMph} mph`
      : '0 mph',
    avgSpeed: isMeDriving
      ? `${Math.round(
          (activeTrip!.speedReadings.length > 0
            ? activeTrip!.speedReadings.reduce((a, b) => a + b, 0) / activeTrip!.speedReadings.length
            : activeTrip!.lastSpeedMps) * 2.23694
        )} mph`
      : aggregatedDrive
      ? `${aggregatedDrive.avgMph} mph`
      : '0 mph',
    safetyScore: liveSafetyScore,
    badgeLabel: !hasDayDrives
      ? 'No Drives'
      : (liveSafetyScore ?? 0) >= 90
      ? 'Safe Driver'
      : (liveSafetyScore ?? 0) >= 75
      ? 'Moderate'
      : 'Caution',
  };

  // Draggable Animated Sheet Height
  const startH = initialExpanded ? expandedHeight : peekHeight;
  const sheetHeight = useRef(new Animated.Value(startH)).current;
  const currentHeightRef = useRef<number>(startH);
  const [isExpanded, setIsExpanded] = useState<boolean>(!!initialExpanded);
  const isExpandedRef = useRef<boolean>(!!initialExpanded);
  isExpandedRef.current = isExpanded;

  useEffect(() => {
    setIsRouteActive(isTravelRouteActive);
  }, [isTravelRouteActive]);

  useEffect(() => {
    if (!visible) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [visible, onClose]);

  useEffect(() => {
    if (visible) {
      const targetH = initialExpanded ? expandedHeight : peekHeight;
      currentHeightRef.current = targetH;
      setIsExpanded(!!initialExpanded);
      sheetHeight.setValue(targetH);
    } else {
      setIsListening(false);
      setIsSpeaking(false);
    }
  }, [visible, initialExpanded, peekHeight, expandedHeight]);

  // PanResponder for dragging the sheet bigger or smaller
  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onStartShouldSetPanResponderCapture: () => false,
      onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dy) > 4,
      onMoveShouldSetPanResponderCapture: (_, gesture) => Math.abs(gesture.dy) > 4,
      onPanResponderMove: (_, gesture) => {
        const newH = currentHeightRef.current - gesture.dy;
        if (newH >= peekRef.current * 0.7 && newH <= expandedRef.current + 25) {
          sheetHeight.setValue(newH);
        }
      },
      onPanResponderRelease: (_, gesture) => {
        if (!isExpandedRef.current) {
          if (gesture.dy < -35) {
            // Dragged UP from peek -> Expand full!
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            Animated.spring(sheetHeight, {
              toValue: expandedRef.current,
              useNativeDriver: false,
              bounciness: 4,
            }).start(() => {
              currentHeightRef.current = expandedRef.current;
              isExpandedRef.current = true;
              setIsExpanded(true);
            });
          } else if (gesture.dy > 50) {
            // Dragged DOWN from peek -> Close!
            onClose();
          } else {
            // Return to peek
            Animated.spring(sheetHeight, {
              toValue: peekRef.current,
              useNativeDriver: false,
              bounciness: 4,
            }).start(() => {
              currentHeightRef.current = peekRef.current;
            });
          }
        } else {
          // Currently expanded
          if (gesture.dy > 50) {
            // Dragged DOWN from expanded -> Shrink to peek!
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            Animated.spring(sheetHeight, {
              toValue: peekRef.current,
              useNativeDriver: false,
              bounciness: 4,
            }).start(() => {
              currentHeightRef.current = peekRef.current;
              isExpandedRef.current = false;
              setIsExpanded(false);
            });
          } else {
            // Return to expanded
            Animated.spring(sheetHeight, {
              toValue: expandedRef.current,
              useNativeDriver: false,
              bounciness: 4,
            }).start(() => {
              currentHeightRef.current = expandedRef.current;
            });
          }
        }
      },
    })
  ).current;

  const handleShareLocation = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      const lat = member.last_location?.latitude ?? 28.188;
      const lng = member.last_location?.longitude ?? 84.062;
      const mapUrl = `https://maps.google.com/?q=${lat},${lng}`;
      await Share.share({
        title: `${displayName}'s Location`,
        message: `${displayName}'s current location: ${mapUrl} (${locationName}) · Shared via SafeFamily`,
      });
    } catch (e) {
      console.log('Share error', e);
    }
  };

  const toggleExpand = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const targetH = isExpanded ? peekRef.current : expandedRef.current;
    Animated.spring(sheetHeight, {
      toValue: targetH,
      useNativeDriver: false,
      bounciness: 4,
    }).start(() => {
      currentHeightRef.current = targetH;
      setIsExpanded(!isExpanded);
    });
  };

  const handleScroll = (event: any) => {
    const offsetY = event.nativeEvent.contentOffset.y;
    // On scrolling up when in peek mode, smoothly spring expand to full without any jitter
    if (!isExpanded && offsetY > 6) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      Animated.spring(sheetHeight, {
        toValue: expandedRef.current,
        useNativeDriver: false,
        bounciness: 4,
      }).start(() => {
        currentHeightRef.current = expandedRef.current;
        setIsExpanded(true);
      });
    }
  };

  const handleTimeRangeChange = (range: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSelectedTimeRange(range);
    if (isRouteActive && onToggleTravelRoute) {
      onToggleTravelRoute(member, range, true);
    }
  };

  const handleToggleRoute = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const nextState = !isRouteActive;
    setIsRouteActive(nextState);
    if (onToggleTravelRoute) {
      onToggleTravelRoute(member, selectedTimeRange, nextState);
    }
  };

  const handleEmergencyListen = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    setAudioModalMode('listen');
    setIsAudioModalOpen(true);
  };

  const handleEmergencySpeak = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    setAudioModalMode('speak');
    setIsAudioModalOpen(true);
  };

  const handleMessage = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (onOpenChat) {
      onClose();
      onOpenChat(member);
      return;
    }
    showDialog({
      title: 'In-App Chat',
      message: `Open Inbox from the top bar to message ${displayName} directly inside OUR NEST.`,
      type: 'info',
    });
  };

  const handleDirections = () => {
    if (onDirections) {
      onDirections(member);
    } else if (member.last_location) {
      const { latitude, longitude } = member.last_location;
      Linking.openURL(`geo:${latitude},${longitude}?q=${latitude},${longitude}(${encodeURIComponent(displayName)})`);
    }
  };

  const handleRingPhone = () => {
    showDialog({
      title: `Ring ${displayName}'s Phone`,
      message: `Would you like to send a loud sound to ${displayName}'s device even if on silent?`,
      type: 'warning',
      buttons: [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Ring Phone',
          style: 'destructive',
          onPress: () => {
            showDialog({
              title: 'Ringing Phone...',
              message: `Playing loud alarm on ${displayName}'s phone.`,
              type: 'info',
            });
          },
        },
      ],
    });
  };

  if (!visible) return null;

  return (
    <View style={styles.sheetOverlay} pointerEvents="box-none">
      {/* Draggable Modal Bottom Sheet */}
      <Animated.View
        style={[
          styles.sheetContainer,
          isDark && { backgroundColor: themeColors.surface, borderTopWidth: 1, borderColor: themeColors.border },
          { height: sheetHeight },
          isWide && { width: '100%', maxWidth: 600, alignSelf: 'center' },
        ]}
      >
        {/* 1. Drag Handle Tab: Clean bar for dragging up/down with minimal top spacing */}
        <View style={styles.dragHandleWrapper} {...panResponder.panHandlers}>
          <View style={styles.dragHandle} />
        </View>

        <ModalScrollView
          refreshTrigger={modalShowTick}
          style={styles.scrollContent}
          contentContainerStyle={styles.scrollContentContainer}
          showsVerticalScrollIndicator={false}
          scrollEventThrottle={16}
          onScroll={handleScroll}
        >
          {/* ============================================================ */}
          {/* 1. NAME BANNER WITH CANCEL BUTTON ON RIGHT & STATUS THINGS   */}
          {/* ============================================================ */}
          <View style={styles.memberBannerCard}>
            <View style={styles.memberHeaderCard}>
              {/* Avatar with Superscript Ghost Button Badge on top-right */}
              <View style={styles.avatarWrapper}>
                <View style={[styles.avatarCircle, { backgroundColor: avatarBg, overflow: 'hidden' }]}>
                  {avatarUrl ? (
                    <Image source={{ uri: avatarUrl }} style={StyleSheet.absoluteFillObject} resizeMode="cover" />
                  ) : (
                    <Text style={styles.avatarInitial}>{initial}</Text>
                  )}
                </View>

                {/* Superscript badge: Ghost Mode for self, Heat Map for other circle members */}
                {isMe ? (
                  <TouchableOpacity
                    style={[
                      styles.ghostAvatarBadge,
                      ghostMode.enabled && styles.ghostAvatarBadgeActive,
                    ]}
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setIsGhostModalOpen(true);
                    }}
                    activeOpacity={0.75}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Svg
                      width={12}
                      height={12}
                      viewBox="0 0 24 24"
                      fill={ghostMode.enabled ? '#7C3AED' : 'none'}
                      stroke={ghostMode.enabled ? '#FFFFFF' : '#475569'}
                      strokeWidth={2.4}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <Path d="M9 10h.01M15 10h.01M12 2a8 8 0 0 0-8 8v12l3-2 3 2 2-1 2 1 3-2 3 2V10a8 8 0 0 0-8-8z" />
                    </Svg>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    style={[styles.ghostAvatarBadge, styles.heatAvatarBadge]}
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setIsHeatmapModalOpen(true);
                    }}
                    activeOpacity={0.75}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Svg
                      width={12}
                      height={12}
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="#EA580C"
                      strokeWidth={2.4}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <Path d="M12 2c1 3 4 4.5 4 8a4 4 0 1 1-8 0c0-1.5.5-3 1.5-4.5C9.5 7 11 8 11 8s-.5-3 1-6z" />
                    </Svg>
                  </TouchableOpacity>
                )}
              </View>

              <View style={styles.memberInfoCol}>
                <Text style={styles.memberName} numberOfLines={1}>{displayName}</Text>

                {/* Status Pill (hidden for self — no "Here · Live GPS" clutter) */}
                {!isMe && !!statusText && (
                  <View style={styles.statusPill}>
                    <Svg
                      width={15}
                      height={15}
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="#0F7F72"
                      strokeWidth={3}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <Path d="m5 12.5 4.5 4.5L19 7.5" />
                    </Svg>
                    <Text style={styles.statusPillText}>{statusText}</Text>
                  </View>
                )}
              </View>

              {/* Cancel Button right next to member detail informations */}
              <TouchableOpacity
                style={styles.cancelButton}
                activeOpacity={0.75}
                onPress={onClose}
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              >
                <Svg
                  width={18}
                  height={18}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke={isDark ? '#F1F5F9' : '#17203A'}
                  strokeWidth={2.4}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <Path d="M18 6L6 18M6 6l12 12" />
                </Svg>
              </TouchableOpacity>
            </View>

            {/* Status Telemetry Ribbon */}
            <View style={styles.statusRibbonRow}>
              <View style={styles.statusRibbonItem}>
                <Svg width={15} height={15} viewBox="0 0 24 24" fill="none">
                  <Rect x="2" y="7" width="16" height="10" rx="2" stroke={batteryColor} strokeWidth={2} />
                  <Path d="M18 10h1.5a1.5 1.5 0 0 1 1.5 1.5v1a1.5 1.5 0 0 1-1.5 1.5H18" stroke={batteryColor} strokeWidth={2} />
                  <Rect x="4" y="9" width={Math.max(1, Math.round(12 * (battery / 100)))} height="6" rx="1" fill={batteryColor} />
                </Svg>
                <Text style={[styles.statusRibbonText, { color: batteryColor }]}>{battery}%</Text>
              </View>

              <View style={styles.ribbonDivider} />

              <View style={styles.statusRibbonItem}>
                <View style={{ marginRight: 5 }}>
                  <ModeLineIcon mode={motionMode} size={14} color="#2F5FD0" />
                </View>
                <Text style={styles.statusRibbonText}>{motionLabel}</Text>
              </View>

              <View style={styles.ribbonDivider} />

              <View style={styles.statusRibbonItem}>
                <Svg width={15} height={15} viewBox="0 0 24 24" fill="none">
                  <Path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" stroke="#0F7F72" strokeWidth={2} />
                </Svg>
                <Text style={[styles.statusRibbonText, { maxWidth: 105 }]} numberOfLines={1}>
                  {locationName}
                </Text>
              </View>
            </View>
          </View>

          {/* ============================================================ */}
          {/* 2. QUICK ACTIONS ROW (Directions, Message, Ring, Share)       */}
          {/*    Placed above Emergency Safety Tools with Share button      */}
          {/* ============================================================ */}
          <View style={styles.actionsRow}>
            {/* Directions */}
            <TouchableOpacity
              style={[styles.actionBtn, styles.actionBtnPrimary]}
              activeOpacity={0.85}
              onPress={handleDirections}
            >
              <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
                <Path
                  d="m3 11 19-9-9 19-2-8-8-2z"
                  fill="#FFFFFF"
                  stroke="#FFFFFF"
                  strokeWidth={1.5}
                  strokeLinejoin="round"
                />
              </Svg>
              <Text style={styles.actionBtnPrimaryText}>Directions</Text>
            </TouchableOpacity>

            {/* Message */}
            <TouchableOpacity
              style={styles.actionBtn}
              activeOpacity={0.8}
              onPress={handleMessage}
            >
              <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
                <Path
                  d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"
                  stroke={isDark ? '#E2E8F0' : '#17203A'}
                  strokeWidth={2.2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </Svg>
              <Text style={styles.actionBtnText}>Message</Text>
            </TouchableOpacity>

            {/* Ring */}
            <TouchableOpacity
              style={styles.actionBtn}
              activeOpacity={0.8}
              onPress={handleRingPhone}
            >
              <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
                <Path
                  d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"
                  stroke={isDark ? '#E2E8F0' : '#17203A'}
                  strokeWidth={2.2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <Path d="M13.73 21a2 2 0 0 1-3.46 0" stroke={isDark ? '#E2E8F0' : '#17203A'} strokeWidth={2.2} />
              </Svg>
              <Text style={styles.actionBtnText}>Ring</Text>
            </TouchableOpacity>

            {/* Share Location (Replaced Check In) */}
            <TouchableOpacity
              style={styles.actionBtn}
              activeOpacity={0.8}
              onPress={handleShareLocation}
            >
              <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                <Circle cx="18" cy="5" r="3" />
                <Circle cx="6" cy="12" r="3" />
                <Circle cx="18" cy="19" r="3" />
                <Path d="m8.59 13.51 6.83 3.98M15.41 6.51l-6.82 3.98" />
              </Svg>
              <Text style={[styles.actionBtnText, { color: '#2F5FD0' }]}>Share</Text>
            </TouchableOpacity>
          </View>

          {/* ============================================================ */}
          {/* 2. EMERGENCY BUTTONS FOR KIDS (Requested order: 2nd)          */}
          {/* ============================================================ */}
            {isKid && (
              <View style={styles.emergencyContainer}>
                <View style={styles.emergencyHeaderRow}>
                  <View style={styles.emergencyIconShield}>
                    <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
                      <Path
                        d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"
                        fill="#D32F2F"
                      />
                    </Svg>
                  </View>
                  <Text style={styles.emergencySectionTitle}>Safety Tools</Text>
                  <View style={styles.emergencyActiveBeacon} />
                </View>

                <View style={styles.emergencyButtonsRow}>
                  {/* Emergency Listen Button */}
                  <TouchableOpacity
                    style={[
                      styles.emergencyBtn,
                      styles.emergencyListenBtn,
                      isListening && styles.emergencyBtnActiveListen,
                    ]}
                    onPress={handleEmergencyListen}
                    activeOpacity={0.8}
                  >
                    <View style={[styles.emergencyBtnIconCircle, isListening && { backgroundColor: '#FFCDD2' }]}>
                      <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
                        <Path
                          d="M3 18v-6a9 9 0 0 1 18 0v6"
                          stroke="#C62828"
                          strokeWidth={2.4}
                          strokeLinecap="round"
                        />
                        <Path
                          d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"
                          fill="#C62828"
                        />
                      </Svg>
                    </View>
                    <View style={styles.emergencyBtnTextCol}>
                      <Text style={styles.emergencyListenTitle} numberOfLines={1}>Listen</Text>
                      <Text style={styles.emergencyBtnSubtext} numberOfLines={1}>Stealth audio</Text>
                    </View>
                  </TouchableOpacity>

                  {/* Emergency Speak Button */}
                  <TouchableOpacity
                    style={[styles.emergencyBtn, styles.emergencySpeakBtn]}
                    onPress={handleEmergencySpeak}
                    activeOpacity={0.8}
                  >
                    <View style={[styles.emergencyBtnIconCircle, { backgroundColor: '#FFE082' }]}>
                      <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
                        <Path
                          d="m3 11 18-5v12L3 13v-2z"
                          fill="#E65100"
                        />
                        <Path
                          d="M11.6 16.8a3 3 0 1 1-5.8-1.6"
                          stroke="#E65100"
                          strokeWidth={2}
                          strokeLinecap="round"
                        />
                      </Svg>
                    </View>
                    <View style={styles.emergencyBtnTextCol}>
                      <Text style={styles.emergencySpeakTitle} numberOfLines={1}>Speak</Text>
                      <Text style={styles.emergencyBtnSubtext} numberOfLines={1}>Loudspeaker</Text>
                    </View>
                  </TouchableOpacity>
                </View>

                {/* Kids App Control & Screen Time Quick Access */}
                <TouchableOpacity
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    backgroundColor: '#F5F3FF',
                    borderRadius: 14,
                    paddingVertical: 10,
                    paddingHorizontal: 12,
                    borderWidth: 1,
                    borderColor: '#DDD6FE',
                    gap: 8,
                    overflow: 'hidden',
                  }}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    setIsAppControlModalOpen(true);
                  }}
                  activeOpacity={0.82}
                >
                  <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#7C3AED" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round">
                      <Rect x="5" y="2" width="14" height="20" rx="3" />
                      <Path d="M12 18h.01M9 9l2 2 4-4" />
                    </Svg>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={{ fontFamily: 'Fredoka-SemiBold', fontSize: 13.5, color: '#5B21B6' }} numberOfLines={1}>
                        App Control & Screen Time
                      </Text>
                      <Text style={{ fontFamily: 'Nunito-Bold', fontSize: 11, color: '#7C3AED' }} numberOfLines={1}>
                        Allowed apps & daily limits
                      </Text>
                    </View>
                  </View>
                  <Text style={{ flexShrink: 0, fontFamily: 'Nunito-ExtraBold', fontSize: 12.5, color: '#7C3AED' }}>Manage ›</Text>
                </TouchableOpacity>
              </View>
            )}

            {/* ============================================================ */}
            {/* 5. PER-EVENT ROUTE CARDS (Most Recent on Top)                */}
            {/* ============================================================ */}
            <View style={styles.eventsSectionHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={styles.timelineHeader}>Activity Routes</Text>
                <TouchableOpacity
                  style={styles.planBadgeBtn}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    setPlanDays((prev) => (prev === 15 ? 30 : 15));
                    setSelectedDayIndex(0);
                  }}
                  activeOpacity={0.75}
                >
                  <Text style={styles.planBadgeText}>{planDays}D Plan</Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  setIsTimelineHistoryModalOpen(true);
                }}
                activeOpacity={0.75}
              >
                <Text style={styles.timelineHistoryPill}>See More ›</Text>
              </TouchableOpacity>
            </View>

            {/* Horizontal Day Selector (1 day at a time up to 15/30 days) */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.daysScroller}
            >
              {liveTimelineDays.map((bundle, idx) => {
                const isSelected = idx === selectedDayIndex;
                return (
                  <TouchableOpacity
                    key={bundle.dateKey}
                    style={[styles.daySelectChip, isSelected && styles.daySelectChipActive]}
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setSelectedDayIndex(idx);
                    }}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.daySelectText, isSelected && styles.daySelectTextActive]}>
                      {bundle.dateLabel}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {/* Event Route Cards (Live Ongoing Activity + Confirmed Journeys, capped at 10 + See More) */}
            <View style={styles.eventCardsStack}>
              {ongoingActivity && (
                <View style={[styles.eventRouteCard, styles.ongoingCardHighlight]}>
                  <View style={styles.eventRouteHeader}>
                    <View style={[styles.eventModeBadge, { backgroundColor: adaptColorForDark('#DCFCE7', isDark, 'input'), borderWidth: 1, borderColor: 'rgba(16, 185, 129, 0.3)' }]}>
                      <ModeLineIcon mode={ongoingActivity.mode} size={16} color="#059669" />
                    </View>
                    <View style={styles.eventFromToWrap}>
                      <Text style={styles.eventLocText} numberOfLines={1}>{ongoingActivity.fromLocation}</Text>
                      <Svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="#10B981" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
                        <Path d="M5 12h14M13 6l6 6-6 6" />
                      </Svg>
                      <Text style={[styles.eventLocText, { color: '#059669' }]} numberOfLines={1}>Ongoing ({ongoingActivity.mode})</Text>
                    </View>
                    <View style={styles.liveOngoingBadge}>
                      <View style={styles.timelineLiveDot} />
                      <Text style={styles.timelineLiveText}>LIVE</Text>
                    </View>
                  </View>

                  <MiniRouteMapPreview
                    points={ongoingActivity.points}
                    color="#10B981"
                    mode={ongoingActivity.mode === 'walking' || ongoingActivity.mode === 'running' ? 'walking' : 'driving'}
                    height={110}
                    onPlay={() => {
                      setPlaybackEventPoints(ongoingActivity.points);
                      setPlaybackEventMode(ongoingActivity.mode === 'walking' || ongoingActivity.mode === 'running' ? 'walking' : 'driving');
                      setPlaybackTopSpeedPoint(ongoingActivity.topSpeedPoint);
                      setPlaybackIncidents(ongoingActivity.incidents);
                      setIsRoutePlaybackOpen(true);
                    }}
                  />

                  <View style={styles.activityMetricsFooter}>
                    <View style={styles.metricChipRow}>
                      <ClockLineIcon size={12} color="#475569" />
                      <Text style={styles.metricChipText}>{ongoingActivity.durationMin}m</Text>
                    </View>
                    <View style={styles.metricChipRow}>
                      <DistanceLineIcon size={12} color="#475569" />
                      <Text style={styles.metricChipText}>{ongoingActivity.distanceKm.toFixed(2)} km</Text>
                    </View>
                    {ongoingActivity.steps !== undefined && (
                      <View style={styles.metricChipRow}>
                        <StepsLineIcon size={12} color="#475569" />
                        <Text style={styles.metricChipText}>{ongoingActivity.steps.toLocaleString()} steps</Text>
                      </View>
                    )}
                    {ongoingActivity.mode === 'driving' && (
                      <View style={styles.metricChipRow}>
                        <FlagLineIcon size={12} color="#EF4444" />
                        <Text style={styles.metricChipText}>
                          {(ongoingActivity.drivingFlags?.hardBraking || 0) +
                            (ongoingActivity.drivingFlags?.rapidAccel || 0) +
                            (ongoingActivity.drivingFlags?.highSpeed || 0) +
                            (ongoingActivity.drivingFlags?.accidents || 0)} flags
                        </Text>
                      </View>
                    )}
                  </View>
                </View>
              )}

              {eventSegments.slice(0, visibleRoutesLimit).map((seg) => {
                const modeBg =
                  seg.mode === 'walking'
                    ? '#ECFDF5'
                    : seg.mode === 'running'
                    ? '#FFF7ED'
                    : seg.mode === 'metro'
                    ? '#E0F2FE'
                    : seg.mode === 'flying'
                    ? '#F5F3FF'
                    : '#EFF6FF';
                const modeStroke =
                  seg.mode === 'walking'
                    ? '#10B981'
                    : seg.mode === 'running'
                    ? '#EA580C'
                    : seg.mode === 'metro'
                    ? '#0284C7'
                    : seg.mode === 'flying'
                    ? '#7C3AED'
                    : '#2F5FD0';
                const fadedBorder =
                  seg.mode === 'walking'
                    ? 'rgba(16, 185, 129, 0.28)'
                    : seg.mode === 'running'
                    ? 'rgba(234, 88, 12, 0.28)'
                    : seg.mode === 'metro'
                    ? 'rgba(2, 132, 199, 0.28)'
                    : seg.mode === 'flying'
                    ? 'rgba(124, 58, 237, 0.28)'
                    : 'rgba(47, 95, 208, 0.26)';

                const flagTotal =
                  (seg.drivingFlags?.hardBraking || 0) +
                  (seg.drivingFlags?.rapidAccel || 0) +
                  (seg.drivingFlags?.highSpeed || 0) +
                  (seg.drivingFlags?.accidents || 0);

                return (
                  <View
                    key={seg.id}
                    style={[
                      styles.eventRouteCard,
                      isDark && { backgroundColor: themeColors.card },
                      {
                        borderWidth: 1.5,
                        borderColor: fadedBorder,
                        shadowColor: modeStroke,
                        shadowOpacity: 0.08,
                      },
                    ]}
                  >
                    <View style={styles.eventRouteHeader}>
                      <View style={[styles.eventModeBadge, { backgroundColor: adaptColorForDark(modeBg, isDark, 'input'), borderWidth: 1, borderColor: fadedBorder }]}>
                        <ModeLineIcon mode={seg.mode} size={16} color={modeStroke} />
                      </View>

                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={styles.eventLocText} numberOfLines={2}>
                          {seg.fromLocation} {'→'} {seg.toLocation}
                        </Text>
                        <Text style={styles.eventTimeLabel} numberOfLines={1}>
                          {seg.time}
                        </Text>
                      </View>
                    </View>

                    <MiniRouteMapPreview
                      points={seg.points}
                      color={seg.color}
                      mode={seg.mode === 'walking' || seg.mode === 'running' ? 'walking' : 'driving'}
                      height={112}
                      onPlay={() => {
                        setPlaybackEventPoints(seg.points);
                        setPlaybackEventMode(seg.mode === 'walking' || seg.mode === 'running' ? 'walking' : 'driving');
                        setPlaybackTopSpeedPoint(seg.topSpeedPoint);
                        setPlaybackIncidents(seg.incidents);
                        setIsRoutePlaybackOpen(true);
                      }}
                    />

                    {/* Bottom Metrics Footer Strip (Line-Art Icons) */}
                    <View style={styles.activityMetricsFooter}>
                      <View style={styles.metricChipRow}>
                        <ClockLineIcon size={12} color="#475569" />
                        <Text style={styles.metricChipText}>{seg.durationMin}m</Text>
                      </View>
                      <View style={styles.metricChipRow}>
                        <DistanceLineIcon size={12} color="#475569" />
                        <Text style={styles.metricChipText}>{seg.distanceKm.toFixed(1)} km</Text>
                      </View>
                      {(seg.mode === 'walking' || seg.mode === 'running') && seg.steps !== undefined && (
                        <View style={styles.metricChipRow}>
                          <StepsLineIcon size={12} color="#475569" />
                          <Text style={styles.metricChipText}>{seg.steps.toLocaleString()} steps</Text>
                        </View>
                      )}
                      {seg.mode === 'driving' && (
                        <>
                          <View style={[styles.metricChipRow, flagTotal > 0 && styles.metricChipAlert]}>
                            {flagTotal === 0 ? (
                              <CheckLineIcon size={12} color="#10B981" />
                            ) : (
                              <FlagLineIcon size={12} color="#B45309" />
                            )}
                            <Text style={[styles.metricChipText, flagTotal > 0 && { color: '#B45309' }]}>
                              {flagTotal === 0 ? '0 flags' : `${flagTotal} flag${flagTotal > 1 ? 's' : ''}`}
                            </Text>
                          </View>
                          {seg.topSpeedMph ? (
                            <View style={styles.metricChipRow}>
                              <SpeedLineIcon size={12} color="#2F5FD0" />
                              <Text style={styles.metricChipText}>Top {seg.topSpeedMph} mph</Text>
                            </View>
                          ) : null}
                        </>
                      )}
                      {(seg.mode === 'metro' || seg.mode === 'flying') && seg.avgSpeedMph ? (
                        <View style={styles.metricChipRow}>
                          <ZapLineIcon size={12} color="#F59E0B" />
                          <Text style={styles.metricChipText}>Avg {seg.avgSpeedMph} mph</Text>
                        </View>
                      ) : null}
                    </View>
                  </View>
                );
              })}

              {!ongoingActivity && eventSegments.length === 0 && (
                <View style={[styles.eventRouteCard, { alignItems: 'center', paddingVertical: 18, borderWidth: 1, borderColor: isDark ? themeColors.border : '#E2E8F0' }]}>
                  <Text style={{ fontFamily: 'Fredoka-SemiBold', fontSize: 13.5, color: isDark ? '#CBD5E1' : '#475569' }}>
                    No routes recorded for {selectedDayBundle?.dateLabel || 'this day'}
                  </Text>
                  <Text style={{ fontFamily: 'Nunito-SemiBold', fontSize: 11.5, color: '#64748B', marginTop: 3, textAlign: 'center' }}>
                    Trips appear automatically once movement is detected
                  </Text>
                </View>
              )}

              {eventSegments.length > visibleRoutesLimit && (
                <TouchableOpacity
                  style={styles.seeMoreRoutesBtn}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    setVisibleRoutesLimit((prev) => prev + 10);
                  }}
                  activeOpacity={0.82}
                >
                  <Text style={styles.seeMoreRoutesText}>
                    See More ({eventSegments.length - visibleRoutesLimit} more)
                  </Text>
                </TouchableOpacity>
              )}
            </View>

            {/* ============================================================ */}
            {/* 4. DRIVING SUMMARY (Requested order: 3rd after travel hist)   */}
            {/* ============================================================ */}
            <View style={[styles.drivingSummaryCard, isDark && { backgroundColor: themeColors.card, borderColor: themeColors.border }]}>
              <View style={styles.drivingSummaryHeaderRow}>
                <View style={styles.drivingCarIconCircle}>
                  <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                    <Path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.5 2.8C2 10.9 2 11 2 11.2V16c0 .6.4 1 1 1h2" />
                    <Circle cx="7" cy="17" r="2" />
                    <Path d="M9 17h6" />
                    <Circle cx="17" cy="17" r="2" />
                  </Svg>
                </View>

                <View style={{ flex: 1 }}>
                  <Text style={styles.drivingSummaryTitle}>Driving Summary</Text>
                  <Text style={styles.drivingSummarySub}>{drivingSummary.tripRange}</Text>
                </View>

                <View style={[styles.drivingSafetyScorePill, !hasDayDrives && { backgroundColor: adaptColorForDark('#F1F5F9', isDark, 'input') }]}>
                  <Text style={[styles.drivingSafetyScoreText, !hasDayDrives && { color: isDark ? '#CBD5E1' : '#64748B' }]}>
                    {drivingSummary.badgeLabel}
                    {drivingSummary.safetyScore !== null ? ` · ${drivingSummary.safetyScore}` : ''}
                  </Text>
                </View>
              </View>

              {/* Driving Events Breakdown (Phone Usage, Hard Braking, Rapid Accel) */}
              <View style={styles.drivingEventsContainer}>
                {/* 1. Phone Usage */}
                <View style={styles.drivingEventItem}>
                  <View style={[styles.eventIconWrap, { backgroundColor: adaptColorForDark('#EBF2FF', isDark, 'input') }]}>
                    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                      <Rect x="5" y="2" width="14" height="20" rx="2" ry="2" />
                      <Path d="M12 18h.01" />
                    </Svg>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.eventLabel}>Phone Usage</Text>
                    <Text style={styles.eventSub}>In-motion touches</Text>
                  </View>
                  <View style={styles.eventCountBadge}>
                    <Text style={styles.eventCountText}>{drivingSummary.phoneUsage}</Text>
                  </View>
                </View>

                {/* 2. Hard Braking */}
                <View style={styles.drivingEventItem}>
                  <View style={[styles.eventIconWrap, { backgroundColor: adaptColorForDark('#FFE4E6', isDark, 'input') }]}>
                    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#EF4444" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                      <Path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.5 2.8C2 10.9 2 11 2 11.2V16c0 .6.4 1 1 1h2" />
                      <Circle cx="7" cy="17" r="2" />
                      <Circle cx="17" cy="17" r="2" />
                    </Svg>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.eventLabel}>Hard Braking</Text>
                    <Text style={styles.eventSub}>Sudden stop events</Text>
                  </View>
                  <View style={styles.eventCountBadge}>
                    <Text style={styles.eventCountText}>{drivingSummary.hardBraking}</Text>
                  </View>
                </View>

                {/* 3. Rapid Acceleration */}
                <View style={styles.drivingEventItem}>
                  <View style={[styles.eventIconWrap, { backgroundColor: adaptColorForDark('#FEF3C7', isDark, 'input') }]}>
                    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#F59E0B" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                      <Path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83" />
                    </Svg>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.eventLabel}>Rapid Accel</Text>
                    <Text style={styles.eventSub}>Sharp speedup events</Text>
                  </View>
                  <View style={[styles.eventCountBadge, drivingSummary.rapidAccel > 0 && styles.eventCountBadgeAlert]}>
                    <Text style={[styles.eventCountText, drivingSummary.rapidAccel > 0 && styles.eventCountTextAlert]}>
                      {drivingSummary.rapidAccel}
                    </Text>
                  </View>
                </View>
                {/* 4. High Speed */}
                <View style={styles.drivingEventItem}>
                  <View style={[styles.eventIconWrap, { backgroundColor: adaptColorForDark('#F3E8FF', isDark, 'input') }]}>
                    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#7C3AED" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                      <Path d="M12 14l4-4" />
                      <Path d="M3.34 19a10 10 0 1 1 17.32 0" />
                    </Svg>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.eventLabel}>High Speed</Text>
                    <Text style={styles.eventSub}>≥ 60 mph events</Text>
                  </View>
                  <View style={[styles.eventCountBadge, drivingSummary.highSpeed > 0 && styles.eventCountBadgeAlert]}>
                    <Text style={[styles.eventCountText, drivingSummary.highSpeed > 0 && styles.eventCountTextAlert]}>
                      {drivingSummary.highSpeed}
                    </Text>
                  </View>
                </View>

                {/* 5. Accidents / Impact Guard */}
                <View style={styles.drivingEventItem}>
                  <View style={[styles.eventIconWrap, { backgroundColor: adaptColorForDark('#FEE2E2', isDark, 'input') }]}>
                    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#DC2626" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                      <Path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                      <Path d="M12 9v4M12 17h.01" />
                    </Svg>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.eventLabel}>Impact / Crash</Text>
                    <Text style={styles.eventSub}>Accident alerts</Text>
                  </View>
                  <View style={[styles.eventCountBadge, drivingSummary.accidents > 0 && styles.eventCountBadgeAlert]}>
                    <Text style={[styles.eventCountText, drivingSummary.accidents > 0 && styles.eventCountTextAlert]}>
                      {drivingSummary.accidents}
                    </Text>
                  </View>
                </View>
              </View>

              {/* 4-Stat Grid: Total Distance, Total Time, Max Speed, Average Speed */}
              <View style={styles.drivingStatsGrid}>
                {/* Total Distance */}
                <View style={styles.statBox}>
                  <View style={styles.statBoxIconRow}>
                    <Svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.2}>
                      <Path d="M12 21s-7-5.5-7-11a7 7 0 1 1 14 0c0 5.5-7 11-7 11z" />
                      <Circle cx="12" cy="10" r="2.5" />
                    </Svg>
                    <Text style={styles.statBoxLabel}>Total Distance</Text>
                  </View>
                  <Text style={styles.statBoxValue}>{drivingSummary.totalDistance}</Text>
                </View>

                {/* Total Time */}
                <View style={styles.statBox}>
                  <View style={styles.statBoxIconRow}>
                    <Svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="#0F7F72" strokeWidth={2.2}>
                      <Circle cx="12" cy="12" r="9" />
                      <Path d="M12 7v5l3 3" />
                    </Svg>
                    <Text style={styles.statBoxLabel}>Total Time</Text>
                  </View>
                  <Text style={styles.statBoxValue}>{drivingSummary.totalTime}</Text>
                </View>

                {/* Max Speed */}
                <View style={styles.statBox}>
                  <View style={styles.statBoxIconRow}>
                    <Svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="#F59E0B" strokeWidth={2.2}>
                      <Path d="M12 2v2M12 20v2M2 12h2M20 12h2" />
                      <Circle cx="12" cy="12" r="4" />
                    </Svg>
                    <Text style={styles.statBoxLabel}>Max Speed</Text>
                  </View>
                  <Text style={styles.statBoxValue}>{drivingSummary.maxSpeed}</Text>
                </View>

                {/* Average Speed */}
                <View style={styles.statBox}>
                  <View style={styles.statBoxIconRow}>
                    <Svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="#8B5CF6" strokeWidth={2.2}>
                      <Path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3H5c-.6 0-1.1.4-1.4.9l-1.5 2.8C2 10.9 2 11 2 11.2V16c0 .6.4 1 1 1h2" />
                      <Circle cx="7" cy="17" r="2" />
                      <Circle cx="17" cy="17" r="2" />
                    </Svg>
                    <Text style={styles.statBoxLabel}>Average Speed</Text>
                  </View>
                  <Text style={styles.statBoxValue}>{drivingSummary.avgSpeed}</Text>
                </View>
              </View>

              {/* Driving Actions Row: View Route on Map & Get Driving Report */}
              <View style={styles.drivingActionsRow}>
                <TouchableOpacity
                  style={styles.viewRouteBtn}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                    setIsDrivingRouteModalOpen(true);
                  }}
                  activeOpacity={0.8}
                >
                  <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.4}>
                    <Path d="M9 20l-5.447-2.724A1 1 0 0 1 3 16.382V5.618a1 1 0 0 1 1.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0 0 21 18.382V7.618a1 1 0 0 0-.553-.894L15 4m0 13V4m0 0L9 7" />
                  </Svg>
                  <Text style={styles.viewRouteBtnText}>View Route on Map</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.drivingReportBtn}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                    setIsDrivingReportModalOpen(true);
                  }}
                  activeOpacity={0.8}
                >
                  <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth={2.4}>
                    <Path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                    <Path d="M14 2v6h6M16 13H8M16 17H8M10 9H8" />
                  </Svg>
                  <Text style={styles.drivingReportBtnText}>Get Driving Report</Text>
                </TouchableOpacity>
              </View>
            </View>

          </ModalScrollView>
        </Animated.View>

        {/* Ghost Mode Obfuscation Modal */}
        <GhostModeModal
          visible={isGhostModalOpen}
          currentSettings={ghostMode}
          onClose={() => setIsGhostModalOpen(false)}
          onSave={async (newSettings) => {
            await setGhostMode(newSettings);
            setIsGhostModalOpen(false);
          }}
        />

        {/* Dedicated Route Playback Fullscreen Window */}
        <RoutePlaybackModal
          visible={isRoutePlaybackOpen}
          member={member}
          timeRange={selectedDayBundle?.dateLabel || selectedTimeRange}
          customPoints={playbackEventPoints}
          routeMode={playbackEventMode}
          topSpeedPoint={playbackTopSpeedPoint}
          incidents={playbackIncidents}
          onClose={() => {
            setIsRoutePlaybackOpen(false);
            setPlaybackEventPoints(undefined);
            setPlaybackTopSpeedPoint(undefined);
            setPlaybackIncidents(undefined);
          }}
        />

        {/* Member Location Heat Map Modal */}
        <MemberHeatmapModal
          visible={isHeatmapModalOpen}
          member={member}
          onClose={() => setIsHeatmapModalOpen(false)}
        />

        {/* Kids App Control & Usage Modal */}
        <AppControlModal
          visible={isAppControlModalOpen}
          circleId={member?.circle_id || circleId}
          profiles={kidAppProfiles}
          initialKidName={member?.name}
          onClose={() => setIsAppControlModalOpen(false)}
        />

        {/* Dedicated Emergency Listen & Speak Window */}
        <EmergencyAudioModal
          visible={isAudioModalOpen}
          mode={audioModalMode}
          member={member}
          onClose={() => setIsAudioModalOpen(false)}
        />

        {/* Driving Route & Incident Map Modal (Image 1) */}
        <DrivingRouteMapModal
          visible={isDrivingRouteModalOpen}
          member={member}
          tripData={userTripToDisplay}
          onClose={() => setIsDrivingRouteModalOpen(false)}
        />

        {/* Driving Report & Insights Modal (Image 2) */}
        <DrivingReportModal
          visible={isDrivingReportModalOpen}
          member={member}
          trips={dbTrips}
          onClose={() => setIsDrivingReportModalOpen(false)}
        />

        {/* 15-Day Activity Timeline Modal */}
        <TimelineHistoryModal
          visible={isTimelineHistoryModalOpen}
          member={member}
          onClose={() => setIsTimelineHistoryModalOpen(false)}
        />
      </View>
  );
};

const baseStyles = StyleSheet.create({
  sheetOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    justifyContent: 'flex-end',
    zIndex: 45,
  },
  sheetContainer: {
    backgroundColor: '#F3F7FF',
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: -8 },
    shadowOpacity: 0.16,
    shadowRadius: 20,
    elevation: 25,
    overflow: 'hidden',
  },
  dragHandleWrapper: {
    alignItems: 'center',
    paddingTop: 8,
    paddingBottom: 2,
  },
  dragHandle: {
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#CBD5E1',
  },
  cancelButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 5,
    elevation: 3,
  },
  scrollContent: {
    flex: 1,
    paddingHorizontal: 18,
  },
  scrollContentContainer: {
    paddingTop: 4,
    paddingBottom: 36,
    gap: 12,
  },
  memberBannerCard: {
    gap: 8,
  },
  memberHeaderCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 2,
    paddingBottom: 2,
  },
  memberActionsCol: {
    flexDirection: 'column',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 6,
  },
  shareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EFF6FF',
    borderWidth: 1.2,
    borderColor: '#BFDBFE',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 14,
    shadowColor: '#2F5FD0',
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 2,
  },
  shareBtnText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 11.5,
    color: '#2F5FD0',
  },
  ghostLineArtBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.2,
    borderColor: '#E2E8F0',
    position: 'relative',
    shadowColor: '#17203A',
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 1,
  },
  ghostLineArtBtnActive: {
    backgroundColor: '#EDE9FE',
    borderColor: '#8B5CF6',
  },
  ghostMiniDot: {
    position: 'absolute',
    top: 2,
    right: 2,
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#8B5CF6',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  statusRibbonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    paddingVertical: 8,
    paddingHorizontal: 12,
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  statusRibbonItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  statusRibbonText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11.5,
    color: '#17203A',
  },
  ribbonDivider: {
    width: 1,
    height: 16,
    backgroundColor: '#E2E8F0',
  },
  avatarWrapper: {
    position: 'relative',
    width: 66,
    height: 66,
  },
  ghostAvatarBadge: {
    position: 'absolute',
    top: -2,
    right: -2,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.8,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 5,
    zIndex: 10,
  },
  ghostAvatarBadgeActive: {
    backgroundColor: '#7C3AED',
    borderColor: '#EDE9FE',
  },
  heatAvatarBadge: {
    backgroundColor: '#FFF7ED',
    borderColor: '#FDBA74',
  },
  avatarCircle: {
    width: 66,
    height: 66,
    borderRadius: 33,
    borderWidth: 3.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#2F5FD0',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 12,
    elevation: 7,
  },
  avatarInitial: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 29,
    color: '#FFFFFF',
  },
  memberInfoCol: {
    flex: 1,
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 4,
  },
  memberName: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 26,
    color: '#17203A',
    lineHeight: 30,
  },

  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: '#F3F7FF',
    paddingVertical: 5,
    paddingHorizontal: 11,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(23, 32, 58, 0.08)',
  },
  statusPillText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12.5,
    color: '#17203A',
  },

  /* 2. Kid Emergency Controls */
  emergencyContainer: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 12,
    gap: 10,
    borderWidth: 1.5,
    borderColor: '#FFE0E5',
    shadowColor: '#D32F2F',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 3,
  },
  emergencyHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  emergencyIconShield: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#FFEBEE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emergencySectionTitle: {
    flex: 1,
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 14,
    color: '#C62828',
    letterSpacing: -0.2,
  },
  emergencyActiveBeacon: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#D32F2F',
  },
  emergencyButtonsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  emergencyBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 16,
    borderWidth: 1.4,
    gap: 8,
  },
  emergencyListenBtn: {
    backgroundColor: '#FFF0F2',
    borderColor: '#FFCDD2',
  },
  emergencySpeakBtn: {
    backgroundColor: '#FFF8E1',
    borderColor: '#FFE082',
  },
  emergencyBtnActiveListen: {
    backgroundColor: '#FFCDD2',
    borderColor: '#D32F2F',
  },
  emergencyBtnActiveSpeak: {
    backgroundColor: '#FFE082',
    borderColor: '#E65100',
  },
  emergencyBtnIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#FFEBEE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emergencyBtnTextCol: {
    flex: 1,
  },
  emergencyListenTitle: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 12.5,
    color: '#C62828',
  },
  emergencySpeakTitle: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 12.5,
    color: '#E65100',
  },
  emergencyBtnSubtext: {
    fontFamily: 'Nunito-Bold',
    fontSize: 10,
    color: '#64748B',
    marginTop: 1,
  },
  emergencyLiveBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFEBEE',
    borderWidth: 1,
    borderColor: '#FFCDD2',
    borderRadius: 14,
    paddingVertical: 7,
    paddingHorizontal: 10,
    gap: 8,
    marginTop: 2,
  },
  eqBarWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  eqBar: {
    width: 3,
    backgroundColor: '#D32F2F',
    borderRadius: 1.5,
  },
  emergencyLiveBannerText: {
    flex: 1,
    fontFamily: 'Nunito-Bold',
    fontSize: 11,
    color: '#C62828',
  },
  stopLiveBtn: {
    backgroundColor: '#D32F2F',
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 10,
  },
  stopLiveBtnText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11,
    color: '#FFFFFF',
  },

  /* Driving Summary Card */
  drivingSummaryCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 14,
    gap: 12,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 3,
  },
  drivingSummaryHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  drivingCarIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#EBF2FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  drivingSummaryTitle: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 16.5,
    color: '#17203A',
  },
  drivingSummarySub: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 1,
  },
  drivingSafetyScorePill: {
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  drivingSafetyScoreText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 11,
    color: '#059669',
  },

  /* Driving Events Breakdown (3 items) */
  drivingEventsContainer: {
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    padding: 8,
    gap: 6,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  drivingEventItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 8,
    gap: 10,
  },
  eventIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eventLabel: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 13.5,
    color: '#17203A',
  },
  eventSub: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11,
    color: '#64748B',
  },
  eventCountBadge: {
    minWidth: 26,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  eventCountText: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 13,
    color: '#334155',
  },
  eventCountBadgeAlert: {
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#F59E0B',
  },
  eventCountTextAlert: {
    color: '#B45309',
  },

  /* 4-Stat Grid */
  drivingStatsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 2,
  },
  statBox: {
    width: '48.5%',
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 4,
  },
  statBoxIconRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  statBoxLabel: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11,
    color: '#64748B',
  },
  statBoxValue: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 16,
    color: '#17203A',
  },
  drivingActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
  },
  viewRouteBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#EBF2FF',
    borderRadius: 14,
    paddingVertical: 11,
    paddingHorizontal: 8,
    borderWidth: 1,
    borderColor: '#D4E2FC',
  },
  viewRouteBtnText: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 12.5,
    color: '#2F5FD0',
  },
  drivingReportBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#2F5FD0',
    borderRadius: 14,
    paddingVertical: 11,
    paddingHorizontal: 8,
    shadowColor: '#2F5FD0',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 3,
  },
  drivingReportBtnText: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 12.5,
    color: '#FFFFFF',
  },

  /* 3. Travel History on Map Card */
  travelHistoryCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 13,
    gap: 11,
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 3,
  },
  travelHistoryTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  travelHistoryIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  travelHistoryTitle: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 14.5,
    color: '#17203A',
  },
  travelHistorySub: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11,
    color: '#2F5FD0',
    marginTop: 1,
  },
  routeActivePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#ECFDF5',
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  routeActiveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#10B981',
  },
  routeActiveText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 10,
    color: '#065F46',
  },
  timeChipsRow: {
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'space-between',
  },
  timeChip: {
    flex: 1,
    paddingVertical: 6,
    paddingHorizontal: 4,
    borderRadius: 12,
    backgroundColor: '#F3F7FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  timeChipSelected: {
    backgroundColor: '#2F5FD0',
  },
  timeChipText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11,
    color: '#64748B',
  },
  timeChipTextSelected: {
    color: '#FFFFFF',
    fontFamily: 'Nunito-ExtraBold',
  },
  viewRouteButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F3F7FF',
    borderWidth: 1.5,
    borderColor: '#2F5FD0',
    borderRadius: 14,
    paddingVertical: 10,
    gap: 8,
  },
  viewRouteButtonActive: {
    backgroundColor: '#2F5FD0',
    borderColor: '#2F5FD0',
    shadowColor: '#2F5FD0',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.28,
    shadowRadius: 8,
    elevation: 4,
  },
  viewRouteButtonText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12.5,
    color: '#2F5FD0',
  },
  viewRouteButtonTextActive: {
    color: '#FFFFFF',
    fontFamily: 'Nunito-ExtraBold',
  },

  /* 4. Quick Actions */
  actionsRow: {
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'space-between',
  },
  actionBtn: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingVertical: 10,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 3,
  },
  actionBtnPrimary: {
    backgroundColor: '#2F5FD0',
    shadowColor: '#2F5FD0',
    shadowOpacity: 0.28,
  },
  actionBtnPrimaryText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11.5,
    color: '#FFFFFF',
  },
  actionBtnText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11.5,
    color: '#17203A',
  },

  /* 5. Timeline */
  timelineCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 14,
    gap: 8,
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 2,
  },
  timelineHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  timelineHeader: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 16,
    color: '#17203A',
  },
  eventsSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
    paddingHorizontal: 2,
  },
  planBadgeBtn: {
    backgroundColor: '#EBF2FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  planBadgeText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 11,
    color: '#2F5FD0',
  },
  daysScroller: {
    gap: 8,
    paddingVertical: 2,
  },
  daySelectChip: {
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  daySelectChipActive: {
    backgroundColor: '#2F5FD0',
    borderColor: '#2F5FD0',
  },
  daySelectText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12,
    color: '#64748B',
  },
  daySelectTextActive: {
    color: '#FFFFFF',
    fontFamily: 'Nunito-ExtraBold',
  },
  eventCardsStack: {
    gap: 12,
  },
  eventRouteCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 12,
    gap: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 2,
  },
  eventRouteHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  eventModeBadge: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eventFromToWrap: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexWrap: 'nowrap',
    overflow: 'hidden',
  },
  eventLocText: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 13.5,
    color: '#17203A',
    flexShrink: 1,
  },
  eventTimeLabel: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11,
    color: '#64748B',
    flexShrink: 0,
    maxWidth: 132,
  },
  seeMoreRoutesBtn: {
    backgroundColor: '#EFF6FF',
    borderRadius: 16,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  seeMoreRoutesText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 13.5,
    color: '#2F5FD0',
  },
  ongoingCardHighlight: {
    borderColor: '#6EE7B7',
    backgroundColor: '#F0FDF4',
  },
  liveOngoingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
  },
  activityMetricsFooter: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    paddingTop: 2,
  },
  metricChipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.22)',
  },
  metricChipText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11,
    color: '#334155',
  },
  metricChip: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11,
    color: '#334155',
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 8,
  },
  metricChipAlert: {
    backgroundColor: '#FEF3C7',
    color: '#B45309',
  },
  timelineHistoryPill: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11,
    color: '#2563EB',
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
  },
  timelineLiveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  timelineLiveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#10B981',
  },
  timelineLiveText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11,
    color: '#059669',
  },
  timelineItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  timelineIconWrap: {
    alignItems: 'center',
  },
  timelineIconBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timelineLine: {
    width: 2,
    height: 24,
    backgroundColor: '#E2E8F0',
    marginVertical: 2,
  },
  timelineContent: {
    flex: 1,
    paddingTop: 3,
  },
  timelineTime: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11,
    color: '#2F5FD0',
  },
  timelineDesc: {
    fontFamily: 'Nunito-SemiBold',
    fontSize: 12.5,
    color: '#17203A',
    marginTop: 1,
  },

  /* Ghost Mode Card */
  ghostModeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 14,
    gap: 12,
    marginTop: 10,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 3,
  },
  ghostModeCardActive: {
    backgroundColor: '#FAF5FF',
    borderColor: '#C4B5FD',
  },
  ghostIconBadge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ghostTextCol: {
    flex: 1,
  },
  ghostTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  ghostCardTitle: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 16,
    color: '#17203A',
  },
  ghostStatePill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
  },
  ghostPillActive: {
    backgroundColor: '#EDE9FE',
  },
  ghostPillOff: {
    backgroundColor: '#F1F5F9',
  },
  ghostStatePillText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 10,
    color: '#64748B',
    letterSpacing: 0.4,
  },
  ghostCardSub: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 2,
  },

  /* Merged Route Map Preview inside Timeline */
  timelineRouteMapCard: {
    marginTop: 14,
    borderRadius: 16,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
  },
  routePreviewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  routePreviewHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  routeIconCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  routePreviewTitle: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 13,
    color: '#1E293B',
  },
  routePreviewSub: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11,
    color: '#64748B',
    marginTop: 1,
  },
  routePlayPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    backgroundColor: '#2563EB',
  },
  routePlayPillIcon: {
    fontSize: 10,
    color: '#FFFFFF',
  },
  routePlayPillText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11.5,
    color: '#FFFFFF',
  },
  miniMapGraphicContainer: {
    height: 94,
    backgroundColor: '#E2E8F0',
    position: 'relative',
    overflow: 'hidden',
  },
  miniMapGrid: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#EFF6FF',
  },
  miniMapRoadH: {
    position: 'absolute',
    top: 44,
    left: 0,
    right: 0,
    height: 10,
    backgroundColor: '#FFFFFF',
  },
  miniMapRoadV: {
    position: 'absolute',
    left: 120,
    top: 0,
    bottom: 0,
    width: 10,
    backgroundColor: '#FFFFFF',
  },
  miniMapDiagonalRoad: {
    position: 'absolute',
    left: 230,
    top: 0,
    bottom: 0,
    width: 8,
    backgroundColor: '#FFFFFF',
    transform: [{ rotate: '25deg' }],
  },
  startPointBadge: {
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
  endPointBadge: {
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
  pointBadgeText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 10,
    color: '#334155',
  },
  miniMapOverlayPill: {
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
  overlayPillText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 10.5,
    color: '#FFFFFF',
  },
});
