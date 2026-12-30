import React, { useEffect, useRef, useState } from 'react';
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
import { Audio } from 'expo-av';
import { httpsCallable } from 'firebase/functions';
import { useGuardian } from '../../../context/GuardianContext';
import { functions } from '../../../core/firebase';
import { FamilyHubService } from '../../../core/FamilyHubService';
import { NotificationService } from '../../../core/NotificationService';
import { useAppDialog } from '../../components/AppDialog';
import { ModalScrollView, useModalScrollFix } from '../../components/ModalScrollView';
import { KeyboardSafeView } from '../../components/KeyboardSafeView';
import { useThemedStyles, useAppTheme, adaptColorForDark } from '../../theme';

/* ============================================================================
 * 1. FULL-CAPABILITY AI ASSISTANT CHAT (MULTI-TURN ACTIONS + VOICE MODE)
 * ==========================================================================*/
interface AiAction {
  type:
    | 'none'
    | 'add_pantry_item'
    | 'add_grocery_item'
    | 'add_task'
    | 'add_calendar_event'
    | 'add_expense'
    | 'add_subscription'
    | 'add_meal'
    | 'add_recipe'
    | 'add_note'
    | 'add_special_day'
    | 'add_timetable'
    | 'add_prescription'
    | 'add_senior_suggestion'
    | 'send_message'
    | 'start_walk_home'
    | 'toggle_ghost_mode';
  payload?: Record<string, any>;
}

interface PendingFlow {
  type: AiAction['type'];
  data: Record<string, any>;
  step: string;
}

interface ChatMsg {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  imageUri?: string;
  isVoice?: boolean;
  actionBadge?: string;
  time: string;
}

function getLocalTodayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getTodayWeekdayShort(): string {
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date().getDay()];
}

function blobToBase64(uri: string): Promise<string> {
  return new Promise((resolve, reject) => {
    fetch(uri)
      .then((res) => res.blob())
      .then((blob) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          if (typeof reader.result === 'string') {
            const commaIdx = reader.result.indexOf(',');
            resolve(commaIdx >= 0 ? reader.result.slice(commaIdx + 1) : reader.result);
          } else {
            reject(new Error('Could not read audio data.'));
          }
        };
        reader.onerror = () => reject(new Error('Failed to encode audio.'));
        reader.readAsDataURL(blob);
      })
      .catch(reject);
  });
}

function titleCase(s: string): string {
  const clean = s.trim();
  if (!clean) return clean;
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

export const AiAssistantModal: React.FC<{ visible: boolean; onClose: () => void }> = ({
  visible,
  onClose,
}) => {
  const styles = useThemedStyles(baseStyles);
  const { isDark: __isDark } = useAppTheme();
  const { modalShowTick, handleModalShow } = useModalScrollFix(visible);
  const {
    circleId,
    userProfile,
    members,
    liveWeather,
    hazards,
    safetyTimers,
    elderlyCheckIns,
    ghostMode,
    setGhostMode,
    sendMessage,
    startSafetyTimer,
  } = useGuardian();
  const { showDialog } = useAppDialog();
  const scrollRef = useRef<ScrollView | null>(null);
  const recordingRef = useRef<Audio.Recording | null>(null);
  const recTimerRef = useRef<any>(null);

  const nowStr = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  const [input, setInput] = useState('');
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [pendingImageUri, setPendingImageUri] = useState<string | null>(null);
  const [pendingFlow, setPendingFlow] = useState<PendingFlow | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [voiceModeEnabled, setVoiceModeEnabled] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);

  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: `Hi ${userProfile.name || 'there'}! I can handle anything inside OUR NEST — just type or tap the mic.\n\nTry:\n• "Add milk to pantry"\n• "Remind Sarah to take medicine at 8 PM"\n• "Add $45 groceries expense"\n• "Add eggs to shopping list"\n• "Turn on ghost mode"\n• "Where is everyone?"`,
      time: nowStr(),
    },
  ]);

  useEffect(() => {
    return () => {
      if (recTimerRef.current) clearInterval(recTimerRef.current);
      if (recordingRef.current) {
        recordingRef.current.stopAndUnloadAsync().catch(() => {});
        recordingRef.current = null;
      }
    };
  }, []);

  if (!visible) return null;

  const scrollToEnd = () => setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 90);

  const appendMsg = (msg: Omit<ChatMsg, 'id' | 'time'>) => {
    setMessages((prev) => [
      ...prev,
      {
        ...msg,
        id: `${msg.role}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        time: nowStr(),
      },
    ]);
    scrollToEnd();
  };

  // Executes ANY app action directly inside FamilyHubService / GuardianContext
  const executeAction = async (action: AiAction): Promise<string | null> => {
    if (!action || action.type === 'none') return null;
    const p = action.payload || {};
    const me = userProfile.name || 'YOU';
    const todayIso = getLocalTodayIso();

    try {
      switch (action.type) {
        case 'add_pantry_item': {
          const itemName = titleCase(String(p.name || 'Item'));
          const qty = Math.max(0.5, Number(p.quantity) || 1);
          const unit = String(p.unit || 'pcs');
          const category = (p.category || 'Dairy & Eggs') as any;
          const expiry = p.expiry && p.expiry !== 'skip' ? String(p.expiry) : undefined;
          await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
            ...prev,
            pantry: [
              {
                id: `pan-ai-${Date.now()}`,
                name: itemName,
                quantity: qty,
                unit,
                category,
                lowThreshold: 1,
                expiryDate: expiry,
                updatedAt: Date.now(),
              },
              ...(prev.pantry || []),
            ],
          }));
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          return `Added ${qty} ${unit} of ${itemName} to Pantry`;
        }

        case 'add_grocery_item': {
          const text = titleCase(String(p.name || p.text || 'Item'));
          await FamilyHubService.getInstance().updateHubData(circleId, (prev) => {
            const idx = (prev.lists || []).findIndex((l) => l.title.toLowerCase().includes('grocer'));
            const newItem = { id: `li-ai-${Date.now()}`, text, done: false };
            if (idx >= 0) {
              return {
                ...prev,
                lists: prev.lists.map((l, i) =>
                  i === idx ? { ...l, updatedAt: Date.now(), items: [newItem, ...l.items] } : l
                ),
              };
            }
            return {
              ...prev,
              lists: [
                {
                  id: `list-groceries-${Date.now()}`,
                  title: 'Weekly Groceries',
                  color: '#0EA5E9',
                  items: [newItem],
                  updatedAt: Date.now(),
                },
                ...(prev.lists || []),
              ],
            };
          });
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          return `Added "${text}" to Weekly Groceries`;
        }

        case 'add_task': {
          const taskTitle = String(p.title || 'New Task').trim();
          const assignedTo = String(p.assignedTo || me);
          const dueTime = String(p.dueTime || 'Today · 6:00 PM');
          const repeatDays: number[] | undefined = Array.isArray(p.repeatDays) ? p.repeatDays : undefined;
          const trig = new Date();
          trig.setHours(18, 0, 0, 0);
          if (trig.getTime() < Date.now()) trig.setDate(trig.getDate() + 1);
          const notifIds = await NotificationService.scheduleTaskReminder({
            title: taskTitle,
            assignedTo,
            triggerDate: trig,
            repeatRule: repeatDays?.length === 7 ? 'daily' : repeatDays?.length ? 'custom' : 'none',
            repeatDays,
          });
          await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
            ...prev,
            tasks: [
              {
                id: `task-ai-${Date.now()}`,
                title: taskTitle,
                assignedTo,
                assignedBy: me,
                dueTime,
                dueDate: todayIso,
                dueTimestamp: trig.getTime(),
                repeatRule: repeatDays?.length === 7 ? 'daily' : repeatDays?.length ? 'custom' : 'none',
                repeatDays,
                reminderEnabled: true,
                notificationId: notifIds[0],
                notificationIds: notifIds.length ? notifIds : undefined,
                done: false,
                priority: p.priority === 'urgent' ? 'urgent' : 'normal',
                createdAt: Date.now(),
              },
              ...(prev.tasks || []),
            ],
          }));
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          return `Assigned task "${taskTitle}" to ${assignedTo}`;
        }

        case 'add_calendar_event': {
          const evTitle = String(p.title || 'Family Event').trim();
          const date = String(p.date || todayIso);
          const time = String(p.time || '4:00 PM');
          await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
            ...prev,
            calendar: [
              {
                id: `cal-ai-${Date.now()}`,
                title: evTitle,
                date,
                time,
                memberName: String(p.memberName || 'All Family'),
                color: '#2F5FD0',
              },
              ...(prev.calendar || []),
            ],
          }));
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          return `Scheduled "${evTitle}" on ${date} at ${time}`;
        }

        case 'add_expense': {
          const txTitle = String(p.title || 'Expense').trim();
          const amount = Math.max(0, Number(p.amount) || 0);
          const category = String(p.category || 'Household');
          await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
            ...prev,
            budget: {
              ...prev.budget,
              transactions: [
                {
                  id: `tx-ai-${Date.now()}`,
                  title: txTitle,
                  amount,
                  type: 'expense',
                  category,
                  date: todayIso,
                  memberName: me,
                },
                ...(prev.budget?.transactions || []),
              ],
            },
          }));
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          return `Logged $${amount.toFixed(2)} expense (${txTitle})`;
        }

        case 'add_subscription': {
          const subName = String(p.name || p.title || 'Subscription').trim();
          const cost = Math.max(0, Number(p.amount) || 0);
          await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
            ...prev,
            budget: {
              ...prev.budget,
              subscriptions: [
                {
                  id: `sub-ai-${Date.now()}`,
                  name: subName,
                  amount: cost,
                  billingCycle: p.cycle === 'yearly' ? 'yearly' : p.cycle === 'weekly' ? 'weekly' : 'monthly',
                  nextBillingDate: String(p.nextBillingDate || p.nextRenewalDate || todayIso),
                  category: String(p.category || 'Other'),
                  active: true,
                },
                ...(prev.budget?.subscriptions || []),
              ],
            },
          }));
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          return `Added subscription "${subName}" ($${cost.toFixed(2)})`;
        }

        case 'add_meal': {
          const day = String(p.day || getTodayWeekdayShort());
          const slot: 'breakfast' | 'lunch' | 'dinner' =
            p.slot === 'breakfast' || p.slot === 'lunch' ? p.slot : 'dinner';
          const meal = String(p.meal || '').trim();
          if (!meal) return null;
          await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
            ...prev,
            meals: {
              ...prev.meals,
              [day]: {
                ...(prev.meals?.[day] || { breakfast: '', lunch: '', dinner: '' }),
                [slot]: meal,
              },
            },
          }));
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          return `Set ${day} ${slot} to "${meal}"`;
        }

        case 'add_recipe': {
          const rTitle = String(p.title || 'New Recipe').trim();
          await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
            ...prev,
            recipes: [
              {
                id: `rec-ai-${Date.now()}`,
                title: rTitle,
                prepTime: String(p.prepTime || '30 mins'),
                servings: String(p.servings || '4'),
                ingredients: Array.isArray(p.ingredients) ? p.ingredients : [],
                steps: String(p.steps || ''),
                addedBy: me,
              },
              ...(prev.recipes || []),
            ],
          }));
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          return `Saved recipe "${rTitle}"`;
        }

        case 'add_note': {
          const nTitle = String(p.title || 'Quick Note').trim();
          const nContent = String(p.content || '').trim();
          const isPriv = p.private === true;
          const now = Date.now();
          await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
            ...prev,
            notes: [
              {
                id: `note-ai-${now}`,
                title: nTitle,
                content: nContent,
                color: '#FEF3C7',
                category: 'General',
                pinned: false,
                createdBy: me,
                sharedWith: isPriv ? ['PRIVATE'] : ['ALL'],
                createdAt: now,
                updatedAt: now,
              },
              ...(prev.notes || []),
            ],
          }));
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          return `Saved note "${nTitle}"`;
        }

        case 'add_special_day': {
          const sTitle = String(p.title || 'Special Day').trim();
          await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
            ...prev,
            specialDays: [
              {
                id: `sd-ai-${Date.now()}`,
                title: sTitle,
                date: String(p.date || todayIso),
                emoji: String(p.emoji || '🎉'),
                category: String(p.category || 'Celebration'),
              },
              ...(prev.specialDays || []),
            ],
          }));
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          return `Added Special Day "${sTitle}"`;
        }

        case 'add_timetable': {
          const tTitle = String(p.title || 'Schedule Block').trim();
          await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
            ...prev,
            timetable: [
              {
                id: `tt-ai-${Date.now()}`,
                day: String(p.day || getTodayWeekdayShort()),
                startTime: String(p.startTime || '9:00 AM'),
                endTime: String(p.endTime || '10:00 AM'),
                title: tTitle,
                memberName: String(p.memberName || me),
                color: '#EC4899',
              },
              ...(prev.timetable || []),
            ],
          }));
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          return `Added "${tTitle}" to Timetable`;
        }

        case 'add_prescription': {
          const medName = String(p.medicationName || p.name || 'Medicine').trim();
          const dosage = String(p.dosage || '1 tablet');
          const scheduleTimes = String(p.scheduleTimes || '8:00 AM');
          const memberName = String(p.memberName || 'Senior Member');
          const reminderIds = await NotificationService.scheduleMedicineReminders({
            memberName,
            medicationName: medName,
            dosage,
            scheduleTimes,
          });
          await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
            ...prev,
            prescriptions: [
              {
                id: `rx-ai-${Date.now()}`,
                memberName,
                assignedTo: String(p.assignedTo || me),
                medicationName: medName,
                dosage,
                scheduleTimes,
                frequency: 'Daily',
                reminderEnabled: true,
                reminderIds,
                takenToday: false,
                updatedAt: Date.now(),
              },
              ...(prev.prescriptions || []),
            ],
          }));
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          return `Added medicine alarm for ${medName} (${scheduleTimes})`;
        }

        case 'add_senior_suggestion': {
          const text = String(p.text || '').trim();
          if (!text) return null;
          await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
            ...prev,
            seniorSuggestions: [
              {
                id: `sug-ai-${Date.now()}`,
                memberName: me,
                text,
                category: 'General',
                createdAt: Date.now(),
              },
              ...(prev.seniorSuggestions || []),
            ],
          }));
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          return 'Posted suggestion to Senior Care';
        }

        case 'send_message': {
          const text = String(p.text || '').trim();
          if (!text) return null;
          await sendMessage(text);
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          return 'Sent message to Family Chat';
        }

        case 'start_walk_home': {
          const dest = String(p.destinationName || 'Home');
          const mins = Math.max(5, Number(p.durationMin) || 20);
          await startSafetyTimer({
            destinationName: dest,
            durationMin: mins,
            safePin: '1234',
          });
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          return `Started ${mins}-min Walk-Home Guard to ${dest}`;
        }

        case 'toggle_ghost_mode': {
          const enable = Boolean(p.enabled);
          await setGhostMode({ ...ghostMode, enabled: enable });
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          return enable ? 'Ghost Mode turned ON' : 'Ghost Mode turned OFF';
        }

        default:
          return null;
      }
    } catch {
      return null;
    }
  };

  // Built-in multi-turn interactive agent (asks relevant follow-up questions & executes actions!)
  const runLocalAgent = async (text: string): Promise<{ reply: string; actionBadge?: string }> => {
    const q = text.trim().toLowerCase();
    const hub = await FamilyHubService.getInstance().getHubData(circleId).catch(() => null);
    const memberNames = [userProfile.name, ...members.map((m) => m.name)].filter(Boolean);

    // 0. Cancel active follow-up flow
    if (pendingFlow && /^(cancel|stop|nevermind|never mind|forget it)$/i.test(q)) {
      setPendingFlow(null);
      return { reply: 'Cancelled! What else can I help you with?' };
    }

    // 1. Continue an active multi-turn slot-filling flow!
    if (pendingFlow) {
      const flow = pendingFlow;

      if (flow.type === 'add_pantry_item' && flow.step === 'qty_and_expiry') {
        const qtyMatch = text.match(/(\d+(?:\.\d+)?)\s*([a-zA-Z]+)?/);
        const dateMatch = text.match(/(\d{4}-\d{2}-\d{2})/);
        const qty = qtyMatch ? parseFloat(qtyMatch[1]) : 1;
        const unit = qtyMatch && qtyMatch[2] && !/^skip$/i.test(qtyMatch[2]) ? qtyMatch[2] : 'pcs';
        const expiry = dateMatch ? dateMatch[1] : undefined;
        const payload: Record<string, any> = { ...flow.data, quantity: qty, unit, expiry };
        setPendingFlow(null);
        const badge = await executeAction({ type: 'add_pantry_item', payload });
        return {
          reply: `Done! I've added ${qty} ${unit} of ${payload.name}${expiry ? ` (exp. ${expiry})` : ''} to your Pantry.`,
          actionBadge: badge || undefined,
        };
      }

      if (flow.type === 'add_task' && flow.step === 'who_when') {
        const matchedMember = memberNames.find((n) => n && q.includes(n.toLowerCase()));
        const timeMatch = text.match(/(\d{1,2}(?::\d{2})?\s*(?:am|pm))/i);
        const payload: Record<string, any> = {
          ...flow.data,
          assignedTo: matchedMember || userProfile.name || 'All Family',
          dueTime: timeMatch ? `Today · ${timeMatch[1].toUpperCase()}` : 'Today · 6:00 PM',
        };
        setPendingFlow(null);
        const badge = await executeAction({ type: 'add_task', payload });
        return {
          reply: `All set! Assigned "${payload.title}" to ${payload.assignedTo} (${payload.dueTime}) with a reminder.`,
          actionBadge: badge || undefined,
        };
      }

      if (flow.type === 'add_expense' && flow.step === 'amount') {
        const moneyMatch = text.match(/\$?\s*(\d+(?:\.\d{1,2})?)/);
        if (!moneyMatch) {
          return { reply: 'How much was the expense? (e.g. "$25" or "18.50")' };
        }
        const payload: Record<string, any> = { ...flow.data, amount: parseFloat(moneyMatch[1]) };
        setPendingFlow(null);
        const badge = await executeAction({ type: 'add_expense', payload });
        return {
          reply: `Done! Logged $${Number(payload.amount).toFixed(2)} for "${payload.title}" in your Budget.`,
          actionBadge: badge || undefined,
        };
      }

      if (flow.type === 'add_calendar_event' && flow.step === 'date_time') {
        const dateMatch = text.match(/(\d{4}-\d{2}-\d{2})/);
        const timeMatch = text.match(/(\d{1,2}(?::\d{2})?\s*(?:am|pm))/i);
        const payload: Record<string, any> = {
          ...flow.data,
          date: dateMatch ? dateMatch[1] : getLocalTodayIso(),
          time: timeMatch ? timeMatch[1].toUpperCase() : '4:00 PM',
        };
        setPendingFlow(null);
        const badge = await executeAction({ type: 'add_calendar_event', payload });
        return {
          reply: `Added "${payload.title}" to Calendar on ${payload.date} at ${payload.time}.`,
          actionBadge: badge || undefined,
        };
      }

      if (flow.type === 'add_prescription' && flow.step === 'dosage_time') {
        const timeMatch = text.match(/(\d{1,2}(?::\d{2})?\s*(?:am|pm))/i);
        const payload: Record<string, any> = {
          ...flow.data,
          dosage: text.replace(timeMatch?.[0] || '', '').replace(/[,;]/g, ' ').trim() || '1 tablet',
          scheduleTimes: timeMatch ? timeMatch[1].toUpperCase() : '8:00 AM',
        };
        setPendingFlow(null);
        const badge = await executeAction({ type: 'add_prescription', payload });
        return {
          reply: `Done! Scheduled medicine alarm for ${payload.medicationName} (${payload.dosage}) at ${payload.scheduleTimes}.`,
          actionBadge: badge || undefined,
        };
      }
    }

    // 2. Detect Action Intents
    // Pantry add
    const pantryMatch = text.match(/add\s+(?:(\d+(?:\.\d+)?)\s*([a-zA-Z]+)\s+(?:of\s+)?)?(.+?)\s+to\s+(?:the\s+)?pantry/i);
    if (pantryMatch) {
      const hasQty = Boolean(pantryMatch[1]);
      const name = titleCase(pantryMatch[3].trim());
      if (hasQty) {
        const payload = { name, quantity: parseFloat(pantryMatch[1]), unit: pantryMatch[2] || 'pcs' };
        const badge = await executeAction({ type: 'add_pantry_item', payload });
        return { reply: `Added ${payload.quantity} ${payload.unit} of ${name} to your Pantry!`, actionBadge: badge || undefined };
      }
      setPendingFlow({ type: 'add_pantry_item', data: { name }, step: 'qty_and_expiry' });
      return {
        reply: `Got it — adding **${name}** to your Pantry! How much (e.g. "2 cartons", "1 kg") and an optional expiry date (YYYY-MM-DD, or say "skip")?`,
      };
    }

    // Grocery / shopping list add
    const groceryMatch = text.match(/add\s+(.+?)\s+to\s+(?:the\s+)?(?:grocer(?:y|ies)|shopping\s+list|list)/i);
    if (groceryMatch) {
      const item = titleCase(groceryMatch[1].trim());
      const badge = await executeAction({ type: 'add_grocery_item', payload: { name: item } });
      return { reply: `Added **${item}** to your Weekly Groceries list!`, actionBadge: badge || undefined };
    }

    // Ghost Mode toggle
    if (/ghost\s*mode/i.test(q)) {
      const enable = !/(off|disable|stop)/i.test(q);
      const badge = await executeAction({ type: 'toggle_ghost_mode', payload: { enabled: enable } });
      return {
        reply: enable ? 'Ghost Mode is now **ON** — your exact location is hidden.' : 'Ghost Mode is now **OFF** — sharing live location.',
        actionBadge: badge || undefined,
      };
    }

    // Walk-Home Guard
    if (/walk[\s-]*home|guard\s+timer/i.test(q)) {
      const minsMatch = q.match(/(\d+)\s*(?:min|m)/i);
      const mins = minsMatch ? parseInt(minsMatch[1], 10) : 20;
      const badge = await executeAction({ type: 'start_walk_home', payload: { destinationName: 'Home', durationMin: mins } });
      return { reply: `Walk-Home Guard started for **${mins} minutes** to Home.`, actionBadge: badge || undefined };
    }

    // Send message to Family Chat
    const msgMatch = text.match(/(?:send\s+(?:a\s+)?message|tell\s+(?:the\s+)?family|text\s+family)\s*[:,-]?\s+(.+)/i);
    if (msgMatch) {
      const msgText = msgMatch[1].trim();
      const badge = await executeAction({ type: 'send_message', payload: { text: msgText } });
      return { reply: `Sent to Family Chat: "${msgText}"`, actionBadge: badge || undefined };
    }

    // Note creation
    const noteMatch = text.match(/(?:create|add|save|take)\s+(?:a\s+)?note\s*[:,-]?\s+(.+)/i);
    if (noteMatch) {
      const content = noteMatch[1].trim();
      const badge = await executeAction({
        type: 'add_note',
        payload: { title: content.slice(0, 32), content, private: /private/i.test(q) },
      });
      return { reply: `Saved your note: "${content.slice(0, 48)}"`, actionBadge: badge || undefined };
    }

    // Expense logging
    if (/(expense|spent|\$\s*\d|bought)/i.test(q)) {
      const moneyMatch = text.match(/\$?\s*(\d+(?:\.\d{1,2})?)/);
      const titleClean = text
        .replace(/(?:add|log|record|spent|expense|bought|for|on|\$\s*\d+(?:\.\d{1,2})?)/gi, '')
        .trim() || 'Family Expense';
      if (moneyMatch) {
        const amount = parseFloat(moneyMatch[1]);
        const badge = await executeAction({
          type: 'add_expense',
          payload: { title: titleCase(titleClean), amount, category: /food|grocer|milk/i.test(q) ? 'Food' : 'Household' },
        });
        return { reply: `Logged **$${amount.toFixed(2)}** for "${titleCase(titleClean)}" in Budget!`, actionBadge: badge || undefined };
      }
      setPendingFlow({ type: 'add_expense', data: { title: titleCase(titleClean) }, step: 'amount' });
      return { reply: `Sure — how much did you spend on "${titleCase(titleClean)}"?` };
    }

    // Task / Reminder creation
    const taskMatch = text.match(/(?:remind\s+|add\s+(?:a\s+)?task\s+|assign\s+(?:a\s+)?task\s+)(.+)/i);
    if (taskMatch) {
      const body = taskMatch[1].trim();
      const timeMatch = text.match(/(\d{1,2}(?::\d{2})?\s*(?:am|pm))/i);
      const matchedMember = memberNames.find((n) => n && body.toLowerCase().includes(n.toLowerCase()));
      if (/medicine|pill|rx|tablet/i.test(body)) {
        const medClean = body.replace(/(?:to\s+take|medicine|at\s+\d{1,2}(?::\d{2})?\s*(?:am|pm))/gi, '').trim() || 'Medicine';
        setPendingFlow({
          type: 'add_prescription',
          data: { memberName: matchedMember || 'Senior Member', medicationName: titleCase(medClean) },
          step: 'dosage_time',
        });
        return {
          reply: `Adding a medicine alarm for **${titleCase(medClean)}**! What dosage and time(s) (e.g. "1 tablet, 8:00 AM")?`,
        };
      }
      if (timeMatch || matchedMember) {
        const payload = {
          title: body,
          assignedTo: matchedMember || userProfile.name || 'All Family',
          dueTime: timeMatch ? `Today · ${timeMatch[1].toUpperCase()}` : 'Today · 6:00 PM',
        };
        const badge = await executeAction({ type: 'add_task', payload });
        return { reply: `Task added: "${body}" for ${payload.assignedTo} (${payload.dueTime}).`, actionBadge: badge || undefined };
      }
      setPendingFlow({ type: 'add_task', data: { title: body }, step: 'who_when' });
      return { reply: `Who should do "${body}" and at what time (e.g. "Sarah at 5 PM")?` };
    }

    // Calendar event creation
    const calMatch = text.match(/(?:schedule|add\s+(?:an?\s+)?event)\s+(.+)/i);
    if (calMatch) {
      const titleClean = calMatch[1].trim();
      const dateMatch = text.match(/(\d{4}-\d{2}-\d{2})/);
      const timeMatch = text.match(/(\d{1,2}(?::\d{2})?\s*(?:am|pm))/i);
      if (dateMatch || timeMatch) {
        const payload = {
          title: titleClean,
          date: dateMatch ? dateMatch[1] : getLocalTodayIso(),
          time: timeMatch ? timeMatch[1].toUpperCase() : '4:00 PM',
        };
        const badge = await executeAction({ type: 'add_calendar_event', payload });
        return { reply: `Scheduled "${titleClean}" on ${payload.date} at ${payload.time}.`, actionBadge: badge || undefined };
      }
      setPendingFlow({ type: 'add_calendar_event', data: { title: titleClean }, step: 'date_time' });
      return { reply: `When should I schedule "${titleClean}"? (e.g. "2026-12-30 at 5:30 PM")` };
    }

    // Meal setter
    const mealMatch = text.match(/(?:set|plan)\s+(breakfast|lunch|dinner)\s+(?:to|as|for)\s+(.+)/i);
    if (mealMatch) {
      const slot = mealMatch[1].toLowerCase() as 'breakfast' | 'lunch' | 'dinner';
      const meal = titleCase(mealMatch[2].trim());
      const badge = await executeAction({ type: 'add_meal', payload: { day: getTodayWeekdayShort(), slot, meal } });
      return { reply: `Set today's **${slot}** to **${meal}**!`, actionBadge: badge || undefined };
    }

    // 3. Live Read Queries
    if (/where|location|everyone|find|battery/i.test(q)) {
      if (members.length === 0) return { reply: 'No other members are currently in your nest.' };
      const lines = members.map((m) => {
        const batt = m.last_location?.battery_percentage;
        const loc = m.status_text || m.location_name || 'Active';
        return `• ${m.name}: ${loc}${batt !== undefined ? ` (${batt}%)` : ''}`;
      });
      return { reply: `Live circle locations:\n${lines.join('\n')}` };
    }

    if (/weather|rain|temp|forecast|storm/i.test(q)) {
      if (!liveWeather) return { reply: 'Weather is still syncing. Refresh Weather & Radar on the map.' };
      const todayDaily = liveWeather.daily?.[0];
      const range = todayDaily ? ` (High ${todayDaily.maxC}°C / Low ${todayDaily.minC}°C, ${todayDaily.precipProb}% rain)` : '';
      return {
        reply: `${liveWeather.temperatureC}°C, ${liveWeather.condition}${range}. Wind ${liveWeather.windKmh} km/h, humidity ${liveWeather.humidityPct}%.`,
      };
    }

    if (/pantry|stock/i.test(q)) {
      const items = hub?.pantry || [];
      if (items.length === 0) return { reply: 'Your Pantry is empty right now. Say "Add milk to pantry" to start!' };
      return {
        reply: `Pantry (${items.length} items):\n${items.slice(0, 8).map((p) => `• ${p.name}: ${p.quantity} ${p.unit}`).join('\n')}`,
      };
    }

    if (/dinner|meal|lunch|breakfast/i.test(q)) {
      const weekday = getTodayWeekdayShort();
      const plan = hub?.meals?.[weekday];
      if (!plan) return { reply: `No meal plan set for ${weekday} yet. Say "Set dinner to pasta"!` };
      return {
        reply: `${weekday} meals:\n• Breakfast: ${plan.breakfast || '—'}\n• Lunch: ${plan.lunch || '—'}\n• Dinner: ${plan.dinner || '—'}`,
      };
    }

    if (/budget|spend|spent|money|limit/i.test(q)) {
      if (!hub) return { reply: 'Budget is unavailable right now.' };
      const spent = hub.budget.transactions.filter((t) => t.type === 'expense').reduce((a, b) => a + b.amount, 0);
      const rem = Math.max(0, hub.budget.monthlyLimit - spent);
      return {
        reply: `Budget snapshot:\n• Limit: $${hub.budget.monthlyLimit.toFixed(0)}\n• Spent: $${spent.toFixed(2)}\n• Remaining: $${rem.toFixed(2)}`,
      };
    }

    if (/task|chore|todo/i.test(q)) {
      const open = (hub?.tasks || []).filter((t) => !t.done);
      if (open.length === 0) return { reply: 'All tasks are completed!' };
      return {
        reply: `${open.length} open task(s):\n${open.slice(0, 6).map((t) => `• ${t.title} (${t.assignedTo})`).join('\n')}`,
      };
    }

    if (/summary|pulse|today|schedule|calendar/i.test(q)) {
      const openTasks = (hub?.tasks || []).filter((t) => !t.done).length;
      const activeTimers = safetyTimers.filter((t) => t.status === 'ACTIVE' || t.status === 'ESCALATED').length;
      const overdue = elderlyCheckIns.filter((c) => c.status === 'OVERDUE').length;
      return {
        reply: `Daily summary:\n• ${members.length} members tracked\n• ${openTasks} open task(s)\n• ${(hub?.pantry || []).length} pantry item(s)\n• ${activeTimers} active Walk-Home timer(s)\n• ${overdue} overdue senior check-in(s)\n• ${hazards.length} active hazard(s)`,
      };
    }

    return {
      reply: 'I can do anything in OUR NEST! Try:\n• "Add milk to pantry"\n• "Add eggs to groceries"\n• "Remind Sarah to stretch at 5 PM"\n• "Log $32 fuel expense"\n• "Set dinner to pasta"\n• "Create note: WiFi password is..."\n• "Turn on ghost mode"\n• "Start 20 min walk home"',
    };
  };

  const buildContextSnapshot = async () => {
    const hub = await FamilyHubService.getInstance().getHubData(circleId).catch(() => null);
    return {
      user: userProfile.name,
      members: members.map((m) => ({ name: m.name, location: m.location_name, battery: m.last_location?.battery_percentage })),
      today: getLocalTodayIso(),
      weekday: getTodayWeekdayShort(),
      pantryCount: hub?.pantry?.length || 0,
      openTasks: (hub?.tasks || []).filter((t) => !t.done).map((t) => t.title).slice(0, 8),
      weather: liveWeather ? `${liveWeather.temperatureC}°C ${liveWeather.condition}` : null,
      ghostMode: ghostMode.enabled,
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

    appendMsg({ role: 'user', text: clean || 'Attached image', imageUri: img || undefined });
    setIsBusy(true);

    try {
      // Try Cloud Gemini AI Assistant first (if GEMINI_API_KEY is configured server-side)
      if (!pendingFlow && clean) {
        try {
          const fn = httpsCallable(functions, 'aiFamilyAssistant');
          const context = await buildContextSnapshot();
          const res: any = await fn({
            message: clean,
            history: messages.slice(-8).map((m) => ({ role: m.role, text: m.text })),
            context,
          });
          if (res?.data && res.data.fallbackToLocal === false) {
            const badge = await executeAction(res.data.action);
            appendMsg({
              role: 'assistant',
              text: String(res.data.reply || 'Done!'),
              actionBadge: badge || undefined,
            });
            return;
          }
        } catch {}
      }

      // Built-in multi-turn interactive agent (always works offline/without API key!)
      const localRes = await runLocalAgent(clean);
      appendMsg({
        role: 'assistant',
        text: localRes.reply,
        actionBadge: localRes.actionBadge,
      });
    } finally {
      setIsBusy(false);
    }
  };

  // Voice Mode Recording Handlers
  const startVoiceRecording = async () => {
    try {
      const perm = await Audio.requestPermissionsAsync();
      if (!perm.granted) {
        showDialog({
          title: 'Microphone Permission',
          message: 'Allow microphone access to speak commands to the AI Assistant.',
          type: 'warning',
        });
        return;
      }
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
      });
      const { recording } = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY
      );
      recordingRef.current = recording;
      setIsRecording(true);
      setRecSeconds(0);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      recTimerRef.current = setInterval(() => {
        setRecSeconds((s) => s + 1);
      }, 1000);
    } catch {
      showDialog({
        title: 'Voice Unavailable',
        message: 'Could not start audio recording on this device.',
        type: 'warning',
      });
    }
  };

  const cancelVoiceRecording = async () => {
    if (recTimerRef.current) {
      clearInterval(recTimerRef.current);
      recTimerRef.current = null;
    }
    const rec = recordingRef.current;
    recordingRef.current = null;
    setIsRecording(false);
    setRecSeconds(0);
    if (rec) {
      await rec.stopAndUnloadAsync().catch(() => {});
    }
  };

  const finishAndSendVoice = async () => {
    if (recTimerRef.current) {
      clearInterval(recTimerRef.current);
      recTimerRef.current = null;
    }
    const rec = recordingRef.current;
    recordingRef.current = null;
    setIsRecording(false);
    const dur = recSeconds;
    setRecSeconds(0);
    if (!rec) return;

    setIsBusy(true);
    try {
      await rec.stopAndUnloadAsync();
      const uri = rec.getURI();
      if (!uri) return;
      const audioBase64 = await blobToBase64(uri);
      const context = await buildContextSnapshot();

      try {
        const fn = httpsCallable(functions, 'aiFamilyAssistant');
        const res: any = await fn({
          audioBase64,
          audioMimeType: 'audio/mp4',
          history: messages.slice(-8).map((m) => ({ role: m.role, text: m.text })),
          context,
        });
        if (res?.data && res.data.fallbackToLocal === false) {
          const spoken = String(res.data.transcript || '').trim() || `Voice command (${dur}s)`;
          appendMsg({ role: 'user', text: spoken, isVoice: true });
          const badge = await executeAction(res.data.action);
          appendMsg({
            role: 'assistant',
            text: String(res.data.reply || 'Done!'),
            actionBadge: badge || undefined,
          });
          return;
        }
      } catch {}

      appendMsg({ role: 'user', text: `Voice command (${dur}s)`, isVoice: true });
      appendMsg({
        role: 'assistant',
        text: 'Voice audio captured! To enable live cloud voice transcription & execution, set GEMINI_API_KEY in Firebase Functions (`firebase functions:secrets:set GEMINI_API_KEY`). Meanwhile, you can tap your keyboard microphone to dictate directly into the chat box!',
      });
    } finally {
      setIsBusy(false);
    }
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
    appendMsg({
      role: 'assistant',
      text: addedCount > 0
        ? `Added ${addedCount} unique meal & recipe item${addedCount === 1 ? '' : 's'} to Weekly Groceries.`
        : 'All meal plan and recipe ingredients are already in your Weekly Groceries list.',
    });
  };

  const formatSec = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

  return (
    <Modal visible={visible} animationType="slide" statusBarTranslucent={true} onRequestClose={onClose} onShow={handleModalShow}>
      <KeyboardSafeView style={styles.container}>
        <StatusBar barStyle={__isDark ? "light-content" : "dark-content"} backgroundColor={__isDark ? "#131C31" : "#FFFFFF"} />
        <View style={styles.header}>
          <TouchableOpacity style={styles.iconCircleBtn} onPress={onClose}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={__isDark ? '#F1F5F9' : '#17203A'} strokeWidth={2.4}>
              <Path d="M18 6L6 18M6 6l12 12" />
            </Svg>
          </TouchableOpacity>
          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>AI Assistant</Text>
            <Text style={styles.headerSub}>
              {voiceModeEnabled ? 'Voice Mode Ready' : 'Ask or command anything'}
            </Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            <TouchableOpacity
              style={[styles.iconCircleBtn, voiceModeEnabled && { backgroundColor: '#2F5FD0' }]}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setVoiceModeEnabled((v) => !v);
              }}
            >
              <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={voiceModeEnabled ? '#FFFFFF' : (__isDark ? '#F1F5F9' : '#17203A')} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                <Path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                <Path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v4M8 23h8" />
              </Svg>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.iconCircleBtn}
              onPress={() => {
                setPendingFlow(null);
                setMessages([{ id: `reset-${Date.now()}`, role: 'assistant', text: 'Chat cleared. How can I help?', time: nowStr() }]);
              }}
            >
              <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#64748B" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                <Path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
              </Svg>
            </TouchableOpacity>
          </View>
        </View>

        <ModalScrollView refreshTrigger={modalShowTick}
          ref={scrollRef}
          style={{ flex: 1, paddingHorizontal: 16, paddingTop: 14 }}
          nestedScrollEnabled={true}
          keyboardShouldPersistTaps="handled"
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
              {m.isVoice && (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                  <Svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke={m.role === 'user' ? '#DBEAFE' : '#2F5FD0'} strokeWidth={2.4}>
                    <Path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                    <Path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                  </Svg>
                  <Text style={{ fontFamily: 'Nunito-ExtraBold', fontSize: 10.5, color: m.role === 'user' ? '#DBEAFE' : '#2F5FD0' }}>
                    VOICE COMMAND
                  </Text>
                </View>
              )}
              <Text style={[styles.bubbleText, m.role === 'user' && { color: '#FFFFFF' }]}>{m.text}</Text>
              {m.actionBadge && (
                <View style={styles.actionDoneBadge}>
                  <Text style={styles.actionDoneText}>✓ {m.actionBadge}</Text>
                </View>
              )}
              <Text style={[styles.bubbleTime, m.role === 'user' && { color: '#DBEAFE' }]}>{m.time}</Text>
            </View>
          ))}
          {isBusy && (
            <View style={[styles.bubble, styles.bubbleAi, { flexDirection: 'row', alignItems: 'center', gap: 8 }]}>
              <ActivityIndicator size="small" color="#2F5FD0" />
              <Text style={styles.cardSub}>Thinking...</Text>
            </View>
          )}
        </ModalScrollView>

        {/* Bottom Composer with Voice Mode Recorder */}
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

          {isRecording ? (
            <View style={styles.recordingBar}>
              <TouchableOpacity style={styles.recCancelBtn} onPress={cancelVoiceRecording}>
                <Text style={styles.recCancelText}>Cancel</Text>
              </TouchableOpacity>
              <View style={styles.recCenter}>
                <View style={styles.recRedDot} />
                <Text style={styles.recStatusText}>Listening · {formatSec(recSeconds)}</Text>
              </View>
              <TouchableOpacity style={styles.recSendBtn} onPress={finishAndSendVoice}>
                <Text style={styles.recSendText}>Send Voice</Text>
              </TouchableOpacity>
            </View>
          ) : voiceModeEnabled ? (
            <View style={styles.voiceModePanel}>
              <TouchableOpacity
                style={styles.bigMicBtn}
                onPress={startVoiceRecording}
                activeOpacity={0.85}
              >
                <Svg width={28} height={28} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round">
                  <Path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                  <Path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v4M8 23h8" />
                </Svg>
              </TouchableOpacity>
              <Text style={styles.voiceModeHint}>Tap to speak a command (e.g. "Add milk to pantry")</Text>
              <TouchableOpacity onPress={() => setVoiceModeEnabled(false)}>
                <Text style={{ fontFamily: 'Nunito-ExtraBold', fontSize: 12, color: '#2F5FD0' }}>Switch to keyboard</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.composerRow}>
              <TouchableOpacity
                style={[styles.plusBtn, showAttachMenu && { backgroundColor: '#2F5FD0' }]}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  setShowAttachMenu(!showAttachMenu);
                }}
              >
                <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={showAttachMenu ? '#FFFFFF' : (__isDark ? '#F1F5F9' : '#17203A')} strokeWidth={2.5} strokeLinecap="round">
                  <Path d={showAttachMenu ? 'M18 6L6 18M6 6l12 12' : 'M12 5v14M5 12h14'} />
                </Svg>
              </TouchableOpacity>
              <TextInput
                style={styles.chatInput}
                placeholder="Ask or command AI..."
                placeholderTextColor="#94A3B8"
                value={input}
                onChangeText={setInput}
                onSubmitEditing={() => handleSend()}
                returnKeyType="send"
              />
              <TouchableOpacity style={styles.micCircleBtn} onPress={startVoiceRecording}>
                <Svg width={19} height={19} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round">
                  <Path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                  <Path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v4M8 23h8" />
                </Svg>
              </TouchableOpacity>
              <TouchableOpacity style={styles.sendCircleBtn} onPress={() => handleSend()}>
                <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
                  <Path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z" />
                </Svg>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </KeyboardSafeView>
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
  const styles = useThemedStyles(baseStyles);
  const { isDark: __isDark } = useAppTheme();
  const { modalShowTick, handleModalShow } = useModalScrollFix(visible);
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
    <Modal visible={visible} animationType="slide" statusBarTranslucent={true} onRequestClose={onClose} onShow={handleModalShow}>
      <KeyboardSafeView style={styles.container}>
        <StatusBar barStyle={__isDark ? "light-content" : "dark-content"} backgroundColor={__isDark ? "#131C31" : "#FFFFFF"} />
        <View style={styles.header}>
          <TouchableOpacity style={styles.iconCircleBtn} onPress={onClose}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={__isDark ? '#F1F5F9' : '#17203A'} strokeWidth={2.4}>
              <Path d="M18 6L6 18M6 6l12 12" />
            </Svg>
          </TouchableOpacity>
          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>Weather &amp; Hazards</Text>
            <Text style={styles.headerSub}>Live Open-Meteo &amp; radar</Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TouchableOpacity style={[styles.iconCircleBtn, { backgroundColor: adaptColorForDark('#DBEAFE', __isDark, 'input') }]} onPress={handleRefresh}>
              {isRefreshing ? (
                <ActivityIndicator size="small" color="#2563EB" />
              ) : (
                <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#2563EB" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round">
                  <Path d="M23 4v6h-6M1 20v-6h6" />
                  <Path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
                </Svg>
              )}
            </TouchableOpacity>
            <TouchableOpacity style={[styles.iconCircleBtn, { backgroundColor: adaptColorForDark('#FEF3C7', __isDark, 'input') }]} onPress={() => setIsReporting(!isReporting)}>
              <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#D97706" strokeWidth={2.5}>
                <Path d={isReporting ? 'M18 6L6 18M6 6l12 12' : 'M12 5v14M5 12h14'} />
              </Svg>
            </TouchableOpacity>
          </View>
        </View>

        <ModalScrollView refreshTrigger={modalShowTick} style={styles.body} nestedScrollEnabled={true} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 64, gap: 12 }}>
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
        </ModalScrollView>
      </KeyboardSafeView>
    </Modal>
  );
};

const baseStyles = StyleSheet.create({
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
  actionDoneBadge: {
    backgroundColor: '#DCFCE7',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 5,
    alignSelf: 'flex-start',
  },
  actionDoneText: { fontFamily: 'Nunito-ExtraBold', fontSize: 11.5, color: '#047857' },
  composerWrap: { backgroundColor: '#FFFFFF', borderTopWidth: 1, borderTopColor: '#E2E8F0', paddingHorizontal: 12, paddingTop: 10, paddingBottom: Platform.OS === 'ios' ? 28 : 12, gap: 8 },
  pendingImgRow: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#F8FAFC', borderRadius: 12, padding: 8, borderWidth: 1, borderColor: '#E2E8F0' },
  pendingThumb: { width: 38, height: 38, borderRadius: 8 },
  attachTray: { flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 8, backgroundColor: '#F8FAFC', borderRadius: 16, borderWidth: 1, borderColor: '#E2E8F0' },
  attachItem: { alignItems: 'center', gap: 4 },
  attachIcon: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  attachLabel: { fontFamily: 'Nunito-Bold', fontSize: 11.5, color: '#334155' },
  composerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  plusBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' },
  chatInput: { flex: 1, height: 42, backgroundColor: '#F8FAFC', borderRadius: 21, borderWidth: 1, borderColor: '#E2E8F0', paddingHorizontal: 14, fontFamily: 'Nunito-Bold', fontSize: 14, color: '#17203A' },
  micCircleBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#EFF6FF', borderWidth: 1, borderColor: '#BFDBFE', alignItems: 'center', justifyContent: 'center' },
  sendCircleBtn: { width: 42, height: 42, borderRadius: 21, backgroundColor: '#2F5FD0', alignItems: 'center', justifyContent: 'center' },
  recordingBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FEF2F2',
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1.5,
    borderColor: '#FECACA',
  },
  recCancelBtn: { paddingHorizontal: 10, paddingVertical: 6 },
  recCancelText: { fontFamily: 'Nunito-ExtraBold', fontSize: 13, color: '#64748B' },
  recCenter: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  recRedDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#EF4444' },
  recStatusText: { fontFamily: 'Fredoka-SemiBold', fontSize: 15, color: '#DC2626' },
  recSendBtn: { backgroundColor: '#2F5FD0', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 7 },
  recSendText: { fontFamily: 'Nunito-ExtraBold', fontSize: 13, color: '#FFFFFF' },
  voiceModePanel: { alignItems: 'center', paddingVertical: 10, gap: 8 },
  bigMicBtn: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#2F5FD0',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    shadowColor: '#2F5FD0',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
  },
  voiceModeHint: { fontFamily: 'Nunito-Bold', fontSize: 12.5, color: '#475569', textAlign: 'center' },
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
