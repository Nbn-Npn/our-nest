import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  useWindowDimensions,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { CircleHubData } from '../../core/FamilyHubService';
import { LiveWeatherData } from '../../core/WeatherService';

export type BannerTargetTool = 'tasks' | 'calendar' | 'walkHome' | 'elderlyCare' | 'weatherRadar';

interface DynamicTaskBannerProps {
  hubData: CircleHubData | null;
  currentUserName: string;
  safetyTimers?: any[];
  elderlyCheckIns?: any[];
  liveWeather?: LiveWeatherData | null;
  onOpenTool: (tool: BannerTargetTool) => void;
}

function samePerson(a?: string, b?: string): boolean {
  if (!a || !b) return false;
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

export const DynamicTaskBanner: React.FC<DynamicTaskBannerProps> = React.memo(
  ({ hubData, currentUserName, safetyTimers = [], elderlyCheckIns = [], liveWeather = null, onOpenTool }) => {
    const bannerScrollRef = useRef<ScrollView | null>(null);
    const [bannerIndex, setBannerIndex] = useState(0);
    const { width: winW } = useWindowDimensions();
    const bannerWidth = Math.max(240, Math.min(winW, 1080) - 32);

    const dynamicReminders = useMemo(() => {
      const slides: {
        id: string;
        badge: string;
        title: string;
        subtitle: string;
        bg: string;
        accent: string;
        target: BannerTargetTool;
      }[] = [];

      // 1. Critical live safety alerts first
      safetyTimers
        .filter((t) => t.status === 'ACTIVE' || t.status === 'ESCALATED' || t.status === 'CHECK_IN_PENDING')
        .forEach((t) => {
          const esc = t.status === 'ESCALATED';
          slides.push({
            id: `imp-timer-${t.id}`,
            badge: esc ? 'TIMER ESCALATED' : 'ACTIVE WALK-HOME',
            title: `${t.userName} → ${t.destinationName}`,
            subtitle: esc ? 'Missed ETA — tap to view live status' : 'Dynamic transit guard monitoring',
            bg: esc ? '#FEF2F2' : '#FFFBEB',
            accent: esc ? '#DC2626' : '#D97706',
            target: 'walkHome',
          });
        });

      elderlyCheckIns
        .filter((c) => c.status === 'OVERDUE')
        .forEach((c) => {
          slides.push({
            id: `imp-elder-${c.id}`,
            badge: 'CHECK-IN OVERDUE',
            title: `${c.memberName} hasn't checked in yet`,
            subtitle: 'Tap to send a gentle nudge or call',
            bg: '#FEF2F2',
            accent: '#DC2626',
            target: 'elderlyCare',
          });
        });

      if (liveWeather?.isSevere && liveWeather.severeAlert) {
        slides.push({
          id: 'imp-weather',
          badge: 'WEATHER ALERT',
          title: `${liveWeather.condition} · ${liveWeather.temperatureC}°C`,
          subtitle: liveWeather.severeAlert,
          bg: '#EFF6FF',
          accent: '#1D4ED8',
          target: 'weatherRadar',
        });
      }

      // 2. STRICTLY tasks assigned TO you OR assigned BY you (no others' clutter)
      (hubData?.tasks || [])
        .filter((t) => !t.done)
        .filter((t) => {
          const isForMe = samePerson(t.assignedTo, currentUserName) || samePerson(t.assignedTo, 'YOU') || samePerson(t.assignedTo, 'All Family');
          const isByMe = samePerson(t.assignedBy, currentUserName) || samePerson(t.assignedBy, 'YOU');
          return isForMe || isByMe;
        })
        .forEach((t) => {
          const isForMe = samePerson(t.assignedTo, currentUserName) || samePerson(t.assignedTo, 'YOU') || samePerson(t.assignedTo, 'All Family');
          const isUrgent = t.priority === 'urgent';
          slides.push({
            id: `imp-task-${t.id}`,
            badge: isForMe
              ? isUrgent ? 'URGENT FOR YOU' : 'FOR YOU'
              : 'ASSIGNED BY YOU',
            title: t.title,
            subtitle: isForMe
              ? `Due ${t.dueTime}${t.assignedBy ? ` · From ${t.assignedBy}` : ''}`
              : `For ${t.assignedTo} · Due ${t.dueTime}`,
            bg: isUrgent ? '#FEF2F2' : isForMe ? '#EFF6FF' : '#F5F3FF',
            accent: isUrgent ? '#EF4444' : isForMe ? '#2F5FD0' : '#7C3AED',
            target: 'tasks',
          });
        });

      // 3. Today's personal/family calendar events
      const todayStr = new Date().toISOString().split('T')[0];
      (hubData?.calendar || [])
        .filter((e) => e.date === todayStr)
        .filter((e) => samePerson(e.memberName, currentUserName) || samePerson(e.memberName, 'All Family'))
        .forEach((evt) => {
          slides.push({
            id: `imp-cal-${evt.id}`,
            badge: 'TODAY',
            title: evt.title,
            subtitle: `${evt.time} · ${evt.memberName}`,
            bg: '#ECFDF5',
            accent: '#059669',
            target: 'calendar',
          });
        });

      if (slides.length === 0) {
        slides.push({
          id: 'imp-empty',
          badge: 'ALL CLEAR',
          title: 'No urgent alerts or personal tasks right now',
          subtitle: liveWeather
            ? `${liveWeather.temperatureC}°C ${liveWeather.condition} · Tap to manage your tasks`
            : 'Tap + Assign Task to add a reminder for yourself or family',
          bg: '#EFF6FF',
          accent: '#2F5FD0',
          target: 'tasks',
        });
      }

      return slides;
    }, [hubData, currentUserName, safetyTimers, elderlyCheckIns, liveWeather]);

    useEffect(() => {
      if (dynamicReminders.length <= 1) return;
      const timer = setInterval(() => {
        setBannerIndex((prev) => {
          const next = (prev + 1) % dynamicReminders.length;
          bannerScrollRef.current?.scrollTo({ x: next * bannerWidth, animated: true });
          return next;
        });
      }, 4500);
      return () => clearInterval(timer);
    }, [dynamicReminders.length, bannerWidth]);

    return (
      <View style={styles.bannerWrap}>
        <ScrollView
          ref={bannerScrollRef}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={(e) => {
            const idx = Math.round(e.nativeEvent.contentOffset.x / Math.max(1, bannerWidth));
            setBannerIndex(idx);
          }}
        >
          {dynamicReminders.map((slide) => (
            <TouchableOpacity
              key={slide.id}
              style={[
                styles.bannerSlide,
                {
                  width: bannerWidth,
                  backgroundColor: slide.bg,
                  borderColor: `${slide.accent}40`,
                },
              ]}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                onOpenTool(slide.target);
              }}
              activeOpacity={0.86}
            >
              <View style={styles.bannerTopRow}>
                <View style={[styles.bannerBadge, { backgroundColor: slide.accent }]}>
                  <Text style={styles.bannerBadgeText}>{slide.badge}</Text>
                </View>
                <TouchableOpacity
                  style={styles.bannerAddPill}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    onOpenTool('tasks');
                  }}
                >
                  <Text style={[styles.bannerAddText, { color: slide.accent }]}>+ Assign Task</Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.bannerTitle} numberOfLines={2}>
                {slide.title}
              </Text>
              <Text style={styles.bannerSub} numberOfLines={1}>
                {slide.subtitle}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        <View style={styles.bannerDotsRow}>
          {dynamicReminders.map((s, idx) => (
            <View
              key={s.id}
              style={[styles.bannerDot, idx === bannerIndex && styles.bannerDotActive]}
            />
          ))}
        </View>
      </View>
    );
  }
);

const styles = StyleSheet.create({
  bannerWrap: {
    gap: 8,
    marginBottom: 4,
  },
  bannerSlide: {
    minHeight: 122,
    borderRadius: 22,
    paddingHorizontal: 18,
    paddingVertical: 16,
    borderWidth: 1.5,
    justifyContent: 'space-between',
    gap: 6,
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.07,
    shadowRadius: 8,
    elevation: 3,
  },
  bannerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  bannerBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
  },
  bannerBadgeText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 10.5,
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  bannerAddPill: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 1,
  },
  bannerAddText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 12,
  },
  bannerTitle: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 18,
    color: '#17203A',
    lineHeight: 23,
  },
  bannerSub: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12.5,
    color: '#475569',
  },
  bannerDotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  bannerDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#CBD5E1',
  },
  bannerDotActive: {
    width: 18,
    backgroundColor: '#2F5FD0',
  },
});
