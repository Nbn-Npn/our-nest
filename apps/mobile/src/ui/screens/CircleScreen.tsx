import React, { useState, useEffect, useRef, useMemo } from 'react';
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
  Image,
  Dimensions,
} from 'react-native';
import Svg, { Path, Circle, Rect } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { useGuardian } from '../../context/GuardianContext';
import { GeofenceZone, CircleMember, UserRole, MotionState, getFamilyRoleTitle } from '../../types';
import { useAppDialog } from '../components/AppDialog';
import { DeviceDetailModal } from './DeviceDetailModal';
import { FamilyHubService, CircleHubData } from '../../core/FamilyHubService';
import { ListsModal, CalendarModal } from './hub/ListsAndCalendarModals';
import { BudgetModal, DocumentsModal } from './hub/BudgetAndDocsModals';
import { SpecialDaysModal, MealsModal } from './hub/SpecialDaysAndMealsModals';
import { TimetableModal, RecipesModal, GalleryModal } from './hub/TimetableRecipesGalleryModals';
import { AppControlModal, TasksModal } from './hub/AppControlAndTasksModals';

export interface ConnectedDevice {
  id: string;
  name: string;
  type: 'WATCH' | 'TAG' | 'OBD' | 'TRACKER';
  assignedTo: string;
  battery: number;
  status: 'ONLINE' | 'STANDBY';
  lastSync: string;
}

const DEFAULT_DEVICES: ConnectedDevice[] = [
  {
    id: 'dev-1',
    name: "Maya's Apple Watch Series 9",
    type: 'WATCH',
    assignedTo: 'Maya',
    battery: 76,
    status: 'ONLINE',
    lastSync: 'Active · 1m ago',
  },
  {
    id: 'dev-2',
    name: "Sam's Galaxy Watch 6",
    type: 'WATCH',
    assignedTo: 'Sam',
    battery: 84,
    status: 'ONLINE',
    lastSync: 'Active · Just now',
  },
  {
    id: 'dev-3',
    name: 'Family SUV OBD-II Diagnostic',
    type: 'OBD',
    assignedTo: 'Family Car',
    battery: 100,
    status: 'ONLINE',
    lastSync: 'CAN-bus Telemetry Active',
  },
];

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

interface CircleScreenProps {
  onSelectMember?: (member: CircleMember) => void;
  onEditZoneOnMap?: (zone: GeofenceZone) => void;
  onAddPlaceOnMap?: () => void;
}

export const CircleScreen: React.FC<CircleScreenProps> = ({
  onSelectMember,
  onEditZoneOnMap,
  onAddPlaceOnMap,
}) => {
  const {
    circleId,
    circleName,
    updateCircleName,
    deleteCurrentCircle,
    members,
    geofences,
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
    simulateTamperEvent,
  } = useGuardian();

  const { showDialog } = useAppDialog();
  const bannerScrollRef = useRef<ScrollView | null>(null);
  const [bannerIndex, setBannerIndex] = useState(0);
  const bannerWidth = Dimensions.get('window').width - 32;

  // All-in-One Family Hub State
  const [hubData, setHubData] = useState<CircleHubData | null>(null);
  const [activeHubTool, setActiveHubTool] = useState<
    null | 'lists' | 'calendar' | 'budget' | 'documents' | 'specialDays' | 'meals' | 'timetable' | 'recipes' | 'gallery' | 'appControl' | 'tasks'
  >(null);

  useEffect(() => {
    const cid = circleId || 'circle-family-1';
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

  // Circle Edit & Settings Modal State
  const [isEditCircleModalOpen, setIsEditCircleModalOpen] = useState(false);
  const [circleEditName, setCircleEditName] = useState(circleName || 'Family Circle');
  const [circleNotifEnabled, setCircleNotifEnabled] = useState(true);
  const [circleHighAccuracy, setCircleHighAccuracy] = useState(true);
  const [circleMegaphoneEnabled, setCircleMegaphoneEnabled] = useState(true);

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

  // Devices State
  const [devices, setDevices] = useState<ConnectedDevice[]>(DEFAULT_DEVICES);
  const [selectedDevice, setSelectedDevice] = useState<ConnectedDevice | null>(null);
  const [isPairModalOpen, setIsPairModalOpen] = useState(false);
  const [newDeviceName, setNewDeviceName] = useState('');
  const [newDeviceType, setNewDeviceType] = useState<'WATCH' | 'TAG' | 'OBD' | 'TRACKER'>('WATCH');
  const [newDeviceMember, setNewDeviceMember] = useState('Maya');

  const currentUserAsMember: CircleMember = {
    user_id: 'user-me',
    circle_id: 'circle-family-1',
    name: 'YOU',
    email: userProfile.email || 'sarah@safefamily.io',
    phone_number: userProfile.phone || '+1 (555) 234-5678',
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
  const handlePairDevice = () => {
    if (!newDeviceName.trim()) {
      showDialog({
        title: 'Required',
        message: 'Please enter a name for this device.',
        type: 'warning',
      });
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const newDev: ConnectedDevice = {
      id: `dev-${Date.now()}`,
      name: newDeviceName.trim(),
      type: newDeviceType,
      assignedTo: newDeviceMember,
      battery: 100,
      status: 'ONLINE',
      lastSync: 'Paired just now',
    };
    setDevices((prev) => [...prev, newDev]);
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
          onPress: () => {
            setDevices((prev) => prev.filter((d) => d.id !== id));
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
    try {
      await Share.share({
        title: 'Join Our Family Circle',
        message:
          'Join our Safe Family Circle to share real-time location and safety alerts! Use invite code: SF-8492 · https://safefamily.io/join',
      });
    } catch (e) {
      console.log('Invite share error', e);
    }
  };

  // Separate people from pets
  const peopleMembers = members.filter((m) => m.role !== UserRole.PET_TRACKER && !m.name.toLowerCase().includes('biscuit'));
  const petMembers = members.filter((m) => m.role === UserRole.PET_TRACKER || m.name.toLowerCase().includes('biscuit'));

  const getPlaceIcon = (name: string, color: string) => {
    const n = name.toLowerCase();
    if (n.includes('home') || n.includes('sanctuary')) {
      return (
        <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M3 11 12 4l9 7" />
          <Path d="M5 10v10h14V10" />
        </Svg>
      );
    }
    if (n.includes('school') || n.includes('college') || n.includes('academy')) {
      return (
        <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M3 10 12 5l9 5-9 5z" />
          <Path d="M7 12.5V17c2.5 2 7.5 2 10 0v-4.5" />
        </Svg>
      );
    }
    return (
      <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
        <Path d="M12 21s-7-5.5-7-11a7 7 0 1 1 14 0c0 5.5-7 11-7 11z" />
        <Circle cx="12" cy="10" r="2.5" />
      </Svg>
    );
  };

  // Dynamic sideways-scrolling Tasks & Reminders aggregated from Tasks, Lists & Calendar
  const dynamicReminders = useMemo(() => {
    const slides: {
      id: string;
      badge: string;
      title: string;
      subtitle: string;
      bg: string;
      accent: string;
      target: 'tasks' | 'lists' | 'calendar';
    }[] = [];

    // 1. Directly assigned tasks
    (hubData?.tasks || [])
      .filter((t) => !t.done)
      .forEach((t) => {
        slides.push({
          id: `rem-task-${t.id}`,
          badge: t.priority === 'urgent' ? 'URGENT TASK' : 'TASK',
          title: t.title,
          subtitle: `Assigned to ${t.assignedTo} · ${t.dueTime}`,
          bg: t.priority === 'urgent' ? '#FEF2F2' : '#EFF6FF',
          accent: t.priority === 'urgent' ? '#EF4444' : '#2F5FD0',
          target: 'tasks',
        });
      });

    // 2. Pending items from Lists
    (hubData?.lists || []).forEach((lst) => {
      const pending = lst.items.filter((i) => !i.done);
      if (pending.length > 0) {
        slides.push({
          id: `rem-list-${lst.id}`,
          badge: 'LIST REMINDER',
          title: `${lst.title}: ${pending[0].text}`,
          subtitle: `${pending.length} pending item${pending.length > 1 ? 's' : ''} in checklist`,
          bg: '#E0F2FE',
          accent: '#0284C7',
          target: 'lists',
        });
      }
    });

    // 3. Upcoming events from Calendar
    (hubData?.calendar || []).slice(0, 3).forEach((evt) => {
      slides.push({
        id: `rem-cal-${evt.id}`,
        badge: 'CALENDAR',
        title: evt.title,
        subtitle: `${evt.date} · ${evt.time} · ${evt.memberName}`,
        bg: '#ECFDF5',
        accent: '#059669',
        target: 'calendar',
      });
    });

    if (slides.length === 0) {
      slides.push({
        id: 'rem-empty',
        badge: 'ALL CAUGHT UP',
        title: 'No pending tasks or reminders',
        subtitle: 'Tap here to assign a new family task',
        bg: '#EFF6FF',
        accent: '#2F5FD0',
        target: 'tasks',
      });
    }

    return slides;
  }, [hubData]);

  // Auto-advance dynamic sideways banner every 4.5s
  useEffect(() => {
    if (dynamicReminders.length <= 1) return;
    const timer = setInterval(() => {
      setBannerIndex((prev) => {
        const next = (prev + 1) % dynamicReminders.length;
        bannerScrollRef.current?.scrollTo({ x: next * bannerWidth, animated: true });
        return next;
      });
    }, 4500);
    return () => clearInterval(timer);
  }, [dynamicReminders.length, bannerWidth]);

  return (
    <View style={styles.container}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        nestedScrollEnabled={true}
      >
        {/* ============================================================ */}
        {/* HEADER                                                       */}
        {/* ============================================================ */}
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{circleName || 'Our Family'}</Text>
            <Text style={styles.subtitle}>
              Family organizer, schedules, shared hub & live safety safeguards.
            </Text>
          </View>

          <TouchableOpacity
            style={styles.editCircleHeaderBtn}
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
        {/* 0. DYNAMIC SIDEWAYS TASKS & REMINDERS BANNER CAROUSEL        */}
        {/* ============================================================ */}
        <View style={styles.bannerWrap}>
          <ScrollView
            ref={bannerScrollRef}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={(e) => {
              const idx = Math.round(e.nativeEvent.contentOffset.x / Math.max(1, bannerWidth));
              setBannerIndex(idx);
            }}
          >
            {dynamicReminders.map((slide) => (
              <TouchableOpacity
                key={slide.id}
                style={[styles.bannerSlide, { width: bannerWidth, backgroundColor: slide.bg, borderColor: `${slide.accent}35` }]}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  setActiveHubTool(slide.target);
                }}
                activeOpacity={0.86}
              >
                <View style={styles.bannerTopRow}>
                  <View style={[styles.bannerBadge, { backgroundColor: slide.accent }]}>
                    <Text style={styles.bannerBadgeText}>{slide.badge}</Text>
                  </View>
                  <TouchableOpacity
                    style={styles.bannerAddPill}
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setActiveHubTool('tasks');
                    }}
                  >
                    <Text style={[styles.bannerAddText, { color: slide.accent }]}>+ Task</Text>
                  </TouchableOpacity>
                </View>
                <Text style={styles.bannerTitle} numberOfLines={1}>{slide.title}</Text>
                <Text style={styles.bannerSub} numberOfLines={1}>{slide.subtitle}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          {/* Pagination Dots */}
          <View style={styles.bannerDotsRow}>
            {dynamicReminders.map((s, idx) => (
              <View
                key={s.id}
                style={[
                  styles.bannerDot,
                  idx === bannerIndex && styles.bannerDotActive,
                ]}
              />
            ))}
          </View>
        </View>

        <View style={styles.hubGrid}>
          {[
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
              subtitle: 'Store & share important documents',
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
              key: 'meals',
              title: 'Meals',
              subtitle: 'Start your meal plan for the week',
              iconBg: '#DBEAFE',
              stroke: '#0284C7',
              onPress: () => setActiveHubTool('meals'),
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
              key: 'appControl',
              title: 'App Control',
              subtitle: `${hubData?.kidAppControls?.[0]?.apps.filter((a) => !a.isAllowed).length ?? 0} blocked · Screen time`,
              iconBg: '#EDE9FE',
              stroke: '#7C3AED',
              onPress: () => setActiveHubTool('appControl'),
              icon: (
                <Svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke="#7C3AED" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round">
                  <Rect x="5" y="2" width="14" height="20" rx="3" />
                  <Path d="M12 18h.01M9 9l2 2 4-4" />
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
          ].map((tile) => (
            <TouchableOpacity
              key={tile.key}
              style={styles.hubCard}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                tile.onPress();
              }}
              activeOpacity={0.82}
            >
              <View style={styles.hubCardTop}>
                <Text style={styles.hubCardTitle}>{tile.title}</Text>
                <Text style={styles.hubCardSub} numberOfLines={2}>
                  {tile.subtitle}
                </Text>
              </View>
              <View style={styles.hubCardBottom}>
                <View style={[styles.hubIconBadge, { backgroundColor: tile.iconBg }]}>
                  {tile.icon}
                </View>
              </View>
            </TouchableOpacity>
          ))}
        </View>

        {/* ============================================================ */}
        {/* 1. PLACES & SAFE ZONES SECTION                               */}
        {/* ============================================================ */}
        <View style={styles.sectionHeaderRow}>
          <View style={styles.sectionTitleWrap}>
            <Text style={styles.sectionTitle}>Places & Zones</Text>
            <View style={styles.countBadge}>
              <Text style={styles.countBadgeText}>{geofences.length}</Text>
            </View>
          </View>
          <TouchableOpacity onPress={handleAddPlace} activeOpacity={0.7} style={styles.sectionAddBtn}>
            <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.5}>
              <Path d="M12 5v14M5 12h14" />
            </Svg>
            <Text style={styles.sectionAddBtnText}>Add Place</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.cardGroup}>
          {geofences.map((zone) => {
            const color = zone.color || '#2F5FD0';
            const isActive = zone.is_active !== false;

            return (
              <View key={zone.geofence_id} style={styles.placeItemRow}>
                <View style={[styles.placeIconCircle, { backgroundColor: `${color}18` }]}>
                  {getPlaceIcon(zone.name, color)}
                </View>

                {/* Clean Zone Name only */}
                <TouchableOpacity
                  style={styles.placeInfoCol}
                  onPress={() => handleOpenEditZone(zone)}
                  activeOpacity={0.7}
                >
                  <View style={styles.nameWithDot}>
                    <Text style={styles.placeNameText}>{zone.name}</Text>
                    <View style={[styles.dotBadge, { backgroundColor: color }]} />
                  </View>
                  <Text style={styles.placeSubText}>
                    {isActive ? `${zone.radius_meters || 150}m radius · Alerts Active` : 'Zone Hidden on Map'}
                  </Text>
                </TouchableOpacity>

                {/* Edit Button */}
                <TouchableOpacity
                  style={styles.editIconBtn}
                  onPress={() => handleOpenEditZone(zone)}
                  activeOpacity={0.7}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Svg width={17} height={17} viewBox="0 0 24 24" fill="none" stroke="#475569" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                    <Path d="M12 20h9" />
                    <Path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                  </Svg>
                </TouchableOpacity>

                {/* Active Toggle Switch */}
                <TouchableOpacity
                  style={[
                    styles.togglePill,
                    isActive ? styles.togglePillActive : styles.togglePillInactive,
                  ]}
                  onPress={() => handleTogglePlace(zone.geofence_id)}
                  activeOpacity={0.8}
                >
                  <View
                    style={[
                      styles.toggleKnob,
                      isActive ? styles.toggleKnobActive : styles.toggleKnobInactive,
                    ]}
                  />
                </TouchableOpacity>
              </View>
            );
          })}
        </View>

        {/* ============================================================ */}
        {/* 2. PEOPLE (FAMILY MEMBERS) SECTION                           */}
        {/* ============================================================ */}
        <View style={styles.sectionHeaderRow}>
          <View style={styles.sectionTitleWrap}>
            <Text style={styles.sectionTitle}>People</Text>
            <View style={styles.countBadge}>
              <Text style={styles.countBadgeText}>{peopleMembers.length + 1}</Text>
            </View>
          </View>
          <TouchableOpacity onPress={handleInvite} activeOpacity={0.7} style={styles.sectionAddBtn}>
            <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.5}>
              <Path d="M12 5v14M5 12h14" />
            </Svg>
            <Text style={styles.sectionAddBtnText}>Invite</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.cardGroup}>
          {/* User Self Card */}
          <TouchableOpacity
            style={styles.memberItemRow}
            onPress={() => onSelectMember?.(currentUserAsMember)}
            activeOpacity={0.75}
          >
            <View style={[styles.memberAvatar, { backgroundColor: userProfile.avatarColor, overflow: 'hidden' }]}>
              {userProfile.avatar_url ? (
                <Image source={{ uri: userProfile.avatar_url }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
              ) : (
                <Text style={styles.memberAvatarText}>{userProfile.initial}</Text>
              )}
            </View>

            <View style={styles.memberInfoCol}>
              <View style={styles.nameWithDot}>
                <Text style={styles.memberNameText}>YOU</Text>
                <View style={styles.roleTag}>
                  <Text style={styles.roleTagText}>{userProfile.role || 'Mom'}</Text>
                </View>
              </View>
              <Text style={styles.memberSubText}>Here · Live GPS Active</Text>
            </View>

            <View style={styles.liveBadgePill}>
              <View style={styles.liveDot} />
              <Text style={styles.liveBadgeText}>ONLINE</Text>
            </View>
          </TouchableOpacity>

          {/* Other People Members */}
          {peopleMembers.map((member) => {
            const battery = member.last_location?.battery_percentage ?? 88;
            const roleStr = String(member.role || '').toLowerCase();
            const isKid = roleStr.includes('son') || roleStr.includes('daughter') || roleStr.includes('child') || roleStr.includes('teen') || member.name.toLowerCase() === 'maya';

            return (
              <TouchableOpacity
                key={member.user_id}
                style={styles.memberItemRow}
                onPress={() => onSelectMember?.(member)}
                activeOpacity={0.75}
              >
                <View style={[styles.memberAvatar, { backgroundColor: member.color || '#2F5FD0' }]}>
                  <Text style={styles.memberAvatarText}>{member.avatar_initial || member.name[0]}</Text>
                </View>

                <View style={styles.memberInfoCol}>
                  <View style={styles.nameWithDot}>
                    <Text style={styles.memberNameText}>{member.name}</Text>
                    <View style={styles.roleTag}>
                      <Text style={styles.roleTagText}>{getFamilyRoleTitle(member.role)}</Text>
                    </View>
                  </View>
                  <Text style={styles.memberSubText} numberOfLines={1}>
                    {member.status_text || member.location_name || 'Active'} · {battery}% 🔋
                  </Text>
                </View>

                {/* Emergency Controls for Teens/Kids */}
                {isKid ? (
                  <View style={styles.memberActionBtns}>
                    <TouchableOpacity
                      style={styles.microEmergencyBtn}
                      onPress={(e) => {
                        e.stopPropagation?.();
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                        startAmbientAudio(member.user_id);
                        showDialog({
                          title: 'Ambient Audio',
                          message: `Connecting to stealth audio feed on ${member.name}'s phone...`,
                          type: 'info',
                        });
                      }}
                      activeOpacity={0.7}
                    >
                      <Svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.4}>
                        <Path d="M3 18v-6a9 9 0 0 1 18 0v6" />
                        <Path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z" />
                      </Svg>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.microEmergencyBtn, { backgroundColor: '#FEF3C7' }]}
                      onPress={(e) => {
                        e.stopPropagation?.();
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
                        triggerParentVoiceOverride(member.user_id);
                        showDialog({
                          title: 'Voice Override',
                          message: `Dispatched forced loudspeaker call to ${member.name}.`,
                          type: 'warning',
                        });
                      }}
                      activeOpacity={0.7}
                    >
                      <Svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="#D97706" strokeWidth={2.4}>
                        <Path d="m3 11 18-5v12L3 13v-2z" />
                        <Path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" />
                      </Svg>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <View style={styles.liveBadgePill}>
                    <View style={styles.liveDot} />
                    <Text style={styles.liveBadgeText}>ONLINE</Text>
                  </View>
                )}
              </TouchableOpacity>
            );
          })}
        </View>

        {/* ============================================================ */}
        {/* 3. PETS SECTION                                              */}
        {/* ============================================================ */}
        <View style={styles.sectionHeaderRow}>
          <View style={styles.sectionTitleWrap}>
            <Text style={styles.sectionTitle}>Pets</Text>
            <View style={styles.countBadge}>
              <Text style={styles.countBadgeText}>{petMembers.length}</Text>
            </View>
          </View>
          <TouchableOpacity
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              showDialog({
                title: 'Add Pet Tracker',
                message: 'Enter pet name to pair a GPS collar or tracker tag:',
                type: 'prompt',
                inputPlaceholder: 'e.g. Luna, Rocky',
                buttons: [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Pair Collar',
                    onPress: (name) => {
                      if (!name || !name.trim()) return;
                      showDialog({
                        title: 'Pet Collar Paired',
                        message: `Successfully linked ${name.trim()}'s collar tag to your family map.`,
                        type: 'success',
                      });
                    },
                  },
                ],
              });
            }}
            activeOpacity={0.7}
            style={styles.sectionAddBtn}
          >
            <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="#10B981" strokeWidth={2.5}>
              <Path d="M12 5v14M5 12h14" />
            </Svg>
            <Text style={[styles.sectionAddBtnText, { color: '#10B981' }]}>Add Pet</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.cardGroup}>
          {petMembers.map((pet) => (
            <TouchableOpacity
              key={pet.user_id}
              style={styles.memberItemRow}
              onPress={() => onSelectMember?.(pet)}
              activeOpacity={0.75}
            >
              <View style={[styles.memberAvatar, { backgroundColor: '#10B981' }]}>
                <Text style={{ fontSize: 24 }}>🐾</Text>
              </View>

              <View style={styles.memberInfoCol}>
                <View style={styles.nameWithDot}>
                  <Text style={styles.memberNameText}>{pet.name}</Text>
                  <View style={[styles.roleTag, { backgroundColor: '#ECFDF5' }]}>
                    <Text style={[styles.roleTagText, { color: '#059669' }]}>GPS Collar</Text>
                  </View>
                </View>
                <Text style={styles.memberSubText}>
                  {pet.status_text || 'In Backyard'} · 98% 🔋
                </Text>
              </View>

              <View style={[styles.liveBadgePill, { backgroundColor: '#ECFDF5' }]}>
                <View style={[styles.liveDot, { backgroundColor: '#10B981' }]} />
                <Text style={[styles.liveBadgeText, { color: '#059669' }]}>SAFE</Text>
              </View>
            </TouchableOpacity>
          ))}
        </View>

        {/* ============================================================ */}
        {/* 4. CONNECTED DEVICES SECTION (Watches, Car OBD, Tags)        */}
        {/* ============================================================ */}
        <View style={styles.sectionHeaderRow}>
          <View style={styles.sectionTitleWrap}>
            <Text style={styles.sectionTitle}>Connected Devices</Text>
            <View style={styles.countBadge}>
              <Text style={styles.countBadgeText}>{devices.length}</Text>
            </View>
          </View>
          <TouchableOpacity
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              setIsPairModalOpen(true);
            }}
            activeOpacity={0.7}
            style={styles.sectionAddBtn}
          >
            <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.5}>
              <Path d="M12 5v14M5 12h14" />
            </Svg>
            <Text style={styles.sectionAddBtnText}>Add Device</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.cardGroup}>
          {devices.map((device) => {
            const getDeviceIcon = () => {
              if (device.type === 'WATCH') {
                return (
                  <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.2}>
                    <Rect x="7" y="6" width="10" height="12" rx="3" />
                    <Path d="M9 2h6v4H9zM9 18h6v4H9z" />
                  </Svg>
                );
              }
              if (device.type === 'OBD') {
                return (
                  <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#0F7F72" strokeWidth={2.2}>
                    <Path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3H5c-.6 0-1.1.4-1.4.9l-1.5 2.8C2 10.9 2 11 2 11.2V16c0 .6.4 1 1 1h2" />
                    <Circle cx="7" cy="17" r="2" />
                    <Circle cx="17" cy="17" r="2" />
                  </Svg>
                );
              }
              return (
                <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#F59E0B" strokeWidth={2.2}>
                  <Circle cx="12" cy="12" r="8" />
                  <Circle cx="12" cy="12" r="3" />
                </Svg>
              );
            };

            return (
              <TouchableOpacity
                key={device.id}
                style={styles.memberItemRow}
                onPress={() => setSelectedDevice(device)}
                activeOpacity={0.75}
              >
                <View style={styles.deviceIconCircle}>
                  {getDeviceIcon()}
                </View>

                <View style={styles.memberInfoCol}>
                  <View style={styles.nameWithDot}>
                    <Text style={styles.memberNameText}>{device.name}</Text>
                  </View>
                  <Text style={styles.memberSubText}>
                    Assigned to {device.assignedTo} · {device.battery}% 🔋 · {device.lastSync}
                  </Text>
                </View>

                <TouchableOpacity
                  style={styles.deviceUnpairBtn}
                  onPress={(e) => {
                    e.stopPropagation?.();
                    handleRemoveDevice(device.id, device.name);
                  }}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Svg width={17} height={17} viewBox="0 0 24 24" fill="none" stroke="#94A3B8" strokeWidth={2}>
                    <Path d="M18 6L6 18M6 6l12 12" />
                  </Svg>
                </TouchableOpacity>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* ============================================================ */}
        {/* 5. SAFETY FEATURES & DIAGNOSTIC SHIELDS                      */}
        {/* ============================================================ */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitle}>Safety Features & Diagnostics</Text>
        </View>

        <View style={styles.cardGroup}>
          {/* Crash Detection */}
          <View style={styles.safetyFeatureRow}>
            <View style={[styles.safetyIconCircle, { backgroundColor: '#EFF6FF' }]}>
              <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.2}>
                <Path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              </Svg>
            </View>
            <View style={styles.safetyInfoCol}>
              <Text style={styles.safetyTitle}>Vehicular Crash Detection</Text>
              <Text style={styles.safetySub}>100 Hz IMU ring buffer & g-force classifier</Text>
            </View>
            <View style={styles.permissionBadge}>
              <Text style={styles.permissionBadgeText}>ACTIVE</Text>
            </View>
          </View>

          {/* Emergency Audio Override */}
          <View style={styles.safetyFeatureRow}>
            <View style={[styles.safetyIconCircle, { backgroundColor: '#FFFBEB' }]}>
              <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#D97706" strokeWidth={2.2}>
                <Path d="M11 5L6 9H2v6h4l5 4V5zM15.54 8.46a5 5 0 0 1 0 7.07M19.07 4.93a10 10 0 0 1 0 14.14" />
              </Svg>
            </View>
            <View style={styles.safetyInfoCol}>
              <Text style={styles.safetyTitle}>Loudspeaker Voice Override</Text>
              <Text style={styles.safetySub}>Bypasses silent mode & DND during SOS</Text>
            </View>
            <View style={styles.permissionBadge}>
              <Text style={styles.permissionBadgeText}>READY</Text>
            </View>
          </View>

          {/* Anti-Tamper & Evasion Shield */}
          <View style={styles.safetyFeatureRow}>
            <View style={[styles.safetyIconCircle, { backgroundColor: '#FDF2F8' }]}>
              <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#DB2777" strokeWidth={2.2}>
                <Path d="M12 2a10 10 0 1 0 10 10H12V2z" />
              </Svg>
            </View>
            <View style={styles.safetyInfoCol}>
              <Text style={styles.safetyTitle}>Anti-Tamper & Last-Gasp Shield</Text>
              <Text style={styles.safetySub}>Dispatches 32-byte emergency beacon before shutdown</Text>
            </View>
            <TouchableOpacity
              style={styles.testBtn}
              onPress={() => {
                simulateTamperEvent(0);
                showDialog({
                  title: 'Shield Tested',
                  message: 'Last-Gasp anti-tamper packet successfully broadcasted to family mesh.',
                  type: 'success',
                });
              }}
            >
              <Text style={styles.testBtnText}>Test</Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>

      {/* ============================================================ */}
      {/* MODAL 0: EDIT CIRCLE & SETTINGS MODAL                        */}
      {/* ============================================================ */}
      <Modal
        visible={isEditCircleModalOpen}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setIsEditCircleModalOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}
        >
          <View style={styles.editSheetContainer}>
            <View style={styles.editSheetHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.editSheetTitle}>Circle Settings</Text>
                <Text style={styles.circleModalSub}>Edit circle name, safeguards & membership</Text>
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
                <Text style={styles.inputLabel}>Circle Name</Text>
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
                          message: 'Please enter a valid circle name.',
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
                  <Text style={styles.circleInviteCode}>SF-8492</Text>
                  <Text style={styles.circleInviteSub}>Share this code to let relatives join your circle.</Text>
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
                <Text style={styles.inputLabel}>Circle Safeguards</Text>

                <View style={styles.safeguardRow}>
                  <View style={{ flex: 1, paddingRight: 10 }}>
                    <Text style={styles.safeguardTitle}>Geofence Place Alerts</Text>
                    <Text style={styles.safeguardSub}>Notify members upon arriving or leaving places</Text>
                  </View>
                  <Switch
                    value={circleNotifEnabled}
                    onValueChange={(val) => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setCircleNotifEnabled(val);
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
                    value={circleHighAccuracy}
                    onValueChange={(val) => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setCircleHighAccuracy(val);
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
                    value={circleMegaphoneEnabled}
                    onValueChange={(val) => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setCircleMegaphoneEnabled(val);
                    }}
                    trackColor={{ false: '#E2E8F0', true: '#2F5FD0' }}
                    thumbColor="#FFFFFF"
                  />
                </View>
              </View>

              {/* Delete / Leave Circle Button */}
              <TouchableOpacity
                style={styles.deleteCircleBtn}
                onPress={() => {
                  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
                  showDialog({
                    title: 'Delete / Remove Circle',
                    message: `Are you sure you want to remove "${circleName || 'Family Circle'}"? You will be disconnected from family member locations.`,
                    type: 'danger',
                    buttons: [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Remove Circle',
                        style: 'destructive',
                        onPress: async () => {
                          await deleteCurrentCircle();
                          setIsEditCircleModalOpen(false);
                          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                          showDialog({
                            title: 'Circle Removed',
                            message: 'You have left the circle. Default family network restored.',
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
                <Text style={styles.deleteCircleBtnText}>Delete / Leave Circle</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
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
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}
        >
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
        </KeyboardAvoidingView>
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
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}
        >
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
                  placeholder="e.g. Maya's Watch, Family Car Dongle"
                  placeholderTextColor="#94A3B8"
                />
              </View>

              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Assign to Member</Text>
                <View style={styles.diameterChipsRow}>
                  {['Maya', 'Sam', 'YOU', 'Family Car'].map((member) => (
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
        </KeyboardAvoidingView>
      </Modal>

      {/* ============================================================ */}
      {/* MODAL 3: CONNECTED DEVICE DETAIL & DIAGNOSTICS MODAL        */}
      {/* ============================================================ */}
      <DeviceDetailModal
        visible={!!selectedDevice}
        device={selectedDevice}
        onClose={() => setSelectedDevice(null)}
        onPingDevice={(dev) => {
          showDialog({
            title: 'Ringing Device',
            message: `Dispatched continuous audio chime beacon to ${dev.name}.`,
            type: 'info',
          });
        }}
        onUnpairDevice={(dev) => handleRemoveDevice(dev.id, dev.name)}
      />

      {/* ============================================================ */}
      {/* ALL-IN-ONE FAMILY HUB MODALS (Mounted ONLY when active)      */}
      {/* ============================================================ */}
      {hubData && activeHubTool === 'lists' && (
        <ListsModal
          visible={true}
          circleId={circleId || 'circle-family-1'}
          lists={hubData.lists}
          onClose={() => setActiveHubTool(null)}
        />
      )}
      {hubData && activeHubTool === 'calendar' && (
        <CalendarModal
          visible={true}
          circleId={circleId || 'circle-family-1'}
          events={hubData.calendar}
          memberNames={[userProfile.name || 'YOU', ...peopleMembers.map((m) => m.name)]}
          onClose={() => setActiveHubTool(null)}
        />
      )}
      {hubData && activeHubTool === 'budget' && (
        <BudgetModal
          visible={true}
          circleId={circleId || 'circle-family-1'}
          userName={userProfile.name || 'YOU'}
          budget={hubData.budget}
          onClose={() => setActiveHubTool(null)}
        />
      )}
      {hubData && activeHubTool === 'documents' && (
        <DocumentsModal
          visible={true}
          circleId={circleId || 'circle-family-1'}
          userName={userProfile.name || 'YOU'}
          documents={hubData.documents}
          onClose={() => setActiveHubTool(null)}
        />
      )}
      {hubData && activeHubTool === 'specialDays' && (
        <SpecialDaysModal
          visible={true}
          circleId={circleId || 'circle-family-1'}
          specialDays={hubData.specialDays}
          onClose={() => setActiveHubTool(null)}
        />
      )}
      {hubData && activeHubTool === 'meals' && (
        <MealsModal
          visible={true}
          circleId={circleId || 'circle-family-1'}
          meals={hubData.meals}
          onClose={() => setActiveHubTool(null)}
        />
      )}
      {hubData && activeHubTool === 'timetable' && (
        <TimetableModal
          visible={true}
          circleId={circleId || 'circle-family-1'}
          userName={userProfile.name || 'YOU'}
          timetable={hubData.timetable}
          memberNames={[userProfile.name || 'YOU', ...peopleMembers.map((m) => m.name)]}
          onClose={() => setActiveHubTool(null)}
        />
      )}
      {hubData && activeHubTool === 'recipes' && (
        <RecipesModal
          visible={true}
          circleId={circleId || 'circle-family-1'}
          userName={userProfile.name || 'YOU'}
          recipes={hubData.recipes}
          onClose={() => setActiveHubTool(null)}
        />
      )}
      {hubData && activeHubTool === 'gallery' && (
        <GalleryModal
          visible={true}
          circleId={circleId || 'circle-family-1'}
          userName={userProfile.name || 'YOU'}
          gallery={hubData.gallery}
          onClose={() => setActiveHubTool(null)}
        />
      )}
      {hubData && activeHubTool === 'appControl' && (
        <AppControlModal
          visible={true}
          circleId={circleId || 'circle-family-1'}
          profiles={hubData.kidAppControls || []}
          onClose={() => setActiveHubTool(null)}
        />
      )}
      {hubData && activeHubTool === 'tasks' && (
        <TasksModal
          visible={true}
          circleId={circleId || 'circle-family-1'}
          tasks={hubData.tasks || []}
          memberNames={[userProfile.name || 'YOU', ...peopleMembers.map((m) => m.name)]}
          onClose={() => setActiveHubTool(null)}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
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
  hubGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 10,
  },
  hubCard: {
    width: '48.6%',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 13,
    minHeight: 112,
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  hubCardTop: {
    gap: 2,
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
  hubIconBadge: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
});