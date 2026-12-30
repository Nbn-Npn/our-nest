import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Dimensions,
  PanResponder,
  Alert,
} from 'react-native';
import Svg, { Path, Circle, Rect } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { GeofenceZone } from '../../types';
import { useAppDialog } from '../components/AppDialog';
import { KeyboardSafeView } from '../components/KeyboardSafeView';
import { ZoneLineIcon, normalizeZoneIconKey } from '../components/LineArtIcons';
import { useThemedStyles, useAppTheme, adaptColorForDark } from '../theme';

interface AddPlaceModalProps {
  visible: boolean;
  location: { latitude: number; longitude: number } | null;
  initialZone?: GeofenceZone | null;
  startInEditMode?: boolean;
  onClose: () => void;
  onSave: (zone: { name: string; radius: number; color: string; lat: number; lng: number; type: 'SAFE' | 'DANGER'; icon?: string }) => void;
  onRadiusChange?: (radiusMeters: number, color?: string) => void;
  onDelete?: (zoneId: string) => void;
}

type SetupStep = 'confirm' | 'name' | 'diameter' | 'edit' | 'success';

export const ZONE_ICONS = [
  { id: 'home', icon: '🏠', label: 'Home' },
  { id: 'school', icon: '🎓', label: 'School' },
  { id: 'work', icon: '💼', label: 'Work' },
  { id: 'gym', icon: '🏋️', label: 'Gym' },
  { id: 'park', icon: '🌳', label: 'Park' },
  { id: 'cafe', icon: '☕', label: 'Cafe' },
  { id: 'hospital', icon: '🏥', label: 'Clinic' },
  { id: 'warning', icon: '⚠️', label: 'Hazard' },
  { id: 'shield', icon: '🛡️', label: 'Safe' },
  { id: 'heart', icon: '❤️', label: 'Family' },
  { id: 'car', icon: '🚗', label: 'Car' },
  { id: 'pin', icon: '📍', label: 'Pin' },
];

const PRESET_NAMES = ['Home', 'School', 'Gym', 'Work', 'Park', "Grandma's", 'Sports Club'];
const ZONE_COLORS = [
  { name: 'Emerald', hex: '#10B981' },
  { name: 'Ocean Blue', hex: '#2F5FD0' },
  { name: 'Warm Amber', hex: '#F59E0B' },
  { name: 'Coral Red', hex: '#EF4444' },
  { name: 'Purple', hex: '#8B5CF6' },
];

export const AddPlaceModal: React.FC<AddPlaceModalProps> = ({
  visible,
  location,
  initialZone,
  startInEditMode,
  onClose,
  onSave,
  onRadiusChange,
  onDelete,
}) => {
  const { showDialog } = useAppDialog();
  const styles = useThemedStyles(baseStyles);
  const { isDark, colors: themeColors } = useAppTheme();
  const [step, setStep] = useState<SetupStep>('confirm');
  const [name, setName] = useState('');
  const [placeType, setPlaceType] = useState<'SAFE' | 'DANGER'>('SAFE');
  const [selectedIcon, setSelectedIcon] = useState('🏠');
  const [diameter, setDiameter] = useState(300); // 300m diameter = 150m radius
  const [selectedColor, setSelectedColor] = useState('#10B981');
  const selectedColorRef = useRef('#10B981');
  selectedColorRef.current = selectedColor;
  const [createdSummary, setCreatedSummary] = useState<{
    name: string;
    diameter: number;
    radius: number;
    color: string;
    type: 'SAFE' | 'DANGER';
    icon?: string;
  } | null>(null);

  useEffect(() => {
    if (visible && (location || initialZone)) {
      if (initialZone) {
        setStep('edit');
        setName(initialZone.name || '');
        setPlaceType(initialZone.type === 'DANGER' ? 'DANGER' : 'SAFE');
        setSelectedIcon(initialZone.icon || (initialZone.type === 'DANGER' ? '⚠️' : '🏠'));
        const rad = initialZone.radius_meters || 150;
        setDiameter(rad * 2);
        const col = initialZone.color || (initialZone.type === 'DANGER' ? '#EF4444' : '#10B981');
        setSelectedColor(col);
        setCreatedSummary(null);
        onRadiusChange?.(rad, col);
      } else if (startInEditMode) {
        setStep('name');
        setName('');
        setPlaceType('SAFE');
        setSelectedIcon('🏠');
        setDiameter(300);
        setSelectedColor('#10B981');
        setCreatedSummary(null);
        onRadiusChange?.(150, '#10B981');
      } else {
        setStep('confirm');
        setName('');
        setPlaceType('SAFE');
        setSelectedIcon('🏠');
        setDiameter(300);
        setSelectedColor('#10B981');
        setCreatedSummary(null);
        onRadiusChange?.(150, '#10B981');
      }
    }
  }, [visible, location, initialZone, startInEditMode]);

  const [trackWidth, setTrackWidth] = useState(280);
  const trackRef = useRef<View>(null);
  const trackPageX = useRef<number>(36);
  const trackWidthRef = useRef<number>(280);

  const measureTrack = () => {
    trackRef.current?.measure((x, y, width, height, pageX) => {
      if (pageX !== undefined && !isNaN(pageX)) trackPageX.current = pageX;
      if (width && width > 0) {
        trackWidthRef.current = width;
        setTrackWidth(width);
      }
    });
  };

  const updateDiameter = (newVal: number) => {
    const clamped = Math.max(50, Math.min(1200, Math.round(newVal)));
    setDiameter(clamped);
    onRadiusChange?.(Math.round(clamped / 2), selectedColorRef.current);
  };

  const updateDiameterFromPageX = (pageXCoord: number) => {
    const width = trackWidthRef.current || trackWidth || 280;
    const relX = pageXCoord - trackPageX.current;
    const ratio = Math.max(0, Math.min(1, relX / width));
    const newDia = Math.round(50 + ratio * (1200 - 50));
    updateDiameter(newDia);
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onStartShouldSetPanResponderCapture: () => true,
      onMoveShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponderCapture: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (evt, gestureState) => {
        measureTrack();
        updateDiameterFromPageX(gestureState.x0);
      },
      onPanResponderMove: (evt, gestureState) => {
        updateDiameterFromPageX(gestureState.moveX);
      },
    })
  ).current;

  const handleConfirmNext = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setStep('name');
  };

  const handleNameNext = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const validName = name.trim() || 'My Safe Zone';
    setName(validName);
    onRadiusChange?.(Math.round(diameter / 2), selectedColor);
    setStep('diameter');
  };

  const effectiveLocation = location || {
    latitude: initialZone?.center?.latitude ?? initialZone?.coordinates?.[0]?.latitude ?? 28.1882,
    longitude: initialZone?.center?.longitude ?? initialZone?.coordinates?.[0]?.longitude ?? 84.0621,
  };

  const handleCreatePlace = () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const placeName = name.trim() || 'My Safe Zone';
    const radius = Math.round(diameter / 2);

    onSave({
      name: placeName,
      radius,
      color: selectedColor,
      lat: effectiveLocation.latitude,
      lng: effectiveLocation.longitude,
      type: placeType,
      icon: selectedIcon,
    });

    setCreatedSummary({
      name: placeName,
      diameter,
      radius,
      color: selectedColor,
      type: placeType,
      icon: selectedIcon,
    });

    setStep('success');
  };

  const handleDone = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onClose();
  };

  if (!visible || (!location && !initialZone)) return null;

  const sliderPercent = ((diameter - 50) / (1200 - 50)) * 100;

  return (
    <KeyboardSafeView style={styles.overlay} pointerEvents="box-none">
      {/* ========================================================== */}
      {/* STEP 1: CONFIRMATION PROMPT ("Ask them if they want to set up a zone at first") */}
      {/* ========================================================== */}
        {step === 'confirm' && (
          <View style={styles.sheetContainer}>
            <View style={styles.dragPill} />
            <TouchableOpacity onPress={onClose} style={styles.closeBtn} activeOpacity={0.7}>
              <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={isDark ? '#F1F5F9' : '#17203A'} strokeWidth={2.4}>
                <Path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" strokeLinejoin="round" />
              </Svg>
            </TouchableOpacity>

            <View style={styles.stepConfirmBody}>
              <View style={styles.confirmIconCircle}>
                <Svg width={32} height={32} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                  <Path d="M12 21s-7-5.5-7-11a7 7 0 1 1 14 0c0 5.5-7 11-7 11z" />
                  <Circle cx={12} cy={10} r={2.5} />
                </Svg>
              </View>

              <Text style={styles.confirmTitle}>Set up a Place / Zone here?</Text>
              <Text style={styles.coordSubtext}>
                Location: {effectiveLocation.latitude.toFixed(4)}, {effectiveLocation.longitude.toFixed(4)}
              </Text>
              <Text style={styles.confirmDescription}>
                Would you like to configure this spot as a family safe zone with arrival and departure alerts?
              </Text>

              <View style={styles.actionRow}>
                <TouchableOpacity style={styles.cancelActionBtn} onPress={onClose} activeOpacity={0.8}>
                  <Text style={styles.cancelActionText}>Cancel</Text>
                </TouchableOpacity>

                <TouchableOpacity style={styles.primaryActionBtn} onPress={handleConfirmNext} activeOpacity={0.85}>
                  <Text style={styles.primaryActionText}>Yes, Set Up Zone →</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        )}

        {/* ========================================================== */}
        {/* STEP 2: NAME THE PLACE ("Window to let them name it")        */}
        {/* ========================================================== */}
        {step === 'name' && (
          <View style={styles.sheetContainer}>
            <View style={styles.dragPill} />
            <TouchableOpacity onPress={onClose} style={styles.closeBtn} activeOpacity={0.7}>
              <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={isDark ? '#F1F5F9' : '#17203A'} strokeWidth={2.4}>
                <Path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" strokeLinejoin="round" />
              </Svg>
            </TouchableOpacity>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.sheetBody}>
              <View style={styles.stepBadge}>
                <Text style={styles.stepBadgeText}>STEP 1 OF 2 · NAME</Text>
              </View>

              <Text style={styles.sheetTitle}>Create Family Place</Text>
              <Text style={styles.sheetSubtitle}>Choose whether this is a place to go to or a place to avoid.</Text>

              {/* Area Type Selector (Safe vs Danger) */}
              <Text style={styles.fieldLabel}>AREA CATEGORY</Text>
              <View style={styles.categoryToggleRow}>
                <TouchableOpacity
                  style={[
                    styles.categoryPill,
                    placeType === 'SAFE' && styles.categoryPillActiveSafe,
                  ]}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    setPlaceType('SAFE');
                    setSelectedColor('#10B981');
                    if (selectedIcon === '⚠️') setSelectedIcon('🏠');
                    onRadiusChange?.(Math.round(diameter / 2), '#10B981');
                  }}
                  activeOpacity={0.8}
                >
                  <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={placeType === 'SAFE' ? '#10B981' : '#64748B'} strokeWidth={2.2}>
                    <Path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                    <Path d="m9 12 2 2 4-4" strokeLinecap="round" strokeLinejoin="round" />
                  </Svg>
                  <View style={{ marginLeft: 6 }}>
                    <Text style={[styles.categoryPillTitle, placeType === 'SAFE' && { color: '#047857' }]}>Safe Area</Text>
                    <Text style={styles.categoryPillSub}>Place to go to (Home, School)</Text>
                  </View>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.categoryPill,
                    placeType === 'DANGER' && styles.categoryPillActiveDanger,
                  ]}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    setPlaceType('DANGER');
                    setSelectedColor('#EF4444');
                    setSelectedIcon('⚠️');
                    onRadiusChange?.(Math.round(diameter / 2), '#EF4444');
                  }}
                  activeOpacity={0.8}
                >
                  <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={placeType === 'DANGER' ? '#EF4444' : '#64748B'} strokeWidth={2.2}>
                    <Path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
                    <Path d="M12 9v4" strokeLinecap="round" />
                    <Path d="M12 17h.01" strokeLinecap="round" />
                  </Svg>
                  <View style={{ marginLeft: 6 }}>
                    <Text style={[styles.categoryPillTitle, placeType === 'DANGER' && { color: '#B91C1C' }]}>Danger Area</Text>
                    <Text style={styles.categoryPillSub}>Place to avoid (Hazards, Alert)</Text>
                  </View>
                </TouchableOpacity>
              </View>

              <Text style={styles.fieldLabel}>PLACE NAME</Text>
              <View style={styles.inputWrapper}>
                <TextInput
                  style={styles.textInput}
                  placeholder="e.g. Home, School, Gym, Grandma's..."
                  placeholderTextColor="#94A3B8"
                  value={name}
                  onChangeText={setName}
                  autoFocus={true}
                  returnKeyType="next"
                  onSubmitEditing={handleNameNext}
                />
                {name.length > 0 && (
                  <TouchableOpacity onPress={() => setName('')} style={styles.clearBtn}>
                    <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="#64748B" strokeWidth={2}>
                      <Path d="M18 6L6 18M6 6l12 12" />
                    </Svg>
                  </TouchableOpacity>
                )}
              </View>

              {/* Suggestions */}
              <View style={styles.presetChipsRow}>
                {PRESET_NAMES.map((p) => {
                  const isSelected = name.toLowerCase() === p.toLowerCase();
                  return (
                    <TouchableOpacity
                      key={p}
                      style={[styles.presetChip, isSelected && styles.presetChipActive]}
                      onPress={() => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                        setName(p);
                        if (p === 'Home') setSelectedIcon('🏠');
                        else if (p === 'School') setSelectedIcon('🎓');
                        else if (p === 'Gym' || p === 'Sports Club') setSelectedIcon('🏋️');
                        else if (p === 'Work') setSelectedIcon('💼');
                        else if (p === 'Park') setSelectedIcon('🌳');
                        else if (p === "Grandma's") setSelectedIcon('❤️');
                      }}
                      activeOpacity={0.75}
                    >
                      <Text style={[styles.presetChipText, isSelected && styles.presetChipTextActive]}>
                        {p}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Icon Picker (Line-Art SVG Icons shown in center of zone on map) */}
              <Text style={styles.fieldLabel}>ZONE ICON (DISPLAYED IN MAP CENTER)</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.iconChipsRow}>
                {ZONE_ICONS.map((item) => {
                  const isSelected = normalizeZoneIconKey(selectedIcon) === item.id;
                  return (
                    <TouchableOpacity
                      key={item.id}
                      style={[styles.iconChip, isSelected && styles.iconChipActive]}
                      onPress={() => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                        setSelectedIcon(item.id);
                      }}
                      activeOpacity={0.75}
                    >
                      <ZoneLineIcon icon={item.id} size={20} color={isSelected ? selectedColor : (isDark ? '#CBD5E1' : '#475569')} />
                      <Text style={[styles.iconChipLabel, isSelected && styles.iconChipLabelActive]}>
                        {item.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              {/* Color Picker */}
              <Text style={styles.fieldLabel}>ZONE COLOR</Text>
              <View style={styles.colorPickerRow}>
                {ZONE_COLORS.map((c) => {
                  const isSelected = selectedColor === c.hex;
                  return (
                    <TouchableOpacity
                      key={c.hex}
                      style={[styles.colorCircle, { backgroundColor: c.hex }, isSelected && styles.colorCircleActive]}
                      onPress={() => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                        setSelectedColor(c.hex);
                        onRadiusChange?.(Math.round(diameter / 2), c.hex);
                      }}
                      activeOpacity={0.8}
                    >
                      {isSelected && (
                        <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth={3}>
                          <Path d="m5 12 5 5L20 7" strokeLinecap="round" strokeLinejoin="round" />
                        </Svg>
                      )}
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Actions */}
              <View style={styles.actionRow}>
                <TouchableOpacity style={styles.cancelActionBtn} onPress={onClose} activeOpacity={0.8}>
                  <Text style={styles.cancelActionText}>Cancel</Text>
                </TouchableOpacity>

                <TouchableOpacity style={styles.primaryActionBtn} onPress={handleNameNext} activeOpacity={0.85}>
                  <Text style={styles.primaryActionText}>Next: Choose Radius →</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        )}

        {/* ========================================================== */}
        {/* STEP 3: SELECT DIAMETER ("Exit window & open new window to select zone diameter") */}
        {/* ========================================================== */}
        {step === 'diameter' && (
          <View style={styles.sheetContainer}>
            <View style={styles.dragPill} />
            <TouchableOpacity onPress={onClose} style={styles.closeBtn} activeOpacity={0.7}>
              <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={isDark ? '#F1F5F9' : '#17203A'} strokeWidth={2.4}>
                <Path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" strokeLinejoin="round" />
              </Svg>
            </TouchableOpacity>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.sheetBody}>
              <View style={styles.stepBadge}>
                <Text style={styles.stepBadgeText}>STEP 2 OF 2 · DIAMETER</Text>
              </View>

              <Text style={styles.sheetTitle}>Set Zone Diameter</Text>
              <Text style={styles.sheetSubtitle}>
                For: <Text style={{ fontFamily: 'Nunito-ExtraBold', color: selectedColor }}>{name || 'My Safe Zone'}</Text>
              </Text>

              {/* Live Diameter Meter Readout */}
              <View style={styles.meterReadoutCard}>
                <View>
                  <Text style={styles.meterTitle}>ZONE DIAMETER</Text>
                  <Text style={styles.meterSub}>Radius alert perimeter: {Math.round(diameter / 2)} m</Text>
                </View>
                <View style={[styles.meterValueBadge, { backgroundColor: `${selectedColor}16`, borderColor: selectedColor }]}>
                  <Text style={[styles.meterValueText, { color: selectedColor }]}>{diameter} m</Text>
                </View>
              </View>

              {/* Interactive Meter Slider (Smooth real-time PanResponder drag) */}
              <View style={styles.sliderContainer}>
                <View
                  ref={trackRef}
                  style={styles.sliderTrackTouchArea}
                  onLayout={measureTrack}
                  {...panResponder.panHandlers}
                >
                  <View style={styles.sliderBackgroundTrack} pointerEvents="none">
                    <View
                      style={[
                        styles.sliderFillTrack,
                        { width: `${sliderPercent}%`, backgroundColor: selectedColor },
                      ]}
                      pointerEvents="none"
                    />
                  </View>
                  <View
                    style={[
                      styles.sliderThumb,
                      { left: `${sliderPercent}%`, borderColor: selectedColor },
                    ]}
                    pointerEvents="none"
                  />
                </View>
              </View>

              {/* Preset Buttons */}
              <View style={styles.presetDiameterRow}>
                <TouchableOpacity
                  style={styles.presetDiaBtn}
                  onPress={() => updateDiameter(diameter - 50)}
                  activeOpacity={0.7}
                >
                  <Text style={styles.presetDiaText}>- 50m</Text>
                </TouchableOpacity>

                {[100, 200, 400, 800].map((d) => (
                  <TouchableOpacity
                    key={d}
                    style={[styles.presetDiaBtn, diameter === d && styles.presetDiaBtnActive]}
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      updateDiameter(d);
                    }}
                    activeOpacity={0.75}
                  >
                    <Text style={[styles.presetDiaText, diameter === d && styles.presetDiaTextActive]}>
                      {d}m
                    </Text>
                  </TouchableOpacity>
                ))}

                <TouchableOpacity
                  style={styles.presetDiaBtn}
                  onPress={() => updateDiameter(diameter + 50)}
                  activeOpacity={0.7}
                >
                  <Text style={styles.presetDiaText}>+ 50m</Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.sliderHint}>
                Drag the meter to adjust the boundary. Live nest on the map previews your zone perimeter in real time.
              </Text>

              {/* Actions */}
              <View style={styles.actionRow}>
                <TouchableOpacity
                  style={styles.cancelActionBtn}
                  onPress={() => setStep('name')}
                  activeOpacity={0.8}
                >
                  <Text style={styles.cancelActionText}>← Back</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.primaryActionBtn, { backgroundColor: selectedColor }]}
                  onPress={handleCreatePlace}
                  activeOpacity={0.85}
                >
                  <Text style={styles.primaryActionText}>Create Place</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        )}

        {/* ========================================================== */}
        {/* STEP: EDIT ZONE ON MAP (Interactive Live Diameter & Icon)  */}
        {/* ========================================================== */}
        {step === 'edit' && (
          <View style={styles.sheetContainer}>
            <View style={styles.dragPill} />
            <TouchableOpacity onPress={onClose} style={styles.closeBtn} activeOpacity={0.7}>
              <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={isDark ? '#F1F5F9' : '#17203A'} strokeWidth={2.4}>
                <Path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" strokeLinejoin="round" />
              </Svg>
            </TouchableOpacity>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.sheetBody}>
              <View style={styles.stepBadge}>
                <Text style={styles.stepBadgeText}>EDIT SAFE ZONE ON MAP</Text>
              </View>

              <Text style={styles.sheetTitle}>Edit Safe Place</Text>
              <Text style={styles.sheetSubtitle}>
                Adjust boundary diameter, icon, and colors live on the map.
              </Text>

              {/* Place Name */}
              <Text style={styles.fieldLabel}>PLACE NAME</Text>
              <View style={styles.inputWrapper}>
                <TextInput
                  style={styles.textInput}
                  placeholder="e.g. Home, School, Gym, Work..."
                  placeholderTextColor="#94A3B8"
                  value={name}
                  onChangeText={setName}
                />
                {name.length > 0 && (
                  <TouchableOpacity onPress={() => setName('')} style={styles.clearBtn}>
                    <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="#64748B" strokeWidth={2}>
                      <Path d="M18 6L6 18M6 6l12 12" />
                    </Svg>
                  </TouchableOpacity>
                )}
              </View>

              {/* Icon Picker (Line-Art SVG Icons shown in center of zone on map) */}
              <Text style={styles.fieldLabel}>ZONE ICON (SHOWN IN MIDDLE OF ZONE ON MAP)</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.iconChipsRow}>
                {ZONE_ICONS.map((item) => {
                  const isSelected = normalizeZoneIconKey(selectedIcon) === item.id;
                  return (
                    <TouchableOpacity
                      key={item.id}
                      style={[styles.iconChip, isSelected && styles.iconChipActive]}
                      onPress={() => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                        setSelectedIcon(item.id);
                      }}
                      activeOpacity={0.75}
                    >
                      <ZoneLineIcon icon={item.id} size={20} color={isSelected ? selectedColor : (isDark ? '#CBD5E1' : '#475569')} />
                      <Text style={[styles.iconChipLabel, isSelected && styles.iconChipLabelActive]}>
                        {item.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              {/* Color Picker */}
              <Text style={styles.fieldLabel}>ZONE COLOR</Text>
              <View style={styles.colorPickerRow}>
                {ZONE_COLORS.map((c) => {
                  const isSelected = selectedColor === c.hex;
                  return (
                    <TouchableOpacity
                      key={c.hex}
                      style={[styles.colorCircle, { backgroundColor: c.hex }, isSelected && styles.colorCircleActive]}
                      onPress={() => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                        setSelectedColor(c.hex);
                        onRadiusChange?.(Math.round(diameter / 2), c.hex);
                      }}
                      activeOpacity={0.8}
                    >
                      {isSelected && (
                        <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth={3}>
                          <Path d="m5 12 5 5L20 7" strokeLinecap="round" strokeLinejoin="round" />
                        </Svg>
                      )}
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Live Diameter Readout */}
              <View style={styles.meterReadoutCard}>
                <View>
                  <Text style={styles.meterTitle}>ZONE DIAMETER</Text>
                  <Text style={styles.meterSub}>Radius alert perimeter: {Math.round(diameter / 2)} m</Text>
                </View>
                <View style={[styles.meterValueBadge, { backgroundColor: `${selectedColor}16`, borderColor: selectedColor }]}>
                  <Text style={[styles.meterValueText, { color: selectedColor }]}>{diameter} m</Text>
                </View>
              </View>

              {/* Live Slider Scrollbar */}
              <View style={styles.sliderContainer}>
                <View
                  ref={trackRef}
                  style={styles.sliderTrackTouchArea}
                  onLayout={measureTrack}
                  {...panResponder.panHandlers}
                >
                  <View style={styles.sliderBackgroundTrack} pointerEvents="none">
                    <View
                      style={[
                        styles.sliderFillTrack,
                        { width: `${sliderPercent}%`, backgroundColor: selectedColor },
                      ]}
                      pointerEvents="none"
                    />
                  </View>
                  <View
                    style={[
                      styles.sliderThumb,
                      { left: `${sliderPercent}%`, borderColor: selectedColor },
                    ]}
                    pointerEvents="none"
                  />
                </View>
              </View>

              {/* Preset Buttons */}
              <View style={styles.presetDiameterRow}>
                <TouchableOpacity
                  style={styles.presetDiaBtn}
                  onPress={() => updateDiameter(diameter - 50)}
                  activeOpacity={0.7}
                >
                  <Text style={styles.presetDiaText}>- 50m</Text>
                </TouchableOpacity>

                {[100, 200, 400, 800].map((d) => (
                  <TouchableOpacity
                    key={d}
                    style={[styles.presetDiaBtn, diameter === d && styles.presetDiaBtnActive]}
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      updateDiameter(d);
                    }}
                    activeOpacity={0.75}
                  >
                    <Text style={[styles.presetDiaText, diameter === d && styles.presetDiaTextActive]}>
                      {d}m
                    </Text>
                  </TouchableOpacity>
                ))}

                <TouchableOpacity
                  style={styles.presetDiaBtn}
                  onPress={() => updateDiameter(diameter + 50)}
                  activeOpacity={0.7}
                >
                  <Text style={styles.presetDiaText}>+ 50m</Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.sliderHint}>
                Drag the scrollbar to adjust the boundary. Live nest on the map previews your zone perimeter in real time.
              </Text>

              {/* Action Buttons */}
              <View style={styles.actionRow}>
                <TouchableOpacity
                  style={styles.cancelActionBtn}
                  onPress={onClose}
                  activeOpacity={0.8}
                >
                  <Text style={styles.cancelActionText}>Cancel</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.primaryActionBtn, { backgroundColor: selectedColor }]}
                  onPress={handleCreatePlace}
                  activeOpacity={0.85}
                >
                  <Text style={styles.primaryActionText}>Save Changes ✓</Text>
                </TouchableOpacity>
              </View>

              {/* Option to Delete Zone */}
              {initialZone && onDelete && (
                <TouchableOpacity
                  style={styles.deleteZoneBtn}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                    showDialog({
                      title: 'Delete Safe Place?',
                      message: `Are you sure you want to delete "${name || initialZone.name}"? Family members will no longer receive alerts or check-ins for this area.`,
                      type: 'danger',
                      buttons: [
                        { text: 'Cancel', style: 'cancel' },
                        {
                          text: 'Delete',
                          style: 'destructive',
                          onPress: () => {
                            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
                            onDelete(initialZone.geofence_id);
                            onClose();
                          },
                        },
                      ],
                    });
                  }}
                  activeOpacity={0.75}
                >
                  <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#EF4444" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                    <Path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6" />
                  </Svg>
                  <Text style={styles.deleteZoneText}>Delete this Zone</Text>
                </TouchableOpacity>
              )}
            </ScrollView>
          </View>
        )}

        {/* ========================================================== */}
        {/* STEP 4: SUCCESS WINDOW ("After zone created successfully window") */}
        {/* ========================================================== */}
        {step === 'success' && createdSummary && (
          <View style={styles.sheetContainer}>
            <View style={styles.dragPill} />
            <TouchableOpacity onPress={handleDone} style={styles.closeBtn} activeOpacity={0.7}>
              <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={isDark ? '#F1F5F9' : '#17203A'} strokeWidth={2.4}>
                <Path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" strokeLinejoin="round" />
              </Svg>
            </TouchableOpacity>

            <View style={styles.stepConfirmBody}>
              <View style={[styles.successIconCircle, { backgroundColor: adaptColorForDark('#ECFDF5', isDark, 'input'), borderColor: '#10B981' }]}>
                <Svg width={36} height={36} viewBox="0 0 24 24" fill="none" stroke="#10B981" strokeWidth={2.8}>
                  <Path d="m5 13 4 4L19 7" strokeLinecap="round" strokeLinejoin="round" />
                </Svg>
              </View>

              <Text style={styles.successTitle}>Zone Created Successfully!</Text>
              <Text style={styles.successSubtitle}>
                Your family's safe zone is now active and synced with the Places list.
              </Text>

              {/* Summary Card */}
              <View style={styles.summaryCard}>
                <View style={styles.summaryRow}>
                  <View style={[styles.summaryDot, { backgroundColor: createdSummary.color }]} />
                  <Text style={styles.summaryPlaceName}>{createdSummary.name}</Text>
                </View>
                <Text style={styles.summaryDiameterText}>
                  {createdSummary.diameter} m diameter ({createdSummary.radius} m radius alert perimeter)
                </Text>
                <View style={styles.summaryCheckRow}>
                  <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="#10B981" strokeWidth={2.5}>
                    <Path d="m5 13 4 4L19 7" strokeLinecap="round" strokeLinejoin="round" />
                  </Svg>
                  <Text style={styles.summaryCheckText}>
                    Arrival & departure alerts active for all members
                  </Text>
                </View>
              </View>

              <TouchableOpacity style={styles.doneBtn} onPress={handleDone} activeOpacity={0.85}>
                <Text style={styles.doneBtnText}>Done · View on Map</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </KeyboardSafeView>
  );
};

const baseStyles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    justifyContent: 'flex-end',
    backgroundColor: 'transparent', // Map is visible and not dimmed!
    zIndex: 90,
  },
  sheetContainer: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    paddingTop: 10,
    paddingHorizontal: 22,
    paddingBottom: 28,
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.16,
    shadowRadius: 18,
    elevation: 20,
    maxHeight: '85%',
    width: '100%',
    maxWidth: 600,
    alignSelf: 'center',
  },
  dragPill: {
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#CBD5E1',
    alignSelf: 'center',
    marginBottom: 6,
  },
  closeBtn: {
    position: 'absolute',
    right: 18,
    top: 14,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  sheetBody: {
    paddingBottom: 10,
    paddingTop: 4,
  },

  /* Stepper Badge */
  stepBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    marginBottom: 6,
  },
  stepBadgeText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 11,
    color: '#2F5FD0',
    letterSpacing: 0.6,
  },

  sheetTitle: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 24,
    color: '#17203A',
    lineHeight: 28,
  },
  sheetSubtitle: {
    fontFamily: 'Nunito-Bold',
    fontSize: 13.5,
    color: '#64748B',
    marginTop: 3,
    marginBottom: 16,
  },
  categoryToggleRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 18,
  },
  categoryPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
  },
  categoryPillActiveSafe: {
    borderColor: '#10B981',
    backgroundColor: '#ECFDF5',
  },
  categoryPillActiveDanger: {
    borderColor: '#EF4444',
    backgroundColor: '#FEF2F2',
  },
  categoryPillTitle: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 13.5,
    color: '#17203A',
  },
  categoryPillSub: {
    fontFamily: 'Nunito-Bold',
    fontSize: 10.5,
    color: '#64748B',
  },

  /* Step 1: Confirm */
  stepConfirmBody: {
    alignItems: 'center',
    paddingVertical: 12,
  },
  confirmIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#EBF2FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  confirmTitle: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 22,
    color: '#17203A',
    textAlign: 'center',
  },
  coordSubtext: {
    fontFamily: 'Nunito-Bold',
    fontSize: 13,
    color: '#2F5FD0',
    marginTop: 4,
  },
  confirmDescription: {
    fontFamily: 'Nunito-Bold',
    fontSize: 14,
    lineHeight: 20,
    color: '#4A5372',
    textAlign: 'center',
    marginHorizontal: 16,
    marginTop: 10,
    marginBottom: 20,
  },

  /* Step 4: Success */
  successIconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  successTitle: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 23,
    color: '#17203A',
    textAlign: 'center',
  },
  successSubtitle: {
    fontFamily: 'Nunito-Bold',
    fontSize: 13.5,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 16,
  },
  summaryCard: {
    width: '100%',
    backgroundColor: '#F8FAFC',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    marginBottom: 20,
    gap: 6,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  summaryDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  summaryPlaceName: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 18,
    color: '#17203A',
  },
  summaryDiameterText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 13.5,
    color: '#2F5FD0',
  },
  summaryCheckRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  summaryCheckText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12.5,
    color: '#0F7F72',
    flex: 1,
  },
  doneBtn: {
    width: '100%',
    height: 52,
    borderRadius: 26,
    backgroundColor: '#10B981',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#10B981',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
    elevation: 5,
  },
  doneBtnText: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 17,
    color: '#FFFFFF',
  },

  /* Field Elements */
  fieldLabel: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 12,
    color: '#64748B',
    letterSpacing: 0.6,
    marginBottom: 6,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    borderRadius: 18,
    paddingHorizontal: 14,
    height: 50,
    marginBottom: 12,
  },
  textInput: {
    flex: 1,
    fontFamily: 'Nunito-Bold',
    fontSize: 16,
    color: '#17203A',
  },
  clearBtn: {
    padding: 6,
  },

  /* Preset Chips */
  presetChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 16,
  },
  presetChip: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  presetChipActive: {
    backgroundColor: '#EBF2FF',
    borderColor: '#2F5FD0',
  },
  presetChipText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 13,
    color: '#475569',
  },
  presetChipTextActive: {
    color: '#2F5FD0',
  },

  /* Zone Icon Picker */
  iconChipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 16,
    paddingVertical: 4,
  },
  iconChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 14,
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    gap: 6,
  },
  iconChipActive: {
    backgroundColor: '#EFF6FF',
    borderColor: '#2F5FD0',
    shadowColor: '#2F5FD0',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 2,
  },
  iconChipEmoji: {
    fontSize: 18,
  },
  iconChipLabel: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12.5,
    color: '#475569',
  },
  iconChipLabelActive: {
    color: '#2F5FD0',
    fontFamily: 'Nunito-ExtraBold',
  },

  /* Color Picker */
  colorPickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 20,
    marginTop: 2,
  },
  colorCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorCircleActive: {
    borderWidth: 3,
    borderColor: '#FFFFFF',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.35,
    shadowRadius: 5,
    elevation: 6,
    transform: [{ scale: 1.15 }],
  },

  /* Meter Readout Card */
  meterReadoutCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    padding: 14,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 16,
  },
  meterTitle: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 12,
    color: '#64748B',
    letterSpacing: 0.6,
  },
  meterSub: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  meterValueBadge: {
    paddingVertical: 5,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1.5,
  },
  meterValueText: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 18,
  },

  /* Slider Track */
  sliderContainer: {
    marginBottom: 14,
    height: 36,
    justifyContent: 'center',
  },
  sliderTrackTouchArea: {
    height: 36,
    justifyContent: 'center',
    position: 'relative',
  },
  sliderBackgroundTrack: {
    height: 8,
    backgroundColor: '#E2E8F0',
    borderRadius: 4,
    overflow: 'hidden',
  },
  sliderFillTrack: {
    height: '100%',
    borderRadius: 4,
  },
  sliderThumb: {
    position: 'absolute',
    top: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 3,
    marginLeft: -12,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 4,
  },

  /* Preset Diameters */
  presetDiameterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 10,
    gap: 6,
  },
  presetDiaBtn: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetDiaBtnActive: {
    backgroundColor: '#EBF2FF',
    borderWidth: 1,
    borderColor: '#2F5FD0',
  },
  presetDiaText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12.5,
    color: '#475569',
  },
  presetDiaTextActive: {
    color: '#2F5FD0',
    fontFamily: 'Nunito-ExtraBold',
  },
  sliderHint: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12,
    color: '#64748B',
    lineHeight: 16,
    marginBottom: 20,
  },

  /* Action Buttons */
  actionRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 6,
  },
  cancelActionBtn: {
    flex: 1,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelActionText: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 16,
    color: '#475569',
  },
  primaryActionBtn: {
    flex: 1.6,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#2F5FD0',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#2F5FD0',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 4,
  },
  primaryActionText: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 16,
    color: '#FFFFFF',
  },
  deleteZoneBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 14,
    paddingVertical: 12,
    borderRadius: 20,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
  },
  deleteZoneText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 14,
    color: '#EF4444',
  },
});
