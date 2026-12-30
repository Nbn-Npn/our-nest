import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { useThemedStyles, useAppTheme } from '../theme';

export interface CalendarDotItem {
  date: string; // YYYY-MM-DD
  color: string;
  label?: string;
}

interface FamilyCalendarGridProps {
  selectedDate: string;
  onSelectDate: (date: string) => void;
  markers: CalendarDotItem[];
  mode?: 'month' | 'week';
  repeatAnnualDates?: { mmdd: string; color: string }[];
}

const WEEKDAY_HEADERS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function toYMD(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export const FamilyCalendarGrid: React.FC<FamilyCalendarGridProps> = ({
  selectedDate,
  onSelectDate,
  markers,
  mode = 'month',
  repeatAnnualDates = [],
}) => {
  const styles = useThemedStyles(baseStyles);
  const { isDark: __isDark } = useAppTheme();
  const todayStr = toYMD(new Date());
  const initialDate = useMemo(() => {
    const parsed = new Date(`${selectedDate}T12:00:00`);
    return isNaN(parsed.getTime()) ? new Date() : parsed;
  }, []);

  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());

  const markersByDate = useMemo(() => {
    const map: Record<string, string[]> = {};
    markers.forEach((m) => {
      if (!m.date) return;
      if (!map[m.date]) map[m.date] = [];
      if (map[m.date].length < 4 && !map[m.date].includes(m.color)) {
        map[m.date].push(m.color);
      }
    });
    return map;
  }, [markers]);

  const monthLabel = useMemo(() => {
    const d = new Date(viewYear, viewMonth, 1);
    return d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  }, [viewYear, viewMonth]);

  const shiftMonth = (delta: number) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  const goToday = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const now = new Date();
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
    onSelectDate(toYMD(now));
  };

  const monthCells = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1);
    const startWeekday = first.getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{ dateStr: string; dayNum: number; inMonth: boolean }> = [];

    // Leading days from previous month
    const prevDays = new Date(viewYear, viewMonth, 0).getDate();
    for (let i = startWeekday - 1; i >= 0; i--) {
      const d = new Date(viewYear, viewMonth - 1, prevDays - i);
      cells.push({ dateStr: toYMD(d), dayNum: d.getDate(), inMonth: false });
    }
    // Days in current month
    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(viewYear, viewMonth, day);
      cells.push({ dateStr: toYMD(d), dayNum: day, inMonth: true });
    }
    // Trailing days to complete row
    while (cells.length % 7 !== 0) {
      const trailingDay = cells.length - (startWeekday + daysInMonth) + 1;
      const d = new Date(viewYear, viewMonth + 1, trailingDay);
      cells.push({ dateStr: toYMD(d), dayNum: d.getDate(), inMonth: false });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const weekCells = useMemo(() => {
    const sel = new Date(`${selectedDate}T12:00:00`);
    const base = isNaN(sel.getTime()) ? new Date() : sel;
    const sun = new Date(base);
    sun.setDate(base.getDate() - base.getDay());
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(sun);
      d.setDate(sun.getDate() + i);
      return {
        dateStr: toYMD(d),
        dayNum: d.getDate(),
        weekday: WEEKDAY_HEADERS[i],
        inMonth: true,
      };
    });
  }, [selectedDate]);

  const getDotsForDate = (dateStr: string): string[] => {
    const dots = [...(markersByDate[dateStr] || [])];
    const mmdd = dateStr.slice(5);
    repeatAnnualDates.forEach((r) => {
      if (r.mmdd === mmdd && !dots.includes(r.color) && dots.length < 4) {
        dots.push(r.color);
      }
    });
    return dots;
  };

  if (mode === 'week') {
    return (
      <View style={styles.weekWrap}>
        <View style={styles.headerRow}>
          <Text style={styles.monthTitle}>Week of {weekCells[0]?.dateStr}</Text>
          <TouchableOpacity style={styles.todayBtn} onPress={goToday}>
            <Text style={styles.todayBtnText}>Today</Text>
          </TouchableOpacity>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.weekRow}>
          {weekCells.map((c) => {
            const isSelected = c.dateStr === selectedDate;
            const isToday = c.dateStr === todayStr;
            const dots = getDotsForDate(c.dateStr);
            return (
              <TouchableOpacity
                key={c.dateStr}
                style={[styles.weekCell, isSelected && styles.weekCellActive, isToday && !isSelected && styles.todayBorder]}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  onSelectDate(c.dateStr);
                }}
              >
                <Text style={[styles.weekDayLabel, isSelected && { color: '#DBEAFE' }]}>{c.weekday}</Text>
                <Text style={[styles.weekDayNum, isSelected && { color: '#FFFFFF' }]}>{c.dayNum}</Text>
                <View style={styles.dotsRow}>
                  {dots.map((col, idx) => (
                    <View key={idx} style={[styles.dot, { backgroundColor: isSelected ? '#FFFFFF' : col }]} />
                  ))}
                </View>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <TouchableOpacity style={styles.navBtn} onPress={() => shiftMonth(-1)}>
          <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={__isDark ? '#F1F5F9' : '#17203A'} strokeWidth={2.5}>
            <Path d="M15 18l-6-6 6-6" />
          </Svg>
        </TouchableOpacity>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Text style={styles.monthTitle}>{monthLabel}</Text>
          <TouchableOpacity style={styles.todayBtn} onPress={goToday}>
            <Text style={styles.todayBtnText}>Today</Text>
          </TouchableOpacity>
        </View>
        <TouchableOpacity style={styles.navBtn} onPress={() => shiftMonth(1)}>
          <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={__isDark ? '#F1F5F9' : '#17203A'} strokeWidth={2.5}>
            <Path d="M9 18l6-6-6-6" />
          </Svg>
        </TouchableOpacity>
      </View>

      <View style={styles.weekdayRow}>
        {WEEKDAY_HEADERS.map((w) => (
          <Text key={w} style={styles.weekdayText}>{w}</Text>
        ))}
      </View>

      <View style={styles.grid}>
        {monthCells.map((cell) => {
          const isSelected = cell.dateStr === selectedDate;
          const isToday = cell.dateStr === todayStr;
          const dots = getDotsForDate(cell.dateStr);
          return (
            <TouchableOpacity
              key={cell.dateStr}
              style={[
                styles.dayCell,
                isSelected && styles.dayCellSelected,
                isToday && !isSelected && styles.dayCellToday,
              ]}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                onSelectDate(cell.dateStr);
              }}
              activeOpacity={0.75}
            >
              <Text
                style={[
                  styles.dayNum,
                  !cell.inMonth && styles.dayNumMuted,
                  isToday && !isSelected && { color: '#2F5FD0', fontFamily: 'Fredoka-Bold' },
                  isSelected && { color: '#FFFFFF', fontFamily: 'Fredoka-Bold' },
                ]}
              >
                {cell.dayNum}
              </Text>
              <View style={styles.dotsRow}>
                {dots.map((col, idx) => (
                  <View
                    key={idx}
                    style={[styles.dot, { backgroundColor: isSelected ? '#FFFFFF' : col }]}
                  />
                ))}
              </View>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
};

const baseStyles = StyleSheet.create({
  container: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8,
  },
  weekWrap: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  monthTitle: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 16.5,
    color: '#17203A',
  },
  navBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  todayBtn: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  todayBtnText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 11,
    color: '#2F5FD0',
  },
  weekdayRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  weekdayText: {
    width: '14.28%',
    textAlign: 'center',
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 11,
    color: '#64748B',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  dayCell: {
    width: '14.28%',
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    gap: 2,
  },
  dayCellSelected: {
    backgroundColor: '#2F5FD0',
  },
  dayCellToday: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1.5,
    borderColor: '#93C5FD',
  },
  dayNum: {
    fontFamily: 'Nunito-Bold',
    fontSize: 13.5,
    color: '#17203A',
  },
  dayNumMuted: {
    color: '#CBD5E1',
  },
  dotsRow: {
    flexDirection: 'row',
    gap: 2.5,
    height: 5,
    alignItems: 'center',
  },
  dot: {
    width: 4.5,
    height: 4.5,
    borderRadius: 2.5,
  },
  weekRow: {
    gap: 8,
  },
  weekCell: {
    width: 52,
    paddingVertical: 10,
    borderRadius: 16,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  weekCellActive: {
    backgroundColor: '#2F5FD0',
    borderColor: '#2F5FD0',
  },
  todayBorder: {
    borderColor: '#2F5FD0',
    backgroundColor: '#EFF6FF',
  },
  weekDayLabel: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 10.5,
    color: '#64748B',
  },
  weekDayNum: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 16,
    color: '#17203A',
  },
});
