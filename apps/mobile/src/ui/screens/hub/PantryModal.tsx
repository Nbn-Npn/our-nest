import React, { useState } from 'react';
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
} from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import {
  FamilyPantryItem,
  FamilyHubService,
  PantryCategory,
} from '../../../core/FamilyHubService';
import { useAppDialog } from '../../components/AppDialog';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import { ModalScrollView, useModalScrollFix } from '../../components/ModalScrollView';
import { useThemedStyles, useAppTheme, adaptColorForDark } from '../../theme';

interface PantryModalProps {
  visible: boolean;
  circleId: string;
  pantry: FamilyPantryItem[];
  currentUserName?: string;
  onClose: () => void;
  onOpenMealSuggestions: () => void;
}

const PANTRY_CATEGORIES: PantryCategory[] = [
  'Produce',
  'Dairy & Eggs',
  'Grains & Pasta',
  'Proteins',
  'Spices & Oils',
  'Snacks & Drinks',
  'Frozen',
  'Other',
];

const PANTRY_UNITS = ['pcs', 'kg', 'g', 'L', 'pack', 'bottles', 'cups'];

const SHELF_META: Record<PantryCategory, { label: string; emoji: string; jarColor: string }> = {
  Produce: { label: 'Produce Basket', emoji: '🥬', jarColor: '#DCFCE7' },
  'Dairy & Eggs': { label: 'Dairy & Fridge', emoji: '🥛', jarColor: '#E0F2FE' },
  'Grains & Pasta': { label: 'Grains & Pasta Shelf', emoji: '🍝', jarColor: '#FEF3C7' },
  Proteins: { label: 'Proteins Crate', emoji: '🍗', jarColor: '#FFEDD5' },
  'Spices & Oils': { label: 'Spice Rack', emoji: '🧂', jarColor: '#FCE7F3' },
  'Snacks & Drinks': { label: 'Snacks & Drinks', emoji: '🍿', jarColor: '#EDE9FE' },
  Frozen: { label: 'Freezer Drawer', emoji: '🧊', jarColor: '#CFFAFE' },
  Other: { label: 'Pantry Staples', emoji: '📦', jarColor: '#F1F5F9' },
};

const STAPLE_PRESETS: Array<{ name: string; category: PantryCategory; unit: string; qty: number; low: number }> = [
  { name: 'Rice', category: 'Grains & Pasta', unit: 'kg', qty: 2, low: 1 },
  { name: 'Eggs', category: 'Dairy & Eggs', unit: 'pcs', qty: 12, low: 4 },
  { name: 'Milk', category: 'Dairy & Eggs', unit: 'L', qty: 2, low: 1 },
  { name: 'Pasta', category: 'Grains & Pasta', unit: 'pack', qty: 2, low: 1 },
  { name: 'Chicken', category: 'Proteins', unit: 'kg', qty: 1, low: 0.5 },
  { name: 'Onions', category: 'Produce', unit: 'kg', qty: 1, low: 0.5 },
  { name: 'Tomatoes', category: 'Produce', unit: 'pcs', qty: 6, low: 2 },
  { name: 'Bread', category: 'Grains & Pasta', unit: 'pack', qty: 1, low: 1 },
  { name: 'Cheese', category: 'Dairy & Eggs', unit: 'pack', qty: 1, low: 1 },
  { name: 'Olive Oil', category: 'Spices & Oils', unit: 'bottles', qty: 1, low: 1 },
  { name: 'Lentils', category: 'Grains & Pasta', unit: 'kg', qty: 1, low: 0.5 },
  { name: 'Garlic', category: 'Produce', unit: 'pcs', qty: 4, low: 1 },
];

export const PantryModal: React.FC<PantryModalProps> = ({
  visible,
  circleId,
  pantry,
  currentUserName = 'Member',
  onClose,
  onOpenMealSuggestions,
}) => {
  const styles = useThemedStyles(baseStyles);
  const { isDark: __isDark } = useAppTheme();
  const { modalShowTick, handleModalShow } = useModalScrollFix(visible);
  const { showDialog } = useAppDialog();
  const { isTablet, isLandscape, modalMaxWidth } = useResponsiveLayout();
  const twoCol = isTablet || isLandscape;

  const [isAdding, setIsAdding] = useState(false);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFilter, setSelectedFilter] = useState<'All' | 'Low' | PantryCategory>('All');
  const [autoRestock, setAutoRestock] = useState(true);

  const [newName, setNewName] = useState('');
  const [newQty, setNewQty] = useState('2');
  const [newUnit, setNewUnit] = useState('pcs');
  const [newLow, setNewLow] = useState('1');
  const [newCategory, setNewCategory] = useState<PantryCategory>('Produce');
  const [newExpiry, setNewExpiry] = useState('');

  if (!visible) return null;

  const inStockCount = pantry.filter((p) => Number(p.quantity) > Number(p.lowThreshold ?? 1)).length;
  const lowCount = pantry.filter((p) => Number(p.quantity) > 0 && Number(p.quantity) <= Number(p.lowThreshold ?? 1)).length;
  const outCount = pantry.filter((p) => Number(p.quantity) <= 0).length;

  const filteredItems = pantry
    .filter((item) => {
      if (selectedFilter === 'Low') return Number(item.quantity) <= Number(item.lowThreshold ?? 1);
      if (selectedFilter !== 'All') return item.category === selectedFilter;
      return true;
    })
    .filter((item) => {
      const q = searchQuery.trim().toLowerCase();
      if (!q) return true;
      return item.name.toLowerCase().includes(q) || item.category.toLowerCase().includes(q);
    })
    .sort((a, b) => {
      const aLow = Number(a.quantity) <= Number(a.lowThreshold ?? 1) ? 0 : 1;
      const bLow = Number(b.quantity) <= Number(b.lowThreshold ?? 1) ? 0 : 1;
      if (aLow !== bLow) return aLow - bLow;
      return a.name.localeCompare(b.name);
    });

  const handleFillPreset = (preset: { name: string; category: PantryCategory; unit: string; qty: number; low: number }) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setEditingItemId(null);
    setNewName(preset.name);
    setNewCategory(preset.category);
    setNewUnit(preset.unit);
    setNewQty(String(preset.qty));
    setNewLow(String(preset.low));
    setNewExpiry('');
  };

  const handleStartEdit = (item: FamilyPantryItem) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setEditingItemId(item.id);
    setNewName(item.name);
    setNewCategory(item.category);
    setNewUnit(item.unit);
    setNewQty(String(item.quantity));
    setNewLow(String(item.lowThreshold ?? 1));
    setNewExpiry(item.expiryDate || '');
    setIsAdding(true);
  };

  const handleAddItem = async () => {
    const cleanName = newName.trim();
    if (!cleanName) {
      showDialog({ title: 'Name Required', message: 'Enter an item name before saving to your pantry.', type: 'warning' });
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

    const qty = Math.max(0, parseFloat(newQty) || 0);
    const low = Math.max(0, parseFloat(newLow) || 1);
    const unit = newUnit;
    const category = newCategory;
    const expiry = newExpiry.trim() || undefined;

    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => {
      if (editingItemId) {
        return {
          ...prev,
          pantry: (prev.pantry || []).map((p) =>
            p.id === editingItemId
              ? { ...p, name: cleanName, category, quantity: qty, unit, lowThreshold: low, expiryDate: expiry, updatedAt: Date.now() }
              : p
          ),
        };
      }
      const existingIdx = (prev.pantry || []).findIndex(
        (p) => p.name.trim().toLowerCase() === cleanName.toLowerCase()
      );
      if (existingIdx >= 0) {
        return {
          ...prev,
          pantry: prev.pantry.map((p, idx) =>
            idx === existingIdx
              ? { ...p, quantity: Number((Number(p.quantity) + qty).toFixed(2)), category, unit, lowThreshold: low, expiryDate: expiry || p.expiryDate, updatedAt: Date.now() }
              : p
          ),
        };
      }
      const nextItem: FamilyPantryItem = {
        id: `pantry-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName,
        category,
        quantity: qty,
        unit,
        lowThreshold: low,
        expiryDate: expiry,
        addedBy: currentUserName,
        updatedAt: Date.now(),
      };
      return {
        ...prev,
        pantry: [nextItem, ...(prev.pantry || [])],
      };
    });

    setEditingItemId(null);
    setNewName('');
    setNewQty('2');
    setNewLow('1');
    setNewExpiry('');
    setIsAdding(false);
  };

  const handleAdjustQuantity = async (item: FamilyPantryItem, delta: number) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const step = delta;
    const nextQty = Math.max(0, Number((Number(item.quantity) + step).toFixed(2)));
    const crossedIntoLow =
      delta < 0 &&
      autoRestock &&
      Number(item.quantity) > Number(item.lowThreshold ?? 1) &&
      nextQty <= Number(item.lowThreshold ?? 1);

    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      pantry: (prev.pantry || []).map((p) =>
        p.id === item.id ? { ...p, quantity: nextQty, updatedAt: Date.now() } : p
      ),
    }));

    if (crossedIntoLow) {
      const { addedCount } = await FamilyHubService.getInstance().addItemsToGroceryList(circleId, [
        `${item.name} (restock)`,
      ]);
      if (addedCount > 0) {
        showDialog({
          title: 'Added to Grocery List',
          message: `${item.name} is running low (${nextQty} ${item.unit}). Added to your Weekly Groceries list.`,
          type: 'info',
        });
      }
    }
  };

  const handleSendSingleToGrocery = async (item: FamilyPantryItem) => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const { addedCount } = await FamilyHubService.getInstance().addItemsToGroceryList(circleId, [
      `${item.name} (restock)`,
    ]);
    showDialog({
      title: addedCount > 0 ? 'Added to Groceries' : 'Already on Grocery List',
      message:
        addedCount > 0
          ? `${item.name} was added to your Weekly Groceries list.`
          : `${item.name} is already on your grocery list.`,
      type: addedCount > 0 ? 'success' : 'info',
    });
  };

  const handleSyncAllLow = async () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const { addedCount, items } = await FamilyHubService.getInstance().syncLowPantryToGroceries(circleId);
    showDialog({
      title: items.length === 0 ? 'Pantry Stocked' : addedCount > 0 ? 'Low Items Added' : 'Already Synced',
      message:
        items.length === 0
          ? 'No pantry items are currently running low.'
          : addedCount > 0
          ? `Added ${addedCount} low-stock item${addedCount === 1 ? '' : 's'} to Weekly Groceries.`
          : 'All low-stock items are already on your Grocery List.',
      type: addedCount > 0 ? 'success' : 'info',
    });
  };

  const handleDeleteItem = async (itemId: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    await FamilyHubService.getInstance().updateHubData(circleId, (prev) => ({
      ...prev,
      pantry: (prev.pantry || []).filter((p) => p.id !== itemId),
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
            <Text style={styles.headerTitle}>Family Pantry</Text>
            <Text style={styles.headerSub}>Track stock & auto-fill groceries</Text>
          </View>
          <TouchableOpacity
            style={[styles.iconCircleBtn, { backgroundColor: adaptColorForDark('#ECFDF5', __isDark, 'input') }]}
            onPress={() => setIsAdding((prev) => !prev)}
          >
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#0F7F72" strokeWidth={2.5}>
              <Path d={isAdding ? 'M18 6L6 18M6 6l12 12' : 'M12 5v14M5 12h14'} />
            </Svg>
          </TouchableOpacity>
        </View>

        <ModalScrollView refreshTrigger={modalShowTick}
          style={styles.body}
          nestedScrollEnabled={true}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.scrollContent,
            { maxWidth: modalMaxWidth, alignSelf: 'center', width: '100%' },
          ]}
        >
          {/* Summary Strip */}
          <View style={styles.summaryRow}>
            <View style={[styles.summaryBox, { borderColor: '#A7F3D0', backgroundColor: '#ECFDF5' }]}>
              <Text style={[styles.summaryNum, { color: '#0F7F72' }]}>{inStockCount}</Text>
              <Text style={styles.summaryLbl}>In Stock</Text>
            </View>
            <View style={[styles.summaryBox, { borderColor: '#FDE68A', backgroundColor: '#FFFBEB' }]}>
              <Text style={[styles.summaryNum, { color: '#D97706' }]}>{lowCount}</Text>
              <Text style={styles.summaryLbl}>Running Low</Text>
            </View>
            <View style={[styles.summaryBox, { borderColor: '#FECACA', backgroundColor: '#FEF2F2' }]}>
              <Text style={[styles.summaryNum, { color: '#DC2626' }]}>{outCount}</Text>
              <Text style={styles.summaryLbl}>Out of Stock</Text>
            </View>
          </View>

          {/* Action Row */}
          <View style={[styles.actionsRow, twoCol && { flexDirection: 'row' }]}>
            <TouchableOpacity style={[styles.primaryBtn, { flex: 1, backgroundColor: '#0F7F72' }]} onPress={handleSyncAllLow}>
              <Text style={styles.primaryBtnText}>
                Add Low Items to Grocery ({lowCount + outCount})
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.secondaryBtn, { flex: 1 }]}
              onPress={() => {
                onClose();
                onOpenMealSuggestions();
              }}
            >
              <Text style={styles.secondaryBtnText}>Suggest Meals from Pantry</Text>
            </TouchableOpacity>
          </View>

          {/* Auto-Restock Switch */}
          <View style={styles.autoRestockBar}>
            <View style={{ flex: 1 }}>
              <Text style={styles.autoTitle}>Auto-add low items to Grocery List</Text>
              <Text style={styles.autoSub}>Triggers when quantity drops to or below alert threshold</Text>
            </View>
            <Switch
              value={autoRestock}
              onValueChange={setAutoRestock}
              trackColor={{ false: '#CBD5E1', true: '#99F6E4' }}
              thumbColor={autoRestock ? '#0F7F72' : '#FFFFFF'}
            />
          </View>

          {/* Add / Edit Item Card */}
          {isAdding && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>{editingItemId ? 'Edit Pantry Item' : 'Add Pantry Item'}</Text>
              {!editingItemId && (
                <>
                  <Text style={styles.subLabel}>Tap a staple to fill the form, adjust, then save</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                    {STAPLE_PRESETS.map((preset) => (
                      <TouchableOpacity
                        key={preset.name}
                        style={styles.presetChip}
                        onPress={() => handleFillPreset(preset)}
                      >
                        <Text style={styles.presetChipText}>{preset.name}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </>
              )}

              <TextInput
                style={styles.fullInput}
                placeholder="Item name (e.g. Basmati Rice, Eggs, Milk)"
                placeholderTextColor="#94A3B8"
                value={newName}
                onChangeText={setNewName}
              />

              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={styles.subLabel}>Quantity</Text>
                  <TextInput
                    style={styles.fullInput}
                    placeholder="2"
                    keyboardType="decimal-pad"
                    value={newQty}
                    onChangeText={setNewQty}
                  />
                </View>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={styles.subLabel}>Low alert at</Text>
                  <TextInput
                    style={styles.fullInput}
                    placeholder="1"
                    keyboardType="decimal-pad"
                    value={newLow}
                    onChangeText={setNewLow}
                  />
                </View>
              </View>

              <Text style={styles.subLabel}>Unit</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {PANTRY_UNITS.map((u) => (
                  <TouchableOpacity
                    key={u}
                    style={[styles.chip, newUnit === u && styles.chipActive]}
                    onPress={() => setNewUnit(u)}
                  >
                    <Text style={[styles.chipText, newUnit === u && styles.chipTextActive]}>{u}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              <Text style={styles.subLabel}>Category</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {PANTRY_CATEGORIES.map((c) => (
                  <TouchableOpacity
                    key={c}
                    style={[styles.chip, newCategory === c && styles.chipActive]}
                    onPress={() => setNewCategory(c)}
                  >
                    <Text style={[styles.chipText, newCategory === c && styles.chipTextActive]}>{c}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              <TextInput
                style={styles.fullInput}
                placeholder="Optional expiry date (YYYY-MM-DD)"
                placeholderTextColor="#94A3B8"
                value={newExpiry}
                onChangeText={setNewExpiry}
              />

              <TouchableOpacity style={styles.primaryBtn} onPress={handleAddItem}>
                <Text style={styles.primaryBtnText}>{editingItemId ? 'Update Item' : 'Save to Pantry'}</Text>
              </TouchableOpacity>
              {editingItemId && (
                <TouchableOpacity
                  style={styles.secondaryBtn}
                  onPress={() => {
                    setEditingItemId(null);
                    setIsAdding(false);
                    setNewName('');
                  }}
                >
                  <Text style={styles.secondaryBtnText}>Cancel Edit</Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          {/* Search & Category Filter */}
          <TextInput
            style={styles.searchInput}
            placeholder="Search pantry items..."
            placeholderTextColor="#94A3B8"
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {(['All', 'Low', ...PANTRY_CATEGORIES] as const).map((f) => {
              const active = selectedFilter === f;
              return (
                <TouchableOpacity
                  key={f}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => setSelectedFilter(f)}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {f === 'Low' ? `Running Low (${lowCount + outCount})` : f}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* Items Grid */}
          {filteredItems.length === 0 ? (
            <View style={styles.emptyCard}>
              <Svg width={36} height={36} viewBox="0 0 24 24" fill="none" stroke="#94A3B8" strokeWidth={1.8}>
                <Rect x="4" y="4" width="16" height="16" rx="3" />
                <Path d="M4 10h16M9 4v6M15 10v10" />
              </Svg>
              <Text style={styles.emptyTitle}>
                {pantry.length === 0 ? 'Your Pantry Is Empty' : 'No matching items'}
              </Text>
              <Text style={styles.emptySub}>
                {pantry.length === 0
                  ? 'Tap + to add groceries you have at home and get instant meal suggestions.'
                  : 'Try clearing your search or switching categories.'}
              </Text>
              {pantry.length === 0 && (
                <TouchableOpacity style={[styles.primaryBtn, { paddingHorizontal: 22 }]} onPress={() => setIsAdding(true)}>
                  <Text style={styles.primaryBtnText}>Add First Item</Text>
                </TouchableOpacity>
              )}
            </View>
          ) : (
            <View style={{ gap: 16 }}>
              {PANTRY_CATEGORIES.map((cat) => {
                const shelfItems = filteredItems.filter((it) => it.category === cat);
                if (shelfItems.length === 0) return null;
                const meta = SHELF_META[cat];
                return (
                  <View key={cat} style={styles.shelfUnit}>
                    <View style={styles.shelfHeaderRow}>
                      <Text style={styles.shelfTitle}>{meta.emoji} {meta.label}</Text>
                      <Text style={styles.shelfCount}>{shelfItems.length} item{shelfItems.length === 1 ? '' : 's'}</Text>
                    </View>
                    <View style={[styles.jarRow, twoCol && { justifyContent: 'flex-start' }]}>
                      {shelfItems.map((item) => {
                        const qty = Number(item.quantity);
                        const low = Number(item.lowThreshold ?? 1);
                        const isOut = qty <= 0;
                        const isLow = qty > 0 && qty <= low;
                        const fillPct = isOut ? 6 : Math.min(100, Math.round((qty / Math.max(low * 2.5, qty)) * 100));
                        const barColor = isOut ? '#DC2626' : isLow ? '#D97706' : '#059669';

                        return (
                          <View
                            key={item.id}
                            style={[
                              styles.jarCard,
                              isOut && { borderColor: '#FCA5A5', backgroundColor: '#FFF5F5' },
                              isLow && { borderColor: '#FCD34D' },
                            ]}
                          >
                            <View style={[styles.jarLid, { backgroundColor: barColor }]} />
                            <View style={styles.jarBody}>
                              <View style={styles.itemTopRow}>
                                <View style={[styles.jarBadge, { backgroundColor: meta.jarColor }]}>
                                  <Text style={{ fontSize: 15 }}>{meta.emoji}</Text>
                                </View>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                  <TouchableOpacity
                                    onPress={() => handleStartEdit(item)}
                                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                  >
                                    <Svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                                      <Path d="M12 20h9" />
                                      <Path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
                                    </Svg>
                                  </TouchableOpacity>
                                  <TouchableOpacity
                                    onPress={() => handleDeleteItem(item.id)}
                                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                  >
                                    <Svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="#94A3B8" strokeWidth={2.4}>
                                      <Path d="M18 6L6 18M6 6l12 12" />
                                    </Svg>
                                  </TouchableOpacity>
                                </View>
                              </View>
                              <Text style={styles.itemName} numberOfLines={1}>{item.name}</Text>
                              {!!item.expiryDate && (
                                <Text style={styles.itemMeta} numberOfLines={1}>Exp {item.expiryDate}</Text>
                              )}

                              <View style={styles.fillTrack}>
                                <View style={[styles.fillBar, { width: `${fillPct}%`, backgroundColor: barColor }]} />
                              </View>

                              <View style={styles.stepperCompact}>
                                <TouchableOpacity
                                  style={styles.stepBtnCompact}
                                  onPress={() => handleAdjustQuantity(item, -1)}
                                >
                                  <Text style={styles.stepBtnText}>−</Text>
                                </TouchableOpacity>
                                <Text style={styles.qtyTextCompact} numberOfLines={1}>
                                  {qty} {item.unit}
                                </Text>
                                <TouchableOpacity
                                  style={styles.stepBtnCompact}
                                  onPress={() => handleAdjustQuantity(item, 1)}
                                >
                                  <Text style={styles.stepBtnText}>+</Text>
                                </TouchableOpacity>
                              </View>

                              {(isLow || isOut) && (
                                <TouchableOpacity
                                  style={styles.restockBtn}
                                  onPress={() => handleSendSingleToGrocery(item)}
                                >
                                  <Text style={styles.restockBtnText}>+ Grocery</Text>
                                </TouchableOpacity>
                              )}
                            </View>
                          </View>
                        );
                      })}
                    </View>
                    {/* Wooden Shelf Plank */}
                    <View style={styles.shelfPlank} />
                    <View style={styles.shelfLip} />
                  </View>
                );
              })}
            </View>
          )}
        </ModalScrollView>
      </View>
    </Modal>
  );
};

const baseStyles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FBF6EE' },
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
  scrollContent: { padding: 16, paddingBottom: 64, gap: 12 },
  shelfUnit: { marginTop: 4 },
  shelfHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 4, marginBottom: 8 },
  shelfTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 16, color: '#5B3A1E' },
  shelfCount: { fontFamily: 'Nunito-Bold', fontSize: 11.5, color: '#8C6239' },
  jarRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10, paddingHorizontal: 6 },
  jarCard: {
    width: '48%',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: '#E8D9C5',
    shadowColor: '#5B3A1E',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
  },
  jarLid: { height: 6, width: '100%' },
  jarBody: { padding: 10, gap: 6 },
  jarBadge: { width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  fillTrack: { height: 6, borderRadius: 3, backgroundColor: '#F1E8DC', overflow: 'hidden' },
  fillBar: { height: '100%', borderRadius: 3 },
  stepperCompact: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FBF6EE',
    borderRadius: 10,
    padding: 3,
    borderWidth: 1,
    borderColor: '#E8D9C5',
  },
  stepBtnCompact: {
    width: 26,
    height: 26,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyTextCompact: { fontFamily: 'Nunito-ExtraBold', fontSize: 12, color: '#4A3018', flex: 1, textAlign: 'center' },
  restockBtn: {
    backgroundColor: '#FEF3C7',
    borderRadius: 8,
    paddingVertical: 5,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#FCD34D',
  },
  restockBtnText: { fontFamily: 'Nunito-ExtraBold', fontSize: 11, color: '#B45309' },
  shelfPlank: {
    height: 12,
    backgroundColor: '#D6AE7B',
    borderRadius: 4,
    marginTop: 4,
  },
  shelfLip: {
    height: 6,
    backgroundColor: '#B88B58',
    borderBottomLeftRadius: 6,
    borderBottomRightRadius: 6,
    marginHorizontal: 6,
    shadowColor: '#3E2712',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18,
    shadowRadius: 4,
    elevation: 3,
  },
  summaryRow: { flexDirection: 'row', gap: 10 },
  summaryBox: {
    flex: 1,
    borderRadius: 16,
    paddingVertical: 12,
    alignItems: 'center',
    borderWidth: 1,
  },
  summaryNum: { fontFamily: 'Fredoka-Bold', fontSize: 22 },
  summaryLbl: { fontFamily: 'Nunito-Bold', fontSize: 11.5, color: '#475569' },
  actionsRow: { gap: 8 },
  primaryBtn: {
    backgroundColor: '#2F5FD0',
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: { fontFamily: 'Nunito-ExtraBold', fontSize: 13.5, color: '#FFFFFF' },
  secondaryBtn: {
    backgroundColor: '#EFF6FF',
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  secondaryBtnText: { fontFamily: 'Nunito-ExtraBold', fontSize: 13.5, color: '#2F5FD0' },
  autoRestockBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 13,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  autoTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 14, color: '#17203A' },
  autoSub: { fontFamily: 'Nunito-Bold', fontSize: 11.5, color: '#64748B' },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cardTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 16.5, color: '#17203A' },
  subLabel: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#64748B' },
  presetChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  presetChipText: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#0F7F72' },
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
  searchInput: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    fontFamily: 'Nunito-Bold',
    fontSize: 13.5,
    color: '#17203A',
  },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0' },
  chipActive: { backgroundColor: '#2F5FD0', borderColor: '#2F5FD0' },
  chipText: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#475569' },
  chipTextActive: { color: '#FFFFFF' },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 28,
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  emptyTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 17, color: '#17203A' },
  emptySub: { fontFamily: 'Nunito-Bold', fontSize: 13, color: '#64748B', textAlign: 'center', marginBottom: 6 },
  gridWrap: { gap: 10 },
  gridWrapTwoCol: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  itemCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    gap: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  itemTopRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  itemName: { fontFamily: 'Fredoka-SemiBold', fontSize: 15.5, color: '#17203A' },
  itemMeta: { fontFamily: 'Nunito-Bold', fontSize: 11.5, color: '#64748B' },
  statusPill: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 10 },
  statusPillText: { fontFamily: 'Nunito-ExtraBold', fontSize: 10.5 },
  itemBottomRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 4,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  stepBtn: {
    width: 28,
    height: 28,
    borderRadius: 9,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  stepBtnText: { fontFamily: 'Nunito-ExtraBold', fontSize: 16, color: '#17203A', lineHeight: 19 },
  qtyText: { fontFamily: 'Nunito-ExtraBold', fontSize: 13, color: '#17203A', minWidth: 42, textAlign: 'center' },
  groceryMiniBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  groceryMiniText: { fontFamily: 'Nunito-ExtraBold', fontSize: 11.5, color: '#2F5FD0' },
});
