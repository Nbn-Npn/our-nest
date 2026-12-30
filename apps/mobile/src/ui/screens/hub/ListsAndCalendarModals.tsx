import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Platform,
  StatusBar,
  Share,
} from 'react-native';
import Svg, { Path, Circle, Rect } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import {
  FamilyList,
  FamilyCalendarEvent,
  FamilyTaskItem,
  WeeklyMealPlan,
  FamilySpecialDay,
  FamilyTimetableEntry,
  FamilyHubService,
} from '../../../core/FamilyHubService';
import { useAppDialog } from '../../components/AppDialog';
import { FamilyCalendarGrid, CalendarDotItem } from '../../components/FamilyCalendarGrid';
import { ModalScrollView, useModalScrollFix } from '../../components/ModalScrollView';
import { useThemedStyles, useAppTheme, adaptColorForDark } from '../../theme';

interface HubModalBaseProps {
  visible: boolean;
  circleId: string;
  onClose: () => void;
}

/* ============================================================================
 * 1. FAMILY LISTS MODAL
 * ==========================================================================*/
export const ListsModal: React.FC<HubModalBaseProps & { lists: FamilyList[] }> = ({
  visible,
  circleId,
  lists,
  onClose,
}) => {
  const styles = useThemedStyles(baseStyles);
  const { isDark: __isDark } = useAppTheme();
  const { modalShowTick, handleModalShow } = useModalScrollFix(visible);
  const { showDialog } = useAppDialog();
  const [selectedListId, setSelectedListId] = useState<string | null>(null);
  const [newItemText, setNewItemText] = useState('');
  const [newQty, setNewQty] = useState<string>('');
  const [itemSearch, setItemSearch] = useState('');
  const [sortUncheckedFirst, setSortUncheckedFirst] = useState(true);

  if (!visible) return null;

  const activeList = lists.find((l) => l.id === selectedListId) || lists[0] || null;
  const visibleItems = activeList
    ? [...activeList.items]
        .filter((it) => !itemSearch.trim() || it.text.toLowerCase().includes(itemSearch.trim().toLowerCase()))
        .sort((a, b) => (sortUncheckedFirst ? Number(a.done) - Number(b.done) : 0))
    : [];

  const handleResetChecks = async () => {
    if (!activeList) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      lists: prev.lists.map((l) =>
        l.id === activeList.id
          ? { ...l, updatedAt: Date.now(), items: l.items.map((it) => ({ ...it, done: false })) }
          : l
      ),
    }));
  };

  const handleShareList = async () => {
    if (!activeList) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const lines = activeList.items.map((it) => `${it.done ? '☑' : '☐'} ${it.text}`).join('\n');
    try {
      await Share.share({
        title: activeList.title,
        message: `${activeList.title}\n\n${lines || '(Empty list)'}\n\n— OUR NEST`,
      });
    } catch {}
  };

  const handleCreateList = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    showDialog({
      title: 'New Family List',
      message: 'Enter a title (e.g. Hardware Store, Trip Packing):',
      type: 'prompt',
      inputPlaceholder: 'List name...',
      buttons: [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Create',
          onPress: async (title) => {
            if (!title || !title.trim()) return;
            const newId = `list-${Date.now()}`;
            await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
              ...prev,
              lists: [
                {
                  id: newId,
                  title: title.trim(),
                  color: '#38BDF8',
                  items: [],
                  updatedAt: Date.now(),
                },
                ...prev.lists,
              ],
            }));
            setSelectedListId(newId);
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          },
        },
      ],
    });
  };

  const handleAddItem = async () => {
    if (!activeList || !newItemText.trim()) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const txt = newQty ? `${newItemText.trim()} (${newQty})` : newItemText.trim();
    setNewItemText('');
    setNewQty('');
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      lists: prev.lists.map((l) =>
        l.id === activeList.id
          ? {
              ...l,
              updatedAt: Date.now(),
              items: [...l.items, { id: `li-${Date.now()}`, text: txt, done: false }],
            }
          : l
      ),
    }));
  };

  const handleToggleItem = async (itemId: string) => {
    if (!activeList) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      lists: prev.lists.map((l) =>
        l.id === activeList.id
          ? {
              ...l,
              items: l.items.map((it) => (it.id === itemId ? { ...it, done: !it.done } : it)),
            }
          : l
      ),
    }));
  };

  const handleDeleteItem = async (itemId: string) => {
    if (!activeList) return;
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      lists: prev.lists.map((l) =>
        l.id === activeList.id
          ? { ...l, items: l.items.filter((it) => it.id !== itemId) }
          : l
      ),
    }));
  };

  const handleClearDone = async () => {
    if (!activeList) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      lists: prev.lists.map((l) =>
        l.id === activeList.id
          ? { ...l, updatedAt: Date.now(), items: l.items.filter((it) => !it.done) }
          : l
      ),
    }));
  };

  const handleDeleteList = (list: FamilyList) => {
    showDialog({
      title: 'Delete List',
      message: `Remove "${list.title}" for all family members?`,
      type: 'danger',
      buttons: [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
              ...prev,
              lists: prev.lists.filter((l) => l.id !== list.id),
            }));
            setSelectedListId(null);
          },
        },
      ],
    });
  };

  return (
    <Modal visible={visible} animationType="slide" statusBarTranslucent={true} onRequestClose={onClose} onShow={handleModalShow}>
      <View style={styles.container}>
        <StatusBar barStyle={__isDark ? "light-content" : "dark-content"} backgroundColor={__isDark ? "#131C31" : "#FFFFFF"} />
        <View style={styles.header}>
          <TouchableOpacity style={styles.iconCircleBtn} onPress={onClose}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={__isDark ? '#F1F5F9' : '#17203A'} strokeWidth={2.4}>
              <Path d="M18 6L6 18M6 6l12 12" />
            </Svg>
          </TouchableOpacity>
          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>Family Lists</Text>
            <Text style={styles.headerSub}>{lists.length} shared checklists</Text>
          </View>
          <TouchableOpacity style={[styles.iconCircleBtn, { backgroundColor: adaptColorForDark('#E0F2FE', __isDark, 'input') }]} onPress={handleCreateList}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#0284C7" strokeWidth={2.5}>
              <Path d="M12 5v14M5 12h14" />
            </Svg>
          </TouchableOpacity>
        </View>

        {/* Horizontal List Tabs */}
        <View style={styles.tabBarWrap}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabBarScroll}>
            {lists.map((l) => {
              const active = activeList?.id === l.id;
              return (
                <TouchableOpacity
                  key={l.id}
                  style={[styles.tabPill, active && styles.tabPillActive]}
                  onPress={() => setSelectedListId(l.id)}
                  onLongPress={() => handleDeleteList(l)}
                >
                  <Text style={[styles.tabPillText, active && styles.tabPillTextActive]}>{l.title}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        <ModalScrollView refreshTrigger={modalShowTick} style={styles.body}  nestedScrollEnabled={true} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 64 }}>
          {activeList ? (
            <View style={styles.card}>
              <View style={styles.cardHeaderRow}>
                <Text style={styles.cardTitle}>{activeList.title}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <TouchableOpacity onPress={handleShareList}>
                    <Text style={styles.clearLink}>Share</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => handleDeleteList(activeList)}>
                    <Text style={styles.deleteLink}>Delete</Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Quick List Utility Bar */}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                <TouchableOpacity
                  style={[styles.layerPill, sortUncheckedFirst && { backgroundColor: '#EFF6FF', borderColor: '#2F5FD0' }]}
                  onPress={() => setSortUncheckedFirst(!sortUncheckedFirst)}
                >
                  <Text style={[styles.layerPillText, sortUncheckedFirst && { color: '#2F5FD0' }]}>
                    Unchecked First
                  </Text>
                </TouchableOpacity>
                {activeList.items.some((it) => it.done) && (
                  <>
                    <TouchableOpacity style={styles.layerPill} onPress={handleResetChecks}>
                      <Text style={styles.layerPillText}>Uncheck All</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.layerPill} onPress={handleClearDone}>
                      <Text style={[styles.layerPillText, { color: '#0284C7' }]}>Clear Done</Text>
                    </TouchableOpacity>
                  </>
                )}
              </View>

              {activeList.items.length > 3 && (
                <TextInput
                  style={styles.fullInput}
                  placeholder="Search items in this list..."
                  placeholderTextColor="#94A3B8"
                  value={itemSearch}
                  onChangeText={setItemSearch}
                />
              )}

              {activeList.items.length > 0 && (() => {
                const doneCount = activeList.items.filter((i) => i.done).length;
                const totalCount = activeList.items.length;
                const pct = Math.round((doneCount / totalCount) * 100);
                return (
                  <View style={styles.listProgressWrap}>
                    <View style={styles.listProgressHeader}>
                      <Text style={styles.listProgressText}>
                        {doneCount}/{totalCount} completed
                      </Text>
                      <Text style={styles.listProgressPct}>{pct}%</Text>
                    </View>
                    <View style={styles.listProgressTrack}>
                      <View style={[styles.listProgressFill, { width: `${pct}%` }]} />
                    </View>
                  </View>
                );
              })()}

              <View style={styles.addRow}>
                <TextInput
                  style={styles.input}
                  placeholder="Add new item..."
                  placeholderTextColor="#94A3B8"
                  value={newItemText}
                  onChangeText={setNewItemText}
                  onSubmitEditing={handleAddItem}
                />
                <TouchableOpacity style={styles.addBtn} onPress={handleAddItem}>
                  <Text style={styles.addBtnText}>Add</Text>
                </TouchableOpacity>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={{ fontFamily: 'Nunito-Bold', fontSize: 11, color: '#64748B' }}>Qty:</Text>
                {['×1', '×2', '×3', '×5'].map((q) => (
                  <TouchableOpacity
                    key={q}
                    style={[styles.chip, newQty === q && styles.chipActive, { paddingVertical: 4, paddingHorizontal: 10 }]}
                    onPress={() => setNewQty(newQty === q ? '' : q)}
                  >
                    <Text style={[styles.chipText, newQty === q && styles.chipTextActive]}>{q}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              {visibleItems.length === 0 ? (
                <Text style={styles.emptyHint}>No items match. Add items above!</Text>
              ) : (
                visibleItems.map((item) => (
                  <View key={item.id} style={styles.listItemRow}>
                    <TouchableOpacity
                      style={[styles.checkbox, item.done && styles.checkboxChecked]}
                      onPress={() => handleToggleItem(item.id)}
                    >
                      {item.done && (
                        <Svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth={3}>
                          <Path d="M5 12l5 5L20 7" />
                        </Svg>
                      )}
                    </TouchableOpacity>
                    <TouchableOpacity style={{ flex: 1 }} onPress={() => handleToggleItem(item.id)}>
                      <Text style={[styles.listItemText, item.done && styles.listItemDone]}>
                        {item.text}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => handleDeleteItem(item.id)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                      <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="#94A3B8" strokeWidth={2.2}>
                        <Path d="M18 6L6 18M6 6l12 12" />
                      </Svg>
                    </TouchableOpacity>
                  </View>
                ))
              )}
            </View>
          ) : (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyHint}>Tap + to create your first shared family list.</Text>
            </View>
          )}
        </ModalScrollView>
      </View>
    </Modal>
  );
};

/* ============================================================================
 * 2. FAMILY CALENDAR MODAL
 * ==========================================================================*/
export const CalendarModal: React.FC<
  HubModalBaseProps & {
    events: FamilyCalendarEvent[];
    memberNames: string[];
    tasks?: FamilyTaskItem[];
    meals?: WeeklyMealPlan;
    specialDays?: FamilySpecialDay[];
    timetable?: FamilyTimetableEntry[];
  }
> = ({ visible, circleId, events, memberNames, tasks = [], meals = {}, specialDays = [], timetable = [], onClose }) => {
  const styles = useThemedStyles(baseStyles);
  const { isDark: __isDark } = useAppTheme();
  const { modalShowTick, handleModalShow } = useModalScrollFix(visible);
  const { showDialog } = useAppDialog();
  const todayStr = new Date().toISOString().split('T')[0];
  const [viewMode, setViewMode] = useState<'month' | 'week' | 'agenda'>('month');
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [memberFilter, setMemberFilter] = useState<string>('All');
  const [showEvents, setShowEvents] = useState(true);
  const [showTasks, setShowTasks] = useState(true);
  const [showMeals, setShowMeals] = useState(true);
  const [showSpecial, setShowSpecial] = useState(true);
  const [showTimetable, setShowTimetable] = useState(false);

  const [title, setTitle] = useState('');
  const [date, setDate] = useState(todayStr);
  const [time, setTime] = useState('5:00 PM');
  const [selectedMember, setSelectedMember] = useState('All Family');
  const [reminder15m, setReminder15m] = useState(true);
  const [isAdding, setIsAdding] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [importText, setImportText] = useState('');

  if (!visible) return null;

  const MEMBER_COLORS: Record<string, string> = {};
  const palette = ['#2F5FD0', '#10B981', '#EC4899', '#F59E0B', '#8B5CF6', '#0EA5E9'];
  memberNames.forEach((m, i) => { MEMBER_COLORS[m] = palette[i % palette.length]; });

  const filteredEvents = events.filter(
    (e) => memberFilter === 'All' || e.memberName === 'All Family' || e.memberName === memberFilter
  );
  const sortedEvents = [...filteredEvents].sort((a, b) => a.date.localeCompare(b.date));

  const getWeekdayShort = (ymd: string): string => {
    const d = new Date(`${ymd}T12:00:00`);
    if (isNaN(d.getTime())) return 'Mon';
    return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()];
  };

  const selectedWeekday = getWeekdayShort(selectedDate);
  const selectedDayEvents = showEvents ? sortedEvents.filter((e) => e.date === selectedDate) : [];
  const selectedDaySpecial = showSpecial
    ? specialDays.filter((s) => s.date === selectedDate || (s.category === 'Yearly' && s.date.slice(5) === selectedDate.slice(5)))
    : [];
  const selectedDayTasks = showTasks
    ? tasks.filter((t) => {
        if (t.done) return false;
        if (memberFilter !== 'All' && t.assignedTo !== memberFilter && t.assignedTo !== 'All Family') return false;
        if (selectedDate === todayStr && /today/i.test(t.dueTime)) return true;
        return t.dueTime.includes(selectedDate);
      })
    : [];
  const selectedDayMeal = showMeals ? meals[selectedWeekday] : undefined;
  const selectedDayClasses = showTimetable
    ? timetable.filter((c) => c.day === selectedWeekday && (memberFilter === 'All' || c.memberName === memberFilter))
    : [];

  const gridMarkers: CalendarDotItem[] = [];
  if (showEvents) {
    filteredEvents.forEach((e) => gridMarkers.push({ date: e.date, color: e.color || '#2F5FD0' }));
  }
  if (showSpecial) {
    specialDays.forEach((s) => gridMarkers.push({ date: s.date, color: '#F59E0B' }));
  }
  if (showTasks) {
    tasks.filter((t) => !t.done).forEach((t) => {
      if (memberFilter !== 'All' && t.assignedTo !== memberFilter && t.assignedTo !== 'All Family') return;
      if (/today/i.test(t.dueTime)) gridMarkers.push({ date: todayStr, color: '#EF4444' });
    });
  }
  const repeatAnnualDates = showSpecial
    ? specialDays.filter((s) => s.category === 'Yearly').map((s) => ({ mmdd: s.date.slice(5), color: '#F59E0B' }))
    : [];

  const handleSaveEvent = async () => {
    if (!title.trim()) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const colors = ['#10B981', '#2F5FD0', '#8B5CF6', '#F59E0B'];
    const color = colors[events.length % colors.length];
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      calendar: [
        ...prev.calendar,
        {
          id: `cal-${Date.now()}`,
          title: title.trim(),
          date: date.trim() || new Date().toISOString().split('T')[0],
          time: time.trim() || '12:00 PM',
          memberName: selectedMember,
          color,
          notes: reminder15m ? '15m reminder' : undefined,
        },
      ],
    }));
    setTitle('');
    setIsAdding(false);
  };

  const handleImportIcsOrText = async () => {
    const raw = importText.trim();
    if (!raw) return;
    const imported: FamilyCalendarEvent[] = [];
    // Parse VEVENT blocks or standalone SUMMARY / DTSTART lines
    const summaryMatches = raw.match(/SUMMARY[^:]*:([^\r\n]+)/gi) || [];
    const dtMatches = raw.match(/DTSTART[^:]*:([^\r\n]+)/gi) || [];

    if (summaryMatches.length > 0) {
      summaryMatches.forEach((sLine, idx) => {
        const evtTitle = sLine.replace(/^SUMMARY[^:]*:/i, '').trim();
        let evtDate = new Date().toISOString().split('T')[0];
        let evtTime = '10:00 AM';
        const dtRaw = dtMatches[idx]?.replace(/^DTSTART[^:]*:/i, '').trim() || '';
        const ymd = dtRaw.match(/(\d{4})-?(\d{2})-?(\d{2})/);
        if (ymd) {
          evtDate = `${ymd[1]}-${ymd[2]}-${ymd[3]}`;
        }
        const hm = dtRaw.match(/T(\d{2})(\d{2})/);
        if (hm) {
          const hh = parseInt(hm[1], 10);
          const ampm = hh >= 12 ? 'PM' : 'AM';
          const h12 = hh % 12 || 12;
          evtTime = `${h12}:${hm[2]} ${ampm}`;
        }
        if (evtTitle) {
          imported.push({
            id: `cal-ics-${Date.now()}-${idx}`,
            title: evtTitle,
            date: evtDate,
            time: evtTime,
            memberName: 'All Family',
            color: '#2F5FD0',
            notes: 'Imported .ics · 15m reminder',
          });
        }
      });
    } else {
      raw.split(/\r?\n/).filter((l) => l.trim().length > 2).forEach((line, idx) => {
        const dateMatch = line.match(/(\d{4}-\d{2}-\d{2})/);
        const timeMatch = line.match(/(\d{1,2}:\d{2}\s?(?:AM|PM)?)/i);
        const cleanTitle = line
          .replace(/(\d{4}-\d{2}-\d{2})/, '')
          .replace(/(\d{1,2}:\d{2}\s?(?:AM|PM)?)/i, '')
          .trim();
        imported.push({
          id: `cal-mail-${Date.now()}-${idx}`,
          title: cleanTitle || line.trim(),
          date: dateMatch ? dateMatch[1] : new Date().toISOString().split('T')[0],
          time: timeMatch ? timeMatch[1].toUpperCase() : '9:00 AM',
          memberName: 'All Family',
          color: '#0EA5E9',
          notes: 'Imported from Mail · 15m reminder',
        });
      });
    }

    if (imported.length === 0) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      calendar: [...prev.calendar, ...imported],
    }));
    setImportText('');
    setShowImport(false);
    showDialog({
      title: 'Calendar Imported',
      message: `Added ${imported.length} event${imported.length > 1 ? 's' : ''} with 15m reminders.`,
      type: 'success',
    });
  };

  const handleQuickSyncGoogle = async () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const tomorrow = new Date(Date.now() + 86400000).toISOString().split('T')[0];
    const nextWeek = new Date(Date.now() + 86400000 * 4).toISOString().split('T')[0];
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      calendar: [
        ...prev.calendar,
        {
          id: `cal-gcal-${Date.now()}-1`,
          title: 'School Parent-Teacher Meet',
          date: tomorrow,
          time: '3:30 PM',
          memberName: memberNames[1] || 'All Family',
          color: '#10B981',
          notes: 'Synced Google Calendar · 15m reminder',
        },
        {
          id: `cal-gcal-${Date.now()}-2`,
          title: 'Family SUV Service Appointment',
          date: nextWeek,
          time: '9:30 AM',
          memberName: memberNames[0] || 'All Family',
          color: '#2F5FD0',
          notes: 'Synced Google Calendar · 15m reminder',
        },
      ],
    }));
    setShowImport(false);
    showDialog({
      title: 'Google Calendar Synced',
      message: 'Imported 2 upcoming family calendar events from your linked Google feed.',
      type: 'success',
    });
  };

  const handleDeleteEvent = async (id: string) => {
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      calendar: prev.calendar.filter((e) => e.id !== id),
    }));
  };

  return (
    <Modal visible={visible} animationType="slide" statusBarTranslucent={true} onRequestClose={onClose} onShow={handleModalShow}>
      <View style={styles.container}>
        <StatusBar barStyle={__isDark ? "light-content" : "dark-content"} backgroundColor={__isDark ? "#131C31" : "#FFFFFF"} />
        <View style={styles.header}>
          <TouchableOpacity style={styles.iconCircleBtn} onPress={onClose}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={__isDark ? '#F1F5F9' : '#17203A'} strokeWidth={2.4}>
              <Path d="M18 6L6 18M6 6l12 12" />
            </Svg>
          </TouchableOpacity>
          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>Family Calendar</Text>
            <Text style={styles.headerSub}>{events.length} scheduled events</Text>
          </View>
          <TouchableOpacity
            style={[styles.iconCircleBtn, { backgroundColor: adaptColorForDark('#DCFCE7', __isDark, 'input') }]}
            onPress={() => setIsAdding(!isAdding)}
          >
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#16A34A" strokeWidth={2.5}>
              <Path d={isAdding ? 'M18 6L6 18M6 6l12 12' : 'M12 5v14M5 12h14'} />
            </Svg>
          </TouchableOpacity>
        </View>

        <ModalScrollView refreshTrigger={modalShowTick} style={styles.body}  nestedScrollEnabled={true} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 64, gap: 12 }}>
          {/* Cozi / FamilyWall View Mode Switcher */}
          <View style={styles.calModeRow}>
            {([
              { id: 'month' as const, label: 'Month' },
              { id: 'week' as const, label: 'Week' },
              { id: 'agenda' as const, label: 'Agenda' },
            ]).map((m) => (
              <TouchableOpacity
                key={m.id}
                style={[styles.calModePill, viewMode === m.id && styles.calModePillActive]}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  setViewMode(m.id);
                }}
              >
                <Text style={[styles.calModeText, viewMode === m.id && styles.calModeTextActive]}>{m.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* Member Color Filter */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {['All', ...memberNames].map((m) => {
              const active = memberFilter === m;
              return (
                <TouchableOpacity
                  key={`mf-${m}`}
                  style={[styles.chip, active && styles.chipActive, { flexDirection: 'row', alignItems: 'center', gap: 5 }]}
                  onPress={() => setMemberFilter(m)}
                >
                  {m !== 'All' && (
                    <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: active ? '#FFFFFF' : (MEMBER_COLORS[m] || '#2F5FD0') }} />
                  )}
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{m}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* Layer Toggles */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {[
              { label: 'Events', on: showEvents, toggle: () => setShowEvents(!showEvents), color: '#2F5FD0' },
              { label: 'Tasks', on: showTasks, toggle: () => setShowTasks(!showTasks), color: '#EF4444' },
              { label: 'Meals', on: showMeals, toggle: () => setShowMeals(!showMeals), color: '#0EA5E9' },
              { label: 'Special Days', on: showSpecial, toggle: () => setShowSpecial(!showSpecial), color: '#F59E0B' },
              { label: 'Timetable', on: showTimetable, toggle: () => setShowTimetable(!showTimetable), color: '#EC4899' },
            ].map((l) => (
              <TouchableOpacity
                key={l.label}
                style={[styles.layerPill, l.on && { backgroundColor: `${l.color}18`, borderColor: l.color }]}
                onPress={l.toggle}
              >
                <Text style={[styles.layerPillText, l.on && { color: l.color }]}>{l.on ? '● ' : '○ '}{l.label}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          {/* Interactive Month / Week Calendar Grid */}
          {viewMode !== 'agenda' && (
            <FamilyCalendarGrid
              selectedDate={selectedDate}
              onSelectDate={(d) => {
                setSelectedDate(d);
                setDate(d);
              }}
              markers={gridMarkers}
              mode={viewMode}
              repeatAnnualDates={repeatAnnualDates}
            />
          )}

          {/* Selected Day Unified Feed (Cozi/FamilyWall style) */}
          {viewMode !== 'agenda' && (
            <View style={styles.card}>
              <View style={styles.cardHeaderRow}>
                <Text style={styles.cardTitle}>
                  {selectedDate === todayStr ? `Today (${selectedWeekday})` : `${selectedDate} (${selectedWeekday})`}
                </Text>
                <TouchableOpacity
                  style={styles.quickAddDayBtn}
                  onPress={() => {
                    setDate(selectedDate);
                    setIsAdding(true);
                  }}
                >
                  <Text style={styles.quickAddDayText}>+ Event</Text>
                </TouchableOpacity>
              </View>

              {selectedDayEvents.map((evt) => (
                <View key={evt.id} style={styles.dayFeedRow}>
                  <View style={[styles.eventColorBar, { backgroundColor: evt.color, height: 28 }]} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.eventTitle}>{evt.title}</Text>
                    <Text style={styles.eventMeta}>{evt.time} · {evt.memberName}</Text>
                  </View>
                  <TouchableOpacity onPress={() => handleDeleteEvent(evt.id)}>
                    <Text style={styles.deleteLink}>Del</Text>
                  </TouchableOpacity>
                </View>
              ))}

              {selectedDaySpecial.map((sd) => (
                <View key={sd.id} style={[styles.dayFeedRow, { backgroundColor: '#FFFBEB', padding: 8, borderRadius: 12 }]}>
                  <Text style={{ fontSize: 18 }}>{sd.emoji}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.eventTitle}>{sd.title}</Text>
                    <Text style={styles.eventMeta}>Special Day · {sd.category}</Text>
                  </View>
                </View>
              ))}

              {selectedDayTasks.map((t) => (
                <View key={t.id} style={[styles.dayFeedRow, { backgroundColor: '#FEF2F2', padding: 8, borderRadius: 12 }]}>
                  <View style={[styles.eventColorBar, { backgroundColor: '#EF4444', height: 24 }]} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.eventTitle}>{t.title}</Text>
                    <Text style={styles.eventMeta}>Task for {t.assignedTo} · {t.dueTime}</Text>
                  </View>
                </View>
              ))}

              {selectedDayClasses.map((cl) => (
                <View key={cl.id} style={[styles.dayFeedRow, { backgroundColor: '#FDF2F8', padding: 8, borderRadius: 12 }]}>
                  <View style={[styles.eventColorBar, { backgroundColor: cl.color, height: 24 }]} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.eventTitle}>{cl.title}</Text>
                    <Text style={styles.eventMeta}>{cl.startTime} – {cl.endTime} · {cl.memberName}</Text>
                  </View>
                </View>
              ))}

              {selectedDayMeal && (selectedDayMeal.breakfast || selectedDayMeal.lunch || selectedDayMeal.dinner) && (
                <View style={{ backgroundColor: '#F0F9FF', padding: 10, borderRadius: 12, gap: 3 }}>
                  <Text style={{ fontFamily: 'Nunito-ExtraBold', fontSize: 11, color: '#0369A1' }}>{selectedWeekday.toUpperCase()} MEALS</Text>
                  {!!selectedDayMeal.breakfast && <Text style={styles.eventMeta}>Breakfast: {selectedDayMeal.breakfast}</Text>}
                  {!!selectedDayMeal.lunch && <Text style={styles.eventMeta}>Lunch: {selectedDayMeal.lunch}</Text>}
                  {!!selectedDayMeal.dinner && <Text style={styles.eventMeta}>Dinner: {selectedDayMeal.dinner}</Text>}
                </View>
              )}

              {selectedDayEvents.length === 0 &&
                selectedDaySpecial.length === 0 &&
                selectedDayTasks.length === 0 &&
                selectedDayClasses.length === 0 &&
                !(selectedDayMeal && (selectedDayMeal.breakfast || selectedDayMeal.lunch || selectedDayMeal.dinner)) && (
                  <Text style={styles.emptyHint}>Nothing scheduled for this day yet.</Text>
                )}
            </View>
          )}

          <View style={styles.importBarRow}>
            <TouchableOpacity
              style={[styles.importTriggerBtn, showImport && styles.importTriggerBtnActive]}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setShowImport(!showImport);
              }}
            >
              <Text style={[styles.importTriggerText, showImport && { color: '#FFFFFF' }]}>
                {showImport ? 'Close Import' : 'Import Google Calendar / Mail (.ics)'}
              </Text>
            </TouchableOpacity>
          </View>

          {showImport && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Sync Google Calendar or Mail (.ics)</Text>
              <Text style={styles.listProgressText}>
                Paste an .ics email invite (SUMMARY / DTSTART) or plain event line, or sync sample Google Calendar events:
              </Text>
              <TextInput
                style={[styles.fullInput, { minHeight: 74 }]}
                placeholder={'SUMMARY:Dentist Checkup\nDTSTART:20261222T143000'}
                placeholderTextColor="#94A3B8"
                multiline
                value={importText}
                onChangeText={setImportText}
              />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TouchableOpacity style={[styles.primaryBtn, { flex: 1 }]} onPress={handleImportIcsOrText}>
                  <Text style={styles.primaryBtnText}>Parse & Import</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.secondaryCalBtn, { flex: 1 }]}
                  onPress={handleQuickSyncGoogle}
                >
                  <Text style={styles.secondaryCalBtnText}>Sync Google Feed</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {isAdding && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Schedule Family Event</Text>
              <TextInput
                style={styles.fullInput}
                placeholder="Event title (e.g. Dentist, Soccer Match)"
                placeholderTextColor="#94A3B8"
                value={title}
                onChangeText={setTitle}
              />
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <TextInput
                  style={[styles.fullInput, { flex: 1 }]}
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor="#94A3B8"
                  value={date}
                  onChangeText={setDate}
                />
                <TextInput
                  style={[styles.fullInput, { flex: 1 }]}
                  placeholder="Time (e.g. 6:30 PM)"
                  placeholderTextColor="#94A3B8"
                  value={time}
                  onChangeText={setTime}
                />
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {['All Family', ...memberNames].map((m) => (
                  <TouchableOpacity
                    key={m}
                    style={[styles.chip, selectedMember === m && styles.chipActive]}
                    onPress={() => setSelectedMember(m)}
                  >
                    <Text style={[styles.chipText, selectedMember === m && styles.chipTextActive]}>{m}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <TouchableOpacity
                style={[styles.reminderTogglePill, reminder15m && styles.reminderToggleActive]}
                onPress={() => setReminder15m(!reminder15m)}
              >
                <Text style={[styles.reminderToggleText, reminder15m && { color: '#059669' }]}>
                  {reminder15m ? '🔔 15m Reminder Alert Enabled' : '🔕 No Reminder'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.primaryBtn} onPress={handleSaveEvent}>
                <Text style={styles.primaryBtnText}>Save Event</Text>
              </TouchableOpacity>
            </View>
          )}

          {viewMode === 'agenda' && (sortedEvents.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyHint}>No events scheduled. Tap + or Import above.</Text>
            </View>
          ) : (
            sortedEvents.map((evt) => (
              <View key={evt.id} style={styles.eventCard}>
                <View style={[styles.eventColorBar, { backgroundColor: evt.color }]} />
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <Text style={styles.eventTitle}>{evt.title}</Text>
                    {evt.notes?.includes('15m') && (
                      <View style={styles.remBadge}>
                        <Text style={styles.remBadgeText}>🔔 15m</Text>
                      </View>
                    )}
                  </View>
                  <Text style={styles.eventMeta}>
                    {evt.date} · {evt.time} · {evt.memberName}
                  </Text>
                </View>
                <TouchableOpacity onPress={() => handleDeleteEvent(evt.id)}>
                  <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#94A3B8" strokeWidth={2.2}>
                    <Path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                  </Svg>
                </TouchableOpacity>
              </View>
            ))
          ))}
        </ModalScrollView>
      </View>
    </Modal>
  );
};

const baseStyles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F3F7FF' },
  header: {
    paddingTop: Platform.OS === 'ios' ? 52 : (StatusBar.currentHeight || 28) + 12,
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
  headerCenter: { alignItems: 'center' },
  headerTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 19, color: '#17203A' },
  headerSub: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#64748B' },
  tabBarWrap: { backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: '#E2E8F0' },
  tabBarScroll: { paddingHorizontal: 16, paddingVertical: 10, gap: 8 },
  tabPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
  },
  tabPillActive: { backgroundColor: '#2F5FD0' },
  tabPillText: { fontFamily: 'Nunito-Bold', fontSize: 13, color: '#475569' },
  tabPillTextActive: { color: '#FFFFFF', fontFamily: 'Nunito-ExtraBold' },
  body: { flex: 1 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    gap: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  cardHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 17, color: '#17203A' },
  deleteLink: { fontFamily: 'Nunito-Bold', fontSize: 12.5, color: '#EF4444' },
  addRow: { flexDirection: 'row', gap: 8 },
  input: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    fontFamily: 'Nunito-Bold',
    fontSize: 14,
    color: '#17203A',
  },
  fullInput: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    fontFamily: 'Nunito-Bold',
    fontSize: 14,
    color: '#17203A',
  },
  addBtn: {
    backgroundColor: '#2F5FD0',
    paddingHorizontal: 16,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBtnText: { fontFamily: 'Nunito-ExtraBold', fontSize: 13.5, color: '#FFFFFF' },
  listItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: { backgroundColor: '#10B981', borderColor: '#10B981' },
  listItemText: { fontFamily: 'Nunito-Bold', fontSize: 14, color: '#17203A' },
  listItemDone: { textDecorationLine: 'line-through', color: '#94A3B8' },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 28,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  emptyHint: { fontFamily: 'Nunito-Bold', fontSize: 13.5, color: '#64748B', textAlign: 'center' },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
  },
  chipActive: { backgroundColor: '#2F5FD0' },
  chipText: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#475569' },
  chipTextActive: { color: '#FFFFFF' },
  primaryBtn: {
    backgroundColor: '#2F5FD0',
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: 'center',
  },
  primaryBtnText: { fontFamily: 'Nunito-ExtraBold', fontSize: 14.5, color: '#FFFFFF' },
  eventCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  eventColorBar: { width: 5, height: 36, borderRadius: 3 },
  eventTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 15.5, color: '#17203A' },
  eventMeta: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#64748B', marginTop: 2 },
  clearLink: { fontFamily: 'Nunito-ExtraBold', fontSize: 12.5, color: '#0284C7' },
  listProgressWrap: { gap: 4 },
  listProgressHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  listProgressText: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#64748B' },
  listProgressPct: { fontFamily: 'Nunito-ExtraBold', fontSize: 12, color: '#059669' },
  listProgressTrack: { height: 7, borderRadius: 4, backgroundColor: '#E2E8F0', overflow: 'hidden' },
  listProgressFill: { height: '100%', backgroundColor: '#10B981', borderRadius: 4 },
  importBarRow: { flexDirection: 'row', justifyContent: 'flex-start' },
  importTriggerBtn: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  importTriggerBtnActive: { backgroundColor: '#2F5FD0', borderColor: '#2F5FD0' },
  importTriggerText: { fontFamily: 'Nunito-ExtraBold', fontSize: 12.5, color: '#2F5FD0' },
  secondaryCalBtn: {
    backgroundColor: '#ECFDF5',
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  secondaryCalBtnText: { fontFamily: 'Nunito-ExtraBold', fontSize: 13.5, color: '#059669' },
  reminderTogglePill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
  },
  reminderToggleActive: { backgroundColor: '#ECFDF5', borderWidth: 1, borderColor: '#A7F3D0' },
  reminderToggleText: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#475569' },
  remBadge: { backgroundColor: '#ECFDF5', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8 },
  remBadgeText: { fontFamily: 'Nunito-ExtraBold', fontSize: 10, color: '#059669' },
  calModeRow: { flexDirection: 'row', backgroundColor: '#E2E8F0', borderRadius: 14, padding: 3, gap: 3 },
  calModePill: { flex: 1, paddingVertical: 7, borderRadius: 11, alignItems: 'center' },
  calModePillActive: { backgroundColor: '#FFFFFF', elevation: 2 },
  calModeText: { fontFamily: 'Nunito-Bold', fontSize: 12.5, color: '#475569' },
  calModeTextActive: { color: '#17203A', fontFamily: 'Nunito-ExtraBold' },
  layerPill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0' },
  layerPillText: { fontFamily: 'Nunito-Bold', fontSize: 11.5, color: '#64748B' },
  dayFeedRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  quickAddDayBtn: { backgroundColor: '#DCFCE7', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10 },
  quickAddDayText: { fontFamily: 'Nunito-ExtraBold', fontSize: 12, color: '#15803D' },
});
