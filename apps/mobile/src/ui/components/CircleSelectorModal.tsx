import React from 'react';
import {
  View,
  Text,
  Modal,
  StyleSheet,
  TouchableOpacity,
  TouchableWithoutFeedback,
  Platform,
  StatusBar as RNStatusBar,
} from 'react-native';
import Svg, { Path, Circle as SvgCircle } from 'react-native-svg';
import * as Haptics from 'expo-haptics';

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
  circles?: CircleItem[];
  onSelectCircle: (circleId: string, circleName: string) => void;
  onCreateCircle: () => void;
  onJoinCircle: () => void;
}

const DEFAULT_CIRCLES: CircleItem[] = [
  { id: 'SAFE-8921', name: 'Our Family', memberCount: 4, description: 'Primary circle · 4 members, 1 pet' },
  { id: 'c2', name: 'Summer Cabin', memberCount: 3, description: 'Vacation property & boat sensor' },
  { id: 'c3', name: 'Emergency Backup', memberCount: 2, description: 'Extended relatives & neighbors' },
];

export const CircleSelectorModal: React.FC<CircleSelectorModalProps> = ({
  visible,
  onClose,
  currentCircle,
  circles,
  onSelectCircle,
  onCreateCircle,
  onJoinCircle,
}) => {
  const displayCircles = circles && circles.length > 0 ? circles : DEFAULT_CIRCLES;

  return (
    <Modal
      visible={visible}
      transparent={true}
      animationType="fade"
      statusBarTranslucent={true}
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <TouchableOpacity
          style={StyleSheet.absoluteFillObject}
          activeOpacity={1}
          onPress={onClose}
        />
        <View style={styles.cardContainer}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <Text style={styles.title}>Switch Circle</Text>
              <Text style={styles.subtitle}>Select active family network</Text>
            </View>
            <TouchableOpacity
              style={styles.closeBtn}
              onPress={onClose}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              activeOpacity={0.7}
            >
              <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#64748B" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
                <Path d="M18 6L6 18M6 6l12 12" />
              </Svg>
            </TouchableOpacity>
          </View>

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

          <View style={styles.divider} />

          {/* Bottom Actions: Join or Create */}
          <View style={styles.actionsRow}>
            <TouchableOpacity
              style={styles.actionBtnSecondary}
              onPress={() => {
                onClose();
                onJoinCircle();
              }}
              activeOpacity={0.8}
            >
              <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.3}>
                <Path d="M21 2l-2 2m-1.5 6.5l3-3a2.828 2.828 0 1 0-4-4l-3 3" />
                <Path d="M3 7v10a2 2 0 0 0 2 2h14" />
              </Svg>
              <Text style={styles.actionBtnSecondaryText}>Join Circle</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.actionBtnPrimary}
              onPress={() => {
                onClose();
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
        </View>
      </View>
    </Modal>
  );
};

const ANDROID_TOP_OFFSET = RNStatusBar.currentHeight ? RNStatusBar.currentHeight + 58 : 96;

const styles = StyleSheet.create({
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
});
