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
  Image,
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

interface HubModalBaseProps {
  visible: boolean;
  circleId: string;
  userName: string;
  onClose: () => void;
}

/* ============================================================================
 * 7. FAMILY TIMETABLE MODAL
 * ==========================================================================*/
export const TimetableModal: React.FC<
  HubModalBaseProps & { timetable: FamilyTimetableEntry[]; memberNames: string[] }
> = ({ visible, circleId, timetable, memberNames, onClose }) => {
  const [selectedDay, setSelectedDay] = useState('Mon');
  const [title, setTitle] = useState('');
  const [startTime, setStartTime] = useState('9:00 AM');
  const [endTime, setEndTime] = useState('10:30 AM');
  const [memberName, setMemberName] = useState(memberNames[0] || 'Maya');
  const [isAdding, setIsAdding] = useState(false);

  if (!visible) return null;

  const dayItems = timetable.filter((t) => t.day === selectedDay);

  const handleSave = async () => {
    if (!title.trim()) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const palette = ['#EC4899', '#2F5FD0', '#10B981', '#F59E0B', '#8B5CF6'];
    const color = palette[timetable.length % palette.length];
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      timetable: [
        ...prev.timetable,
        {
          id: `tt-${Date.now()}`,
          day: selectedDay,
          startTime: startTime.trim() || '9:00 AM',
          endTime: endTime.trim() || '10:00 AM',
          title: title.trim(),
          memberName,
          color,
        },
      ],
    }));
    setTitle('');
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
            <Text style={styles.headerSub}>Share school & work schedules</Text>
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
                  onPress={() => setSelectedDay(d)}
                >
                  <Text style={[styles.dayPillText, active && styles.dayPillTextActive]}>{d}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        <ScrollView style={styles.body} contentContainerStyle={{ paddingBottom: 40, gap: 12 }}>
          {isAdding && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Add Class / Activity ({selectedDay})</Text>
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
              <TouchableOpacity style={styles.primaryBtn} onPress={handleSave}>
                <Text style={styles.primaryBtnText}>Add to Timetable</Text>
              </TouchableOpacity>
            </View>
          )}

          {dayItems.length === 0 ? (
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
 * 8. FAMILY RECIPES MODAL
 * ==========================================================================*/
export const RecipesModal: React.FC<HubModalBaseProps & { recipes: FamilyRecipe[] }> = ({
  visible,
  circleId,
  userName,
  recipes,
  onClose,
}) => {
  const [title, setTitle] = useState('');
  const [prepTime, setPrepTime] = useState('25 mins');
  const [ingredients, setIngredients] = useState('');
  const [steps, setSteps] = useState('');
  const [imageUri, setImageUri] = useState<string | undefined>(undefined);
  const [isAdding, setIsAdding] = useState(false);

  if (!visible) return null;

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
          servings: '4',
          ingredients: ingredients
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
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

        <ScrollView style={styles.body} contentContainerStyle={{ paddingBottom: 40, gap: 12 }}>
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

          {recipes.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyHint}>No recipes yet. Tap + to share a favorite family dish!</Text>
            </View>
          ) : (
            recipes.map((rec) => (
              <View key={rec.id} style={styles.card}>
                <View style={styles.cardHeaderRow}>
                  <Text style={styles.rowTitle}>{rec.title}</Text>
                  <TouchableOpacity onPress={() => handleDelete(rec.id)}>
                    <Text style={styles.deleteLink}>Delete</Text>
                  </TouchableOpacity>
                </View>
                <Text style={styles.rowSub}>⏱ {rec.prepTime} · Added by {rec.addedBy}</Text>
                {!!rec.imageUri && (
                  <Image source={{ uri: rec.imageUri }} style={{ width: '100%', height: 150, borderRadius: 12 }} resizeMode="cover" />
                )}
                {rec.ingredients.length > 0 && (
                  <Text style={styles.recipeBody}>Ingredients: {rec.ingredients.join(', ')}</Text>
                )}
                {!!rec.steps && <Text style={styles.recipeBody}>{rec.steps}</Text>}
              </View>
            ))
          )}
        </ScrollView>
      </View>
    </Modal>
  );
};

/* ============================================================================
 * 9. FAMILY GALLERY MODAL
 * ==========================================================================*/
export const GalleryModal: React.FC<HubModalBaseProps & { gallery: FamilyGalleryItem[] }> = ({
  visible,
  circleId,
  userName,
  gallery,
  onClose,
}) => {
  const [viewingItem, setViewingItem] = useState<FamilyGalleryItem | null>(null);

  if (!visible) return null;

  const handleUploadPhoto = async () => {
    try {
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.8,
      });
      if (!res.canceled && res.assets?.[0]?.uri) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
          ...prev,
          gallery: [
            {
              id: `gal-${Date.now()}`,
              uri: res.assets[0].uri,
              caption: `Shared by ${userName}`,
              addedBy: userName,
              createdAt: Date.now(),
            },
            ...prev.gallery,
          ],
        }));
      }
    } catch {}
  };

  const handleDelete = async (id: string) => {
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      gallery: prev.gallery.filter((g) => g.id !== id),
    }));
    setViewingItem(null);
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
            <Text style={styles.headerSub}>{gallery.length} shared memories</Text>
          </View>
          <TouchableOpacity
            style={[styles.iconCircleBtn, { backgroundColor: '#FEF9C3' }]}
            onPress={handleUploadPhoto}
          >
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#CA8A04" strokeWidth={2.5}>
              <Path d="M12 5v14M5 12h14" />
            </Svg>
          </TouchableOpacity>
        </View>

        <ScrollView style={styles.body} contentContainerStyle={{ paddingBottom: 40 }}>
          {gallery.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyHint}>No photos or videos yet. Tap + to add family memories!</Text>
              <TouchableOpacity style={[styles.primaryBtn, { marginTop: 14, paddingHorizontal: 22 }]} onPress={handleUploadPhoto}>
                <Text style={styles.primaryBtnText}>Upload First Photo</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.galleryGrid}>
              {gallery.map((item) => (
                <TouchableOpacity
                  key={item.id}
                  style={styles.galleryTile}
                  onPress={() => setViewingItem(item)}
                  activeOpacity={0.85}
                >
                  <Image source={{ uri: item.uri }} style={styles.galleryImg} resizeMode="cover" />
                </TouchableOpacity>
              ))}
            </View>
          )}
        </ScrollView>

        {viewingItem && (
          <Modal visible={true} transparent={true} animationType="fade" onRequestClose={() => setViewingItem(null)}>
            <View style={styles.lightboxBackdrop}>
              <Image source={{ uri: viewingItem.uri }} style={styles.lightboxImg} resizeMode="contain" />
              <Text style={styles.lightboxCaption}>{viewingItem.caption}</Text>
              <View style={styles.lightboxActions}>
                <TouchableOpacity style={styles.lightboxClose} onPress={() => setViewingItem(null)}>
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
  body: { flex: 1, padding: 16 },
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
  lightboxBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.94)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
    gap: 16,
  },
  lightboxImg: { width: '100%', height: '65%', borderRadius: 16 },
  lightboxCaption: { fontFamily: 'Nunito-Bold', fontSize: 14, color: '#FFFFFF' },
  lightboxActions: { flexDirection: 'row', gap: 12 },
  lightboxClose: { backgroundColor: '#2F5FD0', paddingHorizontal: 22, paddingVertical: 10, borderRadius: 14 },
  lightboxDelete: { backgroundColor: '#EF4444', paddingHorizontal: 22, paddingVertical: 10, borderRadius: 14 },
  lightboxBtnText: { fontFamily: 'Nunito-ExtraBold', fontSize: 14, color: '#FFFFFF' },
});
