import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  StatusBar,
  ActivityIndicator,
} from 'react-native';
import Svg, { Path, Circle } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { useGuardian } from '../../context/GuardianContext';
import { KeyboardSafeView } from '../components/KeyboardSafeView';
import { useAppDialog } from '../components/AppDialog';
import { useThemedStyles, useAppTheme, adaptColorForDark } from '../theme';

export const CircleSetupScreen: React.FC = () => {
  const styles = useThemedStyles(baseStyles);
  const { isDark: __isDark } = useAppTheme();
  const { userProfile, createCircle, joinCircle, myJoinRequests, signOut } = useGuardian();
  const { showDialog } = useAppDialog();

  const [newCircleName, setNewCircleName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);

  const handleCreate = async () => {
    const trimmed = newCircleName.trim();
    if (!trimmed) {
      showDialog({
        title: 'Nest Name Required',
        message: 'Give your family circle a name (for example, "The Sharma Family").',
        type: 'warning',
      });
      return;
    }
    setCreating(true);
    try {
      const res = await createCircle(trimmed);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showDialog({
        title: 'Nest Created',
        message: `Your invite code is ${res.inviteCode}. Share this code with family members so they can join your nest.`,
        type: 'success',
      });
    } catch (err: any) {
      showDialog({
        title: 'Could Not Create Nest',
        message: err?.message || 'Please check your connection and try again.',
        type: 'danger',
      });
    } finally {
      setCreating(false);
    }
  };

  const handleJoin = async () => {
    const code = inviteCode.trim().toUpperCase();
    if (!code) {
      showDialog({
        title: 'Invite Code Required',
        message: 'Enter the invite code shared by your family nest organizer.',
        type: 'warning',
      });
      return;
    }
    setJoining(true);
    try {
      const res = await joinCircle(code);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      if (res.status === 'ALREADY_MEMBER') {
        showDialog({
          title: 'Joined Nest',
          message: `You are now connected to "${res.name}".`,
          type: 'success',
        });
      } else {
        setInviteCode('');
        showDialog({
          title: 'Request Sent',
          message: `Waiting for approval to join "${res.name}". As soon as any member accepts, you will enter automatically.`,
          type: 'info',
        });
      }
    } catch (err: any) {
      showDialog({
        title: 'Could Not Join Nest',
        message: err?.message || 'Invalid invite code. Please double-check with your family organizer.',
        type: 'danger',
      });
    } finally {
      setJoining(false);
    }
  };

  return (
    <KeyboardSafeView style={styles.root}>
      <StatusBar barStyle={__isDark ? "light-content" : "dark-content"} backgroundColor={__isDark ? "#131C31" : "#FFFFFF"} />
      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        <View style={styles.topRow}>
          <View>
            <Text style={styles.greeting}>Welcome, {userProfile.name}</Text>
            <Text style={styles.subGreeting}>Set up your private Family Nest</Text>
          </View>
          <TouchableOpacity
            style={styles.signOutBtn}
            onPress={() => {
              showDialog({
                title: 'Sign Out',
                message: 'Return to the sign-in screen?',
                type: 'info',
                buttons: [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Sign Out', style: 'destructive', onPress: () => signOut() },
                ],
              });
            }}
            activeOpacity={0.75}
          >
            <Text style={styles.signOutText}>Sign Out</Text>
          </TouchableOpacity>
        </View>

        {/* Create Circle Card */}
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <View style={[styles.iconBox, { backgroundColor: adaptColorForDark('#F3F7FF', __isDark, 'input') }]}>
              <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                <Circle cx="12" cy="12" r="9" />
                <Path d="M12 8v8M8 12h8" />
              </Svg>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>Create a Family Nest</Text>
              <Text style={styles.cardDesc}>Start a fresh private nest and invite your family</Text>
            </View>
          </View>

          <TextInput
            style={styles.input}
            placeholder="e.g. Our Family Nest"
            placeholderTextColor="#94A3B8"
            value={newCircleName}
            onChangeText={setNewCircleName}
          />

          <TouchableOpacity
            style={[styles.primaryBtn, creating && { opacity: 0.7 }]}
            onPress={handleCreate}
            disabled={creating || joining}
            activeOpacity={0.85}
          >
            {creating ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Text style={styles.primaryBtnText}>Create Nest</Text>
            )}
          </TouchableOpacity>
        </View>

        {/* Join Circle Card */}
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <View style={[styles.iconBox, { backgroundColor: adaptColorForDark('#ECFDF5', __isDark, 'input') }]}>
              <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="#0F7F72" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                <Path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                <Circle cx="9" cy="7" r="4" />
                <Path d="M19 8v6M22 11h-6" />
              </Svg>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>Join with Invite Code</Text>
              <Text style={styles.cardDesc}>Enter the code shared by a family organizer</Text>
            </View>
          </View>

          <TextInput
            style={[styles.input, { letterSpacing: 1.5, textTransform: 'uppercase' }]}
            placeholder="e.g. SAFE-8921"
            placeholderTextColor="#94A3B8"
            value={inviteCode}
            onChangeText={setInviteCode}
            autoCapitalize="characters"
            autoCorrect={false}
          />

          <TouchableOpacity
            style={[styles.tealBtn, joining && { opacity: 0.7 }]}
            onPress={handleJoin}
            disabled={creating || joining}
            activeOpacity={0.85}
          >
            {joining ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Text style={styles.primaryBtnText}>Request to Join</Text>
            )}
          </TouchableOpacity>
        </View>

        {/* Live Outgoing Join Requests Status */}
        {myJoinRequests.length > 0 && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Your Join Requests</Text>
            {myJoinRequests.map((req) => {
              const isDeclined = req.status === 'DECLINED';
              const isApproved = req.status === 'APPROVED';
              return (
                <View
                  key={req.id}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    backgroundColor: isDeclined ? '#FEF2F2' : isApproved ? '#ECFDF5' : '#EFF6FF',
                    borderRadius: 14,
                    padding: 12,
                    borderWidth: 1,
                    borderColor: isDeclined ? '#FECACA' : isApproved ? '#A7F3D0' : '#BFDBFE',
                  }}
                >
                  <View style={{ flex: 1, paddingRight: 10 }}>
                    <Text style={{ fontFamily: 'Fredoka-SemiBold', fontSize: 15, color: '#17203A' }}>
                      {req.circleName}
                    </Text>
                    <Text style={{ fontFamily: 'Nunito-Bold', fontSize: 12, color: '#64748B' }}>
                      {isDeclined
                        ? `Declined by ${req.decidedByName || 'a member'}`
                        : isApproved
                        ? `Accepted by ${req.decidedByName || 'a member'} — entering...`
                        : 'Waiting for any Nest member to accept...'}
                    </Text>
                  </View>
                  <View
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 5,
                      borderRadius: 10,
                      backgroundColor: isDeclined ? '#DC2626' : isApproved ? '#059669' : '#2F5FD0',
                    }}
                  >
                    <Text style={{ fontFamily: 'Nunito-ExtraBold', fontSize: 10.5, color: '#FFFFFF' }}>
                      {req.status}
                    </Text>
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>
    </KeyboardSafeView>
  );
};

const TOP_PAD = Platform.OS === 'android' ? (StatusBar.currentHeight || 28) + 20 : 62;

const baseStyles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#FFF9EF',
  },
  scrollContent: {
    paddingTop: TOP_PAD,
    paddingHorizontal: 18,
    paddingBottom: 40,
    gap: 16,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  greeting: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 25,
    color: '#17203A',
  },
  subGreeting: {
    fontFamily: 'Nunito-Regular',
    fontSize: 13.5,
    color: '#64748B',
    marginTop: 2,
  },
  signOutBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.2,
    borderColor: '#E2E8F0',
  },
  signOutText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12.5,
    color: '#64748B',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 18,
    gap: 14,
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 3,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 17,
    color: '#17203A',
  },
  cardDesc: {
    fontFamily: 'Nunito-Regular',
    fontSize: 12.5,
    color: '#64748B',
    marginTop: 1,
  },
  input: {
    height: 46,
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    borderWidth: 1.2,
    borderColor: '#E2E8F0',
    paddingHorizontal: 14,
    fontFamily: 'Nunito-Bold',
    fontSize: 14.5,
    color: '#17203A',
  },
  primaryBtn: {
    height: 46,
    borderRadius: 14,
    backgroundColor: '#2F5FD0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tealBtn: {
    height: 46,
    borderRadius: 14,
    backgroundColor: '#0F7F72',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 14.5,
    color: '#FFFFFF',
  },
});
