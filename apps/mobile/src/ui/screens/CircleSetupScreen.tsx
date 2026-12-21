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
import { useAppDialog } from '../components/AppDialog';

export const CircleSetupScreen: React.FC = () => {
  const { userProfile, createCircle, joinCircle, signOut } = useGuardian();
  const { showDialog } = useAppDialog();

  const [newCircleName, setNewCircleName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);

  const handleCreate = async () => {
    const trimmed = newCircleName.trim();
    if (!trimmed) {
      showDialog({
        title: 'Circle Name Required',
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
        title: 'Circle Created',
        message: `Your invite code is ${res.inviteCode}. Share this code with family members so they can join your circle.`,
        type: 'success',
      });
    } catch (err: any) {
      showDialog({
        title: 'Could Not Create Circle',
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
        message: 'Enter the invite code shared by your family circle organizer.',
        type: 'warning',
      });
      return;
    }
    setJoining(true);
    try {
      await joinCircle(code);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err: any) {
      showDialog({
        title: 'Could Not Join Circle',
        message: err?.message || 'Invalid invite code. Please double-check with your family organizer.',
        type: 'danger',
      });
    } finally {
      setJoining(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFF9EF" />
      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        <View style={styles.topRow}>
          <View>
            <Text style={styles.greeting}>Welcome, {userProfile.name}</Text>
            <Text style={styles.subGreeting}>Set up your private Family Circle</Text>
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
            <View style={[styles.iconBox, { backgroundColor: '#F3F7FF' }]}>
              <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                <Circle cx="12" cy="12" r="9" />
                <Path d="M12 8v8M8 12h8" />
              </Svg>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>Create a Family Circle</Text>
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
              <Text style={styles.primaryBtnText}>Create Circle</Text>
            )}
          </TouchableOpacity>
        </View>

        {/* Join Circle Card */}
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <View style={[styles.iconBox, { backgroundColor: '#ECFDF5' }]}>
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
              <Text style={styles.primaryBtnText}>Join Circle</Text>
            )}
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const TOP_PAD = Platform.OS === 'android' ? (StatusBar.currentHeight || 28) + 20 : 62;

const styles = StyleSheet.create({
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
