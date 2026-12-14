import AsyncStorage from '@react-native-async-storage/async-storage';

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
  addedBy: string;
  createdAt: number;
}

export interface FamilyTaskItem {
  id: string;
  title: string;
  assignedTo: string;
  dueTime: string;
  done: boolean;
  priority: 'normal' | 'urgent';
  createdAt: number;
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
  bedtimeLockEnabled: boolean;
  bedtimeWindow: string;
  apps: KidAppRule[];
}

export interface CircleHubData {
  lists: FamilyList[];
  calendar: FamilyCalendarEvent[];
  budget: FamilyBudgetData;
  documents: FamilyDocument[];
  specialDays: FamilySpecialDay[];
  meals: WeeklyMealPlan;
  timetable: FamilyTimetableEntry[];
  recipes: FamilyRecipe[];
  gallery: FamilyGalleryItem[];
  tasks: FamilyTaskItem[];
  kidAppControls: KidAppControlProfile[];
}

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
    tasks: [
      {
        id: 'task-1',
        title: 'Pack science lab notebook for tomorrow',
        assignedTo: 'Maya',
        dueTime: 'Today · 7:30 PM',
        done: false,
        priority: 'urgent',
        createdAt: Date.now(),
      },
      {
        id: 'task-2',
        title: 'Check tire pressure before weekend trip',
        assignedTo: 'Sam',
        dueTime: 'Tomorrow · 9:00 AM',
        done: false,
        priority: 'normal',
        createdAt: Date.now() - 3600000,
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

  public async getHubData(circleId: string): Promise<CircleHubData> {
    if (this.cache.has(circleId)) {
      return this.cache.get(circleId)!;
    }
    try {
      const raw = await AsyncStorage.getItem(`${STORAGE_KEY_PREFIX}${circleId}`);
      if (raw) {
        const parsed = JSON.parse(raw) as CircleHubData;
        const merged = { ...createInitialHubData(), ...parsed };
        this.cache.set(circleId, merged);
        return merged;
      }
    } catch {}
    const initial = createInitialHubData();
    this.cache.set(circleId, initial);
    await AsyncStorage.setItem(`${STORAGE_KEY_PREFIX}${circleId}`, JSON.stringify(initial)).catch(() => {});
    return initial;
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
    return next;
  }
}
