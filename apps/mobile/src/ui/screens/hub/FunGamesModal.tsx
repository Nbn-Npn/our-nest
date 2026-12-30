import React, { useMemo, useState } from 'react';
import {
  Modal,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Svg, { Circle, Line, Path, Polygon, Rect } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import { ModalScrollView, useModalScrollFix } from '../../components/ModalScrollView';
import { SpinWheelGame } from './games/SpinWheelGame';
import { TruthOrDareGame } from './games/TruthOrDareGame';
import { ConnectFourGame } from './games/ConnectFourGame';
import { SnakesLaddersGame } from './games/SnakesLaddersGame';
import { TicTacToeGame } from './games/TicTacToeGame';
import { MemoryMatchGame } from './games/MemoryMatchGame';
import { useThemedStyles, useAppTheme } from '../../theme';

type GameId =
  | 'spinWheel'
  | 'truthOrDare'
  | 'connectFour'
  | 'snakesLadders'
  | 'ticTacToe'
  | 'memoryMatch';

interface ArcadeGameMeta {
  id: GameId;
  title: string;
  subtitle: string;
  category: 'party' | 'board';
  players: string;
  badge: string;
  bg: string;
  border: string;
  accent: string;
  headerBg: string;
}

const ARCADE_GAMES: ArcadeGameMeta[] = [
  {
    id: 'spinWheel',
    title: 'Spin the Wheel',
    subtitle: 'Custom random picker with carnival wheel & presets',
    category: 'party',
    players: 'Any',
    badge: 'FEATURED',
    bg: '#2E1065',
    border: '#FACC15',
    accent: '#FACC15',
    headerBg: '#1E0A3C',
  },
  {
    id: 'truthOrDare',
    title: 'Truth or Dare',
    subtitle: 'Party spinner, Family & Chaos decks, live scoreboard',
    category: 'party',
    players: '2–10P',
    badge: 'PARTY',
    bg: '#4C0519',
    border: '#FB7185',
    accent: '#FDA4AF',
    headerBg: '#270F3F',
  },
  {
    id: 'connectFour',
    title: 'Connect Four',
    subtitle: 'Classic 7×6 disc drop — 2P or vs Smart Bot',
    category: 'board',
    players: '1–2P',
    badge: 'BOARD',
    bg: '#172554',
    border: '#60A5FA',
    accent: '#93C5FD',
    headerBg: '#0F172A',
  },
  {
    id: 'snakesLadders',
    title: 'Snakes & Ladders',
    subtitle: 'Colorful 6×6 race with wooden ladders & dice roll',
    category: 'board',
    players: '1–4P',
    badge: 'BOARD',
    bg: '#451A03',
    border: '#FBBF24',
    accent: '#FDE68A',
    headerBg: '#78350F',
  },
  {
    id: 'ticTacToe',
    title: 'Neon Tic-Tac-Toe',
    subtitle: 'Classic 3×3 + Infinity Mode (no ties ever!)',
    category: 'board',
    players: '1–2P',
    badge: 'ARCADE',
    bg: '#083344',
    border: '#00E5FF',
    accent: '#67E8F9',
    headerBg: '#0B1120',
  },
  {
    id: 'memoryMatch',
    title: 'Memory Flip',
    subtitle: 'Match colorful sticker pairs solo or 2P battle',
    category: 'party',
    players: '1–2P',
    badge: 'PUZZLE',
    bg: '#4A044E',
    border: '#F472B6',
    accent: '#FBCFE8',
    headerBg: '#6366F1',
  },
];

const GameArt: React.FC<{ id: GameId; size?: number }> = ({ id, size = 56 }) => {
  const styles = useThemedStyles(baseStyles);
  const { isDark: __isDark } = useAppTheme();
  switch (id) {
    case 'spinWheel':
      return (
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Circle cx={32} cy={32} r={26} fill="#7C3AED" stroke="#FACC15" strokeWidth={4} />
          <Path d="M32 32 L32 6 A26 26 0 0 1 58 32 Z" fill="#FF4D8D" />
          <Path d="M32 32 L58 32 A26 26 0 0 1 32 58 Z" fill="#06B6D4" />
          <Path d="M32 32 L32 58 A26 26 0 0 1 6 32 Z" fill="#10B981" />
          <Path d="M32 32 L6 32 A26 26 0 0 1 32 6 Z" fill="#F59E0B" />
          <Circle cx={32} cy={32} r={7.5} fill="#FACC15" stroke="#1E0A3C" strokeWidth={2.5} />
          <Polygon points="32,12 27,2 37,2" fill="#FF2E63" stroke="#FFFFFF" strokeWidth={1.2} />
        </Svg>
      );
    case 'truthOrDare':
      return (
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Rect x={8} y={14} width={28} height={38} rx={7} fill="#06B6D4" stroke="#FFFFFF" strokeWidth={2} transform="rotate(-10 22 33)" />
          <Rect x={26} y={12} width={28} height={38} rx={7} fill="#F43F5E" stroke="#FFFFFF" strokeWidth={2} transform="rotate(10 40 31)" />
          <Polygon points="40,22 42.5,27.5 48.5,28.2 44,32.5 45.2,38.5 40,35.5 34.8,38.5 36,32.5 31.5,28.2 37.5,27.5" fill="#FDE047" />
        </Svg>
      );
    case 'connectFour':
      return (
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Rect x={6} y={10} width={52} height={44} rx={8} fill="#2563EB" stroke="#93C5FD" strokeWidth={2.5} />
          <Circle cx={19} cy={23} r={5.5} fill="#0B1120" />
          <Circle cx={32} cy={23} r={5.5} fill="#FACC15" />
          <Circle cx={45} cy={23} r={5.5} fill="#EF4444" />
          <Circle cx={19} cy={35} r={5.5} fill="#EF4444" />
          <Circle cx={32} cy={35} r={5.5} fill="#EF4444" />
          <Circle cx={45} cy={35} r={5.5} fill="#FACC15" />
          <Circle cx={19} cy={46} r={5.5} fill="#FACC15" />
          <Circle cx={32} cy={46} r={5.5} fill="#FACC15" />
          <Circle cx={45} cy={46} r={5.5} fill="#EF4444" />
        </Svg>
      );
    case 'snakesLadders':
      return (
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Rect x={6} y={6} width={52} height={52} rx={10} fill="#FEF3C7" stroke="#92400E" strokeWidth={3} />
          <Line x1={16} y1={50} x2={28} y2={14} stroke="#B45309" strokeWidth={3.5} strokeLinecap="round" />
          <Line x1={25} y1={52} x2={37} y2={16} stroke="#D97706" strokeWidth={3.5} strokeLinecap="round" />
          <Line x1={19} y1={42} x2={28} y2={44} stroke="#92400E" strokeWidth={2.5} />
          <Line x1={22} y1={32} x2={31} y2={34} stroke="#92400E" strokeWidth={2.5} />
          <Line x1={25} y1={22} x2={34} y2={24} stroke="#92400E" strokeWidth={2.5} />
          <Path d="M46 14 C 54 24, 34 32, 46 50" stroke="#16A34A" strokeWidth={6} strokeLinecap="round" fill="none" />
          <Circle cx={46} cy={14} r={5} fill="#16A34A" />
        </Svg>
      );
    case 'ticTacToe':
      return (
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Line x1={24} y1={8} x2={24} y2={56} stroke="#334155" strokeWidth={3} />
          <Line x1={40} y1={8} x2={40} y2={56} stroke="#334155" strokeWidth={3} />
          <Line x1={8} y1={24} x2={56} y2={24} stroke="#334155" strokeWidth={3} />
          <Line x1={8} y1={40} x2={56} y2={40} stroke="#334155" strokeWidth={3} />
          <Path d="M11 11 L20 20 M20 11 L11 20" stroke="#FF2E93" strokeWidth={3.8} strokeLinecap="round" />
          <Path d="M28 28 L37 37 M37 28 L28 37" stroke="#FF2E93" strokeWidth={3.8} strokeLinecap="round" />
          <Circle cx={48} cy={16} r={6} stroke="#00E5FF" strokeWidth={3.5} fill="none" />
          <Circle cx={16} cy={48} r={6} stroke="#00E5FF" strokeWidth={3.5} fill="none" />
          <Path d="M44 44 L53 53 M53 44 L44 53" stroke="#FF2E93" strokeWidth={3.8} strokeLinecap="round" />
        </Svg>
      );
    default:
      return (
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Rect x={8} y={10} width={22} height={22} rx={6} fill="#6366F1" stroke="#C7D2FE" strokeWidth={2} />
          <Rect x={34} y={10} width={22} height={22} rx={6} fill="#FFE4E6" stroke="#F43F5E" strokeWidth={2} />
          <Rect x={8} y={36} width={22} height={22} rx={6} fill="#FEF3C7" stroke="#F59E0B" strokeWidth={2} />
          <Rect x={34} y={36} width={22} height={22} rx={6} fill="#6366F1" stroke="#C7D2FE" strokeWidth={2} />
          <Circle cx={45} cy={21} r={5} fill="#F43F5E" />
          <Polygon points="19,42 21,46 25,46.5 22,49 23,53 19,51 15,53 16,49 13,46.5 17,46" fill="#F59E0B" />
        </Svg>
      );
  }
};

export interface FunGamesModalProps {
  visible: boolean;
  circleName: string;
  memberCount: number;
  memberNames?: string[];
  onClose: () => void;
}

export const FunGamesModal: React.FC<FunGamesModalProps> = React.memo(({
  visible,
  circleName,
  memberCount,
  memberNames = [],
  onClose,
}) => {
  const styles = useThemedStyles(baseStyles);
  const { isDark: __isDark } = useAppTheme();
  const { modalShowTick, handleModalShow } = useModalScrollFix(visible);
  const { isWide, modalMaxWidth } = useResponsiveLayout();
  const [filter, setFilter] = useState<'all' | 'party' | 'board'>('all');
  const [activeGame, setActiveGame] = useState<GameId | null>(null);

  const filteredGames = useMemo(() => {
    if (filter === 'all') return ARCADE_GAMES;
    return ARCADE_GAMES.filter((g) => g.category === filter);
  }, [filter]);

  const activeMeta = activeGame ? ARCADE_GAMES.find((g) => g.id === activeGame) || null : null;

  if (!visible) return null;

  const handleBack = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (activeGame) {
      setActiveGame(null);
    } else {
      onClose();
    }
  };

  const openGame = (id: GameId) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setActiveGame(id);
  };

  return (
    <Modal visible={visible} animationType="slide" statusBarTranslucent={true}
      onShow={handleModalShow}
      onRequestClose={handleBack}
    >
      <View style={[styles.container, activeMeta && { backgroundColor: activeMeta.headerBg }]}>
        <StatusBar
          barStyle="light-content"
          backgroundColor={activeMeta ? activeMeta.headerBg : '#120B29'}
        />

        {/* Arcade Top Bar */}
        <View
          style={[
            styles.header,
            { backgroundColor: activeMeta ? activeMeta.headerBg : '#120B29' },
          ]}
        >
          <TouchableOpacity style={styles.backBtn} onPress={handleBack} activeOpacity={0.8}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round">
              <Path d={activeMeta ? 'M15 18l-6-6 6-6' : 'M18 6L6 18M6 6l12 12'} />
            </Svg>
          </TouchableOpacity>
          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>
              {activeMeta ? activeMeta.title : 'Family Arcade'}
            </Text>
            <Text style={styles.headerSub}>
              {activeMeta
                ? `${activeMeta.players} · Tap back for all games`
                : `${circleName} · ${memberCount} ready to play`}
            </Text>
          </View>
          <View style={{ width: 40 }} />
        </View>

        {/* Active Playable Game (inline — avoids nested Modal issues on Android) */}
        {activeGame === 'spinWheel' && (
          <SpinWheelGame memberNames={memberNames} refreshTrigger={modalShowTick} />
        )}
        {activeGame === 'truthOrDare' && (
          <TruthOrDareGame memberNames={memberNames} refreshTrigger={modalShowTick} />
        )}
        {activeGame === 'connectFour' && (
          <ConnectFourGame refreshTrigger={modalShowTick} />
        )}
        {activeGame === 'snakesLadders' && (
          <SnakesLaddersGame memberNames={memberNames} refreshTrigger={modalShowTick} />
        )}
        {activeGame === 'ticTacToe' && (
          <TicTacToeGame refreshTrigger={modalShowTick} />
        )}
        {activeGame === 'memoryMatch' && (
          <MemoryMatchGame refreshTrigger={modalShowTick} />
        )}

        {/* Vibrant Arcade Lobby */}
        {!activeGame && (
          <ModalScrollView
            refreshTrigger={modalShowTick}
            style={styles.body}
            contentContainerStyle={[
              styles.scrollContent,
              { maxWidth: modalMaxWidth, alignSelf: 'center', width: '100%' },
            ]}
            showsVerticalScrollIndicator={false}
          >
            {/* Hero Spotlight: Spin the Wheel */}
            <TouchableOpacity
              style={styles.heroCard}
              activeOpacity={0.88}
              onPress={() => openGame('spinWheel')}
            >
              <View style={styles.heroLeft}>
                <View style={styles.heroPill}>
                  <Text style={styles.heroPillText}>GAME NIGHT PICK</Text>
                </View>
                <Text style={styles.heroTitle}>Spin the Wheel</Text>
                <Text style={styles.heroDesc}>
                  Add your own choices, pick dinner, assign chores, or spin family members!
                </Text>
                <View style={styles.heroPlayBtn}>
                  <Text style={styles.heroPlayText}>SPIN NOW</Text>
                </View>
              </View>
              <GameArt id="spinWheel" size={88} />
            </TouchableOpacity>

            {/* Filter Chips */}
            <View style={styles.chipRow}>
              {([
                { id: 'all', label: 'All (6)' },
                { id: 'party', label: 'Party & Picker' },
                { id: 'board', label: 'Board & Classic' },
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
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {tab.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Colorful 2-Column Game Cards */}
            <View style={styles.grid}>
              {filteredGames.map((g) => (
                <TouchableOpacity
                  key={g.id}
                  style={[
                    styles.gameCard,
                    {
                      backgroundColor: g.bg,
                      borderColor: g.border,
                      width: isWide ? '31.5%' : '48.2%',
                    },
                  ]}
                  activeOpacity={0.86}
                  onPress={() => openGame(g.id)}
                >
                  <View style={styles.cardTopRow}>
                    <View style={[styles.badge, { backgroundColor: g.accent }]}>
                      <Text style={styles.badgeText}>{g.badge}</Text>
                    </View>
                    <Text style={styles.playersText}>{g.players}</Text>
                  </View>

                  <View style={styles.artStage}>
                    <GameArt id={g.id} size={62} />
                  </View>

                  <Text style={styles.cardTitle} numberOfLines={1}>
                    {g.title}
                  </Text>
                  <Text style={styles.cardDesc} numberOfLines={2}>
                    {g.subtitle}
                  </Text>

                  <View style={[styles.playPill, { backgroundColor: g.accent }]}>
                    <Text style={styles.playPillText}>PLAY ▶</Text>
                  </View>
                </TouchableOpacity>
              ))}
            </View>
          </ModalScrollView>
        )}
      </View>
    </Modal>
  );
});

const baseStyles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#120B29' },
  header: {
    paddingTop: Platform.OS === 'ios' ? 52 : (StatusBar.currentHeight || 28) + 12,
    paddingHorizontal: 16,
    paddingBottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.1)',
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: { alignItems: 'center', flex: 1 },
  headerTitle: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 20,
    color: '#FFFFFF',
    letterSpacing: 0.4,
  },
  headerSub: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12,
    color: '#C4B5FD',
  },
  body: { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 64, gap: 14 },
  heroCard: {
    backgroundColor: '#3B0764',
    borderRadius: 24,
    padding: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderWidth: 2.5,
    borderColor: '#FACC15',
    shadowColor: '#A855F7',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 6,
  },
  heroLeft: { flex: 1, gap: 6 },
  heroPill: {
    alignSelf: 'flex-start',
    backgroundColor: '#FACC15',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 8,
  },
  heroPillText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 9.5,
    color: '#1E0A3C',
    letterSpacing: 0.9,
  },
  heroTitle: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 23,
    color: '#FFFFFF',
  },
  heroDesc: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12.5,
    color: '#E9D5FF',
    lineHeight: 17,
  },
  heroPlayBtn: {
    alignSelf: 'flex-start',
    backgroundColor: '#FF4D8D',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 12,
    marginTop: 4,
  },
  heroPlayText: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 13.5,
    color: '#FFFFFF',
    letterSpacing: 0.6,
  },
  chipRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  chipActive: {
    backgroundColor: '#FACC15',
    borderColor: '#FEF08A',
  },
  chipText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 12.5,
    color: '#DDD6FE',
  },
  chipTextActive: {
    color: '#1E0A3C',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 12,
  },
  gameCard: {
    borderRadius: 22,
    padding: 13,
    borderWidth: 2,
    gap: 6,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  badge: {
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 7,
  },
  badgeText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 8.5,
    color: '#0F172A',
    letterSpacing: 0.6,
  },
  playersText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 10.5,
    color: 'rgba(255,255,255,0.8)',
  },
  artStage: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
  },
  cardTitle: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 15.5,
    color: '#FFFFFF',
  },
  cardDesc: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11.5,
    color: 'rgba(255,255,255,0.82)',
    lineHeight: 15.5,
    minHeight: 31,
  },
  playPill: {
    marginTop: 4,
    paddingVertical: 7,
    borderRadius: 12,
    alignItems: 'center',
  },
  playPillText: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 12.5,
    color: '#0F172A',
    letterSpacing: 0.8,
  },
});
