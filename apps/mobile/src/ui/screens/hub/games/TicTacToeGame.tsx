import React, { useEffect, useState } from 'react';
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { ModalScrollView } from '../../../components/ModalScrollView';

type Mark = 'X' | 'O' | null;
type GameMode = 'classic' | 'infinity';
type Opponent = 'bot' | '2p';

const WIN_LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

function findWinner(board: Mark[]): { winner: 'X' | 'O'; line: number[] } | null {
  for (const line of WIN_LINES) {
    const [a, b, c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { winner: board[a] as 'X' | 'O', line };
    }
  }
  return null;
}

function minimax(board: Mark[], isMax: boolean): number {
  const res = findWinner(board);
  if (res?.winner === 'O') return 10;
  if (res?.winner === 'X') return -10;
  if (board.every(Boolean)) return 0;

  let best = isMax ? -Infinity : Infinity;
  for (let i = 0; i < 9; i++) {
    if (board[i] !== null) continue;
    board[i] = isMax ? 'O' : 'X';
    const score = minimax(board, !isMax);
    board[i] = null;
    best = isMax ? Math.max(best, score) : Math.min(best, score);
  }
  return best;
}

function chooseBotMove(board: Mark[], mode: GameMode): number {
  const empty = board.map((v, i) => (v === null ? i : -1)).filter((i) => i !== -1);
  if (empty.length === 0) return -1;

  // Immediate win or block
  for (const mark of ['O', 'X'] as const) {
    for (const idx of empty) {
      const copy = [...board];
      copy[idx] = mark;
      if (findWinner(copy)?.winner === mark) return idx;
    }
  }

  if (mode === 'classic') {
    let bestScore = -Infinity;
    let bestMove = empty[0];
    for (const idx of empty) {
      const copy = [...board];
      copy[idx] = 'O';
      const sc = minimax(copy, false);
      if (sc > bestScore) {
        bestScore = sc;
        bestMove = idx;
      }
    }
    return bestMove;
  }

  // Infinity heuristic: prefer center then corners
  if (empty.includes(4)) return 4;
  const corners = empty.filter((i) => [0, 2, 6, 8].includes(i));
  if (corners.length > 0) return corners[Math.floor(Math.random() * corners.length)];
  return empty[Math.floor(Math.random() * empty.length)];
}

interface TicTacToeGameProps {
  refreshTrigger?: number;
}

export const TicTacToeGame: React.FC<TicTacToeGameProps> = ({ refreshTrigger }) => {
  const { width } = useWindowDimensions();
  const boardSize = Math.min(width - 48, 320);
  const cellSize = boardSize / 3;

  const [mode, setMode] = useState<GameMode>('infinity');
  const [opponent, setOpponent] = useState<Opponent>('bot');
  const [board, setBoard] = useState<Mark[]>(Array(9).fill(null));
  const [xQueue, setXQueue] = useState<number[]>([]);
  const [oQueue, setOQueue] = useState<number[]>([]);
  const [turn, setTurn] = useState<'X' | 'O'>('X');
  const [win, setWin] = useState<{ winner: 'X' | 'O'; line: number[] } | null>(null);
  const [isDraw, setIsDraw] = useState(false);
  const [scores, setScores] = useState({ X: 0, D: 0, O: 0 });

  const resetBoard = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setBoard(Array(9).fill(null));
    setXQueue([]);
    setOQueue([]);
    setTurn('X');
    setWin(null);
    setIsDraw(false);
  };

  const playCell = (idx: number, actor: 'X' | 'O') => {
    if (board[idx] !== null || win || isDraw) return;

    const nextBoard = [...board];
    let nextX = [...xQueue];
    let nextO = [...oQueue];

    if (mode === 'infinity') {
      const q = actor === 'X' ? nextX : nextO;
      if (q.length >= 3) {
        const oldest = q.shift()!;
        nextBoard[oldest] = null;
      }
      q.push(idx);
    }

    nextBoard[idx] = actor;
    const w = findWinner(nextBoard);
    const full = mode === 'classic' && nextBoard.every(Boolean);

    setBoard(nextBoard);
    setXQueue(nextX);
    setOQueue(nextO);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});

    if (w) {
      setWin(w);
      setScores((s) => ({ ...s, [w.winner]: s[w.winner] + 1 }));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } else if (full) {
      setIsDraw(true);
      setScores((s) => ({ ...s, D: s.D + 1 }));
    } else {
      setTurn(actor === 'X' ? 'O' : 'X');
    }
  };

  useEffect(() => {
    if (opponent !== 'bot' || turn !== 'O' || win || isDraw) return;
    const t = setTimeout(() => {
      const move = chooseBotMove([...board], mode);
      if (move !== -1) playCell(move, 'O');
    }, 420);
    return () => clearTimeout(t);
  }, [opponent, turn, win, isDraw, board, mode]);

  const expiringIdx =
    mode === 'infinity' && !win
      ? turn === 'X' && xQueue.length === 3
        ? xQueue[0]
        : turn === 'O' && oQueue.length === 3
        ? oQueue[0]
        : -1
      : -1;

  const cellCenter = (i: number) => ({
    x: (i % 3) * cellSize + cellSize / 2,
    y: Math.floor(i / 3) * cellSize + cellSize / 2,
  });

  return (
    <ModalScrollView
      refreshTrigger={refreshTrigger}
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* Variant & Opponent Switches */}
      <View style={styles.switchRow}>
        <TouchableOpacity
          style={[styles.pillBtn, mode === 'infinity' && styles.pillMagenta]}
          onPress={() => {
            setMode('infinity');
            resetBoard();
          }}
        >
          <Text style={[styles.pillText, mode === 'infinity' && { color: '#FFFFFF' }]}>
            Infinity (No Ties!)
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.pillBtn, mode === 'classic' && styles.pillMagenta]}
          onPress={() => {
            setMode('classic');
            resetBoard();
          }}
        >
          <Text style={[styles.pillText, mode === 'classic' && { color: '#FFFFFF' }]}>
            Classic 3×3
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.switchRow}>
        <TouchableOpacity
          style={[styles.pillBtn, opponent === 'bot' && styles.pillCyan]}
          onPress={() => {
            setOpponent('bot');
            resetBoard();
          }}
        >
          <Text style={[styles.pillText, opponent === 'bot' && { color: '#042F2E' }]}>
            vs AI Bot
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.pillBtn, opponent === '2p' && styles.pillCyan]}
          onPress={() => {
            setOpponent('2p');
            resetBoard();
          }}
        >
          <Text style={[styles.pillText, opponent === '2p' && { color: '#042F2E' }]}>
            2 Players
          </Text>
        </TouchableOpacity>
      </View>

      {/* Scoreboard */}
      <View style={styles.scoreRow}>
        <View style={[styles.scoreCard, { borderColor: turn === 'X' && !win ? '#FF2E93' : '#1E293B' }]}>
          <Text style={[styles.scoreTitle, { color: '#FF2E93' }]}>X</Text>
          <Text style={styles.scoreNum}>{scores.X}</Text>
        </View>
        <View style={styles.scoreCard}>
          <Text style={[styles.scoreTitle, { color: '#94A3B8' }]}>DRAWS</Text>
          <Text style={styles.scoreNum}>{scores.D}</Text>
        </View>
        <View style={[styles.scoreCard, { borderColor: turn === 'O' && !win ? '#00E5FF' : '#1E293B' }]}>
          <Text style={[styles.scoreTitle, { color: '#00E5FF' }]}>O</Text>
          <Text style={styles.scoreNum}>{scores.O}</Text>
        </View>
      </View>

      {/* Status */}
      <Text style={[styles.statusText, win?.winner === 'X' && { color: '#FF2E93' }, win?.winner === 'O' && { color: '#00E5FF' }]}>
        {win
          ? `${win.winner} WINS!`
          : isDraw
          ? 'DRAW GAME!'
          : `${turn}'s TURN${mode === 'infinity' && expiringIdx !== -1 ? ' · Fading mark vanishes next!' : ''}`}
      </Text>

      {/* Neon Grid */}
      <View style={[styles.gridBox, { width: boardSize, height: boardSize }]}>
        <View style={styles.cellsWrap}>
          {board.map((mark, idx) => {
            const isExpiring = idx === expiringIdx;
            const isWinCell = Boolean(win?.line.includes(idx));
            return (
              <TouchableOpacity
                key={idx}
                style={[
                  styles.cell,
                  { width: cellSize, height: cellSize },
                  isWinCell && { backgroundColor: 'rgba(250,204,21,0.14)' },
                ]}
                onPress={() => playCell(idx, turn)}
                disabled={Boolean(win || isDraw || mark !== null || (opponent === 'bot' && turn === 'O'))}
                activeOpacity={0.75}
              >
                {mark === 'X' && (
                  <Svg width={cellSize * 0.56} height={cellSize * 0.56} viewBox="0 0 60 60" opacity={isExpiring ? 0.36 : 1}>
                    <Path d="M12 12L48 48M48 12L12 48" stroke="#FF2E93" strokeWidth={9} strokeLinecap="round" />
                  </Svg>
                )}
                {mark === 'O' && (
                  <Svg width={cellSize * 0.56} height={cellSize * 0.56} viewBox="0 0 60 60" opacity={isExpiring ? 0.36 : 1}>
                    <Circle cx={30} cy={30} r={20} stroke="#00E5FF" strokeWidth={8.5} fill="none" />
                  </Svg>
                )}
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Glowing Win Strike Line */}
        {win && (
          <Svg width={boardSize} height={boardSize} style={StyleSheet.absoluteFill} pointerEvents="none">
            <Line
              x1={cellCenter(win.line[0]).x}
              y1={cellCenter(win.line[0]).y}
              x2={cellCenter(win.line[2]).x}
              y2={cellCenter(win.line[2]).y}
              stroke="#FACC15"
              strokeWidth={8}
              strokeLinecap="round"
            />
          </Svg>
        )}
      </View>

      {mode === 'infinity' && (
        <Text style={styles.hintText}>
          Each player can only hold 3 marks on the board. Placing your 4th mark erases the faded oldest one!
        </Text>
      )}

      <TouchableOpacity style={styles.resetBtn} onPress={resetBoard} activeOpacity={0.85}>
        <Text style={styles.resetBtnText}>{win || isDraw ? 'Play Again' : 'Clear Board'}</Text>
      </TouchableOpacity>
    </ModalScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#070B1A' },
  content: { padding: 16, paddingBottom: 60, gap: 14, alignItems: 'center' },
  switchRow: { flexDirection: 'row', gap: 10, width: '100%' },
  pillBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: '#111834',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#1E293B',
  },
  pillMagenta: { backgroundColor: '#DB2777', borderColor: '#F472B6' },
  pillCyan: { backgroundColor: '#00E5FF', borderColor: '#A5F3FC' },
  pillText: { fontFamily: 'Fredoka-SemiBold', fontSize: 13.5, color: '#94A3B8' },
  scoreRow: { flexDirection: 'row', gap: 10, width: '100%' },
  scoreCard: {
    flex: 1,
    backgroundColor: '#111834',
    borderRadius: 16,
    paddingVertical: 10,
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#1E293B',
  },
  scoreTitle: { fontFamily: 'Nunito-ExtraBold', fontSize: 11.5, letterSpacing: 1 },
  scoreNum: { fontFamily: 'Fredoka-Bold', fontSize: 24, color: '#FFFFFF' },
  statusText: { fontFamily: 'Fredoka-Bold', fontSize: 16, color: '#E2E8F0', textAlign: 'center' },
  gridBox: {
    backgroundColor: '#0F172A',
    borderRadius: 22,
    borderWidth: 2.5,
    borderColor: '#334155',
    overflow: 'hidden',
    position: 'relative',
  },
  cellsWrap: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: {
    borderWidth: 1.2,
    borderColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hintText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12.5,
    color: '#94A3B8',
    textAlign: 'center',
    paddingHorizontal: 14,
  },
  resetBtn: {
    width: '100%',
    backgroundColor: '#FACC15',
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: 'center',
  },
  resetBtnText: { fontFamily: 'Fredoka-Bold', fontSize: 16, color: '#070B1A' },
});
