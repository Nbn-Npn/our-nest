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
  Share,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { FamilyNote, FamilyHubService } from '../../../core/FamilyHubService';

interface NotesModalProps {
  visible: boolean;
  circleId: string;
  currentUserName: string;
  memberNames: string[];
  notes: FamilyNote[];
  onClose: () => void;
}

const NOTE_COLORS = ['#FEF3C7', '#DBEAFE', '#DCFCE7', '#FCE7F3', '#EDE9FE', '#FFFFFF'];
const NOTE_CATEGORIES = ['General', 'Home', 'Plans', 'School', 'Health', 'Ideas'];

export const NotesModal: React.FC<NotesModalProps> = ({
  visible,
  circleId,
  currentUserName,
  memberNames,
  notes,
  onClose,
}) => {
  const [filterMode, setFilterMode] = useState<'all' | 'shared' | 'mine' | 'private'>('all');
  const [search, setSearch] = useState('');
  const [isEditing, setIsEditing] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [color, setColor] = useState(NOTE_COLORS[0]);
  const [category, setCategory] = useState('General');
  const [pinned, setPinned] = useState(false);
  const [shareScope, setShareScope] = useState<'ALL' | 'PRIVATE' | 'SPECIFIC'>('ALL');
  const [selectedMembers, setSelectedMembers] = useState<string[]>([]);

  const meLower = currentUserName.trim().toLowerCase();
  const otherMembers = useMemo(
    () => Array.from(new Set(memberNames.filter((m) => m && m.trim().toLowerCase() !== meLower && m !== 'YOU'))),
    [memberNames, meLower]
  );

  if (!visible) return null;

  const canSeeNote = (n: FamilyNote) => {
    if (n.createdBy.trim().toLowerCase() === meLower) return true;
    if (n.sharedWith.includes('ALL')) return true;
    if (n.sharedWith.includes('PRIVATE')) return false;
    return n.sharedWith.some((s) => s.trim().toLowerCase() === meLower);
  };

  const visibleNotes = notes
    .filter(canSeeNote)
    .filter((n) => {
      const isMine = n.createdBy.trim().toLowerCase() === meLower;
      const isPrivate = n.sharedWith.includes('PRIVATE');
      if (filterMode === 'mine') return isMine;
      if (filterMode === 'private') return isPrivate && isMine;
      if (filterMode === 'shared') return !isMine || (!isPrivate && n.sharedWith.length > 0);
      return true;
    })
    .filter((n) => {
      const q = search.trim().toLowerCase();
      if (!q) return true;
      return (
        n.title.toLowerCase().includes(q) ||
        n.content.toLowerCase().includes(q) ||
        n.category.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt);

  const pinnedNotes = visibleNotes.filter((n) => n.pinned);
  const regularNotes = visibleNotes.filter((n) => !n.pinned);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setContent('');
    setColor(NOTE_COLORS[0]);
    setCategory('General');
    setPinned(false);
    setShareScope('ALL');
    setSelectedMembers([]);
    setIsEditing(false);
  };

  const startEdit = (n: FamilyNote) => {
    setEditingId(n.id);
    setTitle(n.title);
    setContent(n.content);
    setColor(n.color || NOTE_COLORS[0]);
    setCategory(n.category || 'General');
    setPinned(n.pinned);
    if (n.sharedWith.includes('PRIVATE')) {
      setShareScope('PRIVATE');
      setSelectedMembers([]);
    } else if (n.sharedWith.includes('ALL')) {
      setShareScope('ALL');
      setSelectedMembers([]);
    } else {
      setShareScope('SPECIFIC');
      setSelectedMembers(n.sharedWith);
    }
    setIsEditing(true);
  };

  const toggleMember = (m: string) => {
    setSelectedMembers((prev) => (prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m]));
  };

  const handleSave = async () => {
    if (!title.trim() && !content.trim()) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const sharedWith =
      shareScope === 'PRIVATE'
        ? ['PRIVATE']
        : shareScope === 'ALL' || selectedMembers.length === 0
        ? ['ALL']
        : selectedMembers;
    const now = Date.now();
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => {
      if (editingId) {
        return {
          ...prev,
          notes: (prev.notes || []).map((n) =>
            n.id === editingId
              ? { ...n, title: title.trim() || 'Untitled Note', content: content.trim(), color, category, pinned, sharedWith, updatedAt: now }
              : n
          ),
        };
      }
      const nextNote: FamilyNote = {
        id: `note-${now}`,
        title: title.trim() || 'Untitled Note',
        content: content.trim(),
        color,
        category,
        pinned,
        createdBy: currentUserName,
        sharedWith,
        createdAt: now,
        updatedAt: now,
      };
      return { ...prev, notes: [nextNote, ...(prev.notes || [])] };
    });
    resetForm();
  };

  const handleTogglePin = async (id: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      notes: (prev.notes || []).map((n) => (n.id === id ? { ...n, pinned: !n.pinned } : n)),
    }));
  };

  const handleDelete = async (id: string) => {
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      notes: (prev.notes || []).filter((n) => n.id !== id),
    }));
  };

  const handleShareExternal = async (n: FamilyNote) => {
    try {
      await Share.share({
        title: n.title,
        message: `${n.title}\n\n${n.content}\n\n— Shared via OUR NEST`,
      });
    } catch {}
  };

  const shareBadge = (n: FamilyNote) => {
    if (n.sharedWith.includes('PRIVATE')) return 'Private';
    if (n.sharedWith.includes('ALL')) return 'All Family';
    return n.sharedWith.join(', ');
  };

  const renderCard = (n: FamilyNote) => (
    <TouchableOpacity
      key={n.id}
      style={[styles.noteCard, { backgroundColor: n.color || '#FFFFFF' }]}
      onPress={() => startEdit(n)}
      activeOpacity={0.85}
    >
      <View style={styles.rowBetween}>
        <View style={styles.visPill}>
          <Text style={styles.visText}>{shareBadge(n)}</Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <TouchableOpacity onPress={() => handleTogglePin(n.id)}>
            <Svg width={16} height={16} viewBox="0 0 24 24" fill={n.pinned ? '#D97706' : 'none'} stroke={n.pinned ? '#D97706' : '#64748B'} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
              <Path d="M12 17v5M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
            </Svg>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => handleShareExternal(n)}>
            <Text style={{ fontFamily: 'Nunito-ExtraBold', fontSize: 12, color: '#2F5FD0' }}>Share</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => handleDelete(n.id)}>
            <Text style={{ fontFamily: 'Nunito-ExtraBold', fontSize: 12, color: '#DC2626' }}>Del</Text>
          </TouchableOpacity>
        </View>
      </View>
      <Text style={styles.noteTitle}>{n.title}</Text>
      {!!n.content && <Text style={styles.noteBody} numberOfLines={6}>{n.content}</Text>}
      <Text style={styles.noteMeta}>{n.category} · By {n.createdBy} · {new Date(n.updatedAt).toLocaleDateString()}</Text>
    </TouchableOpacity>
  );

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.container}>
        <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" translucent />
        <View style={styles.header}>
          <TouchableOpacity style={styles.iconCircleBtn} onPress={onClose}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#17203A" strokeWidth={2.4}>
              <Path d="M18 6L6 18M6 6l12 12" />
            </Svg>
          </TouchableOpacity>
          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>Family Notes</Text>
            <Text style={styles.headerSub}>{visibleNotes.length} notes · Private &amp; shared</Text>
          </View>
          <TouchableOpacity
            style={[styles.iconCircleBtn, { backgroundColor: '#FEF3C7' }]}
            onPress={() => (isEditing ? resetForm() : setIsEditing(true))}
          >
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#D97706" strokeWidth={2.5}>
              <Path d={isEditing ? 'M18 6L6 18M6 6l12 12' : 'M12 5v14M5 12h14'} />
            </Svg>
          </TouchableOpacity>
        </View>

        <ScrollView style={styles.body}  nestedScrollEnabled={true} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 64, gap: 12, flexGrow: 1 }}>
          <TextInput
            style={styles.fullInput}
            placeholder="Search notes..."
            placeholderTextColor="#94A3B8"
            value={search}
            onChangeText={setSearch}
          />

          <View style={styles.segmentRow}>
            {([
              { id: 'all' as const, label: 'All' },
              { id: 'shared' as const, label: 'Shared' },
              { id: 'mine' as const, label: 'Mine' },
              { id: 'private' as const, label: 'Private' },
            ]).map((f) => (
              <TouchableOpacity
                key={f.id}
                style={[styles.segmentBtn, filterMode === f.id && styles.segmentBtnActive]}
                onPress={() => setFilterMode(f.id)}
              >
                <Text style={[styles.segmentText, filterMode === f.id && styles.segmentTextActive]}>{f.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {isEditing && (
            <View style={[styles.editorCard, { backgroundColor: color }]}>
              <Text style={styles.cardTitle}>{editingId ? 'Edit Note' : 'Create Note'}</Text>
              <TextInput
                style={styles.editorInput}
                placeholder="Note title..."
                placeholderTextColor="#64748B"
                value={title}
                onChangeText={setTitle}
              />
              <TextInput
                style={[styles.editorInput, { minHeight: 96, textAlignVertical: 'top' }]}
                placeholder="Write anything — codes, reminders, ideas..."
                placeholderTextColor="#64748B"
                multiline
                value={content}
                onChangeText={setContent}
              />

              <Text style={styles.fieldLabel}>COLOR</Text>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                {NOTE_COLORS.map((c) => (
                  <TouchableOpacity
                    key={c}
                    style={[
                      styles.colorDot,
                      { backgroundColor: c },
                      color === c && { borderColor: '#17203A', borderWidth: 2.5 },
                    ]}
                    onPress={() => setColor(c)}
                  />
                ))}
              </View>

              <Text style={styles.fieldLabel}>CATEGORY</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {NOTE_CATEGORIES.map((cat) => (
                  <TouchableOpacity
                    key={cat}
                    style={[styles.chip, category === cat && styles.chipActive]}
                    onPress={() => setCategory(cat)}
                  >
                    <Text style={[styles.chipText, category === cat && styles.chipTextActive]}>{cat}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              <Text style={styles.fieldLabel}>WHO CAN SEE THIS NOTE?</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {([
                  { id: 'PRIVATE' as const, label: 'Private' },
                  { id: 'ALL' as const, label: 'All Family' },
                  { id: 'SPECIFIC' as const, label: 'Specific' },
                ]).map((s) => (
                  <TouchableOpacity
                    key={s.id}
                    style={[styles.chip, shareScope === s.id && styles.chipActive]}
                    onPress={() => setShareScope(s.id)}
                  >
                    <Text style={[styles.chipText, shareScope === s.id && styles.chipTextActive]}>{s.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              {shareScope === 'SPECIFIC' && (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {otherMembers.map((m) => {
                    const picked = selectedMembers.includes(m);
                    return (
                      <TouchableOpacity
                        key={m}
                        style={[styles.chip, picked && { backgroundColor: '#10B981', borderColor: '#059669' }]}
                        onPress={() => toggleMember(m)}
                      >
                        <Text style={[styles.chipText, picked && { color: '#FFFFFF' }]}>{m}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}

              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <TouchableOpacity
                  style={[styles.chip, pinned && { backgroundColor: '#FEF3C7', borderColor: '#F59E0B' }]}
                  onPress={() => setPinned(!pinned)}
                >
                  <Text style={styles.chipText}>{pinned ? 'Pinned' : 'Pin Note'}</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.primaryBtn, { flex: 1 }]} onPress={handleSave}>
                  <Text style={styles.primaryBtnText}>{editingId ? 'Save Changes' : 'Save Note'}</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {pinnedNotes.length > 0 && (
            <>
              <Text style={styles.fieldLabel}>PINNED ({pinnedNotes.length})</Text>
              {pinnedNotes.map(renderCard)}
            </>
          )}

          {regularNotes.length > 0 && (
            <>
              <Text style={styles.fieldLabel}>NOTES ({regularNotes.length})</Text>
              {regularNotes.map(renderCard)}
            </>
          )}

          {visibleNotes.length === 0 && (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyHint}>No notes match. Tap + to create a private or shared family note!</Text>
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
  headerCenter: { alignItems: 'center' },
  headerTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 19, color: '#17203A' },
  headerSub: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#64748B' },
  iconCircleBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1 },
  fullInput: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    fontFamily: 'Nunito-Bold',
    fontSize: 14,
    color: '#17203A',
  },
  segmentRow: { flexDirection: 'row', backgroundColor: '#E2E8F0', borderRadius: 14, padding: 3, gap: 3 },
  segmentBtn: { flex: 1, paddingVertical: 7, borderRadius: 11, alignItems: 'center' },
  segmentBtnActive: { backgroundColor: '#FFFFFF', elevation: 2 },
  segmentText: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#475569' },
  segmentTextActive: { color: '#17203A', fontFamily: 'Nunito-ExtraBold' },
  editorCard: { borderRadius: 20, padding: 16, gap: 10, borderWidth: 1, borderColor: '#CBD5E1' },
  editorInput: {
    backgroundColor: 'rgba(255,255,255,0.85)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: 'Nunito-Bold',
    fontSize: 14,
    color: '#17203A',
    borderWidth: 1,
    borderColor: 'rgba(15,23,42,0.08)',
  },
  cardTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 17, color: '#17203A' },
  fieldLabel: { fontFamily: 'Nunito-ExtraBold', fontSize: 10.5, color: '#64748B', letterSpacing: 0.6 },
  colorDot: { width: 28, height: 28, borderRadius: 14, borderWidth: 1.5, borderColor: '#CBD5E1' },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.85)', borderWidth: 1, borderColor: '#CBD5E1' },
  chipActive: { backgroundColor: '#2F5FD0', borderColor: '#2F5FD0' },
  chipText: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#334155' },
  chipTextActive: { color: '#FFFFFF', fontFamily: 'Nunito-ExtraBold' },
  primaryBtn: { backgroundColor: '#2F5FD0', borderRadius: 14, paddingVertical: 11, alignItems: 'center' },
  primaryBtnText: { fontFamily: 'Nunito-ExtraBold', fontSize: 14, color: '#FFFFFF' },
  noteCard: { borderRadius: 18, padding: 14, gap: 6, borderWidth: 1, borderColor: 'rgba(15,23,42,0.08)' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  visPill: { backgroundColor: 'rgba(255,255,255,0.75)', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  visText: { fontFamily: 'Nunito-ExtraBold', fontSize: 10.5, color: '#334155' },
  noteTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 16.5, color: '#17203A' },
  noteBody: { fontFamily: 'Nunito-Bold', fontSize: 13.5, color: '#334155', lineHeight: 19 },
  noteMeta: { fontFamily: 'Nunito-Bold', fontSize: 11, color: '#64748B', marginTop: 2 },
  emptyCard: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 28, alignItems: 'center', borderWidth: 1, borderColor: '#E2E8F0' },
  emptyHint: { fontFamily: 'Nunito-Bold', fontSize: 13.5, color: '#64748B', textAlign: 'center' },
});
