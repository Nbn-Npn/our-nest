import React, { useState, useEffect, useMemo } from 'react';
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
  FamilyPantryItem,
  WeeklyMealPlan,
  DAYS_OF_WEEK,
  FamilyHubService,
} from '../../../core/FamilyHubService';
import {
  suggestMealsFromPantry,
  MealMoodTag,
  MealSlotFilter,
  SuggestedMeal,
} from '../../../core/MealSuggestionEngine';
import { useAppDialog } from '../../components/AppDialog';
import { FamilyCalendarGrid } from '../../components/FamilyCalendarGrid';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import { ModalScrollView, useModalScrollFix } from '../../components/ModalScrollView';
import { useThemedStyles, useAppTheme, adaptColorForDark } from '../../theme';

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
  const styles = useThemedStyles(baseStyles);
  const { isDark: __isDark } = useAppTheme();
  const { modalShowTick, handleModalShow } = useModalScrollFix(visible);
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
            <Text style={styles.headerTitle}>Special Days</Text>
            <Text style={styles.headerSub}>Countdown to milestones</Text>
          </View>
          <TouchableOpacity
            style={[styles.iconCircleBtn, { backgroundColor: adaptColorForDark('#FEF3C7', __isDark, 'input') }]}
            onPress={() => setIsAdding(!isAdding)}
          >
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#D97706" strokeWidth={2.5}>
              <Path d={isAdding ? 'M18 6L6 18M6 6l12 12' : 'M12 5v14M5 12h14'} />
            </Svg>
          </TouchableOpacity>
        </View>

        <ModalScrollView refreshTrigger={modalShowTick} style={styles.body}  nestedScrollEnabled={true} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 64, gap: 12 }}>
          <View style={{ flexDirection: 'row', backgroundColor: '#E2E8F0', borderRadius: 14, padding: 3, gap: 3 }}>
            {(['list', 'calendar'] as const).map((mode) => (
              <TouchableOpacity
                key={mode}
                style={{ flex: 1, paddingVertical: 7, borderRadius: 11, alignItems: 'center', backgroundColor: viewMode === mode ? '#FFFFFF' : 'transparent' }}
                onPress={() => setViewMode(mode)}
              >
                <Text style={{ fontFamily: 'Nunito-ExtraBold', fontSize: 12, color: viewMode === mode ? '#17203A' : '#64748B' }}>
                  {mode === 'list' ? 'Countdowns' : 'Calendar View'}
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
        </ModalScrollView>
      </View>
    </Modal>
  );
};

/* ============================================================================
 * 6. WEEKLY MEALS PLANNER MODAL
 * ==========================================================================*/
export const MealsModal: React.FC<
  HubModalBaseProps & {
    meals: WeeklyMealPlan;
    recipes?: FamilyRecipe[];
    pantry?: FamilyPantryItem[];
    initialViewMode?: 'day' | 'week' | 'suggest';
    onOpenPantry?: () => void;
  }
> = ({
  visible,
  circleId,
  meals,
  recipes = [],
  pantry = [],
  initialViewMode = 'day',
  onOpenPantry,
  onClose,
}) => {
  const styles = useThemedStyles(baseStyles);
  const { isDark: __isDark } = useAppTheme();
  const { modalShowTick, handleModalShow } = useModalScrollFix(visible);
  const { showDialog } = useAppDialog();
  const { isTablet, isLandscape, modalMaxWidth } = useResponsiveLayout();
  const twoCol = isTablet || isLandscape;

  const [selectedDay, setSelectedDay] = useState('Mon');
  const [viewMode, setViewMode] = useState<'day' | 'week' | 'suggest'>(initialViewMode);
  const [cravingText, setCravingText] = useState('');
  const [moodTag, setMoodTag] = useState<MealMoodTag>('Anything');
  const [slotFilter, setSlotFilter] = useState<MealSlotFilter>('any');

  useEffect(() => {
    if (visible) {
      setViewMode(initialViewMode);
    }
  }, [visible, initialViewMode]);

  const suggestions = useMemo(
    () =>
      suggestMealsFromPantry({
        pantry,
        recipes,
        cravingText,
        moodTag,
        mealSlot: slotFilter,
      }),
    [pantry, recipes, cravingText, moodTag, slotFilter]
  );

  if (!visible) return null;

  const dayPlan = meals[selectedDay] || { breakfast: '', lunch: '', dinner: '' };
  const inStockPantryCount = pantry.filter((p) => Number(p.quantity) > 0).length;
  const lowPantryCount = pantry.filter((p) => Number(p.quantity) <= Number(p.lowThreshold ?? 1)).length;

  const handlePlanSuggestedMeal = async (s: SuggestedMeal) => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    await handleUpdateMeal(s.slot, s.title);
    showDialog({
      title: 'Added to Meal Plan',
      message: `${s.title} was saved for ${selectedDay} ${s.slot}.`,
      type: 'success',
    });
  };

  const handleCookSuggestedMeal = async (s: SuggestedMeal) => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const { deductedItems, restockedItems } =
      await FamilyHubService.getInstance().cookMealAndDeductPantry(
        circleId,
        s.ingredients,
        true
      );
    if (deductedItems.length === 0) {
      showDialog({
        title: 'No Matching Pantry Items',
        message: `Add ingredients like ${s.ingredients.slice(0, 3).join(', ')} to your Pantry so cooking auto-tracks stock.`,
        type: 'info',
      });
      return;
    }
    const restockNote =
      restockedItems.length > 0
        ? `\n\nRunning low — auto-added to Weekly Groceries: ${restockedItems.join(', ')}.`
        : '';
    showDialog({
      title: `Cooked ${s.title}`,
      message: `Updated pantry stock for: ${deductedItems.join(', ')}.${restockNote}`,
      type: 'success',
    });
  };

  const handleAddMissingToGrocery = async (s: SuggestedMeal) => {
    if (s.missingIngredients.length === 0) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const { addedCount } = await FamilyHubService.getInstance().addItemsToGroceryList(
      circleId,
      s.missingIngredients
    );
    showDialog({
      title: addedCount > 0 ? 'Missing Items Added' : 'Already Listed',
      message:
        addedCount > 0
          ? `Added ${addedCount} missing ingredient${addedCount === 1 ? '' : 's'} for ${s.title} to Weekly Groceries.`
          : 'All missing ingredients are already on your Grocery List.',
      type: addedCount > 0 ? 'success' : 'info',
    });
  };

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

        <ModalScrollView refreshTrigger={modalShowTick}
          style={styles.body}
           nestedScrollEnabled={true} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 64,
            gap: 12,
            maxWidth: modalMaxWidth,
            alignSelf: 'center',
            width: '100%' }}>
          <View style={{ flexDirection: 'row', backgroundColor: '#E2E8F0', borderRadius: 14, padding: 3, gap: 3 }}>
            {(['day', 'week', 'suggest'] as const).map((mode) => (
              <TouchableOpacity
                key={mode}
                style={{ flex: 1, paddingVertical: 8, borderRadius: 11, alignItems: 'center', backgroundColor: viewMode === mode ? '#FFFFFF' : 'transparent' }}
                onPress={() => setViewMode(mode)}
              >
                <Text style={{ fontFamily: 'Nunito-ExtraBold', fontSize: 12, color: viewMode === mode ? '#17203A' : '#64748B' }}>
                  {mode === 'day' ? `Edit ${selectedDay}` : mode === 'week' ? 'Full Week' : 'Suggest Meals'}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {viewMode === 'suggest' ? (
            <View style={{ gap: 12 }}>
              <View style={styles.card}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>What do you feel like eating today?</Text>
                    <Text style={{ fontFamily: 'Nunito-Bold', fontSize: 12, color: '#64748B' }}>
                      {inStockPantryCount} pantry item{inStockPantryCount === 1 ? '' : 's'} stocked
                      {lowPantryCount > 0 ? ` · ${lowPantryCount} running low` : ''}
                    </Text>
                  </View>
                  {onOpenPantry && (
                    <TouchableOpacity
                      style={[styles.yearlyPill, { backgroundColor: adaptColorForDark('#ECFDF5', __isDark, 'input'), borderWidth: 1, borderColor: '#A7F3D0' }]}
                      onPress={() => {
                        onClose();
                        onOpenPantry();
                      }}
                    >
                      <Text style={[styles.yearlyPillText, { color: '#0F7F72' }]}>Open Pantry</Text>
                    </TouchableOpacity>
                  )}
                </View>

                <TextInput
                  style={styles.fullInput}
                  placeholder="Craving spicy, pasta, chicken, quick breakfast..."
                  placeholderTextColor="#94A3B8"
                  value={cravingText}
                  onChangeText={setCravingText}
                />

                <Text style={styles.mealLabel}>Meal Slot</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                  {(['any', 'breakfast', 'lunch', 'dinner'] as MealSlotFilter[]).map((slot) => (
                    <TouchableOpacity
                      key={slot}
                      style={[styles.yearlyPill, slotFilter === slot && styles.yearlyPillActive]}
                      onPress={() => setSlotFilter(slot)}
                    >
                      <Text style={[styles.yearlyPillText, slotFilter === slot && { color: '#2F5FD0' }]}>
                        {slot === 'any' ? 'Any Meal' : slot.charAt(0).toUpperCase() + slot.slice(1)}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>

                <Text style={styles.mealLabel}>Mood / Preference</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                  {(['Anything', 'Quick', 'Healthy', 'Comfort', 'High Protein', 'Vegetarian'] as MealMoodTag[]).map((m) => (
                    <TouchableOpacity
                      key={m}
                      style={[styles.yearlyPill, moodTag === m && styles.yearlyPillActive]}
                      onPress={() => setMoodTag(m)}
                    >
                      <Text style={[styles.yearlyPillText, moodTag === m && { color: '#2F5FD0' }]}>{m}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>

              <View style={twoCol ? { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10 } : { gap: 10 }}>
                {suggestions.map((s) => {
                  const badgeBg = s.matchPct >= 75 ? '#DCFCE7' : s.matchPct >= 40 ? '#FEF3C7' : '#F1F5F9';
                  const badgeColor = s.matchPct >= 75 ? '#059669' : s.matchPct >= 40 ? '#B45309' : '#475569';
                  return (
                    <View key={s.id} style={[styles.card, twoCol && { width: '48.8%' }]}>
                      <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.cardTitle}>{s.title}</Text>
                          <Text style={{ fontFamily: 'Nunito-Bold', fontSize: 11.5, color: '#64748B' }}>
                            {s.slot.charAt(0).toUpperCase() + s.slot.slice(1)} · {s.prepMinutes} min
                            {s.isFamilyRecipe ? ' · Saved Recipe' : ''}
                          </Text>
                        </View>
                        <View style={{ backgroundColor: badgeBg, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 10 }}>
                          <Text style={{ fontFamily: 'Nunito-ExtraBold', fontSize: 11, color: badgeColor }}>
                            {s.matchPct}% Match
                          </Text>
                        </View>
                      </View>

                      {s.matchedIngredients.length > 0 && (
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5 }}>
                          {s.matchedIngredients.map((ing) => (
                            <View key={`in-${ing}`} style={{ backgroundColor: '#ECFDF5', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 }}>
                              <Text style={{ fontFamily: 'Nunito-Bold', fontSize: 11, color: '#0F7F72' }}>In pantry: {ing}</Text>
                            </View>
                          ))}
                        </View>
                      )}

                      {s.missingIngredients.length > 0 && (
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5 }}>
                          {s.missingIngredients.map((ing) => (
                            <View key={`miss-${ing}`} style={{ backgroundColor: '#FFFBEB', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 }}>
                              <Text style={{ fontFamily: 'Nunito-Bold', fontSize: 11, color: '#B45309' }}>Need: {ing}</Text>
                            </View>
                          ))}
                        </View>
                      )}

                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
                        <TouchableOpacity
                          style={[styles.primaryBtn, { flex: 1, paddingVertical: 9 }]}
                          onPress={() => handlePlanSuggestedMeal(s)}
                        >
                          <Text style={[styles.primaryBtnText, { fontSize: 12.5 }]}>Plan {selectedDay}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.groceryBtn, { flex: 1, marginTop: 0, paddingVertical: 9 }]}
                          onPress={() => handleCookSuggestedMeal(s)}
                        >
                          <Text style={[styles.groceryBtnText, { fontSize: 12.5 }]}>Cook Now</Text>
                        </TouchableOpacity>
                      </View>

                      {s.missingIngredients.length > 0 && (
                        <TouchableOpacity
                          style={{ alignItems: 'center', paddingVertical: 4 }}
                          onPress={() => handleAddMissingToGrocery(s)}
                        >
                          <Text style={{ fontFamily: 'Nunito-ExtraBold', fontSize: 12, color: '#2F5FD0' }}>
                            + Add {s.missingIngredients.length} missing to Grocery List
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  );
                })}
              </View>
            </View>
          ) : viewMode === 'week' ? (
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
                    <Text style={{ fontFamily: 'Nunito-Bold', fontSize: 12.5, color: '#475569' }}>Breakfast: {plan.breakfast || '—'}</Text>
                    <Text style={{ fontFamily: 'Nunito-Bold', fontSize: 12.5, color: '#475569' }}>Lunch: {plan.lunch || '—'}</Text>
                    <Text style={{ fontFamily: 'Nunito-Bold', fontSize: 12.5, color: '#17203A' }}>Dinner: {plan.dinner || '—'}</Text>
                  </TouchableOpacity>
                );
              })}
              <TouchableOpacity style={styles.groceryBtn} onPress={handleSendWeekToGroceries}>
                <Text style={styles.groceryBtnText}>Send Full Week to Grocery List</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.card}>
            <Text style={styles.cardTitle}>{selectedDay} Menu</Text>

            <Text style={styles.mealLabel}>Breakfast</Text>
            <TextInput
              style={styles.fullInput}
              placeholder="Enter breakfast..."
              placeholderTextColor="#94A3B8"
              value={dayPlan.breakfast}
              onChangeText={(txt) => handleUpdateMeal('breakfast', txt)}
            />

            <Text style={styles.mealLabel}>Lunch</Text>
            <TextInput
              style={styles.fullInput}
              placeholder="Enter lunch..."
              placeholderTextColor="#94A3B8"
              value={dayPlan.lunch}
              onChangeText={(txt) => handleUpdateMeal('lunch', txt)}
            />

            <Text style={styles.mealLabel}>Dinner</Text>
            <TextInput
              style={styles.fullInput}
              placeholder="Enter dinner..."
              placeholderTextColor="#94A3B8"
              value={dayPlan.dinner}
              onChangeText={(txt) => handleUpdateMeal('dinner', txt)}
            />

            <TouchableOpacity style={styles.groceryBtn} onPress={handleSendDayToGroceries}>
              <Text style={styles.groceryBtnText}>Send {selectedDay} Menu to Grocery List</Text>
            </TouchableOpacity>

            {recipes.length > 0 && (
              <View style={{ gap: 6, marginTop: 4 }}>
                <Text style={styles.mealLabel}>Quick Fill Dinner from Recipes</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                  {recipes.map((r) => (
                    <TouchableOpacity
                      key={r.id}
                      style={[styles.yearlyPill, { backgroundColor: adaptColorForDark('#FFF7ED', __isDark, 'input'), borderColor: '#FDBA74' }]}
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
  body: { flex: 1 },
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
