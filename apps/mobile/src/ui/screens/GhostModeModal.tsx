import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  Dimensions,
} from 'react-native';
import Svg, { Path, Circle } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { GhostModeSettings } from '../../context/GuardianContext';
import { ModalScrollView, useModalScrollFix } from '../components/ModalScrollView';
import { useThemedStyles, useAppTheme } from '../theme';

interface GhostModeModalProps {
  visible: boolean;
  currentSettings: GhostModeSettings;
  onClose: () => void;
  onSave: (settings: GhostModeSettings) => void;
}

const DURATION_OPTIONS: { label: string; value: GhostModeSettings['duration'] }[] = [
  { label: '2 Hours', value: '2h' },
  { label: '8 Hours', value: '8h' },
  { label: 'Until Tomorrow', value: 'tomorrow' },
  { label: 'Until Turned Off', value: 'always' },
];

const PRESET_DIAMETERS = [
  { label: '500m', desc: 'Neighborhood', value: 500 },
  { label: '1 km', desc: 'Suburban', value: 1000 },
  { label: '2 km', desc: 'City Zone', value: 2000 },
  { label: '5 km', desc: 'Broad Area', value: 5000 },
];

export const GhostModeModal: React.FC<GhostModeModalProps> = ({
  visible,
  currentSettings,
  onClose,
  onSave,
}) => {
  const styles = useThemedStyles(baseStyles);
  const { isDark: __isDark } = useAppTheme();
  const { modalShowTick, handleModalShow } = useModalScrollFix(visible);
  const [enabled, setEnabled] = useState(currentSettings.enabled);
  const [privacyMode, setPrivacyMode] = useState<'exact' | 'zone_only' | 'fuzzy'>(
    currentSettings.enabled ? (currentSettings.mode || 'fuzzy') : 'exact'
  );
  const [duration, setDuration] = useState<GhostModeSettings['duration']>(currentSettings.duration);
  const [diameter, setDiameter] = useState(currentSettings.diameterMeters || 1000);

  useEffect(() => {
    if (visible) {
      setEnabled(currentSettings.enabled);
      setPrivacyMode(currentSettings.enabled ? (currentSettings.mode || 'fuzzy') : 'exact');
      setDuration(currentSettings.duration);
      setDiameter(currentSettings.diameterMeters || 1000);
    }
  }, [visible, currentSettings]);

  if (!visible) return null;

  const handleToggle = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setEnabled(!enabled);
  };

  const updateDiameter = (newVal: number) => {
    const clamped = Math.max(500, Math.min(5000, Math.round(newVal)));
    setDiameter(clamped);
  };

  const handleSliderTouch = (evt: any) => {
    const { locationX } = evt.nativeEvent;
    const ratio = Math.max(0, Math.min(1, locationX / 280));
    const newDia = 500 + ratio * (5000 - 500);
    updateDiameter(newDia);
  };

  const handleSave = () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    onSave({
      enabled: privacyMode !== 'exact' ? true : enabled,
      mode: privacyMode === 'exact' && enabled ? 'fuzzy' : privacyMode,
      duration,
      diameterMeters: diameter,
    });
    onClose();
  };

  const sliderPercent = ((diameter - 500) / (5000 - 500)) * 100;
  const radiusKm = (diameter / 2 / 1000).toFixed(1);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} onShow={handleModalShow}>
      <View style={styles.overlay} pointerEvents="box-none">
        <View style={styles.sheetContainer}>
          <View style={styles.dragPill} />
          <TouchableOpacity onPress={onClose} style={styles.closeBtn} activeOpacity={0.7}>
            <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={__isDark ? '#F1F5F9' : '#17203A'} strokeWidth={2.4}>
              <Path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" strokeLinejoin="round" />
            </Svg>
          </TouchableOpacity>

          <ModalScrollView refreshTrigger={modalShowTick}
            showsVerticalScrollIndicator={false}
            nestedScrollEnabled={true}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.sheetBody}
          >
            {/* Top Ghost Icon & Title */}
            <View style={styles.headerRow}>
              <View style={styles.ghostIconCircle}>
                <Svg width={28} height={28} viewBox="0 0 24 24" fill="none" stroke="#7A4CC2" strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round">
                  <Path d="M12 2a7 7 0 0 0-7 7v11l2.5-2 2.5 2 2-2 2 2 2.5-2L19 20V9a7 7 0 0 0-7-7z" />
                  <Circle cx="9.5" cy="10.5" r="1" fill="#7A4CC2" stroke="none" />
                  <Circle cx="14.5" cy="10.5" r="1" fill="#7A4CC2" stroke="none" />
                </Svg>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.title}>Ghost Mode</Text>
                <Text style={styles.subtitle}>
                  Hide your exact pinpoint and share an approximate vague region.
                </Text>
              </View>
            </View>

            {/* Enable/Disable Card Toggle */}
            <TouchableOpacity
              style={[styles.toggleCard, enabled && styles.toggleCardActive]}
              onPress={handleToggle}
              activeOpacity={0.85}
            >
              <View style={{ flex: 1 }}>
                <Text style={[styles.toggleCardTitle, enabled && styles.toggleCardTitleActive]}>
                  {enabled ? 'Ghost Mode is Active' : 'Ghost Mode is Off'}
                </Text>
                <Text style={styles.toggleCardSub}>
                  {enabled
                    ? `Sharing a vague ~${(diameter / 1000).toFixed(1)}km area with family`
                    : 'Exact live pinpoint GPS is visible to nest members'}
                </Text>
              </View>

              <View style={[styles.togglePill, enabled ? styles.togglePillOn : styles.togglePillOff]}>
                <View style={[styles.toggleKnob, enabled ? styles.toggleKnobOn : styles.toggleKnobOff]} />
              </View>
            </TouchableOpacity>

            {/* SECTION 0: PRIVACY MODE (EXACT / ZONE-ONLY / FUZZY) */}
            <Text style={styles.sectionHeader}>PRIVACY MODE</Text>
            <View style={{ flexDirection: 'row', gap: 6, marginBottom: 14 }}>
              {([
                { key: 'exact' as const, label: 'Exact' },
                { key: 'zone_only' as const, label: 'Zone-Only' },
                { key: 'fuzzy' as const, label: 'Fuzzy' },
              ]).map((m) => {
                const active = privacyMode === m.key;
                const stroke = active ? '#FFFFFF' : '#4A5372';
                return (
                  <TouchableOpacity
                    key={m.key}
                    style={[styles.periodChip, active && styles.periodChipActive, { flex: 1, alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: 5 }]}
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setPrivacyMode(m.key);
                      setEnabled(m.key !== 'exact');
                    }}
                  >
                    {m.key === 'exact' && (
                      <Svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                        <Path d="M12 21s-7-5.5-7-11a7 7 0 1 1 14 0c0 5.5-7 11-7 11z" />
                        <Circle cx="12" cy="10" r="2.5" />
                      </Svg>
                    )}
                    {m.key === 'zone_only' && (
                      <Svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                        <Path d="M3 11 12 4l9 7" />
                        <Path d="M5 10v10h14V10" />
                      </Svg>
                    )}
                    {m.key === 'fuzzy' && (
                      <Svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                        <Path d="M12 2a7 7 0 0 0-7 7v11l2.5-2 2.5 2 2-2 2 2 2.5-2L19 20V9a7 7 0 0 0-7-7z" />
                        <Circle cx="9.5" cy="10.5" r="0.9" fill={stroke} stroke="none" />
                        <Circle cx="14.5" cy="10.5" r="0.9" fill={stroke} stroke="none" />
                      </Svg>
                    )}
                    <Text style={[styles.periodChipText, active && styles.periodChipTextActive]}>
                      {m.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* SECTION 1: TIME PERIOD */}
            <Text style={styles.sectionHeader}>1. SELECT TIME PERIOD</Text>
            <View style={styles.periodRow}>
              {DURATION_OPTIONS.map((opt) => {
                const isSelected = duration === opt.value;
                return (
                  <TouchableOpacity
                    key={opt.value}
                    style={[styles.periodChip, isSelected && styles.periodChipActive]}
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setDuration(opt.value);
                      if (!enabled) setEnabled(true);
                    }}
                    activeOpacity={0.75}
                  >
                    <Text style={[styles.periodChipText, isSelected && styles.periodChipTextActive]}>
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* SECTION 2: VAGUE REGION DIAMETER METER */}
            <Text style={[styles.sectionHeader, { marginTop: 18 }]}>2. VAGUE REGION DIAMETER</Text>
            <View style={styles.meterCard}>
              <View style={styles.meterTextCol}>
                <Text style={styles.meterValueText}>
                  {diameter >= 1000 ? `${(diameter / 1000).toFixed(1)} km` : `${diameter} m`} Diameter
                </Text>
                <Text style={styles.meterDescText}>
                  Family sees you anywhere within a ~{radiusKm}km radius zone.
                </Text>
              </View>
              <View style={styles.fuzzyPreviewBadge}>
                <Text style={styles.fuzzyPreviewText}>~{radiusKm}km fuzzy</Text>
              </View>
            </View>

            {/* Interactive Slider */}
            <View style={styles.sliderContainer}>
              <TouchableOpacity
                activeOpacity={1}
                onPress={handleSliderTouch}
                style={styles.sliderTrackTouchArea}
              >
                <View style={styles.sliderBackgroundTrack}>
                  <View
                    style={[
                      styles.sliderFillTrack,
                      { width: `${sliderPercent}%`, backgroundColor: '#7A4CC2' },
                    ]}
                  />
                </View>
                <View
                  style={[
                    styles.sliderThumb,
                    { left: `${sliderPercent}%`, borderColor: '#7A4CC2' },
                  ]}
                />
              </TouchableOpacity>
            </View>

            {/* Preset Diameter Buttons */}
            <View style={styles.presetGrid}>
              {PRESET_DIAMETERS.map((p) => {
                const isSelected = diameter === p.value;
                return (
                  <TouchableOpacity
                    key={p.value}
                    style={[styles.presetCard, isSelected && styles.presetCardActive]}
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      updateDiameter(p.value);
                      if (!enabled) setEnabled(true);
                    }}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.presetLabel, isSelected && styles.presetLabelActive]}>
                      {p.label}
                    </Text>
                    <Text style={styles.presetDesc}>{p.desc}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Action Buttons */}
            <View style={styles.actionRow}>
              {enabled && (
                <TouchableOpacity
                  style={styles.disableBtn}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    setEnabled(false);
                    onSave({
                      enabled: false,
                      duration,
                      diameterMeters: diameter,
                    });
                    onClose();
                  }}
                  activeOpacity={0.8}
                >
                  <Text style={styles.disableBtnText}>Turn Off</Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={[
                  styles.saveBtn,
                  { backgroundColor: enabled ? '#7A4CC2' : '#2F5FD0' },
                ]}
                onPress={handleSave}
                activeOpacity={0.85}
              >
                <Text style={styles.saveBtnText}>
                  {enabled ? 'Activate Ghost Mode' : 'Save Settings'}
                </Text>
              </TouchableOpacity>
            </View>
          </ModalScrollView>
        </View>
      </View>
    </Modal>
  );
};

const baseStyles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(23, 32, 58, 0.45)',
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
    maxHeight: '88%',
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
    paddingBottom: 16,
    paddingTop: 4,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 16,
  },
  ghostIconCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: '#F3E8FF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#D8B4FE',
  },
  title: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 23,
    color: '#17203A',
  },
  subtitle: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12.5,
    color: '#64748B',
    marginTop: 2,
    lineHeight: 17,
  },

  /* Toggle Card */
  toggleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 20,
    padding: 15,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    marginBottom: 16,
  },
  toggleCardActive: {
    backgroundColor: '#FAF5FF',
    borderColor: '#D8B4FE',
  },
  toggleCardTitle: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 16,
    color: '#17203A',
  },
  toggleCardTitleActive: {
    color: '#6B21A8',
  },
  toggleCardSub: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  togglePill: {
    width: 50,
    height: 30,
    borderRadius: 15,
    padding: 3,
    justifyContent: 'center',
  },
  togglePillOn: {
    backgroundColor: '#7A4CC2',
  },
  togglePillOff: {
    backgroundColor: '#CBD5E1',
  },
  toggleKnob: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 3,
    elevation: 2,
  },
  toggleKnobOn: {
    alignSelf: 'flex-end',
  },
  toggleKnobOff: {
    alignSelf: 'flex-start',
  },

  /* Section Header */
  sectionHeader: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 12,
    color: '#64748B',
    letterSpacing: 0.6,
    marginBottom: 8,
  },
  periodRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 4,
  },
  periodChip: {
    paddingVertical: 7,
    paddingHorizontal: 13,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  periodChipActive: {
    backgroundColor: '#F3E8FF',
    borderColor: '#7A4CC2',
  },
  periodChipText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 13,
    color: '#475569',
  },
  periodChipTextActive: {
    color: '#6B21A8',
    fontFamily: 'Nunito-ExtraBold',
  },

  /* Meter Card */
  meterCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    padding: 14,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 12,
  },
  meterTextCol: {
    flex: 1,
  },
  meterValueText: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 18,
    color: '#7A4CC2',
  },
  meterDescText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  fuzzyPreviewBadge: {
    backgroundColor: '#F3E8FF',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#D8B4FE',
  },
  fuzzyPreviewText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 12,
    color: '#6B21A8',
  },

  /* Slider */
  sliderContainer: {
    marginBottom: 12,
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

  /* Preset Grid */
  presetGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 6,
    marginBottom: 20,
  },
  presetCard: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  presetCardActive: {
    backgroundColor: '#F3E8FF',
    borderColor: '#7A4CC2',
  },
  presetLabel: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 14,
    color: '#475569',
  },
  presetLabelActive: {
    color: '#6B21A8',
  },
  presetDesc: {
    fontFamily: 'Nunito-Bold',
    fontSize: 10.5,
    color: '#64748B',
    marginTop: 1,
  },

  /* Action Buttons */
  actionRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  disableBtn: {
    flex: 1,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  disableBtnText: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 16,
    color: '#64748B',
  },
  saveBtn: {
    flex: 2,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#7A4CC2',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  saveBtnText: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 16,
    color: '#FFFFFF',
  },
});
