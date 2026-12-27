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
  Image,
} from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { useGuardian } from '../../../context/GuardianContext';
import { ApiService } from '../../../core/api';
import { FamilyHubService } from '../../../core/FamilyHubService';
import { useAppDialog } from '../../components/AppDialog';

/* ============================================================================
 * 1. SIMPLE AI ASSISTANT CHAT (WITH BOTTOM + ATTACHMENT MENU)
 * ==========================================================================*/
interface ParsedSuggestion {
  target: string;
  item: any;
  summary: string;
}

interface ChatMsg {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  imageUri?: string;
  suggestions?: ParsedSuggestion[];
  imported?: boolean;
  time: string;
}

function parseTextLocally(text: string, memberNames: string[] = []): ParsedSuggestion[] {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const suggestions: ParsedSuggestion[] = [];

  lines.forEach((line) => {
    const moneyMatch = line.match(/\$\s*(\d+(?:\.\d{1,2})?)/);
    if (moneyMatch) {
      const amount = parseFloat(moneyMatch[1]);
      const title = line.replace(moneyMatch[0], '').trim() || 'Expense';
      const category = /gas|fuel|uber|shell/i.test(line)
        ? 'Transport'
        : /food|grocer|milk|market|pizza|whole foods/i.test(line)
        ? 'Food'
        : /pharm|med|doctor|vitamin/i.test(line)
        ? 'Health'
        : 'Household';
      suggestions.push({
        target: 'budget',
        summary: `Budget: ${title} ($${amount.toFixed(2)})`,
        item: { title, amount, type: 'expense', category, date: new Date().toISOString().split('T')[0] },
      });
      return;
    }

    const timeMatch = line.match(/(\d{1,2}:\d{2}\s*(?:AM|PM)?)/i);
    const dateMatch = line.match(/(\d{4}-\d{2}-\d{2})/);
    const matchedMember = memberNames.find((n) => n && line.toLowerCase().includes(n.toLowerCase()));
    const member = matchedMember || 'All Family';
    if (timeMatch || dateMatch) {
      suggestions.push({
        target: 'calendar',
        summary: `Event: ${line.slice(0, 48)}`,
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
      summary: `Task: ${line.slice(0, 50)}`,
      item: { title: line.slice(0, 72), assignedTo: member, dueTime: 'Today', priority: 'normal' },
    });
  });

  return suggestions;
}

export const AiAssistantModal: React.FC<{ visible: boolean; onClose: () => void }> = ({
  visible,
  onClose,
}) => {
  const {
    circleId,
    userProfile,
    members,
    liveWeather,
    hazards,
    safetyTimers,
    elderlyCheckIns,
  } = useGuardian();
  const { showDialog } = useAppDialog();
  const scrollRef = useRef<ScrollView | null>(null);

  const nowStr = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  const [input, setInput] = useState('');
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [pendingImageUri, setPendingImageUri] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: `Hi ${userProfile.name}. Ask me anything about your family — locations, weather, dinner, budget, tasks, or paste a flyer/receipt to add it. Tap + to attach a photo or run quick actions.`,
      time: nowStr(),
    },
  ]);

  if (!visible) return null;

  const scrollToEnd = () => setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);

  const buildReply = async (question: string, hasImage: boolean): Promise<{ text: string; suggestions?: ParsedSuggestion[] }> => {
    const q = question.toLowerCase();
    const hub = await FamilyHubService.getInstance().getHubData(circleId).catch(() => null);

    if (hasImage && !question.trim()) {
      return {
        text: 'Image received. Add a short note like "Whole Foods $68.40" or "Soccer practice 2026-12-23 4:30 PM" and I will extract it straight into your Family Hub.',
      };
    }

    if (/where|location|everyone|find|member/i.test(q)) {
      if (members.length === 0) return { text: 'No other members are currently in your nest.' };
      const lines = members.map((m) => {
        const batt = m.last_location?.battery_percentage;
        const loc = m.status_text || m.location_name || 'Active';
        return `• ${m.name}: ${loc}${batt !== undefined ? ` (${batt}%)` : ''}`;
      });
      return { text: `Live circle locations:\n${lines.join('\n')}` };
    }

    if (/weather|rain|temp|forecast|storm/i.test(q)) {
      if (!liveWeather) return { text: 'Weather is still syncing. Open Weather & Radar to refresh.' };
      const todayDaily = liveWeather.daily?.[0];
      const range = todayDaily ? ` (High ${todayDaily.maxC}°C / Low ${todayDaily.minC}°C, ${todayDaily.precipProb}% rain)` : '';
      return {
        text: `${liveWeather.temperatureC}°C, ${liveWeather.condition}${range}. Feels like ${liveWeather.feelsLikeC}°C, wind ${liveWeather.windKmh} km/h, humidity ${liveWeather.humidityPct}%.${liveWeather.severeAlert ? `\nAlert: ${liveWeather.severeAlert}` : ''}`,
      };
    }

    if (/dinner|meal|lunch|breakfast|eat/i.test(q)) {
      const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date().getDay()];
      const plan = hub?.meals?.[weekday];
      if (!plan) return { text: `No meal plan set for ${weekday} yet.` };
      return {
        text: `${weekday} meals:\n• Breakfast: ${plan.breakfast || '—'}\n• Lunch: ${plan.lunch || '—'}\n• Dinner: ${plan.dinner || '—'}`,
      };
    }

    if (/budget|spend|spent|money|expense|limit/i.test(q)) {
      if (!hub) return { text: 'Budget is unavailable right now.' };
      const spent = hub.budget.transactions.filter((t) => t.type === 'expense').reduce((a, b) => a + b.amount, 0);
      const income = hub.budget.transactions.filter((t) => t.type === 'income').reduce((a, b) => a + b.amount, 0);
      const rem = Math.max(0, hub.budget.monthlyLimit + income - spent);
      return {
        text: `Budget snapshot:\n• Limit: $${hub.budget.monthlyLimit.toFixed(0)}\n• Spent: $${spent.toFixed(2)}\n• Remaining: $${rem.toFixed(2)}`,
      };
    }

    if (/task|chore|todo|remind/i.test(q)) {
      const open = (hub?.tasks || []).filter((t) => !t.done);
      if (open.length === 0) return { text: 'All tasks are completed.' };
      return {
        text: `${open.length} open task${open.length === 1 ? '' : 's'}:\n${open.slice(0, 6).map((t) => `• ${t.title} (${t.assignedTo})`).join('\n')}`,
      };
    }

    if (/calendar|schedule|event|today|plan|summary|pulse/i.test(q)) {
      const todayStr = new Date().toISOString().split('T')[0];
      const upcoming = (hub?.calendar || []).filter((e) => e.date >= todayStr).sort((a, b) => a.date.localeCompare(b.date));
      const activeTimers = safetyTimers.filter((t) => t.status === 'ACTIVE' || t.status === 'ESCALATED').length;
      const overdue = elderlyCheckIns.filter((c) => c.status === 'OVERDUE').length;
      const openTasks = (hub?.tasks || []).filter((t) => !t.done).length;
      return {
        text:
          `Daily summary:\n• ${members.length} members tracked\n• ${openTasks} open task(s)\n• ${activeTimers} active Walk-Home timer(s)\n• ${overdue} overdue senior check-in(s)\n• ${hazards.length} active hazard(s)` +
          (upcoming.length > 0 ? `\n\nNext event:\n• ${upcoming[0].date} ${upcoming[0].time} — ${upcoming[0].title}` : ''),
      };
    }

    if (/\$\s*\d|\d{1,2}:\d{2}|\d{4}-\d{2}-\d{2}/.test(question)) {
      try {
        const res = await ApiService.parseAiText(circleId, question, 'auto');
        if (res.suggestions?.length) {
          return {
            text: `Found ${res.suggestions.length} item${res.suggestions.length === 1 ? '' : 's'} ready to add:\n${res.suggestions.map((s) => `• ${s.summary}`).join('\n')}`,
            suggestions: res.suggestions,
          };
        }
      } catch {}
      const parsed = parseTextLocally(question, [userProfile.name, ...members.map((m) => m.name)].filter(Boolean));
      if (parsed.length > 0) {
        return {
          text: `Found ${parsed.length} item${parsed.length === 1 ? '' : 's'} ready to add:\n${parsed.map((s) => `• ${s.summary}`).join('\n')}`,
          suggestions: parsed,
        };
      }
    }

    return {
      text: 'I can help with: "Where is everyone?", "Weather?", "Today\'s dinner?", "Budget left?", "Pending tasks?", "Daily summary", or paste a flyer/receipt line to add it to your Hub.',
    };
  };

  const handleSend = async (overrideText?: string) => {
    const clean = (overrideText ?? input).trim();
    const img = pendingImageUri;
    if (!clean && !img) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setInput('');
    setPendingImageUri(null);
    setShowAttachMenu(false);

    const userMsg: ChatMsg = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: clean || 'Attached image',
      imageUri: img || undefined,
      time: nowStr(),
    };
    setMessages((prev) => [...prev, userMsg]);
    scrollToEnd();

    const reply = await buildReply(clean, Boolean(img));
    setMessages((prev) => [
      ...prev,
      {
        id: `a-${Date.now() + 1}`,
        role: 'assistant',
        text: reply.text,
        suggestions: reply.suggestions,
        time: nowStr(),
      },
    ]);
    scrollToEnd();
  };

  const handleImportSuggestions = async (msgId: string, suggestions: ParsedSuggestion[]) => {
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
      return { ...prev, calendar: nextCal, tasks: nextTasks, budget: { ...prev.budget, transactions: nextTxs } };
    });
    setMessages((prev) => prev.map((m) => (m.id === msgId ? { ...m, imported: true } : m)));
    showDialog({
      title: 'Added to Family Hub',
      message: `Imported ${suggestions.length} item${suggestions.length === 1 ? '' : 's'}.`,
      type: 'success',
    });
  };

  const handlePickImage = async (fromCamera: boolean) => {
    setShowAttachMenu(false);
    try {
      const res = fromCamera
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.75 })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.75 });
      if (!res.canceled && res.assets?.[0]?.uri) {
        setPendingImageUri(res.assets[0].uri);
      }
    } catch {}
  };

  const handleBuildGroceries = async () => {
    setShowAttachMenu(false);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const { addedCount } = await FamilyHubService.getInstance().buildSmartWeeklyGroceries(circleId);
    setMessages((prev) => [
      ...prev,
      {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: addedCount > 0
          ? `Added ${addedCount} unique meal & recipe item${addedCount === 1 ? '' : 's'} to Weekly Groceries.`
          : 'All meal plan and recipe ingredients are already in your Weekly Groceries list.',
        time: nowStr(),
      },
    ]);
    scrollToEnd();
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
            <Text style={styles.headerTitle}>AI Assistant</Text>
            <Text style={styles.headerSub}>Family chat helper</Text>
          </View>
          <TouchableOpacity
            style={styles.iconCircleBtn}
            onPress={() => setMessages([{ id: `reset-${Date.now()}`, role: 'assistant', text: 'Chat cleared. How can I help?', time: nowStr() }])}
          >
            <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#64748B" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
              <Path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
            </Svg>
          </TouchableOpacity>
        </View>

        <ScrollView
          ref={scrollRef}
          style={{ flex: 1, paddingHorizontal: 16, paddingTop: 14 }}
          contentContainerStyle={{ paddingBottom: 16, gap: 10 }}
        >
          {messages.map((m) => (
            <View
              key={m.id}
              style={[styles.bubble, m.role === 'user' ? styles.bubbleUser : styles.bubbleAi]}
            >
              {m.imageUri && (
                <Image source={{ uri: m.imageUri }} style={styles.bubbleImage} resizeMode="cover" />
              )}
              <Text style={[styles.bubbleText, m.role === 'user' && { color: '#FFFFFF' }]}>{m.text}</Text>
              {m.suggestions && m.suggestions.length > 0 && (
                <TouchableOpacity
                  style={[styles.importBtn, m.imported && { backgroundColor: '#DCFCE7' }]}
                  disabled={m.imported}
                  onPress={() => handleImportSuggestions(m.id, m.suggestions!)}
                >
                  <Text style={[styles.importBtnText, m.imported && { color: '#059669' }]}>
                    {m.imported ? 'Added to Hub' : 'Add to Family Hub'}
                  </Text>
                </TouchableOpacity>
              )}
              <Text style={[styles.bubbleTime, m.role === 'user' && { color: '#DBEAFE' }]}>{m.time}</Text>
            </View>
          ))}
        </ScrollView>

        {/* Bottom + Attachment Tray & Minimal Composer */}
        <View style={styles.composerWrap}>
          {pendingImageUri && (
            <View style={styles.pendingImgRow}>
              <Image source={{ uri: pendingImageUri }} style={styles.pendingThumb} />
              <Text style={[styles.cardSub, { flex: 1 }]}>Image attached</Text>
              <TouchableOpacity onPress={() => setPendingImageUri(null)}>
                <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#64748B" strokeWidth={2.2}>
                  <Path d="M18 6L6 18M6 6l12 12" />
                </Svg>
              </TouchableOpacity>
            </View>
          )}

          {showAttachMenu && (
            <View style={styles.attachTray}>
              <TouchableOpacity style={styles.attachItem} onPress={() => handlePickImage(false)}>
                <View style={[styles.attachIcon, { backgroundColor: '#EFF6FF' }]}>
                  <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                    <Rect x="3" y="3" width="18" height="18" rx="2" />
                    <Circle cx="8.5" cy="8.5" r="1.5" />
                    <Path d="M21 15l-5-5L5 21" />
                  </Svg>
                </View>
                <Text style={styles.attachLabel}>Photo</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.attachItem} onPress={() => handlePickImage(true)}>
                <View style={[styles.attachIcon, { backgroundColor: '#F5F3FF' }]}>
                  <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#7C3AED" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                    <Path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                    <Circle cx="12" cy="13" r="4" />
                  </Svg>
                </View>
                <Text style={styles.attachLabel}>Camera</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.attachItem} onPress={handleBuildGroceries}>
                <View style={[styles.attachIcon, { backgroundColor: '#ECFDF5' }]}>
                  <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#059669" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                    <Path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4zM3 6h18M16 10a4 4 0 0 1-8 0" />
                  </Svg>
                </View>
                <Text style={styles.attachLabel}>Groceries</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.attachItem} onPress={() => handleSend('Daily summary')}>
                <View style={[styles.attachIcon, { backgroundColor: '#FEF3C7' }]}>
                  <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#D97706" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                    <Path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                    <Path d="M14 2v6h6M8 13h8M8 17h5" />
                  </Svg>
                </View>
                <Text style={styles.attachLabel}>Summary</Text>
              </TouchableOpacity>
            </View>
          )}

          <View style={styles.composerRow}>
            <TouchableOpacity
              style={[styles.plusBtn, showAttachMenu && { backgroundColor: '#2F5FD0' }]}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setShowAttachMenu(!showAttachMenu);
              }}
            >
              <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={showAttachMenu ? '#FFFFFF' : '#17203A'} strokeWidth={2.5} strokeLinecap="round">
                <Path d={showAttachMenu ? 'M18 6L6 18M6 6l12 12' : 'M12 5v14M5 12h14'} />
              </Svg>
            </TouchableOpacity>
            <TextInput
              style={styles.chatInput}
              placeholder="Message AI Assistant..."
              placeholderTextColor="#94A3B8"
              value={input}
              onChangeText={setInput}
              onSubmitEditing={() => handleSend()}
              returnKeyType="send"
            />
            <TouchableOpacity style={styles.sendCircleBtn} onPress={() => handleSend()}>
              <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
                <Path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z" />
              </Svg>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

/* ============================================================================
 * 2. WEATHER & HAZARDS RADAR MODAL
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
              {isRefreshing ? (
                <ActivityIndicator size="small" color="#2563EB" />
              ) : (
                <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#2563EB" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round">
                  <Path d="M23 4v6h-6M1 20v-6h6" />
                  <Path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
                </Svg>
              )}
            </TouchableOpacity>
            <TouchableOpacity style={[styles.iconCircleBtn, { backgroundColor: '#FEF3C7' }]} onPress={() => setIsReporting(!isReporting)}>
              <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#D97706" strokeWidth={2.5}>
                <Path d={isReporting ? 'M18 6L6 18M6 6l12 12' : 'M12 5v14M5 12h14'} />
              </Svg>
            </TouchableOpacity>
          </View>
        </View>

        <ScrollView style={styles.body}  nestedScrollEnabled={true} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 64, gap: 12, flexGrow: 1 }}>
          {liveWeather?.isSevere && liveWeather.severeAlert && (
            <View style={[styles.card, { backgroundColor: '#FEF2F2', borderColor: '#FCA5A5' }]}>
              <Text style={{ fontFamily: 'Nunito-ExtraBold', fontSize: 11.5, color: '#DC2626' }}>SEVERE WEATHER ADVISORY</Text>
              <Text style={{ fontFamily: 'Nunito-Bold', fontSize: 13.5, color: '#7F1D1D' }}>{liveWeather.severeAlert}</Text>
            </View>
          )}

          <View style={[styles.card, { backgroundColor: '#EFF6FF', borderColor: '#BFDBFE' }]}>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: 'Nunito-ExtraBold', fontSize: 10.5, color: '#1D4ED8' }}>
                  {liveWeather ? liveWeather.source.toUpperCase() : 'FETCHING LIVE CONDITIONS'}
                </Text>
                <Text style={{ fontFamily: 'Fredoka-Bold', fontSize: 30, color: '#17203A' }}>
                  {liveWeather ? `${liveWeather.temperatureC}°C` : '—°C'}
                </Text>
                <Text style={{ fontFamily: 'Fredoka-SemiBold', fontSize: 15.5, color: '#1E3A8A' }}>
                  {liveWeather ? liveWeather.condition : 'Tap refresh to fetch live weather'}
                </Text>
              </View>
              <Text style={{ fontSize: 44 }}>{liveWeather?.emoji || '🌤️'}</Text>
            </View>

            {liveWeather && (
              <View style={styles.weatherMetricsRow}>
                <View style={styles.metricPill}><Text style={styles.metricText}>Feels {liveWeather.feelsLikeC}°C</Text></View>
                <View style={styles.metricPill}><Text style={styles.metricText}>Humidity {liveWeather.humidityPct}%</Text></View>
                <View style={styles.metricPill}><Text style={styles.metricText}>Wind {liveWeather.windKmh} km/h</Text></View>
                <View style={styles.metricPill}><Text style={styles.metricText}>Rain {liveWeather.precipitationMm} mm</Text></View>
              </View>
            )}

            <View style={[styles.rowBetween, { marginTop: 4 }]}>
              <Text style={{ fontFamily: 'Nunito-ExtraBold', fontSize: 13, color: '#1E293B' }}>Show Radar &amp; Hazards on Map</Text>
              <Switch
                value={showRadarOverlay}
                onValueChange={setShowRadarOverlay}
                trackColor={{ false: '#CBD5E1', true: '#3B82F6' }}
                thumbColor="#FFFFFF"
              />
            </View>
          </View>

          {liveWeather?.hourly && liveWeather.hourly.length > 0 && (
            <View style={styles.card}>
              <Text style={styles.fieldLabel}>NEXT 8 HOURS</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                {liveWeather.hourly.map((h, i) => (
                  <View key={i} style={styles.hourlyCard}>
                    <Text style={styles.hourlyTime}>{h.timeLabel}</Text>
                    <Text style={{ fontSize: 20 }}>{h.emoji}</Text>
                    <Text style={styles.hourlyTemp}>{h.tempC}°</Text>
                    <Text style={styles.hourlyProb}>{h.precipProb}%</Text>
                  </View>
                ))}
              </ScrollView>
            </View>
          )}

          {liveWeather?.daily && liveWeather.daily.length > 0 && (
            <View style={styles.card}>
              <Text style={styles.fieldLabel}>5-DAY FORECAST</Text>
              {liveWeather.daily.map((d) => (
                <View key={d.date} style={styles.dailyRow}>
                  <Text style={styles.dailyDay}>{d.dayLabel}</Text>
                  <Text style={{ fontSize: 18 }}>{d.emoji}</Text>
                  <Text style={styles.dailyCond} numberOfLines={1}>{d.condition}</Text>
                  <Text style={styles.dailyProb}>{d.precipProb}%</Text>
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
              <View style={styles.chipWrapRow}>
                {(['INFO', 'WARNING', 'CRITICAL'] as const).map((s) => (
                  <TouchableOpacity key={s} style={[styles.chip, severity === s && styles.chipActive]} onPress={() => setSeverity(s)}>
                    <Text style={[styles.chipText, severity === s && styles.chipTextActive]}>{s}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <TouchableOpacity style={[styles.primaryBtn, { backgroundColor: '#EA580C' }]} onPress={handleReport}>
                <Text style={styles.primaryBtnText}>Broadcast Hazard to Nest</Text>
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
  headerTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 19, color: '#17203A' },
  headerSub: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#64748B' },
  iconCircleBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 16, gap: 10, borderWidth: 1, borderColor: '#E2E8F0' },
  rowCard: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 13, flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderColor: '#E2E8F0' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 16.5, color: '#17203A' },
  rowTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 15, color: '#17203A' },
  cardSub: { fontFamily: 'Nunito-Bold', fontSize: 12.5, color: '#64748B', lineHeight: 18 },
  fieldLabel: { fontFamily: 'Nunito-ExtraBold', fontSize: 11, color: '#64748B', letterSpacing: 0.6 },
  input: { height: 44, backgroundColor: '#F8FAFC', borderRadius: 14, borderWidth: 1, borderColor: '#E2E8F0', paddingHorizontal: 14, fontFamily: 'Nunito-Bold', fontSize: 14, color: '#17203A' },
  chipWrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12, backgroundColor: '#F1F5F9' },
  chipActive: { backgroundColor: '#2F5FD0' },
  chipText: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#475569' },
  chipTextActive: { color: '#FFFFFF' },
  primaryBtn: { paddingVertical: 12, borderRadius: 14, backgroundColor: '#2F5FD0', alignItems: 'center', justifyContent: 'center' },
  primaryBtnText: { fontFamily: 'Nunito-ExtraBold', fontSize: 14.5, color: '#FFFFFF' },
  sevDot: { width: 11, height: 11, borderRadius: 6 },
  bubble: { maxWidth: '84%', borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10, gap: 6 },
  bubbleUser: { alignSelf: 'flex-end', backgroundColor: '#2F5FD0' },
  bubbleAi: { alignSelf: 'flex-start', backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0' },
  bubbleImage: { width: 200, height: 140, borderRadius: 12 },
  bubbleText: { fontFamily: 'Nunito-Bold', fontSize: 13.5, color: '#17203A', lineHeight: 19 },
  bubbleTime: { fontFamily: 'Nunito-Bold', fontSize: 10, color: '#94A3B8', alignSelf: 'flex-end' },
  importBtn: { backgroundColor: '#EFF6FF', borderRadius: 10, paddingVertical: 7, paddingHorizontal: 12, alignSelf: 'flex-start', borderWidth: 1, borderColor: '#BFDBFE' },
  importBtnText: { fontFamily: 'Nunito-ExtraBold', fontSize: 12, color: '#2F5FD0' },
  composerWrap: { backgroundColor: '#FFFFFF', borderTopWidth: 1, borderTopColor: '#E2E8F0', paddingHorizontal: 12, paddingTop: 10, paddingBottom: Platform.OS === 'ios' ? 28 : 12, gap: 8 },
  pendingImgRow: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#F8FAFC', borderRadius: 12, padding: 8, borderWidth: 1, borderColor: '#E2E8F0' },
  pendingThumb: { width: 38, height: 38, borderRadius: 8 },
  attachTray: { flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 8, backgroundColor: '#F8FAFC', borderRadius: 16, borderWidth: 1, borderColor: '#E2E8F0' },
  attachItem: { alignItems: 'center', gap: 4 },
  attachIcon: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  attachLabel: { fontFamily: 'Nunito-Bold', fontSize: 11.5, color: '#334155' },
  composerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  plusBtn: { width: 42, height: 42, borderRadius: 21, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' },
  chatInput: { flex: 1, height: 42, backgroundColor: '#F8FAFC', borderRadius: 21, borderWidth: 1, borderColor: '#E2E8F0', paddingHorizontal: 16, fontFamily: 'Nunito-Bold', fontSize: 14, color: '#17203A' },
  sendCircleBtn: { width: 42, height: 42, borderRadius: 21, backgroundColor: '#2F5FD0', alignItems: 'center', justifyContent: 'center' },
  weatherMetricsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  metricPill: { backgroundColor: '#FFFFFF', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10, borderWidth: 1, borderColor: '#BFDBFE' },
  metricText: { fontFamily: 'Nunito-ExtraBold', fontSize: 11.5, color: '#1E3A8A' },
  hourlyCard: { alignItems: 'center', backgroundColor: '#F8FAFC', borderRadius: 14, paddingVertical: 9, paddingHorizontal: 12, gap: 3, borderWidth: 1, borderColor: '#E2E8F0' },
  hourlyTime: { fontFamily: 'Nunito-ExtraBold', fontSize: 11, color: '#64748B' },
  hourlyTemp: { fontFamily: 'Fredoka-Bold', fontSize: 15.5, color: '#17203A' },
  hourlyProb: { fontFamily: 'Nunito-Bold', fontSize: 10.5, color: '#0284C7' },
  dailyRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  dailyDay: { width: 72, fontFamily: 'Fredoka-SemiBold', fontSize: 14, color: '#17203A' },
  dailyCond: { flex: 1, fontFamily: 'Nunito-Bold', fontSize: 12.5, color: '#64748B' },
  dailyProb: { width: 40, fontFamily: 'Nunito-Bold', fontSize: 11.5, color: '#0284C7', textAlign: 'right' },
  dailyTemp: { width: 64, fontFamily: 'Nunito-ExtraBold', fontSize: 13, color: '#17203A', textAlign: 'right' },
});
