import AsyncStorage from '@react-native-async-storage/async-storage';
import { ApiService } from './api';
import { FirebaseService } from './firebase';

export interface FamilyListItem {
  id: string;
  text: string;
  done: boolean;
}

export interface FamilyList {
  id: string;
  title: string;
  color: string;
  items: FamilyListItem[];
  updatedAt: number;
}

export interface FamilyCalendarEvent {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  time: string;
  memberName: string;
  color: string;
  notes?: string;
}

export interface FamilyBudgetTransaction {
  id: string;
  title: string;
  amount: number;
  type: 'expense' | 'income';
  category: string;
  date: string;
  memberName: string;
}

export interface FamilySubscription {
  id: string;
  name: string;
  amount: number;
  billingCycle: 'monthly' | 'yearly' | 'weekly';
  nextBillingDate: string; // YYYY-MM-DD
  category: string;
  active: boolean;
  notes?: string;
}

export interface FamilyBudgetData {
  monthlyLimit: number;
  transactions: FamilyBudgetTransaction[];
  subscriptions?: FamilySubscription[];
}

export interface FamilyDocument {
  id: string;
  title: string;
  category: 'ID' | 'Medical' | 'Insurance' | 'School' | 'Other';
  folder?: string;
  notes: string;
  imageUri?: string;
  addedBy: string;
  date: string;
}

export interface FamilySpecialDay {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  emoji: string;
  category: string;
}

export interface DayMealPlan {
  breakfast: string;
  lunch: string;
  dinner: string;
}

export type WeeklyMealPlan = Record<string, DayMealPlan>;

export interface FamilyTimetableEntry {
  id: string;
  day: string; // Mon..Sun
  startTime: string;
  endTime: string;
  title: string;
  memberName: string;
  color: string;
}

export interface FamilyRecipe {
  id: string;
  title: string;
  prepTime: string;
  servings: string;
  ingredients: string[];
  steps: string;
  imageUri?: string;
  addedBy: string;
}

export interface FamilyGalleryItem {
  id: string;
  uri: string;
  caption: string;
  album?: string;
  favorite?: boolean;
  addedBy: string;
  createdAt: number;
}

export interface FamilyNoteDrawingPath {
  d: string;
  color: string;
  width: number;
}

export interface FamilyNote {
  id: string;
  title: string;
  content: string;
  color: string;
  category: string;
  pinned: boolean;
  createdBy: string;
  sharedWith: string[]; // ['PRIVATE'], ['ALL'], or specific member names
  images?: string[];
  drawings?: { paths: FamilyNoteDrawingPath[] };
  createdAt: number;
  updatedAt: number;
}

export interface FamilyTaskItem {
  id: string;
  title: string;
  assignedTo: string;
  assignedBy?: string;
  dueTime: string;
  dueDate?: string; // YYYY-MM-DD
  dueTimestamp?: number;
  repeatRule?: 'none' | 'daily' | 'weekdays' | 'weekly' | 'custom';
  repeatDays?: number[]; // 0=Sun..6=Sat
  reminderEnabled?: boolean;
  notificationId?: string;
  notificationIds?: string[];
  done: boolean;
  priority: 'normal' | 'urgent';
  rewardType?: 'none' | 'allowance' | 'screen_time';
  rewardAmount?: number; // USD for allowance, minutes for screen_time
  rewardClaimed?: boolean;
  approvedBy?: string;
  createdAt: number;
}

export interface FamilyIceContact {
  name: string;
  relation: string;
  phone: string;
}

export interface FamilyIceCard {
  id: string;
  memberName: string;
  bloodType: string;
  allergies: string;
  medications: string;
  conditions: string;
  insuranceProvider: string;
  insurancePolicyNo: string;
  primaryDoctor: string;
  emergencyContacts: FamilyIceContact[];
  organDonor: boolean;
  notes: string;
  updatedAt: number;
}

export interface KidAppRule {
  id: string;
  name: string;
  packageName?: string;
  category: 'Social' | 'Video' | 'Games' | 'Education' | 'Browser';
  emoji: string;
  usedMinutesToday: number;
  dailyLimitMinutes: number; // 0 = unlimited
  isAllowed: boolean;
}

export interface KidAppControlProfile {
  kidName: string;
  dailyScreenLimitMinutes: number;
  bonusMinutesEarned?: number;
  bedtimeLockEnabled: boolean;
  bedtimeWindow: string;
  apps: KidAppRule[];
}

export type PantryCategory =
  | 'Produce'
  | 'Dairy & Eggs'
  | 'Grains & Pasta'
  | 'Proteins'
  | 'Spices & Oils'
  | 'Snacks & Drinks'
  | 'Frozen'
  | 'Other';

export interface FamilyPantryItem {
  id: string;
  name: string;
  category: PantryCategory;
  quantity: number;
  unit: string; // pcs, kg, g, L, pack, bottles, cups
  lowThreshold: number;
  expiryDate?: string;
  addedBy?: string;
  updatedAt: number;
}

export interface FamilyPrescription {
  id: string;
  memberName: string;
  assignedTo?: string; // Caregiver / member alerted when taken
  medicationName: string;
  dosage: string;
  scheduleTimes: string; // e.g. '8:00 AM, 8:00 PM'
  frequency: 'Daily' | 'Twice Daily' | 'With Meals' | 'Weekly' | 'As Needed';
  doctorName?: string;
  notes?: string;
  photoUri?: string;
  reminderEnabled?: boolean;
  reminderIds?: string[];
  takenToday?: boolean;
  lastTakenAt?: number;
  updatedAt: number;
}

export interface SeniorCareSuggestion {
  id: string;
  memberName: string;
  text: string;
  category: 'Health' | 'Meal' | 'Activity' | 'Reminder' | 'General';
  createdAt: number;
}

export interface SeniorCareHistoryEntry {
  id: string;
  type: 'check_in' | 'medication';
  title: string;
  memberName: string;
  actorName?: string;
  timestamp: number;
  notes?: string;
}

export interface CircleHubData {
  lists: FamilyList[];
  calendar: FamilyCalendarEvent[];
  budget: FamilyBudgetData;
  documents: FamilyDocument[];
  documentFolders: string[];
  specialDays: FamilySpecialDay[];
  meals: WeeklyMealPlan;
  pantry: FamilyPantryItem[];
  timetable: FamilyTimetableEntry[];
  recipes: FamilyRecipe[];
  gallery: FamilyGalleryItem[];
  galleryAlbums: string[];
  notes: FamilyNote[];
  tasks: FamilyTaskItem[];
  kidAppControls: KidAppControlProfile[];
  iceCards: FamilyIceCard[];
  prescriptions: FamilyPrescription[];
  seniorSuggestions: SeniorCareSuggestion[];
  seniorHistory: SeniorCareHistoryEntry[];
}

export const DEFAULT_DOCUMENT_FOLDERS = [
  'IDs & Passports',
  'Medical & Health',
  'Insurance',
  'Home & Car',
  'School',
];

export const DEFAULT_GALLERY_ALBUMS = ['Family Trips', 'Milestones', 'Everyday'];

export const DAYS_OF_WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function getDefaultDateOffset(daysAhead: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  return d.toISOString().split('T')[0];
}

function createInitialHubData(): CircleHubData {
  return {
    lists: [],
    calendar: [],
    budget: {
      monthlyLimit: 2500,
      transactions: [],
      subscriptions: [],
    },
    documents: [],
    documentFolders: [...DEFAULT_DOCUMENT_FOLDERS],
    specialDays: [],
    meals: {},
    pantry: [],
    timetable: [],
    recipes: [],
    gallery: [],
    galleryAlbums: [...DEFAULT_GALLERY_ALBUMS],
    notes: [],
    tasks: [],
    iceCards: [],
    prescriptions: [],
    seniorSuggestions: [],
    seniorHistory: [],
    kidAppControls: [],
  };
}

const STORAGE_KEY_PREFIX = '@ournest_family_hub_v1_';

export class FamilyHubService {
  private static instance: FamilyHubService;
  private cache: Map<string, CircleHubData> = new Map();
  private listeners: Array<(circleId: string, data: CircleHubData) => void> = [];

  private constructor() {}

  public static getInstance(): FamilyHubService {
    if (!FamilyHubService.instance) {
      FamilyHubService.instance = new FamilyHubService();
    }
    return FamilyHubService.instance;
  }

  public subscribe(listener: (circleId: string, data: CircleHubData) => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private notify(circleId: string, data: CircleHubData) {
    this.listeners.forEach((l) => {
      try {
        l(circleId, data);
      } catch {}
    });
  }

  private normalizeHubData(raw?: Partial<CircleHubData>): CircleHubData {
    const base = createInitialHubData();
    if (!raw || typeof raw !== 'object') return base;
    return {
      ...base,
      ...raw,
      lists: Array.isArray(raw.lists) ? raw.lists : base.lists,
      calendar: Array.isArray(raw.calendar) ? raw.calendar : base.calendar,
      budget: raw.budget && typeof raw.budget === 'object'
        ? {
            monthlyLimit: Math.max(
              0,
              Number.isFinite(Number(raw.budget.monthlyLimit))
                ? Number(raw.budget.monthlyLimit)
                : base.budget.monthlyLimit
            ),
            transactions: Array.isArray(raw.budget.transactions) ? raw.budget.transactions : [],
            subscriptions: Array.isArray(raw.budget.subscriptions) ? raw.budget.subscriptions : [],
          }
        : base.budget,
      documents: Array.isArray(raw.documents) ? raw.documents : base.documents,
      documentFolders: Array.isArray(raw.documentFolders) && raw.documentFolders.length > 0
        ? raw.documentFolders
        : base.documentFolders,
      specialDays: Array.isArray(raw.specialDays) ? raw.specialDays : base.specialDays,
      meals: raw.meals && typeof raw.meals === 'object' ? { ...base.meals, ...raw.meals } : base.meals,
      pantry: Array.isArray(raw.pantry) ? raw.pantry : base.pantry,
      timetable: Array.isArray(raw.timetable) ? raw.timetable : base.timetable,
      recipes: Array.isArray(raw.recipes) ? raw.recipes : base.recipes,
      gallery: Array.isArray(raw.gallery) ? raw.gallery : base.gallery,
      galleryAlbums: Array.isArray(raw.galleryAlbums) && raw.galleryAlbums.length > 0
        ? raw.galleryAlbums
        : base.galleryAlbums,
      notes: Array.isArray(raw.notes) ? raw.notes : base.notes,
      tasks: Array.isArray(raw.tasks) ? raw.tasks : base.tasks,
      kidAppControls: Array.isArray(raw.kidAppControls) ? raw.kidAppControls : base.kidAppControls,
      iceCards: Array.isArray(raw.iceCards) ? raw.iceCards : base.iceCards,
      prescriptions: Array.isArray(raw.prescriptions) ? raw.prescriptions : base.prescriptions,
      seniorSuggestions: Array.isArray(raw.seniorSuggestions) ? raw.seniorSuggestions : base.seniorSuggestions,
      seniorHistory: Array.isArray(raw.seniorHistory) ? raw.seniorHistory : base.seniorHistory,
    };
  }

  public async getHubData(circleId: string): Promise<CircleHubData> {
    if (this.cache.has(circleId)) {
      return this.cache.get(circleId)!;
    }
    try {
      const raw = await AsyncStorage.getItem(`${STORAGE_KEY_PREFIX}${circleId}`);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<CircleHubData>;
        const merged = this.normalizeHubData(parsed);
        this.cache.set(circleId, merged);
        // Background refresh from server
        this.syncFromCloud(circleId).catch(() => {});
        return merged;
      }
    } catch {}
    const initial = createInitialHubData();
    this.cache.set(circleId, initial);
    await AsyncStorage.setItem(`${STORAGE_KEY_PREFIX}${circleId}`, JSON.stringify(initial)).catch(() => {});
    // Try hydrating from server/cloud if already stored remotely
    this.syncFromCloud(circleId).catch(() => {});
    return initial;
  }

  public async applyRemoteHubData(circleId: string, remote: Partial<CircleHubData>): Promise<CircleHubData> {
    const merged: CircleHubData = this.normalizeHubData(remote);
    this.cache.set(circleId, merged);
    await AsyncStorage.setItem(`${STORAGE_KEY_PREFIX}${circleId}`, JSON.stringify(merged)).catch(() => {});
    this.notify(circleId, merged);
    return merged;
  }

  public async syncFromCloud(circleId: string): Promise<CircleHubData | null> {
    try {
      const res = await ApiService.getHubData(circleId);
      if (res?.hub && typeof res.hub === 'object') {
        return await this.applyRemoteHubData(circleId, res.hub);
      }
    } catch {}
    return null;
  }

  public async updateHubData(
    circleId: string,
    updater: (prev: CircleHubData) => CircleHubData
  ): Promise<CircleHubData> {
    const current = await this.getHubData(circleId);
    const next = updater(current);
    this.cache.set(circleId, next);
    await AsyncStorage.setItem(`${STORAGE_KEY_PREFIX}${circleId}`, JSON.stringify(next)).catch(() => {});
    this.notify(circleId, next);
    // Sync to unified server + Firestore in background
    ApiService.saveHubData(circleId, next).catch(() => {});
    FirebaseService.saveHubData(circleId, next).catch(() => {});
    return next;
  }

  /**
   * Chore-to-Allowance & Screen-Time Rewards Engine:
   * Approving a rewarded task atomically logs an allowance income transaction OR grants bonus screen minutes.
   */
  public async approveTaskAndGrantReward(
    circleId: string,
    taskId: string,
    approverName: string
  ): Promise<{ granted: boolean; rewardType: string; rewardAmount: number; assignedTo: string; taskTitle: string }> {
    let result = { granted: false, rewardType: 'none', rewardAmount: 0, assignedTo: '', taskTitle: '' };

    await this.updateHubData(circleId, (prev) => {
      const target = prev.tasks.find((t) => t.id === taskId);
      if (!target) return prev;
      result.assignedTo = target.assignedTo;
      result.taskTitle = target.title;
      result.rewardType = target.rewardType || 'none';
      result.rewardAmount = Number(target.rewardAmount || 0);

      const shouldGrant =
        !target.rewardClaimed &&
        (target.rewardType === 'allowance' || target.rewardType === 'screen_time') &&
        result.rewardAmount > 0;

      result.granted = shouldGrant;

      const updatedTasks = prev.tasks.map((t) =>
        t.id === taskId
          ? {
              ...t,
              done: true,
              rewardClaimed: shouldGrant ? true : t.rewardClaimed,
              approvedBy: approverName,
            }
          : t
      );

      let updatedBudget = prev.budget;
      let updatedKids = prev.kidAppControls;

      if (shouldGrant && target.rewardType === 'allowance') {
        updatedBudget = {
          ...prev.budget,
          transactions: [
            {
              id: `tx-reward-${Date.now()}`,
              title: `Chore Reward: ${target.title}`,
              amount: result.rewardAmount,
              type: 'income',
              category: 'Allowance',
              date: new Date().toISOString().split('T')[0],
              memberName: target.assignedTo,
            },
            ...prev.budget.transactions,
          ],
        };
      } else if (shouldGrant && target.rewardType === 'screen_time') {
        const idx = prev.kidAppControls.findIndex(
          (k) => k.kidName.toLowerCase() === target.assignedTo.toLowerCase()
        );
        if (idx >= 0) {
          updatedKids = prev.kidAppControls.map((k, i) =>
            i === idx
              ? {
                  ...k,
                  dailyScreenLimitMinutes: k.dailyScreenLimitMinutes + result.rewardAmount,
                  bonusMinutesEarned: (k.bonusMinutesEarned || 0) + result.rewardAmount,
                }
              : k
          );
        } else {
          updatedKids = [
            ...prev.kidAppControls,
            {
              kidName: target.assignedTo,
              dailyScreenLimitMinutes: 120 + result.rewardAmount,
              bonusMinutesEarned: result.rewardAmount,
              bedtimeLockEnabled: true,
              bedtimeWindow: '9:30 PM – 6:30 AM',
              apps: [],
            },
          ];
        }
      }

      return {
        ...prev,
        tasks: updatedTasks,
        budget: updatedBudget,
        kidAppControls: updatedKids,
      };
    });

    return result;
  }

  /**
   * 1-Tap Smart Weekly Groceries builder from Meal Plan + Recipe Ingredients
   */
  public async buildSmartWeeklyGroceries(circleId: string): Promise<{ addedCount: number }> {
    let addedCount = 0;
    await this.updateHubData(circleId, (prev) => {
      const candidates = new Set<string>();
      Object.values(prev.meals || {}).forEach((day) => {
        if (day.breakfast?.trim()) candidates.add(day.breakfast.trim());
        if (day.lunch?.trim()) candidates.add(day.lunch.trim());
        if (day.dinner?.trim()) candidates.add(day.dinner.trim());
      });
      (prev.recipes || []).forEach((rec) => {
        (rec.ingredients || []).forEach((ing) => {
          if (ing.trim()) candidates.add(ing.trim());
        });
      });

      const listIdx = prev.lists.findIndex((l) => l.title.toLowerCase().includes('grocer'));
      const existingItems = listIdx >= 0 ? prev.lists[listIdx].items : [];
      const existingSet = new Set(existingItems.map((i) => i.text.toLowerCase()));

      const newItems: FamilyListItem[] = [];
      candidates.forEach((item) => {
        if (!existingSet.has(item.toLowerCase())) {
          newItems.push({ id: `li-ai-${Date.now()}-${newItems.length}`, text: item, done: false });
        }
      });
      addedCount = newItems.length;

      if (listIdx >= 0) {
        return {
          ...prev,
          lists: prev.lists.map((l, idx) =>
            idx === listIdx ? { ...l, updatedAt: Date.now(), items: [...l.items, ...newItems] } : l
          ),
        };
      }
      return {
        ...prev,
        lists: [
          {
            id: `list-groceries-${Date.now()}`,
            title: 'Weekly Groceries',
            color: '#38BDF8',
            items: newItems,
            updatedAt: Date.now(),
          },
          ...prev.lists,
        ],
      };
    });
    return { addedCount };
  }

  /**
   * Append deduplicated item strings to the Nest's Grocery List (creates "Weekly Groceries" if missing)
   */
  public async addItemsToGroceryList(
    circleId: string,
    itemTexts: string[]
  ): Promise<{ addedCount: number }> {
    const cleaned = itemTexts.map((t) => t.trim()).filter(Boolean);
    if (cleaned.length === 0) return { addedCount: 0 };

    let addedCount = 0;
    await this.updateHubData(circleId, (prev) => {
      const listIdx = prev.lists.findIndex((l) => l.title.toLowerCase().includes('grocer'));
      const existingItems = listIdx >= 0 ? prev.lists[listIdx].items : [];
      const existingLower = new Set(existingItems.map((i) => i.text.toLowerCase()));

      const toAdd: FamilyListItem[] = [];
      cleaned.forEach((raw) => {
        const key = raw.toLowerCase();
        const baseKey = key.replace(/\s*\(restock\)\s*$/i, '').trim();
        const alreadyExists =
          existingLower.has(key) ||
          existingLower.has(baseKey) ||
          Array.from(existingLower).some((e) => e.replace(/\s*\(restock\)\s*$/i, '').trim() === baseKey);
        if (!alreadyExists) {
          existingLower.add(key);
          toAdd.push({
            id: `li-pantry-${Date.now()}-${toAdd.length}`,
            text: raw,
            done: false,
          });
        }
      });

      addedCount = toAdd.length;
      if (toAdd.length === 0) return prev;

      if (listIdx >= 0) {
        return {
          ...prev,
          lists: prev.lists.map((l, idx) =>
            idx === listIdx ? { ...l, updatedAt: Date.now(), items: [...toAdd, ...l.items] } : l
          ),
        };
      }
      return {
        ...prev,
        lists: [
          {
            id: `list-groceries-${Date.now()}`,
            title: 'Weekly Groceries',
            color: '#38BDF8',
            items: toAdd,
            updatedAt: Date.now(),
          },
          ...prev.lists,
        ],
      };
    });
    return { addedCount };
  }

  /**
   * Sync all low-stock / out-of-stock pantry items (quantity <= lowThreshold) to the Grocery List
   */
  public async syncLowPantryToGroceries(
    circleId: string
  ): Promise<{ addedCount: number; items: string[] }> {
    const hub = await this.getHubData(circleId);
    const lowItems = (hub.pantry || []).filter((p) => Number(p.quantity) <= Number(p.lowThreshold ?? 1));
    if (lowItems.length === 0) return { addedCount: 0, items: [] };
    const formatted = lowItems.map((p) => `${p.name} (restock)`);
    const { addedCount } = await this.addItemsToGroceryList(circleId, formatted);
    return { addedCount, items: lowItems.map((p) => p.name) };
  }

  /**
   * Cook a meal: decrement matching pantry items by 1 (floored at 0) and optionally auto-add low items to Grocery List
   */
  public async cookMealAndDeductPantry(
    circleId: string,
    ingredients: string[],
    autoRestockToGrocery: boolean = true
  ): Promise<{ deductedItems: string[]; restockedItems: string[] }> {
    const deductedItems: string[] = [];
    const restockedItems: string[] = [];

    const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').trim();
    const ingTokens = ingredients.map((i) => norm(i)).filter(Boolean);

    await this.updateHubData(circleId, (prev) => {
      const updatedPantry = (prev.pantry || []).map((item) => {
        const pNorm = norm(item.name);
        if (!pNorm) return item;
        const pWords = pNorm.split(/\s+/).filter((w) => w.length >= 3);
        const matches = ingTokens.some((ing) => {
          if (ing.includes(pNorm) || pNorm.includes(ing)) return true;
          return pWords.some((pw) => ing.includes(pw));
        });
        if (!matches) return item;

        const nextQty = Math.max(0, Number((item.quantity - 1).toFixed(2)));
        deductedItems.push(item.name);
        if (autoRestockToGrocery && nextQty <= Number(item.lowThreshold ?? 1)) {
          restockedItems.push(item.name);
        }
        return { ...item, quantity: nextQty, updatedAt: Date.now() };
      });

      let updatedLists = prev.lists;
      if (autoRestockToGrocery && restockedItems.length > 0) {
        const listIdx = prev.lists.findIndex((l) => l.title.toLowerCase().includes('grocer'));
        const existingItems = listIdx >= 0 ? prev.lists[listIdx].items : [];
        const existingLower = new Set(
          existingItems.map((i) => i.text.toLowerCase().replace(/\s*\(restock\)\s*$/i, '').trim())
        );
        const toAdd: FamilyListItem[] = [];
        restockedItems.forEach((name) => {
          const base = name.toLowerCase().trim();
          if (!existingLower.has(base)) {
            existingLower.add(base);
            toAdd.push({
              id: `li-restock-${Date.now()}-${toAdd.length}`,
              text: `${name} (restock)`,
              done: false,
            });
          }
        });
        if (toAdd.length > 0) {
          if (listIdx >= 0) {
            updatedLists = prev.lists.map((l, idx) =>
              idx === listIdx ? { ...l, updatedAt: Date.now(), items: [...toAdd, ...l.items] } : l
            );
          } else {
            updatedLists = [
              {
                id: `list-groceries-${Date.now()}`,
                title: 'Weekly Groceries',
                color: '#38BDF8',
                items: toAdd,
                updatedAt: Date.now(),
              },
              ...prev.lists,
            ];
          }
        }
      }

      return {
        ...prev,
        pantry: updatedPantry,
        lists: updatedLists,
      };
    });

    return { deductedItems, restockedItems };
  }
}
