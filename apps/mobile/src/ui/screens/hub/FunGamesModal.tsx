import React, { useEffect, useMemo, useState } from 'react';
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
import AsyncStorage from '@react-native-async-storage/async-storage';
import Svg, { Path, Rect, Circle } from 'react-native-svg';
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
  emoji: string;
  category: GameModeCategory;
  players: string;
  duration: string;
  ageTag: string;
  description: string;
  accent: string;
  bgTint: string;
}

const STORAGE_VOTES_KEY = '@ournest_fun_games_votes_v1';
const STORAGE_REQUESTS_KEY = '@ournest_fun_games_requests_v1';

const GAME_CATALOG: NestGameItem[] = [
  // Party Games (Pass & Play / Same Room)
  {
    id: 'game-trivia-nest',
    title: 'Trivia Nest',
    emoji: '🎯',
    category: 'party',
    players: '2–10 Players',
    duration: '10 mins',
    ageTag: 'All Ages',
    description: 'Fast-paced family trivia rounds with science, pop culture & custom family quiz packs.',
    accent: '#2F5FD0',
    bgTint: '#EFF6FF',
  },
  {
    id: 'game-charades',
    title: 'Charades Dash',
    emoji: '🎭',
    category: 'party',
    players: '3–12 Players',
    duration: '15 mins',
    ageTag: 'All Ages',
    description: 'Hold the phone to your forehead and act out animals, movies & inside jokes before the buzzer.',
    accent: '#DB2777',
    bgTint: '#FDF2F8',
  },
  {
    id: 'game-pictionary',
    title: 'Quick Sketch',
    emoji: '🎨',
    category: 'party',
    players: '3–8 Players',
    duration: '15 mins',
    ageTag: '6+ Years',
    description: 'Draw secret prompts on a shared canvas while your family races to guess the word.',
    accent: '#D97706',
    bgTint: '#FFFBEB',
  },
  {
    id: 'game-truth-dare',
    title: 'Truth or Dare: Nest Edition',
    emoji: '🎲',
    category: 'party',
    players: '2–10 Players',
    duration: '10 mins',
    ageTag: 'Family PG',
    description: 'Wholesome silly challenges, funny questions & bonding prompts for living room game night.',
    accent: '#7C3AED',
    bgTint: '#F5F3FF',
  },
  {
    id: 'game-word-chain',
    title: 'Word Chain Bomb',
    emoji: '🔤',
    category: 'party',
    players: '2–8 Players',
    duration: '5 mins',
    ageTag: '7+ Years',
    description: 'Pass the phone fast! Name a word matching the theme before the ticking timer pops.',
    accent: '#059669',
    bgTint: '#ECFDF5',
  },
  {
    id: 'game-imposter',
    title: 'Imposter Among Nest',
    emoji: '🕵️',
    category: 'party',
    players: '4–10 Players',
    duration: '12 mins',
    ageTag: '8+ Years',
    description: 'One family member gets a different secret prompt—ask clever clues to spot the imposter.',
    accent: '#DC2626',
    bgTint: '#FEF2F2',
  },

  // Multiplayer Games (Online Circle Play across devices)
  {
    id: 'game-ludo-nest',
    title: 'Ludo Nest',
    emoji: '♟️',
    category: 'multiplayer',
    players: '2–4 Online',
    duration: '15 mins',
    ageTag: 'All Ages',
    description: 'Classic token board race with live Circle invites, quick emojis & turn notifications.',
    accent: '#0284C7',
    bgTint: '#E0F2FE',
  },
  {
    id: 'game-uno-cards',
    title: 'Uno & Crazy 8s',
    emoji: '🃏',
    category: 'multiplayer',
    players: '2–6 Online',
    duration: '10 mins',
    ageTag: '6+ Years',
    description: 'Real-time card shedding showdown across everyone’s phones in your Nest circle.',
    accent: '#EA580C',
    bgTint: '#FFF7ED',
  },
  {
    id: 'game-bingo',
    title: 'Bingo Family Night',
    emoji: '🎱',
    category: 'multiplayer',
    players: '2–16 Online',
    duration: '15 mins',
    ageTag: 'All Ages',
    description: 'Synced number calls so parents, kids & grandparents can play live from anywhere.',
    accent: '#0F7F72',
    bgTint: '#F0FDFA',
  },
  {
    id: 'game-checkers-chess',
    title: 'Checkers & Mini Chess',
    emoji: '👑',
    category: 'multiplayer',
    players: '2 Online',
    duration: '15 mins',
    ageTag: '6+ Years',
    description: 'Play live or async turn-by-turn board matches right inside your Nest.',
    accent: '#4F46E5',
    bgTint: '#EEF2FF',
  },
  {
    id: 'game-battleship',
    title: 'Battleship Harbor',
    emoji: '🚢',
    category: 'multiplayer',
    players: '2 Online',
    duration: '12 mins',
    ageTag: '7+ Years',
    description: 'Deploy your fleet in secret and fire coordinate salvos across family devices.',
    accent: '#2563EB',
    bgTint: '#EFF6FF',
  },
  {
    id: 'game-trivia-duel',
    title: 'Trivia Duel Arena',
    emoji: '⚡',
    category: 'multiplayer',
    players: '2–6 Online',
    duration: '8 mins',
    ageTag: '8+ Years',
    description: 'Real-time buzzer showdown against your Nest with weekly family leaderboard crowns.',
    accent: '#9333EA',
    bgTint: '#FAF5FF',
  },
];

export const FunGamesModal: React.FC<FunGamesModalProps> = React.memo(({
  visible,
  circleName = 'OUR NEST',
  memberCount = 4,
  onClose,
}) => {
  const { showDialog } = useAppDialog();
  const { isTablet, isLandscape, modalMaxWidth } = useResponsiveLayout();
  const twoCol = isTablet || isLandscape;

  const [filter, setFilter] = useState<'all' | GameModeCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [notifyIds, setNotifyIds] = useState<string[]>([]);
  const [customRequests, setCustomRequests] = useState<string[]>([]);

  useEffect(() => {
    if (!visible) return;
    AsyncStorage.getItem(STORAGE_VOTES_KEY)
      .then((raw) => {
        if (raw) setNotifyIds(JSON.parse(raw));
      })
      .catch(() => {});
    AsyncStorage.getItem(STORAGE_REQUESTS_KEY)
      .then((raw) => {
        if (raw) setCustomRequests(JSON.parse(raw));
      })
      .catch(() => {});
  }, [visible]);

  const filteredGames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return GAME_CATALOG.filter((g) => {
      if (filter !== 'all' && g.category !== filter) return false;
      if (!q) return true;
      return (
        g.title.toLowerCase().includes(q) ||
        g.description.toLowerCase().includes(q) ||
        g.players.toLowerCase().includes(q)
      );
    });
  }, [filter, searchQuery]);

  if (!visible) return null;

  const toggleNotify = async (game: NestGameItem) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const exists = notifyIds.includes(game.id);
    const next = exists ? notifyIds.filter((id) => id !== game.id) : [...notifyIds, game.id];
    setNotifyIds(next);
    await AsyncStorage.setItem(STORAGE_VOTES_KEY, JSON.stringify(next)).catch(() => {});
  };

  const handleOpenGamePreview = (game: NestGameItem) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const isRequested = notifyIds.includes(game.id);
    showDialog({
      title: `${game.emoji} ${game.title}`,
      message: `${game.category === 'party' ? '🎉 Party Game' : '🌐 Online Multiplayer'} · ${game.players} · ${game.duration}\n\n${game.description}\n\nStatus: Coming Soon to ${circleName}!`,
      type: 'info',
      buttons: [
        { text: 'Close', style: 'cancel' },
        {
          text: isRequested ? 'Remove Reminder' : 'Notify Me',
          onPress: () => toggleNotify(game),
        },
      ],
    });
  };

  const handleSuggestGame = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    showDialog({
      title: 'Request a Family Game',
      message: 'What party or multiplayer game should we bring to OUR NEST next?',
      type: 'prompt',
      inputPlaceholder: 'e.g. Scrabble, Drawful, Monopoly...',
      buttons: [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Submit',
          onPress: async (name) => {
            const trimmed = (name || '').trim();
            if (!trimmed) return;
            const next = [trimmed, ...customRequests.filter((r) => r.toLowerCase() !== trimmed.toLowerCase())];
            setCustomRequests(next);
            await AsyncStorage.setItem(STORAGE_REQUESTS_KEY, JSON.stringify(next)).catch(() => {});
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            showDialog({
              title: 'Game Requested!',
              message: `Added "${trimmed}" to your Nest wish list.`,
              type: 'success',
            });
          },
        },
      ],
    });
  };

  const partyCount = GAME_CATALOG.filter((g) => g.category === 'party').length;
  const multiCount = GAME_CATALOG.filter((g) => g.category === 'multiplayer').length;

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
            <Text style={styles.headerTitle}>Fun & Games</Text>
            <Text style={styles.headerSub}>Party nights & Nest multiplayer</Text>
          </View>
          <TouchableOpacity
            style={[styles.iconCircleBtn, { backgroundColor: '#FCE7F3' }]}
            onPress={handleSuggestGame}
          >
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#DB2777" strokeWidth={2.5}>
              <Path d="M12 5v14M5 12h14" />
            </Svg>
          </TouchableOpacity>
        </View>

        <ScrollView
          style={styles.body}
          contentContainerStyle={{ paddingBottom: 42, gap: 12, maxWidth: modalMaxWidth, alignSelf: 'center', width: '100%' }}
        >
          {/* Hero Coming Soon Banner */}
          <View style={styles.heroCard}>
            <View style={styles.heroTopRow}>
              <View style={styles.comingSoonBannerBadge}>
                <Text style={styles.comingSoonBannerText}>COMING SOON</Text>
              </View>
              <Text style={styles.heroCountText}>{memberCount} Nest players ready</Text>
            </View>
            <Text style={styles.heroTitle}>🎮 Family Game Night Lounge</Text>
            <Text style={styles.heroSub}>
              Play couch pass-and-play party games together or challenge {circleName} members across phones. Tap Notify Me to vote which games launch first!
            </Text>
            {notifyIds.length > 0 && (
              <View style={styles.votedSummaryRow}>
                <Text style={styles.votedSummaryText}>
                  🔔 You requested notifications for {notifyIds.length} game{notifyIds.length === 1 ? '' : 's'}
                </Text>
              </View>
            )}
          </View>

          {/* Search Input */}
          <TextInput
            style={styles.searchInput}
            placeholder="Search party or multiplayer games..."
            placeholderTextColor="#94A3B8"
            value={searchQuery}
            onChangeText={setSearchQuery}
          />

          {/* Category Filter Chips */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {[
              { id: 'all' as const, label: `All Games (${GAME_CATALOG.length})` },
              { id: 'party' as const, label: `🎉 Party Games (${partyCount})` },
              { id: 'multiplayer' as const, label: `🌐 Multiplayer (${multiCount})` },
            ].map((tab) => {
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
          </ScrollView>

          {/* Games Grid */}
          {filteredGames.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>No games match "{searchQuery}"</Text>
              <Text style={styles.emptySub}>Try another keyword or tap + above to suggest a new game.</Text>
            </View>
          ) : (
            <View style={[styles.gridWrap, twoCol && styles.gridWrapTwoCol]}>
              {filteredGames.map((game) => {
                const isNotified = notifyIds.includes(game.id);
                return (
                  <TouchableOpacity
                    key={game.id}
                    style={[styles.gameCard, twoCol && { width: '48.8%' }]}
                    onPress={() => handleOpenGamePreview(game)}
                    activeOpacity={0.84}
                  >
                    <View style={styles.cardTopRow}>
                      <View style={[styles.gameEmojiBox, { backgroundColor: game.bgTint }]}>
                        <Text style={{ fontSize: 24 }}>{game.emoji}</Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <View style={styles.titleRow}>
                          <Text style={styles.gameTitle} numberOfLines={1}>{game.title}</Text>
                        </View>
                        <View style={styles.badgesRow}>
                          <View style={[styles.catBadge, { backgroundColor: game.bgTint }]}>
                            <Text style={[styles.catBadgeText, { color: game.accent }]}>
                              {game.category === 'party' ? 'PARTY' : 'MULTIPLAYER'}
                            </Text>
                          </View>
                          <View style={styles.soonBadge}>
                            <Text style={styles.soonBadgeText}>COMING SOON</Text>
                          </View>
                        </View>
                      </View>
                    </View>

                    <Text style={styles.gameDesc} numberOfLines={2}>
                      {game.description}
                    </Text>

                    <View style={styles.cardFooterRow}>
                      <Text style={styles.metaText}>
                        👥 {game.players} · ⏱ {game.duration} · {game.ageTag}
                      </Text>

                      <TouchableOpacity
                        style={[styles.notifyBtn, isNotified && styles.notifyBtnActive]}
                        onPress={(e) => {
                          e.stopPropagation?.();
                          toggleNotify(game);
                        }}
                        activeOpacity={0.8}
                      >
                        <Text style={[styles.notifyBtnText, isNotified && styles.notifyBtnTextActive]}>
                          {isNotified ? '✓ Requested' : '🔔 Notify Me'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}

          {/* Custom Family Requests */}
          {customRequests.length > 0 && (
            <View style={styles.wishCard}>
              <Text style={styles.wishTitle}>Your Nest Game Requests</Text>
              <View style={styles.wishChips}>
                {customRequests.map((req) => (
                  <View key={req} style={styles.wishChip}>
                    <Text style={styles.wishChipText}>✨ {req} · Coming Soon</Text>
                  </View>
                ))}
              </View>
            </View>
          )}

          {/* Suggest Button */}
          <TouchableOpacity style={styles.suggestBtn} onPress={handleSuggestGame} activeOpacity={0.85}>
            <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#DB2777" strokeWidth={2.4}>
              <Rect x="2" y="6" width="20" height="12" rx="4" />
              <Path d="M6 12h4M8 10v4" />
              <Circle cx="15" cy="11" r="1" fill="#DB2777" />
              <Circle cx="18" cy="13" r="1" fill="#DB2777" />
            </Svg>
            <Text style={styles.suggestBtnText}>Suggest Another Party or Multiplayer Game</Text>
          </TouchableOpacity>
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
  body: { flex: 1, padding: 16 },
  heroCard: {
    backgroundColor: '#FFF1F2',
    borderRadius: 20,
    padding: 16,
    gap: 8,
    borderWidth: 1.5,
    borderColor: '#FECDD3',
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  comingSoonBannerBadge: {
    backgroundColor: '#E11D48',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 8,
  },
  comingSoonBannerText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 10,
    color: '#FFFFFF',
    letterSpacing: 0.6,
  },
  heroCountText: { fontFamily: 'Nunito-ExtraBold', fontSize: 11.5, color: '#BE123C' },
  heroTitle: { fontFamily: 'Fredoka-Bold', fontSize: 19, color: '#17203A' },
  heroSub: { fontFamily: 'Nunito-Bold', fontSize: 12.5, color: '#475569', lineHeight: 18 },
  votedSummaryRow: {
    marginTop: 2,
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    alignSelf: 'flex-start',
  },
  votedSummaryText: { fontFamily: 'Nunito-ExtraBold', fontSize: 11.5, color: '#2F5FD0' },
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
  chip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  chipActive: { backgroundColor: '#2F5FD0', borderColor: '#2F5FD0' },
  chipText: { fontFamily: 'Nunito-Bold', fontSize: 12.5, color: '#475569' },
  chipTextActive: { color: '#FFFFFF', fontFamily: 'Nunito-ExtraBold' },
  gridWrap: { gap: 10 },
  gridWrapTwoCol: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  gameCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    gap: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  cardTopRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  gameEmojiBox: {
    width: 48,
    height: 48,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  gameTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 16, color: '#17203A', flex: 1 },
  badgesRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4, flexWrap: 'wrap' },
  catBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 7 },
  catBadgeText: { fontFamily: 'Nunito-ExtraBold', fontSize: 10, letterSpacing: 0.4 },
  soonBadge: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 7,
  },
  soonBadgeText: { fontFamily: 'Nunito-ExtraBold', fontSize: 10, color: '#B45309' },
  gameDesc: { fontFamily: 'Nunito-Bold', fontSize: 12.5, color: '#475569', lineHeight: 17.5 },
  cardFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  metaText: { fontFamily: 'Nunito-Bold', fontSize: 11, color: '#64748B', flex: 1 },
  notifyBtn: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  notifyBtnActive: { backgroundColor: '#DCFCE7', borderColor: '#86EFAC' },
  notifyBtnText: { fontFamily: 'Nunito-ExtraBold', fontSize: 11.5, color: '#2F5FD0' },
  notifyBtnTextActive: { color: '#15803D' },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 28,
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  emptyTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 16, color: '#17203A' },
  emptySub: { fontFamily: 'Nunito-Bold', fontSize: 13, color: '#64748B', textAlign: 'center' },
  wishCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    gap: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  wishTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 15, color: '#17203A' },
  wishChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  wishChip: {
    backgroundColor: '#F5F3FF',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: '#DDD6FE',
  },
  wishChipText: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#6D28D9' },
  suggestBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingVertical: 13,
    paddingHorizontal: 16,
    borderWidth: 1.5,
    borderColor: '#FBCFE8',
  },
  suggestBtnText: { fontFamily: 'Nunito-ExtraBold', fontSize: 13, color: '#BE185D' },
});
