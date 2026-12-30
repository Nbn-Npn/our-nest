import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  Platform,
  Switch,
  TextInput,
  StatusBar as RNStatusBar,
  Linking,
  BackHandler,
  Image,
  Share,
} from 'react-native';
import Svg, { Path, Circle, Rect } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { useGuardian } from '../../context/GuardianContext';
import { FirebaseService } from '../../core/firebase';
import { useAppDialog } from '../components/AppDialog';
import { PrivacyPolicyModal } from './PrivacyPolicyModal';
import { ModalScrollView, useModalScrollFix } from '../components/ModalScrollView';
import { useAppTheme, useThemedStyles, adaptColorForDark } from '../theme';
import { MoonLineIcon, SunLineIcon } from '../components/LineArtIcons';

const getImagePicker = () => {
  try {
    return require('expo-image-picker');
  } catch (err) {
    return null;
  }
};

const PRESET_AVATAR_PHOTOS = [
  { label: 'Mom Portrait', uri: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=300&q=80' },
  { label: 'Dad Portrait', uri: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=300&q=80' },
  { label: 'Son Portrait', uri: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=300&q=80' },
  { label: 'Daughter Portrait', uri: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=300&q=80' },
  { label: 'Friendly Smile', uri: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=300&q=80' },
];

interface ProfileModalProps {
  visible: boolean;
  onClose: () => void;
  userName?: string;
  userRole?: string;
  memberCount?: number;
  onReplayOnboarding?: () => void;
}

const PRESET_AVATAR_COLORS = [
  '#2F5FD0', // Safe Blue
  '#7A4CC2', // Royal Purple
  '#0F7F72', // Teal
  '#C73A27', // Crimson
  '#F59E0B', // Amber
  '#10B981', // Emerald
];

const PRESET_ROLES = [
  'Mom',
  'Dad',
  'Son',
  'Daughter',
  'Grandparent',
  'Friend',
];

export const ProfileModal: React.FC<ProfileModalProps> = ({
  visible,
  onClose,
  onReplayOnboarding,
}) => {
  const { modalShowTick, handleModalShow } = useModalScrollFix(visible);
  const {
    deviceId,
    userProfile,
    updateUserProfile,
    settings,
    updateSettings,
    locationPermission,
    requestLocationPermission,
    openAppSettings,
    members,
    activeInviteCode,
    simulateTamperEvent,
    signOut,
    deleteAccount,
  } = useGuardian();

  const { showDialog } = useAppDialog();
  const { isDark, colors: themeColors } = useAppTheme();
  const styles = useThemedStyles(baseStyles);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);

  useEffect(() => {
    if (!visible) return;
    const backSub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => backSub.remove();
  }, [visible, onClose]);

  // Edit Profile Modal state
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editName, setEditName] = useState(userProfile.name);
  const [editPhone, setEditPhone] = useState(userProfile.phone);
  const [editEmail, setEditEmail] = useState(userProfile.email);
  const [editRole, setEditRole] = useState(userProfile.role);
  const [editColor, setEditColor] = useState(userProfile.avatarColor);
  const [editAvatarUrl, setEditAvatarUrl] = useState(userProfile.avatar_url || '');

  // Sync edit state whenever userProfile updates
  useEffect(() => {
    setEditName(userProfile.name);
    setEditPhone(userProfile.phone);
    setEditEmail(userProfile.email);
    setEditRole(userProfile.role);
    setEditColor(userProfile.avatarColor);
    setEditAvatarUrl(userProfile.avatar_url || '');
  }, [userProfile]);

  // Expanded accordion state for "Tell me when..."
  const [tellMeWhenOpen, setTellMeWhenOpen] = useState(false);

  const handleOpenEdit = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setEditName(userProfile.name);
    setEditPhone(userProfile.phone);
    setEditEmail(userProfile.email);
    setEditRole(userProfile.role);
    setEditColor(userProfile.avatarColor);
    setEditAvatarUrl(userProfile.avatar_url || '');
    setIsEditModalOpen(true);
  };

  const handleTakePhoto = async () => {
    try {
      const picker = getImagePicker();
      if (picker && picker.requestCameraPermissionsAsync) {
        const permission = await picker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          showDialog({
            title: 'Camera Permission Needed',
            message: 'Please grant camera permission to take a profile picture.',
            type: 'warning',
          });
          return;
        }
        const result = await picker.launchCameraAsync({
          mediaTypes: picker.MediaTypeOptions?.Images ?? ['images'],
          allowsEditing: true,
          aspect: [1, 1],
          quality: 0.35,
        });
        if (!result.canceled && result.assets && result.assets.length > 0) {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          setEditAvatarUrl(result.assets[0].uri);
        }
        return;
      }
    } catch (e) {
      // Fallback
    }

    showDialog({
      title: 'Select Profile Photo',
      message: 'Choose a portrait style for your profile:',
      type: 'info',
      buttons: [
        { text: 'Cancel', style: 'cancel' },
        { text: '👩 Mom', onPress: () => setEditAvatarUrl(PRESET_AVATAR_PHOTOS[0].uri) },
        { text: '👨 Dad', onPress: () => setEditAvatarUrl(PRESET_AVATAR_PHOTOS[1].uri) },
        { text: '👧 Daughter', onPress: () => setEditAvatarUrl(PRESET_AVATAR_PHOTOS[3].uri) },
        { text: '👦 Son', onPress: () => setEditAvatarUrl(PRESET_AVATAR_PHOTOS[2].uri) },
      ],
    });
  };

  const handlePickFromGallery = async () => {
    try {
      const picker = getImagePicker();
      if (picker && picker.requestMediaLibraryPermissionsAsync) {
        const permission = await picker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) {
          showDialog({
            title: 'Gallery Permission Needed',
            message: 'Please grant photo library access to choose a profile picture.',
            type: 'warning',
          });
          return;
        }
        const result = await picker.launchImageLibraryAsync({
          mediaTypes: picker.MediaTypeOptions?.Images ?? ['images'],
          allowsEditing: true,
          aspect: [1, 1],
          quality: 0.35,
        });
        if (!result.canceled && result.assets && result.assets.length > 0) {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          setEditAvatarUrl(result.assets[0].uri);
        }
        return;
      }
    } catch (e) {
      // Fallback
    }

    showDialog({
      title: 'Select Photo Avatar',
      message: 'Choose a portrait for your map marker:',
      type: 'info',
      buttons: [
        { text: 'Cancel', style: 'cancel' },
        { text: '👩 Mom', onPress: () => setEditAvatarUrl(PRESET_AVATAR_PHOTOS[0].uri) },
        { text: '👨 Dad', onPress: () => setEditAvatarUrl(PRESET_AVATAR_PHOTOS[1].uri) },
        { text: '👧 Daughter', onPress: () => setEditAvatarUrl(PRESET_AVATAR_PHOTOS[3].uri) },
        { text: '👦 Son', onPress: () => setEditAvatarUrl(PRESET_AVATAR_PHOTOS[2].uri) },
      ],
    });
  };

  const [isSavingProfile, setIsSavingProfile] = useState(false);

  const handleSaveProfile = async () => {
    if (isSavingProfile) return;
    if (!editName.trim()) {
      showDialog({
        title: 'Required',
        message: 'Please enter your name.',
        type: 'warning',
      });
      return;
    }
    setIsSavingProfile(true);
    try {
      let finalAvatarUrl: string | undefined = editAvatarUrl || undefined;
      if (
        finalAvatarUrl &&
        !finalAvatarUrl.startsWith('http://') &&
        !finalAvatarUrl.startsWith('https://')
      ) {
        try {
          finalAvatarUrl = await FirebaseService.uploadUserAvatar(deviceId, finalAvatarUrl);
        } catch (err: any) {
          showDialog({
            title: 'Photo Upload Failed',
            message: err?.message || 'Could not upload your profile picture. Please try again.',
            type: 'danger',
          });
          setIsSavingProfile(false);
          return;
        }
      }
      await updateUserProfile({
        name: editName.trim(),
        phone: editPhone.trim(),
        email: editEmail.trim(),
        role: editRole,
        avatarColor: editColor,
        avatar_url: finalAvatarUrl,
        initial: editName.trim().charAt(0).toUpperCase(),
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setIsEditModalOpen(false);
      showDialog({
        title: 'Profile Updated',
        message: 'Your profile details and avatar photo have been updated.',
        type: 'success',
      });
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleToggleSetting = async (key: keyof typeof settings, val: boolean) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await updateSettings(key, val);
  };

  const handleLocationPermissionPress = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (locationPermission === 'granted') {
      showDialog({
        title: 'Location Access Active',
        message: 'High-accuracy GPS location sharing is active. You can adjust background precision in device system settings.',
        type: 'info',
        buttons: [
          { text: 'OK', style: 'cancel' },
          { text: 'System Settings', onPress: openAppSettings },
        ],
      });
    } else {
      const granted = await requestLocationPermission();
      if (!granted) {
        showDialog({
          title: 'Permission Needed',
          message: 'Safe Family requires location permission to update your family map and trigger safety alerts.',
          type: 'warning',
          buttons: [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Open Settings', onPress: openAppSettings },
          ],
        });
      }
    }
  };

  const getActiveTriggersCount = () => {
    let count = 0;
    if (settings.notifyPlaces) count++;
    if (settings.notifyBattery) count++;
    if (settings.notifyDriving) count++;
    if (settings.notifySOS) count++;
    return count;
  };

  const totalMembersCount = members.length + 1; // Family circle members + user themselves

  if (!visible) return null;

  return (
    <View style={[styles.container, isDark && { backgroundColor: themeColors.background }]}>
      {/* Top Back Navigation Bar */}
      <View style={[styles.topBar, isDark && { backgroundColor: themeColors.surface, borderBottomColor: themeColors.border }]}>
        <TouchableOpacity
          style={[styles.backButton, isDark && { backgroundColor: themeColors.surfaceAlt }]}
          onPress={onClose}
          activeOpacity={0.7}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <Svg width={24} height={24} viewBox="0 0 24 24" fill="none">
            <Path
              d="m15 5-7 7 7 7"
              stroke={themeColors.textPrimary}
              strokeWidth={2.4}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
        </TouchableOpacity>
      </View>

        <ModalScrollView refreshTrigger={modalShowTick}
          style={{ flex: 1 }}
          showsVerticalScrollIndicator={false}
          nestedScrollEnabled={true}
          scrollEnabled={true}
          removeClippedSubviews={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[styles.scrollContent, { flexGrow: 1 }]}
        >
          {/* User Profile Header Card */}
          <View style={styles.userCard}>
            <View style={[styles.avatarCircle, { backgroundColor: userProfile.avatarColor, overflow: 'hidden' }]}>
              {userProfile.avatar_url ? (
                <Image source={{ uri: userProfile.avatar_url }} style={StyleSheet.absoluteFillObject} />
              ) : (
                <Text style={styles.avatarText}>{userProfile.initial}</Text>
              )}
            </View>

            <View style={styles.userInfo}>
              <Text style={styles.userName}>{userProfile.name}</Text>
              <Text style={styles.userRole}>{userProfile.role}</Text>
              <Text style={styles.userPhone}>{userProfile.phone || userProfile.email}</Text>
            </View>

            <TouchableOpacity
              style={styles.editButton}
              onPress={handleOpenEdit}
              activeOpacity={0.8}
            >
              <Text style={styles.editText}>Edit</Text>
            </TouchableOpacity>
          </View>

          {/* Section: Device & System Permissions */}
          <Text style={styles.sectionHeader}>Device & Permissions</Text>
          <View style={styles.cardGroup}>
            {/* Location Permission Row */}
            <TouchableOpacity
              style={styles.cardRow}
              onPress={handleLocationPermissionPress}
              activeOpacity={0.7}
            >
              <View style={styles.iconCircle}>
                <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
                  <Path
                    d="M12 21s7-4.5 7-11a7 7 0 1 0-14 0c0 6.5 7 11 7 11z"
                    stroke="#2F5FD0"
                    strokeWidth={2.2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <Circle cx="12" cy="10" r="2.5" stroke="#2F5FD0" strokeWidth={2.2} />
                </Svg>
              </View>

              <View style={styles.rowTextContainer}>
                <Text style={styles.rowTitle}>Location Access</Text>
                <Text style={styles.rowSubtext}>
                  {locationPermission === 'granted' ? 'High accuracy GPS sharing active' : 'Tap to enable location sharing'}
                </Text>
              </View>

              <View style={[
                styles.permissionBadge,
                locationPermission === 'granted' ? styles.permissionGranted : styles.permissionDenied
              ]}>
                <Text style={[
                  styles.permissionBadgeText,
                  locationPermission === 'granted' ? styles.permissionGrantedText : styles.permissionDeniedText
                ]}>
                  {locationPermission === 'granted' ? 'ACTIVE' : 'ACTION REQUIRED'}
                </Text>
              </View>
            </TouchableOpacity>

            <View style={styles.rowDivider} />

            {/* Motion & Crash Sensors */}
            <TouchableOpacity
              style={styles.cardRow}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                showDialog({
                  title: 'Motion Sensors Active',
                  message: 'Device IMU accelerometer and gyroscope are operating at 100 Hz for real-time vehicular crash detection and activity classification.',
                  type: 'info',
                });
              }}
              activeOpacity={0.7}
            >
              <View style={styles.iconCircle}>
                <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
                  <Circle cx="12" cy="12" r="9" stroke="#2F5FD0" strokeWidth={2.2} />
                  <Path d="M12 7v5l3 3" stroke="#2F5FD0" strokeWidth={2.2} strokeLinecap="round" />
                </Svg>
              </View>

              <View style={styles.rowTextContainer}>
                <Text style={styles.rowTitle}>Motion & Crash Sensors</Text>
                <Text style={styles.rowSubtext}>100 Hz ring-buffer IMU</Text>
              </View>

              <View style={[styles.permissionBadge, styles.permissionGranted]}>
                <Text style={[styles.permissionBadgeText, styles.permissionGrantedText]}>ACTIVE</Text>
              </View>
            </TouchableOpacity>
          </View>

          {/* Section: Family */}
          <Text style={styles.sectionHeader}>Family</Text>
          <View style={styles.cardGroup}>
            {/* Family Members Row */}
            <TouchableOpacity
              style={styles.cardRow}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                showDialog({
                  title: 'Nest Members',
                  message: `Your family nest currently has ${totalMembersCount} members:\n\n• ${userProfile.name} (Organizer)\n• ${members.map((m) => `${m.name} (${m.role})`).join('\n• ')}`,
                  type: 'info',
                });
              }}
              activeOpacity={0.7}
            >
              <View style={styles.iconCircle}>
                <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
                  <Circle cx="9" cy="8" r="3.5" stroke="#2F5FD0" strokeWidth={2.2} />
                  <Path
                    d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"
                    stroke="#2F5FD0"
                    strokeWidth={2.2}
                    strokeLinecap="round"
                  />
                  <Circle cx="17.5" cy="9" r="2.5" stroke="#2F5FD0" strokeWidth={2.2} />
                  <Path
                    d="M17 14c2.7 0 4.5 1.8 4.5 5"
                    stroke="#2F5FD0"
                    strokeWidth={2.2}
                    strokeLinecap="round"
                  />
                </Svg>
              </View>

              <View style={styles.rowTextContainer}>
                <Text style={styles.rowTitle}>Family members</Text>
              </View>
              <Text style={styles.rowCountBadge}>{totalMembersCount}</Text>

              <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
                <Path
                  d="m9 5 7 7-7 7"
                  stroke="#4A5372"
                  strokeWidth={2.4}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </Svg>
            </TouchableOpacity>

            <View style={styles.rowDivider} />

            {/* Invite Someone Row */}
            <TouchableOpacity
              style={styles.cardRow}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                const code = activeInviteCode || '';
                showDialog({
                  title: 'Family Invite Code',
                  message: `Share this family invite code with your family member:\n\n${code}`,
                  type: 'info',
                  buttons: [
                    { text: 'Done', style: 'cancel' },
                    {
                      text: 'Share Code',
                      onPress: async () => {
                        try {
                          await Share.share({
                            title: 'Join Our Family Nest',
                            message: `Join our OUR NEST family circle! Invite code: ${code} · https://ournest.app/join`,
                          });
                        } catch {}
                      },
                    },
                  ],
                });
              }}
              activeOpacity={0.7}
            >
              <View style={styles.iconCircle}>
                <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
                  <Path
                    d="M12 5v14M5 12h14"
                    stroke="#2F5FD0"
                    strokeWidth={2.4}
                    strokeLinecap="round"
                  />
                </Svg>
              </View>

              <View style={styles.rowTextContainer}>
                <Text style={styles.rowTitle}>Invite someone</Text>
              </View>

              <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
                <Path
                  d="m9 5 7 7-7 7"
                  stroke="#4A5372"
                  strokeWidth={2.4}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </Svg>
            </TouchableOpacity>
          </View>

          {/* Section: Appearance (Dark Mode Toggle) */}
          <Text style={[styles.sectionHeader, isDark && { color: themeColors.textMuted }]}>Appearance</Text>
          <View style={[styles.cardGroup, isDark && { backgroundColor: themeColors.card, borderWidth: 1, borderColor: themeColors.border }]}>
            <View style={styles.cardRow}>
              <View style={[styles.iconCircle, isDark && { backgroundColor: themeColors.surfaceAlt }]}>
                {settings.darkMode ? (
                  <MoonLineIcon size={20} color="#60A5FA" />
                ) : (
                  <SunLineIcon size={20} color="#F59E0B" />
                )}
              </View>
              <View style={{ flex: 1, paddingRight: 10 }}>
                <Text style={[styles.rowTitle, isDark && { color: themeColors.textPrimary }]}>Dark Mode</Text>
                <Text style={[styles.rowSubtext, isDark && { color: themeColors.textMuted }]}>
                  {settings.darkMode ? 'Dark theme & night map active' : 'Switch to dark theme & night map'}
                </Text>
              </View>
              <Switch
                value={Boolean(settings.darkMode)}
                onValueChange={(val) => handleToggleSetting('darkMode', val)}
                trackColor={{ false: '#D1D5DB', true: '#2F5FD0' }}
                thumbColor={Platform.OS === 'android' ? '#FFFFFF' : undefined}
              />
            </View>
          </View>

          {/* Section: Safety & Protection */}
          <Text style={[styles.sectionHeader, isDark && { color: themeColors.textMuted }]}>Safety & Protection</Text>
          <View style={[styles.cardGroup, isDark && { backgroundColor: themeColors.card, borderWidth: 1, borderColor: themeColors.border }]}>
            {/* Crash Detection Switch */}
            <View style={styles.cardRow}>
              <View style={styles.iconCircle}>
                <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
                  <Path
                    d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"
                    stroke="#2F5FD0"
                    strokeWidth={2.2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </Svg>
              </View>
              <View style={{ flex: 1, paddingRight: 10 }}>
                <Text style={styles.rowTitle}>Crash detection</Text>
                <Text style={styles.rowSubtext}>Automatic SOS dispatch upon severe impact</Text>
              </View>
              <Switch
                value={settings.crashDetection}
                onValueChange={(val) => handleToggleSetting('crashDetection', val)}
                trackColor={{ false: '#D1D5DB', true: '#2F5FD0' }}
                thumbColor={Platform.OS === 'android' ? '#FFFFFF' : undefined}
              />
            </View>

            <View style={styles.rowDivider} />

            {/* Emergency Alerts Switch */}
            <View style={styles.cardRow}>
              <View style={styles.iconCircle}>
                <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
                  <Path
                    d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"
                    stroke="#2F5FD0"
                    strokeWidth={2.2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <Path
                    d="M12 9v4M12 17h.01"
                    stroke="#2F5FD0"
                    strokeWidth={2.4}
                    strokeLinecap="round"
                  />
                </Svg>
              </View>
              <View style={{ flex: 1, paddingRight: 10 }}>
                <Text style={styles.rowTitle}>Emergency alerts</Text>
                <Text style={styles.rowSubtext}>Override Do Not Disturb during family distress</Text>
              </View>
              <Switch
                value={settings.emergencyAlerts}
                onValueChange={(val) => handleToggleSetting('emergencyAlerts', val)}
                trackColor={{ false: '#D1D5DB', true: '#2F5FD0' }}
                thumbColor={Platform.OS === 'android' ? '#FFFFFF' : undefined}
              />
            </View>
          </View>

          {/* Section: Notifications */}
          <Text style={styles.sectionHeader}>Notifications</Text>
          <View style={styles.cardGroup}>
            {/* Tell Me When Selection Row */}
            <TouchableOpacity
              style={styles.cardRow}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setTellMeWhenOpen(!tellMeWhenOpen);
              }}
              activeOpacity={0.7}
            >
              <View style={styles.iconCircle}>
                <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
                  <Path
                    d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"
                    stroke="#2F5FD0"
                    strokeWidth={2.2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <Path
                    d="M13.73 21a2 2 0 0 1-3.46 0"
                    stroke="#2F5FD0"
                    strokeWidth={2.2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </Svg>
              </View>

              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>Tell me when...</Text>
                <Text style={styles.rowSubtext}>
                  {getActiveTriggersCount()} triggers configured
                </Text>
              </View>

              <Svg
                width={20}
                height={20}
                viewBox="0 0 24 24"
                fill="none"
                style={{
                  transform: [{ rotate: tellMeWhenOpen ? '90deg' : '0deg' }],
                }}
              >
                <Path
                  d="m9 5 7 7-7 7"
                  stroke="#4A5372"
                  strokeWidth={2.4}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </Svg>
            </TouchableOpacity>

            {/* Expandable Notification Sub-Options */}
            {tellMeWhenOpen && (
              <View style={styles.accordionContainer}>
                {/* 1. Someone arrives or leaves a place */}
                <View style={styles.accordionRow}>
                  <View style={{ flex: 1, paddingRight: 12 }}>
                    <Text style={styles.accordionTitle}>Place Arrivals & Departures</Text>
                    <Text style={styles.accordionDesc}>
                      Alert when someone enters or leaves Home, School, etc.
                    </Text>
                  </View>
                  <Switch
                    value={settings.notifyPlaces}
                    onValueChange={(val) => handleToggleSetting('notifyPlaces', val)}
                    trackColor={{ false: '#D1D5DB', true: '#2F5FD0' }}
                    thumbColor={Platform.OS === 'android' ? '#FFFFFF' : undefined}
                  />
                </View>

                <View style={styles.accordionDivider} />

                {/* 2. Battery low */}
                <View style={styles.accordionRow}>
                  <View style={{ flex: 1, paddingRight: 12 }}>
                    <Text style={styles.accordionTitle}>Low Battery Warning</Text>
                    <Text style={styles.accordionDesc}>
                      Alert when a member's device drops below 15%
                    </Text>
                  </View>
                  <Switch
                    value={settings.notifyBattery}
                    onValueChange={(val) => handleToggleSetting('notifyBattery', val)}
                    trackColor={{ false: '#D1D5DB', true: '#2F5FD0' }}
                    thumbColor={Platform.OS === 'android' ? '#FFFFFF' : undefined}
                  />
                </View>

                <View style={styles.accordionDivider} />

                {/* 3. Speeding / Driving */}
                <View style={styles.accordionRow}>
                  <View style={{ flex: 1, paddingRight: 12 }}>
                    <Text style={styles.accordionTitle}>High Speed Driving</Text>
                    <Text style={styles.accordionDesc}>
                      Alert when vehicle speed exceeds 80 km/h
                    </Text>
                  </View>
                  <Switch
                    value={settings.notifyDriving}
                    onValueChange={(val) => handleToggleSetting('notifyDriving', val)}
                    trackColor={{ false: '#D1D5DB', true: '#2F5FD0' }}
                    thumbColor={Platform.OS === 'android' ? '#FFFFFF' : undefined}
                  />
                </View>

                <View style={styles.accordionDivider} />

                {/* 4. SOS & Crash */}
                <View style={styles.accordionRow}>
                  <View style={{ flex: 1, paddingRight: 12 }}>
                    <Text style={styles.accordionTitle}>Emergency SOS & Crash</Text>
                    <Text style={styles.accordionDesc}>
                      Critical emergency siren even if phone is on silent
                    </Text>
                  </View>
                  <Switch
                    value={settings.notifySOS}
                    onValueChange={(val) => handleToggleSetting('notifySOS', val)}
                    trackColor={{ false: '#D1D5DB', true: '#2F5FD0' }}
                    thumbColor={Platform.OS === 'android' ? '#FFFFFF' : undefined}
                  />
                </View>
              </View>
            )}
          </View>

          {/* Section: Support & Legal */}
          <Text style={styles.sectionHeader}>Support & Legal</Text>
          <View style={styles.cardGroup}>
            {/* Help & Support */}
            <TouchableOpacity
              style={styles.cardRow}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                showDialog({
                  title: 'Help & Support',
                  message: 'Our 24/7 family safety assistance team is standing by to help.\n\nNeed assistance with location sync, geofences, or crash detection?',
                  type: 'info',
                  buttons: [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Email Support',
                      onPress: () => Linking.openURL('mailto:sadhananabin@gmail.com?subject=OUR%20NEST%20Assistance'),
                    },
                  ],
                });
              }}
              activeOpacity={0.7}
            >
              <View style={styles.iconCircle}>
                <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
                  <Circle cx="12" cy="12" r="10" stroke="#2F5FD0" strokeWidth={2.2} />
                  <Path
                    d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"
                    stroke="#2F5FD0"
                    strokeWidth={2.2}
                    strokeLinecap="round"
                  />
                  <Circle cx="12" cy="17" r="0.8" fill="#2F5FD0" stroke="#2F5FD0" strokeWidth={1} />
                </Svg>
              </View>
              <View style={styles.rowTextContainer}>
                <Text style={styles.rowTitle}>Help</Text>
              </View>
              <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
                <Path
                  d="m9 5 7 7-7 7"
                  stroke="#4A5372"
                  strokeWidth={2.4}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </Svg>
            </TouchableOpacity>

            <View style={styles.rowDivider} />

            {/* Privacy Policy */}
            <TouchableOpacity
              style={styles.cardRow}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setShowPrivacyModal(true);
              }}
              activeOpacity={0.7}
            >
              <View style={styles.iconCircle}>
                <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
                  <Path
                    d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"
                    stroke="#2F5FD0"
                    strokeWidth={2.2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <Path
                    d="m9 12 2 2 4-4"
                    stroke="#2F5FD0"
                    strokeWidth={2.2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </Svg>
              </View>
              <View style={styles.rowTextContainer}>
                <Text style={styles.rowTitle}>Privacy policy</Text>
              </View>
              <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
                <Path
                  d="m9 5 7 7-7 7"
                  stroke="#4A5372"
                  strokeWidth={2.4}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </Svg>
            </TouchableOpacity>

            {/* Replay Onboarding Tour */}
            {onReplayOnboarding && (
              <>
                <View style={styles.rowDivider} />
                <TouchableOpacity
                  style={styles.cardRow}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                    onClose();
                    onReplayOnboarding();
                  }}
                  activeOpacity={0.7}
                >
                  <View style={[styles.iconCircle, { backgroundColor: adaptColorForDark('#EFF6FF', isDark, 'input') }]}>
                    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                      <Path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67" />
                    </Svg>
                  </View>
                  <View style={styles.rowTextContainer}>
                    <Text style={styles.rowTitle}>Replay Welcome Tour & Onboarding</Text>
                  </View>
                  <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
                    <Path d="m9 5 7 7-7 7" stroke="#4A5372" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
                  </Svg>
                </TouchableOpacity>
              </>
            )}

            <View style={styles.rowDivider} />

            {/* About App */}
            <TouchableOpacity
              style={styles.cardRow}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                showDialog({
                  title: 'About OUR NEST',
                  message: 'OUR NEST v1.3.0 (Build 6)\n\n• Live Family GPS & Activity Routes\n• Safe Zones, Driving Telematics & SOS\n• Private Family Chat, VoIP & Shared Hub\n\n© 2026 OUR NEST.',
                  type: 'info',
                });
              }}
              activeOpacity={0.7}
            >
              <View style={styles.iconCircle}>
                <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
                  <Circle cx="12" cy="12" r="10" stroke="#2F5FD0" strokeWidth={2.2} />
                  <Path d="M12 16v-4M12 8h.01" stroke="#2F5FD0" strokeWidth={2.4} strokeLinecap="round" />
                </Svg>
              </View>
              <View style={styles.rowTextContainer}>
                <Text style={styles.rowTitle}>About app</Text>
              </View>
              <Text style={styles.rowCountBadge}>v1.3.0</Text>
              <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
                <Path
                  d="m9 5 7 7-7 7"
                  stroke="#4A5372"
                  strokeWidth={2.4}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </Svg>
            </TouchableOpacity>
          </View>

          {/* Section: Safety Features & Diagnostics (Moved from Circle Page) */}
          <Text style={styles.sectionHeader}>Safety Features & Diagnostics</Text>
          <View style={styles.cardGroup}>
            <View style={styles.cardRow}>
              <View style={[styles.iconCircle, { backgroundColor: adaptColorForDark('#EFF6FF', isDark, 'input') }]}>
                <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.2}>
                  <Path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                </Svg>
              </View>
              <View style={{ flex: 1, paddingRight: 10 }}>
                <Text style={styles.rowTitle}>Vehicular Crash Detection</Text>
                <Text style={styles.rowSubtext}>IMU ring buffer & g-force classifier</Text>
              </View>
              <Text style={[styles.rowCountBadge, { color: '#059669' }]}>ACTIVE</Text>
            </View>

            <View style={styles.rowDivider} />

            <View style={styles.cardRow}>
              <View style={[styles.iconCircle, { backgroundColor: adaptColorForDark('#FFFBEB', isDark, 'input') }]}>
                <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#D97706" strokeWidth={2.2}>
                  <Path d="M11 5L6 9H2v6h4l5 4V5zM15.54 8.46a5 5 0 0 1 0 7.07" />
                </Svg>
              </View>
              <View style={{ flex: 1, paddingRight: 10 }}>
                <Text style={styles.rowTitle}>Loudspeaker Voice Override</Text>
                <Text style={styles.rowSubtext}>Bypasses silent mode & DND during SOS</Text>
              </View>
              <Text style={[styles.rowCountBadge, { color: '#2F5FD0' }]}>READY</Text>
            </View>

            <View style={styles.rowDivider} />

            <TouchableOpacity
              style={styles.cardRow}
              onPress={() => {
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
                simulateTamperEvent(0);
                showDialog({
                  title: 'Shield Tested',
                  message: 'Last-Gasp anti-tamper packet broadcasted to family mesh.',
                  type: 'success',
                });
              }}
              activeOpacity={0.75}
            >
              <View style={[styles.iconCircle, { backgroundColor: adaptColorForDark('#FDF2F8', isDark, 'input') }]}>
                <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#DB2777" strokeWidth={2.2}>
                  <Path d="M12 2a10 10 0 1 0 10 10H12V2z" />
                </Svg>
              </View>
              <View style={{ flex: 1, paddingRight: 10 }}>
                <Text style={styles.rowTitle}>Anti-Tamper & Last-Gasp Shield</Text>
                <Text style={styles.rowSubtext}>Tap to run 32-byte emergency shield test</Text>
              </View>
              <Text style={[styles.rowCountBadge, { color: '#DB2777' }]}>Test</Text>
            </TouchableOpacity>
          </View>

          {/* Section: Account & Privacy (Play Console Compliant) */}
          <Text style={styles.sectionHeader}>Account & Privacy</Text>
          <View style={styles.cardGroup}>
            <TouchableOpacity
              style={styles.cardRow}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setShowPrivacyModal(true);
              }}
              activeOpacity={0.7}
            >
              <View style={[styles.iconCircle, { backgroundColor: adaptColorForDark('#ECFDF5', isDark, 'input') }]}>
                <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#0F7F72" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                  <Path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                  <Path d="m9 12 2 2 4-4" />
                </Svg>
              </View>
              <View style={styles.rowTextContainer}>
                <Text style={styles.rowTitle}>Privacy Policy & Data Safety</Text>
                <Text style={styles.rowSubtext}>Location, mic & family data transparency</Text>
              </View>
              <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
                <Path d="m9 5 7 7-7 7" stroke="#4A5372" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
              </Svg>
            </TouchableOpacity>

            <View style={styles.rowDivider} />

            <TouchableOpacity
              style={styles.cardRow}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                showDialog({
                  title: 'Sign Out',
                  message: 'Sign out of your OUR NEST account on this device?',
                  type: 'info',
                  buttons: [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Sign Out',
                      style: 'destructive',
                      onPress: async () => {
                        onClose();
                        await signOut().catch(() => {});
                      },
                    },
                  ],
                });
              }}
              activeOpacity={0.7}
            >
              <View style={[styles.iconCircle, { backgroundColor: adaptColorForDark('#F3F7FF', isDark, 'input') }]}>
                <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                  <Path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                  <Path d="m16 17 5-5-5-5" />
                  <Path d="M21 12H9" />
                </Svg>
              </View>
              <View style={styles.rowTextContainer}>
                <Text style={styles.rowTitle}>Sign Out</Text>
                <Text style={styles.rowSubtext}>Switch to another family account</Text>
              </View>
            </TouchableOpacity>

            <View style={styles.rowDivider} />

            <TouchableOpacity
              style={styles.cardRow}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                showDialog({
                  title: 'Delete Account Permanently',
                  message:
                    'This will permanently delete your OUR NEST profile, remove you from all family nests, and delete your sign-in account. This cannot be undone.',
                  type: 'danger',
                  buttons: [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Delete Account',
                      style: 'destructive',
                      onPress: async () => {
                        try {
                          await deleteAccount();
                          onClose();
                        } catch (err: any) {
                          const msg = String(err?.code || '').includes('requires-recent-login')
                            ? 'For security, please sign out and sign back in, then try deleting your account again.'
                            : err?.message || 'Could not delete account. Please try again.';
                          showDialog({
                            title: 'Delete Account Failed',
                            message: msg,
                            type: 'danger',
                          });
                        }
                      },
                    },
                  ],
                });
              }}
              activeOpacity={0.7}
            >
              <View style={[styles.iconCircle, { backgroundColor: adaptColorForDark('#FEF2F2', isDark, 'input') }]}>
                <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#DC2626" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                  <Path d="M3 6h18" />
                  <Path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
                  <Path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                </Svg>
              </View>
              <View style={styles.rowTextContainer}>
                <Text style={[styles.rowTitle, { color: '#DC2626' }]}>Delete Account</Text>
                <Text style={styles.rowSubtext}>Permanently remove profile & credentials</Text>
              </View>
            </TouchableOpacity>
          </View>

          {/* Bottom Branding */}
          <View style={styles.footerBranding}>
            <Text style={styles.brandTitle}>OUR NEST</Text>
            <Text style={styles.brandSubtitle}>Version 1.3.0 (Build 6)</Text>
          </View>

          <View style={{ height: 40 }} />
        </ModalScrollView>

        {/* Interactive Profile Edit Bottom Sheet Modal */}
        <Modal
          visible={isEditModalOpen}
          animationType="slide"
          transparent={true}
          onShow={handleModalShow}
          onRequestClose={() => setIsEditModalOpen(false)}
        >
          <View style={styles.editOverlay}>
            <TouchableOpacity
              style={styles.editBackdrop}
              activeOpacity={1}
              onPress={() => setIsEditModalOpen(false)}
            />

            <View style={styles.editSheet}>
              {/* Sheet Handle */}
              <View style={styles.sheetHandleWrapper}>
                <View style={styles.sheetHandle} />
              </View>

              <Text style={styles.editSheetTitle}>Edit Profile</Text>

              <ModalScrollView refreshTrigger={modalShowTick}
                showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.editSheetScroll}
                bounces={false}
              >
                {/* Live Avatar & Photo Selector */}
                <View style={styles.editAvatarPreviewRow}>
                  <TouchableOpacity
                    style={[styles.editAvatarPreview, { backgroundColor: editColor, overflow: 'hidden' }]}
                    onPress={handlePickFromGallery}
                    activeOpacity={0.8}
                  >
                    {editAvatarUrl ? (
                      <Image source={{ uri: editAvatarUrl }} style={StyleSheet.absoluteFillObject} />
                    ) : (
                      <Text style={styles.editAvatarText}>
                        {editName.trim().charAt(0).toUpperCase() || 'M'}
                      </Text>
                    )}
                    <View style={styles.cameraIconOverlay}>
                      <Svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth={2.4}>
                        <Path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                        <Circle cx="12" cy="13" r="4" />
                      </Svg>
                    </View>
                  </TouchableOpacity>

                  <View style={{ flex: 1, gap: 5 }}>
                    <View style={styles.photoActionsRow}>
                      <TouchableOpacity
                        style={styles.photoActionBtn}
                        onPress={handleTakePhoto}
                        activeOpacity={0.75}
                      >
                        <Svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.2}>
                          <Path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                          <Circle cx="12" cy="13" r="4" />
                        </Svg>
                        <Text style={styles.photoActionBtnText}>Camera</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={styles.photoActionBtn}
                        onPress={handlePickFromGallery}
                        activeOpacity={0.75}
                      >
                        <Svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.2}>
                          <Rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                          <Circle cx="8.5" cy="8.5" r="1.5" />
                          <Path d="m21 15-5-5L5 21" />
                        </Svg>
                        <Text style={styles.photoActionBtnText}>Gallery</Text>
                      </TouchableOpacity>

                      {editAvatarUrl ? (
                        <TouchableOpacity
                          style={[styles.photoActionBtn, { borderColor: '#FECACA', backgroundColor: '#FEF2F2' }]}
                          onPress={() => setEditAvatarUrl('')}
                          activeOpacity={0.75}
                        >
                          <Svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="#DC2626" strokeWidth={2.2}>
                            <Path d="M18 6L6 18M6 6l12 12" />
                          </Svg>
                          <Text style={[styles.photoActionBtnText, { color: '#DC2626' }]}>Remove</Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>

                    {/* Avatar Color Palette */}
                    <View style={styles.colorPaletteRow}>
                      {PRESET_AVATAR_COLORS.map((color) => (
                        <TouchableOpacity
                          key={color}
                          style={[
                            styles.colorDot,
                            { backgroundColor: color },
                            editColor === color && styles.colorDotSelected,
                          ]}
                          onPress={() => {
                            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                            setEditColor(color);
                          }}
                        />
                      ))}
                    </View>
                  </View>
                </View>

                {/* Name Input */}
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>Full Name</Text>
                  <TextInput
                    style={styles.textInput}
                    value={editName}
                    onChangeText={setEditName}
                    placeholder="Enter your name"
                    placeholderTextColor="#94A3B8"
                  />
                </View>

                {/* Phone Number Input */}
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>Phone Number</Text>
                  <TextInput
                    style={styles.textInput}
                    value={editPhone}
                    onChangeText={setEditPhone}
                    placeholder="+1 (555) 000-0000"
                    placeholderTextColor="#94A3B8"
                    keyboardType="phone-pad"
                  />
                </View>

                {/* Email Address Input */}
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>Email Address</Text>
                  <TextInput
                    style={styles.textInput}
                    value={editEmail}
                    onChangeText={setEditEmail}
                    placeholder="name@safefamily.io"
                    placeholderTextColor="#94A3B8"
                    keyboardType="email-address"
                    autoCapitalize="none"
                  />
                </View>

                {/* Role / Relationship Selection */}
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>Role in Family Nest</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.roleChipsRow}>
                    {PRESET_ROLES.map((role) => (
                      <TouchableOpacity
                        key={role}
                        style={[
                          styles.roleChip,
                          editRole === role && styles.roleChipSelected,
                        ]}
                        onPress={() => {
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                          setEditRole(role);
                        }}
                      >
                        <Text style={[
                          styles.roleChipText,
                          editRole === role && styles.roleChipTextSelected,
                        ]}>
                          {role}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </View>
              </ModalScrollView>

              {/* Action Buttons Pinned at Bottom - 100% Always Visible Without Scrolling */}
              <View style={styles.editActionRow}>
                <TouchableOpacity
                  style={styles.cancelButton}
                  onPress={() => setIsEditModalOpen(false)}
                  activeOpacity={0.8}
                >
                  <Text style={styles.cancelButtonText}>Cancel</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.saveButton, isSavingProfile && { opacity: 0.65 }]}
                  onPress={handleSaveProfile}
                  disabled={isSavingProfile}
                  activeOpacity={0.85}
                >
                  <Text style={styles.saveButtonText}>
                    {isSavingProfile ? 'Saving...' : 'Save Changes'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
        <PrivacyPolicyModal visible={showPrivacyModal} onClose={() => setShowPrivacyModal(false)} />
      </View>
  );
};

const ANDROID_TOP_OFFSET = RNStatusBar.currentHeight ? RNStatusBar.currentHeight + 12 : 52;

const baseStyles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#F3F7FF',
    zIndex: 999,
  },
  topBar: {
    paddingTop: Platform.OS === 'android' ? ANDROID_TOP_OFFSET : 56,
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  backButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 4,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingBottom: 80,
  },
  userCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 20,
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 14,
    elevation: 5,
  },
  avatarCircle: {
    width: 62,
    height: 62,
    borderRadius: 31,
    borderWidth: 3,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.18,
    shadowRadius: 6,
    elevation: 4,
  },
  avatarText: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 28,
    color: '#FFFFFF',
  },
  userInfo: {
    flex: 1,
    gap: 2,
  },
  userName: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 22,
    color: '#17203A',
  },
  userRole: {
    fontFamily: 'Nunito-Bold',
    fontSize: 13.5,
    color: '#2F5FD0',
  },
  userPhone: {
    fontFamily: 'Nunito-Regular',
    fontSize: 12,
    color: '#64748B',
  },
  editButton: {
    backgroundColor: '#F3F7FF',
    paddingVertical: 7,
    paddingHorizontal: 15,
    borderRadius: 18,
    borderWidth: 1.2,
    borderColor: '#2F5FD0',
  },
  editText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 13,
    color: '#2F5FD0',
  },
  sectionHeader: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 17,
    color: '#17203A',
    marginTop: 10,
    marginBottom: 8,
    marginLeft: 4,
  },
  cardGroup: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    paddingVertical: 6,
    paddingHorizontal: 16,
    marginBottom: 16,
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 3,
  },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 13,
  },
  rowTextContainer: {
    flex: 1,
    justifyContent: 'center',
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#F3F7FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  rowTitle: {
    fontFamily: 'Nunito-Bold',
    fontSize: 15,
    color: '#17203A',
  },
  rowSubtext: {
    fontFamily: 'Nunito-Regular',
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  rowCountBadge: {
    fontFamily: 'Nunito-Bold',
    fontSize: 13,
    color: '#64748B',
    marginRight: 8,
  },
  permissionBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
  },
  permissionGranted: {
    backgroundColor: '#ECFDF5',
  },
  permissionGrantedText: {
    color: '#059669',
  },
  permissionDenied: {
    backgroundColor: '#FEF2F2',
  },
  permissionDeniedText: {
    color: '#DC2626',
  },
  permissionBadgeText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 10.5,
    letterSpacing: 0.4,
  },
  rowDivider: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginLeft: 54,
  },
  accordionContainer: {
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 4,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  accordionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
  },
  accordionTitle: {
    fontFamily: 'Nunito-Bold',
    fontSize: 13.5,
    color: '#17203A',
  },
  accordionDesc: {
    fontFamily: 'Nunito-Regular',
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 2,
  },
  accordionDivider: {
    height: 1,
    backgroundColor: '#E2E8F0',
    marginVertical: 4,
  },
  footerBranding: {
    alignItems: 'center',
    marginTop: 16,
    gap: 4,
  },
  brandTitle: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 17,
    color: '#94A3B8',
  },
  brandSubtitle: {
    fontFamily: 'Nunito-Regular',
    fontSize: 12,
    color: '#94A3B8',
  },

  /* Edit Profile Modal styles */
  editOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(23, 32, 58, 0.5)',
  },
  editBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  editSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingTop: 6,
    paddingBottom: 20,
    paddingHorizontal: 18,
    maxHeight: '92%',
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.16,
    shadowRadius: 18,
    elevation: 20,
  },
  sheetHandleWrapper: {
    alignItems: 'center',
    paddingVertical: 5,
  },
  sheetHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#CBD5E1',
  },
  editSheetTitle: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 19,
    color: '#17203A',
    textAlign: 'center',
    marginBottom: 8,
  },
  editSheetScroll: {
    gap: 9,
    paddingBottom: 6,
  },
  editAvatarPreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#F3F7FF',
    borderRadius: 16,
    padding: 9,
  },
  editAvatarPreview: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.18,
    shadowRadius: 5,
    elevation: 3,
  },
  editAvatarText: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 22,
    color: '#FFFFFF',
  },
  cameraIconOverlay: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    backgroundColor: 'rgba(23, 32, 58, 0.75)',
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  photoActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.2,
    borderColor: '#BFDBFE',
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 10,
  },
  photoActionBtnText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11,
    color: '#2F5FD0',
  },
  editAvatarLabel: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12,
    color: '#4A5372',
  },
  colorPaletteRow: {
    flexDirection: 'row',
    gap: 7,
    marginTop: 2,
  },
  colorDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.8,
    borderColor: 'transparent',
  },
  colorDotSelected: {
    borderColor: '#17203A',
    transform: [{ scale: 1.15 }],
  },
  inputGroup: {
    gap: 3,
  },
  inputLabel: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12,
    color: '#4A5372',
  },
  textInput: {
    height: 40,
    backgroundColor: '#F8FAFC',
    borderRadius: 11,
    borderWidth: 1.2,
    borderColor: '#E2E8F0',
    paddingHorizontal: 12,
    fontFamily: 'Nunito-Bold',
    fontSize: 14,
    color: '#17203A',
  },
  roleChipsRow: {
    flexDirection: 'row',
    gap: 6,
    paddingVertical: 2,
  },
  roleChip: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 13,
    backgroundColor: '#F1F5F9',
    borderWidth: 1.2,
    borderColor: '#E2E8F0',
  },
  roleChipSelected: {
    backgroundColor: '#2F5FD0',
    borderColor: '#2F5FD0',
  },
  roleChipText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12,
    color: '#64748B',
  },
  roleChipTextSelected: {
    color: '#FFFFFF',
  },
  editActionRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 8,
  },
  cancelButton: {
    flex: 1,
    height: 44,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelButtonText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 14,
    color: '#64748B',
  },
  saveButton: {
    flex: 2,
    height: 44,
    borderRadius: 14,
    backgroundColor: '#2F5FD0',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#2F5FD0',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.28,
    shadowRadius: 8,
    elevation: 3,
  },
  saveButtonText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 14,
    color: '#FFFFFF',
  },
});
