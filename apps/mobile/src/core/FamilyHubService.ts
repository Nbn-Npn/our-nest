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

export interface FamilyBudgetData {
  monthlyLimit: number;
  transactions: FamilyBudgetTransaction[];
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

export interface FamilyNote {
  id: string;
  title: string;
  content: string;
  color: string;
  category: string;
  pinned: boolean;
  createdBy: string;
  sharedWith: string[]; // ['PRIVATE'], ['ALL'], or specific member names
  createdAt: number;
  updatedAt: number;
}

export interface FamilyTaskItem {
  id: string;
  title: string;
  assignedTo: string;
  assignedBy?: string;
  dueTime: string;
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

export interface CircleHubData {
  lists: FamilyList[];
  calendar: FamilyCalendarEvent[];
  budget: FamilyBudgetData;
  documents: FamilyDocument[];
  documentFolders: string[];
  specialDays: FamilySpecialDay[];
  meals: WeeklyMealPlan;
  timetable: FamilyTimetableEntry[];
  recipes: FamilyRecipe[];
  gallery: FamilyGalleryItem[];
  galleryAlbums: string[];
  notes: FamilyNote[];
  tasks: FamilyTaskItem[];
  kidAppControls: KidAppControlProfile[];
  iceCards: FamilyIceCard[];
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
    lists: [
      {
        id: 'list-1',
        title: 'Weekly Groceries',
        color: '#38BDF8',
        updatedAt: Date.now(),
        items: [
          { id: 'li-1', text: 'Fresh milk & yogurt', done: true },
          { id: 'li-2', text: 'Seasonal fruits & apples', done: false },
          { id: 'li-3', text: 'Whole grain bread', done: false },
        ],
      },
      {
        id: 'list-2',
        title: 'School & Weekend Packing',
        color: '#2F5FD0',
        updatedAt: Date.now(),
        items: [
          { id: 'li-4', text: 'Maya sports uniform', done: true },
          { id: 'li-5', text: 'First-aid kit in SUV', done: false },
        ],
      },
    ],
    calendar: [
      {
        id: 'cal-1',
        title: 'Family Dinner & Lake Walk',
        date: getDefaultDateOffset(2),
        time: '6:30 PM',
        memberName: 'All Family',
        color: '#10B981',
        notes: 'Meet at Home Sanctuary at 6:15 PM',
      },
    ],
    budget: {
      monthlyLimit: 2500,
      transactions: [
        {
          id: 'tx-1',
          title: 'Monthly Groceries',
          amount: 245,
          type: 'expense',
          category: 'Food',
          date: getDefaultDateOffset(-2),
          memberName: 'Sarah',
        },
        {
          id: 'tx-2',
          title: 'Fuel & Car Wash',
          amount: 68,
          type: 'expense',
          category: 'Transport',
          date: getDefaultDateOffset(-1),
          memberName: 'Sam',
        },
      ],
    },
    documents: [],
    documentFolders: [...DEFAULT_DOCUMENT_FOLDERS],
    specialDays: [
      {
        id: 'sd-1',
        title: "Maya's Birthday",
        date: getDefaultDateOffset(18),
        emoji: '🎂',
        category: 'Birthday',
      },
      {
        id: 'sd-2',
        title: 'Family Mountain Trip',
        date: getDefaultDateOffset(42),
        emoji: '🏔️',
        category: 'Vacation',
      },
    ],
    meals: {
      Mon: { breakfast: 'Oatmeal & Berries', lunch: 'Grilled Chicken Salad', dinner: 'Dal Bhat & Greens' },
      Tue: { breakfast: 'Eggs & Toast', lunch: 'Veggie Wrap', dinner: 'Pasta Primavera' },
      Wed: { breakfast: 'Smoothie Bowl', lunch: 'Quinoa Bowl', dinner: 'Stir-Fry Tofu & Rice' },
      Thu: { breakfast: 'Pancakes', lunch: 'Tomato Soup & Sandwich', dinner: 'Grilled Fish & Veggies' },
      Fri: { breakfast: 'Yogurt Granola', lunch: 'Noodle Bowl', dinner: 'Homemade Pizza Night' },
      Sat: { breakfast: 'Aloo Paratha', lunch: 'Momo Dumplings', dinner: 'Family BBQ' },
      Sun: { breakfast: 'French Toast', lunch: 'Roast Chicken', dinner: 'Light Soup & Salad' },
    },
    timetable: [
      {
        id: 'tt-1',
        day: 'Mon',
        startTime: '8:15 AM',
        endTime: '2:30 PM',
        title: 'Lincoln High School Classes',
        memberName: 'Maya',
        color: '#2F5FD0',
      },
      {
        id: 'tt-2',
        day: 'Mon',
        startTime: '4:00 PM',
        endTime: '5:15 PM',
        title: 'Track & Field Practice',
        memberName: 'Maya',
        color: '#EC4899',
      },
    ],
    recipes: [],
    gallery: [],
    galleryAlbums: [...DEFAULT_GALLERY_ALBUMS],
    notes: [
      {
        id: 'note-1',
        title: 'Home Wi-Fi & Gate Code',
        content: 'Wi-Fi: OurNest-5G\nPassword: ask Mom/Dad\nSide gate latch code: 4419',
        color: '#FEF3C7',
        category: 'Home',
        pinned: true,
        createdBy: 'Sarah',
        sharedWith: ['ALL'],
        createdAt: Date.now() - 86400000,
        updatedAt: Date.now() - 86400000,
      },
      {
        id: 'note-2',
        title: 'Weekend Picnic Ideas',
        content: 'Bring frisbee, extra water bottles, fruit box, and sunscreen for Lakeside Park.',
        color: '#DBEAFE',
        category: 'Plans',
        pinned: false,
        createdBy: 'Sarah',
        sharedWith: ['Maya', 'Sam'],
        createdAt: Date.now() - 3600000,
        updatedAt: Date.now() - 3600000,
      },
    ],
    tasks: [
      {
        id: 'task-1',
        title: 'Pack science lab notebook for tomorrow',
        assignedTo: 'Maya',
        assignedBy: 'Sarah',
        dueTime: 'Today · 7:30 PM',
        done: false,
        priority: 'urgent',
        rewardType: 'screen_time',
        rewardAmount: 20,
        rewardClaimed: false,
        createdAt: Date.now(),
      },
      {
        id: 'task-2',
        title: 'Check tire pressure before weekend trip',
        assignedTo: 'Sam',
        assignedBy: 'David',
        dueTime: 'Tomorrow · 9:00 AM',
        done: false,
        priority: 'normal',
        rewardType: 'allowance',
        rewardAmount: 10,
        rewardClaimed: false,
        createdAt: Date.now() - 3600000,
      },
    ],
    iceCards: [
      {
        id: 'ice-sarah',
        memberName: 'Sarah',
        bloodType: 'O+',
        allergies: 'None known',
        medications: 'Daily vitamin',
        conditions: 'None',
        insuranceProvider: 'Family Health Shield',
        insurancePolicyNo: 'FHS-8842-01',
        primaryDoctor: 'Dr. Patel · +1 (555) 401-2200',
        emergencyContacts: [
          { name: 'David (Spouse)', relation: 'Husband', phone: '+1 (555) 987-6543' },
        ],
        organDonor: true,
        notes: 'Primary family circle organizer.',
        updatedAt: Date.now(),
      },
      {
        id: 'ice-maya',
        memberName: 'Maya',
        bloodType: 'A+',
        allergies: 'Peanuts (Carry EpiPen in backpack)',
        medications: 'Albuterol inhaler (as needed)',
        conditions: 'Mild exercise asthma',
        insuranceProvider: 'Family Health Shield',
        insurancePolicyNo: 'FHS-8842-02',
        primaryDoctor: 'Dr. Lin · +1 (555) 301-8899',
        emergencyContacts: [
          { name: 'Sarah (Mom)', relation: 'Mother', phone: '+1 (555) 234-5678' },
          { name: 'Sam (Brother)', relation: 'Brother', phone: '+1 (555) 987-6543' },
        ],
        organDonor: false,
        notes: 'School nurse has backup inhaler & EpiPen.',
        updatedAt: Date.now(),
      },
      {
        id: 'ice-sam',
        memberName: 'Sam',
        bloodType: 'O+',
        allergies: 'Penicillin',
        medications: 'None',
        conditions: 'None',
        insuranceProvider: 'Family Health Shield',
        insurancePolicyNo: 'FHS-8842-03',
        primaryDoctor: 'Dr. Patel · +1 (555) 401-2200',
        emergencyContacts: [
          { name: 'Sarah (Mom)', relation: 'Mother', phone: '+1 (555) 234-5678' },
        ],
        organDonor: true,
        notes: 'Emergency contact card for driving.',
        updatedAt: Date.now(),
      },
    ],
    kidAppControls: [
      {
        kidName: 'Maya',
        dailyScreenLimitMinutes: 150,
        bedtimeLockEnabled: true,
        bedtimeWindow: '9:30 PM – 6:30 AM',
        apps: [
          { id: 'app-1', name: 'YouTube', category: 'Video', emoji: '▶️', usedMinutesToday: 44, dailyLimitMinutes: 45, isAllowed: true },
          { id: 'app-2', name: 'Instagram', category: 'Social', emoji: '📸', usedMinutesToday: 28, dailyLimitMinutes: 30, isAllowed: true },
          { id: 'app-3', name: 'Roblox', category: 'Games', emoji: '🎮', usedMinutesToday: 19, dailyLimitMinutes: 30, isAllowed: true },
          { id: 'app-4', name: 'TikTok', category: 'Social', emoji: '🎵', usedMinutesToday: 0, dailyLimitMinutes: 15, isAllowed: false },
          { id: 'app-5', name: 'Khan Academy', category: 'Education', emoji: '📚', usedMinutesToday: 35, dailyLimitMinutes: 0, isAllowed: true },
          { id: 'app-6', name: 'Chrome Browser', category: 'Browser', emoji: '🌐', usedMinutesToday: 14, dailyLimitMinutes: 60, isAllowed: true },
        ],
      },
    ],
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
            monthlyLimit: Number(raw.budget.monthlyLimit) || base.budget.monthlyLimit,
            transactions: Array.isArray(raw.budget.transactions) ? raw.budget.transactions : [],
          }
        : base.budget,
      documents: Array.isArray(raw.documents) ? raw.documents : base.documents,
      documentFolders: Array.isArray(raw.documentFolders) && raw.documentFolders.length > 0
        ? raw.documentFolders
        : base.documentFolders,
      specialDays: Array.isArray(raw.specialDays) ? raw.specialDays : base.specialDays,
      meals: raw.meals && typeof raw.meals === 'object' ? { ...base.meals, ...raw.meals } : base.meals,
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
}
