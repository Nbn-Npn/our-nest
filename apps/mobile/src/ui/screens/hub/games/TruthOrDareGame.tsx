import React, { useMemo, useRef, useState } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { ModalScrollView } from '../../../components/ModalScrollView';

type PromptKind = 'truth' | 'dare' | 'wildcard';
type Vibe = 'family' | 'chaos';

const PROMPTS: Record<Vibe, Record<PromptKind, string[]>> = {
  family: {
    truth: [
      'What is the funniest thing someone in this room has ever said?',
      'Which snack do you secretly hide from everyone else?',
      'What is the most embarrassing song you love singing out loud?',
      'If you could swap lives with one person here for a day, who and why?',
      'What is a silly childhood fear you still think about?',
      'What is your most useless hidden talent?',
      'If we got a mystery pet tomorrow, what would you name it?',
      'Which movie always makes you laugh no matter how many times you watch it?',
      'What is the weirdest food combination you actually enjoy?',
      'Who in this group would survive longest on a deserted island?',
    ],
    dare: [
      'Do your best slow-motion superhero landing right now!',
      'Talk like a movie trailer narrator for the next 2 rounds.',
      'Balance a pillow on your head and walk across the room.',
      'Sing the alphabet backwards as fast as you can.',
      'Freeze like a statue until the next player finishes their turn.',
      'Make everyone laugh in 15 seconds without touching anyone!',
      'Do 10 dramatic jumping jacks while shouting your favorite food.',
      'Speak in a pirate voice until your next turn.',
      'Let the group choose a silly pose for a 5-second photo freeze.',
      'Act out your favorite animal without making a single sound.',
    ],
    wildcard: [
      'GROUP VOTE: Point on 3 to the best cook here. Winner gets +1 point!',
      'SPEED ROUND: Name 5 red foods in 7 seconds to earn a bonus point!',
      'COMPLIMENT CHAIN: Say one awesome thing about the person on your right.',
      'ROCK PAPER SCISSORS: Challenge the leader for a tie-breaker point!',
      'EVERYBODY STANDS: Last person to touch something blue does a silly dance.',
      'TRIVIA FLASH: Spell "banana" backwards on the first try!',
    ],
  },
  chaos: {
    truth: [
      'What is the boldest lie you told to get out of a chore?',
      'Show the 5th photo in your camera roll (or explain why you cannot!).',
      'Who here takes the absolute longest to get ready?',
      'What is the cringiest message sitting in your phone right now?',
      'Rate your own driving or cooking from 1 to 10—be brutally honest!',
      'What is one app on your phone you are embarrassed to open in public?',
      'If you had to delete one contact from your phone right now, who sweats?',
      'What is the pettiest thing you have ever done to win a game?',
    ],
    dare: [
      'Do an Oscar acceptance speech thanking your left shoe for 20 seconds.',
      'Text the word "potato" to the last person in the group chat with no context.',
      'Dance with zero music for 15 seconds like you are on stage at a concert.',
      'Read your most recent note aloud in a dramatic opera voice.',
      'Try to lick your elbow for 10 straight seconds while everyone judges.',
      'Hold an intense staring contest with the player across from you—no blinking!',
      'Do your best impression of another player here until someone guesses who.',
      'Make up a 4-line rap about the last thing you ate.',
    ],
    wildcard: [
      'SWAP SCORES: Trade points with the player directly above or below you!',
      'CHAOS VOTE: Everyone closes eyes and points to the loudest laugher.',
      'DOUBLE OR NOTHING: Complete a Dare from the player on your left for +2 points!',
      'MIRROR TIME: Copy every move the leader makes for the next 30 seconds.',
      'DJ TAKEOVER: Hum a mystery song—first to guess earns +1 point with you!',
    ],
  },
};

interface PlayerScore {
  name: string;
  score: number;
}

interface TruthOrDareGameProps {
  memberNames?: string[];
  refreshTrigger?: number;
}

export const TruthOrDareGame: React.FC<TruthOrDareGameProps> = ({
  memberNames = [],
  refreshTrigger,
}) => {
  const initialPlayers = useMemo<PlayerScore[]>(() => {
    const uniq = Array.from(new Set(memberNames.map((n) => n.trim()).filter(Boolean)));
    const names = uniq.length >= 2 ? uniq.slice(0, 10) : ['Alex', 'Sam', 'Maya', 'Leo'];
    return names.map((name) => ({ name, score: 0 }));
  }, [memberNames]);

  const [players, setPlayers] = useState<PlayerScore[]>(initialPlayers);
  const [newPlayer, setNewPlayer] = useState('');
  const [vibe, setVibe] = useState<Vibe>('family');
  const [activePlayerIdx, setActivePlayerIdx] = useState<number>(0);
  const [isPicking, setIsPicking] = useState(false);
  const [card, setCard] = useState<{ kind: PromptKind; text: string } | null>(null);
  const [customPrompt, setCustomPrompt] = useState('');
  const [customDeck, setCustomDeck] = useState<string[]>([]);
  const pickTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const highScore = Math.max(...players.map((p) => p.score), 0);

  const handleAddPlayer = () => {
    const n = newPlayer.trim();
    if (!n || players.length >= 10) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setPlayers((prev) => [...prev, { name: n, score: 0 }]);
    setNewPlayer('');
  };

  const handleRemovePlayer = (idx: number) => {
    if (players.length <= 2) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setPlayers((prev) => prev.filter((_, i) => i !== idx));
    setActivePlayerIdx((curr) => Math.max(0, Math.min(curr, players.length - 2)));
  };

  const handleSpinPlayer = () => {
    if (isPicking || players.length < 2) return;
    setIsPicking(true);
    setCard(null);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    let steps = 0;
    const totalSteps = 12 + Math.floor(Math.random() * 6);
    if (pickTimerRef.current) clearInterval(pickTimerRef.current);
    pickTimerRef.current = setInterval(() => {
      steps++;
      setActivePlayerIdx((prev) => (prev + 1) % players.length);
      Haptics.selectionAsync().catch(() => {});
      if (steps >= totalSteps && pickTimerRef.current) {
        clearInterval(pickTimerRef.current);
        pickTimerRef.current = null;
        setIsPicking(false);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      }
    }, 95);
  };

  const drawCard = (kind: PromptKind) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    const pool = [...PROMPTS[vibe][kind], ...(kind === 'dare' ? customDeck : [])];
    const picked = pool[Math.floor(Math.random() * pool.length)];
    setCard({ kind, text: picked });
  };

  const handleScore = (delta: number) => {
    Haptics.notificationAsync(
      delta > 0 ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning
    ).catch(() => {});
    setPlayers((prev) =>
      prev.map((p, i) => (i === activePlayerIdx ? { ...p, score: p.score + delta } : p))
    );
    setCard(null);
    setActivePlayerIdx((prev) => (prev + 1) % players.length);
  };

  const handleAddCustomDare = () => {
    const t = customPrompt.trim();
    if (!t) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setCustomDeck((prev) => [t, ...prev]);
    setCard({ kind: 'dare', text: t });
    setCustomPrompt('');
  };

  const activePlayer = players[activePlayerIdx] || players[0];
  const cardColors: Record<PromptKind, { bg: string; border: string; label: string }> = {
    truth: { bg: '#083344', border: '#06B6D4', label: 'TRUTH' },
    dare: { bg: '#4C0519', border: '#F43F5E', label: 'DARE' },
    wildcard: { bg: '#451A03', border: '#F59E0B', label: 'WILDCARD' },
  };

  return (
    <ModalScrollView
      refreshTrigger={refreshTrigger}
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* Vibe Switch */}
      <View style={styles.vibeRow}>
        <TouchableOpacity
          style={[styles.vibeBtn, vibe === 'family' && styles.vibeBtnFamily]}
          onPress={() => setVibe('family')}
        >
          <Text style={[styles.vibeText, vibe === 'family' && { color: '#082F49' }]}>
            Family Fun
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.vibeBtn, vibe === 'chaos' && styles.vibeBtnChaos]}
          onPress={() => setVibe('chaos')}
        >
          <Text style={[styles.vibeText, vibe === 'chaos' && { color: '#FFFFFF' }]}>
            Party Chaos
          </Text>
        </TouchableOpacity>
      </View>

      {/* Active Player Spotlight */}
      <View style={styles.spotlightCard}>
        <Text style={styles.eyebrow}>{isPicking ? 'PICKING NEXT PLAYER...' : "IT'S YOUR TURN"}</Text>
        <Text style={styles.activeName}>{activePlayer?.name}</Text>
        <TouchableOpacity
          style={styles.spinPlayerBtn}
          onPress={handleSpinPlayer}
          disabled={isPicking}
          activeOpacity={0.85}
        >
          <Text style={styles.spinPlayerText}>
            {isPicking ? 'Spinning...' : 'Randomize Player'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Flip Card Display */}
      {card ? (
        <View
          style={[
            styles.challengeCard,
            { backgroundColor: cardColors[card.kind].bg, borderColor: cardColors[card.kind].border },
          ]}
        >
          <View
            style={[
              styles.kindBadge,
              { backgroundColor: cardColors[card.kind].border },
            ]}
          >
            <Text style={styles.kindBadgeText}>{cardColors[card.kind].label}</Text>
          </View>
          <Text style={styles.challengeText}>{card.text}</Text>
          <View style={styles.judgeRow}>
            <TouchableOpacity style={styles.passBtn} onPress={() => handleScore(0)}>
              <Text style={styles.passBtnText}>Skipped (0)</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.doneBtn} onPress={() => handleScore(1)}>
              <Text style={styles.doneBtnText}>Completed (+1 pt)</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <View style={styles.choiceGrid}>
          <TouchableOpacity
            style={[styles.bigChoiceBtn, { backgroundColor: '#06B6D4', borderColor: '#67E8F9' }]}
            onPress={() => drawCard('truth')}
            activeOpacity={0.85}
          >
            <Text style={styles.bigChoiceTitle}>TRUTH</Text>
            <Text style={styles.bigChoiceSub}>Spill the tea</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.bigChoiceBtn, { backgroundColor: '#F43F5E', borderColor: '#FDA4AF' }]}
            onPress={() => drawCard('dare')}
            activeOpacity={0.85}
          >
            <Text style={styles.bigChoiceTitle}>DARE</Text>
            <Text style={styles.bigChoiceSub}>Go bold!</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.bigChoiceBtn, { backgroundColor: '#F59E0B', borderColor: '#FDE68A', width: '100%' }]}
            onPress={() => drawCard('wildcard')}
            activeOpacity={0.85}
          >
            <Text style={[styles.bigChoiceTitle, { color: '#451A03' }]}>WILDCARD</Text>
            <Text style={[styles.bigChoiceSub, { color: '#78350F' }]}>
              Group vote, speed round, or chaos twist
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Scoreboard & Roster */}
      <View style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>Scoreboard &amp; Players</Text>
        <View style={styles.rosterList}>
          {players.map((p, idx) => {
            const isCurrent = idx === activePlayerIdx;
            const isLeader = highScore > 0 && p.score === highScore;
            return (
              <TouchableOpacity
                key={`${idx}-${p.name}`}
                style={[styles.playerRow, isCurrent && styles.playerRowActive]}
                onPress={() => setActivePlayerIdx(idx)}
                activeOpacity={0.8}
              >
                <View style={styles.playerLeft}>
                  <Text style={[styles.playerName, isCurrent && { color: '#FDE047' }]}>
                    {p.name} {isLeader ? '★' : ''}
                  </Text>
                  {isCurrent && <Text style={styles.turnTag}>TURN</Text>}
                </View>
                <View style={styles.playerRight}>
                  <Text style={styles.scoreNum}>{p.score} pts</Text>
                  {players.length > 2 && (
                    <TouchableOpacity onPress={() => handleRemovePlayer(idx)}>
                      <Text style={styles.removeTxt}>×</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={styles.inputRow}>
          <TextInput
            style={styles.input}
            placeholder="Add player name..."
            placeholderTextColor="#9CA3AF"
            value={newPlayer}
            onChangeText={setNewPlayer}
            onSubmitEditing={handleAddPlayer}
          />
          <TouchableOpacity style={styles.addBtn} onPress={handleAddPlayer}>
            <Text style={styles.addBtnText}>+ Join</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Custom Prompt Adder */}
      <View style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>Write a Custom Dare</Text>
        <View style={styles.inputRow}>
          <TextInput
            style={styles.input}
            placeholder="e.g. Sing happy birthday in opera style"
            placeholderTextColor="#9CA3AF"
            value={customPrompt}
            onChangeText={setCustomPrompt}
            onSubmitEditing={handleAddCustomDare}
          />
          <TouchableOpacity
            style={[styles.addBtn, { backgroundColor: '#F43F5E' }]}
            onPress={handleAddCustomDare}
          >
            <Text style={[styles.addBtnText, { color: '#FFFFFF' }]}>Play</Text>
          </TouchableOpacity>
        </View>
      </View>
    </ModalScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#1A0E2E' },
  content: { padding: 16, paddingBottom: 60, gap: 14 },
  vibeRow: { flexDirection: 'row', gap: 10 },
  vibeBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  vibeBtnFamily: { backgroundColor: '#38BDF8', borderColor: '#BAE6FD' },
  vibeBtnChaos: { backgroundColor: '#E11D48', borderColor: '#FDA4AF' },
  vibeText: { fontFamily: 'Fredoka-SemiBold', fontSize: 14.5, color: '#E2E8F0' },
  spotlightCard: {
    backgroundColor: '#2A164B',
    borderRadius: 24,
    padding: 20,
    alignItems: 'center',
    gap: 8,
    borderWidth: 2,
    borderColor: '#A855F7',
  },
  eyebrow: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 11,
    letterSpacing: 1.8,
    color: '#D8B4FE',
  },
  activeName: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 32,
    color: '#FDE047',
  },
  spinPlayerBtn: {
    backgroundColor: 'rgba(168,85,247,0.28)',
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#C084FC',
    marginTop: 4,
  },
  spinPlayerText: { fontFamily: 'Nunito-ExtraBold', fontSize: 13, color: '#F3E8FF' },
  choiceGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 10,
  },
  bigChoiceBtn: {
    width: '48.2%',
    borderRadius: 22,
    paddingVertical: 24,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2.5,
    gap: 4,
  },
  bigChoiceTitle: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 23,
    color: '#FFFFFF',
    letterSpacing: 1,
  },
  bigChoiceSub: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12.5,
    color: 'rgba(255,255,255,0.9)',
    textAlign: 'center',
  },
  challengeCard: {
    borderRadius: 24,
    padding: 22,
    borderWidth: 3,
    alignItems: 'center',
    gap: 16,
  },
  kindBadge: {
    paddingHorizontal: 16,
    paddingVertical: 5,
    borderRadius: 12,
  },
  kindBadgeText: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 13,
    color: '#0F172A',
    letterSpacing: 1.4,
  },
  challengeText: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 21,
    lineHeight: 29,
    color: '#FFFFFF',
    textAlign: 'center',
  },
  judgeRow: { flexDirection: 'row', gap: 10, width: '100%' },
  passBtn: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.12)',
    paddingVertical: 13,
    borderRadius: 14,
    alignItems: 'center',
  },
  passBtnText: { fontFamily: 'Fredoka-SemiBold', fontSize: 14.5, color: '#E2E8F0' },
  doneBtn: {
    flex: 1.3,
    backgroundColor: '#10B981',
    paddingVertical: 13,
    borderRadius: 14,
    alignItems: 'center',
  },
  doneBtnText: { fontFamily: 'Fredoka-Bold', fontSize: 15, color: '#022C22' },
  sectionCard: {
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 20,
    padding: 15,
    gap: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  sectionTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 16, color: '#FFFFFF' },
  rosterList: { gap: 7 },
  playerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#241340',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  playerRowActive: {
    borderColor: '#FDE047',
    backgroundColor: '#311A57',
  },
  playerLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  playerName: { fontFamily: 'Fredoka-SemiBold', fontSize: 15, color: '#FFFFFF' },
  turnTag: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 9.5,
    color: '#1E0A3C',
    backgroundColor: '#FDE047',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  playerRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  scoreNum: { fontFamily: 'Nunito-ExtraBold', fontSize: 13.5, color: '#67E8F9' },
  removeTxt: { fontFamily: 'Nunito-ExtraBold', fontSize: 18, color: '#FDA4AF', paddingHorizontal: 4 },
  inputRow: { flexDirection: 'row', gap: 8 },
  input: {
    flex: 1,
    backgroundColor: '#241340',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: '#FFFFFF',
    fontFamily: 'Nunito-Bold',
    fontSize: 13.5,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
  },
  addBtn: {
    backgroundColor: '#06B6D4',
    borderRadius: 14,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  addBtnText: { fontFamily: 'Fredoka-SemiBold', fontSize: 14, color: '#082F49' },
});
