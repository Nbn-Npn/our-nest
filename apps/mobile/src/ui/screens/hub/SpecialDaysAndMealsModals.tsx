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
import Svg, { Path } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import {
  FamilySpecialDay,
  FamilyRecipe,
  WeeklyMealPlan,
  DAYS_OF_WEEK,
  FamilyHubService,
} from '../../../core/FamilyHubService';
import { useAppDialog } from '../../components/AppDialog';
import { FamilyCalendarGrid } from '../../components/FamilyCalendarGrid';

interface HubModalBaseProps {
  visible: boolean;
  circleId: string;
  onClose: () => void;
}

function getDaysRemaining(dateStr: string): number {
  const target = new Date(dateStr + 'T00:00:00');
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (isNaN(target.getTime())) return 0;
  return Math.ceil((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

/* ============================================================================
 * 5. SPECIAL DAYS (COUNTDOWN TO MILESTONES)
 * ==========================================================================*/
export const SpecialDaysModal: React.FC<HubModalBaseProps & { specialDays: FamilySpecialDay[] }> = ({
  visible,
  circleId,
  specialDays,
  onClose,
}) => {
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [emoji, setEmoji] = useState('🎉');
  const [repeatsYearly, setRepeatsYearly] = useState(true);
  const [isAdding, setIsAdding] = useState(false);
  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');
  const [calDate, setCalDate] = useState(new Date().toISOString().split('T')[0]);
  const [catFilter, setCatFilter] = useState<'All' | 'Yearly' | 'Milestone'>('All');

  if (!visible) return null;

  const handleShareMilestone = async (sd: FamilySpecialDay) => {
    const left = getDaysRemaining(sd.date);
    try {
      await Share.share({
        title: sd.title,
        message: `${sd.emoji} ${sd.title} — ${sd.date} (${left === 0 ? 'TODAY!' : left > 0 ? `${left} days left` : `${Math.abs(left)} days ago`}) · OUR NEST`,
      });
    } catch {}
  };

  const emojis = ['🎉', '🎂', '🏔️', '✈️', '💍', '🎓', '🏠', '❤️'];

  const handleSave = async () => {
    if (!title.trim()) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      specialDays: [
        ...prev.specialDays,
        {
          id: `sd-${Date.now()}`,
          title: title.trim(),
          date: date.trim() || new Date().toISOString().split('T')[0],
          emoji,
          category: repeatsYearly ? 'Yearly' : 'Milestone',
        },
      ],
    }));
    setTitle('');
    setIsAdding(false);
  };

  const handleDelete = async (id: string) => {
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      specialDays: prev.specialDays.filter((s) => s.id !== id),
    }));
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent={true}>
      <View style={styles.container}>
        <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" translucent={true} />
        <View style={styles.header}>
          <TouchableOpacity style={styles.iconCircleBtn} onPress={onClose}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#17203A" strokeWidth={2.4}>
              <Path d="M18 6L6 18M6 6l12 12" />
            </Svg>
          </TouchableOpacity>
          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>Special Days</Text>
            <Text style={styles.headerSub}>Countdown to milestones</Text>
          </View>
          <TouchableOpacity
            style={[styles.iconCircleBtn, { backgroundColor: '#FEF3C7' }]}
            onPress={() => setIsAdding(!isAdding)}
          >
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#D97706" strokeWidth={2.5}>
              <Path d={isAdding ? 'M18 6L6 18M6 6l12 12' : 'M12 5v14M5 12h14'} />
            </Svg>
          </TouchableOpacity>
        </View>

        <ScrollView style={styles.body} contentContainerStyle={{ paddingBottom: 40, gap: 12 }}>
          <View style={{ flexDirection: 'row', backgroundColor: '#E2E8F0', borderRadius: 14, padding: 3, gap: 3 }}>
            {(['list', 'calendar'] as const).map((mode) => (
              <TouchableOpacity
                key={mode}
                style={{ flex: 1, paddingVertical: 7, borderRadius: 11, alignItems: 'center', backgroundColor: viewMode === mode ? '#FFFFFF' : 'transparent' }}
                onPress={() => setViewMode(mode)}
              >
                <Text style={{ fontFamily: 'Nunito-ExtraBold', fontSize: 12.5, color: viewMode === mode ? '#17203A' : '#64748B' }}>
                  {mode === 'list' ? '⏳ Countdowns' : '📅 Calendar View'}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {viewMode === 'calendar' && (
            <FamilyCalendarGrid
              selectedDate={calDate}
              onSelectDate={setCalDate}
              markers={specialDays.map((s) => ({ date: s.date, color: '#F59E0B' }))}
              repeatAnnualDates={specialDays.filter((s) => s.category === 'Yearly').map((s) => ({ mmdd: s.date.slice(5), color: '#F59E0B' }))}
            />
          )}

          {isAdding && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Add Countdown Milestone</Text>
              <TextInput
                style={styles.fullInput}
                placeholder="Milestone name (e.g. Mom's Birthday)"
                placeholderTextColor="#94A3B8"
                value={title}
                onChangeText={setTitle}
              />
              <TextInput
                style={styles.fullInput}
                placeholder="Date (YYYY-MM-DD)"
                placeholderTextColor="#94A3B8"
                value={date}
                onChangeText={setDate}
              />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {emojis.map((em) => (
                  <TouchableOpacity
                    key={em}
                    style={[styles.emojiPill, emoji === em && styles.emojiPillActive]}
                    onPress={() => setEmoji(em)}
                  >
                    <Text style={{ fontSize: 20 }}>{em}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <TouchableOpacity
                style={[styles.yearlyPill, repeatsYearly && styles.yearlyPillActive]}
                onPress={() => setRepeatsYearly(!repeatsYearly)}
              >
                <Text style={[styles.yearlyPillText, repeatsYearly && { color: '#2F5FD0' }]}>
                  {repeatsYearly ? '🔁 Repeats Yearly' : '📅 One-time Milestone'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.primaryBtn} onPress={handleSave}>
                <Text style={styles.primaryBtnText}>Start Countdown</Text>
              </TouchableOpacity>
            </View>
          )}

          <View style={{ flexDirection: 'row', gap: 8 }}>
            {(['All', 'Yearly', 'Milestone'] as const).map((cf) => (
              <TouchableOpacity
                key={cf}
                style={[styles.yearlyPill, catFilter === cf && styles.yearlyPillActive, { flex: 1, alignItems: 'center' }]}
                onPress={() => setCatFilter(cf)}
              >
                <Text style={[styles.yearlyPillText, catFilter === cf && { color: '#2F5FD0' }]}>{cf}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {specialDays
            .filter((sd) => catFilter === 'All' || (catFilter === 'Yearly' ? sd.category === 'Yearly' : sd.category !== 'Yearly'))
            .filter((sd) => viewMode === 'list' || sd.date === calDate || (sd.category === 'Yearly' && sd.date.slice(5) === calDate.slice(5)))
            .sort((a, b) => Math.abs(getDaysRemaining(a.date)) - Math.abs(getDaysRemaining(b.date)))
            .map((sd) => {
            const daysLeft = getDaysRemaining(sd.date);
            const countdownLabel =
              daysLeft === 0
                ? 'TODAY!'
                : daysLeft > 0
                ? `${daysLeft}d left`
                : `${Math.abs(daysLeft)}d ago`;

            return (
              <View key={sd.id} style={styles.milestoneCard}>
                <View style={styles.milestoneEmojiWrap}>
                  <Text style={{ fontSize: 26 }}>{sd.emoji}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <Text style={styles.milestoneTitle}>{sd.title}</Text>
                    {sd.category === 'Yearly' && (
                      <View style={styles.yearlyTag}>
                        <Text style={styles.yearlyTagText}>🔁 Yearly</Text>
                      </View>
                    )}
                  </View>
                  <Text style={styles.milestoneDate}>{sd.date}</Text>
                </View>
                <View style={styles.countdownBadge}>
                  <Text style={styles.countdownText}>{countdownLabel}</Text>
                </View>
                <TouchableOpacity onPress={() => handleShareMilestone(sd)} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
                  <Text style={{ fontSize: 14, color: '#2F5FD0' }}>↗</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => handleDelete(sd.id)}>
                  <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="#94A3B8" strokeWidth={2.2}>
                    <Path d="M18 6L6 18M6 6l12 12" />
                  </Svg>
                </TouchableOpacity>
              </View>
            );
          })}
        </ScrollView>
      </View>
    </Modal>
  );
};

/* ============================================================================
 * 6. WEEKLY MEALS PLANNER MODAL
 * ==========================================================================*/
export const MealsModal: React.FC<
  HubModalBaseProps & { meals: WeeklyMealPlan; recipes?: FamilyRecipe[] }
> = ({
  visible,
  circleId,
  meals,
  recipes = [],
  onClose,
}) => {
  const { showDialog } = useAppDialog();
  const [selectedDay, setSelectedDay] = useState('Mon');
  const [viewMode, setViewMode] = useState<'day' | 'week'>('day');

  if (!visible) return null;

  const dayPlan = meals[selectedDay] || { breakfast: '', lunch: '', dinner: '' };

  const handleSendWeekToGroceries = async () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const { addedCount } = await FamilyHubService.getInstance().buildSmartWeeklyGroceries(circleId);
    showDialog({
      title: 'Weekly Groceries Updated',
      message: addedCount > 0 ? `Added ${addedCount} unique items from the week plan.` : 'All meal plan items are already in your Weekly Groceries list!',
      type: 'success',
    });
  };

  const handleSendDayToGroceries = async () => {
    const itemsToAdd = [dayPlan.breakfast, dayPlan.lunch, dayPlan.dinner]
      .map((s) => s.trim())
      .filter(Boolean);
    if (itemsToAdd.length === 0) {
      showDialog({
        title: 'Menu Empty',
        message: `Add at least one meal for ${selectedDay} before sending to Groceries.`,
        type: 'info',
      });
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => {
      const targetIdx = prev.lists.findIndex((l) => l.title.toLowerCase().includes('grocer'));
      const newListItems = itemsToAdd.map((text, idx) => ({
        id: `li-meal-${Date.now()}-${idx}`,
        text: `${text} (${selectedDay})`,
        done: false,
      }));
      if (targetIdx >= 0) {
        return {
          ...prev,
          lists: prev.lists.map((l, idx) =>
            idx === targetIdx
              ? { ...l, updatedAt: Date.now(), items: [...l.items, ...newListItems] }
              : l
          ),
        };
      }
      return {
        ...prev,
        lists: [
          {
            id: `list-groceries-${Date.now()}`,
            title: 'Weekly Groceries',
            color: '#38BDF8',
            items: newListItems,
            updatedAt: Date.now(),
          },
          ...prev.lists,
        ],
      };
    });
    showDialog({
      title: 'Added to Groceries',
      message: `Sent ${itemsToAdd.length} ${selectedDay} meal${itemsToAdd.length > 1 ? 's' : ''} to your Grocery List.`,
      type: 'success',
    });
  };

  const handleUpdateMeal = async (slot: 'breakfast' | 'lunch' | 'dinner', val: string) => {
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      meals: {
        ...prev.meals,
        [selectedDay]: {
          ...(prev.meals[selectedDay] || { breakfast: '', lunch: '', dinner: '' }),
          [slot]: val,
        },
      },
    }));
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent={true}>
      <View style={styles.container}>
        <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" translucent={true} />
        <View style={styles.header}>
          <TouchableOpacity style={styles.iconCircleBtn} onPress={onClose}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#17203A" strokeWidth={2.4}>
              <Path d="M18 6L6 18M6 6l12 12" />
            </Svg>
          </TouchableOpacity>
          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>Weekly Meal Plan</Text>
            <Text style={styles.headerSub}>Family breakfast, lunch & dinner</Text>
          </View>
          <View style={{ width: 38 }} />
        </View>

        <View style={styles.tabBarWrap}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabBarScroll}>
            {DAYS_OF_WEEK.map((d) => {
              const active = d === selectedDay;
              return (
                <TouchableOpacity
                  key={d}
                  style={[styles.dayPill, active && styles.dayPillActive]}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    setSelectedDay(d);
                  }}
                >
                  <Text style={[styles.dayPillText, active && styles.dayPillTextActive]}>{d}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        <ScrollView style={styles.body} contentContainerStyle={{ paddingBottom: 40, gap: 12 }}>
          <View style={{ flexDirection: 'row', backgroundColor: '#E2E8F0', borderRadius: 14, padding: 3, gap: 3 }}>
            {(['day', 'week'] as const).map((mode) => (
              <TouchableOpacity
                key={mode}
                style={{ flex: 1, paddingVertical: 7, borderRadius: 11, alignItems: 'center', backgroundColor: viewMode === mode ? '#FFFFFF' : 'transparent' }}
                onPress={() => setViewMode(mode)}
              >
                <Text style={{ fontFamily: 'Nunito-ExtraBold', fontSize: 12.5, color: viewMode === mode ? '#17203A' : '#64748B' }}>
                  {mode === 'day' ? `✏️ Edit ${selectedDay}` : '📅 Full Week Grid'}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {viewMode === 'week' ? (
            <View style={{ gap: 10 }}>
              {DAYS_OF_WEEK.map((d) => {
                const plan = meals[d] || { breakfast: '', lunch: '', dinner: '' };
                return (
                  <TouchableOpacity
                    key={d}
                    style={[styles.card, { gap: 4 }]}
                    onPress={() => {
                      setSelectedDay(d);
                      setViewMode('day');
                    }}
                  >
                    <Text style={[styles.cardTitle, { color: '#0284C7' }]}>{d}</Text>
                    <Text style={{ fontFamily: 'Nunito-Bold', fontSize: 12.5, color: '#475569' }}>🌅 {plan.breakfast || '—'}</Text>
                    <Text style={{ fontFamily: 'Nunito-Bold', fontSize: 12.5, color: '#475569' }}>☀️ {plan.lunch || '—'}</Text>
                    <Text style={{ fontFamily: 'Nunito-Bold', fontSize: 12.5, color: '#17203A' }}>🌙 {plan.dinner || '—'}</Text>
                  </TouchableOpacity>
                );
              })}
              <TouchableOpacity style={styles.groceryBtn} onPress={handleSendWeekToGroceries}>
                <Text style={styles.groceryBtnText}>🛒 Send Full Week to Grocery List</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.card}>
            <Text style={styles.cardTitle}>{selectedDay} Menu</Text>

            <Text style={styles.mealLabel}>🌅 Breakfast</Text>
            <TextInput
              style={styles.fullInput}
              placeholder="Enter breakfast..."
              placeholderTextColor="#94A3B8"
              value={dayPlan.breakfast}
              onChangeText={(txt) => handleUpdateMeal('breakfast', txt)}
            />

            <Text style={styles.mealLabel}>☀️ Lunch</Text>
            <TextInput
              style={styles.fullInput}
              placeholder="Enter lunch..."
              placeholderTextColor="#94A3B8"
              value={dayPlan.lunch}
              onChangeText={(txt) => handleUpdateMeal('lunch', txt)}
            />

            <Text style={styles.mealLabel}>🌙 Dinner</Text>
            <TextInput
              style={styles.fullInput}
              placeholder="Enter dinner..."
              placeholderTextColor="#94A3B8"
              value={dayPlan.dinner}
              onChangeText={(txt) => handleUpdateMeal('dinner', txt)}
            />

            <TouchableOpacity style={styles.groceryBtn} onPress={handleSendDayToGroceries}>
              <Text style={styles.groceryBtnText}>🛒 Send {selectedDay} Menu to Grocery List</Text>
            </TouchableOpacity>

            {recipes.length > 0 && (
              <View style={{ gap: 6, marginTop: 4 }}>
                <Text style={styles.mealLabel}>📖 Quick Fill Dinner from Recipes</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                  {recipes.map((r) => (
                    <TouchableOpacity
                      key={r.id}
                      style={[styles.yearlyPill, { backgroundColor: '#FFF7ED', borderColor: '#FDBA74' }]}
                      onPress={() => handleUpdateMeal('dinner', r.title)}
                    >
                      <Text style={[styles.yearlyPillText, { color: '#C2410C' }]}>+ {r.title}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>
            )}

            <TouchableOpacity
              style={{ alignItems: 'center', paddingVertical: 6 }}
              onPress={() => {
                handleUpdateMeal('breakfast', '');
                handleUpdateMeal('lunch', '');
                handleUpdateMeal('dinner', '');
              }}
            >
              <Text style={{ fontFamily: 'Nunito-Bold', fontSize: 12, color: '#94A3B8' }}>Clear {selectedDay} Meals</Text>
            </TouchableOpacity>
          </View>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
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
  body: { flex: 1, padding: 16 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cardTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 17, color: '#17203A' },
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
  emojiPill: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emojiPillActive: { backgroundColor: '#FEF3C7', borderWidth: 1.5, borderColor: '#F59E0B' },
  primaryBtn: { backgroundColor: '#2F5FD0', borderRadius: 14, paddingVertical: 12, alignItems: 'center' },
  primaryBtnText: { fontFamily: 'Nunito-ExtraBold', fontSize: 14.5, color: '#FFFFFF' },
  milestoneCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  milestoneEmojiWrap: {
    width: 46,
    height: 46,
    borderRadius: 16,
    backgroundColor: '#FFFBEB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  milestoneTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 15.5, color: '#17203A' },
  milestoneDate: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#64748B' },
  countdownBadge: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    marginRight: 4,
  },
  countdownText: { fontFamily: 'Nunito-ExtraBold', fontSize: 12, color: '#B45309' },
  tabBarWrap: { backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: '#E2E8F0' },
  tabBarScroll: { paddingHorizontal: 16, paddingVertical: 10, gap: 8 },
  dayPill: { paddingHorizontal: 16, paddingVertical: 7, borderRadius: 16, backgroundColor: '#F1F5F9' },
  dayPillActive: { backgroundColor: '#2F5FD0' },
  dayPillText: { fontFamily: 'Nunito-Bold', fontSize: 13, color: '#475569' },
  dayPillTextActive: { color: '#FFFFFF', fontFamily: 'Nunito-ExtraBold' },
  mealLabel: { fontFamily: 'Fredoka-SemiBold', fontSize: 14, color: '#17203A', marginTop: 4 },
  yearlyPill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
  },
  yearlyPillActive: { backgroundColor: '#EFF6FF', borderWidth: 1, borderColor: '#BFDBFE' },
  yearlyPillText: { fontFamily: 'Nunito-Bold', fontSize: 12.5, color: '#475569' },
  yearlyTag: { backgroundColor: '#EFF6FF', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8 },
  yearlyTagText: { fontFamily: 'Nunito-ExtraBold', fontSize: 10, color: '#2F5FD0' },
  groceryBtn: {
    marginTop: 6,
    backgroundColor: '#ECFDF5',
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  groceryBtnText: { fontFamily: 'Nunito-ExtraBold', fontSize: 13.5, color: '#059669' },
});
