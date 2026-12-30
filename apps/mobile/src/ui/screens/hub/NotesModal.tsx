import React, { useMemo, useRef, useState } from 'react';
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
  Image,
  PanResponder,
  ActivityIndicator,
} from 'react-native';
import Svg, { Path, Circle } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import {
  FamilyNote,
  FamilyNoteDrawingPath,
  FamilyHubService,
} from '../../../core/FamilyHubService';
import { FirebaseService } from '../../../core/firebase';
import { useAppDialog } from '../../components/AppDialog';
import { ModalScrollView, useModalScrollFix } from '../../components/ModalScrollView';
import { useThemedStyles, useAppTheme, adaptColorForDark } from '../../theme';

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
const INK_COLORS = ['#17203A', '#2F5FD0', '#DC2626', '#059669', '#D97706', '#7C3AED'];
const STROKE_WIDTHS = [
  { label: 'Thin', value: 2.5 },
  { label: 'Med', value: 5 },
  { label: 'Bold', value: 9 },
];

const SketchCanvasModal: React.FC<{
  visible: boolean;
  initialPaths: FamilyNoteDrawingPath[];
  paperColor: string;
  onSave: (paths: FamilyNoteDrawingPath[]) => void;
  onClose: () => void;
}> = ({ visible, initialPaths, paperColor, onSave, onClose }) => {
  const styles = useThemedStyles(baseStyles);
  const { isDark: __isDark } = useAppTheme();
  const [paths, setPaths] = useState<FamilyNoteDrawingPath[]>(initialPaths);
  const [activePath, setActivePath] = useState<string>('');
  const [inkColor, setInkColor] = useState<string>(INK_COLORS[0]);
  const [strokeWidth, setStrokeWidth] = useState<number>(STROKE_WIDTHS[1].value);

  const inkColorRef = useRef(inkColor);
  const strokeWidthRef = useRef(strokeWidth);
  const currentDRef = useRef('');
  inkColorRef.current = inkColor;
  strokeWidthRef.current = strokeWidth;

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (evt) => {
        const { locationX, locationY } = evt.nativeEvent;
        const d = `M ${locationX.toFixed(1)} ${locationY.toFixed(1)}`;
        currentDRef.current = d;
        setActivePath(d);
      },
      onPanResponderMove: (evt) => {
        const { locationX, locationY } = evt.nativeEvent;
        const nextD = `${currentDRef.current} L ${locationX.toFixed(1)} ${locationY.toFixed(1)}`;
        currentDRef.current = nextD;
        setActivePath(nextD);
      },
      onPanResponderRelease: () => {
        const finished = currentDRef.current;
        if (finished) {
          setPaths((prev) => [
            ...prev,
            { d: finished, color: inkColorRef.current, width: strokeWidthRef.current },
          ]);
        }
        currentDRef.current = '';
        setActivePath('');
      },
    })
  ).current;

  if (!visible) return null;

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={styles.sketchContainer}>
        <StatusBar barStyle={__isDark ? "light-content" : "dark-content"} backgroundColor={__isDark ? "#131C31" : "#FFFFFF"} />
        <View style={styles.editorHeader}>
          <TouchableOpacity style={styles.iconCircleBtn} onPress={onClose}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={__isDark ? '#F1F5F9' : '#17203A'} strokeWidth={2.4}>
              <Path d="M18 6L6 18M6 6l12 12" />
            </Svg>
          </TouchableOpacity>
          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>Pencil Sketch</Text>
            <Text style={styles.headerSub}>Draw freehand notes or diagrams</Text>
          </View>
          <TouchableOpacity
            style={styles.saveHeaderBtn}
            onPress={() => {
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              onSave(paths);
            }}
          >
            <Text style={styles.saveHeaderBtnText}>Done</Text>
          </TouchableOpacity>
        </View>

        <View
          style={[styles.sketchPad, { backgroundColor: paperColor || '#FFFFFF' }]}
          {...panResponder.panHandlers}
        >
          <Svg style={StyleSheet.absoluteFill} viewBox="0 0 360 440">
            {paths.map((p, idx) => (
              <Path
                key={`p-${idx}`}
                d={p.d}
                stroke={p.color}
                strokeWidth={p.width}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            ))}
            {!!activePath && (
              <Path
                d={activePath}
                stroke={inkColor}
                strokeWidth={strokeWidth}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            )}
          </Svg>
          {paths.length === 0 && !activePath && (
            <View pointerEvents="none" style={styles.sketchHintOverlay}>
              <Text style={styles.sketchHintText}>Draw anywhere on the canvas</Text>
            </View>
          )}
        </View>

        <View style={styles.sketchControls}>
          <View style={styles.sketchColorRow}>
            {INK_COLORS.map((c) => (
              <TouchableOpacity
                key={c}
                style={[
                  styles.inkDot,
                  { backgroundColor: c },
                  inkColor === c && styles.inkDotActive,
                ]}
                onPress={() => setInkColor(c)}
              />
            ))}
          </View>

          <View style={styles.sketchActionRow}>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {STROKE_WIDTHS.map((sw) => (
                <TouchableOpacity
                  key={sw.label}
                  style={[
                    styles.chip,
                    strokeWidth === sw.value && styles.chipActive,
                  ]}
                  onPress={() => setStrokeWidth(sw.value)}
                >
                  <Text
                    style={[
                      styles.chipText,
                      strokeWidth === sw.value && styles.chipTextActive,
                    ]}
                  >
                    {sw.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TouchableOpacity
                style={styles.sketchToolBtn}
                onPress={() => setPaths((prev) => prev.slice(0, -1))}
              >
                <Text style={styles.sketchToolBtnText}>Undo</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.sketchToolBtn, { backgroundColor: '#FEE2E2' }]}
                onPress={() => setPaths([])}
              >
                <Text style={[styles.sketchToolBtnText, { color: '#DC2626' }]}>Clear</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
};

export const NotesModal: React.FC<NotesModalProps> = ({
  visible,
  circleId,
  currentUserName,
  memberNames,
  notes,
  onClose,
}) => {
  const styles = useThemedStyles(baseStyles);
  const { isDark: __isDark } = useAppTheme();
  const { modalShowTick, handleModalShow } = useModalScrollFix(visible);
  const { showDialog } = useAppDialog();
  const [filterMode, setFilterMode] = useState<'all' | 'shared' | 'mine' | 'private'>('all');
  const [search, setSearch] = useState('');
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [color, setColor] = useState(NOTE_COLORS[0]);
  const [category, setCategory] = useState('General');
  const [pinned, setPinned] = useState(false);
  const [shareScope, setShareScope] = useState<'ALL' | 'PRIVATE' | 'SPECIFIC'>('ALL');
  const [selectedMembers, setSelectedMembers] = useState<string[]>([]);
  const [images, setImages] = useState<string[]>([]);
  const [drawingPaths, setDrawingPaths] = useState<FamilyNoteDrawingPath[]>([]);

  const [showSketchPad, setShowSketchPad] = useState(false);
  const [showStylePanel, setShowStylePanel] = useState<'none' | 'color' | 'share' | 'category'>('none');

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

  const resetEditor = () => {
    setEditingId(null);
    setTitle('');
    setContent('');
    setColor(NOTE_COLORS[0]);
    setCategory('General');
    setPinned(false);
    setShareScope('ALL');
    setSelectedMembers([]);
    setImages([]);
    setDrawingPaths([]);
    setShowStylePanel('none');
    setIsEditorOpen(false);
  };

  const openNewNote = () => {
    resetEditor();
    setIsEditorOpen(true);
  };

  const startEdit = (n: FamilyNote) => {
    setEditingId(n.id);
    setTitle(n.title);
    setContent(n.content);
    setColor(n.color || NOTE_COLORS[0]);
    setCategory(n.category || 'General');
    setPinned(n.pinned);
    setImages(Array.isArray(n.images) ? n.images : []);
    setDrawingPaths(Array.isArray(n.drawings?.paths) ? n.drawings!.paths : []);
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
    setShowStylePanel('none');
    setIsEditorOpen(true);
  };

  const handlePickImage = async (fromCamera: boolean) => {
    try {
      if (fromCamera) {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          showDialog({ title: 'Camera Needed', message: 'Grant camera permission to snap a note photo.', type: 'warning' });
          return;
        }
        const res = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.75 });
        if (!res.canceled && res.assets?.[0]?.uri) {
          setImages((prev) => [...prev, res.assets[0].uri]);
        }
      } else {
        const res = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          quality: 0.75,
          allowsMultipleSelection: true,
        });
        if (!res.canceled && res.assets?.length) {
          setImages((prev) => [...prev, ...res.assets.map((a) => a.uri)]);
        }
      }
    } catch {}
  };

  const handleInsertChecklist = () => {
    Haptics.selectionAsync();
    setContent((prev) => `${prev}${prev && !prev.endsWith('\n') ? '\n' : ''}☐ `);
  };

  const handleSave = async () => {
    if (!title.trim() && !content.trim() && images.length === 0 && drawingPaths.length === 0) {
      resetEditor();
      return;
    }
    setIsSaving(true);
    try {
      const uploadedImages = await Promise.all(
        images.map((uri) => FirebaseService.uploadCircleMedia(circleId, 'notes', uri))
      );
      const sharedWith =
        shareScope === 'PRIVATE'
          ? ['PRIVATE']
          : shareScope === 'ALL' || selectedMembers.length === 0
          ? ['ALL']
          : selectedMembers;
      const now = Date.now();
      const drawingsPayload = drawingPaths.length > 0 ? { paths: drawingPaths } : undefined;

      await FamilyHubService.getInstance().updateHubData(circleId, (prev) => {
        if (editingId) {
          return {
            ...prev,
            notes: (prev.notes || []).map((n) =>
              n.id === editingId
                ? {
                    ...n,
                    title: title.trim() || 'Untitled Note',
                    content: content.trim(),
                    color,
                    category,
                    pinned,
                    sharedWith,
                    images: uploadedImages,
                    drawings: drawingsPayload,
                    updatedAt: now,
                  }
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
          images: uploadedImages,
          drawings: drawingsPayload,
          createdAt: now,
          updatedAt: now,
        };
        return { ...prev, notes: [nextNote, ...(prev.notes || [])] };
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      resetEditor();
    } finally {
      setIsSaving(false);
    }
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

      {Array.isArray(n.images) && n.images.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {n.images.map((uri, i) => (
            <Image
              key={`${n.id}-img-${i}`}
              source={{ uri }}
              style={styles.cardThumb}
              resizeMode="cover"
            />
          ))}
        </ScrollView>
      )}

      {Array.isArray(n.drawings?.paths) && n.drawings!.paths.length > 0 && (
        <View style={styles.cardSketchPreview}>
          <Svg width="100%" height={90} viewBox="0 0 360 440">
            {n.drawings!.paths.map((p, idx) => (
              <Path
                key={`sp-${idx}`}
                d={p.d}
                stroke={p.color}
                strokeWidth={p.width}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            ))}
          </Svg>
        </View>
      )}

      <Text style={styles.noteTitle}>{n.title}</Text>
      {!!n.content && <Text style={styles.noteBody} numberOfLines={5}>{n.content}</Text>}
      <Text style={styles.noteMeta}>
        {n.category} · By {n.createdBy} · {new Date(n.updatedAt).toLocaleDateString()}
      </Text>
    </TouchableOpacity>
  );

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
            <Text style={styles.headerTitle}>Family Notes</Text>
            <Text style={styles.headerSub}>{visibleNotes.length} notes · Sketch, photos &amp; checklists</Text>
          </View>
          <TouchableOpacity
            style={[styles.iconCircleBtn, { backgroundColor: adaptColorForDark('#FEF3C7', __isDark, 'input') }]}
            onPress={openNewNote}
          >
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#D97706" strokeWidth={2.5}>
              <Path d="M12 5v14M5 12h14" />
            </Svg>
          </TouchableOpacity>
        </View>

        <ModalScrollView refreshTrigger={modalShowTick} style={styles.body} nestedScrollEnabled={true} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 64, gap: 12 }}>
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

          {pinnedNotes.length > 0 && (
            <>
              <Text style={styles.sectionLabel}>PINNED</Text>
              {pinnedNotes.map(renderCard)}
            </>
          )}

          {regularNotes.length > 0 ? (
            <>
              {pinnedNotes.length > 0 && <Text style={styles.sectionLabel}>NOTES</Text>}
              {regularNotes.map(renderCard)}
            </>
          ) : pinnedNotes.length === 0 ? (
            <TouchableOpacity style={styles.emptyCard} onPress={openNewNote} activeOpacity={0.85}>
              <Svg width={30} height={30} viewBox="0 0 24 24" fill="none" stroke="#D97706" strokeWidth={2.1}>
                <Path d="M12 20h9M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
              </Svg>
              <Text style={styles.emptyTitle}>Tap to write your first note</Text>
              <Text style={styles.emptyHint}>Add text, checklists, photos, or freehand pencil sketches.</Text>
            </TouchableOpacity>
          ) : null}
        </ModalScrollView>

        {/* Full-Screen Note-Taking Editor Modal */}
        <Modal visible={isEditorOpen} animationType="slide" onRequestClose={resetEditor} onShow={handleModalShow}>
          <View style={[styles.editorScreen, { backgroundColor: color || '#FFFFFF' }]}>
            <StatusBar barStyle="dark-content" backgroundColor={color || '#FFFFFF'} />

            {/* Top Editor Bar */}
            <View style={styles.editorHeader}>
              <TouchableOpacity style={styles.iconCircleBtn} onPress={resetEditor}>
                <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={__isDark ? '#F1F5F9' : '#17203A'} strokeWidth={2.4}>
                  <Path d="M15 18l-6-6 6-6" />
                </Svg>
              </TouchableOpacity>

              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <TouchableOpacity
                  style={[styles.editorMetaPill, pinned && { backgroundColor: '#FEF3C7', borderColor: '#F59E0B' }]}
                  onPress={() => {
                    Haptics.selectionAsync();
                    setPinned((p) => !p);
                  }}
                >
                  <Svg width={15} height={15} viewBox="0 0 24 24" fill={pinned ? '#D97706' : 'none'} stroke={pinned ? '#D97706' : '#475569'} strokeWidth={2.2}>
                    <Path d="M12 17v5M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
                  </Svg>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.editorMetaPill}
                  onPress={() => setShowStylePanel((p) => (p === 'share' ? 'none' : 'share'))}
                >
                  <Text style={styles.editorMetaPillText}>
                    {shareScope === 'PRIVATE' ? 'Private' : shareScope === 'ALL' ? 'All Family' : `${selectedMembers.length} Selected`}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.saveHeaderBtn, isSaving && { opacity: 0.6 }]}
                  onPress={handleSave}
                  disabled={isSaving}
                >
                  {isSaving ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.saveHeaderBtnText}>Save</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>

            {/* Optional Dropdown Style / Share / Category Panels */}
            {showStylePanel === 'color' && (
              <View style={styles.panelStrip}>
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
            )}

            {showStylePanel === 'category' && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.panelStripScroll} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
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
            )}

            {showStylePanel === 'share' && (
              <View style={styles.sharePanel}>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {([
                    { id: 'PRIVATE' as const, label: 'Private' },
                    { id: 'ALL' as const, label: 'All Family' },
                    { id: 'SPECIFIC' as const, label: 'Specific Members' },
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
                          style={[styles.chip, picked && { backgroundColor: '#10B981' }]}
                          onPress={() =>
                            setSelectedMembers((prev) =>
                              prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m]
                            )
                          }
                        >
                          <Text style={[styles.chipText, picked && { color: '#FFFFFF' }]}>{m}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                )}
              </View>
            )}

            {/* Main Open Note Canvas */}
            <ModalScrollView refreshTrigger={modalShowTick} style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 18, paddingBottom: 40, gap: 14 }}>
              <TextInput
                style={styles.canvasTitleInput}
                placeholder="Title"
                placeholderTextColor="#64748B"
                value={title}
                onChangeText={setTitle}
              />

              {/* Attached Images Strip */}
              {images.length > 0 && (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                  {images.map((uri, i) => (
                    <View key={`att-${i}`} style={styles.editorImgWrap}>
                      <Image source={{ uri }} style={styles.editorImg} resizeMode="cover" />
                      <TouchableOpacity
                        style={styles.removeImgBtn}
                        onPress={() => setImages((prev) => prev.filter((_, idx) => idx !== i))}
                      >
                        <Svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth={3}>
                          <Path d="M18 6L6 18M6 6l12 12" />
                        </Svg>
                      </TouchableOpacity>
                    </View>
                  ))}
                </ScrollView>
              )}

              {/* Inline Sketch Preview */}
              {drawingPaths.length > 0 && (
                <View style={styles.editorSketchBox}>
                  <Svg width="100%" height={190} viewBox="0 0 360 440">
                    {drawingPaths.map((p, idx) => (
                      <Path
                        key={`ep-${idx}`}
                        d={p.d}
                        stroke={p.color}
                        strokeWidth={p.width}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        fill="none"
                      />
                    ))}
                  </Svg>
                  <View style={styles.sketchOverlayBtns}>
                    <TouchableOpacity style={styles.sketchOverlayChip} onPress={() => setShowSketchPad(true)}>
                      <Text style={styles.sketchOverlayChipText}>Edit Sketch</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.sketchOverlayChip, { backgroundColor: '#FEE2E2' }]}
                      onPress={() => setDrawingPaths([])}
                    >
                      <Text style={[styles.sketchOverlayChipText, { color: '#DC2626' }]}>Remove</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}

              <TextInput
                style={styles.canvasBodyInput}
                placeholder="Start writing your note..."
                placeholderTextColor="#64748B"
                multiline
                textAlignVertical="top"
                value={content}
                onChangeText={setContent}
              />
            </ModalScrollView>

            {/* Bottom Formatting & Media Toolbar */}
            <View style={styles.editorToolbar}>
              <TouchableOpacity
                style={styles.toolbarBtn}
                onPress={() => setShowSketchPad(true)}
              >
                <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={__isDark ? '#F1F5F9' : '#17203A'} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                  <Path d="M12 20h9M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                </Svg>
                <Text style={styles.toolbarLabel}>Sketch</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.toolbarBtn}
                onPress={() => handlePickImage(false)}
              >
                <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={__isDark ? '#F1F5F9' : '#17203A'} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                  <Path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <Circle cx="8.5" cy="8.5" r="1.5" />
                  <Path d="M21 15l-5-5L5 21" />
                </Svg>
                <Text style={styles.toolbarLabel}>Photo</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.toolbarBtn}
                onPress={() => handlePickImage(true)}
              >
                <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={__isDark ? '#F1F5F9' : '#17203A'} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                  <Path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                  <Circle cx="12" cy="13" r="4" />
                </Svg>
                <Text style={styles.toolbarLabel}>Camera</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.toolbarBtn}
                onPress={handleInsertChecklist}
              >
                <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={__isDark ? '#F1F5F9' : '#17203A'} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                  <Path d="M9 11l3 3L22 4" />
                  <Path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                </Svg>
                <Text style={styles.toolbarLabel}>Check</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.toolbarBtn}
                onPress={() => setShowStylePanel((p) => (p === 'color' ? 'none' : 'color'))}
              >
                <View style={[styles.toolbarColorDot, { backgroundColor: color }]} />
                <Text style={styles.toolbarLabel}>Color</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.toolbarBtn}
                onPress={() => setShowStylePanel((p) => (p === 'category' ? 'none' : 'category'))}
              >
                <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={__isDark ? '#F1F5F9' : '#17203A'} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                  <Path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" />
                </Svg>
                <Text style={styles.toolbarLabel}>{category}</Text>
              </TouchableOpacity>
            </View>

            <SketchCanvasModal
              visible={showSketchPad}
              initialPaths={drawingPaths}
              paperColor={color}
              onSave={(saved) => {
                setDrawingPaths(saved);
                setShowSketchPad(false);
              }}
              onClose={() => setShowSketchPad(false)}
            />
          </View>
        </Modal>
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
    backgroundColor: 'rgba(241,245,249,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: { alignItems: 'center' },
  headerTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 19, color: '#17203A' },
  headerSub: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#64748B' },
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
  segmentRow: { flexDirection: 'row', backgroundColor: '#E2E8F0', borderRadius: 12, padding: 3, gap: 3 },
  segmentBtn: { flex: 1, paddingVertical: 7, borderRadius: 10, alignItems: 'center' },
  segmentBtnActive: { backgroundColor: '#FFFFFF' },
  segmentText: { fontFamily: 'Nunito-ExtraBold', fontSize: 12, color: '#64748B' },
  segmentTextActive: { color: '#17203A' },
  sectionLabel: { fontFamily: 'Nunito-ExtraBold', fontSize: 11.5, color: '#64748B', letterSpacing: 0.7, marginTop: 4 },
  noteCard: {
    borderRadius: 20,
    padding: 15,
    gap: 8,
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.08)',
  },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  visPill: { backgroundColor: 'rgba(255,255,255,0.78)', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 9 },
  visText: { fontFamily: 'Nunito-ExtraBold', fontSize: 10.5, color: '#334155' },
  cardThumb: { width: 88, height: 74, borderRadius: 12, backgroundColor: '#E2E8F0' },
  cardSketchPreview: {
    backgroundColor: 'rgba(255,255,255,0.65)',
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(15,23,42,0.06)',
  },
  noteTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 16.5, color: '#17203A' },
  noteBody: { fontFamily: 'Nunito-Bold', fontSize: 13.5, color: '#334155', lineHeight: 19 },
  noteMeta: { fontFamily: 'Nunito-Bold', fontSize: 11, color: '#64748B', marginTop: 2 },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 28,
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  emptyTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 16, color: '#17203A' },
  emptyHint: { fontFamily: 'Nunito-Bold', fontSize: 13, color: '#64748B', textAlign: 'center' },

  /* Full-Screen Note Editor */
  editorScreen: { flex: 1 },
  editorHeader: {
    paddingTop: Platform.OS === 'ios' ? 52 : (StatusBar.currentHeight || 28) + 12,
    paddingHorizontal: 16,
    paddingBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(15,23,42,0.08)',
  },
  editorMetaPill: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.75)',
    borderWidth: 1,
    borderColor: 'rgba(15,23,42,0.1)',
  },
  editorMetaPillText: { fontFamily: 'Nunito-ExtraBold', fontSize: 12, color: '#17203A' },
  saveHeaderBtn: {
    backgroundColor: '#2F5FD0',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 14,
    minWidth: 64,
    alignItems: 'center',
  },
  saveHeaderBtnText: { fontFamily: 'Nunito-ExtraBold', fontSize: 13.5, color: '#FFFFFF' },
  panelStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingVertical: 10,
    backgroundColor: 'rgba(255,255,255,0.72)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(15,23,42,0.08)',
  },
  panelStripScroll: {
    maxHeight: 50,
    paddingVertical: 8,
    backgroundColor: 'rgba(255,255,255,0.72)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(15,23,42,0.08)',
  },
  sharePanel: {
    gap: 8,
    padding: 12,
    backgroundColor: 'rgba(255,255,255,0.85)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(15,23,42,0.08)',
  },
  colorDot: { width: 30, height: 30, borderRadius: 15, borderWidth: 1.5, borderColor: 'rgba(15,23,42,0.18)' },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12, backgroundColor: '#F1F5F9' },
  chipActive: { backgroundColor: '#2F5FD0' },
  chipText: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#334155' },
  chipTextActive: { color: '#FFFFFF' },
  canvasTitleInput: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 24,
    color: '#17203A',
    paddingVertical: 4,
  },
  canvasBodyInput: {
    fontFamily: 'Nunito-Bold',
    fontSize: 16,
    color: '#1E293B',
    lineHeight: 24,
    minHeight: 260,
  },
  editorImgWrap: { position: 'relative' },
  editorImg: { width: 140, height: 140, borderRadius: 16, backgroundColor: '#E2E8F0' },
  removeImgBtn: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(15,23,42,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  editorSketchBox: {
    backgroundColor: 'rgba(255,255,255,0.75)',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(15,23,42,0.1)',
    overflow: 'hidden',
  },
  sketchOverlayBtns: { flexDirection: 'row', gap: 8, padding: 8, justifyContent: 'flex-end' },
  sketchOverlayChip: { backgroundColor: '#EFF6FF', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10 },
  sketchOverlayChipText: { fontFamily: 'Nunito-ExtraBold', fontSize: 12, color: '#2F5FD0' },
  editorToolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingVertical: 10,
    paddingHorizontal: 6,
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderTopWidth: 1,
    borderTopColor: 'rgba(15,23,42,0.1)',
  },
  toolbarBtn: { alignItems: 'center', gap: 2, paddingHorizontal: 4 },
  toolbarLabel: { fontFamily: 'Nunito-Bold', fontSize: 10.5, color: '#334155' },
  toolbarColorDot: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: '#334155' },

  /* Sketch Canvas Modal */
  sketchContainer: { flex: 1, backgroundColor: '#F3F7FF' },
  sketchPad: {
    flex: 1,
    margin: 14,
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
  },
  sketchHintOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sketchHintText: { fontFamily: 'Nunito-Bold', fontSize: 15, color: '#94A3B8' },
  sketchControls: {
    backgroundColor: '#FFFFFF',
    padding: 14,
    gap: 12,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  sketchColorRow: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center' },
  inkDot: { width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: '#E2E8F0' },
  inkDotActive: { borderColor: '#2F5FD0', transform: [{ scale: 1.18 }] },
  sketchActionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sketchToolBtn: { backgroundColor: '#F1F5F9', paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10 },
  sketchToolBtnText: { fontFamily: 'Nunito-ExtraBold', fontSize: 12, color: '#334155' },
});
