import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Platform,
  StatusBar,
  Image,
  Share,
} from 'react-native';
import Svg, { Path, Circle } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { CircleMember, GeofenceZone, getFamilyRoleTitle } from '../../../types';
import { useAppDialog } from '../../components/AppDialog';
import { useGuardian } from '../../../context/GuardianContext';
import { ModalScrollView, useModalScrollFix } from '../../components/ModalScrollView';
import { ZoneLineIcon } from '../../components/LineArtIcons';
import { useThemedStyles, useAppTheme, adaptColorForDark } from '../../theme';

export interface ConnectedDeviceItem {
  id: string;
  name: string;
  type: 'WATCH' | 'TAG' | 'OBD' | 'TRACKER';
  assignedTo: string;
  battery: number;
  status: 'ONLINE' | 'STANDBY';
  lastSync: string;
}

/* ============================================================================
 * 1. PEOPLE (FAMILY MEMBERS) MODAL
 * ==========================================================================*/
export const CirclePeopleModal: React.FC<{
  visible: boolean;
  selfMember: CircleMember;
  selfAvatarUrl?: string;
  selfInitial: string;
  selfColor: string;
  selfRole: string;
  peopleMembers: CircleMember[];
  onClose: () => void;
  onSelectMember: (m: CircleMember) => void;
  onStartAudio: (userId: string, name: string) => void;
  onVoiceOverride: (userId: string, name: string) => void;
}> = ({
  visible,
  selfMember,
  selfAvatarUrl,
  selfInitial,
  selfColor,
  selfRole,
  peopleMembers,
  onClose,
  onSelectMember,
  onStartAudio,
  onVoiceOverride,
}) => {
  const styles = useThemedStyles(baseStyles);
  const { isDark: __isDark } = useAppTheme();
  const { modalShowTick, handleModalShow } = useModalScrollFix(visible);
  const { showDialog } = useAppDialog();
  const { activeInviteCode, joinRequests, respondToJoinRequest } = useGuardian();
  const [busyReqId, setBusyReqId] = useState<string | null>(null);
  if (!visible) return null;

  const codeToShare = activeInviteCode || '';

  const handleJoinDecision = async (requesterId: string, name: string, decision: 'APPROVE' | 'DECLINE') => {
    setBusyReqId(requesterId);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      const res = await respondToJoinRequest(requesterId, decision);
      if (res.alreadyDecided) {
        showDialog({
          title: 'Already Handled',
          message: `${res.decidedByName || 'Another member'} already ${res.status === 'APPROVED' ? 'accepted' : 'declined'} ${name}.`,
          type: 'info',
        });
      } else {
        showDialog({
          title: decision === 'APPROVE' ? 'Member Accepted' : 'Request Declined',
          message:
            decision === 'APPROVE'
              ? `${name} has joined your Nest!`
              : `Declined ${name}'s request to join.`,
          type: decision === 'APPROVE' ? 'success' : 'info',
        });
      }
    } catch (err: any) {
      showDialog({
        title: 'Could Not Respond',
        message: err?.message || 'Please check your connection and try again.',
        type: 'danger',
      });
    } finally {
      setBusyReqId(null);
    }
  };

  const handleInvite = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      await Share.share({
        title: 'Join Our Family Nest',
        message: `Join our OUR NEST family circle! Invite code: ${codeToShare} · https://ournest.app/join`,
      });
    } catch {}
  };

  return (
    <Modal visible={visible} animationType="slide" statusBarTranslucent={true} onRequestClose={onClose} onShow={handleModalShow}>
      <View style={styles.container}>
        <StatusBar barStyle={__isDark ? "light-content" : "dark-content"} backgroundColor={__isDark ? "#131C31" : "#FFFFFF"} />
        <View style={styles.header}>
          <TouchableOpacity style={styles.iconCircleBtn} onPress={onClose}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={__isDark ? '#F1F5F9' : '#17203A'} strokeWidth={2.4}>
              <Path d="M18 6L6 18M6 6l12 12" />
            </Svg>
          </TouchableOpacity>
          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>Family Members</Text>
            <Text style={styles.headerSub}>{peopleMembers.length + 1} people in circle</Text>
          </View>
          <TouchableOpacity style={[styles.iconCircleBtn, { backgroundColor: adaptColorForDark('#EFF6FF', __isDark, 'input') }]} onPress={handleInvite}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.5}>
              <Path d="M12 5v14M5 12h14" />
            </Svg>
          </TouchableOpacity>
        </View>

        <ModalScrollView refreshTrigger={modalShowTick} style={styles.body}  nestedScrollEnabled={true} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 64, gap: 10 }}>
          {/* Pending Join Requests */}
          {joinRequests.length > 0 && (
            <View style={{ backgroundColor: '#EFF6FF', borderRadius: 18, padding: 14, gap: 10, borderWidth: 1.5, borderColor: '#BFDBFE' }}>
              <Text style={{ fontFamily: 'Fredoka-SemiBold', fontSize: 15, color: '#1E3A8A' }}>
                Join Requests ({joinRequests.length})
              </Text>
              {joinRequests.map((req) => (
                <View key={req.id} style={{ backgroundColor: '#FFFFFF', borderRadius: 14, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: req.avatarColor || '#2F5FD0', alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ color: '#FFFFFF', fontFamily: 'Fredoka-Bold', fontSize: 15 }}>
                      {req.avatarInitial || 'M'}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: 'Fredoka-SemiBold', fontSize: 14.5, color: '#17203A' }}>{req.requesterName}</Text>
                    <Text style={{ fontFamily: 'Nunito-Bold', fontSize: 11.5, color: '#64748B' }}>{req.requesterRole} wants to join</Text>
                  </View>
                  <TouchableOpacity
                    disabled={busyReqId === req.requesterId}
                    style={{ backgroundColor: '#FEE2E2', paddingHorizontal: 10, paddingVertical: 7, borderRadius: 10 }}
                    onPress={() => handleJoinDecision(req.requesterId, req.requesterName, 'DECLINE')}
                  >
                    <Text style={{ fontFamily: 'Nunito-ExtraBold', fontSize: 11.5, color: '#DC2626' }}>Decline</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    disabled={busyReqId === req.requesterId}
                    style={{ backgroundColor: '#059669', paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10 }}
                    onPress={() => handleJoinDecision(req.requesterId, req.requesterName, 'APPROVE')}
                  >
                    <Text style={{ fontFamily: 'Nunito-ExtraBold', fontSize: 11.5, color: '#FFFFFF' }}>Accept</Text>
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          )}
          {/* Self Card */}
          <TouchableOpacity
            style={styles.itemCard}
            onPress={() => {
              onClose();
              onSelectMember(selfMember);
            }}
            activeOpacity={0.8}
          >
            <View style={[styles.avatar, { backgroundColor: selfColor, overflow: 'hidden' }]}>
              {selfAvatarUrl ? (
                <Image source={{ uri: selfAvatarUrl }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
              ) : (
                <Text style={styles.avatarText}>{selfInitial}</Text>
              )}
            </View>
            <View style={{ flex: 1 }}>
              <View style={styles.titleRow}>
                <Text style={styles.rowTitle}>YOU</Text>
                <View style={styles.rolePill}>
                  <Text style={styles.rolePillText}>{selfRole || 'Mom'}</Text>
                </View>
              </View>
              <Text style={styles.rowSub}>Here · Live GPS Active</Text>
            </View>
            <View style={styles.onlinePill}>
              <View style={styles.onlineDot} />
              <Text style={styles.onlineText}>ONLINE</Text>
            </View>
          </TouchableOpacity>

          {/* Other Members */}
          {peopleMembers.map((m) => {
            const batt = m.last_location?.battery_percentage ?? 88;
            const roleStr = String(m.role || '').toLowerCase();
            const isKid =
              roleStr.includes('son') ||
              roleStr.includes('daughter') ||
              roleStr.includes('child') ||
              roleStr.includes('teen') ||
              m.name.toLowerCase() === 'maya';

            return (
              <TouchableOpacity
                key={m.user_id}
                style={styles.itemCard}
                onPress={() => {
                  onClose();
                  onSelectMember(m);
                }}
                activeOpacity={0.8}
              >
                <View style={[styles.avatar, { backgroundColor: m.color || '#2F5FD0', overflow: 'hidden' }]}>
                  {m.avatar_url ? (
                    <Image source={{ uri: m.avatar_url }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                  ) : (
                    <Text style={styles.avatarText}>{m.avatar_initial || m.name[0]}</Text>
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <View style={styles.titleRow}>
                    <Text style={styles.rowTitle}>{m.name}</Text>
                    <View style={styles.rolePill}>
                      <Text style={styles.rolePillText}>{getFamilyRoleTitle(m.role)}</Text>
                    </View>
                  </View>
                  <Text style={styles.rowSub} numberOfLines={1}>
                    {m.status_text || m.location_name || 'Active'} · {batt}% battery
                  </Text>
                </View>
                {isKid ? (
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    <TouchableOpacity
                      style={[styles.microBtn, { backgroundColor: adaptColorForDark('#EFF6FF', __isDark, 'input') }]}
                      onPress={() => onStartAudio(m.user_id, m.name)}
                    >
                      <Svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round"><Path d="M3 18v-6a9 9 0 0 1 18 0v6" /><Path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z" /></Svg>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.microBtn, { backgroundColor: adaptColorForDark('#FEF3C7', __isDark, 'input') }]}
                      onPress={() => onVoiceOverride(m.user_id, m.name)}
                    >
                      <Svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="#D97706" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round"><Path d="M11 5L6 9H2v6h4l5 4V5zM15.54 8.46a5 5 0 0 1 0 7.07" /></Svg>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <View style={styles.onlinePill}>
                    <View style={styles.onlineDot} />
                    <Text style={styles.onlineText}>ONLINE</Text>
                  </View>
                )}
              </TouchableOpacity>
            );
          })}
        </ModalScrollView>
      </View>
    </Modal>
  );
};

/* ============================================================================
 * 2. PLACES & SAFE ZONES MODAL
 * ==========================================================================*/
export const CirclePlacesModal: React.FC<{
  visible: boolean;
  geofences: GeofenceZone[];
  onClose: () => void;
  onAddPlace: () => void;
  onEditZone: (zone: GeofenceZone) => void;
  onToggleZone: (id: string) => void;
  onDeleteZone: (id: string, name: string) => void;
}> = ({ visible, geofences, onClose, onAddPlace, onEditZone, onToggleZone, onDeleteZone }) => {
  const styles = useThemedStyles(baseStyles);
  const { isDark: __isDark } = useAppTheme();
  const { modalShowTick, handleModalShow } = useModalScrollFix(visible);
  if (!visible) return null;

  return (
    <Modal visible={visible} animationType="slide" statusBarTranslucent={true} onRequestClose={onClose} onShow={handleModalShow}>
      <View style={styles.container}>
        <StatusBar barStyle={__isDark ? "light-content" : "dark-content"} backgroundColor={__isDark ? "#131C31" : "#FFFFFF"} />
        <View style={styles.header}>
          <TouchableOpacity style={styles.iconCircleBtn} onPress={onClose}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={__isDark ? '#F1F5F9' : '#17203A'} strokeWidth={2.4}>
              <Path d="M18 6L6 18M6 6l12 12" />
            </Svg>
          </TouchableOpacity>
          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>Places & Safe Zones</Text>
            <Text style={styles.headerSub}>{geofences.length} configured zones</Text>
          </View>
          <TouchableOpacity
            style={[styles.iconCircleBtn, { backgroundColor: adaptColorForDark('#DCFCE7', __isDark, 'input') }]}
            onPress={() => {
              onClose();
              onAddPlace();
            }}
          >
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#059669" strokeWidth={2.5}>
              <Path d="M12 5v14M5 12h14" />
            </Svg>
          </TouchableOpacity>
        </View>

        <ModalScrollView refreshTrigger={modalShowTick} style={styles.body}  nestedScrollEnabled={true} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 64, gap: 10 }}>
          {geofences.map((zone) => {
            const color = zone.color || '#2F5FD0';
            const isActive = zone.is_active !== false;
            return (
              <View key={zone.geofence_id} style={styles.itemCard}>
                <View style={[styles.placeIcon, { backgroundColor: `${color}18` }]}>
                  <ZoneLineIcon icon={zone.icon} isDanger={zone.type === 'DANGER'} size={18} color={color} />
                </View>
                <TouchableOpacity
                  style={{ flex: 1 }}
                  onPress={() => {
                    onClose();
                    onEditZone(zone);
                  }}
                >
                  <Text style={styles.rowTitle}>{zone.name}</Text>
                  <Text style={styles.rowSub}>
                    {isActive ? `${zone.radius_meters || 150}m radius · Alerts Active` : 'Zone Hidden'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.toggleBtn}
                  onPress={() => onToggleZone(zone.geofence_id)}
                >
                  <Text style={{ fontFamily: 'Nunito-ExtraBold', fontSize: 11.5, color: isActive ? '#059669' : '#64748B' }}>
                    {isActive ? 'ON' : 'OFF'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => onDeleteZone(zone.geofence_id, zone.name)}>
                  <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="#94A3B8" strokeWidth={2.2}>
                    <Path d="M18 6L6 18M6 6l12 12" />
                  </Svg>
                </TouchableOpacity>
              </View>
            );
          })}
        </ModalScrollView>
      </View>
    </Modal>
  );
};

/* ============================================================================
 * 3. CONNECTED DEVICES MODAL
 * ==========================================================================*/
export const CircleDevicesModal: React.FC<{
  visible: boolean;
  devices: ConnectedDeviceItem[];
  onClose: () => void;
  onSelectDevice: (d: ConnectedDeviceItem) => void;
  onPairPress: () => void;
  onRemoveDevice: (id: string, name: string) => void;
}> = ({ visible, devices, onClose, onSelectDevice, onPairPress, onRemoveDevice }) => {
  const styles = useThemedStyles(baseStyles);
  const { isDark: __isDark } = useAppTheme();
  const { modalShowTick, handleModalShow } = useModalScrollFix(visible);
  if (!visible) return null;

  return (
    <Modal visible={visible} animationType="slide" statusBarTranslucent={true} onRequestClose={onClose} onShow={handleModalShow}>
      <View style={styles.container}>
        <StatusBar barStyle={__isDark ? "light-content" : "dark-content"} backgroundColor={__isDark ? "#131C31" : "#FFFFFF"} />
        <View style={styles.header}>
          <TouchableOpacity style={styles.iconCircleBtn} onPress={onClose}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={__isDark ? '#F1F5F9' : '#17203A'} strokeWidth={2.4}>
              <Path d="M18 6L6 18M6 6l12 12" />
            </Svg>
          </TouchableOpacity>
          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>Connected Devices</Text>
            <Text style={styles.headerSub}>Watches, GPS tags & car OBD-II</Text>
          </View>
          <TouchableOpacity
            style={[styles.iconCircleBtn, { backgroundColor: adaptColorForDark('#EFF6FF', __isDark, 'input') }]}
            onPress={() => {
              onClose();
              onPairPress();
            }}
          >
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.5}>
              <Path d="M12 5v14M5 12h14" />
            </Svg>
          </TouchableOpacity>
        </View>

        <ModalScrollView refreshTrigger={modalShowTick} style={styles.body}  nestedScrollEnabled={true} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 64, gap: 10 }}>
          {devices.map((dev) => (
            <TouchableOpacity
              key={dev.id}
              style={styles.itemCard}
              onPress={() => {
                onClose();
                onSelectDevice(dev);
              }}
              activeOpacity={0.8}
            >
              <View style={[styles.placeIcon, { backgroundColor: adaptColorForDark('#EFF6FF', __isDark, 'input') }]}>
                <Text style={{ fontSize: 18 }}>
                  {dev.type === 'WATCH' ? '⌚' : dev.type === 'OBD' ? '🚗' : '🏷️'}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>{dev.name}</Text>
                <Text style={styles.rowSub}>
                  {dev.assignedTo} · {dev.battery}% battery · {dev.lastSync}
                </Text>
              </View>
              <TouchableOpacity onPress={() => onRemoveDevice(dev.id, dev.name)}>
                <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="#94A3B8" strokeWidth={2.2}>
                  <Path d="M18 6L6 18M6 6l12 12" />
                </Svg>
              </TouchableOpacity>
            </TouchableOpacity>
          ))}
        </ModalScrollView>
      </View>
    </Modal>
  );
};

/* ============================================================================
 * 4. PETS TRACKER MODAL
 * ==========================================================================*/
export const CirclePetsModal: React.FC<{
  visible: boolean;
  petMembers: CircleMember[];
  onClose: () => void;
  onSelectPet: (pet: CircleMember) => void;
}> = ({ visible, petMembers, onClose, onSelectPet }) => {
  const styles = useThemedStyles(baseStyles);
  const { isDark: __isDark } = useAppTheme();
  const { modalShowTick, handleModalShow } = useModalScrollFix(visible);
  const { showDialog } = useAppDialog();
  if (!visible) return null;

  const handleAddPet = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    showDialog({
      title: 'Add Pet Tracker',
      message: 'Enter pet name to pair a GPS collar tag:',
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
              message: `Linked ${name.trim()}'s GPS collar to your circle map.`,
              type: 'success',
            });
          },
        },
      ],
    });
  };

  return (
    <Modal visible={visible} animationType="slide" statusBarTranslucent={true} onRequestClose={onClose} onShow={handleModalShow}>
      <View style={styles.container}>
        <StatusBar barStyle={__isDark ? "light-content" : "dark-content"} backgroundColor={__isDark ? "#131C31" : "#FFFFFF"} />
        <View style={styles.header}>
          <TouchableOpacity style={styles.iconCircleBtn} onPress={onClose}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={__isDark ? '#F1F5F9' : '#17203A'} strokeWidth={2.4}>
              <Path d="M18 6L6 18M6 6l12 12" />
            </Svg>
          </TouchableOpacity>
          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>Family Pets</Text>
            <Text style={styles.headerSub}>{petMembers.length} tracked pet{petMembers.length === 1 ? '' : 's'}</Text>
          </View>
          <TouchableOpacity style={[styles.iconCircleBtn, { backgroundColor: adaptColorForDark('#DCFCE7', __isDark, 'input') }]} onPress={handleAddPet}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#10B981" strokeWidth={2.5}>
              <Path d="M12 5v14M5 12h14" />
            </Svg>
          </TouchableOpacity>
        </View>

        <ModalScrollView refreshTrigger={modalShowTick} style={styles.body}  nestedScrollEnabled={true} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 64, gap: 10 }}>
          {petMembers.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.rowSub}>No pet GPS collars paired yet. Tap + to add one.</Text>
            </View>
          ) : (
            petMembers.map((pet) => (
              <TouchableOpacity
                key={pet.user_id}
                style={styles.itemCard}
                onPress={() => {
                  onClose();
                  onSelectPet(pet);
                }}
                activeOpacity={0.8}
              >
                <View style={[styles.avatar, { backgroundColor: '#10B981' }]}>
                  <Text style={{ fontSize: 20 }}>🐾</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>{pet.name}</Text>
                  <Text style={styles.rowSub}>
                    {pet.status_text || pet.location_name || 'In Backyard'} · Collar {pet.last_location?.battery_percentage ?? 92}% 🔋
                  </Text>
                </View>
                <View style={styles.onlinePill}>
                  <View style={styles.onlineDot} />
                  <Text style={styles.onlineText}>ACTIVE</Text>
                </View>
              </TouchableOpacity>
            ))
          )}
        </ModalScrollView>
      </View>
    </Modal>
  );
};

const baseStyles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F3F7FF' },
  header: {
    paddingTop: Platform.OS === 'ios' ? 52 : (StatusBar.currentHeight || 28) + 12,
    paddingHorizontal: 18,
    paddingBottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  iconCircleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: { alignItems: 'center' },
  headerTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 19, color: '#17203A' },
  headerSub: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#64748B' },
  body: { flex: 1 },
  itemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 13,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontFamily: 'Fredoka-Bold', fontSize: 18, color: '#FFFFFF' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowTitle: { fontFamily: 'Fredoka-SemiBold', fontSize: 15.5, color: '#17203A' },
  rowSub: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#64748B', marginTop: 1 },
  rolePill: { backgroundColor: '#EFF6FF', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8 },
  rolePillText: { fontFamily: 'Nunito-ExtraBold', fontSize: 10, color: '#2F5FD0' },
  onlinePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
  },
  onlineDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#10B981' },
  onlineText: { fontFamily: 'Nunito-ExtraBold', fontSize: 10, color: '#059669' },
  microBtn: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  placeIcon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  toggleBtn: { backgroundColor: '#F1F5F9', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10 },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
});
