import React, { useState } from 'react';
import {
  View,
  Text,
  Modal,
  StyleSheet,
  TouchableOpacity,
  Share,
  Platform,
  StatusBar as RNStatusBar,
} from 'react-native';
import Svg, { Path, Circle as SvgCircle, Rect } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { QrCodeSvg } from './QrCodeSvg';
import { useThemedStyles, useAppTheme } from '../theme';

export interface CircleItem {
  id: string;
  name: string;
  memberCount: number;
  description: string;
}

interface CircleSelectorModalProps {
  visible: boolean;
  onClose: () => void;
  currentCircle: string;
  currentCircleId?: string;
  inviteCode?: string;
  circles?: CircleItem[];
  onSelectCircle: (circleId: string, circleName: string) => void;
  onCreateCircle: () => void;
  onJoinCircle: () => void;
}

const DEFAULT_CIRCLES: CircleItem[] = [
  { id: 'SAFE-8921', name: 'Our Family', memberCount: 4, description: 'Primary nest · 4 members, 1 pet' },
  { id: 'c2', name: 'Summer Cabin', memberCount: 3, description: 'Vacation property & boat sensor' },
  { id: 'c3', name: 'Emergency Backup', memberCount: 2, description: 'Extended relatives & neighbors' },
];

export const CircleSelectorModal: React.FC<CircleSelectorModalProps> = ({
  visible,
  onClose,
  currentCircle,
  currentCircleId,
  inviteCode,
  circles,
  onSelectCircle,
  onCreateCircle,
  onJoinCircle,
}) => {
  const styles = useThemedStyles(baseStyles);
  const { isDark: __isDark } = useAppTheme();
  const [showShareView, setShowShareView] = useState(false);
  const displayCircles = circles && circles.length > 0 ? circles : [];
  const activeCode = (inviteCode || currentCircleId || 'OUR-NEST').toUpperCase();
  const qrPayload = `ournest://join?code=${encodeURIComponent(activeCode)}&name=${encodeURIComponent(currentCircle || 'Our Nest')}`;

  const handleClose = () => {
    setShowShareView(false);
    onClose();
  };

  const handleSystemShare = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      await Share.share({
        title: `Join ${currentCircle} on OUR NEST`,
        message: `Join our family nest "${currentCircle}" on OUR NEST!\n\nInvite Code: ${activeCode}\nDeep Link: ${qrPayload}`,
      });
    } catch {}
  };

  return (
    <Modal
      visible={visible}
      transparent={true}
      animationType="fade"
      onRequestClose={handleClose}
    >
      <View style={styles.overlay}>
        <TouchableOpacity
          style={StyleSheet.absoluteFillObject}
          activeOpacity={1}
          onPress={handleClose}
        />
        <View style={styles.cardContainer}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <Text style={styles.title}>{showShareView ? 'Share Nest' : 'Switch Nest'}</Text>
              <Text style={styles.subtitle}>
                {showShareView ? `Scan QR or enter code — any member accepts` : 'Select active family network'}
              </Text>
            </View>
            <TouchableOpacity
              style={styles.closeBtn}
              onPress={() => (showShareView ? setShowShareView(false) : handleClose())}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              activeOpacity={0.7}
            >
              <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#64748B" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
                <Path d={showShareView ? 'M15 18l-6-6 6-6' : 'M18 6L6 18M6 6l12 12'} />
              </Svg>
            </TouchableOpacity>
          </View>

          {showShareView ? (
            <View style={styles.shareBody}>
              <View style={styles.qrFrame}>
                <QrCodeSvg value={qrPayload} size={184} color="#17203A" backgroundColor="#FFFFFF" />
              </View>
              <View style={styles.codeBox}>
                <Text style={styles.codeLabel}>INVITE CODE</Text>
                <Text style={styles.codeValue}>{activeCode}</Text>
              </View>
              <View style={styles.actionsRow}>
                <TouchableOpacity
                  style={styles.actionBtnSecondary}
                  onPress={() => setShowShareView(false)}
                  activeOpacity={0.8}
                >
                  <Text style={styles.actionBtnSecondaryText}>Back</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.actionBtnPrimary}
                  onPress={handleSystemShare}
                  activeOpacity={0.8}
                >
                  <Svg width={17} height={17} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round">
                    <Path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
                    <Path d="M16 6l-4-4-4 4M12 2v13" />
                  </Svg>
                  <Text style={styles.actionBtnPrimaryText}>Share Code</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <>

          {/* Circle List */}
          <View style={styles.list}>
            {displayCircles.map((item) => {
              const isSelected = item.name === currentCircle || item.id === currentCircle;
              return (
                <TouchableOpacity
                  key={item.id}
                  style={[styles.circleRow, isSelected && styles.circleRowSelected]}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    onSelectCircle(item.id, item.name);
                    onClose();
                  }}
                  activeOpacity={0.75}
                >
                  <View style={[styles.circleIcon, isSelected ? styles.circleIconSelected : styles.circleIconDefault]}>
                    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={isSelected ? '#FFFFFF' : '#2F5FD0'} strokeWidth={2.4}>
                      <Path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                      <SvgCircle cx="9" cy="7" r="4" />
                      <Path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                      <Path d="M16 3.13a4 4 0 0 1 0 7.75" />
                    </Svg>
                  </View>

                  <View style={styles.circleInfo}>
                    <View style={styles.nameRow}>
                      <Text style={[styles.circleName, isSelected && styles.circleNameSelected]}>
                        {item.name}
                      </Text>
                      {isSelected && (
                        <View style={styles.activeTag}>
                          <Text style={styles.activeTagText}>Active</Text>
                        </View>
                      )}
                    </View>
                    <Text style={styles.circleDesc}>{item.description}</Text>
                  </View>

                  {isSelected ? (
                    <View style={styles.checkIcon}>
                      <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
                        <Path d="M20 6L9 17l-5-5" />
                      </Svg>
                    </View>
                  ) : (
                    <View style={styles.radioEmpty} />
                  )}
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Share Active Nest Button */}
          <TouchableOpacity
            style={styles.shareNestBtn}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              setShowShareView(true);
            }}
            activeOpacity={0.82}
          >
            <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
              <Rect x="3" y="3" width="7" height="7" rx="1" />
              <Rect x="14" y="3" width="7" height="7" rx="1" />
              <Rect x="3" y="14" width="7" height="7" rx="1" />
              <Path d="M14 14h3v3h-3zM20 14v3M14 20h7M20 20v0" />
            </Svg>
            <Text style={styles.shareNestBtnText}>Share Nest (Code &amp; QR)</Text>
          </TouchableOpacity>

          <View style={styles.divider} />

          {/* Bottom Actions: Join or Create */}
          <View style={styles.actionsRow}>
            <TouchableOpacity
              style={styles.actionBtnSecondary}
              onPress={() => {
                handleClose();
                onJoinCircle();
              }}
              activeOpacity={0.8}
            >
              <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.3}>
                <Path d="M21 2l-2 2m-1.5 6.5l3-3a2.828 2.828 0 1 0-4-4l-3 3" />
                <Path d="M3 7v10a2 2 0 0 0 2 2h14" />
              </Svg>
              <Text style={styles.actionBtnSecondaryText}>Join Nest</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.actionBtnPrimary}
              onPress={() => {
                handleClose();
                onCreateCircle();
              }}
              activeOpacity={0.8}
            >
              <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth={2.5}>
                <Path d="M12 5v14M5 12h14" />
              </Svg>
              <Text style={styles.actionBtnPrimaryText}>Create New</Text>
            </TouchableOpacity>
          </View>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
};

const ANDROID_TOP_OFFSET = RNStatusBar.currentHeight ? RNStatusBar.currentHeight + 58 : 96;

const baseStyles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.48)',
    justifyContent: 'flex-start',
    alignItems: 'center',
    paddingTop: Platform.OS === 'android' ? ANDROID_TOP_OFFSET : 110,
    paddingHorizontal: 16,
  },
  cardContainer: {
    width: '100%',
    maxWidth: 390,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 20,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.22,
    shadowRadius: 28,
    elevation: 16,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  headerLeft: {
    flex: 1,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: '#17203A',
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 12.5,
    color: '#64748B',
    fontWeight: '500',
    marginTop: 2,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  list: {
    gap: 8,
  },
  circleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    padding: 12,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
  },
  circleRowSelected: {
    backgroundColor: '#EFF6FF',
    borderColor: '#2F5FD0',
  },
  circleIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  circleIconDefault: {
    backgroundColor: '#EEF2F6',
  },
  circleIconSelected: {
    backgroundColor: '#2F5FD0',
  },
  circleInfo: {
    flex: 1,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  circleName: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1E293B',
  },
  circleNameSelected: {
    color: '#2F5FD0',
    fontWeight: '800',
  },
  activeTag: {
    backgroundColor: '#DBEAFE',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  activeTagText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#2F5FD0',
  },
  circleDesc: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  checkIcon: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#DBEAFE',
    justifyContent: 'center',
    alignItems: 'center',
  },
  radioEmpty: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: '#CBD5E1',
  },
  divider: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginVertical: 14,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  actionBtnSecondary: {
    flex: 1,
    height: 44,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
  },
  actionBtnSecondaryText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#2F5FD0',
  },
  actionBtnPrimary: {
    flex: 1,
    height: 44,
    borderRadius: 14,
    backgroundColor: '#2F5FD0',
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    shadowColor: '#2F5FD0',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 3,
  },
  actionBtnPrimaryText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  shareNestBtn: {
    marginTop: 12,
    height: 44,
    borderRadius: 14,
    backgroundColor: '#EFF6FF',
    borderWidth: 1.5,
    borderColor: '#BFDBFE',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  shareNestBtnText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#2F5FD0',
  },
  shareBody: {
    alignItems: 'center',
    gap: 14,
    paddingTop: 4,
  },
  qrFrame: {
    padding: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 3,
  },
  codeBox: {
    width: '100%',
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    paddingVertical: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  codeLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#64748B',
    letterSpacing: 1,
  },
  codeValue: {
    fontSize: 22,
    fontWeight: '900',
    color: '#17203A',
    letterSpacing: 3,
    marginTop: 2,
  },
});
