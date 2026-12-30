import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Platform,
  StatusBar,
  Image,
  Share,
  Switch,
} from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import {
  FamilyBudgetData,
  FamilyDocument,
  FamilyHubService,
  FamilySubscription,
} from '../../../core/FamilyHubService';
import { FirebaseService } from '../../../core/firebase';
import { useAppDialog } from '../../components/AppDialog';
import { ModalScrollView, useModalScrollFix } from '../../components/ModalScrollView';
import { useThemedStyles, useAppTheme, adaptColorForDark } from '../../theme';

interface HubModalBaseProps {
  visible: boolean;
  circleId: string;
  userName: string;
  onClose: () => void;
}

const BUDGET_CATEGORIES = ['Food', 'Transport', 'Household', 'Health', 'Education', 'Allowance', 'Fun', 'Other'];
const DONUT_COLORS = ['#10B981', '#2F5FD0', '#F59E0B', '#EC4899', '#8B5CF6', '#0EA5E9', '#EF4444', '#64748B'];
const SUB_PRESETS: Array<{ name: string; amount: number; cycle: 'monthly' | 'yearly' | 'weekly'; category: string }> = [
  { name: 'Netflix', amount: 15.99, cycle: 'monthly', category: 'Fun' },
  { name: 'Spotify Family', amount: 16.99, cycle: 'monthly', category: 'Fun' },
  { name: 'iCloud+', amount: 2.99, cycle: 'monthly', category: 'Household' },
  { name: 'Internet', amount: 65, cycle: 'monthly', category: 'Household' },
  { name: 'Gym', amount: 39, cycle: 'monthly', category: 'Health' },
  { name: 'School Bus', amount: 45, cycle: 'monthly', category: 'Education' },
];

/* ============================================================================
 * 3. FAMILY BUDGET MODAL (Hooks safely before early return!)
 * ==========================================================================*/
export const BudgetModal: React.FC<HubModalBaseProps & { budget: FamilyBudgetData }> = ({
  visible,
  circleId,
  userName,
  budget,
  onClose,
}) => {
  const styles = useThemedStyles(baseStyles);
  const { isDark: __isDark } = useAppTheme();
  const { modalShowTick, handleModalShow } = useModalScrollFix(visible);
  const { showDialog } = useAppDialog();
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [type, setType] = useState<'expense' | 'income'>('expense');
  const [category, setCategory] = useState('Food');
  const [txFilter, setTxFilter] = useState<'all' | 'expense' | 'income'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [budgetTab, setBudgetTab] = useState<'spending' | 'subscriptions'>('spending');
  const [isAddingSub, setIsAddingSub] = useState(false);
  const [subName, setSubName] = useState('');
  const [subAmount, setSubAmount] = useState('');
  const [subCycle, setSubCycle] = useState<'monthly' | 'yearly' | 'weekly'>('monthly');
  const [subNextDate, setSubNextDate] = useState(new Date().toISOString().split('T')[0]);
  const [subCategory, setSubCategory] = useState('Household');

  const transactions = budget?.transactions || [];
  const subscriptions: FamilySubscription[] = budget?.subscriptions || [];
  const monthlyLimit = Number(budget?.monthlyLimit) || 2500;

  const categoryEntries = useMemo(() => {
    const map: Record<string, number> = {};
    transactions
      .filter((t) => t.type === 'expense')
      .forEach((t) => {
        const cat = t.category || 'Other';
        map[cat] = (map[cat] || 0) + (Number(t.amount) || 0);
      });
    return Object.entries(map).sort((a, b) => b[1] - a[1]);
  }, [transactions]);

  const memberSpendEntries = useMemo(() => {
    const map: Record<string, number> = {};
    transactions
      .filter((t) => t.type === 'expense')
      .forEach((t) => {
        const m = t.memberName || 'Family';
        map[m] = (map[m] || 0) + (Number(t.amount) || 0);
      });
    return Object.entries(map).sort((a, b) => b[1] - a[1]);
  }, [transactions]);

  if (!visible) return null;

  const totalSpent = transactions
    .filter((t) => t.type === 'expense')
    .reduce((acc, t) => acc + (Number(t.amount) || 0), 0);
  const totalIncome = transactions
    .filter((t) => t.type === 'income')
    .reduce((acc, t) => acc + (Number(t.amount) || 0), 0);
  const totalBudgetPool = Math.max(1, monthlyLimit + totalIncome);
  const remaining = Math.max(0, monthlyLimit + totalIncome - totalSpent);
  const pct = Math.min(100, Math.round((totalSpent / Math.max(1, monthlyLimit)) * 100));

  const visibleTransactions = transactions.filter((tx) => {
    if (txFilter !== 'all' && tx.type !== txFilter) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      (tx.title || '').toLowerCase().includes(q) ||
      (tx.category || '').toLowerCase().includes(q) ||
      (tx.memberName || '').toLowerCase().includes(q)
    );
  });

  const DONUT_SIZE = 128;
  const RADIUS = 46;
  const STROKE = 16;
  const CIRC = 2 * Math.PI * RADIUS;
  let runningOffset = 0;

  const handleShareSummary = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const cats = categoryEntries.slice(0, 5).map(([k, v]) => `• ${k}: $${v.toFixed(2)}`).join('\n');
    try {
      await Share.share({
        title: 'OUR NEST Monthly Budget Summary',
        message: `Monthly Budget Summary\nLimit: $${monthlyLimit.toFixed(2)}\nSpent: $${totalSpent.toFixed(2)}\nExtra Income: $${totalIncome.toFixed(2)}\nRemaining: $${remaining.toFixed(2)}\n\nTop Categories:\n${cats || 'No expenses yet'}\n\n— OUR NEST`,
      });
    } catch {}
  };

  const handleEditLimit = () => {
    showDialog({
      title: 'Monthly Budget Limit',
      message: 'Enter new monthly budget target ($):',
      type: 'prompt',
      inputPlaceholder: String(monthlyLimit),
      buttons: [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Save',
          onPress: async (val) => {
            const num = parseFloat(val || '');
            if (isNaN(num) || num <= 0) return;
            await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
              ...prev,
              budget: { ...prev.budget, monthlyLimit: num },
            }));
          },
        },
      ],
    });
  };

  const handleAddTx = async () => {
    const val = parseFloat(amount);
    if (!title.trim() || isNaN(val) || val <= 0) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      budget: {
        ...prev.budget,
        transactions: [
          {
            id: `tx-${Date.now()}`,
            title: title.trim(),
            amount: val,
            type,
            category,
            date: new Date().toISOString().split('T')[0],
            memberName: userName,
          },
          ...prev.budget.transactions,
        ],
      },
    }));
    setTitle('');
    setAmount('');
    setIsAdding(false);
  };

  const handleDeleteTx = async (id: string) => {
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      budget: {
        ...prev.budget,
        transactions: prev.budget.transactions.filter((t) => t.id !== id),
      },
    }));
  };

  const monthlySubTotal = subscriptions
    .filter((s) => s.active)
    .reduce((acc, s) => {
      const amt = Number(s.amount) || 0;
      if (s.billingCycle === 'yearly') return acc + amt / 12;
      if (s.billingCycle === 'weekly') return acc + amt * 4.33;
      return acc + amt;
    }, 0);
  const yearlySubTotal = monthlySubTotal * 12;

  const handleSaveSubscription = async (preset?: (typeof SUB_PRESETS)[number]) => {
    const finalName = preset ? preset.name : subName.trim();
    const finalAmt = preset ? preset.amount : parseFloat(subAmount);
    if (!finalName || isNaN(finalAmt) || finalAmt <= 0) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const newSub: FamilySubscription = {
      id: `sub-${Date.now()}-${Math.floor(Math.random() * 100)}`,
      name: finalName,
      amount: finalAmt,
      billingCycle: preset ? preset.cycle : subCycle,
      nextBillingDate: subNextDate.trim() || new Date().toISOString().split('T')[0],
      category: preset ? preset.category : subCategory,
      active: true,
    };
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      budget: {
        ...prev.budget,
        subscriptions: [newSub, ...(prev.budget.subscriptions || [])],
      },
    }));
    if (!preset) {
      setSubName('');
      setSubAmount('');
      setIsAddingSub(false);
    }
  };

  const handleToggleSubActive = async (id: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      budget: {
        ...prev.budget,
        subscriptions: (prev.budget.subscriptions || []).map((s) =>
          s.id === id ? { ...s, active: !s.active } : s
        ),
      },
    }));
  };

  const handleLogSubPayment = async (sub: FamilySubscription) => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      budget: {
        ...prev.budget,
        transactions: [
          {
            id: `tx-sub-${Date.now()}`,
            title: `${sub.name} (${sub.billingCycle})`,
            amount: sub.amount,
            type: 'expense',
            category: sub.category || 'Household',
            date: new Date().toISOString().split('T')[0],
            memberName: userName,
          },
          ...prev.budget.transactions,
        ],
      },
    }));
    showDialog({
      title: 'Payment Logged',
      message: `Recorded $${Number(sub.amount).toFixed(2)} expense for ${sub.name}.`,
      type: 'success',
    });
  };

  const handleDeleteSub = async (id: string) => {
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      budget: {
        ...prev.budget,
        subscriptions: (prev.budget.subscriptions || []).filter((s) => s.id !== id),
      },
    }));
  };

  return (
    <Modal visible={visible} animationType="slide" statusBarTranslucent={true} onRequestClose={onClose} onShow={handleModalShow}>
      <View style={styles.container}>
        <StatusBar barStyle={__isDark ? "light-content" : "dark-content"} backgroundColor={__isDark ? "#131C31" : "#FFFFFF"} />
        <View style={styles.header}>
          <TouchableOpacity style={styles.iconCircleBtn} onPress={onClose}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={__isDark ? '#F1F5F9' : '#17203A'} strokeWidth={2.4}>
              <Path d="M18 6L6 18M6 6l12 12" />
            </Svg>
          </TouchableOpacity>
          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>Family Budget</Text>
            <Text style={styles.headerSub}>Charts, categories &amp; allowance</Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TouchableOpacity style={[styles.iconCircleBtn, { backgroundColor: adaptColorForDark('#EFF6FF', __isDark, 'input') }]} onPress={handleShareSummary}>
              <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                <Path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
                <Path d="M16 6l-4-4-4 4M12 2v13" />
              </Svg>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.iconCircleBtn, { backgroundColor: adaptColorForDark('#DCFCE7', __isDark, 'input') }]}
              onPress={() => {
                if (budgetTab === 'spending') setIsAdding(!isAdding);
                else setIsAddingSub(!isAddingSub);
              }}
            >
              <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#059669" strokeWidth={2.5}>
                <Path d={(budgetTab === 'spending' ? isAdding : isAddingSub) ? 'M18 6L6 18M6 6l12 12' : 'M12 5v14M5 12h14'} />
              </Svg>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.segTabBar}>
          <TouchableOpacity
            style={[styles.segTabBtn, budgetTab === 'spending' && styles.segTabBtnActive]}
            onPress={() => setBudgetTab('spending')}
          >
            <Text style={[styles.segTabText, budgetTab === 'spending' && styles.segTabTextActive]}>
              Spending &amp; Charts
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.segTabBtn, budgetTab === 'subscriptions' && styles.segTabBtnActive]}
            onPress={() => setBudgetTab('subscriptions')}
          >
            <Text style={[styles.segTabText, budgetTab === 'subscriptions' && styles.segTabTextActive]}>
              Subscriptions ({subscriptions.length})
            </Text>
          </TouchableOpacity>
        </View>

        <ModalScrollView refreshTrigger={modalShowTick}
          style={styles.body}
          nestedScrollEnabled={true}
          keyboardShouldPersistTaps="handled"
           contentContainerStyle={{ padding: 16, paddingBottom: 64, gap: 12 }}>
          {budgetTab === 'subscriptions' ? (
            <>
              <View style={styles.card}>
                <View style={styles.cardHeaderRow}>
                  <View>
                    <Text style={styles.subLabel}>Monthly Recurring Total</Text>
                    <Text style={styles.bigAmount}>${monthlySubTotal.toFixed(2)}</Text>
                  </View>
                  <View style={styles.limitPill}>
                    <Text style={styles.limitPillText}>
                      {subscriptions.filter((s) => s.active).length} active
                    </Text>
                  </View>
                </View>
                <Text style={styles.subLabel}>Projected Yearly: ${yearlySubTotal.toFixed(0)} / year</Text>
              </View>

              {isAddingSub && (
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Add Subscription</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                    {SUB_PRESETS.map((p) => (
                      <TouchableOpacity key={p.name} style={styles.presetChip} onPress={() => handleSaveSubscription(p)}>
                        <Text style={styles.presetChipText}>+ {p.name} (${p.amount})</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                  <TextInput
                    style={styles.fullInput}
                    placeholder="Service name (e.g. Netflix, Wi-Fi)"
                    placeholderTextColor="#94A3B8"
                    value={subName}
                    onChangeText={setSubName}
                  />
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <TextInput
                      style={[styles.fullInput, { flex: 1 }]}
                      placeholder="Amount ($)"
                      placeholderTextColor="#94A3B8"
                      keyboardType="decimal-pad"
                      value={subAmount}
                      onChangeText={setSubAmount}
                    />
                    <TextInput
                      style={[styles.fullInput, { flex: 1 }]}
                      placeholder="Renewal YYYY-MM-DD"
                      placeholderTextColor="#94A3B8"
                      value={subNextDate}
                      onChangeText={setSubNextDate}
                    />
                  </View>
                  <View style={styles.chipWrapRow}>
                    {(['weekly', 'monthly', 'yearly'] as const).map((c) => (
                      <TouchableOpacity
                        key={c}
                        style={[styles.chip, subCycle === c && styles.chipActive]}
                        onPress={() => setSubCycle(c)}
                      >
                        <Text style={[styles.chipText, subCycle === c && styles.chipTextActive]}>
                          {c.charAt(0).toUpperCase() + c.slice(1)}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  <TouchableOpacity style={styles.primaryBtn} onPress={() => handleSaveSubscription()}>
                    <Text style={styles.primaryBtnText}>Save Subscription</Text>
                  </TouchableOpacity>
                </View>
              )}

              {subscriptions.length === 0 ? (
                <View style={styles.emptyCard}>
                  <Text style={styles.emptyHint}>
                    Track recurring bills, streaming, internet, and family memberships. Tap + to add one.
                  </Text>
                </View>
              ) : (
                subscriptions.map((sub) => (
                  <View key={sub.id} style={[styles.card, !sub.active && { opacity: 0.6 }]}>
                    <View style={styles.cardHeaderRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.rowTitle}>{sub.name}</Text>
                        <Text style={styles.rowSub}>
                          ${Number(sub.amount).toFixed(2)} / {sub.billingCycle} · Next {sub.nextBillingDate}
                        </Text>
                      </View>
                      <Switch
                        value={sub.active}
                        onValueChange={() => handleToggleSubActive(sub.id)}
                        trackColor={{ false: '#CBD5E1', true: '#93C5FD' }}
                        thumbColor={sub.active ? '#2F5FD0' : '#FFFFFF'}
                      />
                    </View>
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <TouchableOpacity
                        style={[styles.secondaryBtn, { flex: 1 }]}
                        onPress={() => handleLogSubPayment(sub)}
                      >
                        <Text style={styles.secondaryBtnText}>Log Payment to Budget</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.secondaryBtn, { paddingHorizontal: 14, backgroundColor: '#FEF2F2', borderColor: '#FECACA' }]}
                        onPress={() => handleDeleteSub(sub.id)}
                      >
                        <Text style={[styles.secondaryBtnText, { color: '#DC2626' }]}>Delete</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ))
              )}
            </>
          ) : (
            <>
          <View style={styles.card}>
            <View style={styles.cardHeaderRow}>
              <View>
                <Text style={styles.subLabel}>Remaining This Month</Text>
                <Text style={styles.bigAmount}>${remaining.toFixed(0)}</Text>
              </View>
              <TouchableOpacity style={styles.limitPill} onPress={handleEditLimit}>
                <Text style={styles.limitPillText}>Limit: ${monthlyLimit}</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  {
                    width: `${pct}%`,
                    backgroundColor: pct > 85 ? '#EF4444' : pct > 65 ? '#F59E0B' : '#10B981',
                  },
                ]}
              />
            </View>

            <View style={styles.compareRow}>
              <View style={[styles.compareBox, { backgroundColor: adaptColorForDark('#FEF2F2', __isDark, 'input') }]}>
                <Text style={[styles.compareLabel, { color: '#DC2626' }]}>EXPENSES ({pct}%)</Text>
                <Text style={[styles.compareVal, { color: __isDark ? '#FCA5A5' : '#B91C1C' }]}>${totalSpent.toFixed(2)}</Text>
                <View style={styles.miniBarTrack}>
                  <View style={[styles.miniBarFill, { width: `${Math.min(100, (totalSpent / totalBudgetPool) * 100)}%`, backgroundColor: '#EF4444' }]} />
                </View>
              </View>
              <View style={[styles.compareBox, { backgroundColor: adaptColorForDark('#ECFDF5', __isDark, 'input') }]}>
                <Text style={[styles.compareLabel, { color: '#059669' }]}>INCOME + POOL</Text>
                <Text style={[styles.compareVal, { color: __isDark ? '#6EE7B7' : '#047857' }]}>${totalBudgetPool.toFixed(0)}</Text>
                <View style={styles.miniBarTrack}>
                  <View style={[styles.miniBarFill, { width: '100%', backgroundColor: '#10B981' }]} />
                </View>
              </View>
            </View>
          </View>

          {categoryEntries.length > 0 && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Spending Breakdown</Text>
              <View style={styles.donutWrap}>
                <View style={{ width: DONUT_SIZE, height: DONUT_SIZE, alignItems: 'center', justifyContent: 'center' }}>
                  <Svg width={DONUT_SIZE} height={DONUT_SIZE}>
                    <Circle cx={DONUT_SIZE / 2} cy={DONUT_SIZE / 2} r={RADIUS} stroke="#E2E8F0" strokeWidth={STROKE} fill="none" />
                    {categoryEntries.slice(0, 6).map(([catName, catAmt], idx) => {
                      const frac = catAmt / Math.max(0.01, totalSpent);
                      const segLen = frac * CIRC;
                      const strokeDashoffset = -runningOffset;
                      runningOffset += segLen;
                      return (
                        <Circle
                          key={catName}
                          cx={DONUT_SIZE / 2}
                          cy={DONUT_SIZE / 2}
                          r={RADIUS}
                          stroke={DONUT_COLORS[idx % DONUT_COLORS.length]}
                          strokeWidth={STROKE}
                          strokeDasharray={`${segLen} ${CIRC}`}
                          strokeDashoffset={strokeDashoffset}
                          fill="none"
                          transform={`rotate(-90 ${DONUT_SIZE / 2} ${DONUT_SIZE / 2})`}
                        />
                      );
                    })}
                  </Svg>
                  <View style={styles.donutCenter}>
                    <Text style={styles.donutCenterSmall}>Spent</Text>
                    <Text style={styles.donutCenterVal}>${totalSpent.toFixed(0)}</Text>
                  </View>
                </View>
                <View style={{ flex: 1, gap: 6 }}>
                  {categoryEntries.slice(0, 6).map(([catName, catAmt], idx) => {
                    const sharePct = Math.round((catAmt / Math.max(0.01, totalSpent)) * 100);
                    return (
                      <View key={catName} style={styles.legendRow}>
                        <View style={[styles.legendDot, { backgroundColor: DONUT_COLORS[idx % DONUT_COLORS.length] }]} />
                        <Text style={styles.legendName} numberOfLines={1}>{catName}</Text>
                        <Text style={styles.legendAmt}>${catAmt.toFixed(0)} ({sharePct}%)</Text>
                      </View>
                    );
                  })}
                </View>
              </View>
            </View>
          )}

          {memberSpendEntries.length > 0 && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Spending by Member</Text>
              {memberSpendEntries.map(([member, amt], idx) => {
                const sharePct = Math.min(100, Math.round((amt / Math.max(0.01, totalSpent)) * 100));
                return (
                  <View key={member} style={styles.catRow}>
                    <View style={styles.catLabelRow}>
                      <Text style={styles.catNameText}>{member}</Text>
                      <Text style={styles.catAmtText}>${amt.toFixed(2)} ({sharePct}%)</Text>
                    </View>
                    <View style={styles.catTrack}>
                      <View style={[styles.catFill, { width: `${sharePct}%`, backgroundColor: DONUT_COLORS[idx % DONUT_COLORS.length] }]} />
                    </View>
                  </View>
                );
              })}
            </View>
          )}

          {isAdding && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Record Entry</Text>
              <View style={styles.chipWrapRow}>
                {(['expense', 'income'] as const).map((t) => (
                  <TouchableOpacity
                    key={t}
                    style={[styles.chip, type === t && styles.chipActive]}
                    onPress={() => setType(t)}
                  >
                    <Text style={[styles.chipText, type === t && styles.chipTextActive]}>
                      {t === 'expense' ? 'Expense' : 'Income'}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              <TextInput
                style={styles.fullInput}
                placeholder="Description (e.g. Groceries, Gas)"
                placeholderTextColor="#94A3B8"
                value={title}
                onChangeText={setTitle}
              />
              <TextInput
                style={styles.fullInput}
                placeholder="Amount ($)"
                placeholderTextColor="#94A3B8"
                keyboardType="numeric"
                value={amount}
                onChangeText={setAmount}
              />
              <Text style={styles.subLabel}>Category</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {BUDGET_CATEGORIES.map((cat) => (
                  <TouchableOpacity
                    key={cat}
                    style={[styles.chip, category === cat && styles.chipActive]}
                    onPress={() => setCategory(cat)}
                  >
                    <Text style={[styles.chipText, category === cat && styles.chipTextActive]}>{cat}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <TouchableOpacity style={styles.primaryBtn} onPress={handleAddTx}>
                <Text style={styles.primaryBtnText}>Save Entry</Text>
              </TouchableOpacity>
            </View>
          )}

          <TextInput
            style={styles.fullInput}
            placeholder="Search transactions..."
            placeholderTextColor="#94A3B8"
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          <View style={styles.chipWrapRow}>
            {([
              { id: 'all', label: 'All' },
              { id: 'expense', label: 'Expenses' },
              { id: 'income', label: 'Income' },
            ] as const).map((f) => (
              <TouchableOpacity
                key={f.id}
                style={[styles.chip, txFilter === f.id && styles.chipActive]}
                onPress={() => setTxFilter(f.id)}
              >
                <Text style={[styles.chipText, txFilter === f.id && styles.chipTextActive]}>{f.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {visibleTransactions.map((tx) => (
            <View key={tx.id} style={styles.rowCard}>
              <View style={[styles.txDot, { backgroundColor: tx.type === 'expense' ? '#FEE2E2' : '#ECFDF5' }]}>
                <Text style={{ fontSize: 14, color: tx.type === 'expense' ? '#EF4444' : '#10B981', fontFamily: 'Fredoka-Bold' }}>
                  {tx.type === 'expense' ? '-' : '+'}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>{tx.title}</Text>
                <Text style={styles.rowSub}>{tx.category} · {tx.memberName} · {tx.date}</Text>
              </View>
              <Text style={[styles.txAmount, { color: tx.type === 'expense' ? '#EF4444' : '#10B981' }]}>
                {tx.type === 'expense' ? '-' : '+'}${tx.amount}
              </Text>
              <TouchableOpacity onPress={() => handleDeleteTx(tx.id)}>
                <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="#94A3B8" strokeWidth={2.2}>
                  <Path d="M18 6L6 18M6 6l12 12" />
                </Svg>
              </TouchableOpacity>
            </View>
          ))}
            </>
          )}
        </ModalScrollView>
      </View>
    </Modal>
  );
};

/* ============================================================================
 * 4. FAMILY DOCUMENTS MODAL (FOLDERS, EXPIRY, LINE-ART ICONS & PREVIEW)
 * ==========================================================================*/
const DEFAULT_FOLDERS = ['IDs & Passports', 'Medical & Health', 'Insurance', 'Home & Car', 'School'];

const FolderSvg: React.FC<{ color?: string; size?: number }> = ({ color = '#4F46E5', size = 20 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
    <Path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
  </Svg>
);

export const DocumentsModal: React.FC<
  HubModalBaseProps & { documents: FamilyDocument[]; folders?: string[] }
> = ({ visible, circleId, userName, documents, folders = DEFAULT_FOLDERS, onClose }) => {
  const styles = useThemedStyles(baseStyles);
  const { isDark: __isDark } = useAppTheme();
  const { modalShowTick, handleModalShow } = useModalScrollFix(visible);
  const { showDialog } = useAppDialog();
  const [selectedFolder, setSelectedFolder] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [category, setCategory] = useState<FamilyDocument['category']>('ID');
  const [targetFolder, setTargetFolder] = useState<string>(folders[0] || 'IDs & Passports');
  const [imageUri, setImageUri] = useState<string | undefined>(undefined);
  const [previewUri, setPreviewUri] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  if (!visible) return null;

  const folderList = folders.length > 0 ? folders : DEFAULT_FOLDERS;

  const getDocFolder = (d: FamilyDocument): string => {
    if (d.folder) return d.folder;
    if (d.category === 'ID') return 'IDs & Passports';
    if (d.category === 'Medical') return 'Medical & Health';
    if (d.category === 'Insurance') return 'Insurance';
    if (d.category === 'School') return 'School';
    return folderList[0] || 'General';
  };

  const isExpiringSoon = (noteText: string): boolean => {
    const m = noteText.match(/Expiry:\s*(\d{4}-\d{2}-\d{2})/i);
    if (!m) return false;
    const diffDays = (new Date(`${m[1]}T00:00:00`).getTime() - Date.now()) / 86400000;
    return diffDays <= 30;
  };

  const filteredDocs = documents.filter((doc) => {
    if (selectedFolder && getDocFolder(doc) !== selectedFolder) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      doc.title.toLowerCase().includes(q) ||
      doc.notes.toLowerCase().includes(q) ||
      doc.category.toLowerCase().includes(q) ||
      getDocFolder(doc).toLowerCase().includes(q)
    );
  });

  const handleCreateFolder = () => {
    showDialog({
      title: 'New Document Folder',
      message: 'Create a folder to organize family files:',
      type: 'prompt',
      inputPlaceholder: 'e.g. Taxes, Warranty, Travel',
      buttons: [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Create',
          onPress: async (name) => {
            const clean = (name || '').trim();
            if (!clean || folderList.includes(clean)) return;
            await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
              ...prev,
              documentFolders: [...(prev.documentFolders || DEFAULT_FOLDERS), clean],
            }));
          },
        },
      ],
    });
  };

  const handleDeleteFolder = async (folderName: string) => {
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      documentFolders: (prev.documentFolders || DEFAULT_FOLDERS).filter((f) => f !== folderName),
    }));
    if (selectedFolder === folderName) setSelectedFolder(null);
  };

  const handleMoveDoc = async (docId: string, nextFolder: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      documents: prev.documents.map((d) => (d.id === docId ? { ...d, folder: nextFolder } : d)),
    }));
  };

  const handleShareDoc = async (doc: FamilyDocument) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      await Share.share({
        title: doc.title,
        message: `${doc.title} (${getDocFolder(doc)})\n${doc.notes ? doc.notes + '\n' : ''}Shared from OUR NEST Vault`,
      });
    } catch {}
  };

  const handlePickPhoto = async (fromCamera: boolean) => {
    try {
      const res = fromCamera
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.75 })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.75 });
      if (!res.canceled && res.assets?.[0]?.uri) {
        setImageUri(res.assets[0].uri);
      }
    } catch {}
  };

  const handleSaveDoc = async () => {
    if (!title.trim()) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const uploadedImageUri = imageUri
      ? await FirebaseService.uploadCircleMedia(circleId, 'documents', imageUri)
      : undefined;
    const fullNotes = expiryDate.trim()
      ? `${notes.trim()}${notes.trim() ? ' · ' : ''}Expiry: ${expiryDate.trim()}`
      : notes.trim();
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      documents: [
        {
          id: `doc-${Date.now()}`,
          title: title.trim(),
          category,
          folder: selectedFolder || targetFolder,
          notes: fullNotes,
          imageUri: uploadedImageUri,
          addedBy: userName,
          date: new Date().toISOString().split('T')[0],
        },
        ...prev.documents,
      ],
    }));
    setTitle('');
    setNotes('');
    setExpiryDate('');
    setImageUri(undefined);
    setIsAdding(false);
  };

  const handleDeleteDoc = async (id: string) => {
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      documents: prev.documents.filter((d) => d.id !== id),
    }));
  };

  return (
    <Modal visible={visible} animationType="slide" statusBarTranslucent={true} onRequestClose={onClose} onShow={handleModalShow}>
      <View style={styles.container}>
        <StatusBar barStyle={__isDark ? "light-content" : "dark-content"} backgroundColor={__isDark ? "#131C31" : "#FFFFFF"} />
        <View style={styles.header}>
          <TouchableOpacity style={styles.iconCircleBtn} onPress={onClose}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={__isDark ? '#F1F5F9' : '#17203A'} strokeWidth={2.4}>
              <Path d="M18 6L6 18M6 6l12 12" />
            </Svg>
          </TouchableOpacity>
          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>{selectedFolder || 'Documents Vault'}</Text>
            <Text style={styles.headerSub}>{documents.length} files · {folderList.length} folders</Text>
          </View>
          <TouchableOpacity
            style={[styles.iconCircleBtn, { backgroundColor: '#E0E7FF' }]}
            onPress={() => {
              if (selectedFolder) setTargetFolder(selectedFolder);
              setIsAdding(!isAdding);
            }}
          >
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#4F46E5" strokeWidth={2.5}>
              <Path d={isAdding ? 'M18 6L6 18M6 6l12 12' : 'M12 5v14M5 12h14'} />
            </Svg>
          </TouchableOpacity>
        </View>

        <ModalScrollView refreshTrigger={modalShowTick} style={styles.body}  nestedScrollEnabled={true} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 64, gap: 12 }}>
          <TextInput
            style={styles.fullInput}
            placeholder="Search documents, folders, policies..."
            placeholderTextColor="#94A3B8"
            value={searchQuery}
            onChangeText={setSearchQuery}
          />

          {selectedFolder ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <TouchableOpacity style={styles.backFolderBtn} onPress={() => setSelectedFolder(null)}>
                <Text style={styles.backFolderText}>All Folders</Text>
              </TouchableOpacity>
              {!DEFAULT_FOLDERS.includes(selectedFolder) && (
                <TouchableOpacity onPress={() => handleDeleteFolder(selectedFolder)}>
                  <Text style={styles.deleteLink}>Delete Folder</Text>
                </TouchableOpacity>
              )}
            </View>
          ) : (
            <View style={{ gap: 8 }}>
              <View style={styles.cardHeaderRow}>
                <Text style={styles.subLabel}>Folders</Text>
                <TouchableOpacity onPress={handleCreateFolder}>
                  <Text style={styles.shareLink}>+ New Folder</Text>
                </TouchableOpacity>
              </View>
              <View style={styles.folderGrid}>
                {folderList.map((folderName) => {
                  const count = documents.filter((d) => getDocFolder(d) === folderName).length;
                  return (
                    <TouchableOpacity
                      key={folderName}
                      style={styles.folderTile}
                      onPress={() => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                        setSelectedFolder(folderName);
                      }}
                    >
                      <FolderSvg size={22} />
                      <Text style={styles.folderName} numberOfLines={1}>{folderName}</Text>
                      <Text style={styles.folderCount}>{count} file{count === 1 ? '' : 's'}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          )}

          {isAdding && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Store Document</Text>
              <TextInput
                style={styles.fullInput}
                placeholder="Title (e.g. Health Insurance Card)"
                placeholderTextColor="#94A3B8"
                value={title}
                onChangeText={setTitle}
              />
              <Text style={styles.subLabel}>Folder</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {folderList.map((f) => (
                  <TouchableOpacity
                    key={f}
                    style={[styles.chip, targetFolder === f && styles.chipActive]}
                    onPress={() => setTargetFolder(f)}
                  >
                    <Text style={[styles.chipText, targetFolder === f && styles.chipTextActive]}>{f}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {(['ID', 'Medical', 'Insurance', 'School', 'Other'] as const).map((cat) => (
                  <TouchableOpacity
                    key={cat}
                    style={[styles.chip, category === cat && styles.chipActive]}
                    onPress={() => setCategory(cat)}
                  >
                    <Text style={[styles.chipText, category === cat && styles.chipTextActive]}>{cat}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <TextInput
                style={styles.fullInput}
                placeholder="Expiry date optional (YYYY-MM-DD)"
                placeholderTextColor="#94A3B8"
                value={expiryDate}
                onChangeText={setExpiryDate}
              />
              <TextInput
                style={[styles.fullInput, { minHeight: 58 }]}
                placeholder="Notes or policy number..."
                placeholderTextColor="#94A3B8"
                multiline
                value={notes}
                onChangeText={setNotes}
              />
              <View style={styles.chipWrapRow}>
                <TouchableOpacity style={styles.secondaryBtn} onPress={() => handlePickPhoto(true)}>
                  <Svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                    <Path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                    <Circle cx="12" cy="13" r="4" />
                  </Svg>
                  <Text style={styles.secondaryBtnText}>Scan Camera</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.secondaryBtn} onPress={() => handlePickPhoto(false)}>
                  <Svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                    <Rect x="3" y="3" width="18" height="18" rx="2" />
                    <Circle cx="8.5" cy="8.5" r="1.5" />
                    <Path d="M21 15l-5-5L5 21" />
                  </Svg>
                  <Text style={styles.secondaryBtnText}>{imageUri ? 'Scan Added' : 'Library'}</Text>
                </TouchableOpacity>
              </View>
              <TouchableOpacity style={styles.primaryBtn} onPress={handleSaveDoc}>
                <Text style={styles.primaryBtnText}>Save to {selectedFolder || targetFolder}</Text>
              </TouchableOpacity>
            </View>
          )}

          {filteredDocs.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyHint}>
                {selectedFolder
                  ? `No files in "${selectedFolder}" yet. Tap + to add one.`
                  : 'Tap a folder above or + to upload passports, medical cards, & policies.'}
              </Text>
            </View>
          ) : (
            filteredDocs.map((doc) => {
              const expSoon = isExpiringSoon(doc.notes);
              return (
                <View key={doc.id} style={styles.card}>
                  <View style={styles.cardHeaderRow}>
                    <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                      <View style={styles.docCatPill}>
                        <Text style={styles.docCatText}>{getDocFolder(doc)}</Text>
                      </View>
                      {expSoon && (
                        <View style={[styles.docCatPill, { backgroundColor: '#FEE2E2' }]}>
                          <Text style={[styles.docCatText, { color: '#DC2626' }]}>Expiring Soon</Text>
                        </View>
                      )}
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                      <TouchableOpacity onPress={() => handleShareDoc(doc)}>
                        <Text style={styles.shareLink}>Share</Text>
                      </TouchableOpacity>
                      <TouchableOpacity onPress={() => handleDeleteDoc(doc.id)}>
                        <Text style={styles.deleteLink}>Remove</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                  <Text style={styles.rowTitle}>{doc.title}</Text>
                  {!!doc.notes && <Text style={styles.rowSub}>{doc.notes}</Text>}
                  {!!doc.imageUri && (
                    <TouchableOpacity onPress={() => setPreviewUri(doc.imageUri || null)}>
                      <Image
                        source={{ uri: doc.imageUri }}
                        style={{ width: '100%', height: 150, borderRadius: 12 }}
                        resizeMode="cover"
                      />
                    </TouchableOpacity>
                  )}
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                    {folderList.map((f) => {
                      const active = getDocFolder(doc) === f;
                      return (
                        <TouchableOpacity
                          key={`${doc.id}-${f}`}
                          style={[styles.movePill, active && styles.movePillActive]}
                          onPress={() => !active && handleMoveDoc(doc.id, f)}
                        >
                          <Text style={[styles.movePillText, active && { color: '#4F46E5' }]}>{f}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                  <Text style={styles.metaText}>Added by {doc.addedBy} · {doc.date}</Text>
                </View>
              );
            })
          )}
        </ModalScrollView>

        {previewUri && (
          <Modal visible transparent animationType="fade" onRequestClose={() => setPreviewUri(null)}>
            <View style={{ flex: 1, backgroundColor: 'rgba(15,23,42,0.95)', justifyContent: 'center', alignItems: 'center', padding: 16, gap: 14 }}>
              <Image source={{ uri: previewUri }} style={{ width: '100%', height: '75%', borderRadius: 14 }} resizeMode="contain" />
              <TouchableOpacity style={[styles.primaryBtn, { paddingHorizontal: 28 }]} onPress={() => setPreviewUri(null)}>
                <Text style={styles.primaryBtnText}>Close Preview</Text>
              </TouchableOpacity>
            </View>
          </Modal>
        )}
      </View>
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
  iconCircleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: { alignItems: 'center' },
  headerTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 19, color: '#17203A' },
  headerSub: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#64748B' },
  body: { flex: 1 },
  segTabBar: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  segTabBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
  },
  segTabBtnActive: { backgroundColor: '#2F5FD0' },
  segTabText: { fontFamily: 'Nunito-ExtraBold', fontSize: 13, color: '#475569' },
  segTabTextActive: { color: '#FFFFFF' },
  presetChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  presetChipText: { fontFamily: 'Nunito-Bold', fontSize: 11.5, color: '#2F5FD0' },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cardHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 17, color: '#17203A' },
  subLabel: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#64748B' },
  bigAmount: { fontFamily: 'Fredoka-Bold', fontSize: 32, color: '#17203A' },
  limitPill: { backgroundColor: '#EFF6FF', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14 },
  limitPillText: { fontFamily: 'Nunito-ExtraBold', fontSize: 12.5, color: '#2F5FD0' },
  progressTrack: { height: 10, borderRadius: 5, backgroundColor: '#E2E8F0', overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 5 },
  compareRow: { flexDirection: 'row', gap: 10 },
  compareBox: { flex: 1, borderRadius: 14, padding: 10, gap: 4 },
  compareLabel: { fontFamily: 'Nunito-ExtraBold', fontSize: 10, letterSpacing: 0.4 },
  compareVal: { fontFamily: 'Fredoka-Bold', fontSize: 18 },
  miniBarTrack: { height: 5, borderRadius: 3, backgroundColor: 'rgba(15,23,42,0.08)', overflow: 'hidden' },
  miniBarFill: { height: '100%', borderRadius: 3 },
  donutWrap: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  donutCenter: { position: 'absolute', alignItems: 'center' },
  donutCenterSmall: { fontFamily: 'Nunito-Bold', fontSize: 10.5, color: '#64748B' },
  donutCenterVal: { fontFamily: 'Fredoka-Bold', fontSize: 18, color: '#17203A' },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  legendName: { flex: 1, fontFamily: 'Nunito-Bold', fontSize: 12, color: '#334155' },
  legendAmt: { fontFamily: 'Nunito-ExtraBold', fontSize: 11.5, color: '#17203A' },
  fullInput: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    fontFamily: 'Nunito-Bold',
    fontSize: 14,
    color: '#17203A',
  },
  chipWrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12, backgroundColor: '#F1F5F9' },
  chipActive: { backgroundColor: '#2F5FD0' },
  chipText: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#475569' },
  chipTextActive: { color: '#FFFFFF' },
  primaryBtn: { backgroundColor: '#2F5FD0', borderRadius: 14, paddingVertical: 12, alignItems: 'center' },
  primaryBtnText: { fontFamily: 'Nunito-ExtraBold', fontSize: 14.5, color: '#FFFFFF' },
  secondaryBtn: {
    flexDirection: 'row',
    gap: 6,
    backgroundColor: '#EFF6FF',
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 14,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  secondaryBtnText: { fontFamily: 'Nunito-Bold', fontSize: 12.5, color: '#2F5FD0' },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 13,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  txDot: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 15.5, color: '#17203A' },
  rowSub: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#64748B' },
  txAmount: { fontFamily: 'Fredoka-Bold', fontSize: 16 },
  deleteLink: { fontFamily: 'Nunito-Bold', fontSize: 12.5, color: '#EF4444' },
  shareLink: { fontFamily: 'Nunito-ExtraBold', fontSize: 12.5, color: '#2F5FD0' },
  docCatPill: { backgroundColor: '#E0E7FF', paddingHorizontal: 10, paddingVertical: 3, borderRadius: 10 },
  docCatText: { fontFamily: 'Nunito-ExtraBold', fontSize: 11, color: '#4F46E5' },
  metaText: { fontFamily: 'Nunito-Bold', fontSize: 11, color: '#94A3B8' },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 28,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  emptyHint: { fontFamily: 'Nunito-Bold', fontSize: 13.5, color: '#64748B', textAlign: 'center' },
  catRow: { gap: 4 },
  catLabelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  catNameText: { fontFamily: 'Nunito-Bold', fontSize: 12.5, color: '#334155' },
  catAmtText: { fontFamily: 'Nunito-ExtraBold', fontSize: 12, color: '#059669' },
  catTrack: { height: 7, borderRadius: 4, backgroundColor: '#E2E8F0', overflow: 'hidden' },
  catFill: { height: '100%', backgroundColor: '#10B981', borderRadius: 4 },
  folderGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  folderTile: {
    width: '31%',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 12,
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  folderName: { fontFamily: 'Fredoka-SemiBold', fontSize: 12, color: '#17203A' },
  folderCount: { fontFamily: 'Nunito-Bold', fontSize: 10.5, color: '#64748B' },
  backFolderBtn: { backgroundColor: '#FFFFFF', paddingHorizontal: 12, paddingVertical: 7, borderRadius: 12, borderWidth: 1, borderColor: '#E2E8F0' },
  backFolderText: { fontFamily: 'Nunito-ExtraBold', fontSize: 12.5, color: '#4F46E5' },
  movePill: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 10, backgroundColor: '#F1F5F9' },
  movePillActive: { backgroundColor: '#E0E7FF' },
  movePillText: { fontFamily: 'Nunito-Bold', fontSize: 10.5, color: '#64748B' },
});
