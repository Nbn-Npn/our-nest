import React, { useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import Svg, { Circle, G, Path, Polygon, Text as SvgText } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { ModalScrollView } from '../../../components/ModalScrollView';

const SLICE_COLORS = [
  '#FF4D8D', // Hot Berry
  '#7C3AED', // Electric Violet
  '#06B6D4', // Neon Cyan
  '#F59E0B', // Carnival Gold
  '#10B981', // Emerald Mint
  '#F97316', // Tangerine
  '#3B82F6', // Arcade Blue
  '#EC4899', // Bubblegum
  '#84CC16', // Lime Zest
  '#A855F7', // Grape Pop
  '#EF4444', // Ruby
  '#14B8A6', // Teal
];

const DEFAULT_DINNER = ['Pizza', 'Tacos', 'Sushi', 'Burgers', 'Pasta', 'Ramen'];
const DEFAULT_MOVIES = ['Comedy', 'Action', 'Animated', 'Sci-Fi', 'Mystery', 'Musical'];
const DEFAULT_CHORES = ['Dishes', 'Vacuum', 'Trash', 'Laundry', 'Cook', 'Free Pass!'];

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeSlice(cx: number, cy: number, r: number, startAngle: number, endAngle: number) {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArc = endAngle - startAngle <= 180 ? '0' : '1';
  return `M ${cx} ${cy} L ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 0 ${end.x} ${end.y} Z`;
}

interface SpinWheelGameProps {
  memberNames?: string[];
  refreshTrigger?: number;
}

export const SpinWheelGame: React.FC<SpinWheelGameProps> = ({
  memberNames = [],
  refreshTrigger,
}) => {
  const { width } = useWindowDimensions();
  const wheelSize = Math.min(Math.max(width - 48, 250), 330);
  const cx = wheelSize / 2;
  const cy = wheelSize / 2;
  const outerR = wheelSize / 2 - 4;
  const wheelR = outerR - 18;

  const cleanFamily = useMemo(() => {
    const uniq = Array.from(new Set(memberNames.map((n) => n.trim()).filter(Boolean)));
    return uniq.length >= 2 ? uniq.slice(0, 12) : ['Mom', 'Dad', 'Alex', 'Sam'];
  }, [memberNames]);

  const [entries, setEntries] = useState<string[]>(cleanFamily);
  const [newEntry, setNewEntry] = useState('');
  const [isSpinning, setIsSpinning] = useState(false);
  const [winner, setWinner] = useState<string | null>(null);
  const [winnerColor, setWinnerColor] = useState<string>('#FACC15');
  const [history, setHistory] = useState<string[]>([]);
  const [activePreset, setActivePreset] = useState<string>('Family');

  const spinAnim = useRef(new Animated.Value(0)).current;
  const currentDegRef = useRef(0);
  const tickTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const sliceAngle = 360 / Math.max(entries.length, 1);

  const spinInterpolate = spinAnim.interpolate({
    inputRange: [0, 360],
    outputRange: ['0deg', '360deg'],
  });

  const applyPreset = (label: string, list: string[]) => {
    if (isSpinning) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setEntries(list);
    setActivePreset(label);
    setWinner(null);
  };

  const handleAddEntry = () => {
    const txt = newEntry.trim();
    if (!txt || isSpinning || entries.length >= 12) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setEntries((prev) => [...prev, txt]);
    setNewEntry('');
    setActivePreset('Custom');
    setWinner(null);
  };

  const handleRemoveEntry = (idx: number) => {
    if (isSpinning || entries.length <= 2) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setEntries((prev) => prev.filter((_, i) => i !== idx));
    setActivePreset('Custom');
    setWinner(null);
  };

  const handleShuffle = () => {
    if (isSpinning) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setEntries((prev) => {
      const copy = [...prev];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    });
    setWinner(null);
  };

  const handleSpin = () => {
    if (isSpinning || entries.length < 2) return;
    setIsSpinning(true);
    setWinner(null);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);

    // 5 to 7 full rotations + random target offset
    const extraSpins = (5 + Math.floor(Math.random() * 3)) * 360;
    const randomOffset = Math.random() * 360;
    const targetDeg = currentDegRef.current + extraSpins + randomOffset;

    // Gentle haptic ticks that slow down during spin
    let tickCount = 0;
    if (tickTimerRef.current) clearInterval(tickTimerRef.current);
    tickTimerRef.current = setInterval(() => {
      tickCount++;
      if (tickCount < 16) {
        Haptics.selectionAsync().catch(() => {});
      } else if (tickCount % 3 === 0 && tickCount < 32) {
        Haptics.selectionAsync().catch(() => {});
      }
    }, 115);

    Animated.timing(spinAnim, {
      toValue: targetDeg,
      duration: 4100,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (tickTimerRef.current) {
        clearInterval(tickTimerRef.current);
        tickTimerRef.current = null;
      }
      if (!finished) return;
      currentDegRef.current = targetDeg;

      // Exact math: wheel rotates clockwise by `normalized`, so angle under 12 o'clock pointer is (360 - normalized) % 360
      const normalized = ((targetDeg % 360) + 360) % 360;
      const pointerAngle = (360 - normalized) % 360;
      const winIndex = Math.floor(pointerAngle / sliceAngle) % entries.length;
      const picked = entries[winIndex];
      const color = SLICE_COLORS[winIndex % SLICE_COLORS.length];

      setWinner(picked);
      setWinnerColor(color);
      setHistory((prev) => [picked, ...prev].slice(0, 6));
      setIsSpinning(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    });
  };

  const handleEliminateWinner = () => {
    if (!winner || entries.length <= 2) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setEntries((prev) => {
      const idx = prev.indexOf(winner);
      if (idx === -1) return prev;
      return prev.filter((_, i) => i !== idx);
    });
    setWinner(null);
  };

  const bulbs = useMemo(() => {
    const count = 18;
    const arr = [];
    for (let i = 0; i < count; i++) {
      const pt = polarToCartesian(cx, cy, outerR - 9, (i * 360) / count);
      arr.push({ x: pt.x, y: pt.y, alt: i % 2 === 0 });
    }
    return arr;
  }, [cx, cy, outerR]);

  return (
    <ModalScrollView
      refreshTrigger={refreshTrigger}
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* Preset Strip */}
      <View style={styles.presetRow}>
        {[
          { id: 'Family', list: cleanFamily },
          { id: 'Dinner', list: DEFAULT_DINNER },
          { id: 'Movies', list: DEFAULT_MOVIES },
          { id: 'Chores', list: DEFAULT_CHORES },
        ].map((p) => {
          const active = activePreset === p.id;
          return (
            <TouchableOpacity
              key={p.id}
              style={[styles.presetBtn, active && styles.presetBtnActive]}
              onPress={() => applyPreset(p.id, p.list)}
              activeOpacity={0.8}
            >
              <Text style={[styles.presetText, active && styles.presetTextActive]}>{p.id}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Wheel Stage */}
      <View style={styles.wheelStage}>
        {/* 12 o'clock Golden-Crimson Pointer */}
        <View style={styles.pointerWrap} pointerEvents="none">
          <Svg width={38} height={34} viewBox="0 0 38 34">
            <Polygon
              points="19,32 4,4 34,4"
              fill="#FF2E63"
              stroke="#FACC15"
              strokeWidth={3.5}
              strokeLinejoin="round"
            />
            <Circle cx={19} cy={10} r={4} fill="#FEF08A" />
          </Svg>
        </View>

        {/* Outer Carnival Rim (Static Bulbs) */}
        <View style={{ width: wheelSize, height: wheelSize, alignItems: 'center', justifyContent: 'center' }}>
          <Svg
            width={wheelSize}
            height={wheelSize}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          >
            <Circle cx={cx} cy={cy} r={outerR} fill="#2E1065" stroke="#FACC15" strokeWidth={5} />
            {bulbs.map((b, i) => (
              <Circle
                key={i}
                cx={b.x}
                cy={b.y}
                r={b.alt ? 4.2 : 3.2}
                fill={b.alt ? '#FEF08A' : '#F472B6'}
              />
            ))}
          </Svg>

          {/* Rotating Slices SVG */}
          <Animated.View
            style={{
              width: wheelSize,
              height: wheelSize,
              transform: [{ rotate: spinInterpolate }],
            }}
          >
            <Svg width={wheelSize} height={wheelSize}>
              {entries.map((label, idx) => {
                const startA = idx * sliceAngle;
                const endA = startA + sliceAngle;
                const midA = startA + sliceAngle / 2;
                const fill = SLICE_COLORS[idx % SLICE_COLORS.length];
                const textPt = polarToCartesian(cx, cy, wheelR * 0.64, midA);
                const shortLabel = label.length > 10 ? `${label.slice(0, 9)}…` : label;
                const rot = midA - 90;
                return (
                  <G key={`${idx}-${label}`}>
                    <Path
                      d={describeSlice(cx, cy, wheelR, startA, endA)}
                      fill={fill}
                      stroke="#1E0A3C"
                      strokeWidth={2}
                    />
                    <SvgText
                      x={textPt.x}
                      y={textPt.y + 4}
                      fill="#FFFFFF"
                      fontSize={entries.length > 8 ? 10.5 : 12.5}
                      fontWeight="800"
                      textAnchor="middle"
                      rotation={rot}
                      origin={`${textPt.x}, ${textPt.y}`}
                    >
                      {shortLabel}
                    </SvgText>
                  </G>
                );
              })}
            </Svg>
          </Animated.View>

          {/* Center SPIN Hub Button */}
          <TouchableOpacity
            style={[styles.centerHub, isSpinning && styles.centerHubSpinning]}
            onPress={handleSpin}
            disabled={isSpinning}
            activeOpacity={0.85}
          >
            <Text style={styles.centerHubText}>{isSpinning ? '•••' : 'SPIN'}</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Winner Spotlight Card */}
      {winner && (
        <View style={[styles.winnerCard, { borderColor: winnerColor }]}>
          <Text style={styles.winnerEyebrow}>THE WHEEL CHOSE</Text>
          <Text style={[styles.winnerName, { color: winnerColor }]}>{winner}</Text>
          <View style={styles.winnerActions}>
            <TouchableOpacity style={styles.winnerPrimaryBtn} onPress={handleSpin} activeOpacity={0.85}>
              <Text style={styles.winnerPrimaryText}>Spin Again</Text>
            </TouchableOpacity>
            {entries.length > 2 && (
              <TouchableOpacity
                style={styles.winnerSecondaryBtn}
                onPress={handleEliminateWinner}
                activeOpacity={0.85}
              >
                <Text style={styles.winnerSecondaryText}>Remove Winner</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      )}

      {/* Big CTA Spin Button */}
      {!winner && (
        <TouchableOpacity
          style={[styles.bigSpinBtn, isSpinning && { opacity: 0.65 }]}
          onPress={handleSpin}
          disabled={isSpinning}
          activeOpacity={0.85}
        >
          <Text style={styles.bigSpinBtnText}>
            {isSpinning ? 'Spinning...' : 'SPIN THE WHEEL'}
          </Text>
        </TouchableOpacity>
      )}

      {/* Custom Input Editor */}
      <View style={styles.editorCard}>
        <View style={styles.editorHeaderRow}>
          <Text style={styles.editorTitle}>Choices ({entries.length}/12)</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TouchableOpacity style={styles.miniToolBtn} onPress={handleShuffle}>
              <Text style={styles.miniToolText}>Shuffle</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.miniToolBtn}
              onPress={() => {
                if (isSpinning) return;
                setEntries(['Choice 1', 'Choice 2']);
                setActivePreset('Custom');
                setWinner(null);
              }}
            >
              <Text style={styles.miniToolText}>Reset</Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.inputRow}>
          <TextInput
            style={styles.input}
            placeholder="Add name, food, dare, movie..."
            placeholderTextColor="#9CA3AF"
            value={newEntry}
            onChangeText={setNewEntry}
            onSubmitEditing={handleAddEntry}
            returnKeyType="done"
            maxLength={24}
          />
          <TouchableOpacity
            style={[styles.addBtn, (!newEntry.trim() || entries.length >= 12) && { opacity: 0.45 }]}
            onPress={handleAddEntry}
            disabled={!newEntry.trim() || entries.length >= 12}
          >
            <Text style={styles.addBtnText}>+ Add</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.chipsWrap}>
          {entries.map((item, idx) => (
            <View
              key={`${idx}-${item}`}
              style={[
                styles.entryChip,
                { borderColor: SLICE_COLORS[idx % SLICE_COLORS.length] },
              ]}
            >
              <View
                style={[
                  styles.colorDot,
                  { backgroundColor: SLICE_COLORS[idx % SLICE_COLORS.length] },
                ]}
              />
              <Text style={styles.entryChipText}>{item}</Text>
              {entries.length > 2 && (
                <TouchableOpacity
                  onPress={() => handleRemoveEntry(idx)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Text style={styles.entryRemove}>×</Text>
                </TouchableOpacity>
              )}
            </View>
          ))}
        </View>
      </View>

      {/* Recent Spin History */}
      {history.length > 0 && (
        <View style={styles.historyCard}>
          <Text style={styles.historyTitle}>Recent Winners</Text>
          <View style={styles.chipsWrap}>
            {history.map((h, i) => (
              <View key={`${i}-${h}`} style={styles.historyPill}>
                <Text style={styles.historyText}>
                  #{i + 1} {h}
                </Text>
              </View>
            ))}
          </View>
        </View>
      )}
    </ModalScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#13092B' },
  content: { padding: 16, paddingBottom: 60, gap: 14, alignItems: 'center' },
  presetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'center',
    width: '100%',
  },
  presetBtn: {
    paddingHorizontal: 15,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.16)',
  },
  presetBtnActive: {
    backgroundColor: '#FACC15',
    borderColor: '#FEF08A',
  },
  presetText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 12.5,
    color: '#E9D5FF',
  },
  presetTextActive: {
    color: '#1E0A3C',
  },
  wheelStage: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 18,
    paddingBottom: 6,
  },
  pointerWrap: {
    position: 'absolute',
    top: -2,
    zIndex: 20,
  },
  centerHub: {
    position: 'absolute',
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#FACC15',
    borderWidth: 5,
    borderColor: '#1E0A3C',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#FACC15',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.7,
    shadowRadius: 12,
    elevation: 8,
  },
  centerHubSpinning: {
    backgroundColor: '#EC4899',
  },
  centerHubText: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 16,
    color: '#1E0A3C',
    letterSpacing: 1,
  },
  winnerCard: {
    width: '100%',
    backgroundColor: '#1F1147',
    borderRadius: 22,
    padding: 18,
    alignItems: 'center',
    borderWidth: 2.5,
    gap: 8,
  },
  winnerEyebrow: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 11,
    letterSpacing: 2,
    color: '#C4B5FD',
  },
  winnerName: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 30,
    textAlign: 'center',
  },
  winnerActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
    width: '100%',
  },
  winnerPrimaryBtn: {
    flex: 1,
    backgroundColor: '#FACC15',
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: 'center',
  },
  winnerPrimaryText: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 15,
    color: '#1E0A3C',
  },
  winnerSecondaryBtn: {
    flex: 1,
    backgroundColor: 'rgba(244,63,94,0.2)',
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#F43F5E',
  },
  winnerSecondaryText: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 14.5,
    color: '#FDA4AF',
  },
  bigSpinBtn: {
    width: '100%',
    backgroundColor: '#FF4D8D',
    borderRadius: 18,
    paddingVertical: 15,
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#F9A8D4',
    shadowColor: '#FF4D8D',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.45,
    shadowRadius: 12,
    elevation: 6,
  },
  bigSpinBtnText: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 18,
    color: '#FFFFFF',
    letterSpacing: 1.2,
  },
  editorCard: {
    width: '100%',
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderRadius: 20,
    padding: 15,
    gap: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  editorHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  editorTitle: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 16,
    color: '#FFFFFF',
  },
  miniToolBtn: {
    backgroundColor: 'rgba(255,255,255,0.12)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
  },
  miniToolText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 11.5,
    color: '#E9D5FF',
  },
  inputRow: { flexDirection: 'row', gap: 8 },
  input: {
    flex: 1,
    backgroundColor: '#24144F',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: '#FFFFFF',
    fontFamily: 'Nunito-Bold',
    fontSize: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  addBtn: {
    backgroundColor: '#06B6D4',
    borderRadius: 14,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  addBtnText: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 14.5,
    color: '#082F49',
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  entryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#24144F',
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 14,
    borderWidth: 1.5,
  },
  colorDot: { width: 9, height: 9, borderRadius: 4.5 },
  entryChipText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 13,
    color: '#FFFFFF',
  },
  entryRemove: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 16,
    color: '#FCA5A5',
    marginLeft: 2,
    lineHeight: 16,
  },
  historyCard: {
    width: '100%',
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 18,
    padding: 14,
    gap: 8,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  historyTitle: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 14,
    color: '#FDE047',
  },
  historyPill: {
    backgroundColor: 'rgba(250,204,21,0.15)',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: 'rgba(250,204,21,0.35)',
  },
  historyText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12,
    color: '#FEF08A',
  },
});
