import React, { useMemo, useRef, useState } from 'react';
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import Svg, { Circle, G, Line, Path, Rect } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { ModalScrollView } from '../../../components/ModalScrollView';

const GRID = 6; // 6x6 = 36 squares
const MAX_SQ = 36;

const LADDERS: Array<[number, number]> = [
  [3, 14],
  [8, 21],
  [16, 27],
  [22, 33],
];

const SNAKES: Array<[number, number]> = [
  [17, 6],
  [25, 11],
  [31, 19],
  [35, 23],
];

const LADDER_MAP = new Map<number, number>(LADDERS);
const SNAKE_MAP = new Map<number, number>(SNAKES);

const TILE_COLORS = ['#FEF9C3', '#D1FAE5', '#FFE4E6', '#E0F2FE'];
const PAWN_COLORS = ['#EF4444', '#2563EB', '#10B981', '#A855F7'];

function squareToGrid(sq: number) {
  const zero = sq - 1;
  const rowFromBottom = Math.floor(zero / GRID);
  const colRaw = zero % GRID;
  const col = rowFromBottom % 2 === 0 ? colRaw : GRID - 1 - colRaw;
  const row = GRID - 1 - rowFromBottom;
  return { row, col };
}

function squareCenter(sq: number, cell: number) {
  const { row, col } = squareToGrid(sq);
  return {
    x: col * cell + cell / 2,
    y: row * cell + cell / 2,
  };
}

const DiceFace: React.FC<{ value: number; rolling: boolean }> = ({ value, rolling }) => {
  const pips: Record<number, Array<[number, number]>> = {
    1: [[32, 32]],
    2: [[18, 18], [46, 46]],
    3: [[18, 18], [32, 32], [46, 46]],
    4: [[18, 18], [46, 18], [18, 46], [46, 46]],
    5: [[18, 18], [46, 18], [32, 32], [18, 46], [46, 46]],
    6: [[18, 16], [46, 16], [18, 32], [46, 32], [18, 48], [46, 48]],
  };
  return (
    <Svg width={64} height={64} viewBox="0 0 64 64">
      <Rect
        x={3}
        y={3}
        width={58}
        height={58}
        rx={14}
        fill={rolling ? '#FEF08A' : '#FFFFFF'}
        stroke="#78350F"
        strokeWidth={4}
      />
      {(pips[value] || pips[1]).map(([cx, cy], i) => (
        <Circle key={i} cx={cx} cy={cy} r={5.4} fill={value === 6 ? '#DC2626' : '#1E293B'} />
      ))}
    </Svg>
  );
};

interface PlayerState {
  name: string;
  initial: string;
  color: string;
  pos: number;
  isBot?: boolean;
}

interface SnakesLaddersGameProps {
  memberNames?: string[];
  refreshTrigger?: number;
}

export const SnakesLaddersGame: React.FC<SnakesLaddersGameProps> = ({
  memberNames = [],
  refreshTrigger,
}) => {
  const { width } = useWindowDimensions();
  const boardSize = Math.min(width - 44, 348);
  const cell = boardSize / GRID;

  const cleanNames = useMemo(() => {
    const uniq = Array.from(new Set(memberNames.map((n) => n.trim()).filter(Boolean)));
    return uniq.length > 0 ? uniq : ['Player 1', 'Player 2', 'Player 3', 'Player 4'];
  }, [memberNames]);

  const buildPlayers = (count: 1 | 2 | 3 | 4): PlayerState[] => {
    if (count === 1) {
      return [
        { name: cleanNames[0] || 'You', initial: (cleanNames[0] || 'Y')[0].toUpperCase(), color: PAWN_COLORS[0], pos: 1 },
        { name: 'Bot', initial: 'B', color: PAWN_COLORS[1], pos: 1, isBot: true },
      ];
    }
    return Array.from({ length: count }).map((_, i) => {
      const n = cleanNames[i] || `P${i + 1}`;
      return { name: n, initial: n[0].toUpperCase(), color: PAWN_COLORS[i], pos: 1 };
    });
  };

  const [mode, setMode] = useState<1 | 2 | 3 | 4>(1);
  const [players, setPlayers] = useState<PlayerState[]>(() => buildPlayers(1));
  const [turn, setTurn] = useState(0);
  const [dice, setDice] = useState(6);
  const [isRolling, setIsRolling] = useState(false);
  const [isMoving, setIsMoving] = useState(false);
  const [winner, setWinner] = useState<PlayerState | null>(null);
  const [log, setLog] = useState('Tap Roll Dice to begin the race to 36!');
  const lockRef = useRef(false);

  const resetGame = (newMode: 1 | 2 | 3 | 4 = mode) => {
    setMode(newMode);
    setPlayers(buildPlayers(newMode));
    setTurn(0);
    setDice(6);
    setWinner(null);
    setIsRolling(false);
    setIsMoving(false);
    lockRef.current = false;
    setLog('Fresh game! Race to square 36!');
  };

  const performTurn = (playerIndex: number, currentPlayers: PlayerState[]) => {
    if (lockRef.current || winner) return;
    lockRef.current = true;
    setIsRolling(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});

    let ticks = 0;
    const finalRoll = 1 + Math.floor(Math.random() * 6);
    const rollTimer = setInterval(() => {
      ticks++;
      setDice(1 + Math.floor(Math.random() * 6));
      if (ticks >= 7) {
        clearInterval(rollTimer);
        setDice(finalRoll);
        setIsRolling(false);
        setIsMoving(true);

        const actor = currentPlayers[playerIndex];
        const target = actor.pos + finalRoll;

        if (target > MAX_SQ) {
          setLog(`${actor.name} rolled ${finalRoll} — needs exact ${MAX_SQ - actor.pos} to finish!`);
          setIsMoving(false);
          lockRef.current = false;
          const nextTurn = (playerIndex + 1) % currentPlayers.length;
          setTurn(nextTurn);
          if (currentPlayers[nextTurn].isBot) {
            setTimeout(() => performTurn(nextTurn, currentPlayers), 650);
          }
          return;
        }

        // Step-by-step hop animation
        let stepPos = actor.pos;
        const stepTimer = setInterval(() => {
          stepPos++;
          const updated = currentPlayers.map((p, idx) =>
            idx === playerIndex ? { ...p, pos: stepPos } : p
          );
          setPlayers(updated);
          Haptics.selectionAsync().catch(() => {});

          if (stepPos >= target) {
            clearInterval(stepTimer);

            let finalPos = target;
            let eventText = `${actor.name} rolled ${finalRoll} → square ${target}`;
            if (LADDER_MAP.has(target)) {
              finalPos = LADDER_MAP.get(target)!;
              eventText = `${actor.name} climbed a LADDER! ${target} → ${finalPos}!`;
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            } else if (SNAKE_MAP.has(target)) {
              finalPos = SNAKE_MAP.get(target)!;
              eventText = `Oh no! ${actor.name} slid down a SNAKE! ${target} → ${finalPos}`;
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
            }

            setTimeout(() => {
              const settled = updated.map((p, idx) =>
                idx === playerIndex ? { ...p, pos: finalPos } : p
              );
              setPlayers(settled);
              setLog(eventText);

              if (finalPos === MAX_SQ) {
                setWinner({ ...actor, pos: MAX_SQ });
                setIsMoving(false);
                lockRef.current = false;
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
                return;
              }

              const nextTurn = (playerIndex + 1) % settled.length;
              setTurn(nextTurn);
              setIsMoving(false);
              lockRef.current = false;

              if (settled[nextTurn].isBot) {
                setTimeout(() => performTurn(nextTurn, settled), 700);
              }
            }, finalPos !== target ? 380 : 120);
          }
        }, 140);
      }
    }, 75);
  };

  const activePlayer = players[turn] || players[0];

  // Build ordered squares array for top->bottom rows
  const squares = useMemo(() => {
    const arr: number[] = [];
    for (let r = 0; r < GRID; r++) {
      const rowFromBottom = GRID - 1 - r;
      for (let c = 0; c < GRID; c++) {
        const colInRow = rowFromBottom % 2 === 0 ? c : GRID - 1 - c;
        arr.push(rowFromBottom * GRID + colInRow + 1);
      }
    }
    return arr;
  }, []);

  return (
    <ModalScrollView
      refreshTrigger={refreshTrigger}
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* Player Count Selector */}
      <View style={styles.modeRow}>
        {([
          { id: 1 as const, label: '1P vs Bot' },
          { id: 2 as const, label: '2P' },
          { id: 3 as const, label: '3P' },
          { id: 4 as const, label: '4P' },
        ]).map((m) => (
          <TouchableOpacity
            key={m.id}
            style={[styles.modeBtn, mode === m.id && styles.modeBtnActive]}
            onPress={() => resetGame(m.id)}
          >
            <Text style={[styles.modeText, mode === m.id && styles.modeTextActive]}>
              {m.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Live Commentary */}
      <View style={styles.logBanner}>
        <Text style={styles.logText}>{log}</Text>
      </View>

      {/* Mahogany-Framed 6x6 Pastel Board */}
      <View style={[styles.boardFrame, { width: boardSize + 14 }]}>
        <View style={{ width: boardSize, height: boardSize, position: 'relative' }}>
          <View style={styles.gridWrap}>
            {squares.map((sq) => {
              const { row, col } = squareToGrid(sq);
              const bg = sq === MAX_SQ ? '#FDE047' : TILE_COLORS[(row + col) % TILE_COLORS.length];
              const isLadderBase = LADDER_MAP.has(sq);
              const isSnakeHead = SNAKE_MAP.has(sq);
              return (
                <View
                  key={sq}
                  style={[
                    styles.tile,
                    { width: cell, height: cell, backgroundColor: bg },
                  ]}
                >
                  <Text
                    style={[
                      styles.tileNum,
                      sq === MAX_SQ && { color: '#78350F', fontSize: 12 },
                      isLadderBase && { color: '#047857' },
                      isSnakeHead && { color: '#BE123C' },
                    ]}
                  >
                    {sq === MAX_SQ ? 'WIN' : sq}
                  </Text>
                </View>
              );
            })}
          </View>

          {/* SVG Ladders & Snakes Overlay */}
          <Svg
            width={boardSize}
            height={boardSize}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          >
            {/* Wooden Ladders */}
            {LADDERS.map(([from, to], idx) => {
              const p1 = squareCenter(from, cell);
              const p2 = squareCenter(to, cell);
              const dx = p2.x - p1.x;
              const dy = p2.y - p1.y;
              const len = Math.hypot(dx, dy) || 1;
              const nx = (-dy / len) * 6.5;
              const ny = (dx / len) * 6.5;
              const rungs = Math.max(3, Math.floor(len / 18));
              return (
                <G key={`lad-${idx}`}>
                  <Line x1={p1.x + nx} y1={p1.y + ny} x2={p2.x + nx} y2={p2.y + ny} stroke="#92400E" strokeWidth={3.8} strokeLinecap="round" />
                  <Line x1={p1.x - nx} y1={p1.y - ny} x2={p2.x - nx} y2={p2.y - ny} stroke="#B45309" strokeWidth={3.8} strokeLinecap="round" />
                  {Array.from({ length: rungs }).map((__, rIdx) => {
                    const t = (rIdx + 0.5) / rungs;
                    const rx = p1.x + dx * t;
                    const ry = p1.y + dy * t;
                    return (
                      <Line
                        key={rIdx}
                        x1={rx + nx}
                        y1={ry + ny}
                        x2={rx - nx}
                        y2={ry - ny}
                        stroke="#D97706"
                        strokeWidth={2.6}
                        strokeLinecap="round"
                      />
                    );
                  })}
                </G>
              );
            })}

            {/* Playful Curved Snakes */}
            {SNAKES.map(([head, tail], idx) => {
              const p1 = squareCenter(head, cell);
              const p2 = squareCenter(tail, cell);
              const mx = (p1.x + p2.x) / 2;
              const my = (p1.y + p2.y) / 2;
              const bend = idx % 2 === 0 ? 28 : -28;
              const c1x = (p1.x + mx) / 2 + bend;
              const c1y = (p1.y + my) / 2;
              const c2x = (mx + p2.x) / 2 - bend;
              const c2y = (my + p2.y) / 2;
              const d = `M ${p1.x} ${p1.y} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${p2.x} ${p2.y}`;
              const color = idx % 2 === 0 ? '#16A34A' : '#EC4899';
              const stripe = idx % 2 === 0 ? '#86EFAC' : '#FBCFE8';
              return (
                <G key={`snk-${idx}`}>
                  <Path d={d} stroke={color} strokeWidth={8.5} strokeLinecap="round" fill="none" opacity={0.92} />
                  <Path d={d} stroke={stripe} strokeWidth={3} strokeDasharray="6 8" strokeLinecap="round" fill="none" />
                  <Circle cx={p1.x} cy={p1.y} r={7.5} fill={color} stroke="#FFFFFF" strokeWidth={1.6} />
                  <Circle cx={p1.x - 2.4} cy={p1.y - 2} r={1.6} fill="#FFFFFF" />
                  <Circle cx={p1.x + 2.4} cy={p1.y - 2} r={1.6} fill="#FFFFFF" />
                  <Circle cx={p1.x - 2.4} cy={p1.y - 2} r={0.8} fill="#0F172A" />
                  <Circle cx={p1.x + 2.4} cy={p1.y - 2} r={0.8} fill="#0F172A" />
                </G>
              );
            })}
          </Svg>

          {/* Player Pawns */}
          {players.map((p, idx) => {
            const center = squareCenter(p.pos, cell);
            const sameSq = players.filter((o) => o.pos === p.pos);
            const offsetIdx = sameSq.indexOf(p);
            const ox = sameSq.length > 1 ? (offsetIdx % 2 === 0 ? -9 : 9) : 0;
            const oy = sameSq.length > 2 ? (offsetIdx < 2 ? -9 : 9) : 0;
            return (
              <View
                key={idx}
                style={[
                  styles.pawn,
                  {
                    backgroundColor: p.color,
                    left: center.x - 11 + ox,
                    top: center.y - 11 + oy,
                  },
                ]}
              >
                <Text style={styles.pawnText}>{p.initial}</Text>
              </View>
            );
          })}
        </View>
      </View>

      {/* Winner Celebration OR Dice Roller */}
      {winner ? (
        <View style={styles.winnerBox}>
          <Text style={styles.winnerEyebrow}>BOARD CHAMPION</Text>
          <Text style={[styles.winnerName, { color: winner.color }]}>{winner.name} Won!</Text>
          <TouchableOpacity style={styles.rollBtn} onPress={() => resetGame(mode)}>
            <Text style={styles.rollBtnText}>Play Again</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.controlsCard}>
          <View style={styles.turnInfo}>
            <View style={[styles.turnDot, { backgroundColor: activePlayer.color }]} />
            <View>
              <Text style={styles.turnLabel}>{activePlayer.name}'s Turn</Text>
              <Text style={styles.turnPos}>Square {activePlayer.pos} / {MAX_SQ}</Text>
            </View>
          </View>
          <TouchableOpacity
            style={[styles.diceBtn, (isRolling || isMoving || activePlayer.isBot) && { opacity: 0.55 }]}
            onPress={() => performTurn(turn, players)}
            disabled={isRolling || isMoving || Boolean(activePlayer.isBot)}
            activeOpacity={0.85}
          >
            <DiceFace value={dice} rolling={isRolling} />
            <Text style={styles.diceBtnText}>
              {isRolling ? 'Rolling...' : isMoving ? 'Moving...' : 'ROLL DICE'}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Player Positions Strip */}
      <View style={styles.rosterRow}>
        {players.map((p, idx) => (
          <View
            key={idx}
            style={[
              styles.rosterChip,
              idx === turn && !winner && { borderColor: p.color, backgroundColor: '#FFFFFF' },
            ]}
          >
            <View style={[styles.miniDot, { backgroundColor: p.color }]} />
            <Text style={styles.rosterName} numberOfLines={1}>{p.name}</Text>
            <Text style={styles.rosterSq}>#{p.pos}</Text>
          </View>
        ))}
      </View>
    </ModalScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFBEB' },
  content: { padding: 16, paddingBottom: 60, gap: 12, alignItems: 'center' },
  modeRow: { flexDirection: 'row', gap: 8, width: '100%' },
  modeBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 14,
    backgroundColor: '#FEF3C7',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#FCD34D',
  },
  modeBtnActive: { backgroundColor: '#78350F', borderColor: '#78350F' },
  modeText: { fontFamily: 'Fredoka-SemiBold', fontSize: 13, color: '#78350F' },
  modeTextActive: { color: '#FEF08A' },
  logBanner: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderWidth: 1.5,
    borderColor: '#FDE68A',
    alignItems: 'center',
  },
  logText: { fontFamily: 'Nunito-ExtraBold', fontSize: 13, color: '#78350F', textAlign: 'center' },
  boardFrame: {
    padding: 7,
    borderRadius: 18,
    backgroundColor: '#78350F',
    shadowColor: '#451A03',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.28,
    shadowRadius: 12,
    elevation: 6,
  },
  gridWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    borderRadius: 12,
    overflow: 'hidden',
  },
  tile: {
    borderWidth: 0.75,
    borderColor: 'rgba(120,53,15,0.18)',
    padding: 3,
    justifyContent: 'flex-start',
    alignItems: 'flex-start',
  },
  tileNum: { fontFamily: 'Fredoka-SemiBold', fontSize: 10.5, color: '#78350F', opacity: 0.85 },
  pawn: {
    position: 'absolute',
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.35,
    shadowRadius: 3,
    elevation: 5,
  },
  pawnText: { fontFamily: 'Fredoka-Bold', fontSize: 10, color: '#FFFFFF' },
  controlsCard: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 2,
    borderColor: '#FCD34D',
  },
  turnInfo: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  turnDot: { width: 22, height: 22, borderRadius: 11, borderWidth: 2.5, borderColor: '#FFFFFF' },
  turnLabel: { fontFamily: 'Fredoka-Bold', fontSize: 16.5, color: '#451A03' },
  turnPos: { fontFamily: 'Nunito-Bold', fontSize: 12.5, color: '#92400E' },
  diceBtn: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  diceBtnText: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 14,
    color: '#FFFFFF',
    backgroundColor: '#16A34A',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    overflow: 'hidden',
  },
  winnerBox: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 20,
    alignItems: 'center',
    gap: 8,
    borderWidth: 3,
    borderColor: '#F59E0B',
  },
  winnerEyebrow: { fontFamily: 'Nunito-ExtraBold', fontSize: 11, letterSpacing: 1.8, color: '#B45309' },
  winnerName: { fontFamily: 'Fredoka-Bold', fontSize: 28 },
  rollBtn: {
    backgroundColor: '#78350F',
    paddingHorizontal: 28,
    paddingVertical: 12,
    borderRadius: 14,
    marginTop: 4,
  },
  rollBtnText: { fontFamily: 'Fredoka-Bold', fontSize: 15, color: '#FEF08A' },
  rosterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, width: '100%', justifyContent: 'center' },
  rosterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  miniDot: { width: 10, height: 10, borderRadius: 5 },
  rosterName: { fontFamily: 'Nunito-ExtraBold', fontSize: 12.5, color: '#451A03', maxWidth: 80 },
  rosterSq: { fontFamily: 'Fredoka-SemiBold', fontSize: 12.5, color: '#92400E' },
});
