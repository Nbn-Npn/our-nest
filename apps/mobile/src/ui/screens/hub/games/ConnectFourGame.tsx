import React, { useEffect, useState } from 'react';
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { ModalScrollView } from '../../../components/ModalScrollView';

const ROWS = 6;
const COLS = 7;

type Disc = 0 | 1 | 2;
type WinResult = { winner: 1 | 2; cells: Array<[number, number]> } | null;

function createEmptyBoard(): Disc[][] {
  return Array.from({ length: ROWS }, () => Array<Disc>(COLS).fill(0));
}

function getDropRow(board: Disc[][], col: number): number {
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r][col] === 0) return r;
  }
  return -1;
}

function checkWinner(board: Disc[][]): WinResult {
  const dirs = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const p = board[r][c];
      if (p === 0) continue;
      for (const [dr, dc] of dirs) {
        const cells: Array<[number, number]> = [[r, c]];
        for (let k = 1; k < 4; k++) {
          const nr = r + dr * k;
          const nc = c + dc * k;
          if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS || board[nr][nc] !== p) break;
          cells.push([nr, nc]);
        }
        if (cells.length === 4) {
          return { winner: p as 1 | 2, cells };
        }
      }
    }
  }
  return null;
}

function pickBotColumn(board: Disc[][]): number {
  const validCols: number[] = [];
  for (let c = 0; c < COLS; c++) {
    if (getDropRow(board, c) !== -1) validCols.push(c);
  }
  if (validCols.length === 0) return -1;

  // 1. Immediate win for bot (2)
  for (const c of validCols) {
    const r = getDropRow(board, c);
    board[r][c] = 2;
    const w = checkWinner(board);
    board[r][c] = 0;
    if (w?.winner === 2) return c;
  }
  // 2. Immediate block against player (1)
  for (const c of validCols) {
    const r = getDropRow(board, c);
    board[r][c] = 1;
    const w = checkWinner(board);
    board[r][c] = 0;
    if (w?.winner === 1) return c;
  }
  // 3. Avoid giving opponent an immediate winning drop directly above
  const safeCols = validCols.filter((c) => {
    const r = getDropRow(board, c);
    if (r === 0) return true;
    board[r][c] = 2;
    board[r - 1][c] = 1;
    const w = checkWinner(board);
    board[r - 1][c] = 0;
    board[r][c] = 0;
    return w?.winner !== 1;
  });
  const pool = safeCols.length > 0 ? safeCols : validCols;
  // Prefer center columns
  pool.sort((a, b) => Math.abs(a - 3) - Math.abs(b - 3) + (Math.random() - 0.5) * 1.4);
  return pool[0];
}

interface ConnectFourGameProps {
  refreshTrigger?: number;
}

export const ConnectFourGame: React.FC<ConnectFourGameProps> = ({ refreshTrigger }) => {
  const { width } = useWindowDimensions();
  const boardWidth = Math.min(width - 32, 378);
  const cellSize = Math.floor((boardWidth - 20) / COLS);
  const discSize = cellSize - 8;

  const [vsBot, setVsBot] = useState(true);
  const [board, setBoard] = useState<Disc[][]>(createEmptyBoard);
  const [turn, setTurn] = useState<1 | 2>(1);
  const [win, setWin] = useState<WinResult>(null);
  const [isDraw, setIsDraw] = useState(false);
  const [history, setHistory] = useState<Array<{ r: number; c: number; p: 1 | 2 }>>([]);
  const [scores, setScores] = useState({ p1: 0, p2: 0 });

  const dropInCol = (col: number, actor: 1 | 2) => {
    if (win || isDraw) return;
    const row = getDropRow(board, col);
    if (row === -1) return;

    const next = board.map((r) => [...r]);
    next[row][col] = actor;
    const w = checkWinner(next);
    const full = next[0].every((cell) => cell !== 0);

    setBoard(next);
    setHistory((prev) => [...prev, { r: row, c: col, p: actor }]);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});

    if (w) {
      setWin(w);
      setScores((s) => ({
        p1: w.winner === 1 ? s.p1 + 1 : s.p1,
        p2: w.winner === 2 ? s.p2 + 1 : s.p2,
      }));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } else if (full) {
      setIsDraw(true);
    } else {
      setTurn(actor === 1 ? 2 : 1);
    }
  };

  useEffect(() => {
    if (!vsBot || turn !== 2 || win || isDraw) return;
    const timer = setTimeout(() => {
      const col = pickBotColumn(board.map((r) => [...r]));
      if (col !== -1) dropInCol(col, 2);
    }, 480);
    return () => clearTimeout(timer);
  }, [vsBot, turn, win, isDraw, board]);

  const handleReset = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setBoard(createEmptyBoard());
    setTurn(1);
    setWin(null);
    setIsDraw(false);
    setHistory([]);
  };

  const handleUndo = () => {
    if (history.length === 0 || win || isDraw) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const steps = vsBot && history.length >= 2 && turn === 1 ? 2 : 1;
    const nextHist = history.slice(0, history.length - steps);
    const nextBoard = createEmptyBoard();
    for (const h of nextHist) nextBoard[h.r][h.c] = h.p;
    setBoard(nextBoard);
    setHistory(nextHist);
    setTurn(nextHist.length % 2 === 0 ? 1 : 2);
  };

  const isWinningCell = (r: number, c: number) =>
    Boolean(win?.cells.some(([wr, wc]) => wr === r && wc === c));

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
          style={[styles.modeBtn, vsBot && styles.modeBtnActive]}
          onPress={() => {
            setVsBot(true);
            handleReset();
          }}
        >
          <Text style={[styles.modeText, vsBot && styles.modeTextActive]}>vs Smart Bot</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.modeBtn, !vsBot && styles.modeBtnActive]}
          onPress={() => {
            setVsBot(false);
            handleReset();
          }}
        >
          <Text style={[styles.modeText, !vsBot && styles.modeTextActive]}>2 Players</Text>
        </TouchableOpacity>
      </View>

      {/* Score Strip */}
      <View style={styles.scoreRow}>
        <View style={[styles.scoreCard, turn === 1 && !win && styles.activeBorderRed]}>
          <View style={[styles.miniDisc, { backgroundColor: '#EF4444' }]} />
          <Text style={styles.scoreLabel}>RED</Text>
          <Text style={styles.scoreVal}>{scores.p1}</Text>
        </View>
        <View style={[styles.scoreCard, turn === 2 && !win && styles.activeBorderYellow]}>
          <View style={[styles.miniDisc, { backgroundColor: '#FACC15' }]} />
          <Text style={styles.scoreLabel}>{vsBot ? 'BOT' : 'GOLD'}</Text>
          <Text style={styles.scoreVal}>{scores.p2}</Text>
        </View>
      </View>

      {/* Status Banner */}
      <View style={styles.statusBanner}>
        <Text style={styles.statusText}>
          {win
            ? `${win.winner === 1 ? 'RED' : vsBot ? 'BOT' : 'GOLD'} WINS — 4 IN A ROW!`
            : isDraw
            ? 'BOARD FULL — IT IS A DRAW!'
            : turn === 1
            ? 'Red Turn — Tap a column to drop'
            : vsBot
            ? 'Bot is thinking...'
            : 'Gold Turn — Tap a column to drop'}
        </Text>
      </View>

      {/* 7x6 Cobalt Board */}
      <View style={[styles.boardFrame, { width: cellSize * COLS + 20 }]}>
        {Array.from({ length: ROWS }).map((_, r) => (
          <View key={r} style={styles.boardRow}>
            {Array.from({ length: COLS }).map((__, c) => {
              const val = board[r][c];
              const winning = isWinningCell(r, c);
              const disabled = Boolean(win || isDraw || (vsBot && turn === 2));
              return (
                <TouchableOpacity
                  key={c}
                  style={[styles.cellSlot, { width: cellSize, height: cellSize }]}
                  onPress={() => dropInCol(c, turn)}
                  disabled={disabled}
                  activeOpacity={0.75}
                >
                  <View
                    style={[
                      styles.disc,
                      {
                        width: discSize,
                        height: discSize,
                        borderRadius: discSize / 2,
                      },
                      val === 0 && styles.discEmpty,
                      val === 1 && styles.discRed,
                      val === 2 && styles.discGold,
                      winning && styles.discWinning,
                    ]}
                  />
                </TouchableOpacity>
              );
            })}
          </View>
        ))}
      </View>

      {/* Actions */}
      <View style={styles.actionsRow}>
        <TouchableOpacity
          style={[styles.actionBtn, (history.length === 0 || win) && { opacity: 0.45 }]}
          onPress={handleUndo}
          disabled={history.length === 0 || Boolean(win)}
        >
          <Text style={styles.actionBtnText}>Undo</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.actionBtn, styles.playAgainBtn]} onPress={handleReset}>
          <Text style={[styles.actionBtnText, { color: '#0B1120' }]}>
            {win || isDraw ? 'Play Again' : 'Restart Board'}
          </Text>
        </TouchableOpacity>
      </View>
    </ModalScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0B1120' },
  content: { padding: 16, paddingBottom: 60, gap: 14, alignItems: 'center' },
  modeRow: { flexDirection: 'row', gap: 10, width: '100%' },
  modeBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  modeBtnActive: { backgroundColor: '#2563EB', borderColor: '#60A5FA' },
  modeText: { fontFamily: 'Fredoka-SemiBold', fontSize: 14, color: '#94A3B8' },
  modeTextActive: { color: '#FFFFFF' },
  scoreRow: { flexDirection: 'row', gap: 12, width: '100%' },
  scoreCard: {
    flex: 1,
    backgroundColor: '#1E293B',
    borderRadius: 16,
    paddingVertical: 10,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  activeBorderRed: { borderColor: '#EF4444' },
  activeBorderYellow: { borderColor: '#FACC15' },
  miniDisc: { width: 18, height: 18, borderRadius: 9 },
  scoreLabel: { fontFamily: 'Nunito-ExtraBold', fontSize: 13, color: '#E2E8F0', flex: 1, marginLeft: 8 },
  scoreVal: { fontFamily: 'Fredoka-Bold', fontSize: 22, color: '#FFFFFF' },
  statusBanner: {
    width: '100%',
    backgroundColor: 'rgba(37,99,235,0.22)',
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: 'rgba(96,165,250,0.4)',
    alignItems: 'center',
  },
  statusText: { fontFamily: 'Fredoka-SemiBold', fontSize: 14.5, color: '#DBEAFE' },
  boardFrame: {
    backgroundColor: '#1D4ED8',
    borderRadius: 22,
    padding: 10,
    borderWidth: 3.5,
    borderColor: '#60A5FA',
    shadowColor: '#2563EB',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.45,
    shadowRadius: 16,
    elevation: 8,
  },
  boardRow: { flexDirection: 'row', justifyContent: 'center' },
  cellSlot: { alignItems: 'center', justifyContent: 'center' },
  disc: {
    borderWidth: 2.5,
  },
  discEmpty: {
    backgroundColor: '#0B1120',
    borderColor: '#1E3A8A',
  },
  discRed: {
    backgroundColor: '#EF4444',
    borderColor: '#FCA5A5',
  },
  discGold: {
    backgroundColor: '#FACC15',
    borderColor: '#FEF9C3',
  },
  discWinning: {
    borderColor: '#FFFFFF',
    borderWidth: 4,
    shadowColor: '#FFFFFF',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.95,
    shadowRadius: 8,
    elevation: 8,
  },
  actionsRow: { flexDirection: 'row', gap: 10, width: '100%' },
  actionBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 14,
    backgroundColor: '#1E293B',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#334155',
  },
  playAgainBtn: {
    flex: 1.5,
    backgroundColor: '#FACC15',
    borderColor: '#FEF08A',
  },
  actionBtnText: { fontFamily: 'Fredoka-SemiBold', fontSize: 15, color: '#E2E8F0' },
});
