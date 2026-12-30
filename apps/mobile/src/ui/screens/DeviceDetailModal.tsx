import React from 'react';
import {
  View,
  Text,
  Modal,
  StyleSheet,
  TouchableOpacity,
  TouchableWithoutFeedback,
  ScrollView,
} from 'react-native';
import Svg, { Path, Circle as SvgCircle, Rect } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { ConnectedDevice } from './CircleScreen';
import { useThemedStyles, useAppTheme } from '../theme';

interface DeviceDetailModalProps {
  visible: boolean;
  device: ConnectedDevice | null;
  onClose: () => void;
  onPingDevice: (device: ConnectedDevice) => void;
  onUnpairDevice: (device: ConnectedDevice) => void;
  onRunHealthCheck?: (device: ConnectedDevice) => void;
}

export const DeviceDetailModal: React.FC<DeviceDetailModalProps> = ({
  visible,
  device,
  onClose,
  onPingDevice,
  onUnpairDevice,
  onRunHealthCheck,
}) => {
  const styles = useThemedStyles(baseStyles);
  const { isDark: __isDark } = useAppTheme();
  if (!visible || !device) return null;

  const getDeviceIcon = () => {
    switch (device.type) {
      case 'WATCH':
        return (
          <Svg width={36} height={36} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2}>
            <Rect x="7" y="6" width="10" height="12" rx="3" />
            <Path d="M9 2h6M9 22h6" />
          </Svg>
        );
      case 'OBD':
        return (
          <Svg width={36} height={36} viewBox="0 0 24 24" fill="none" stroke="#F59E0B" strokeWidth={2}>
            <Path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2" />
            <SvgCircle cx="7" cy="17" r="2" />
            <SvgCircle cx="17" cy="17" r="2" />
          </Svg>
        );
      case 'TAG':
      default:
        return (
          <Svg width={36} height={36} viewBox="0 0 24 24" fill="none" stroke="#10B981" strokeWidth={2}>
            <SvgCircle cx="12" cy="12" r="9" />
            <SvgCircle cx="12" cy="12" r="3" />
          </Svg>
        );
    }
  };

  return (
    <Modal
      visible={visible}
      transparent={true}
      animationType="slide"
      statusBarTranslucent={true}
      onRequestClose={onClose}
    >
      <TouchableWithoutFeedback onPress={onClose}>
        <View style={styles.modalOverlay}>
          <TouchableWithoutFeedback>
            <View style={styles.sheetContainer}>
              {/* Drag Handle */}
              <View style={styles.handleBar} />

              {/* Header */}
              <View style={styles.headerRow}>
                <View style={styles.deviceIconCircle}>
                  {getDeviceIcon()}
                </View>
                <View style={styles.deviceTitleCol}>
                  <Text style={styles.deviceName}>{device.name}</Text>
                  <View style={styles.assignedRow}>
                    <Text style={styles.assignedLabel}>Assigned to:</Text>
                    <Text style={styles.assignedMember}>{device.assignedTo}</Text>
                  </View>
                </View>
                <TouchableOpacity
                  style={styles.closeBtn}
                  onPress={onClose}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                >
                  <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#64748B" strokeWidth={2.4}>
                    <Path d="M18 6L6 18M6 6l12 12" />
                  </Svg>
                </TouchableOpacity>
              </View>

              {/* Status Ribbon */}
              <View style={styles.statusRibbon}>
                <View style={styles.statusItem}>
                  <Text style={styles.statusVal}>
                    {device.battery > 0 ? `${device.battery}%` : 'N/A'}
                  </Text>
                  <Text style={styles.statusKey}>Battery</Text>
                </View>
                <View style={styles.ribbonDivider} />
                <View style={styles.statusItem}>
                  <Text style={styles.statusVal}>
                    {device.status === 'ONLINE' ? 'Active' : 'Standby'}
                  </Text>
                  <Text style={styles.statusKey}>Link Status</Text>
                </View>
                <View style={styles.ribbonDivider} />
                <View style={styles.statusItem}>
                  <Text style={styles.statusVal}>
                    {device.type === 'WATCH' ? 'BLE 5.3' : device.type === 'OBD' ? 'CAN-Bus' : 'UWB Tag'}
                  </Text>
                  <Text style={styles.statusKey}>Protocol</Text>
                </View>
              </View>

              {/* Telemetry & Diagnostics Card */}
              <View style={styles.telemetryCard}>
                <Text style={styles.cardHeader}>Hardware Telemetry & Sensor Feeds</Text>

                <View style={styles.telemetryRow}>
                  <Text style={styles.telKey}>Firmware Revision</Text>
                  <Text style={styles.telVal}>v3.4.1 (Latest)</Text>
                </View>
                <View style={styles.telDivider} />

                <View style={styles.telemetryRow}>
                  <Text style={styles.telKey}>Live Health / OBD Status</Text>
                  <Text style={[styles.telVal, { color: '#10B981' }]}>
                    {(device as any).healthSummary || (device.type === 'OBD' ? 'Fuel 74% · 12.6V · 0 DTCs' : '72 bpm · Normal')}
                  </Text>
                </View>
                <View style={styles.telDivider} />

                <View style={styles.telemetryRow}>
                  <Text style={styles.telKey}>Fall & High-G Impact Sensor</Text>
                  <Text style={[styles.telVal, { color: '#2F5FD0' }]}>Armed (100 Hz Buffer)</Text>
                </View>
                <View style={styles.telDivider} />

                <View style={styles.telemetryRow}>
                  <Text style={styles.telKey}>Emergency SOS Audio</Text>
                  <Text style={styles.telVal}>Enabled</Text>
                </View>
              </View>

              {/* Action Buttons */}
              {onRunHealthCheck && (
                <TouchableOpacity
                  style={[styles.pingBtn, { backgroundColor: '#059669', marginBottom: 10, flex: 0 }]}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                    onRunHealthCheck(device);
                  }}
                  activeOpacity={0.85}
                >
                  <Text style={styles.pingBtnText}>
                    {device.type === 'OBD' ? '🔧 Run OBD-II Health Scan' : '🩺 Run Wearable Fall/Health Check'}
                  </Text>
                </TouchableOpacity>
              )}
              <View style={styles.actionsRow}>
                <TouchableOpacity
                  style={styles.pingBtn}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                    onPingDevice(device);
                  }}
                  activeOpacity={0.8}
                >
                  <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth={2.4}>
                    <Path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                    <Path d="M13.73 21a2 2 0 0 1-3.46 0" />
                  </Svg>
                  <Text style={styles.pingBtnText}>Play Loud Sound</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.unpairBtn}
                  onPress={() => {
                    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
                    onUnpairDevice(device);
                  }}
                  activeOpacity={0.8}
                >
                  <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#EF4444" strokeWidth={2.4}>
                    <Path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                  </Svg>
                  <Text style={styles.unpairBtnText}>Unpair</Text>
                </TouchableOpacity>
              </View>
            </View>
          </TouchableWithoutFeedback>
        </View>
      </TouchableWithoutFeedback>
    </Modal>
  );
};

const baseStyles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 12,
    paddingHorizontal: 20,
    paddingBottom: 36,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.15,
    shadowRadius: 20,
    elevation: 16,
  },
  handleBar: {
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#CBD5E1',
    alignSelf: 'center',
    marginBottom: 16,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  deviceIconCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
  },
  deviceTitleCol: {
    flex: 1,
  },
  deviceName: {
    fontSize: 17,
    fontWeight: '800',
    color: '#17203A',
  },
  assignedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 3,
  },
  assignedLabel: {
    fontSize: 12.5,
    color: '#64748B',
  },
  assignedMember: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#2F5FD0',
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  statusRibbon: {
    flexDirection: 'row',
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  statusItem: {
    flex: 1,
    alignItems: 'center',
  },
  statusVal: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#17203A',
  },
  statusKey: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#64748B',
    marginTop: 2,
  },
  ribbonDivider: {
    width: 1,
    height: 24,
    backgroundColor: '#E2E8F0',
    alignSelf: 'center',
  },
  telemetryCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    padding: 16,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cardHeader: {
    fontSize: 13,
    fontWeight: '800',
    color: '#475569',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 12,
  },
  telemetryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 4,
  },
  telKey: {
    fontSize: 13,
    color: '#64748B',
    fontWeight: '500',
  },
  telVal: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1E293B',
  },
  telDivider: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginVertical: 8,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 12,
  },
  pingBtn: {
    flex: 2,
    height: 48,
    borderRadius: 14,
    backgroundColor: '#2F5FD0',
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    shadowColor: '#2F5FD0',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 3,
  },
  pingBtnText: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  unpairBtn: {
    flex: 1,
    height: 48,
    borderRadius: 14,
    backgroundColor: '#FEE2E2',
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
  },
  unpairBtnText: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#DC2626',
  },
});
