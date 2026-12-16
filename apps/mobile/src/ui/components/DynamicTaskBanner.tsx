import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Dimensions,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { CircleHubData } from '../../core/FamilyHubService';

interface DynamicTaskBannerProps {
  hubData: CircleHubData | null;
  onOpenTool: (tool: 'tasks' | 'lists' | 'calendar') => void;
}

export const DynamicTaskBanner: React.FC<DynamicTaskBannerProps> = React.memo(
  ({ hubData, onOpenTool }) => {
    const bannerScrollRef = useRef<ScrollView | null>(null);
    const [bannerIndex, setBannerIndex] = useState(0);
    const bannerWidth = Dimensions.get('window').width - 32;

    const dynamicReminders = useMemo(() => {
      const slides: {
        id: string;
        badge: string;
        title: string;
        subtitle: string;
        bg: string;
        accent: string;
        target: 'tasks' | 'lists' | 'calendar';
      }[] = [];

      // 1. Directly assigned tasks
      (hubData?.tasks || [])
        .filter((t) => !t.done)
        .forEach((t) => {
          slides.push({
            id: `rem-task-${t.id}`,
            badge: t.priority === 'urgent' ? '🔥 URGENT TASK' : 'ASSIGNED TASK',
            title: t.title,
            subtitle: `Assigned to ${t.assignedTo} · ${t.dueTime}`,
            bg: t.priority === 'urgent' ? '#FEF2F2' : '#EFF6FF',
            accent: t.priority === 'urgent' ? '#EF4444' : '#2F5FD0',
            target: 'tasks',
          });
        });

      // 2. Pending items from Lists
      (hubData?.lists || []).forEach((lst) => {
        const pending = lst.items.filter((i) => !i.done);
        if (pending.length > 0) {
          slides.push({
            id: `rem-list-${lst.id}`,
            badge: 'LIST REMINDER',
            title: `${lst.title}: ${pending[0].text}`,
            subtitle: `${pending.length} pending item${pending.length > 1 ? 's' : ''} remaining`,
            bg: '#E0F2FE',
            accent: '#0284C7',
            target: 'lists',
          });
        }
      });

      // 3. Upcoming events from Calendar
      (hubData?.calendar || []).slice(0, 4).forEach((evt) => {
        slides.push({
          id: `rem-cal-${evt.id}`,
          badge: 'CALENDAR EVENT',
          title: evt.title,
          subtitle: `${evt.date} · ${evt.time} · ${evt.memberName}`,
          bg: '#ECFDF5',
          accent: '#059669',
          target: 'calendar',
        });
      });

      if (slides.length === 0) {
        slides.push({
          id: 'rem-empty',
          badge: 'ALL CAUGHT UP',
          title: 'No pending tasks or reminders',
          subtitle: 'Tap + Task to assign a reminder to any family member',
          bg: '#EFF6FF',
          accent: '#2F5FD0',
          target: 'tasks',
        });
      }

      return slides;
    }, [hubData]);

    // Isolated 4.5s sideways timer inside memoized banner so parent CircleScreen never re-renders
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
