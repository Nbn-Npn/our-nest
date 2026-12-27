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
} from 'react-native';
import Svg, { Path, Rect, Circle, Line, Polygon } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { useAppDialog } from '../../components/AppDialog';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';

interface FunGamesModalProps {
  visible: boolean;
  circleName?: string;
  memberCount?: number;
  onClose: () => void;
}

type GameModeCategory = 'party' | 'multiplayer';

interface NestGameItem {
  id: string;
  title: string;
  category: GameModeCategory;
  players: string;
  duration: string;
  description: string;
  accent: string;
  bgStart: string;
  bgSoft: string;
}

const GAME_CATALOG: NestGameItem[] = [
  {
    id: 'game-trivia-nest',
    title: 'Trivia Nest',
    category: 'party',
    players: '2–10 Players',
    duration: '10m',
    description: 'Quick family quiz rounds across movies, science & fun facts.',
    accent: '#2F5FD0',
    bgStart: '#DBEAFE',
    bgSoft: '#EFF6FF',
  },
  {
    id: 'game-charades',
    title: 'Charades Dash',
    category: 'party',
    players: '3–12 Players',
    duration: '15m',
    description: 'Act out prompts fast before the room buzzer goes off!',
    accent: '#DB2777',
    bgStart: '#FCE7F3',
    bgSoft: '#FDF2F8',
  },
  {
    id: 'game-pictionary',
    title: 'Quick Sketch',
    category: 'party',
    players: '3–8 Players',
    duration: '15m',
    description: 'Doodle silly words and race to guess who drew what.',
    accent: '#D97706',
    bgStart: '#FEF3C7',
    bgSoft: '#FFFBEB',
  },
  {
    id: 'game-truth-dare',
    title: 'Truth or Dare',
    category: 'party',
    players: '2–10 Players',
    duration: '10m',
    description: 'Wholesome family challenges & laughs for cozy nights.',
    accent: '#7C3AED',
    bgStart: '#EDE9FE',
    bgSoft: '#F5F3FF',
  },
  {
    id: 'game-word-chain',
    title: 'Word Chain Bomb',
    category: 'party',
    players: '2–8 Players',
    duration: '5m',
    description: 'Pass the phone quickly before the ticking timer pops.',
    accent: '#059669',
    bgStart: '#D1FAE5',
    bgSoft: '#ECFDF5',
  },
  {
    id: 'game-imposter',
    title: 'Spot the Imposter',
    category: 'party',
    players: '4–10 Players',
    duration: '12m',
    description: 'Ask clever clues to uncover the secret imposter.',
    accent: '#DC2626',
    bgStart: '#FEE2E2',
    bgSoft: '#FEF2F2',
  },
  {
    id: 'game-ludo-nest',
    title: 'Ludo Nest',
    category: 'multiplayer',
    players: '2–4 Online',
    duration: '15m',
    description: 'Classic board race with live turns & family reactions.',
    accent: '#0284C7',
    bgStart: '#E0F2FE',
    bgSoft: '#F0F9FF',
  },
  {
    id: 'game-uno-cards',
    title: 'Crazy 8s Cards',
    category: 'multiplayer',
    players: '2–6 Online',
    duration: '10m',
    description: 'Match colors, skip turns & empty your hand first.',
    accent: '#EA580C',
    bgStart: '#FFEDD5',
    bgSoft: '#FFF7ED',
  },
  {
    id: 'game-bingo',
    title: 'Family Bingo',
    category: 'multiplayer',
    players: '2–16 Online',
    duration: '15m',
    description: 'Play live synced Bingo cards with the whole family.',
    accent: '#0F7F72',
    bgStart: '#CCFBF1',
    bgSoft: '#F0FDFA',
  },
  {
    id: 'game-checkers-chess',
    title: 'Mini Chess',
    category: 'multiplayer',
    players: '2 Online',
    duration: '15m',
    description: 'Relaxed turn-by-turn chess & checkers matches.',
    accent: '#4F46E5',
    bgStart: '#E0E7FF',
    bgSoft: '#EEF2FF',
  },
  {
    id: 'game-battleship',
    title: 'Sea Battle',
    category: 'multiplayer',
    players: '2 Online',
    duration: '12m',
    description: 'Hide your fleet and guess coordinates across phones.',
    accent: '#2563EB',
    bgStart: '#DBEAFE',
    bgSoft: '#EFF6FF',
  },
  {
    id: 'game-trivia-duel',
    title: 'Buzzer Duel',
    category: 'multiplayer',
    players: '2–6 Online',
    duration: '8m',
    description: 'Real-time trivia showdown with instant score crowns.',
    accent: '#9333EA',
    bgStart: '#F3E8FF',
    bgSoft: '#FAF5FF',
  },
];

const GameArtwork: React.FC<{ game: NestGameItem }> = React.memo(({ game }) => {
  const c = game.accent;
  return (
    <View style={[styles.artworkBanner, { backgroundColor: game.bgStart }]}>
      <Svg width={96} height={64} viewBox="0 0 96 64">
        <Circle cx="16" cy="14" r="18" fill={game.bgSoft} opacity={0.65} />
        <Circle cx="84" cy="52" r="22" fill={game.bgSoft} opacity={0.55} />

        {game.id === 'game-trivia-nest' && (
          <>
            <Circle cx="48" cy="32" r="22" fill="#FFFFFF" stroke={c} strokeWidth="3" />
            <Circle cx="48" cy="32" r="13" fill={game.bgStart} stroke={c} strokeWidth="3" />
            <Circle cx="48" cy="32" r="5" fill={c} />
            <Line x1="60" y1="20" x2="72" y2="8" stroke="#17203A" strokeWidth="3" strokeLinecap="round" />
          </>
        )}
        {game.id === 'game-charades' && (
          <>
            <Rect x="22" y="14" width="28" height="32" rx="12" fill="#FFFFFF" stroke={c} strokeWidth="2.8" />
            <Circle cx="32" cy="26" r="2.5" fill={c} />
            <Circle cx="42" cy="26" r="2.5" fill={c} />
            <Path d="M30 35q6 6 12 0" stroke={c} strokeWidth="2.5" fill="none" strokeLinecap="round" />
            <Rect x="48" y="20" width="26" height="30" rx="11" fill={c} opacity={0.9} />
            <Circle cx="57" cy="32" r="2.2" fill="#FFFFFF" />
            <Circle cx="65" cy="32" r="2.2" fill="#FFFFFF" />
            <Path d="M55 41q6-4 12 0" stroke="#FFFFFF" strokeWidth="2.3" fill="none" strokeLinecap="round" />
          </>
        )}
        {game.id === 'game-pictionary' && (
          <>
            <Path d="M48 12c-16 0-28 10-28 22 0 11 10 19 20 19 4 0 6-2 6-5 0-2-2-3-2-5 0-3 3-5 7-5h6c9 0 16-6 16-14 0-7-10-12-25-12z" fill="#FFFFFF" stroke={c} strokeWidth="2.8" />
            <Circle cx="34" cy="28" r="4" fill="#EF4444" />
            <Circle cx="44" cy="21" r="4" fill="#2F5FD0" />
            <Circle cx="57" cy="22" r="4" fill="#10B981" />
            <Circle cx="63" cy="32" r="4" fill="#F59E0B" />
          </>
        )}
        {game.id === 'game-truth-dare' && (
          <>
            <Rect x="24" y="16" width="28" height="28" rx="7" fill="#FFFFFF" stroke={c} strokeWidth="2.8" />
            <Circle cx="32" cy="24" r="2.8" fill={c} />
            <Circle cx="44" cy="36" r="2.8" fill={c} />
            <Circle cx="38" cy="30" r="2.8" fill={c} />
            <Rect x="48" y="24" width="26" height="26" rx="7" fill={c} />
            <Circle cx="56" cy="32" r="2.6" fill="#FFFFFF" />
            <Circle cx="66" cy="42" r="2.6" fill="#FFFFFF" />
          </>
        )}
        {game.id === 'game-word-chain' && (
          <>
            <Circle cx="48" cy="37" r="18" fill="#17203A" />
            <Path d="M48 19v-7c0-3 4-5 8-3" stroke={c} strokeWidth="3" fill="none" strokeLinecap="round" />
            <Circle cx="60" cy="11" r="4.5" fill="#F59E0B" />
            <Path d="M40 31a10 10 0 0 1 6-3" stroke="#FFFFFF" strokeWidth="2.5" fill="none" strokeLinecap="round" />
          </>
        )}
        {game.id === 'game-imposter' && (
          <>
            <Circle cx="43" cy="29" r="15" fill="#FFFFFF" stroke={c} strokeWidth="3.5" />
            <Line x1="54" y1="40" x2="67" y2="53" stroke={c} strokeWidth="4.5" strokeLinecap="round" />
            <Circle cx="43" cy="29" r="6" fill={game.bgStart} />
          </>
        )}
        {game.id === 'game-ludo-nest' && (
          <>
            <Rect x="26" y="10" width="44" height="44" rx="8" fill="#FFFFFF" stroke={c} strokeWidth="2.5" />
            <Rect x="30" y="14" width="16" height="16" rx="4" fill="#EF4444" />
            <Rect x="50" y="14" width="16" height="16" rx="4" fill="#2F5FD0" />
            <Rect x="30" y="34" width="16" height="16" rx="4" fill="#F59E0B" />
            <Rect x="50" y="34" width="16" height="16" rx="4" fill="#10B981" />
          </>
        )}
        {game.id === 'game-uno-cards' && (
          <>
            <Rect x="26" y="14" width="26" height="36" rx="6" fill="#EF4444" stroke="#FFFFFF" strokeWidth="2.5" />
            <Rect x="44" y="12" width="26" height="38" rx="6" fill={c} stroke="#FFFFFF" strokeWidth="2.5" />
            <Circle cx="57" cy="31" r="9" fill="#FFFFFF" opacity={0.95} />
          </>
        )}
        {game.id === 'game-bingo' && (
          <>
            <Circle cx="36" cy="36" r="16" fill={c} />
            <Circle cx="36" cy="36" r="8" fill="#FFFFFF" />
            <Circle cx="60" cy="26" r="15" fill="#F59E0B" />
            <Circle cx="60" cy="26" r="7.5" fill="#FFFFFF" />
          </>
        )}
        {game.id === 'game-checkers-chess' && (
          <>
            <Polygon points="24,44 28,18 40,30 48,14 56,30 68,18 72,44" fill={c} stroke="#FFFFFF" strokeWidth="2" />
            <Rect x="24" y="44" width="48" height="8" rx="3" fill="#17203A" />
          </>
        )}
        {game.id === 'game-battleship' && (
          <>
            <Circle cx="48" cy="32" r="22" fill="#FFFFFF" stroke={c} strokeWidth="2.5" />
            <Circle cx="48" cy="32" r="13" fill="none" stroke={c} strokeWidth="1.8" opacity={0.5} />
            <Line x1="26" y1="32" x2="70" y2="32" stroke={c} strokeWidth="1.5" opacity={0.45} />
            <Line x1="48" y1="10" x2="48" y2="54" stroke={c} strokeWidth="1.5" opacity={0.45} />
            <Circle cx="58" cy="22" r="4.5" fill="#EF4444" />
          </>
        )}
        {game.id === 'game-trivia-duel' && (
          <>
            <Polygon points="52,6 28,36 46,36 42,58 68,26 50,26" fill={c} stroke="#FFFFFF" strokeWidth="2" />
          </>
        )}
      </Svg>
    </View>
  );
});

export const FunGamesModal: React.FC<FunGamesModalProps> = React.memo(({
  visible,
  circleName = 'OUR NEST',
  onClose,
}) => {
  const { showDialog } = useAppDialog();
  const { isTablet, isLandscape, modalMaxWidth } = useResponsiveLayout();
  const twoCol = isTablet || isLandscape;

  const [filter, setFilter] = useState<'all' | GameModeCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const filteredGames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return GAME_CATALOG.filter((g) => {
      if (filter !== 'all' && g.category !== filter) return false;
      if (!q) return true;
      return g.title.toLowerCase().includes(q) || g.description.toLowerCase().includes(q);
    });
  }, [filter, searchQuery]);

  if (!visible) return null;

  const handleOpenGame = (game: NestGameItem) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    showDialog({
      title: game.title,
      message: `${game.category === 'party' ? 'Party Game' : 'Multiplayer'} · ${game.players} · ${game.duration}\n\n${game.description}\n\nReady to play with ${circleName}!`,
      type: 'info',
      buttons: [{ text: 'Awesome!', style: 'default' }],
    });
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent={true}>
      <View style={styles.container}>
        <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" translucent={true} />

        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity style={styles.iconCircleBtn} onPress={onClose}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#17203A" strokeWidth={2.4}>
              <Path d="M18 6L6 18M6 6l12 12" />
            </Svg>
          </TouchableOpacity>
          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>Fun &amp; Games</Text>
            <Text style={styles.headerSub}>Family party &amp; multiplayer</Text>
          </View>
          <View style={{ width: 38 }} />
        </View>

        <ScrollView
          style={styles.body}
          nestedScrollEnabled={true}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.scrollContent,
            { maxWidth: modalMaxWidth, alignSelf: 'center', width: '100%' },
          ]}
        >
          <TextInput
            style={styles.searchInput}
            placeholder="Find a game..."
            placeholderTextColor="#94A3B8"
            value={searchQuery}
            onChangeText={setSearchQuery}
          />

          <View style={styles.chipRow}>
            {([
              { id: 'all', label: 'All (12)' },
              { id: 'party', label: 'Party Games' },
              { id: 'multiplayer', label: 'Multiplayer' },
            ] as const).map((tab) => {
              const active = filter === tab.id;
              return (
                <TouchableOpacity
                  key={tab.id}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    setFilter(tab.id);
                  }}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{tab.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={[styles.gridWrap, twoCol && styles.gridWrapTwoCol]}>
            {filteredGames.map((game) => (
              <TouchableOpacity
                key={game.id}
                style={[styles.gameCard, twoCol && { width: '31.8%' }]}
                onPress={() => handleOpenGame(game)}
                activeOpacity={0.85}
              >
                <GameArtwork game={game} />
                <View style={styles.cardBody}>
                  <View style={styles.titleRow}>
                    <Text style={styles.gameTitle} numberOfLines={1}>{game.title}</Text>
                    <View style={[styles.catBadge, { backgroundColor: game.bgStart }]}>
                      <Text style={[styles.catBadgeText, { color: game.accent }]}>
                        {game.category === 'party' ? 'PARTY' : 'MULTI'}
                      </Text>
                    </View>
                  </View>
                  <Text style={styles.gameDesc} numberOfLines={2}>{game.description}</Text>
                  <Text style={styles.metaText}>{game.players} · {game.duration}</Text>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
});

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
  body: { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 64, gap: 12, flexGrow: 1 },
  searchInput: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    fontFamily: 'Nunito-Bold',
    fontSize: 13.5,
    color: '#17203A',
  },
  chipRow: { flexDirection: 'row', gap: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  chipActive: { backgroundColor: '#2F5FD0', borderColor: '#2F5FD0' },
  chipText: { fontFamily: 'Nunito-Bold', fontSize: 12.5, color: '#475569' },
  chipTextActive: { color: '#FFFFFF', fontFamily: 'Nunito-ExtraBold' },
  gridWrap: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 },
  gridWrapTwoCol: { justifyContent: 'flex-start', gap: 10 },
  gameCard: {
    width: '48.6%',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  artworkBanner: {
    height: 82,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBody: { padding: 12, gap: 5 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4 },
  gameTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 14.5, color: '#17203A', flex: 1 },
  catBadge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  catBadgeText: { fontFamily: 'Nunito-ExtraBold', fontSize: 9, letterSpacing: 0.3 },
  gameDesc: { fontFamily: 'Nunito-Bold', fontSize: 11.5, color: '#475569', lineHeight: 15.5 },
  metaText: { fontFamily: 'Nunito-ExtraBold', fontSize: 10.5, color: '#64748B', marginTop: 2 },
});
