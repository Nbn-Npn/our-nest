import React, { useState } from 'react';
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
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import {
  FamilyBudgetData,
  FamilyDocument,
  FamilyHubService,
} from '../../../core/FamilyHubService';
import { useAppDialog } from '../../components/AppDialog';

interface HubModalBaseProps {
  visible: boolean;
  circleId: string;
  userName: string;
  onClose: () => void;
}

/* ============================================================================
 * 3. FAMILY BUDGET MODAL
 * ==========================================================================*/
export const BudgetModal: React.FC<HubModalBaseProps & { budget: FamilyBudgetData }> = ({
  visible,
  circleId,
  userName,
  budget,
  onClose,
}) => {
  const { showDialog } = useAppDialog();
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [type, setType] = useState<'expense' | 'income'>('expense');
  const [category, setCategory] = useState('Food');
  const [txFilter, setTxFilter] = useState<'all' | 'expense' | 'income'>('all');
  const [isAdding, setIsAdding] = useState(false);

  if (!visible) return null;

  const totalSpent = budget.transactions
    .filter((t) => t.type === 'expense')
    .reduce((acc, t) => acc + t.amount, 0);
  const totalIncome = budget.transactions
    .filter((t) => t.type === 'income')
    .reduce((acc, t) => acc + t.amount, 0);
  const remaining = Math.max(0, budget.monthlyLimit + totalIncome - totalSpent);
  const pct = Math.min(100, Math.round((totalSpent / Math.max(1, budget.monthlyLimit)) * 100));

  const categoryMap: Record<string, number> = {};
  budget.transactions
    .filter((t) => t.type === 'expense')
    .forEach((t) => {
      const cat = t.category || 'Other';
      categoryMap[cat] = (categoryMap[cat] || 0) + t.amount;
    });
  const topCategories = Object.entries(categoryMap)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4);

  const visibleTransactions = budget.transactions.filter(
    (tx) => txFilter === 'all' || tx.type === txFilter
  );

  const handleEditLimit = () => {
    showDialog({
      title: 'Monthly Budget Limit',
      message: 'Enter new monthly budget target ($):',
      type: 'prompt',
      inputPlaceholder: String(budget.monthlyLimit),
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

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent={true}>
      <View style={styles.container}>
        <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" translucent={true} />
        <View style={styles.header}>
          <TouchableOpacity style={styles.iconCircleBtn} onPress={onClose}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#17203A" strokeWidth={2.4}>
              <Path d="M18 6L6 18M6 6l12 12" />
            </Svg>
          </TouchableOpacity>
          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>Family Budget</Text>
            <Text style={styles.headerSub}>Shared Expenses & Allowance</Text>
          </View>
          <TouchableOpacity
            style={[styles.iconCircleBtn, { backgroundColor: '#DCFCE7' }]}
            onPress={() => setIsAdding(!isAdding)}
          >
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#059669" strokeWidth={2.5}>
              <Path d={isAdding ? 'M18 6L6 18M6 6l12 12' : 'M12 5v14M5 12h14'} />
            </Svg>
          </TouchableOpacity>
        </View>

        <ScrollView style={styles.body} contentContainerStyle={{ paddingBottom: 40, gap: 12 }}>
          {/* Summary Card */}
          <View style={styles.card}>
            <View style={styles.cardHeaderRow}>
              <View>
                <Text style={styles.subLabel}>Remaining This Month</Text>
                <Text style={styles.bigAmount}>${remaining.toFixed(0)}</Text>
              </View>
              <TouchableOpacity style={styles.limitPill} onPress={handleEditLimit}>
                <Text style={styles.limitPillText}>Limit: ${budget.monthlyLimit}</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  {
                    width: `${pct}%`,
                    backgroundColor: pct > 85 ? '#EF4444' : '#10B981',
                  },
                ]}
              />
            </View>

            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={styles.statSmall}>Spent: ${totalSpent.toFixed(2)}</Text>
              <Text style={styles.statSmall}>Added Income: ${totalIncome.toFixed(2)}</Text>
            </View>

            {topCategories.length > 0 && (
              <View style={styles.catBreakWrap}>
                <Text style={styles.catBreakTitle}>Top Spending Categories</Text>
                {topCategories.map(([catName, catAmt]) => {
                  const sharePct = Math.min(100, Math.round((catAmt / Math.max(1, totalSpent)) * 100));
                  return (
                    <View key={catName} style={styles.catRow}>
                      <View style={styles.catLabelRow}>
                        <Text style={styles.catNameText}>{catName}</Text>
                        <Text style={styles.catAmtText}>${catAmt.toFixed(0)} ({sharePct}%)</Text>
                      </View>
                      <View style={styles.catTrack}>
                        <View style={[styles.catFill, { width: `${sharePct}%` }]} />
                      </View>
                    </View>
                  );
                })}
              </View>
            )}
          </View>

          {/* Filter Pills */}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {([
              { id: 'all', label: 'All Entries' },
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

          {isAdding && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Record Entry</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {(['expense', 'income'] as const).map((t) => (
                  <TouchableOpacity
                    key={t}
                    style={[styles.chip, type === t && styles.chipActive, { flex: 1, alignItems: 'center' }]}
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
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TextInput
                  style={[styles.fullInput, { flex: 1 }]}
                  placeholder="Amount ($)"
                  placeholderTextColor="#94A3B8"
                  keyboardType="numeric"
                  value={amount}
                  onChangeText={setAmount}
                />
                <TextInput
                  style={[styles.fullInput, { flex: 1 }]}
                  placeholder="Category"
                  placeholderTextColor="#94A3B8"
                  value={category}
                  onChangeText={setCategory}
                />
              </View>
              <TouchableOpacity style={styles.primaryBtn} onPress={handleAddTx}>
                <Text style={styles.primaryBtnText}>Save Entry</Text>
              </TouchableOpacity>
            </View>
          )}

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
        </ScrollView>
      </View>
    </Modal>
  );
};

/* ============================================================================
 * 4. FAMILY DOCUMENTS MODAL
 * ==========================================================================*/
export const DocumentsModal: React.FC<HubModalBaseProps & { documents: FamilyDocument[] }> = ({
  visible,
  circleId,
  userName,
  documents,
  onClose,
}) => {
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [category, setCategory] = useState<FamilyDocument['category']>('ID');
  const [imageUri, setImageUri] = useState<string | undefined>(undefined);
  const [isAdding, setIsAdding] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [catFilter, setCatFilter] = useState<'All' | FamilyDocument['category']>('All');

  if (!visible) return null;

  const filteredDocs = documents.filter((doc) => {
    const matchesCat = catFilter === 'All' || doc.category === catFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchesQuery =
      !q ||
      doc.title.toLowerCase().includes(q) ||
      doc.notes.toLowerCase().includes(q) ||
      doc.category.toLowerCase().includes(q);
    return matchesCat && matchesQuery;
  });

  const handleShareDoc = async (doc: FamilyDocument) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      await Share.share({
        title: doc.title,
        message: `${doc.title} (${doc.category})\n${doc.notes ? doc.notes + '\n' : ''}Shared from OUR NEST Vault`,
      });
    } catch {}
  };

  const handlePickPhoto = async () => {
    try {
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.7,
      });
      if (!res.canceled && res.assets?.[0]?.uri) {
        setImageUri(res.assets[0].uri);
      }
    } catch {}
  };

  const handleSaveDoc = async () => {
    if (!title.trim()) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      documents: [
        {
          id: `doc-${Date.now()}`,
          title: title.trim(),
          category,
          notes: notes.trim(),
          imageUri,
          addedBy: userName,
          date: new Date().toISOString().split('T')[0],
        },
        ...prev.documents,
      ],
    }));
    setTitle('');
    setNotes('');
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
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent={true}>
      <View style={styles.container}>
        <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" translucent={true} />
        <View style={styles.header}>
          <TouchableOpacity style={styles.iconCircleBtn} onPress={onClose}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#17203A" strokeWidth={2.4}>
              <Path d="M18 6L6 18M6 6l12 12" />
            </Svg>
          </TouchableOpacity>
          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>Documents Vault</Text>
            <Text style={styles.headerSub}>{documents.length} shared documents</Text>
          </View>
          <TouchableOpacity
            style={[styles.iconCircleBtn, { backgroundColor: '#E0E7FF' }]}
            onPress={() => setIsAdding(!isAdding)}
          >
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#4F46E5" strokeWidth={2.5}>
              <Path d={isAdding ? 'M18 6L6 18M6 6l12 12' : 'M12 5v14M5 12h14'} />
            </Svg>
          </TouchableOpacity>
        </View>

        <ScrollView style={styles.body} contentContainerStyle={{ paddingBottom: 40, gap: 12 }}>
          <TextInput
            style={styles.fullInput}
            placeholder="Search documents by title, policy or notes..."
            placeholderTextColor="#94A3B8"
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {(['All', 'ID', 'Medical', 'Insurance', 'School', 'Other'] as const).map((cat) => (
              <TouchableOpacity
                key={cat}
                style={[styles.chip, catFilter === cat && styles.chipActive]}
                onPress={() => setCatFilter(cat)}
              >
                <Text style={[styles.chipText, catFilter === cat && styles.chipTextActive]}>{cat}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          {isAdding && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Store Important Document</Text>
              <TextInput
                style={styles.fullInput}
                placeholder="Document title (e.g. Health Insurance Card)"
                placeholderTextColor="#94A3B8"
                value={title}
                onChangeText={setTitle}
              />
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
                style={[styles.fullInput, { minHeight: 60 }]}
                placeholder="Notes, policy number, or expiry date..."
                placeholderTextColor="#94A3B8"
                multiline
                value={notes}
                onChangeText={setNotes}
              />
              <TouchableOpacity style={styles.secondaryBtn} onPress={handlePickPhoto}>
                <Text style={styles.secondaryBtnText}>
                  {imageUri ? 'Photo Attached ✓ (Tap to change)' : 'Attach Document Photo / Scan'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.primaryBtn} onPress={handleSaveDoc}>
                <Text style={styles.primaryBtnText}>Save Document</Text>
              </TouchableOpacity>
            </View>
          )}

          {filteredDocs.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyHint}>
                {documents.length === 0
                  ? 'Store passports, medical cards, insurance & school docs safely for your family.'
                  : 'No documents match your filter.'}
              </Text>
            </View>
          ) : (
            filteredDocs.map((doc) => (
              <View key={doc.id} style={styles.card}>
                <View style={styles.cardHeaderRow}>
                  <View style={styles.docCatPill}>
                    <Text style={styles.docCatText}>{doc.category}</Text>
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
                  <Image
                    source={{ uri: doc.imageUri }}
                    style={{ width: '100%', height: 150, borderRadius: 12 }}
                    resizeMode="cover"
                  />
                )}
                <Text style={styles.metaFooter}>Added by {doc.addedBy} · {doc.date}</Text>
              </View>
            ))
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
  body: { flex: 1, padding: 16 },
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
  bigAmount: { fontFamily: 'Fredoka-Bold', fontSize: 28, color: '#17203A' },
  limitPill: { backgroundColor: '#EFF6FF', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14 },
  limitPillText: { fontFamily: 'Nunito-ExtraBold', fontSize: 12, color: '#2F5FD0' },
  progressTrack: { height: 10, borderRadius: 5, backgroundColor: '#E2E8F0', overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 5 },
  statSmall: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#475569' },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 14, backgroundColor: '#F1F5F9' },
  chipActive: { backgroundColor: '#2F5FD0' },
  chipText: { fontFamily: 'Nunito-Bold', fontSize: 12.5, color: '#475569' },
  chipTextActive: { color: '#FFFFFF' },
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
  primaryBtn: { backgroundColor: '#2F5FD0', borderRadius: 14, paddingVertical: 12, alignItems: 'center' },
  primaryBtnText: { fontFamily: 'Nunito-ExtraBold', fontSize: 14.5, color: '#FFFFFF' },
  secondaryBtn: {
    backgroundColor: '#EFF6FF',
    borderRadius: 14,
    paddingVertical: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  secondaryBtnText: { fontFamily: 'Nunito-Bold', fontSize: 13, color: '#2F5FD0' },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 13,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  txDot: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 15, color: '#17203A' },
  rowSub: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#64748B' },
  txAmount: { fontFamily: 'Fredoka-Bold', fontSize: 15, marginRight: 6 },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 28,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  emptyHint: { fontFamily: 'Nunito-Bold', fontSize: 13.5, color: '#64748B', textAlign: 'center' },
  deleteLink: { fontFamily: 'Nunito-Bold', fontSize: 12.5, color: '#EF4444' },
  shareLink: { fontFamily: 'Nunito-ExtraBold', fontSize: 12.5, color: '#2F5FD0' },
  catBreakWrap: { marginTop: 4, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#F1F5F9', gap: 8 },
  catBreakTitle: { fontFamily: 'Nunito-ExtraBold', fontSize: 12, color: '#475569' },
  catRow: { gap: 4 },
  catLabelRow: { flexDirection: 'row', justifyContent: 'space-between' },
  catNameText: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#17203A' },
  catAmtText: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#64748B' },
  catTrack: { height: 6, borderRadius: 3, backgroundColor: '#F1F5F9', overflow: 'hidden' },
  catFill: { height: '100%', backgroundColor: '#2F5FD0', borderRadius: 3 },
  docCatPill: { backgroundColor: '#E0E7FF', paddingHorizontal: 10, paddingVertical: 3, borderRadius: 10 },
  docCatText: { fontFamily: 'Nunito-ExtraBold', fontSize: 11, color: '#4338CA' },
  metaFooter: { fontFamily: 'Nunito-Bold', fontSize: 11, color: '#94A3B8' },
});
