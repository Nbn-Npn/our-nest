import React, { useEffect, useState } from 'react';
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import Svg, { Circle, Path, Polygon } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { ModalScrollView } from '../../../components/ModalScrollView';

interface DeckIcon {
  id: string;
  label: string;
  bg: string;
  color: string;
}

const ICONS: DeckIcon[] = [
  { id: 'star', label: 'Star', bg: '#FEF3C7', color: '#F59E0B' },
  { id: 'heart', label: 'Heart', bg: '#FFE4E6', color: '#F43F5E' },
  { id: 'bolt', label: 'Bolt', bg: '#E0F2FE', color: '#0284C7' },
  { id: 'gem', label: 'Gem', bg: '#F3E8FF', color: '#9333EA' },
  { id: 'crown', label: 'Crown', bg: '#FEF9C3', color: '#CA8A04' },
  { id: 'music', label: 'Music', bg: '#DCFCE7', color: '#16A34A' },
  { id: 'moon', label: 'Moon', bg: '#E0E7FF', color: '#4F46E5' },
  { id: 'sun', label: 'Sun', bg: '#FFEDD5', color: '#EA580C' },
];

const StickerSvg: React.FC<{ id: string; color: string }> = ({ id, color }) => {
  switch (id) {
    case 'star':
      return (
        <Svg width={36} height={36} viewBox="0 0 24 24" fill={color}>
          <Polygon points="12,2 15.1,8.3 22,9.3 17,14.1 18.2,21 12,17.7 5.8,21 7,14.1 2,9.3 8.9,8.3" />
        </Svg>
      );
    case 'heart':
      return (
        <Svg width={34} height={34} viewBox="0 0 24 24" fill={color}>
          <Path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78z" />
        </Svg>
      );
    case 'bolt':
      return (
        <Svg width={34} height={34} viewBox="0 0 24 24" fill={color}>
          <Polygon points="13,2 3,14 11,14 10,22 21,10 13,10" />
        </Svg>
      );
    case 'gem':
      return (
        <Svg width={34} height={34} viewBox="0 0 24 24" fill={color}>
          <Polygon points="6,3 18,3 22,9 12,21 2,9" />
        </Svg>
      );
    case 'crown':
      return (
        <Svg width={34} height={34} viewBox="0 0 24 24" fill={color}>
          <Polygon points="2,18 4,7 9,12 12,5 15,12 20,7 22,18" />
        </Svg>
      );
    case 'music':
      return (
        <Svg width={34} height={34} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.5} strokeLinecap="round">
          <Path d="M9 18V5l12-2v13" />
          <Circle cx={6} cy={18} r={3} fill={color} />
          <Circle cx={18} cy={16} r={3} fill={color} />
        </Svg>
      );
    case 'moon':
      return (
        <Svg width={32} height={32} viewBox="0 0 24 24" fill={color}>
          <Path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
        </Svg>
      );
    default:
      return (
        <Svg width={34} height={34} viewBox="0 0 24 24" fill={color} stroke={color} strokeWidth={2} strokeLinecap="round">
          <Circle cx={12} cy={12} r={5} />
          <Path d="M12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4" />
        </Svg>
      );
  }
};

interface CardItem {
  uid: number;
  icon: DeckIcon;
  matched: boolean;
}

function buildShuffledDeck(): CardItem[] {
  const doubled = [...ICONS, ...ICONS].map((icon, idx) => ({
    uid: idx,
    icon,
    matched: false,
  }));
  for (let i = doubled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [doubled[i], doubled[j]] = [doubled[j], doubled[i]];
  }
  return doubled;
}

interface MemoryMatchGameProps {
  refreshTrigger?: number;
}

export const MemoryMatchGame: React.FC<MemoryMatchGameProps> = ({ refreshTrigger }) => {
  const { width } = useWindowDimensions();
  const boardMax = Math.min(width - 32, 360);
  const cardSize = Math.floor((boardMax - 30) / 4);

  const [mode, setMode] = useState<'solo' | '2p'>('solo');
  const [deck, setDeck] = useState<CardItem[]>(buildShuffledDeck);
  const [flipped, setFlipped] = useState<number[]>([]);
  const [locked, setLocked] = useState(false);
  const [moves, setMoves] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [bestMoves, setBestMoves] = useState<number | null>(null);
  const [turn, setTurn] = useState<1 | 2>(1);
  const [pScores, setPScores] = useState({ 1: 0, 2: 0 });

  const allMatched = deck.every((c) => c.matched);

  useEffect(() => {
    if (allMatched || mode !== 'solo' || moves === 0) return;
    const t = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(t);
  }, [allMatched, mode, moves]);

  const restart = (nextMode: 'solo' | '2p' = mode) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setMode(nextMode);
    setDeck(buildShuffledDeck());
    setFlipped([]);
    setLocked(false);
    setMoves(0);
    setElapsed(0);
    setTurn(1);
    setPScores({ 1: 0, 2: 0 });
  };

  const handleFlip = (index: number) => {
    if (locked || flipped.includes(index) || deck[index].matched) return;
    Haptics.selectionAsync().catch(() => {});

    const nextFlipped = [...flipped, index];
    setFlipped(nextFlipped);

    if (nextFlipped.length === 2) {
      setLocked(true);
      const nextMoves = moves + 1;
      setMoves(nextMoves);
      const [a, b] = nextFlipped;
      const isMatch = deck[a].icon.id === deck[b].icon.id;

      if (isMatch) {
        setTimeout(() => {
          const updated = deck.map((c, idx) =>
            idx === a || idx === b ? { ...c, matched: true } : c
          );
          setDeck(updated);
          setFlipped([]);
          setLocked(false);
          if (mode === '2p') {
            setPScores((s) => ({ ...s, [turn]: s[turn] + 1 }));
          }
          if (updated.every((c) => c.matched) && mode === 'solo') {
            setBestMoves((prev) => (prev === null ? nextMoves : Math.min(prev, nextMoves)));
          }
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        }, 320);
      } else {
        setTimeout(() => {
          setFlipped([]);
          setLocked(false);
          if (mode === '2p') setTurn((t) => (t === 1 ? 2 : 1));
        }, 720);
      }
    }
  };

  return (
    <ModalScrollView
      refreshTrigger={refreshTrigger}
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* Mode Switch */}
      <View style={styles.modeRow}>
        <TouchableOpacity
          style={[styles.modeBtn, mode === 'solo' && styles.modeBtnActive]}
          onPress={() => restart('solo')}
        >
          <Text style={[styles.modeText, mode === 'solo' && { color: '#FFFFFF' }]}>
            Solo Speed Run
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.modeBtn, mode === '2p' && styles.modeBtnActive]}
          onPress={() => restart('2p')}
        >
          <Text style={[styles.modeText, mode === '2p' && { color: '#FFFFFF' }]}>
            2P Match Battle
          </Text>
        </TouchableOpacity>
      </View>

      {/* Stats Strip */}
      {mode === 'solo' ? (
        <View style={styles.statsRow}>
          <View style={styles.statCard}>
            <Text style={styles.statLbl}>MOVES</Text>
            <Text style={styles.statVal}>{moves}</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statLbl}>TIME</Text>
            <Text style={styles.statVal}>{elapsed}s</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statLbl}>BEST</Text>
            <Text style={styles.statVal}>{bestMoves ?? '—'}</Text>
          </View>
        </View>
      ) : (
        <View style={styles.statsRow}>
          <View style={[styles.statCard, turn === 1 && !allMatched && styles.turnActiveP1]}>
            <Text style={[styles.statLbl, { color: '#EC4899' }]}>PLAYER 1</Text>
            <Text style={styles.statVal}>{pScores[1]} pairs</Text>
          </View>
          <View style={[styles.statCard, turn === 2 && !allMatched && styles.turnActiveP2]}>
            <Text style={[styles.statLbl, { color: '#6366F1' }]}>PLAYER 2</Text>
            <Text style={styles.statVal}>{pScores[2]} pairs</Text>
          </View>
        </View>
      )}

      {/* 4x4 Sticker Grid */}
      <View style={[styles.grid, { width: cardSize * 4 + 30 }]}>
        {deck.map((card, idx) => {
          const isOpen = card.matched || flipped.includes(idx);
          return (
            <TouchableOpacity
              key={card.uid}
              style={[
                styles.card,
                {
                  width: cardSize,
                  height: cardSize,
                  backgroundColor: isOpen ? card.icon.bg : '#6366F1',
                  borderColor: card.matched ? '#10B981' : isOpen ? card.icon.color : '#818CF8',
                },
              ]}
              onPress={() => handleFlip(idx)}
              activeOpacity={0.82}
            >
              {isOpen ? (
                <StickerSvg id={card.icon.id} color={card.icon.color} />
              ) : (
                <Svg width={28} height={28} viewBox="0 0 24 24" fill="#C7D2FE">
                  <Polygon points="12,3 14.8,8.6 21,9.5 16.5,13.9 17.6,20 12,17 6.4,20 7.5,13.9 3,9.5 9.2,8.6" />
                </Svg>
              )}
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Win Card or Restart */}
      {allMatched ? (
        <View style={styles.winBanner}>
          <Text style={styles.winTitle}>
            {mode === 'solo'
              ? `Cleared in ${moves} moves & ${elapsed}s!`
              : pScores[1] === pScores[2]
              ? 'Epic Tie — 4 Pairs Each!'
              : `Player ${pScores[1] > pScores[2] ? 1 : 2} Wins!`}
          </Text>
          <TouchableOpacity style={styles.playBtn} onPress={() => restart(mode)}>
            <Text style={styles.playBtnText}>Shuffle &amp; Play Again</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <TouchableOpacity style={styles.restartBtn} onPress={() => restart(mode)}>
          <Text style={styles.restartBtnText}>Shuffle New Deck</Text>
        </TouchableOpacity>
      )}
    </ModalScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFF1F2' },
  content: { padding: 16, paddingBottom: 60, gap: 14, alignItems: 'center' },
  modeRow: { flexDirection: 'row', gap: 10, width: '100%' },
  modeBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#FECDD3',
  },
  modeBtnActive: { backgroundColor: '#EC4899', borderColor: '#BE185D' },
  modeText: { fontFamily: 'Fredoka-SemiBold', fontSize: 13.5, color: '#9D174D' },
  statsRow: { flexDirection: 'row', gap: 10, width: '100%' },
  statCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingVertical: 10,
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#FFE4E6',
  },
  turnActiveP1: { borderColor: '#EC4899', backgroundColor: '#FDF2F8' },
  turnActiveP2: { borderColor: '#6366F1', backgroundColor: '#EEF2FF' },
  statLbl: { fontFamily: 'Nunito-ExtraBold', fontSize: 10.5, color: '#64748B', letterSpacing: 0.8 },
  statVal: { fontFamily: 'Fredoka-Bold', fontSize: 19, color: '#1E1B4B' },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    justifyContent: 'center',
  },
  card: {
    borderRadius: 18,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#4338CA',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.16,
    shadowRadius: 6,
    elevation: 4,
  },
  winBanner: {
    width: '100%',
    backgroundColor: '#ECFDF5',
    borderRadius: 20,
    padding: 18,
    alignItems: 'center',
    gap: 10,
    borderWidth: 2.5,
    borderColor: '#10B981',
  },
  winTitle: { fontFamily: 'Fredoka-Bold', fontSize: 19, color: '#065F46', textAlign: 'center' },
  playBtn: {
    backgroundColor: '#10B981',
    borderRadius: 14,
    paddingHorizontal: 22,
    paddingVertical: 12,
  },
  playBtnText: { fontFamily: 'Fredoka-Bold', fontSize: 15, color: '#FFFFFF' },
  restartBtn: {
    width: '100%',
    backgroundColor: '#6366F1',
    borderRadius: 16,
    paddingVertical: 13,
    alignItems: 'center',
  },
  restartBtnText: { fontFamily: 'Fredoka-Bold', fontSize: 15, color: '#FFFFFF' },
});
