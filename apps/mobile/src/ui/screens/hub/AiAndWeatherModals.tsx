import React, { useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Switch,
  Platform,
  StatusBar,
  ActivityIndicator,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { useGuardian } from '../../../context/GuardianContext';
import { ApiService } from '../../../core/api';
import { FamilyHubService } from '../../../core/FamilyHubService';
import { useAppDialog } from '../../components/AppDialog';

/* ============================================================================
 * 1. AI FAMILY HUB ASSISTANT (CHAT + FLYER/RECEIPT PARSER + PULSE/GROCERIES)
 * ==========================================================================*/
const SAMPLE_FLYER = 'Soccer Practice for Maya on 2026-12-23 at 4:30 PM at City Field\nScience Fair Project due 2026-12-24 at 9:00 AM';
const SAMPLE_RECEIPT = 'Whole Foods Groceries $68.40\nShell Gas Station $42.00\nPharmacy Vitamins $18.50';

interface ChatMsg {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  time: string;
}

function parseTextLocally(text: string): Array<{ target: string; item: any; summary: string }> {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const suggestions: Array<{ target: string; item: any; summary: string }> = [];

  lines.forEach((line) => {
    const moneyMatch = line.match(/\$\s*(\d+(?:\.\d{1,2})?)/);
    if (moneyMatch) {
      const amount = parseFloat(moneyMatch[1]);
      const title = line.replace(moneyMatch[0], '').trim() || 'Scanned Expense';
      const category = /gas|fuel|uber|shell/i.test(line)
        ? 'Transport'
        : /food|grocer|milk|market|pizza|whole foods/i.test(line)
        ? 'Food'
        : /pharm|med|doctor|vitamin/i.test(line)
        ? 'Health'
        : 'Household';
      suggestions.push({
        target: 'budget',
        summary: `Budget: ${title} ($${amount.toFixed(2)} · ${category})`,
        item: { title, amount, type: 'expense', category, date: new Date().toISOString().split('T')[0] },
      });
      return;
    }

    const timeMatch = line.match(/(\d{1,2}:\d{2}\s*(?:AM|PM)?)/i);
    const dateMatch = line.match(/(\d{4}-\d{2}-\d{2})/);
    const member = /maya/i.test(line) ? 'Maya' : /sam/i.test(line) ? 'Sam' : /sarah/i.test(line) ? 'Sarah' : 'All Family';
    if (timeMatch || dateMatch) {
      suggestions.push({
        target: 'calendar',
        summary: `Calendar: ${line.slice(0, 48)} (${member})`,
        item: {
          title: line.slice(0, 56),
          date: dateMatch ? dateMatch[1] : new Date().toISOString().split('T')[0],
          time: timeMatch ? timeMatch[1].toUpperCase() : '4:00 PM',
          memberName: member,
          color: '#2F5FD0',
        },
      });
      return;
    }

    suggestions.push({
      target: 'task',
      summary: `Task: ${line.slice(0, 50)} → ${member}`,
      item: { title: line.slice(0, 72), assignedTo: member, dueTime: 'Today', priority: 'normal' },
    });
  });

  return suggestions;
}

const QUICK_PROMPTS = [
  'Where is everyone?',
  'Weather forecast?',
  "Today's dinner?",
  'Budget left?',
  'Pending tasks?',
  "Today's schedule?",
];

export const AiAssistantModal: React.FC<{ visible: boolean; onClose: () => void }> = ({
  visible,
  onClose,
}) => {
  const {
    circleId,
    familyPulse,
    refreshFamilyPulse,
    userProfile,
    members,
    liveWeather,
    hazards,
    safetyTimers,
    elderlyCheckIns,
  } = useGuardian();
  const { showDialog } = useAppDialog();
  const chatScrollRef = useRef<ScrollView | null>(null);

  const [activeTab, setActiveTab] = useState<'chat' | 'scan' | 'pulse'>('chat');
  const [chatInput, setChatInput] = useState('');
  const [chatMessages, setChatMessages] = useState<ChatMsg[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: `Hi ${userProfile.name}! I'm your OUR NEST Assistant. Ask me where everyone is, today's weather, dinner plan, budget remaining, pending tasks, or switch to Scan to import a school flyer or receipt.`,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);

  const [rawText, setRawText] = useState('');
  const [suggestions, setSuggestions] = useState<Array<{ target: string; item: any; summary: string }>>([]);
  const [isParsing, setIsParsing] = useState(false);

  if (!visible) return null;

  const answerQuery = async (question: string): Promise<string> => {
    const q = question.toLowerCase();
    const hub = await FamilyHubService.getInstance().getHubData(circleId).catch(() => null);

    if (/where|location|everyone|find|member|who is/i.test(q)) {
      if (members.length === 0) return 'No other members are currently in your circle.';
      const lines = members.map((m) => {
        const batt = m.last_location?.battery_percentage;
        const loc = m.status_text || m.location_name || 'Active';
        return `• ${m.name}: ${loc}${batt !== undefined ? ` (${batt}% batt)` : ''}`;
      });
      return `Here's where everyone is right now:\n${lines.join('\n')}`;
    }

    if (/weather|rain|temp|forecast|storm/i.test(q)) {
      if (!liveWeather) return 'Weather is still syncing — open Weather & Radar to refresh live Open-Meteo conditions.';
      const todayDaily = liveWeather.daily?.[0];
      const range = todayDaily ? ` (High ${todayDaily.maxC}° / Low ${todayDaily.minC}°, ${todayDaily.precipProb}% rain chance)` : '';
      return `${liveWeather.emoji} Currently ${liveWeather.temperatureC}°C & ${liveWeather.condition}${range}.\nFeels like ${liveWeather.feelsLikeC}°C · Wind ${liveWeather.windKmh} km/h · Humidity ${liveWeather.humidityPct}%.${liveWeather.severeAlert ? `\n⚠️ ${liveWeather.severeAlert}` : ''}`;
    }

    if (/dinner|meal|lunch|breakfast|eat|cook/i.test(q)) {
      const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date().getDay()];
      const plan = hub?.meals?.[weekday];
      if (!plan) return `No meal plan set for ${weekday} yet. Open Meals to add one!`;
      return `🍽️ ${weekday} Meal Plan:\n• Breakfast: ${plan.breakfast || '—'}\n• Lunch: ${plan.lunch || '—'}\n• Dinner: ${plan.dinner || '—'}`;
    }

    if (/budget|spend|spent|money|expense|limit/i.test(q)) {
      if (!hub) return 'Budget data unavailable right now.';
      const spent = hub.budget.transactions.filter((t) => t.type === 'expense').reduce((a, b) => a + b.amount, 0);
      const income = hub.budget.transactions.filter((t) => t.type === 'income').reduce((a, b) => a + b.amount, 0);
      const rem = Math.max(0, hub.budget.monthlyLimit + income - spent);
      return `💵 Budget Snapshot:\n• Monthly Limit: $${hub.budget.monthlyLimit.toFixed(0)}\n• Spent: $${spent.toFixed(2)}\n• Extra Income: $${income.toFixed(2)}\n• Remaining: $${rem.toFixed(2)}`;
    }

    if (/task|chore|todo|remind/i.test(q)) {
      const open = (hub?.tasks || []).filter((t) => !t.done);
      if (open.length === 0) return 'All tasks are completed! 🎉';
      return `✅ ${open.length} pending task${open.length === 1 ? '' : 's'}:\n${open.slice(0, 5).map((t) => `• ${t.title} (${t.assignedTo}, ${t.dueTime})`).join('\n')}`;
    }

    if (/calendar|schedule|event|today|plan/i.test(q)) {
      const todayStr = new Date().toISOString().split('T')[0];
      const todays = (hub?.calendar || []).filter((e) => e.date >= todayStr).sort((a, b) => a.date.localeCompare(b.date));
      if (todays.length === 0) return 'No upcoming events on your calendar.';
      return `📅 Upcoming Events:\n${todays.slice(0, 5).map((e) => `• ${e.date} ${e.time}: ${e.title} (${e.memberName})`).join('\n')}`;
    }

    if (/safe|alert|hazard|timer|senior|elder/i.test(q)) {
      const activeTimers = safetyTimers.filter((t) => t.status === 'ACTIVE' || t.status === 'ESCALATED').length;
      const overdue = elderlyCheckIns.filter((c) => c.status === 'OVERDUE').length;
      return `🛡️ Safety Status:\n• Active Walk-Home Timers: ${activeTimers}\n• Overdue Senior Check-Ins: ${overdue}\n• Active Hazards: ${hazards.length}`;
    }

    // Fallback: offer to parse as flyer/receipt if it contains a number or time
    if (/\$\d|\d{1,2}:\d{2}/.test(question)) {
      const parsed = parseTextLocally(question);
      if (parsed.length > 0) {
        setSuggestions(parsed);
        setRawText(question);
        return `I detected ${parsed.length} item(s) you can import:\n${parsed.map((p) => `• ${p.summary}`).join('\n')}\nSwitch to the "Scan" tab to import them in 1 tap!`;
      }
    }

    return `Try asking:\n• "Where is everyone?"\n• "Weather forecast?"\n• "Today's dinner?"\n• "Budget left?"\n• "Pending tasks?"\n• "Today's schedule?"`;
  };

  const handleSendChat = async (preset?: string) => {
    const q = (preset ?? chatInput).trim();
    if (!q) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setChatInput('');
    setChatMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: 'user', text: q, time: nowTime }]);
    const reply = await answerQuery(q);
    setChatMessages((prev) => [...prev, { id: `a-${Date.now() + 1}`, role: 'assistant', text: reply, time: nowTime }]);
    setTimeout(() => chatScrollRef.current?.scrollToEnd({ animated: true }), 80);
  };

  const handleAnalyze = async (overrideText?: string) => {
    const input = (overrideText ?? rawText).trim();
    if (!input) return;
    setIsParsing(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      const res = await ApiService.parseAiText(circleId, input, 'auto');
      setSuggestions(res.suggestions || []);
    } catch {
      setSuggestions(parseTextLocally(input));
    } finally {
      setIsParsing(false);
    }
  };

  const handleImportAll = async () => {
    if (suggestions.length === 0) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => {
      const nextCal = [...prev.calendar];
      const nextTasks = [...prev.tasks];
      const nextTxs = [...prev.budget.transactions];

      suggestions.forEach((s, idx) => {
        if (s.target === 'calendar') {
          nextCal.unshift({
            id: `cal-ai-${Date.now()}-${idx}`,
            title: s.item.title,
            date: s.item.date || new Date().toISOString().split('T')[0],
            time: s.item.time || '4:00 PM',
            memberName: s.item.memberName || 'All Family',
            color: s.item.color || '#2F5FD0',
          });
        } else if (s.target === 'budget') {
          nextTxs.unshift({
            id: `tx-ai-${Date.now()}-${idx}`,
            title: s.item.title,
            amount: Number(s.item.amount || 0),
            type: 'expense',
            category: s.item.category || 'Household',
            date: s.item.date || new Date().toISOString().split('T')[0],
            memberName: userProfile.name,
          });
        } else if (s.target === 'task') {
          nextTasks.unshift({
            id: `task-ai-${Date.now()}-${idx}`,
            title: s.item.title,
            assignedTo: s.item.assignedTo || 'All Family',
            assignedBy: userProfile.name,
            dueTime: s.item.dueTime || 'Today',
            done: false,
            priority: 'normal',
            createdAt: Date.now(),
          });
        }
      });

      return {
        ...prev,
        calendar: nextCal,
        tasks: nextTasks,
        budget: { ...prev.budget, transactions: nextTxs },
      };
    });
    const count = suggestions.length;
    setSuggestions([]);
    setRawText('');
    showDialog({
      title: 'Imported to Family Hub!',
      message: `Added ${count} item${count === 1 ? '' : 's'} into your shared Calendar, Tasks, and Budget.`,
      type: 'success',
    });
  };

  const handleSmartGroceries = async () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const { addedCount } = await FamilyHubService.getInstance().buildSmartWeeklyGroceries(circleId);
    showDialog({
      title: 'Smart Grocery List Updated',
      message: addedCount > 0
        ? `Added ${addedCount} unique meal & recipe items to Weekly Groceries.`
        : 'All meal plan items are already in your Weekly Groceries list!',
      type: 'success',
    });
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.container}>
        <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" translucent />
        <View style={styles.header}>
          <TouchableOpacity style={styles.iconCircleBtn} onPress={onClose}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#17203A" strokeWidth={2.4}>
              <Path d="M18 6L6 18M6 6l12 12" />
            </Svg>
          </TouchableOpacity>
          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>AI Family Assistant</Text>
            <Text style={styles.headerSub}>Chat · Scanner · Daily Pulse</Text>
          </View>
          <TouchableOpacity style={[styles.iconCircleBtn, { backgroundColor: '#EDE9FE' }]} onPress={() => refreshFamilyPulse()}>
            <Text style={{ fontSize: 16 }}>↻</Text>
          </TouchableOpacity>
        </View>

        {/* Mode Tabs */}
        <View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
          <View style={styles.segmentRow}>
            {([
              { id: 'chat' as const, label: '💬 Chat' },
              { id: 'scan' as const, label: '📄 Scan Import' },
              { id: 'pulse' as const, label: '✨ Pulse' },
            ]).map((t) => (
              <TouchableOpacity
                key={t.id}
                style={[styles.segmentBtn, activeTab === t.id && styles.segmentBtnActive]}
                onPress={() => setActiveTab(t.id)}
              >
                <Text style={[styles.segmentText, activeTab === t.id && styles.segmentTextActive]}>{t.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {activeTab === 'chat' ? (
          <View style={{ flex: 1 }}>
            <ScrollView
              ref={chatScrollRef}
              style={{ flex: 1, paddingHorizontal: 16, paddingTop: 12 }}
              contentContainerStyle={{ paddingBottom: 16, gap: 10 }}
            >
              {chatMessages.map((m) => (
                <View
                  key={m.id}
                  style={[
                    styles.bubble,
                    m.role === 'user' ? styles.bubbleUser : styles.bubbleAi,
                  ]}
                >
                  <Text style={[styles.bubbleText, m.role === 'user' && { color: '#FFFFFF' }]}>{m.text}</Text>
                  <Text style={[styles.bubbleTime, m.role === 'user' && { color: '#DBEAFE' }]}>{m.time}</Text>
                </View>
              ))}
            </ScrollView>

            <View style={styles.chatComposerWrap}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 8 }}>
                {QUICK_PROMPTS.map((qp) => (
                  <TouchableOpacity key={qp} style={styles.chip} onPress={() => handleSendChat(qp)}>
                    <Text style={styles.chipText}>{qp}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  placeholder="Ask about family, weather, meals, budget..."
                  placeholderTextColor="#94A3B8"
                  value={chatInput}
                  onChangeText={setChatInput}
                  onSubmitEditing={() => handleSendChat()}
                />
                <TouchableOpacity style={styles.sendBtn} onPress={() => handleSendChat()}>
                  <Text style={styles.primaryBtnText}>Send</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        ) : (
          <ScrollView style={styles.body} contentContainerStyle={{ paddingBottom: 40, gap: 14 }}>
            {activeTab === 'pulse' && (
              <>
                <View style={[styles.card, { backgroundColor: '#EEF2FF', borderColor: '#C7D2FE' }]}>
                  <Text style={{ fontFamily: 'Nunito-ExtraBold', fontSize: 11, color: '#4338CA', letterSpacing: 0.8 }}>
                    ✨ DAILY FAMILY PULSE
                  </Text>
                  <Text style={{ fontFamily: 'Fredoka-SemiBold', fontSize: 17, color: '#17203A' }}>
                    {familyPulse?.summary || 'Tap refresh for your live family digest.'}
                  </Text>
                  {(familyPulse?.highlights || []).map((h, i) => (
                    <Text key={i} style={styles.cardSub}>• {h}</Text>
                  ))}
                </View>

                <View style={styles.card}>
                  <Text style={styles.cardTitle}>🛒 1-Tap Smart Weekly Groceries</Text>
                  <Text style={styles.cardSub}>
                    Collects every ingredient from your Recipes and every meal from your 7-day plan into a deduplicated grocery list.
                  </Text>
                  <TouchableOpacity style={[styles.primaryBtn, { backgroundColor: '#059669' }]} onPress={handleSmartGroceries}>
                    <Text style={styles.primaryBtnText}>Build Smart Grocery List</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}

            {activeTab === 'scan' && (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Flyer / Receipt Smart Importer</Text>
                <Text style={styles.cardSub}>
                  Paste a school flyer, email invite, or receipt lines. Items are classified into Calendar, Tasks, and Budget.
                </Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TouchableOpacity
                    style={[styles.chip, { flex: 1, alignItems: 'center' }]}
                    onPress={() => { setRawText(SAMPLE_FLYER); handleAnalyze(SAMPLE_FLYER); }}
                  >
                    <Text style={styles.chipText}>Try Sample Flyer</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.chip, { flex: 1, alignItems: 'center' }]}
                    onPress={() => { setRawText(SAMPLE_RECEIPT); handleAnalyze(SAMPLE_RECEIPT); }}
                  >
                    <Text style={styles.chipText}>Try Sample Receipt</Text>
                  </TouchableOpacity>
                </View>
                <TextInput
                  style={[styles.input, { height: 100, paddingTop: 10, textAlignVertical: 'top' }]}
                  placeholder="Paste text here..."
                  placeholderTextColor="#94A3B8"
                  multiline
                  value={rawText}
                  onChangeText={setRawText}
                />
                <TouchableOpacity style={styles.primaryBtn} onPress={() => handleAnalyze()} disabled={isParsing}>
                  <Text style={styles.primaryBtnText}>{isParsing ? 'Analyzing...' : 'Analyze & Extract Items'}</Text>
                </TouchableOpacity>

                {suggestions.length > 0 && (
                  <View style={{ gap: 8, marginTop: 6 }}>
                    <Text style={styles.fieldLabel}>DETECTED ITEMS ({suggestions.length})</Text>
                    {suggestions.map((s, idx) => (
                      <View key={idx} style={styles.suggestionRow}>
                        <Text style={{ fontFamily: 'Nunito-Bold', fontSize: 13, color: '#17203A' }}>{s.summary}</Text>
                      </View>
                    ))}
                    <TouchableOpacity style={[styles.primaryBtn, { backgroundColor: '#10B981' }]} onPress={handleImportAll}>
                      <Text style={styles.primaryBtnText}>Import All to Family Hub</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            )}
          </ScrollView>
        )}
      </View>
    </Modal>
  );
};

/* ============================================================================
 * 2. SEVERE WEATHER & NEIGHBORHOOD HAZARDS RADAR MODAL
 * ==========================================================================*/
export const WeatherRadarModal: React.FC<{ visible: boolean; onClose: () => void }> = ({
  visible,
  onClose,
}) => {
  const {
    hazards,
    liveWeather,
    showRadarOverlay,
    setShowRadarOverlay,
    reportHazard,
    deleteHazard,
    currentLocation,
    refreshWeather,
  } = useGuardian();
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<'WEATHER' | 'TRAFFIC' | 'CRIME' | 'FLOOD' | 'FIRE'>('WEATHER');
  const [severity, setSeverity] = useState<'INFO' | 'WARNING' | 'CRITICAL'>('WARNING');
  const [isReporting, setIsReporting] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  if (!visible) return null;

  const handleRefresh = async () => {
    setIsRefreshing(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      await refreshWeather();
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleReport = async () => {
    if (!title.trim()) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    await reportHazard({
      title: title.trim(),
      category,
      severity,
      latitude: currentLocation?.latitude ?? 28.1882,
      longitude: currentLocation?.longitude ?? 84.0621,
      radiusMeters: 600,
    });
    setTitle('');
    setIsReporting(false);
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.container}>
        <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" translucent />
        <View style={styles.header}>
          <TouchableOpacity style={styles.iconCircleBtn} onPress={onClose}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#17203A" strokeWidth={2.4}>
              <Path d="M18 6L6 18M6 6l12 12" />
            </Svg>
          </TouchableOpacity>
          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>Weather &amp; Hazards</Text>
            <Text style={styles.headerSub}>Live Open-Meteo &amp; radar</Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TouchableOpacity style={[styles.iconCircleBtn, { backgroundColor: '#DBEAFE' }]} onPress={handleRefresh}>
              {isRefreshing ? <ActivityIndicator size="small" color="#2563EB" /> : <Text style={{ fontSize: 16 }}>↻</Text>}
            </TouchableOpacity>
            <TouchableOpacity style={[styles.iconCircleBtn, { backgroundColor: '#FEF3C7' }]} onPress={() => setIsReporting(!isReporting)}>
              <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#D97706" strokeWidth={2.5}>
                <Path d={isReporting ? 'M18 6L6 18M6 6l12 12' : 'M12 5v14M5 12h14'} />
              </Svg>
            </TouchableOpacity>
          </View>
        </View>

        <ScrollView style={styles.body} contentContainerStyle={{ paddingBottom: 40, gap: 14 }}>
          {liveWeather?.isSevere && liveWeather.severeAlert && (
            <View style={[styles.card, { backgroundColor: '#FEF2F2', borderColor: '#FCA5A5' }]}>
              <Text style={{ fontFamily: 'Nunito-ExtraBold', fontSize: 12, color: '#DC2626' }}>⚠️ SEVERE WEATHER ADVISORY</Text>
              <Text style={{ fontFamily: 'Nunito-Bold', fontSize: 13.5, color: '#7F1D1D' }}>{liveWeather.severeAlert}</Text>
            </View>
          )}

          {/* Live Weather Banner */}
          <View style={[styles.card, { backgroundColor: '#EFF6FF', borderColor: '#BFDBFE' }]}>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: 'Nunito-ExtraBold', fontSize: 11, color: '#1D4ED8' }}>
                  {liveWeather ? liveWeather.source.toUpperCase() : 'FETCHING LIVE CONDITIONS'}
                </Text>
                <Text style={{ fontFamily: 'Fredoka-Bold', fontSize: 30, color: '#17203A' }}>
                  {liveWeather ? `${liveWeather.temperatureC}°C` : '—°C'}
                </Text>
                <Text style={{ fontFamily: 'Fredoka-SemiBold', fontSize: 16, color: '#1E3A8A' }}>
                  {liveWeather ? liveWeather.condition : 'Tap refresh to fetch live weather'}
                </Text>
              </View>
              <Text style={{ fontSize: 48 }}>{liveWeather?.emoji || '🌤️'}</Text>
            </View>

            {liveWeather && (
              <View style={styles.weatherMetricsRow}>
                <View style={styles.metricPill}><Text style={styles.metricText}>Feels {liveWeather.feelsLikeC}°C</Text></View>
                <View style={styles.metricPill}><Text style={styles.metricText}>💧 {liveWeather.humidityPct}%</Text></View>
                <View style={styles.metricPill}><Text style={styles.metricText}>💨 {liveWeather.windKmh} km/h</Text></View>
                <View style={styles.metricPill}><Text style={styles.metricText}>☔ {liveWeather.precipitationMm} mm</Text></View>
              </View>
            )}

            <View style={[styles.rowBetween, { marginTop: 4 }]}>
              <Text style={{ fontFamily: 'Nunito-ExtraBold', fontSize: 13.5, color: '#1E293B' }}>Show Radar &amp; Hazards on Map</Text>
              <Switch
                value={showRadarOverlay}
                onValueChange={setShowRadarOverlay}
                trackColor={{ false: '#CBD5E1', true: '#3B82F6' }}
                thumbColor="#FFFFFF"
              />
            </View>
          </View>

          {/* Hourly Forecast Strip */}
          {liveWeather?.hourly && liveWeather.hourly.length > 0 && (
            <View style={styles.card}>
              <Text style={styles.fieldLabel}>NEXT 8 HOURS</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                {liveWeather.hourly.map((h, i) => (
                  <View key={i} style={styles.hourlyCard}>
                    <Text style={styles.hourlyTime}>{h.timeLabel}</Text>
                    <Text style={{ fontSize: 22 }}>{h.emoji}</Text>
                    <Text style={styles.hourlyTemp}>{h.tempC}°</Text>
                    <Text style={styles.hourlyProb}>💧 {h.precipProb}%</Text>
                  </View>
                ))}
              </ScrollView>
            </View>
          )}

          {/* 5-Day Forecast */}
          {liveWeather?.daily && liveWeather.daily.length > 0 && (
            <View style={styles.card}>
              <Text style={styles.fieldLabel}>5-DAY FORECAST</Text>
              {liveWeather.daily.map((d) => (
                <View key={d.date} style={styles.dailyRow}>
                  <Text style={styles.dailyDay}>{d.dayLabel}</Text>
                  <Text style={{ fontSize: 20 }}>{d.emoji}</Text>
                  <Text style={styles.dailyCond} numberOfLines={1}>{d.condition}</Text>
                  <Text style={styles.dailyProb}>💧{d.precipProb}%</Text>
                  <Text style={styles.dailyTemp}>{d.maxC}° / {d.minC}°</Text>
                </View>
              ))}
            </View>
          )}

          {isReporting && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Report Local Hazard</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. Flooded underpass, Fallen tree, Roadblock"
                placeholderTextColor="#94A3B8"
                value={title}
                onChangeText={setTitle}
              />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {(['WEATHER', 'FLOOD', 'TRAFFIC', 'CRIME', 'FIRE'] as const).map((c) => (
                  <TouchableOpacity key={c} style={[styles.chip, category === c && styles.chipActive]} onPress={() => setCategory(c)}>
                    <Text style={[styles.chipText, category === c && styles.chipTextActive]}>{c}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {(['INFO', 'WARNING', 'CRITICAL'] as const).map((s) => (
                  <TouchableOpacity key={s} style={[styles.chip, severity === s && styles.chipActive, { flex: 1, alignItems: 'center' }]} onPress={() => setSeverity(s)}>
                    <Text style={[styles.chipText, severity === s && styles.chipTextActive]}>{s}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <TouchableOpacity style={[styles.primaryBtn, { backgroundColor: '#EA580C' }]} onPress={handleReport}>
                <Text style={styles.primaryBtnText}>Broadcast Hazard to Circle</Text>
              </TouchableOpacity>
            </View>
          )}

          <Text style={styles.fieldLabel}>ACTIVE ADVISORIES ({hazards.length})</Text>
          {hazards.length === 0 ? (
            <View style={styles.card}><Text style={styles.cardSub}>All clear — no active neighborhood hazards.</Text></View>
          ) : (
            hazards.map((h) => {
              const sevColor = h.severity === 'CRITICAL' ? '#EF4444' : h.severity === 'WARNING' ? '#F59E0B' : '#3B82F6';
              return (
                <View key={h.id} style={styles.rowCard}>
                  <View style={[styles.sevDot, { backgroundColor: sevColor }]} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle}>{h.title}</Text>
                    <Text style={styles.cardSub}>
                      {h.category} · {h.radiusMeters}m zone · {h.reportedBy}
                    </Text>
                  </View>
                  <TouchableOpacity onPress={() => deleteHazard(h.id)}>
                    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#94A3B8" strokeWidth={2.2}>
                      <Path d="M18 6L6 18M6 6l12 12" />
                    </Svg>
                  </TouchableOpacity>
                </View>
              );
            })
          )}
        </ScrollView>
      </View>
    </Modal>
  );
};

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
  headerCenter: { alignItems: 'center' },
  headerTitle: { fontFamily: 'Fredoka-Bold', fontSize: 20, color: '#17203A' },
  headerSub: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#64748B' },
  iconCircleBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, padding: 16 },
  segmentRow: { flexDirection: 'row', backgroundColor: '#E2E8F0', borderRadius: 14, padding: 3, gap: 3 },
  segmentBtn: { flex: 1, paddingVertical: 8, borderRadius: 11, alignItems: 'center' },
  segmentBtnActive: { backgroundColor: '#FFFFFF', elevation: 2 },
  segmentText: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#475569' },
  segmentTextActive: { color: '#4338CA', fontFamily: 'Nunito-ExtraBold' },
  card: { backgroundColor: '#FFFFFF', borderRadius: 22, padding: 16, gap: 10, borderWidth: 1, borderColor: '#E2E8F0' },
  rowCard: { backgroundColor: '#FFFFFF', borderRadius: 18, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderColor: '#E2E8F0' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardTitle: { fontFamily: 'Fredoka-Bold', fontSize: 17, color: '#17203A' },
  rowTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 15, color: '#17203A' },
  cardSub: { fontFamily: 'Nunito-Bold', fontSize: 12.5, color: '#64748B', lineHeight: 18 },
  fieldLabel: { fontFamily: 'Nunito-ExtraBold', fontSize: 11, color: '#64748B', letterSpacing: 0.6 },
  input: { height: 46, backgroundColor: '#F8FAFC', borderRadius: 14, borderWidth: 1, borderColor: '#CBD5E1', paddingHorizontal: 14, fontFamily: 'Nunito-Bold', fontSize: 14, color: '#17203A' },
  chip: { paddingHorizontal: 13, paddingVertical: 8, borderRadius: 14, backgroundColor: '#F1F5F9', borderWidth: 1, borderColor: '#E2E8F0' },
  chipActive: { backgroundColor: '#DBEAFE', borderColor: '#2F5FD0' },
  chipText: { fontFamily: 'Nunito-Bold', fontSize: 12.5, color: '#475569' },
  chipTextActive: { color: '#1D4ED8', fontFamily: 'Nunito-ExtraBold' },
  primaryBtn: { height: 48, borderRadius: 16, backgroundColor: '#2F5FD0', alignItems: 'center', justifyContent: 'center' },
  primaryBtnText: { fontFamily: 'Fredoka-SemiBold', fontSize: 15, color: '#FFFFFF' },
  suggestionRow: { backgroundColor: '#F8FAFC', borderRadius: 12, padding: 10, borderWidth: 1, borderColor: '#E2E8F0' },
  sevDot: { width: 12, height: 12, borderRadius: 6 },
  bubble: { maxWidth: '86%', borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10, gap: 3 },
  bubbleUser: { alignSelf: 'flex-end', backgroundColor: '#4F46E5' },
  bubbleAi: { alignSelf: 'flex-start', backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0' },
  bubbleText: { fontFamily: 'Nunito-Bold', fontSize: 13.5, color: '#17203A', lineHeight: 19 },
  bubbleTime: { fontFamily: 'Nunito-Bold', fontSize: 10, color: '#94A3B8', alignSelf: 'flex-end' },
  chatComposerWrap: { backgroundColor: '#FFFFFF', borderTopWidth: 1, borderTopColor: '#E2E8F0', paddingHorizontal: 14, paddingTop: 8, paddingBottom: Platform.OS === 'ios' ? 28 : 14 },
  sendBtn: { backgroundColor: '#4F46E5', paddingHorizontal: 18, borderRadius: 14, justifyContent: 'center', alignItems: 'center' },
  weatherMetricsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  metricPill: { backgroundColor: '#FFFFFF', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10, borderWidth: 1, borderColor: '#BFDBFE' },
  metricText: { fontFamily: 'Nunito-ExtraBold', fontSize: 11.5, color: '#1E3A8A' },
  hourlyCard: { alignItems: 'center', backgroundColor: '#F8FAFC', borderRadius: 14, paddingVertical: 10, paddingHorizontal: 12, gap: 4, borderWidth: 1, borderColor: '#E2E8F0' },
  hourlyTime: { fontFamily: 'Nunito-ExtraBold', fontSize: 11, color: '#64748B' },
  hourlyTemp: { fontFamily: 'Fredoka-Bold', fontSize: 16, color: '#17203A' },
  hourlyProb: { fontFamily: 'Nunito-Bold', fontSize: 10.5, color: '#0284C7' },
  dailyRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  dailyDay: { width: 72, fontFamily: 'Fredoka-SemiBold', fontSize: 14, color: '#17203A' },
  dailyCond: { flex: 1, fontFamily: 'Nunito-Bold', fontSize: 12.5, color: '#64748B' },
  dailyProb: { width: 46, fontFamily: 'Nunito-Bold', fontSize: 11.5, color: '#0284C7', textAlign: 'right' },
  dailyTemp: { width: 64, fontFamily: 'Nunito-ExtraBold', fontSize: 13, color: '#17203A', textAlign: 'right' },
});
