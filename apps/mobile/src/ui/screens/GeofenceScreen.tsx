import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Modal,
  TextInput,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import Svg, { Path, Circle } from 'react-native-svg';
import { KeyboardSafeView } from '../components/KeyboardSafeView';
import { ShieldLineIcon, AlertLineIcon } from '../components/LineArtIcons';
import * as Haptics from 'expo-haptics';
import { useGuardian } from '../../context/GuardianContext';
import { GeofenceZone } from '../../types';
import { useAppDialog } from '../components/AppDialog';
import { useThemedStyles, useAppTheme } from '../theme';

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

export const GeofenceScreen: React.FC = () => {
  const styles = useThemedStyles(baseStyles);
  const { isDark: __isDark } = useAppTheme();
  const { geofences, toggleGeofence, deleteGeofence, addGeofence, updateGeofence, currentLocation } = useGuardian();
  const { showDialog } = useAppDialog();

  const [editingZone, setEditingZone] = useState<GeofenceZone | null>(null);
  const [editName, setEditName] = useState<string>('');
  const [editType, setEditType] = useState<'SAFE' | 'DANGER'>('SAFE');
  const [editRadius, setEditRadius] = useState<number>(150);
  const [editColor, setEditColor] = useState<string>('#2F5FD0');

  const handleOpenEditZone = (zone: GeofenceZone) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setEditingZone(zone);
    setEditName(zone.name);
    setEditType((zone.type as 'SAFE' | 'DANGER') || 'SAFE');
    setEditRadius(zone.radius_meters || 150);
    setEditColor(zone.color || (zone.type === 'DANGER' ? '#EF4444' : '#2F5FD0'));
  };

  const handleSaveEditZone = async () => {
    if (!editingZone) return;
    if (!editName.trim()) {
      showDialog({
        title: 'Name Required',
        message: 'Please enter a name for this zone.',
        type: 'warning',
      });
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    await updateGeofence({
      ...editingZone,
      name: editName.trim(),
      type: editType,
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
    Alert.prompt
      ? Alert.prompt(
          'Add Safe Place',
          'Enter place name (e.g. Gym, Library, Office):',
          (name) => {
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
          }
        )
      : showDialog({
          title: 'Add Safe Place',
          message: 'Go to the Map tab and long-press anywhere on the map to place a precision zone with custom diameter!',
          type: 'info',
        });
  };

  const getPlaceIcon = (name: string, color: string) => {
    const n = name.toLowerCase();
    if (n.includes('home') || n.includes('sanctuary')) {
      return (
        <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M3 11 12 4l9 7" />
          <Path d="M5 10v10h14V10" />
        </Svg>
      );
    }
    if (n.includes('school') || n.includes('college') || n.includes('academy')) {
      return (
        <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M3 10 12 5l9 5-9 5z" />
          <Path d="M7 12.5V17c2.5 2 7.5 2 10 0v-4.5" />
        </Svg>
      );
    }
    if (n.includes('gym') || n.includes('soccer') || n.includes('sport') || n.includes('park')) {
      return (
        <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
          <Circle cx={12} cy={12} r={8.5} />
          <Path d="m12 8 3.5 2.5-1.3 4h-4.4l-1.3-4z" />
        </Svg>
      );
    }
    return (
      <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
        <Path d="M12 21s-7-5.5-7-11a7 7 0 1 1 14 0c0 5.5-7 11-7 11z" />
        <Circle cx={12} cy={10} r={2.5} />
      </Svg>
    );
  };

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.title}>Places & Zones</Text>
          <Text style={styles.subtitle}>
            Synced with your live map. Get pinged whenever family arrives or leaves.
          </Text>
        </View>

        {/* Places Card List */}
        <View style={styles.placesList}>
          {geofences.map((zone) => {
            const radius = zone.radius_meters || 150;
            const diameter = radius * 2;
            const color = zone.color || '#2F5FD0';
            const isActive = zone.is_active !== false;

            return (
              <View key={zone.geofence_id} style={styles.placeCard}>
                {/* Left Circular Icon */}
                <View
                  style={[
                    styles.iconCircle,
                    { backgroundColor: `${color}18` },
                  ]}
                >
                  {getPlaceIcon(zone.name, color)}
                </View>

                {/* Middle Title & Area Tag */}
                <View style={styles.infoCol}>
                  <View style={styles.nameRow}>
                    <Text style={styles.placeName}>{zone.name}</Text>
                    <View style={[styles.dotBadge, { backgroundColor: color }]} />
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 }}>
                    {zone.type === 'DANGER' ? (
                      <AlertLineIcon size={12} color="#EF4444" />
                    ) : (
                      <ShieldLineIcon size={12} color="#10B981" />
                    )}
                    <Text style={[styles.typeSubtext, { color: zone.type === 'DANGER' ? '#EF4444' : '#10B981', marginTop: 0 }]}>
                      {zone.type === 'DANGER' ? 'Place to avoid' : 'Place to go to'} · {diameter}m
                    </Text>
                  </View>
                </View>

                {/* Edit Button */}
                <TouchableOpacity
                  style={styles.editBtn}
                  onPress={() => handleOpenEditZone(zone)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  activeOpacity={0.7}
                >
                  <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#475569" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                    <Path d="M12 20h9" />
                    <Path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                  </Svg>
                </TouchableOpacity>

                {/* Right Toggle Pill */}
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

        {/* Tip Banner */}
        <View style={styles.tipCard}>
          <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
            <Circle cx={12} cy={12} r={10} />
            <Path d="M12 16v-4M12 8h.01" />
          </Svg>
          <Text style={styles.tipText}>
            Tip: Long-press anywhere on the map to drop a zone and drag its exact alert diameter live!
          </Text>
        </View>

        {/* Add a Place Button */}
        <TouchableOpacity
          style={styles.addPlaceButton}
          onPress={handleAddPlace}
          activeOpacity={0.88}
        >
          <Svg
            width={24}
            height={24}
            viewBox="0 0 24 24"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth={2.6}
            strokeLinecap="round"
          >
            <Path d="M12 5v14M5 12h14" />
          </Svg>
          <Text style={styles.addPlaceText}>Add a Safe Place</Text>
        </TouchableOpacity>
      </ScrollView>

      {/* Edit Safe Zone Modal */}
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
              {/* Category Selector */}
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Zone Category</Text>
                <View style={styles.typeRow}>
                  <TouchableOpacity
                    style={[
                      styles.typeBtn,
                      editType === 'SAFE' && styles.typeBtnActiveSafe,
                    ]}
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setEditType('SAFE');
                      if (editColor === '#EF4444') setEditColor('#10B981');
                    }}
                  >
                    <Text style={[styles.typeBtnText, editType === 'SAFE' && styles.typeBtnTextActiveSafe]}>
                      🛡️ Safe Area (To go to)
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.typeBtn,
                      editType === 'DANGER' && styles.typeBtnActiveDanger,
                    ]}
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setEditType('DANGER');
                      if (editColor === '#10B981' || editColor === '#2F5FD0') setEditColor('#EF4444');
                    }}
                  >
                    <Text style={[styles.typeBtnText, editType === 'DANGER' && styles.typeBtnTextActiveDanger]}>
                      ⚠️ Danger Area (To avoid)
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Name Input */}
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

              {/* Diameter Picker */}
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

              {/* Color Theme */}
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

              {/* Action Buttons */}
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
    </View>
  );
};

const baseStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F3F7FF',
  },
  scrollContent: {
    paddingTop: 108, // Accommodates floating TopNavBar
    paddingHorizontal: 16,
    paddingBottom: 110, // Accommodates floating BottomNavBar
  },
  header: {
    marginBottom: 20,
    paddingHorizontal: 8,
  },
  title: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 34,
    lineHeight: 38,
    color: '#17203A',
  },
  subtitle: {
    fontFamily: 'Nunito-Bold',
    fontSize: 14.5,
    lineHeight: 20,
    color: '#4A5372',
    marginTop: 6,
  },
  placesList: {
    gap: 12,
  },
  placeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 14,
    minHeight: 84,
    gap: 12,
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
  },
  iconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  infoCol: {
    flex: 1,
    justifyContent: 'center',
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  placeName: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 18,
    lineHeight: 22,
    color: '#17203A',
  },
  dotBadge: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  typeSubtext: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12,
    marginTop: 2,
  },
  typeRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  typeBtn: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  typeBtnActiveSafe: {
    borderColor: '#10B981',
    backgroundColor: '#ECFDF5',
  },
  typeBtnActiveDanger: {
    borderColor: '#EF4444',
    backgroundColor: '#FEF2F2',
  },
  typeBtnText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12,
    color: '#64748B',
  },
  typeBtnTextActiveSafe: {
    color: '#047857',
    fontWeight: '800',
  },
  typeBtnTextActiveDanger: {
    color: '#B91C1C',
    fontWeight: '800',
  },
  editBtn: {
    padding: 8,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  togglePill: {
    width: 48,
    height: 28,
    borderRadius: 14,
    padding: 2.5,
    justifyContent: 'center',
    flexShrink: 0,
  },
  togglePillActive: {
    backgroundColor: '#10B981',
  },
  togglePillInactive: {
    backgroundColor: '#CBD5E1',
  },
  toggleKnob: {
    width: 23,
    height: 23,
    borderRadius: 11.5,
    backgroundColor: '#FFFFFF',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 3,
    elevation: 2,
  },
  toggleKnobActive: {
    alignSelf: 'flex-end',
  },
  toggleKnobInactive: {
    alignSelf: 'flex-start',
  },
  tipCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EBF2FF',
    borderRadius: 16,
    padding: 14,
    gap: 10,
    marginTop: 18,
    borderWidth: 1,
    borderColor: 'rgba(47, 95, 208, 0.15)',
  },
  tipText: {
    flex: 1,
    fontFamily: 'Nunito-Bold',
    fontSize: 12.5,
    lineHeight: 18,
    color: '#1E3A8A',
  },
  addPlaceButton: {
    marginTop: 18,
    backgroundColor: '#2F5FD0',
    borderRadius: 30,
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    shadowColor: '#2F5FD0',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 16,
    elevation: 6,
  },
  addPlaceText: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 18,
    color: '#FFFFFF',
  },

  /* Edit Modal Styles */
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
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 10,
    maxHeight: '80%',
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
    paddingTop: 8,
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
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveZoneBtnText: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 16,
    color: '#FFFFFF',
  },
});
