import React, { useMemo, useState } from 'react';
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
  Image,
  Share,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import {
  FamilyTimetableEntry,
  FamilyRecipe,
  FamilyGalleryItem,
  DAYS_OF_WEEK,
  FamilyHubService,
} from '../../../core/FamilyHubService';
import { useAppDialog } from '../../components/AppDialog';

interface HubModalBaseProps {
  visible: boolean;
  circleId: string;
  userName: string;
  onClose: () => void;
}

function getTodayShort(): string {
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date().getDay()];
}

/* ============================================================================
 * 7. FAMILY TIMETABLE MODAL (DAY / WEEK OVERVIEW + MON–FRI QUICK APPLY)
 * ==========================================================================*/
export const TimetableModal: React.FC<
  HubModalBaseProps & { timetable: FamilyTimetableEntry[]; memberNames: string[] }
> = ({ visible, circleId, timetable, memberNames, onClose }) => {
  const [selectedDay, setSelectedDay] = useState(getTodayShort());
  const [viewMode, setViewMode] = useState<'day' | 'week'>('day');
  const [title, setTitle] = useState('');
  const [startTime, setStartTime] = useState('9:00 AM');
  const [endTime, setEndTime] = useState('10:30 AM');
  const [memberName, setMemberName] = useState(memberNames[0] || 'All Family');
  const [memberFilter, setMemberFilter] = useState<string>('All');
  const [applyWeekdays, setApplyWeekdays] = useState(false);
  const [isAdding, setIsAdding] = useState(false);

  if (!visible) return null;

  const filteredAll = timetable.filter((t) => memberFilter === 'All' || t.memberName === memberFilter);
  const dayItems = filteredAll.filter((t) => t.day === selectedDay);

  const handleSave = async () => {
    if (!title.trim()) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const palette = ['#EC4899', '#2F5FD0', '#10B981', '#F59E0B', '#8B5CF6'];
    const color = palette[timetable.length % palette.length];
    const targetDays = applyWeekdays ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] : [selectedDay];
    const newEntries: FamilyTimetableEntry[] = targetDays.map((day, i) => ({
      id: `tt-${Date.now()}-${i}`,
      day,
      startTime: startTime.trim() || '9:00 AM',
      endTime: endTime.trim() || '10:00 AM',
      title: title.trim(),
      memberName,
      color,
    }));
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      timetable: [...prev.timetable, ...newEntries],
    }));
    setTitle('');
    setApplyWeekdays(false);
    setIsAdding(false);
  };

  const handleDelete = async (id: string) => {
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      timetable: prev.timetable.filter((t) => t.id !== id),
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
            <Text style={styles.headerTitle}>Timetable</Text>
            <Text style={styles.headerSub}>School, sports &amp; work schedules</Text>
          </View>
          <TouchableOpacity
            style={[styles.iconCircleBtn, { backgroundColor: '#FCE7F3' }]}
            onPress={() => setIsAdding(!isAdding)}
          >
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#DB2777" strokeWidth={2.5}>
              <Path d={isAdding ? 'M18 6L6 18M6 6l12 12' : 'M12 5v14M5 12h14'} />
            </Svg>
          </TouchableOpacity>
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
                    setSelectedDay(d);
                    setViewMode('day');
                  }}
                >
                  <Text style={[styles.dayPillText, active && styles.dayPillTextActive]}>{d}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        <ScrollView style={styles.body}  nestedScrollEnabled={true} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 64, gap: 12, flexGrow: 1 }}>
          <View style={styles.segmentRow}>
            {(['day', 'week'] as const).map((m) => (
              <TouchableOpacity
                key={m}
                style={[styles.segmentBtn, viewMode === m && styles.segmentBtnActive]}
                onPress={() => setViewMode(m)}
              >
                <Text style={[styles.segmentText, viewMode === m && styles.segmentTextActive]}>
                  {m === 'day' ? `${selectedDay} Schedule` : 'Full Week Grid'}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {['All', ...memberNames].map((m) => (
              <TouchableOpacity
                key={`filter-${m}`}
                style={[styles.chip, memberFilter === m && styles.chipActive]}
                onPress={() => setMemberFilter(m)}
              >
                <Text style={[styles.chipText, memberFilter === m && styles.chipTextActive]}>{m}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          {isAdding && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Add Class / Activity</Text>
              <TextInput
                style={styles.fullInput}
                placeholder="Subject or activity title"
                placeholderTextColor="#94A3B8"
                value={title}
                onChangeText={setTitle}
              />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TextInput
                  style={[styles.fullInput, { flex: 1 }]}
                  placeholder="Start (e.g. 9:00 AM)"
                  placeholderTextColor="#94A3B8"
                  value={startTime}
                  onChangeText={setStartTime}
                />
                <TextInput
                  style={[styles.fullInput, { flex: 1 }]}
                  placeholder="End (e.g. 10:30 AM)"
                  placeholderTextColor="#94A3B8"
                  value={endTime}
                  onChangeText={setEndTime}
                />
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {memberNames.map((m) => (
                  <TouchableOpacity
                    key={m}
                    style={[styles.chip, memberName === m && styles.chipActive]}
                    onPress={() => setMemberName(m)}
                  >
                    <Text style={[styles.chipText, memberName === m && styles.chipTextActive]}>{m}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <TouchableOpacity
                style={[styles.chip, applyWeekdays && { backgroundColor: '#FCE7F3', borderWidth: 1, borderColor: '#EC4899' }, { alignSelf: 'flex-start' }]}
                onPress={() => setApplyWeekdays(!applyWeekdays)}
              >
                <Text style={[styles.chipText, applyWeekdays && { color: '#BE185D' }]}>
                  {applyWeekdays ? 'Applying to Mon–Fri' : 'Repeat Mon–Fri'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.primaryBtn} onPress={handleSave}>
                <Text style={styles.primaryBtnText}>Add to Timetable</Text>
              </TouchableOpacity>
            </View>
          )}

          {viewMode === 'week' ? (
            <View style={{ gap: 10 }}>
              {DAYS_OF_WEEK.map((d) => {
                const items = filteredAll.filter((t) => t.day === d);
                return (
                  <TouchableOpacity
                    key={d}
                    style={styles.card}
                    onPress={() => {
                      setSelectedDay(d);
                      setViewMode('day');
                    }}
                  >
                    <View style={styles.cardHeaderRow}>
                      <Text style={[styles.cardTitle, { color: d === getTodayShort() ? '#DB2777' : '#17203A' }]}>
                        {d}{d === getTodayShort() ? ' · Today' : ''}
                      </Text>
                      <Text style={styles.rowSub}>{items.length} item{items.length === 1 ? '' : 's'}</Text>
                    </View>
                    {items.length === 0 ? (
                      <Text style={styles.rowSub}>Free day</Text>
                    ) : (
                      items.map((it) => (
                        <View key={it.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                          <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: it.color }} />
                          <Text style={[styles.rowSub, { color: '#17203A' }]}>{it.startTime} · {it.title} ({it.memberName})</Text>
                        </View>
                      ))
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : dayItems.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyHint}>No schedule entries for {selectedDay}. Tap + to add.</Text>
            </View>
          ) : (
            dayItems.map((item) => (
              <View key={item.id} style={styles.rowCard}>
                <View style={[styles.colorAccent, { backgroundColor: item.color }]} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>{item.title}</Text>
                  <Text style={styles.rowSub}>
                    {item.startTime} – {item.endTime} · {item.memberName}
                  </Text>
                </View>
                <TouchableOpacity onPress={() => handleDelete(item.id)}>
                  <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="#94A3B8" strokeWidth={2.2}>
                    <Path d="M18 6L6 18M6 6l12 12" />
                  </Svg>
                </TouchableOpacity>
              </View>
            ))
          )}
        </ScrollView>
      </View>
    </Modal>
  );
};

/* ============================================================================
 * 8. FAMILY RECIPES MODAL (SEARCH, SERVINGS, COOK MODE, ADD TO DINNER, SHARE)
 * ==========================================================================*/
export const RecipesModal: React.FC<HubModalBaseProps & { recipes: FamilyRecipe[] }> = ({
  visible,
  circleId,
  userName,
  recipes,
  onClose,
}) => {
  const { showDialog } = useAppDialog();
  const [search, setSearch] = useState('');
  const [title, setTitle] = useState('');
  const [prepTime, setPrepTime] = useState('25 mins');
  const [servings, setServings] = useState('4');
  const [ingredients, setIngredients] = useState('');
  const [steps, setSteps] = useState('');
  const [imageUri, setImageUri] = useState<string | undefined>(undefined);
  const [isAdding, setIsAdding] = useState(false);
  const [cookRecipe, setCookRecipe] = useState<FamilyRecipe | null>(null);
  const [checkedIngs, setCheckedIngs] = useState<Record<string, boolean>>({});

  if (!visible) return null;

  const visibleRecipes = recipes.filter((r) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      r.title.toLowerCase().includes(q) ||
      r.ingredients.some((i) => i.toLowerCase().includes(q))
    );
  });

  const handleSendIngredientsToGroceries = async (rec: FamilyRecipe) => {
    if (!rec.ingredients || rec.ingredients.length === 0) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => {
      const targetIdx = prev.lists.findIndex((l) => l.title.toLowerCase().includes('grocer'));
      const itemsToAdd = rec.ingredients.map((ing, idx) => ({
        id: `li-rec-${Date.now()}-${idx}`,
        text: `${ing} (${rec.title})`,
        done: false,
      }));
      if (targetIdx >= 0) {
        return {
          ...prev,
          lists: prev.lists.map((l, idx) =>
            idx === targetIdx
              ? { ...l, updatedAt: Date.now(), items: [...l.items, ...itemsToAdd] }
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
            items: itemsToAdd,
            updatedAt: Date.now(),
          },
          ...prev.lists,
        ],
      };
    });
    showDialog({
      title: 'Ingredients Added',
      message: `Added ${rec.ingredients.length} ingredient${rec.ingredients.length > 1 ? 's' : ''} from "${rec.title}" to Groceries.`,
      type: 'success',
    });
  };

  const handleAddToTonight = async (rec: FamilyRecipe) => {
    const today = getTodayShort();
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      meals: {
        ...prev.meals,
        [today]: {
          ...(prev.meals[today] || { breakfast: '', lunch: '', dinner: '' }),
          dinner: rec.title,
        },
      },
    }));
    showDialog({
      title: 'Added to Meal Plan',
      message: `Set "${rec.title}" as ${today}'s dinner!`,
      type: 'success',
    });
  };

  const handleShareRecipe = async (rec: FamilyRecipe) => {
    try {
      await Share.share({
        title: rec.title,
        message: `${rec.title} (${rec.prepTime} · Serves ${rec.servings})\n\nIngredients:\n${rec.ingredients.map((i) => `• ${i}`).join('\n')}\n\nSteps:\n${rec.steps}\n\n— OUR NEST`,
      });
    } catch {}
  };

  const handlePickPhoto = async () => {
    try {
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.7,
      });
      if (!res.canceled && res.assets?.[0]?.uri) {
        setImageUri(res.assets[0].uri);
      }
    } catch {}
  };

  const handleSave = async () => {
    if (!title.trim()) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      recipes: [
        {
          id: `rec-${Date.now()}`,
          title: title.trim(),
          prepTime: prepTime.trim() || '30 mins',
          servings,
          ingredients: ingredients.split(',').map((s) => s.trim()).filter(Boolean),
          steps: steps.trim(),
          imageUri,
          addedBy: userName,
        },
        ...prev.recipes,
      ],
    }));
    setTitle('');
    setIngredients('');
    setSteps('');
    setImageUri(undefined);
    setIsAdding(false);
  };

  const handleDelete = async (id: string) => {
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      recipes: prev.recipes.filter((r) => r.id !== id),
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
            <Text style={styles.headerTitle}>Family Recipes</Text>
            <Text style={styles.headerSub}>{recipes.length} saved dishes</Text>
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

        <ScrollView style={styles.body}  nestedScrollEnabled={true} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 64, gap: 12, flexGrow: 1 }}>
          <TextInput
            style={styles.fullInput}
            placeholder="Search recipes or ingredients..."
            placeholderTextColor="#94A3B8"
            value={search}
            onChangeText={setSearch}
          />

          {isAdding && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Add Family Recipe</Text>
              <TextInput
                style={styles.fullInput}
                placeholder="Dish name (e.g. Grandma's Momo)"
                placeholderTextColor="#94A3B8"
                value={title}
                onChangeText={setTitle}
              />
              <TextInput
                style={styles.fullInput}
                placeholder="Prep time (e.g. 30 mins)"
                placeholderTextColor="#94A3B8"
                value={prepTime}
                onChangeText={setPrepTime}
              />
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={styles.rowSub}>Servings:</Text>
                {['2', '4', '6', '8'].map((sv) => (
                  <TouchableOpacity key={sv} style={[styles.chip, servings === sv && styles.chipActive]} onPress={() => setServings(sv)}>
                    <Text style={[styles.chipText, servings === sv && styles.chipTextActive]}>{sv}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <TextInput
                style={styles.fullInput}
                placeholder="Ingredients (comma separated)"
                placeholderTextColor="#94A3B8"
                value={ingredients}
                onChangeText={setIngredients}
              />
              <TextInput
                style={[styles.fullInput, { minHeight: 70 }]}
                placeholder="Cooking instructions..."
                placeholderTextColor="#94A3B8"
                multiline
                value={steps}
                onChangeText={setSteps}
              />
              <TouchableOpacity style={styles.secondaryBtn} onPress={handlePickPhoto}>
                <Text style={styles.secondaryBtnText}>
                  {imageUri ? 'Dish Photo Added ✓' : 'Add Dish Photo'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.primaryBtn} onPress={handleSave}>
                <Text style={styles.primaryBtnText}>Save Recipe</Text>
              </TouchableOpacity>
            </View>
          )}

          {visibleRecipes.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyHint}>No recipes yet. Tap + to share a favorite family dish!</Text>
            </View>
          ) : (
            visibleRecipes.map((rec) => (
              <View key={rec.id} style={styles.card}>
                <View style={styles.cardHeaderRow}>
                  <Text style={styles.rowTitle}>{rec.title}</Text>
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <TouchableOpacity onPress={() => handleShareRecipe(rec)}>
                      <Text style={{ fontFamily: 'Nunito-ExtraBold', fontSize: 12.5, color: '#2F5FD0' }}>Share</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => handleDelete(rec.id)}>
                      <Text style={styles.deleteLink}>Delete</Text>
                    </TouchableOpacity>
                  </View>
                </View>
                <Text style={styles.rowSub}>{rec.prepTime} · {rec.servings || '4'} servings · By {rec.addedBy}</Text>
                {!!rec.imageUri && (
                  <Image source={{ uri: rec.imageUri }} style={{ width: '100%', height: 150, borderRadius: 12 }} resizeMode="cover" />
                )}
                {rec.ingredients.length > 0 && (
                  <Text style={styles.recipeBody}>Ingredients: {rec.ingredients.join(', ')}</Text>
                )}
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  <TouchableOpacity
                    style={[styles.groceryBtn, { flex: 1, backgroundColor: '#FFF7ED', borderColor: '#FDBA74' }]}
                    onPress={() => {
                      setCheckedIngs({});
                      setCookRecipe(rec);
                    }}
                  >
                    <Text style={[styles.groceryBtnText, { color: '#C2410C' }]}>Cook Mode</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.groceryBtn, { flex: 1 }]}
                    onPress={() => handleAddToTonight(rec)}
                  >
                    <Text style={styles.groceryBtnText}>Set Dinner</Text>
                  </TouchableOpacity>
                </View>
                {rec.ingredients.length > 0 && (
                  <TouchableOpacity style={styles.groceryBtn} onPress={() => handleSendIngredientsToGroceries(rec)}>
                    <Text style={styles.groceryBtnText}>Send Ingredients to Groceries</Text>
                  </TouchableOpacity>
                )}
              </View>
            ))
          )}
        </ScrollView>

        {/* Interactive Cook Mode Modal */}
        {cookRecipe && (
          <Modal visible animationType="slide" onRequestClose={() => setCookRecipe(null)}>
            <View style={styles.container}>
              <View style={styles.header}>
                <TouchableOpacity style={styles.iconCircleBtn} onPress={() => setCookRecipe(null)}>
                  <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#17203A" strokeWidth={2.4}>
                    <Path d="M18 6L6 18M6 6l12 12" />
                  </Svg>
                </TouchableOpacity>
                <View style={styles.headerCenter}>
                  <Text style={styles.headerTitle}>{cookRecipe.title}</Text>
                  <Text style={styles.headerSub}>Cook Mode · Check off ingredients</Text>
                </View>
                <View style={{ width: 38 }} />
              </View>
              <ScrollView style={styles.body}  nestedScrollEnabled={true} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 64, gap: 12, flexGrow: 1 }}>
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Ingredients ({cookRecipe.ingredients.length})</Text>
                  {cookRecipe.ingredients.map((ing, i) => {
                    const key = `${cookRecipe.id}-${i}`;
                    const done = Boolean(checkedIngs[key]);
                    return (
                      <TouchableOpacity
                        key={key}
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 }}
                        onPress={() => setCheckedIngs((prev) => ({ ...prev, [key]: !done }))}
                      >
                        <Text style={{ fontSize: 18 }}>{done ? '✅' : '⬜'}</Text>
                        <Text style={[styles.recipeBody, { fontSize: 15, textDecorationLine: done ? 'line-through' : 'none', color: done ? '#94A3B8' : '#17203A' }]}>
                          {ing}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Steps</Text>
                  <Text style={[styles.recipeBody, { fontSize: 15.5, lineHeight: 24, color: '#17203A' }]}>
                    {cookRecipe.steps || 'No instructions added yet.'}
                  </Text>
                </View>
              </ScrollView>
            </View>
          </Modal>
        )}
      </View>
    </Modal>
  );
};

/* ============================================================================
 * 9. FAMILY GALLERY MODAL (ALBUMS, FAVORITES, CAMERA, MULTI-UPLOAD & LIGHTBOX)
 * ==========================================================================*/
const DEFAULT_ALBUMS = ['Family Trips', 'Milestones', 'Everyday'];

export const GalleryModal: React.FC<
  HubModalBaseProps & { gallery: FamilyGalleryItem[]; albums?: string[] }
> = ({ visible, circleId, userName, gallery, albums = DEFAULT_ALBUMS, onClose }) => {
  const { showDialog } = useAppDialog();
  const [selectedAlbum, setSelectedAlbum] = useState<string>('All');
  const [memberFilter, setMemberFilter] = useState<string>('All');
  const [viewingIndex, setViewingIndex] = useState<number | null>(null);

  const albumList = albums.length > 0 ? albums : DEFAULT_ALBUMS;
  const uploaders = useMemo(
    () => ['All', ...Array.from(new Set(gallery.map((g) => g.addedBy).filter(Boolean)))],
    [gallery]
  );

  if (!visible) return null;

  const visibleGallery = gallery.filter((g) => {
    if (selectedAlbum === 'Favorites' && !g.favorite) return false;
    if (selectedAlbum !== 'All' && selectedAlbum !== 'Favorites' && (g.album || 'Everyday') !== selectedAlbum) return false;
    if (memberFilter !== 'All' && g.addedBy !== memberFilter) return false;
    return true;
  });

  const viewingItem = viewingIndex !== null ? visibleGallery[viewingIndex] || null : null;

  const handleCreateAlbum = () => {
    showDialog({
      title: 'New Photo Album',
      message: 'Create an album for your family memories:',
      type: 'prompt',
      inputPlaceholder: 'e.g. Summer 2026, Birthdays',
      buttons: [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Create',
          onPress: async (name) => {
            const clean = (name || '').trim();
            if (!clean || albumList.includes(clean)) return;
            await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
              ...prev,
              galleryAlbums: [...(prev.galleryAlbums || DEFAULT_ALBUMS), clean],
            }));
          },
        },
      ],
    });
  };

  const handleToggleFavorite = async (item: FamilyGalleryItem) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      gallery: prev.gallery.map((g) => (g.id === item.id ? { ...g, favorite: !g.favorite } : g)),
    }));
  };

  const handleMoveAlbum = async (item: FamilyGalleryItem, nextAlbum: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      gallery: prev.gallery.map((g) => (g.id === item.id ? { ...g, album: nextAlbum } : g)),
    }));
  };

  const handleEditCaption = (item: FamilyGalleryItem) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    showDialog({
      title: 'Edit Photo Caption',
      message: 'Update the caption for this family memory:',
      type: 'prompt',
      inputPlaceholder: item.caption || 'Caption...',
      buttons: [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Save',
          onPress: async (newCap) => {
            if (!newCap || !newCap.trim()) return;
            await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
              ...prev,
              gallery: prev.gallery.map((g) => (g.id === item.id ? { ...g, caption: newCap.trim() } : g)),
            }));
          },
        },
      ],
    });
  };

  const handleSharePhoto = async (item: FamilyGalleryItem) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      await Share.share({
        title: item.caption || 'OUR NEST Family Photo',
        message: `${item.caption || 'Family Memory'} · Shared via OUR NEST`,
      });
    } catch {}
  };

  const handleUploadPhotos = async (fromCamera: boolean) => {
    try {
      const res = fromCamera
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8 })
        : await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            quality: 0.8,
            allowsMultipleSelection: true,
          });
      if (!res.canceled && res.assets?.length) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        const targetAlbum = selectedAlbum !== 'All' && selectedAlbum !== 'Favorites' ? selectedAlbum : 'Everyday';
        const now = Date.now();
        const items: FamilyGalleryItem[] = res.assets.map((asset, i) => ({
          id: `gal-${now}-${i}`,
          uri: asset.uri,
          caption: `Shared by ${userName}`,
          album: targetAlbum,
          favorite: false,
          addedBy: userName,
          createdAt: now + i,
        }));
        await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
          ...prev,
          gallery: [...items, ...prev.gallery],
        }));
      }
    } catch {}
  };

  const handleDelete = async (id: string) => {
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      gallery: prev.gallery.filter((g) => g.id !== id),
    }));
    setViewingIndex(null);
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
            <Text style={styles.headerTitle}>Family Gallery</Text>
            <Text style={styles.headerSub}>{gallery.length} memories · {albumList.length} albums</Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            <TouchableOpacity style={[styles.iconCircleBtn, { backgroundColor: '#EFF6FF' }]} onPress={() => handleUploadPhotos(true)}>
              <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                <Path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                <Path d="M12 9a4 4 0 1 0 0 8 4 4 0 0 0 0-8z" />
              </Svg>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.iconCircleBtn, { backgroundColor: '#FEF9C3' }]} onPress={() => handleUploadPhotos(false)}>
              <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#CA8A04" strokeWidth={2.5}>
                <Path d="M12 5v14M5 12h14" />
              </Svg>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.tabBarWrap}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabBarScroll}>
            {['All', 'Favorites', ...albumList].map((al) => {
              const active = selectedAlbum === al;
              return (
                <TouchableOpacity
                  key={al}
                  style={[styles.dayPill, active && styles.dayPillActive]}
                  onPress={() => setSelectedAlbum(al)}
                >
                  <Text style={[styles.dayPillText, active && styles.dayPillTextActive]}>
                    {al}
                  </Text>
                </TouchableOpacity>
              );
            })}
            <TouchableOpacity style={[styles.dayPill, { backgroundColor: '#FEF9C3' }]} onPress={handleCreateAlbum}>
              <Text style={[styles.dayPillText, { color: '#A16207' }]}>+ Album</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>

        <ScrollView style={styles.body}  nestedScrollEnabled={true} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 64, gap: 12, flexGrow: 1 }}>
          {uploaders.length > 2 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {uploaders.map((u) => (
                <TouchableOpacity key={u} style={[styles.chip, memberFilter === u && styles.chipActive]} onPress={() => setMemberFilter(u)}>
                  <Text style={[styles.chipText, memberFilter === u && styles.chipTextActive]}>{u}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}

          {visibleGallery.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyHint}>No photos in this album yet. Tap the camera or + button to upload.</Text>
              <TouchableOpacity style={[styles.primaryBtn, { marginTop: 14, paddingHorizontal: 22 }]} onPress={() => handleUploadPhotos(false)}>
                <Text style={styles.primaryBtnText}>Upload Photos</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.galleryGrid}>
              {visibleGallery.map((item, idx) => (
                <TouchableOpacity
                  key={item.id}
                  style={styles.galleryTile}
                  onPress={() => setViewingIndex(idx)}
                  activeOpacity={0.85}
                >
                  <Image source={{ uri: item.uri }} style={styles.galleryImg} resizeMode="cover" />
                  {item.favorite && (
                    <View style={styles.favBadge}>
                      <Svg width={13} height={13} viewBox="0 0 24 24" fill="#EF4444" stroke="#EF4444" strokeWidth={2}>
                        <Path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                      </Svg>
                    </View>
                  )}
                  <View style={styles.albumBadge}>
                    <Text style={styles.albumBadgeText}>{item.album || 'Everyday'}</Text>
                  </View>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </ScrollView>

        {viewingItem && viewingIndex !== null && (
          <Modal visible={true} transparent={true} animationType="fade" onRequestClose={() => setViewingIndex(null)}>
            <View style={styles.lightboxBackdrop}>
              <Image source={{ uri: viewingItem.uri }} style={styles.lightboxImg} resizeMode="contain" />
              <Text style={styles.lightboxCaption}>{viewingItem.caption}</Text>
              <Text style={{ fontFamily: 'Nunito-Bold', fontSize: 11.5, color: '#94A3B8' }}>
                {viewingItem.addedBy} · {new Date(viewingItem.createdAt).toLocaleDateString()} · {viewingIndex + 1}/{visibleGallery.length}
              </Text>

              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, maxHeight: 34 }}>
                {albumList.map((al) => {
                  const active = (viewingItem.album || 'Everyday') === al;
                  return (
                    <TouchableOpacity
                      key={`lb-${al}`}
                      style={[styles.chip, active && { backgroundColor: '#F59E0B' }]}
                      onPress={() => handleMoveAlbum(viewingItem, al)}
                    >
                      <Text style={[styles.chipText, active && { color: '#FFFFFF' }]}>{al}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              <View style={styles.lightboxActions}>
                <TouchableOpacity
                  style={[styles.lightboxEdit, { opacity: viewingIndex > 0 ? 1 : 0.4 }]}
                  disabled={viewingIndex <= 0}
                  onPress={() => setViewingIndex(viewingIndex - 1)}
                >
                  <Text style={styles.lightboxBtnText}>‹ Prev</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.lightboxEdit} onPress={() => handleToggleFavorite(viewingItem)}>
                  <Text style={styles.lightboxBtnText}>{viewingItem.favorite ? 'Unfavorite' : 'Favorite'}</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.lightboxEdit} onPress={() => handleEditCaption(viewingItem)}>
                  <Text style={styles.lightboxBtnText}>Caption</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.lightboxShare} onPress={() => handleSharePhoto(viewingItem)}>
                  <Text style={styles.lightboxBtnText}>Share</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.lightboxEdit, { opacity: viewingIndex < visibleGallery.length - 1 ? 1 : 0.4 }]}
                  disabled={viewingIndex >= visibleGallery.length - 1}
                  onPress={() => setViewingIndex(viewingIndex + 1)}
                >
                  <Text style={styles.lightboxBtnText}>Next ›</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.lightboxActions}>
                <TouchableOpacity style={styles.lightboxClose} onPress={() => setViewingIndex(null)}>
                  <Text style={styles.lightboxBtnText}>Close</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.lightboxDelete} onPress={() => handleDelete(viewingItem.id)}>
                  <Text style={styles.lightboxBtnText}>Delete</Text>
                </TouchableOpacity>
              </View>
            </View>
          </Modal>
        )}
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
  tabBarWrap: { backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: '#E2E8F0' },
  tabBarScroll: { paddingHorizontal: 16, paddingVertical: 10, gap: 8 },
  dayPill: { paddingHorizontal: 16, paddingVertical: 7, borderRadius: 16, backgroundColor: '#F1F5F9' },
  dayPillActive: { backgroundColor: '#2F5FD0' },
  dayPillText: { fontFamily: 'Nunito-Bold', fontSize: 13, color: '#475569' },
  dayPillTextActive: { color: '#FFFFFF', fontFamily: 'Nunito-ExtraBold' },
  segmentRow: { flexDirection: 'row', backgroundColor: '#E2E8F0', borderRadius: 14, padding: 3, gap: 3 },
  segmentBtn: { flex: 1, paddingVertical: 7, borderRadius: 11, alignItems: 'center' },
  segmentBtnActive: { backgroundColor: '#FFFFFF', elevation: 2 },
  segmentText: { fontFamily: 'Nunito-Bold', fontSize: 12.5, color: '#475569' },
  segmentTextActive: { color: '#17203A', fontFamily: 'Nunito-ExtraBold' },
  body: { flex: 1 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cardHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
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
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 14, backgroundColor: '#F1F5F9' },
  chipActive: { backgroundColor: '#2F5FD0' },
  chipText: { fontFamily: 'Nunito-Bold', fontSize: 12.5, color: '#475569' },
  chipTextActive: { color: '#FFFFFF' },
  primaryBtn: { backgroundColor: '#2F5FD0', borderRadius: 14, paddingVertical: 12, alignItems: 'center' },
  primaryBtnText: { fontFamily: 'Nunito-ExtraBold', fontSize: 14.5, color: '#FFFFFF' },
  secondaryBtn: {
    backgroundColor: '#EFF6FF',
    borderRadius: 14,
    paddingVertical: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  secondaryBtnText: { fontFamily: 'Nunito-Bold', fontSize: 13, color: '#2F5FD0' },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 28,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  emptyHint: { fontFamily: 'Nunito-Bold', fontSize: 13.5, color: '#64748B', textAlign: 'center' },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 13,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  colorAccent: { width: 5, height: 34, borderRadius: 3 },
  rowTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 15.5, color: '#17203A' },
  rowSub: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#64748B' },
  deleteLink: { fontFamily: 'Nunito-Bold', fontSize: 12.5, color: '#EF4444' },
  recipeBody: { fontFamily: 'Nunito-Bold', fontSize: 13, color: '#475569', lineHeight: 19 },
  galleryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  galleryTile: {
    width: '48%',
    aspectRatio: 1,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: '#E2E8F0',
  },
  galleryImg: { width: '100%', height: '100%' },
  favBadge: { position: 'absolute', top: 8, right: 8, backgroundColor: 'rgba(255,255,255,0.9)', borderRadius: 12, paddingHorizontal: 5, paddingVertical: 2 },
  albumBadge: { position: 'absolute', bottom: 8, left: 8, backgroundColor: 'rgba(15,23,42,0.68)', borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2 },
  albumBadgeText: { fontFamily: 'Nunito-ExtraBold', fontSize: 10, color: '#FFFFFF' },
  lightboxBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.94)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 18,
    gap: 12,
  },
  lightboxImg: { width: '100%', height: '58%', borderRadius: 16 },
  lightboxCaption: { fontFamily: 'Nunito-Bold', fontSize: 14, color: '#FFFFFF', textAlign: 'center' },
  lightboxActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  lightboxEdit: { backgroundColor: '#475569', paddingHorizontal: 14, paddingVertical: 9, borderRadius: 12 },
  lightboxShare: { backgroundColor: '#10B981', paddingHorizontal: 14, paddingVertical: 9, borderRadius: 12 },
  lightboxClose: { backgroundColor: '#2F5FD0', paddingHorizontal: 20, paddingVertical: 10, borderRadius: 14 },
  lightboxDelete: { backgroundColor: '#EF4444', paddingHorizontal: 20, paddingVertical: 10, borderRadius: 14 },
  lightboxBtnText: { fontFamily: 'Nunito-ExtraBold', fontSize: 12.5, color: '#FFFFFF' },
  groceryBtn: {
    marginTop: 4,
    backgroundColor: '#ECFDF5',
    borderRadius: 14,
    paddingVertical: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  groceryBtnText: { fontFamily: 'Nunito-ExtraBold', fontSize: 13, color: '#059669' },
});
