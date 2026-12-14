import React, { useState, useEffect } from 'react';
import { View, StyleSheet, SafeAreaView } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import {
  useFonts,
  Fredoka_400Regular,
  Fredoka_500Medium,
  Fredoka_600SemiBold,
  Fredoka_700Bold,
} from '@expo-google-fonts/fredoka';
import {
  Nunito_400Regular,
  Nunito_600SemiBold,
  Nunito_700Bold,
  Nunito_800ExtraBold,
} from '@expo-google-fonts/nunito';
import { GuardianProvider, useGuardian } from './src/context/GuardianContext';
import { MapScreen } from './src/ui/screens/MapScreen';
import { CircleScreen } from './src/ui/screens/CircleScreen';
import { GeofenceScreen } from './src/ui/screens/GeofenceScreen';
import { SettingsScreen } from './src/ui/screens/SettingsScreen';
import { AlertsScreen } from './src/ui/screens/AlertsScreen';
import { ProfileModal } from './src/ui/screens/ProfileModal';
import { InboxModal } from './src/ui/screens/InboxModal';
import { MemberDetailModal } from './src/ui/screens/MemberDetailModal';
import { BottomNavBar, NavTab } from './src/ui/components/BottomNavBar';
import { TopNavBar } from './src/ui/components/TopNavBar';
import { CircleSelectorModal } from './src/ui/components/CircleSelectorModal';
import { AppDialogProvider, useAppDialog } from './src/ui/components/AppDialog';
import { OnboardingFlow } from './src/ui/screens/onboarding/OnboardingFlow';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CircleMember, GeofenceZone } from './src/types';
import { Theme } from './src/ui/theme';

const MainNavigation: React.FC = () => {
  const [activeTab, setActiveTab] = useState<NavTab>('map');
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isInboxOpen, setIsInboxOpen] = useState(false);
  const [isCircleSelectorOpen, setIsCircleSelectorOpen] = useState(false);
  const [isMemberDetailOpen, setIsMemberDetailOpen] = useState(false);
  const [selectedCircleMember, setSelectedCircleMember] = useState<CircleMember | null>(null);
  const [pendingZoneEdit, setPendingZoneEdit] = useState<GeofenceZone | null>(null);
  const [pendingAddPlace, setPendingAddPlace] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem('safefamily_onboarded_v1').then((res) => {
      if (!res) {
        setShowOnboarding(true);
      }
    });
  }, []);

  const { showDialog } = useAppDialog();
  const {
    userProfile,
    members,
    circleId,
    circleName,
    userCircles,
    switchCircle,
    createCircle,
    joinCircle,
    isCrashAlarmActive,
    crashFeatures,
    cancelCrashAlarm,
    confirmCrashSOS,
    isSOSActive,
    isAmbientAudioStreaming,
    cancelSOS,
  } = useGuardian();

  const [fontsLoaded] = useFonts({
    Fredoka_400Regular,
    Fredoka_500Medium,
    Fredoka_600SemiBold,
    Fredoka_700Bold,
    Nunito_400Regular,
    Nunito_600SemiBold,
    Nunito_700Bold,
    Nunito_800ExtraBold,
    'Fredoka-Regular': Fredoka_400Regular,
    'Fredoka-Medium': Fredoka_500Medium,
    'Fredoka-SemiBold': Fredoka_600SemiBold,
    'Fredoka-Bold': Fredoka_700Bold,
    'Nunito-Regular': Nunito_400Regular,
    'Nunito-SemiBold': Nunito_600SemiBold,
    'Nunito-Bold': Nunito_700Bold,
    'Nunito-ExtraBold': Nunito_800ExtraBold,
    'Fredoka': Fredoka_600SemiBold,
    'Nunito': Nunito_700Bold,
  });

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="dark" />

      {/* Screen Container */}
      <View style={styles.content}>
        {activeTab === 'alerts' && <AlertsScreen />}
        {activeTab === 'map' && (
          <MapScreen
            onMemberSelectChange={setIsMemberDetailOpen}
            pendingZoneEdit={pendingZoneEdit}
            pendingAddPlace={pendingAddPlace}
            onClearPendingZone={() => {
              setPendingZoneEdit(null);
              setPendingAddPlace(false);
            }}
          />
        )}
        {activeTab === 'circle' && (
          <CircleScreen
            onSelectMember={(member) => {
              setSelectedCircleMember(member);
              setIsMemberDetailOpen(true);
            }}
            onEditZoneOnMap={(zone) => {
              setPendingZoneEdit(zone);
              setActiveTab('map');
            }}
            onAddPlaceOnMap={() => {
              setPendingAddPlace(true);
              setActiveTab('map');
            }}
          />
        )}
      </View>

      {/* Modern Floating Top Bar (Uniform across all pages, hidden when modal is open) */}
      {!isInboxOpen && !isProfileOpen && !isMemberDetailOpen && (
        <TopNavBar
          circleName={circleName || 'Our Family'}
          profileInitial={userProfile.initial}
          profileColor={userProfile.avatarColor}
          profileAvatarUrl={userProfile.avatar_url}
          hasUnreadInbox={true}
          onInboxPress={() => setIsInboxOpen(true)}
          onCirclePress={() => setIsCircleSelectorOpen(true)}
          onProfilePress={() => setIsProfileOpen(true)}
        />
      )}

      {/* Modern Floating Bottom Navigation Bar (Hidden when member window or modal is open) */}
      {!isMemberDetailOpen && !isInboxOpen && !isProfileOpen && (
        <BottomNavBar activeTab={activeTab} onTabChange={setActiveTab} />
      )}

      {/* Circle Switcher Modal (Triggered by pressing Our Family ^ in TopNavBar) */}
      {isCircleSelectorOpen && (
      <CircleSelectorModal
        visible={true}
        onClose={() => setIsCircleSelectorOpen(false)}
        currentCircle={circleName || 'Our Family'}
        circles={userCircles.map((c) => ({
          id: c.id,
          name: c.name,
          memberCount: c.memberCount || 4,
          description: `Circle ID: ${c.id} · ${c.role || 'Member'}`,
        }))}
        onSelectCircle={async (id, name) => {
          await switchCircle(id, name);
          showDialog({
            title: 'Switched Circle',
            message: `You are now viewing "${name}". Safe zones, alerts, and live members updated.`,
            type: 'success',
          });
        }}
        onCreateCircle={() => {
          showDialog({
            title: 'Create New Circle',
            message: 'Enter a name for your new Family Circle:',
            type: 'prompt',
            inputPlaceholder: 'e.g. Grandparents & Co.',
            buttons: [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Create',
                onPress: async (name) => {
                  if (!name || !name.trim()) return;
                  try {
                    const res = await createCircle(name.trim());
                    showDialog({
                      title: 'Circle Created!',
                      message: `Created "${res.name}". Invite code: ${res.inviteCode}`,
                      type: 'success',
                    });
                  } catch (err: any) {
                    showDialog({
                      title: 'Error',
                      message: err?.message || 'Failed to create circle.',
                      type: 'danger',
                    });
                  }
                },
              },
            ],
          });
        }}
        onJoinCircle={() => {
          showDialog({
            title: 'Join Family Circle',
            message: 'Enter the 6-character invite code from your family organizer:',
            type: 'prompt',
            inputPlaceholder: 'e.g. SAFE-8921',
            buttons: [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Join Circle',
                onPress: async (code) => {
                  if (!code || !code.trim()) return;
                  try {
                    const res = await joinCircle(code.trim().toUpperCase());
                    showDialog({
                      title: 'Joined Circle!',
                      message: `Successfully connected to "${res.name}".`,
                      type: 'success',
                    });
                  } catch (err: any) {
                    showDialog({
                      title: 'Join Failed',
                      message: err?.message || 'Could not find a circle with that invite code.',
                      type: 'danger',
                    });
                  }
                },
              },
            ],
          });
        }}
      />
      )}

      {/* Member Detail Window (When opened from Circle page list: person or pet - Opens directly expanded) */}
      {!!selectedCircleMember && (
      <MemberDetailModal
        visible={true}
        member={selectedCircleMember}
        initialExpanded={true}
        onClose={() => {
          setSelectedCircleMember(null);
          setIsMemberDetailOpen(false);
        }}
        onDirections={() => {
          setSelectedCircleMember(null);
          setIsMemberDetailOpen(false);
          setActiveTab('map');
        }}
      />
      )}

      {/* User Profile / Family Modal */}
      {isProfileOpen && (
      <ProfileModal
        visible={true}
        onClose={() => setIsProfileOpen(false)}
        userName={userProfile.name}
        userRole={userProfile.role}
        memberCount={4}
        onReplayOnboarding={() => setShowOnboarding(true)}
      />
      )}

      {/* Inbox & Notifications Modal */}
      {isInboxOpen && (
      <InboxModal
        visible={true}
        onClose={() => setIsInboxOpen(false)}
      />
      )}

      {/* First-Time User Onboarding & Auth Flow */}
      {showOnboarding && (
      <OnboardingFlow
        visible={true}
        onComplete={async () => {
          await AsyncStorage.setItem('safefamily_onboarded_v1', 'true');
          setShowOnboarding(false);
          setActiveTab('map');
        }}
      />
      )}
    </SafeAreaView>
  );
};

export default function App() {
  return (
    <GuardianProvider>
      <AppDialogProvider>
        <MainNavigation />
      </AppDialogProvider>
    </GuardianProvider>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Theme.colors.background,
  },
  content: {
    flex: 1,
  },
});
