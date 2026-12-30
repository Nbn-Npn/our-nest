import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Modal,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  Share,
  Switch,
  Animated,
  PanResponder,
  LayoutAnimation,
  UIManager,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}
import Svg, { Path, Circle, Rect } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { useGuardian } from '../../context/GuardianContext';
import { GeofenceZone, CircleMember, UserRole, MotionState } from '../../types';
import { useAppDialog } from '../components/AppDialog';
import { KeyboardSafeView } from '../components/KeyboardSafeView';
import { useAppTheme, useThemedStyles, adaptColorForDark } from '../theme';
import { DynamicTaskBanner } from '../components/DynamicTaskBanner';
import { DeviceDetailModal } from './DeviceDetailModal';
import { ModalScrollView, useModalScrollFix } from '../components/ModalScrollView';
import { FamilyHubService, CircleHubData } from '../../core/FamilyHubService';
import {
  CirclePeopleModal,
  CirclePlacesModal,
  CircleDevicesModal,
  CirclePetsModal,
} from './hub/CircleCoreModals';
import { ListsModal, CalendarModal } from './hub/ListsAndCalendarModals';
import { BudgetModal, DocumentsModal } from './hub/BudgetAndDocsModals';
import { SpecialDaysModal, MealsModal } from './hub/SpecialDaysAndMealsModals';
import { PantryModal } from './hub/PantryModal';
import { useResponsiveLayout } from '../hooks/useResponsiveLayout';
import { TimetableModal, RecipesModal, GalleryModal } from './hub/TimetableRecipesGalleryModals';
import { TasksModal } from './hub/AppControlAndTasksModals';
import { NotesModal } from './hub/NotesModal';
import { WidgetsModal } from './hub/WidgetsModal';
import { WidgetSyncService } from '../../core/WidgetSyncService';
import { ElderlyCareModal } from './hub/ElderlyCareModal';
import { AiAssistantModal } from './hub/AiAndWeatherModals';
import { FunGamesModal } from './hub/FunGamesModal';

export interface ConnectedDevice {
  id: string;
  name: string;
  type: 'WATCH' | 'TAG' | 'OBD' | 'TRACKER';
  assignedTo: string;
  battery: number;
  status: 'ONLINE' | 'STANDBY';
  lastSync: string;
  healthSummary?: string;
  fallDetected?: boolean;
}

const PRESET_COLORS = [
  '#2F5FD0', // Blue
  '#10B981', // Emerald
  '#0F7F72', // Teal
  '#F59E0B', // Amber
  '#8B5CF6', // Purple
  '#EF4444', // Red
];

const PRESET_DIAMETERS = [
  { label: '100m', radius: 50 },
  { label: '200m', radius: 100 },
  { label: '300m', radius: 150 },
  { label: '500m', radius: 250 },
  { label: '800m', radius: 400 },
  { label: '1200m', radius: 600 },
];

const DEFAULT_NEST_TILE_ORDER: string[] = [
  'people',
  'places',
  'lists',
  'calendar',
  'budget',
  'documents',
  'specialDays',
  'pantry',
  'meals',
  'timetable',
  'recipes',
  'gallery',
  'devices',
  'pets',
  'elderlyCare',
  'notes',
  'widgets',
  'funGames',
];

const normalizeTileOrder = (saved?: string[] | null): string[] => {
  if (!Array.isArray(saved) || saved.length === 0) return [...DEFAULT_NEST_TILE_ORDER];
  const validSet = new Set(DEFAULT_NEST_TILE_ORDER);
  const seen = new Set<string>();
  const result: string[] = [];
  for (const k of saved) {
    if (validSet.has(k) && !seen.has(k)) {
      seen.add(k);
      result.push(k);
    }
  }
  for (const k of DEFAULT_NEST_TILE_ORDER) {
    if (!seen.has(k)) result.push(k);
  }
  return result;
};

interface CircleScreenProps {
  isActive?: boolean;
  onSelectMember?: (member: CircleMember) => void;
  onEditZoneOnMap?: (zone: GeofenceZone) => void;
  onAddPlaceOnMap?: () => void;
  pendingHubTool?: 'tasks' | 'lists' | null;
  onClearPendingHubTool?: () => void;
}

export const CircleScreen: React.FC<CircleScreenProps> = React.memo(({
  isActive = true,
  onSelectMember,
  onEditZoneOnMap,
  onAddPlaceOnMap,
  pendingHubTool,
  onClearPendingHubTool,
}) => {
  const {
    deviceId,
    circleId,
    circleName,
    activeInviteCode,
    updateCircleName,
    deleteCurrentCircle,
    members,
    geofences,
    devices,
    addDevice,
    removeDevice,
    pingDevice,
    toggleGeofence,
    deleteGeofence,
    addGeofence,
    updateGeofence,
    currentLocation,
    userProfile,
    settings,
    updateSettings,
    triggerParentVoiceOverride,
    startAmbientAudio,
    safetyTimers,
    guestPasses,
    elderlyCheckIns,
    hazards,
    liveWeather,
    sendDeviceTelemetry,
  } = useGuardian();

  const { showDialog } = useAppDialog();
  const { isDark, colors: themeColors } = useAppTheme();
  const styles = useThemedStyles(baseStyles);
  const { isLandscape, gridColumns, contentMaxWidth } = useResponsiveLayout();
  const tileWidthPct = gridColumns === 4 ? '23.6%' : gridColumns === 3 ? '32%' : '48.6%';

  // All-in-One Family Hub State
  const [hubData, setHubData] = useState<CircleHubData | null>(null);
  const [mealsInitialMode, setMealsInitialMode] = useState<'day' | 'week' | 'suggest'>('day');
  const [activeHubTool, setActiveHubTool] = useState<
    | null
    | 'people'
    | 'places'
    | 'devices'
    | 'pets'
    | 'lists'
    | 'calendar'
    | 'budget'
    | 'documents'
    | 'specialDays'
    | 'meals'
    | 'pantry'
    | 'timetable'
    | 'recipes'
    | 'gallery'
    | 'tasks'
    | 'notes'
    | 'widgets'
    | 'elderlyCare'
    | 'aiAssistant'
    | 'funGames'
  >(null);

  useEffect(() => {
    if (!circleId) return;
    const cid = circleId;
    let mounted = true;
    FamilyHubService.getInstance().getHubData(cid).then((d) => {
      if (mounted) setHubData(d);
    });
    const unsub = FamilyHubService.getInstance().subscribe((updatedCid, nextData) => {
      if (mounted && updatedCid === cid) {
        setHubData(nextData);
      }
    });
    return () => {
      mounted = false;
      unsub();
    };
  }, [circleId]);

  useEffect(() => {
    if (pendingHubTool) {
      setActiveHubTool(pendingHubTool);
      onClearPendingHubTool?.();
    }
  }, [pendingHubTool]);

  useEffect(() => {
    const activeGuards = safetyTimers.filter((t) => t.status === 'ACTIVE' || t.status === 'ESCALATED').length;
    const openTasks = (hubData?.tasks || []).filter((t) => !t.done).map((t) => t.title);
    const firstList = hubData?.lists?.[0];
    const pendingItems = (firstList?.items || []).filter((i) => !i.done).map((i) => i.text);
    WidgetSyncService.sync({
      circleName: circleName || 'OUR NEST',
      safetyStatus: activeGuards > 0 ? `${activeGuards} Walk-Home Guard active` : `${members.length + 1} members protected`,
      weatherLabel: liveWeather ? `${liveWeather.temperatureC}°C` : 'Live',
      tasks: openTasks.slice(0, 4),
      listTitle: firstList?.title || 'Weekly Groceries',
      listPendingCount: pendingItems.length,
      listItems: pendingItems.slice(0, 4),
    });
  }, [hubData, circleName, members.length, liveWeather, safetyTimers]);

  // Circle Edit & Settings Modal State
  const [isEditCircleModalOpen, setIsEditCircleModalOpen] = useState(false);
  const [circleEditName, setCircleEditName] = useState(circleName || 'Family Nest');

  useEffect(() => {
    if (circleName) {
      setCircleEditName(circleName);
    }
  }, [circleName]);

  // Zone Edit State
  const [editingZone, setEditingZone] = useState<GeofenceZone | null>(null);
  const [editName, setEditName] = useState<string>('');
  const [editRadius, setEditRadius] = useState<number>(150);
  const [editColor, setEditColor] = useState<string>('#2F5FD0');

  // Devices State (backed by GuardianContext + server/Firestore)
  const [selectedDevice, setSelectedDevice] = useState<ConnectedDevice | null>(null);
  const [isPairModalOpen, setIsPairModalOpen] = useState(false);
  const [newDeviceName, setNewDeviceName] = useState('');
  const [newDeviceType, setNewDeviceType] = useState<'WATCH' | 'TAG' | 'OBD' | 'TRACKER'>('WATCH');
  const [newDeviceMember, setNewDeviceMember] = useState(userProfile.name || 'You');

  const currentUserAsMember: CircleMember = {
    user_id: deviceId || 'me',
    circle_id: circleId || '',
    name: userProfile.name || 'YOU',
    email: userProfile.email || '',
    phone_number: userProfile.phone || '',
    avatar_initial: userProfile.initial,
    role: (userProfile.role || UserRole.MOM) as any,
    color: userProfile.avatarColor,
    status: 'ONLINE' as any,
    status_text: 'Here · Live GPS Active',
    location_name: 'Home Sanctuary',
    last_location: currentLocation
      ? {
          ...currentLocation,
        }
      : {
          device_id: 'dev-me',
          circle_id: 'circle-family-1',
          latitude: 28.188,
          longitude: 84.062,
          timestamp_epoch_ms: Date.now(),
          altitude_meters: 800,
          horizontal_accuracy_meters: 5,
          speed_mps: 0,
          heading_degrees: 0,
          battery_percentage: 88,
          motion_state: MotionState.STATIONARY,
          h3_res10_index: '',
        },
  };

  // Places Handlers
  const handleOpenEditZone = (zone: GeofenceZone) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (onEditZoneOnMap) {
      onEditZoneOnMap(zone);
      return;
    }
    setEditingZone(zone);
    setEditName(zone.name);
    setEditRadius(zone.radius_meters || 150);
    setEditColor(zone.color || '#2F5FD0');
  };

  const handleSaveEditZone = async () => {
    if (!editingZone) return;
    if (!editName.trim()) {
      showDialog({
        title: 'Required',
        message: 'Please enter a name for this safe zone.',
        type: 'warning',
      });
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    await updateGeofence({
      ...editingZone,
      name: editName.trim(),
      radius_meters: editRadius,
      color: editColor,
    });
    setEditingZone(null);
  };

  const handleTogglePlace = (id: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    toggleGeofence(id);
  };

  const handleDeletePlace = (id: string, name: string) => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    showDialog({
      title: 'Remove Safe Zone',
      message: `Are you sure you want to delete "${name}" from your family's safe places?`,
      type: 'danger',
      buttons: [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            deleteGeofence(id);
            if (editingZone?.geofence_id === id) {
              setEditingZone(null);
            }
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          },
        },
      ],
    });
  };

  const handleAddPlace = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (onAddPlaceOnMap) {
      onAddPlaceOnMap();
      return;
    }
    showDialog({
      title: 'Add Safe Place',
      message: 'Enter name for your new safe zone (e.g. Gym, Library, Office):',
      type: 'prompt',
      inputPlaceholder: 'Zone name...',
      buttons: [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Create',
          onPress: (name) => {
            if (!name || !name.trim()) return;
            const lat = currentLocation?.latitude ?? 28.188;
            const lng = currentLocation?.longitude ?? 84.062;
            const newZone: GeofenceZone = {
              geofence_id: `geo-${Date.now()}`,
              circle_id: 'circle-family-1',
              name: name.trim(),
              type: 'CUSTOM',
              is_active: true,
              radius_meters: 150,
              color: '#2F5FD0',
              center: { latitude: lat, longitude: lng },
              coordinates: [{ latitude: lat, longitude: lng }],
              h3_cells: [],
            };
            addGeofence(newZone);
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          },
        },
      ],
    });
  };

  // Device Pairing Handlers
  const handlePairDevice = async () => {
    if (!newDeviceName.trim()) {
      showDialog({
        title: 'Required',
        message: 'Please enter a name for this device.',
        type: 'warning',
      });
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    await addDevice({
      name: newDeviceName.trim(),
      type: newDeviceType,
      assignedTo: newDeviceMember,
    });
    setNewDeviceName('');
    setIsPairModalOpen(false);
  };

  const handleRemoveDevice = (id: string, name: string) => {
    showDialog({
      title: 'Remove Device',
      message: `Unpair "${name}" from your Family Circle?`,
      type: 'danger',
      buttons: [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Unpair',
          style: 'destructive',
          onPress: async () => {
            await removeDevice(id);
            setSelectedDevice(null);
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          },
        },
      ],
    });
  };

  // Invite Handler
  const handleInvite = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const code = activeInviteCode || '';
    try {
      await Share.share({
        title: 'Join Our Family Nest',
        message: `Join our OUR NEST Family Nest to share real-time location and safety alerts! Use invite code: ${code}`,
      });
    } catch (e) {
      console.log('Invite share error', e);
    }
  };

  // Separate people from pets
  const isPetMember = (m: CircleMember) =>
    m.role === UserRole.PET ||
    m.role === UserRole.PET_TRACKER ||
    m.name.toLowerCase().includes('biscuit');
  const peopleMembers = members.filter((m) => !isPetMember(m));
  const petMembers = members.filter(isPetMember);
  const activePlacesCount = geofences.filter((g) => g.is_active !== false).length;

  // Nest Tile Reordering & Drag-Arrange State
  const orderStorageKey = `@ournest_nest_tile_order_${circleId || 'default'}`;
  const [tileOrder, setTileOrder] = useState<string[]>(DEFAULT_NEST_TILE_ORDER);
  const [arrangeMode, setArrangeMode] = useState(false);
  const [selectedSwapKey, setSelectedSwapKey] = useState<string | null>(null);
  const [draggingKey, setDraggingKey] = useState<string | null>(null);
  const [dragCardSize, setDragCardSize] = useState<{ width: number; height: number }>({ width: 160, height: 112 });

  const tileOrderRef = useRef<string[]>(tileOrder);
  const draggingKeyRef = useRef<string | null>(null);
  const dragOriginRef = useRef<{ x: number; y: number; width: number; height: number } | null>(null);
  const tileRectsRef = useRef<Record<string, { x: number; y: number; width: number; height: number }>>({});
  const lastSwapTargetRef = useRef<string | null>(null);
  const dragPos = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;

  useEffect(() => {
    tileOrderRef.current = tileOrder;
  }, [tileOrder]);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(orderStorageKey)
      .then((raw) => {
        if (!active || !raw) return;
        const parsed = JSON.parse(raw);
        const normalized = normalizeTileOrder(parsed);
        tileOrderRef.current = normalized;
        setTileOrder(normalized);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [orderStorageKey]);

  const persistTileOrder = (nextOrder: string[]) => {
    AsyncStorage.setItem(orderStorageKey, JSON.stringify(nextOrder)).catch(() => {});
  };

  const handleRadioTap = (key: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (!arrangeMode) {
      setArrangeMode(true);
      setSelectedSwapKey(key);
      return;
    }
    if (!selectedSwapKey) {
      setSelectedSwapKey(key);
      return;
    }
    if (selectedSwapKey === key) {
      setSelectedSwapKey(null);
      return;
    }
    // Swap positions immediately
    const current = [...tileOrderRef.current];
    const fromIdx = current.indexOf(selectedSwapKey);
    const toIdx = current.indexOf(key);
    if (fromIdx !== -1 && toIdx !== -1) {
      const tmp = current[fromIdx];
      current[fromIdx] = current[toIdx];
      current[toIdx] = tmp;
      tileOrderRef.current = current;
      setTileOrder(current);
      persistTileOrder(current);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }
    setSelectedSwapKey(null);
  };

  const handleResetTileOrder = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const reset = [...DEFAULT_NEST_TILE_ORDER];
    tileOrderRef.current = reset;
    setTileOrder(reset);
    setSelectedSwapKey(null);
    persistTileOrder(reset);
  };

  const isCustomOrder = tileOrder.some((k, i) => k !== DEFAULT_NEST_TILE_ORDER[i]);

  const createBurgerPanResponder = (tileKey: string) =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onStartShouldSetPanResponderCapture: () => true,
      onMoveShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponderCapture: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        const rect = tileRectsRef.current[tileKey];
        if (!rect) return;
        dragOriginRef.current = rect;
        lastSwapTargetRef.current = null;
        draggingKeyRef.current = tileKey;
        setDraggingKey(tileKey);
        setDragCardSize({ width: rect.width, height: rect.height });
        dragPos.setValue({ x: rect.x, y: rect.y });
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      },
      onPanResponderMove: (_, gs) => {
        const origin = dragOriginRef.current;
        if (!origin || draggingKeyRef.current !== tileKey) return;
        const curX = origin.x + gs.dx;
        const curY = origin.y + gs.dy;
        dragPos.setValue({ x: curX, y: curY });
        const cx = curX + origin.width / 2;
        const cy = curY + origin.height / 2;

        const rects = tileRectsRef.current;
        let hoveredKey: string | null = null;
        for (const otherKey of Object.keys(rects)) {
          if (otherKey === tileKey) continue;
          const r = rects[otherKey];
          if (cx >= r.x && cx <= r.x + r.width && cy >= r.y && cy <= r.y + r.height) {
            hoveredKey = otherKey;
            break;
          }
        }
        if (hoveredKey && hoveredKey !== lastSwapTargetRef.current) {
          lastSwapTargetRef.current = hoveredKey;
          const curr = [...tileOrderRef.current];
          const fromIdx = curr.indexOf(tileKey);
          const toIdx = curr.indexOf(hoveredKey);
          if (fromIdx !== -1 && toIdx !== -1 && fromIdx !== toIdx) {
            const [moved] = curr.splice(fromIdx, 1);
            curr.splice(toIdx, 0, moved);
            LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
            tileOrderRef.current = curr;
            setTileOrder(curr);
            Haptics.selectionAsync();
          }
        } else if (!hoveredKey) {
          lastSwapTargetRef.current = null;
        }
      },
      onPanResponderRelease: () => {
        draggingKeyRef.current = null;
        dragOriginRef.current = null;
        lastSwapTargetRef.current = null;
        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
        setDraggingKey(null);
        persistTileOrder(tileOrderRef.current);
      },
      onPanResponderTerminate: () => {
        draggingKeyRef.current = null;
        dragOriginRef.current = null;
        lastSwapTargetRef.current = null;
        setDraggingKey(null);
        persistTileOrder(tileOrderRef.current);
      },
    });

  const panRespondersMap = useMemo(() => {
    const map: Record<string, ReturnType<typeof PanResponder.create>> = {};
    for (const k of DEFAULT_NEST_TILE_ORDER) {
      map[k] = createBurgerPanResponder(k);
    }
    return map;
  }, []);

  const allNestTiles = [
    {
      key: 'people',
      title: 'People',
      subtitle: `${peopleMembers.length + 1} ${peopleMembers.length + 1 === 1 ? 'nest member' : 'nest members'}`,
      iconBg: '#DBEAFE',
      cardBg: '#EFF6FF',
      cardBorder: '#BFDBFE',
      subColor: '#1E40AF',
      badge: 'CORE',
      badgeBg: '#2F5FD0',
      stroke: '#2F5FD0',
      onPress: () => setActiveHubTool('people'),
      icon: (
        <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
          <Circle cx="9" cy="7" r="4" />
          <Path d="M23 21v-2a4 4 0 0 0-3-3.87" />
          <Path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </Svg>
      ),
    },
    {
      key: 'places',
      title: 'Places',
      subtitle: `${activePlacesCount} of ${geofences.length} active`,
      iconBg: '#D1FAE5',
      cardBg: '#ECFDF5',
      cardBorder: '#A7F3D0',
      subColor: '#065F46',
      badge: 'ZONES',
      badgeBg: '#059669',
      stroke: '#059669',
      onPress: () => setActiveHubTool('places'),
      icon: (
        <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="#059669" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M12 21s-7-5.5-7-11a7 7 0 1 1 14 0c0 5.5-7 11-7 11z" />
          <Circle cx="12" cy="10" r="2.5" />
        </Svg>
      ),
    },
    {
      key: 'lists',
      title: 'Lists',
      subtitle: `${hubData?.lists.length ?? 2} lists`,
      iconBg: '#E0F2FE',
      stroke: '#0EA5E9',
      onPress: () => setActiveHubTool('lists'),
      icon: (
        <Svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke="#0EA5E9" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round">
          <Rect x="3" y="4" width="18" height="16" rx="3" />
          <Path d="M8 9h8M8 13h8M8 17h5" />
        </Svg>
      ),
    },
    {
      key: 'calendar',
      title: 'Calendar',
      subtitle: `${hubData?.calendar.length ?? 1} event${(hubData?.calendar.length ?? 1) === 1 ? '' : 's'} this month`,
      iconBg: '#DCFCE7',
      stroke: '#10B981',
      onPress: () => setActiveHubTool('calendar'),
      icon: (
        <Svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke="#10B981" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round">
          <Rect x="3" y="5" width="18" height="16" rx="3" />
          <Path d="M16 3v4M8 3v4M3 10h18M9 15h6" />
        </Svg>
      ),
    },
    {
      key: 'budget',
      title: 'Budget',
      subtitle: 'Manage your Budgets',
      iconBg: '#D1FAE5',
      stroke: '#059669',
      onPress: () => setActiveHubTool('budget'),
      icon: (
        <Svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke="#059669" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M19 5c-1.5 0-2.8 1.4-3 2-3.5-1.5-11-.3-11 5 0 1.8 0 3 2 4.5V20h4v-2h3v2h4v-4c1-.5 1.7-1 2-2h2v-4h-2c0-1-.5-1.5-1-2V5z" />
          <Circle cx="11" cy="11" r="1" />
        </Svg>
      ),
    },
    {
      key: 'documents',
      title: 'Documents',
      subtitle: 'Store & share family docs',
      iconBg: '#E0E7FF',
      stroke: '#4F46E5',
      onPress: () => setActiveHubTool('documents'),
      icon: (
        <Svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke="#4F46E5" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
          <Path d="M8 14h8" />
        </Svg>
      ),
    },
    {
      key: 'specialDays',
      title: 'Special Days',
      subtitle: 'Countdown to milestones',
      iconBg: '#FEF3C7',
      stroke: '#F59E0B',
      onPress: () => setActiveHubTool('specialDays'),
      icon: (
        <Svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke="#F59E0B" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round">
          <Rect x="3" y="5" width="18" height="16" rx="3" />
          <Path d="M12 10l1.4 2.8 3.1.4-2.2 2.2.5 3.1L12 17l-2.8 1.5.5-3.1-2.2-2.2 3.1-.4z" />
        </Svg>
      ),
    },
    {
      key: 'pantry',
      title: 'Pantry',
      subtitle: (() => {
        const total = hubData?.pantry?.length ?? 0;
        const low = (hubData?.pantry || []).filter(
          (p) => Number(p.quantity) <= Number(p.lowThreshold ?? 1)
        ).length;
        if (total === 0) return 'Track stock & auto-groceries';
        return low > 0 ? `${total} items · ${low} running low` : `${total} items in stock`;
      })(),
      iconBg: '#CCFBF1',
      stroke: '#0F7F72',
      onPress: () => setActiveHubTool('pantry'),
      icon: (
        <Svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke="#0F7F72" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round">
          <Rect x="4" y="4" width="16" height="16" rx="3" />
          <Path d="M4 10h16M9 4v6M15 10v10" />
        </Svg>
      ),
    },
    {
      key: 'meals',
      title: 'Meals',
      subtitle: 'Plan week & pantry ideas',
      iconBg: '#DBEAFE',
      stroke: '#0284C7',
      onPress: () => {
        setMealsInitialMode('day');
        setActiveHubTool('meals');
      },
      icon: (
        <Svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke="#0284C7" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round">
          <Circle cx="12" cy="12" r="5" />
          <Path d="M4 5v14M20 5v8a2 2 0 0 1-2 2h-1v4" />
        </Svg>
      ),
    },
    {
      key: 'timetable',
      title: 'Timetable',
      subtitle: 'Share your schedules',
      iconBg: '#FCE7F3',
      stroke: '#EC4899',
      onPress: () => setActiveHubTool('timetable'),
      icon: (
        <Svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke="#EC4899" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round">
          <Rect x="3" y="4" width="14" height="14" rx="2" />
          <Path d="M7 4v14M11 4v14" />
          <Circle cx="17.5" cy="17.5" r="4" />
          <Path d="M17.5 16v1.5l1 1" />
        </Svg>
      ),
    },
    {
      key: 'recipes',
      title: 'Recipes',
      subtitle:
        (hubData?.recipes.length ?? 0) > 0
          ? `${hubData!.recipes.length} recipes`
          : 'No recipes',
      iconBg: '#FFEDD5',
      stroke: '#EA580C',
      onPress: () => setActiveHubTool('recipes'),
      icon: (
        <Svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke="#EA580C" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M4 12h16v2a7 7 0 0 1-14 0v-2z" />
          <Path d="M8 5c0 2 1 2 1 4M12 4c0 2 1 2 1 5M16 5c0 2 1 2 1 4" />
        </Svg>
      ),
    },
    {
      key: 'gallery',
      title: 'Gallery',
      subtitle:
        (hubData?.gallery.length ?? 0) > 0
          ? `${hubData!.gallery.length} photos`
          : 'No photos or videos',
      iconBg: '#FEF9C3',
      stroke: '#EAB308',
      onPress: () => setActiveHubTool('gallery'),
      icon: (
        <Svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke="#EAB308" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
          <Circle cx="12" cy="13" r="4" />
        </Svg>
      ),
    },
    {
      key: 'devices',
      title: 'Devices',
      subtitle: `${devices.length} connected`,
      iconBg: '#E0E7FF',
      stroke: '#4F46E5',
      onPress: () => setActiveHubTool('devices'),
      icon: (
        <Svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke="#4F46E5" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round">
          <Rect x="7" y="6" width="10" height="12" rx="3" />
          <Path d="M9 2h6v4H9zM9 18h6v4H9z" />
        </Svg>
      ),
    },
    {
      key: 'pets',
      title: 'Pets',
      subtitle: `${petMembers.length} GPS collar${petMembers.length === 1 ? '' : 's'}`,
      iconBg: '#D1FAE5',
      stroke: '#059669',
      onPress: () => setActiveHubTool('pets'),
      icon: (
        <Svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke="#059669" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round">
          <Circle cx="11" cy="4" r="2" />
          <Circle cx="18" cy="8" r="2" />
          <Circle cx="20" cy="16" r="2" />
          <Path d="M9 10a5 5 0 0 1 5 5v3.5a3.5 3.5 0 0 1-6.84 1.045Q6.52 17.48 4.46 16.84A3.5 3.5 0 0 1 5.5 10Z" />
        </Svg>
      ),
    },
    {
      key: 'elderlyCare',
      title: 'Senior Care',
      subtitle: `${elderlyCheckIns.length} check-in${elderlyCheckIns.length === 1 ? '' : 's'} · ${hubData?.prescriptions?.length ?? 0} Rx`,
      iconBg: '#DCFCE7',
      stroke: '#059669',
      onPress: () => setActiveHubTool('elderlyCare'),
      icon: (
        <Svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke="#059669" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
        </Svg>
      ),
    },
    {
      key: 'notes',
      title: 'Notes',
      subtitle: `${hubData?.notes?.length ?? 0} shared & private`,
      iconBg: '#FEF3C7',
      stroke: '#D97706',
      onPress: () => setActiveHubTool('notes'),
      icon: (
        <Svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke="#D97706" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <Path d="M14 2v6h6M8 13h8M8 17h5" />
        </Svg>
      ),
    },
    {
      key: 'widgets',
      title: 'Widgets',
      subtitle: 'Design & preview widgets',
      iconBg: '#E0F2FE',
      stroke: '#0284C7',
      onPress: () => setActiveHubTool('widgets'),
      icon: (
        <Svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke="#0284C7" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round">
          <Rect x="3" y="3" width="7" height="7" rx="1.5" />
          <Rect x="14" y="3" width="7" height="7" rx="1.5" />
          <Rect x="3" y="14" width="7" height="7" rx="1.5" />
          <Rect x="14" y="14" width="7" height="7" rx="1.5" />
        </Svg>
      ),
    },
    {
      key: 'funGames',
      title: 'Fun & Games',
      subtitle: 'Party & multiplayer fun',
      iconBg: '#FCE7F3',
      stroke: '#DB2777',
      onPress: () => setActiveHubTool('funGames'),
      icon: (
        <Svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke="#DB2777" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round">
          <Rect x="2" y="6" width="20" height="12" rx="4" />
          <Path d="M6 12h4M8 10v4" />
          <Circle cx="15" cy="11" r="1" fill="#DB2777" />
          <Circle cx="18" cy="13" r="1" fill="#DB2777" />
        </Svg>
      ),
    },
  ];

  const tileByKey = new Map(allNestTiles.map((t) => [t.key, t]));
  const orderedNestTiles = tileOrder
    .map((k) => tileByKey.get(k))
    .filter((t): t is (typeof allNestTiles)[number] => Boolean(t));
  const draggingTile = draggingKey ? tileByKey.get(draggingKey) : null;

  const handleCloseHubTool = useCallback(() => setActiveHubTool(null), []);
  const memberNamesList = useMemo(
    () => [userProfile.name || 'YOU', ...peopleMembers.map((m) => m.name)],
    [userProfile.name, peopleMembers]
  );
  const activeGuardCount = useMemo(
    () => safetyTimers.filter((t) => t.status === 'ACTIVE' || t.status === 'ESCALATED').length,
    [safetyTimers]
  );

  return (
    <View style={[styles.container, isDark && { backgroundColor: themeColors.background }]}>
      <ModalScrollView
        refreshTrigger={isActive}
        style={{ flex: 1 }}
        scrollEnabled={!draggingKey}
        contentContainerStyle={[
          styles.scrollContent,
          {
            maxWidth: contentMaxWidth,
            width: '100%',
            alignSelf: 'center',
            paddingTop: isLandscape ? 88 : 114,
          },
        ]}
        showsVerticalScrollIndicator={false}
        nestedScrollEnabled={true}
      >
        {/* ============================================================ */}
        {/* HEADER                                                       */}
        {/* ============================================================ */}
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, isDark && { color: themeColors.textPrimary }]}>{circleName || 'Our Family'}</Text>
          </View>

          <TouchableOpacity
            style={[styles.editCircleHeaderBtn, isDark && { backgroundColor: themeColors.card, borderColor: themeColors.border }]}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              setCircleEditName(circleName || 'Our Family');
              setIsEditCircleModalOpen(true);
            }}
            activeOpacity={0.8}
          >
            <Svg width={17} height={17} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
              <Path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
              <Path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
            </Svg>
            <Text style={styles.editCircleHeaderText}>Edit</Text>
          </TouchableOpacity>
        </View>

        {/* ============================================================ */}
        {/* 0. PERSONAL IMPORTANT INFORMATION BANNER (FOR YOU / BY YOU)  */}
        {/* ============================================================ */}
        <DynamicTaskBanner
          hubData={hubData}
          currentUserName={userProfile.name || 'YOU'}
          safetyTimers={safetyTimers}
          elderlyCheckIns={elderlyCheckIns}
          liveWeather={liveWeather}
          onOpenTool={(tool) => setActiveHubTool(tool)}
        />

        {/* ============================================================ */}
        {/* 1. REORDERABLE NEST TILES (BURGER ICON DRAG-TO-ARRANGE)      */}
        {/* ============================================================ */}
        {isCustomOrder && (
          <View style={styles.customOrderChipRow}>
            <TouchableOpacity style={styles.arrangeResetBtn} onPress={handleResetTileOrder}>
              <Text style={styles.arrangeResetText}>Reset Order</Text>
            </TouchableOpacity>
          </View>
        )}

        <View style={styles.hubGrid}>
          {orderedNestTiles.map((tile) => {
            const isBeingDragged = draggingKey === tile.key;
            const isFeatured = tile.key === 'people' || tile.key === 'places';
            const pan = panRespondersMap[tile.key];
            return (
              <View
                key={tile.key}
                onLayout={(e) => {
                  tileRectsRef.current[tile.key] = e.nativeEvent.layout;
                }}
                style={[
                  styles.hubCard,
                  { width: tileWidthPct },
                  isFeatured && {
                    backgroundColor: adaptColorForDark((tile as any).cardBg, isDark, 'bg'),
                    borderColor: adaptColorForDark((tile as any).cardBorder, isDark, 'border'),
                    borderWidth: 1.5,
                  },
                  isBeingDragged && styles.hubCardDragPlaceholder,
                ]}
              >
                <TouchableOpacity
                  style={styles.hubCardInner}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    tile.onPress();
                  }}
                  activeOpacity={0.82}
                >
                  <View style={styles.hubCardTop}>
                    <View style={styles.hubCardTitleRow}>
                      {isFeatured && (tile as any).badge ? (
                        <View style={[styles.featuredBadge, { backgroundColor: (tile as any).badgeBg, marginBottom: 4 }]}>
                          <Text style={styles.featuredBadgeText}>{(tile as any).badge}</Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={styles.hubCardTitle} numberOfLines={1}>{tile.title}</Text>
                    <Text
                      style={[
                        styles.hubCardSub,
                        isFeatured && { color: adaptColorForDark((tile as any).subColor, isDark, 'text'), fontFamily: 'Nunito-ExtraBold' },
                      ]}
                      numberOfLines={2}
                    >
                      {tile.subtitle}
                    </Text>
                  </View>
                  <View style={styles.hubCardBottom}>
                    <View style={[styles.hubIconBadge, { backgroundColor: adaptColorForDark(tile.iconBg, isDark, 'input') }]}>
                      {tile.icon}
                    </View>
                  </View>
                </TouchableOpacity>

                {/* Burger Icon Drag Handle (press & drag directly to rearrange smoothly) */}
                <View
                  {...(pan ? pan.panHandlers : {})}
                  style={styles.burgerHitArea}
                >
                  <View style={styles.burgerPill}>
                    <Svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="#64748B" strokeWidth={2.4} strokeLinecap="round">
                      <Path d="M4 7h16M4 12h16M4 17h16" />
                    </Svg>
                  </View>
                </View>
              </View>
            );
          })}

          {/* Lifted Floating Drag Overlay */}
          {draggingTile && (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.hubCard,
                styles.draggingOverlayCard,
                {
                  width: dragCardSize.width,
                  height: dragCardSize.height,
                  transform: [
                    ...dragPos.getTranslateTransform(),
                    { scale: 1.06 },
                  ],
                },
                (draggingTile.key === 'people' || draggingTile.key === 'places') && {
                  backgroundColor: adaptColorForDark((draggingTile as any).cardBg, isDark, 'bg'),
                  borderColor: adaptColorForDark((draggingTile as any).cardBorder, isDark, 'border'),
                },
              ]}
            >
              <View style={styles.hubCardTop}>
                <Text style={styles.hubCardTitle} numberOfLines={1}>{draggingTile.title}</Text>
                <Text style={styles.hubCardSub} numberOfLines={2}>{draggingTile.subtitle}</Text>
              </View>
              <View style={styles.hubCardBottom}>
                <View style={[styles.hubIconBadge, { backgroundColor: adaptColorForDark(draggingTile.iconBg, isDark, 'input') }]}>
                  {draggingTile.icon}
                </View>
              </View>
              <View style={[styles.burgerPill, styles.burgerPillActive, styles.burgerOverlayPos]}>
                <Svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth={2.4} strokeLinecap="round">
                  <Path d="M4 7h16M4 12h16M4 17h16" />
                </Svg>
              </View>
            </Animated.View>
          )}
        </View>
      </ModalScrollView>

      {/* ============================================================ */}
      {/* MODAL 0: EDIT CIRCLE & SETTINGS MODAL                        */}
      {/* ============================================================ */}
      <Modal
        visible={isEditCircleModalOpen}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setIsEditCircleModalOpen(false)}
      >
        <KeyboardSafeView style={styles.modalOverlay}>
          <View style={styles.editSheetContainer}>
            <View style={styles.editSheetHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.editSheetTitle}>Nest Settings</Text>
                <Text style={styles.circleModalSub}>Edit nest name, safeguards & membership</Text>
              </View>
              <TouchableOpacity
                onPress={() => setIsEditCircleModalOpen(false)}
                style={styles.closeBtn}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#64748B" strokeWidth={2.4}>
                  <Path d="M18 6L6 18M6 6l12 12" />
                </Svg>
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.editSheetBody}>
              {/* Circle Name Input */}
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Nest Name</Text>
                <View style={styles.circleNameRow}>
                  <TextInput
                    style={[styles.nameTextInput, { flex: 1 }]}
                    value={circleEditName}
                    onChangeText={setCircleEditName}
                    placeholder="e.g. The Anderson Family"
                    placeholderTextColor="#94A3B8"
                    maxLength={40}
                  />
                  <TouchableOpacity
                    style={styles.saveNameBtn}
                    onPress={async () => {
                      if (!circleEditName.trim()) {
                        showDialog({
                          title: 'Required',
                          message: 'Please enter a valid nest name.',
                          type: 'warning',
                        });
                        return;
                      }
                      await updateCircleName(circleEditName);
                      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                      showDialog({
                        title: 'Updated',
                        message: `Circle renamed to "${circleEditName.trim()}" successfully.`,
                        type: 'success',
                      });
                    }}
                    activeOpacity={0.8}
                  >
                    <Text style={styles.saveNameBtnText}>Save</Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Invite Code Box */}
              <View style={styles.circleInviteBox}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.circleInviteLabel}>FAMILY INVITE CODE</Text>
                  <Text style={styles.circleInviteCode}>{activeInviteCode || '—'}</Text>
                  <Text style={styles.circleInviteSub}>Share this code to let relatives join your nest.</Text>
                </View>
                <TouchableOpacity
                  style={styles.circleShareBtn}
                  onPress={handleInvite}
                  activeOpacity={0.8}
                >
                  <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth={2.4}>
                    <Path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
                    <Path d="M16 6l-4-4-4 4" />
                    <Path d="M12 2v13" />
                  </Svg>
                  <Text style={styles.circleShareBtnText}>Share</Text>
                </TouchableOpacity>
              </View>

              {/* Safeguard Settings */}
              <View style={styles.circleSafeguardsSection}>
                <Text style={styles.inputLabel}>Nest Safeguards</Text>

                <View style={styles.safeguardRow}>
                  <View style={{ flex: 1, paddingRight: 10 }}>
                    <Text style={styles.safeguardTitle}>Geofence Place Alerts</Text>
                    <Text style={styles.safeguardSub}>Notify members upon arriving or leaving places</Text>
                  </View>
                  <Switch
                    value={settings.notifyPlaces}
                    onValueChange={(val) => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      updateSettings('notifyPlaces', val);
                    }}
                    trackColor={{ false: '#E2E8F0', true: '#2F5FD0' }}
                    thumbColor="#FFFFFF"
                  />
                </View>

                <View style={styles.safeguardRow}>
                  <View style={{ flex: 1, paddingRight: 10 }}>
                    <Text style={styles.safeguardTitle}>High-Precision Telematics</Text>
                    <Text style={styles.safeguardSub}>Record top speed, acceleration & drive routes</Text>
                  </View>
                  <Switch
                    value={settings.notifyDriving}
                    onValueChange={(val) => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      updateSettings('notifyDriving', val);
                    }}
                    trackColor={{ false: '#E2E8F0', true: '#2F5FD0' }}
                    thumbColor="#FFFFFF"
                  />
                </View>

                <View style={styles.safeguardRow}>
                  <View style={{ flex: 1, paddingRight: 10 }}>
                    <Text style={styles.safeguardTitle}>Emergency Audio Override</Text>
                    <Text style={styles.safeguardSub}>Permit parent megaphone during SOS events</Text>
                  </View>
                  <Switch
                    value={settings.emergencyAlerts}
                    onValueChange={(val) => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      updateSettings('emergencyAlerts', val);
                    }}
                    trackColor={{ false: '#E2E8F0', true: '#2F5FD0' }}
                    thumbColor="#FFFFFF"
                  />
                </View>
              </View>

              {/* Delete / Leave Nest Button */}
              <TouchableOpacity
                style={styles.deleteCircleBtn}
                onPress={() => {
                  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
                  showDialog({
                    title: 'Delete / Leave Nest',
                    message: `Are you sure you want to remove "${circleName || 'Family Nest'}"? You will be disconnected from its members and shared tools.`,
                    type: 'danger',
                    buttons: [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Delete Nest',
                        style: 'destructive',
                        onPress: async () => {
                          await deleteCurrentCircle();
                          setIsEditCircleModalOpen(false);
                          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                          showDialog({
                            title: 'Nest Removed',
                            message: 'You have left or deleted this Nest.',
                            type: 'success',
                          });
                        },
                      },
                    ],
                  });
                }}
                activeOpacity={0.8}
              >
                <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#EF4444" strokeWidth={2.4}>
                  <Path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                  <Path d="M10 11v6M14 11v6" />
                </Svg>
                <Text style={styles.deleteCircleBtnText}>Delete / Leave Nest</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardSafeView>
      </Modal>

      {/* ============================================================ */}
      {/* MODAL 1: EDIT SAFE ZONE MODAL                                */}
      {/* ============================================================ */}
      <Modal
        visible={!!editingZone}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setEditingZone(null)}
      >
        <KeyboardSafeView style={styles.modalOverlay}>
          <View style={styles.editSheetContainer}>
            <View style={styles.editSheetHeader}>
              <Text style={styles.editSheetTitle}>Edit Safe Zone</Text>
              <TouchableOpacity
                onPress={() => setEditingZone(null)}
                style={styles.closeBtn}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#64748B" strokeWidth={2.4}>
                  <Path d="M18 6L6 18M6 6l12 12" />
                </Svg>
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.editSheetBody}>
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Zone Name</Text>
                <TextInput
                  style={styles.nameTextInput}
                  value={editName}
                  onChangeText={setEditName}
                  placeholder="e.g. Home, School, Library"
                  placeholderTextColor="#94A3B8"
                />
              </View>

              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>
                  Alert Diameter: <Text style={{ color: editColor, fontWeight: '800' }}>{editRadius * 2}m</Text>
                </Text>
                <View style={styles.diameterChipsRow}>
                  {PRESET_DIAMETERS.map((d) => {
                    const isSelected = editRadius === d.radius;
                    return (
                      <TouchableOpacity
                        key={d.label}
                        style={[
                          styles.diameterChip,
                          isSelected && { borderColor: editColor, backgroundColor: `${editColor}14` },
                        ]}
                        onPress={() => {
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                          setEditRadius(d.radius);
                        }}
                      >
                        <Text
                          style={[
                            styles.diameterChipText,
                            isSelected && { color: editColor, fontWeight: '800' },
                          ]}
                        >
                          {d.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Zone Color</Text>
                <View style={styles.colorPaletteRow}>
                  {PRESET_COLORS.map((c) => (
                    <TouchableOpacity
                      key={c}
                      style={[
                        styles.colorDot,
                        { backgroundColor: c },
                        editColor === c && styles.colorDotSelected,
                      ]}
                      onPress={() => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                        setEditColor(c);
                      }}
                    />
                  ))}
                </View>
              </View>

              <View style={styles.editActionsRow}>
                {editingZone && (
                  <TouchableOpacity
                    style={styles.deleteZoneBtn}
                    onPress={() => handleDeletePlace(editingZone.geofence_id, editingZone.name)}
                  >
                    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#EF4444" strokeWidth={2}>
                      <Path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                    </Svg>
                    <Text style={styles.deleteZoneBtnText}>Delete</Text>
                  </TouchableOpacity>
                )}

                <TouchableOpacity
                  style={[styles.saveZoneBtn, { backgroundColor: editColor }]}
                  onPress={handleSaveEditZone}
                  activeOpacity={0.85}
                >
                  <Text style={styles.saveZoneBtnText}>Save Changes</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </KeyboardSafeView>
      </Modal>

      {/* ============================================================ */}
      {/* MODAL 2: PAIR NEW DEVICE MODAL                               */}
      {/* ============================================================ */}
      <Modal
        visible={isPairModalOpen}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setIsPairModalOpen(false)}
      >
        <KeyboardSafeView style={styles.modalOverlay}>
          <View style={styles.editSheetContainer}>
            <View style={styles.editSheetHeader}>
              <Text style={styles.editSheetTitle}>Pair Family Device</Text>
              <TouchableOpacity
                onPress={() => setIsPairModalOpen(false)}
                style={styles.closeBtn}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#64748B" strokeWidth={2.4}>
                  <Path d="M18 6L6 18M6 6l12 12" />
                </Svg>
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.editSheetBody}>
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Device Category</Text>
                <View style={styles.diameterChipsRow}>
                  {[
                    { label: 'Smartwatch', type: 'WATCH' as const },
                    { label: 'GPS Tag', type: 'TAG' as const },
                    { label: 'Car OBD-II', type: 'OBD' as const },
                    { label: 'Smart Tracker', type: 'TRACKER' as const },
                  ].map((cat) => (
                    <TouchableOpacity
                      key={cat.label}
                      style={[
                        styles.diameterChip,
                        newDeviceType === cat.type && { borderColor: '#2F5FD0', backgroundColor: '#EFF6FF' },
                      ]}
                      onPress={() => setNewDeviceType(cat.type)}
                    >
                      <Text
                        style={[
                          styles.diameterChipText,
                          newDeviceType === cat.type && { color: '#2F5FD0', fontWeight: '800' },
                        ]}
                      >
                        {cat.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Device Name</Text>
                <TextInput
                  style={styles.nameTextInput}
                  value={newDeviceName}
                  onChangeText={setNewDeviceName}
                  placeholder="e.g. Watch, Family Car Tracker"
                  placeholderTextColor="#94A3B8"
                />
              </View>

              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Assign to Member</Text>
                <View style={styles.diameterChipsRow}>
                  {Array.from(new Set([userProfile.name || 'You', ...members.map((m) => m.name).filter(Boolean), 'Family Car'])).map((member) => (
                    <TouchableOpacity
                      key={member}
                      style={[
                        styles.diameterChip,
                        newDeviceMember === member && { borderColor: '#2F5FD0', backgroundColor: '#EFF6FF' },
                      ]}
                      onPress={() => setNewDeviceMember(member)}
                    >
                      <Text
                        style={[
                          styles.diameterChipText,
                          newDeviceMember === member && { color: '#2F5FD0', fontWeight: '800' },
                        ]}
                      >
                        {member}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              <TouchableOpacity style={styles.saveZoneBtn} onPress={handlePairDevice} activeOpacity={0.85}>
                <Text style={styles.saveZoneBtnText}>Pair Device</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardSafeView>
      </Modal>

      {/* ============================================================ */}
      {/* MODAL 3: CONNECTED DEVICE DETAIL & DIAGNOSTICS MODAL        */}
      {/* ============================================================ */}
      {!!selectedDevice && (
        <DeviceDetailModal
          visible={true}
          device={selectedDevice}
          onClose={() => setSelectedDevice(null)}
          onPingDevice={async (dev) => {
            await pingDevice(dev.id);
            showDialog({
              title: 'Ringing Device',
              message: `Dispatched continuous audio chime beacon to ${dev.name}.`,
              type: 'info',
            });
          }}
          onRunHealthCheck={async (dev) => {
            const msg = dev.type === 'OBD'
              ? 'OBD-II OK · Battery 12.6V · No DTC faults'
              : 'Watch OK · HR nominal · Fall sensor armed';
            await sendDeviceTelemetry(dev.id, { healthSummary: msg, fallDetected: false });
            setSelectedDevice({ ...dev, healthSummary: msg, lastSync: 'Checked just now' });
            showDialog({
              title: 'Diagnostics Complete',
              message: `${dev.name}: ${msg}`,
              type: 'success',
            });
          }}
          onUnpairDevice={(dev) => handleRemoveDevice(dev.id, dev.name)}
        />
      )}

      {/* ============================================================ */}
      {/* ALL-IN-ONE FAMILY HUB MODALS (Lazy-mounted for speed & RAM)  */}
      {/* ============================================================ */}
      {hubData && (
        <>
          {activeHubTool === 'lists' && (
            <ListsModal
              visible={true}
              circleId={circleId}
              lists={hubData.lists}
              onClose={handleCloseHubTool}
            />
          )}
          {activeHubTool === 'calendar' && (
            <CalendarModal
              visible={true}
              circleId={circleId}
              events={hubData.calendar}
              tasks={hubData.tasks || []}
              meals={hubData.meals}
              specialDays={hubData.specialDays || []}
              timetable={hubData.timetable || []}
              memberNames={memberNamesList}
              onClose={handleCloseHubTool}
            />
          )}
          {activeHubTool === 'budget' && (
            <BudgetModal
              visible={true}
              circleId={circleId}
              userName={userProfile.name || 'YOU'}
              budget={hubData.budget}
              onClose={handleCloseHubTool}
            />
          )}
          {activeHubTool === 'documents' && (
            <DocumentsModal
              visible={true}
              circleId={circleId}
              userName={userProfile.name || 'YOU'}
              documents={hubData.documents}
              folders={hubData.documentFolders || []}
              onClose={handleCloseHubTool}
            />
          )}
          {activeHubTool === 'specialDays' && (
            <SpecialDaysModal
              visible={true}
              circleId={circleId}
              specialDays={hubData.specialDays}
              onClose={handleCloseHubTool}
            />
          )}
          {activeHubTool === 'pantry' && (
            <PantryModal
              visible={true}
              circleId={circleId}
              pantry={hubData.pantry || []}
              currentUserName={userProfile.name || 'Member'}
              onClose={handleCloseHubTool}
              onOpenMealSuggestions={() => {
                setMealsInitialMode('suggest');
                setActiveHubTool('meals');
              }}
            />
          )}
          {activeHubTool === 'meals' && (
            <MealsModal
              visible={true}
              circleId={circleId}
              meals={hubData.meals}
              recipes={hubData.recipes || []}
              pantry={hubData.pantry || []}
              initialViewMode={mealsInitialMode}
              onOpenPantry={() => setActiveHubTool('pantry')}
              onClose={handleCloseHubTool}
            />
          )}
          {activeHubTool === 'timetable' && (
            <TimetableModal
              visible={true}
              circleId={circleId}
              userName={userProfile.name || 'YOU'}
              timetable={hubData.timetable}
              memberNames={memberNamesList}
              onClose={handleCloseHubTool}
            />
          )}
          {activeHubTool === 'recipes' && (
            <RecipesModal
              visible={true}
              circleId={circleId}
              userName={userProfile.name || 'YOU'}
              recipes={hubData.recipes}
              onClose={handleCloseHubTool}
            />
          )}
          {activeHubTool === 'gallery' && (
            <GalleryModal
              visible={true}
              circleId={circleId}
              userName={userProfile.name || 'YOU'}
              gallery={hubData.gallery}
              albums={hubData.galleryAlbums || []}
              onClose={handleCloseHubTool}
            />
          )}
          {activeHubTool === 'tasks' && (
            <TasksModal
              visible={true}
              circleId={circleId}
              tasks={hubData.tasks || []}
              currentUserName={userProfile.name || 'YOU'}
              memberNames={memberNamesList}
              onClose={handleCloseHubTool}
            />
          )}
          {activeHubTool === 'notes' && (
            <NotesModal
              visible={true}
              circleId={circleId}
              currentUserName={userProfile.name || 'YOU'}
              memberNames={memberNamesList}
              notes={hubData.notes || []}
              onClose={handleCloseHubTool}
            />
          )}
        </>
      )}

      {/* ============================================================ */}
      {/* CORE CIRCLE MODALS: PEOPLE, PLACES, DEVICES, PETS            */}
      {/* ============================================================ */}
      {activeHubTool === 'people' && (
        <CirclePeopleModal
          visible={true}
          selfMember={currentUserAsMember}
          selfAvatarUrl={userProfile.avatar_url}
          selfInitial={userProfile.initial}
          selfColor={userProfile.avatarColor}
          selfRole={userProfile.role || 'Mom'}
          peopleMembers={peopleMembers}
          onClose={handleCloseHubTool}
          onSelectMember={(m) => onSelectMember?.(m)}
          onStartAudio={(userId, name) => {
            startAmbientAudio(userId);
            showDialog({
              title: 'Ambient Audio',
              message: `Connecting to stealth audio feed on ${name}'s phone...`,
              type: 'info',
            });
          }}
          onVoiceOverride={(userId, name) => {
            triggerParentVoiceOverride(userId);
            showDialog({
              title: 'Voice Override',
              message: `Dispatched forced loudspeaker call to ${name}.`,
              type: 'warning',
            });
          }}
        />
      )}
      {activeHubTool === 'places' && (
        <CirclePlacesModal
          visible={true}
          geofences={geofences}
          onClose={handleCloseHubTool}
          onAddPlace={handleAddPlace}
          onEditZone={handleOpenEditZone}
          onToggleZone={handleTogglePlace}
          onDeleteZone={handleDeletePlace}
        />
      )}
      {activeHubTool === 'devices' && (
        <CircleDevicesModal
          visible={true}
          devices={devices}
          onClose={handleCloseHubTool}
          onSelectDevice={(dev) => setSelectedDevice(dev)}
          onPairPress={() => setIsPairModalOpen(true)}
          onRemoveDevice={handleRemoveDevice}
        />
      )}
      {activeHubTool === 'pets' && (
        <CirclePetsModal
          visible={true}
          petMembers={petMembers}
          onClose={handleCloseHubTool}
          onSelectPet={(pet) => onSelectMember?.(pet)}
        />
      )}

      {/* Senior Care (Check-Ins + Prescriptions), AI Assistant, Widgets & Fun & Games */}
      {activeHubTool === 'elderlyCare' && (
        <ElderlyCareModal
          visible={true}
          circleId={circleId}
          prescriptions={hubData?.prescriptions || []}
          suggestions={hubData?.seniorSuggestions || []}
          history={hubData?.seniorHistory || []}
          memberNames={memberNamesList}
          currentUserName={userProfile.name || 'YOU'}
          currentUserId={deviceId || 'me'}
          onClose={handleCloseHubTool}
        />
      )}
      {activeHubTool === 'aiAssistant' && (
        <AiAssistantModal
          visible={true}
          onClose={handleCloseHubTool}
        />
      )}
      {activeHubTool === 'widgets' && (
        <WidgetsModal
          visible={true}
          circleName={circleName || 'OUR NEST'}
          memberCount={members.length + 1}
          liveWeather={liveWeather}
          hubData={hubData}
          activeGuardCount={activeGuardCount}
          onClose={handleCloseHubTool}
        />
      )}
      {activeHubTool === 'funGames' && (
        <FunGamesModal
          visible={true}
          circleName={circleName || 'OUR NEST'}
          memberCount={members.length + 1}
          memberNames={memberNamesList}
          onClose={handleCloseHubTool}
        />
      )}

      {/* Floating AI Assistant Chat Button (Bottom-Right Corner) */}
      <TouchableOpacity
        style={styles.aiChatFab}
        activeOpacity={0.86}
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          setActiveHubTool('aiAssistant');
        }}
      >
        <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          <Path d="M12 7v4M10 9h4" />
        </Svg>
      </TouchableOpacity>
    </View>
  );
});

const baseStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F3F7FF',
  },
  scrollContent: {
    paddingTop: 124, // Space for floating top nav bar
    paddingHorizontal: 16,
    paddingBottom: 115, // Space for bottom floating bar
    gap: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    marginBottom: 4,
  },
  title: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 30,
    color: '#17203A',
  },
  subtitle: {
    fontFamily: 'Nunito-Bold',
    fontSize: 13,
    color: '#4A5372',
    marginTop: 4,
  },
  inviteHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#2F5FD0',
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 18,
    shadowColor: '#2F5FD0',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 4,
  },
  inviteHeaderText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 13,
    color: '#FFFFFF',
  },

  /* Section Header */
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    marginTop: 6,
  },
  sectionTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionTitle: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 18,
    color: '#17203A',
  },
  countBadge: {
    backgroundColor: '#E2E8F0',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  countBadgeText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 11,
    color: '#475569',
  },
  sectionAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFFFFF',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  sectionAddBtnText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12,
    color: '#2F5FD0',
  },

  /* Card Group Container */
  cardGroup: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    paddingVertical: 4,
    paddingHorizontal: 14,
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 3,
  },

  /* Places Item */
  placeItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F8FAFC',
  },
  placeIconCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeInfoCol: {
    flex: 1,
    justifyContent: 'center',
  },
  nameWithDot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  placeNameText: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 16,
    color: '#17203A',
  },
  dotBadge: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  placeSubText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 2,
  },
  editIconBtn: {
    padding: 8,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  togglePill: {
    width: 44,
    height: 26,
    borderRadius: 13,
    padding: 2,
    justifyContent: 'center',
  },
  togglePillActive: {
    backgroundColor: '#10B981',
  },
  togglePillInactive: {
    backgroundColor: '#CBD5E1',
  },
  toggleKnob: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#FFFFFF',
    elevation: 2,
  },
  toggleKnobActive: {
    alignSelf: 'flex-end',
  },
  toggleKnobInactive: {
    alignSelf: 'flex-start',
  },

  /* Member & Pet Items */
  memberItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F8FAFC',
  },
  memberAvatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  memberAvatarText: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 18,
    color: '#FFFFFF',
  },
  memberInfoCol: {
    flex: 1,
    justifyContent: 'center',
  },
  memberNameText: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 16,
    color: '#17203A',
  },
  adminPill: {
    backgroundColor: '#EDE9FE',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
  },
  adminPillText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 10,
    color: '#7C3AED',
  },
  roleTag: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
  },
  roleTagText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 10,
    color: '#2F5FD0',
  },
  memberSubText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 2,
  },
  liveBadgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#2F5FD0',
  },
  liveBadgeText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 10,
    color: '#2F5FD0',
  },
  memberActionBtns: {
    flexDirection: 'row',
    gap: 6,
  },
  microEmergencyBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* Devices */
  deviceIconCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  deviceUnpairBtn: {
    padding: 6,
  },

  /* Safety Features */
  safetyFeatureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F8FAFC',
  },
  safetyIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  safetyInfoCol: {
    flex: 1,
  },
  safetyTitle: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 15,
    color: '#17203A',
  },
  safetySub: {
    fontFamily: 'Nunito-Regular',
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 2,
  },
  permissionBadge: {
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
  },
  permissionBadgeText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 10,
    color: '#059669',
  },
  testBtn: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
  },
  testBtnText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11,
    color: '#475569',
  },

  /* Modals */
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'flex-end',
  },
  editSheetContainer: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 18,
    paddingHorizontal: 20,
    paddingBottom: 36,
    maxHeight: '80%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 10,
  },
  editSheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  editSheetTitle: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 20,
    color: '#17203A',
  },
  closeBtn: {
    padding: 4,
  },
  editSheetBody: {
    paddingTop: 16,
    gap: 16,
  },
  inputGroup: {
    gap: 8,
  },
  inputLabel: {
    fontFamily: 'Nunito-Bold',
    fontSize: 14,
    color: '#475569',
  },
  nameTextInput: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    borderWidth: 1.2,
    borderColor: '#E2E8F0',
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontFamily: 'Nunito-Bold',
    fontSize: 15,
    color: '#17203A',
  },
  diameterChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  diameterChip: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
  },
  diameterChipText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 13,
    color: '#475569',
  },
  colorPaletteRow: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
  },
  colorDot: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  colorDotSelected: {
    borderColor: '#17203A',
    transform: [{ scale: 1.15 }],
  },
  editActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 8,
  },
  deleteZoneBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FEE2E2',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 16,
  },
  deleteZoneBtnText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 14,
    color: '#EF4444',
  },
  saveZoneBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 16,
    backgroundColor: '#2F5FD0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveZoneBtnText: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 16,
    color: '#FFFFFF',
  },
  editCircleHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#EBF2FF',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#D4E2FC',
  },
  editCircleHeaderText: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 14,
    color: '#2F5FD0',
  },
  circleModalSub: {
    fontFamily: 'Nunito-SemiBold',
    fontSize: 13,
    color: '#64748B',
    marginTop: 2,
  },
  circleNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  saveNameBtn: {
    backgroundColor: '#2F5FD0',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 14,
  },
  saveNameBtnText: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 14,
    color: '#FFFFFF',
  },
  circleInviteBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 16,
    marginBottom: 20,
  },
  circleInviteLabel: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 11,
    letterSpacing: 0.8,
    color: '#64748B',
  },
  circleInviteCode: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 22,
    letterSpacing: 2,
    color: '#2F5FD0',
    marginVertical: 4,
  },
  circleInviteSub: {
    fontFamily: 'Nunito-Medium',
    fontSize: 12,
    color: '#64748B',
  },
  circleShareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#2F5FD0',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
  },
  circleShareBtnText: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 13,
    color: '#FFFFFF',
  },
  circleSafeguardsSection: {
    marginBottom: 20,
  },
  safeguardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  safeguardTitle: {
    fontFamily: 'Nunito-Bold',
    fontSize: 14,
    color: '#17203A',
  },
  safeguardSub: {
    fontFamily: 'Nunito-Medium',
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  deleteCircleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FEE2E2',
    paddingVertical: 14,
    borderRadius: 16,
    marginTop: 10,
    marginBottom: 20,
  },
  deleteCircleBtnText: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 15,
    color: '#EF4444',
  },
  bannerWrap: {
    gap: 8,
    marginBottom: 2,
  },
  bannerSlide: {
    borderRadius: 18,
    padding: 14,
    borderWidth: 1.2,
    gap: 4,
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  bannerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  bannerBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  bannerBadgeText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 10,
    color: '#FFFFFF',
    letterSpacing: 0.4,
  },
  bannerAddPill: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 10,
  },
  bannerAddText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 11,
  },
  bannerTitle: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 15.5,
    color: '#17203A',
  },
  bannerSub: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12,
    color: '#475569',
  },
  bannerDotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  bannerDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#CBD5E1',
  },
  bannerDotActive: {
    width: 16,
    backgroundColor: '#2F5FD0',
  },
  featuredRow: {
    flexDirection: 'row',
    gap: 10,
  },
  featuredCard: {
    flex: 1,
    borderRadius: 20,
    padding: 14,
    minHeight: 112,
    justifyContent: 'space-between',
    borderWidth: 1.5,
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.07,
    shadowRadius: 8,
    elevation: 3,
  },
  featuredTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  featuredBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  featuredBadgeText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 9.5,
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  featuredIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featuredTitle: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 17.5,
    color: '#17203A',
  },
  featuredSub: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 12,
    marginTop: 2,
  },
  hubGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 10,
    position: 'relative',
  },
  hubCard: {
    width: '48.6%',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    minHeight: 116,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
    position: 'relative',
    overflow: 'visible',
  },
  hubCardInner: {
    flex: 1,
    padding: 13,
    justifyContent: 'space-between',
    minHeight: 116,
  },
  hubCardSelected: {
    borderColor: '#2F5FD0',
    borderWidth: 2,
    backgroundColor: '#F5F9FF',
  },
  hubCardDragPlaceholder: {
    opacity: 0.25,
    borderStyle: 'dashed',
    borderColor: '#2F5FD0',
  },
  draggingOverlayCard: {
    position: 'absolute',
    top: 0,
    left: 0,
    padding: 13,
    justifyContent: 'space-between',
    zIndex: 99,
    elevation: 14,
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.22,
    shadowRadius: 18,
    borderColor: '#2F5FD0',
    borderWidth: 2,
  },
  hubCardTop: {
    gap: 2,
    paddingRight: 24,
  },
  hubCardTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  customOrderChipRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginBottom: -6,
  },
  burgerHitArea: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 12,
  },
  burgerPill: {
    width: 24,
    height: 24,
    borderRadius: 8,
    backgroundColor: 'rgba(241, 245, 249, 0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  burgerPillActive: {
    backgroundColor: '#2F5FD0',
  },
  burgerOverlayPos: {
    position: 'absolute',
    top: 9,
    right: 9,
  },
  arrangeBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#EFF6FF',
    borderRadius: 16,
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderWidth: 1.5,
    borderColor: '#BFDBFE',
  },
  arrangeBarTitle: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 14.5,
    color: '#1E3A8A',
  },
  arrangeBarSub: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11.5,
    color: '#3B82F6',
  },
  arrangeResetBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  arrangeResetText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 12,
    color: '#2F5FD0',
  },
  arrangeDoneBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#2F5FD0',
  },
  arrangeDoneText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 12,
    color: '#FFFFFF',
  },
  hubCardTitle: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 15.5,
    color: '#17203A',
  },
  hubCardSub: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11.5,
    color: '#64748B',
    lineHeight: 15,
  },
  hubCardBottom: {
    alignItems: 'flex-end',
    marginTop: 6,
  },
  aiPulseBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#EEF2FF',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1.5,
    borderColor: '#C7D2FE',
  },
  aiPulseIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#E0E7FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  aiPulseEyebrow: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 10,
    color: '#4338CA',
    letterSpacing: 0.7,
    marginBottom: 2,
  },
  aiPulseText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12.5,
    color: '#1E293B',
    lineHeight: 17,
  },
  aiChatFab: {
    position: 'absolute',
    right: 18,
    bottom: 100,
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: '#4F46E5',
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#4F46E5',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.38,
    shadowRadius: 12,
    elevation: 8,
    zIndex: 45,
  },
  hubIconBadge: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
});