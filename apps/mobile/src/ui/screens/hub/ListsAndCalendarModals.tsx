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
} from 'react-native';
import Svg, { Path, Circle, Rect } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import {
  FamilyList,
  FamilyCalendarEvent,
  FamilyHubService,
} from '../../../core/FamilyHubService';
import { useAppDialog } from '../../components/AppDialog';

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
  const [selectedListId, setSelectedListId] = useState<string | null>(null);
  const [newItemText, setNewItemText] = useState('');
  const [isCreatingList, setIsCreatingList] = useState(false);
  const [newListTitle, setNewListTitle] = useState('');

  if (!visible) return null;

  const activeList = lists.find((l) => l.id === selectedListId) || lists[0] || null;

  const handleSaveNewList = async () => {
    if (!newListTitle.trim()) return;
    const newId = `list-${Date.now()}`;
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      lists: [
        {
          id: newId,
          title: newListTitle.trim(),
          color: '#38BDF8',
          items: [],
          updatedAt: Date.now(),
        },
        ...prev.lists,
      ],
    }));
    setSelectedListId(newId);
    setNewListTitle('');
    setIsCreatingList(false);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };

  const handleCreateList = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setIsCreatingList((prev) => !prev);
  };

  const handleAddItem = async () => {
    if (!activeList || !newItemText.trim()) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const txt = newItemText.trim();
    setNewItemText('');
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

  const handleDeleteList = async (list: FamilyList) => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      lists: prev.lists.filter((l) => l.id !== list.id),
    }));
    setSelectedListId(null);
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
            <Text style={styles.headerTitle}>Family Lists</Text>
            <Text style={styles.headerSub}>{lists.length} shared checklists</Text>
          </View>
          <TouchableOpacity style={[styles.iconCircleBtn, { backgroundColor: '#E0F2FE' }]} onPress={handleCreateList}>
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

        <ScrollView style={styles.body} contentContainerStyle={{ paddingBottom: 40, gap: 12 }}>
          {isCreatingList && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Create New List</Text>
              <View style={styles.addRow}>
                <TextInput
                  style={styles.input}
                  placeholder="List title (e.g. Hardware Store)"
                  placeholderTextColor="#94A3B8"
                  value={newListTitle}
                  onChangeText={setNewListTitle}
                  onSubmitEditing={handleSaveNewList}
                />
                <TouchableOpacity style={styles.addBtn} onPress={handleSaveNewList}>
                  <Text style={styles.addBtnText}>Save</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
          {activeList ? (
            <View style={styles.card}>
              <View style={styles.cardHeaderRow}>
                <Text style={styles.cardTitle}>{activeList.title}</Text>
                <TouchableOpacity onPress={() => handleDeleteList(activeList)}>
                  <Text style={styles.deleteLink}>Delete List</Text>
                </TouchableOpacity>
              </View>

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

              {activeList.items.length === 0 ? (
                <Text style={styles.emptyHint}>No items yet. Add items above!</Text>
              ) : (
                activeList.items.map((item) => (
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
        </ScrollView>
      </View>
    </Modal>
  );
};

/* ============================================================================
 * 2. FAMILY CALENDAR MODAL
 * ==========================================================================*/
export const CalendarModal: React.FC<
  HubModalBaseProps & { events: FamilyCalendarEvent[]; memberNames: string[] }
> = ({ visible, circleId, events, memberNames, onClose }) => {
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [time, setTime] = useState('5:00 PM');
  const [selectedMember, setSelectedMember] = useState('All Family');
  const [isAdding, setIsAdding] = useState(false);

  if (!visible) return null;

  const sortedEvents = [...events].sort((a, b) => a.date.localeCompare(b.date));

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
        },
      ],
    }));
    setTitle('');
    setIsAdding(false);
  };

  const handleDeleteEvent = async (id: string) => {
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      calendar: prev.calendar.filter((e) => e.id !== id),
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
            <Text style={styles.headerTitle}>Family Calendar</Text>
            <Text style={styles.headerSub}>{events.length} scheduled events</Text>
          </View>
          <TouchableOpacity
            style={[styles.iconCircleBtn, { backgroundColor: '#DCFCE7' }]}
            onPress={() => setIsAdding(!isAdding)}
          >
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#16A34A" strokeWidth={2.5}>
              <Path d={isAdding ? 'M18 6L6 18M6 6l12 12' : 'M12 5v14M5 12h14'} />
            </Svg>
          </TouchableOpacity>
        </View>

        <ScrollView style={styles.body} contentContainerStyle={{ paddingBottom: 40, gap: 12 }}>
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
              <TouchableOpacity style={styles.primaryBtn} onPress={handleSaveEvent}>
                <Text style={styles.primaryBtnText}>Save Event</Text>
              </TouchableOpacity>
            </View>
          )}

          {sortedEvents.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyHint}>No events scheduled. Tap + to add one.</Text>
            </View>
          ) : (
            sortedEvents.map((evt) => (
              <View key={evt.id} style={styles.eventCard}>
                <View style={[styles.eventColorBar, { backgroundColor: evt.color }]} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.eventTitle}>{evt.title}</Text>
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
  body: { flex: 1, padding: 16 },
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
});
