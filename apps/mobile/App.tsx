import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, SafeAreaView, Linking, Platform, StatusBar as RNStatusBar } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { GuardianProvider, useGuardian } from './src/context/GuardianContext';
import { MapScreen } from './src/ui/screens/MapScreen';
import { CircleScreen } from './src/ui/screens/CircleScreen';
import { AlertsScreen } from './src/ui/screens/AlertsScreen';
import { ProfileModal } from './src/ui/screens/ProfileModal';
import { InboxModal } from './src/ui/screens/InboxModal';
import { MemberDetailModal } from './src/ui/screens/MemberDetailModal';
import { CrashAlarmModal } from './src/ui/screens/CrashAlarmModal';
import { IncomingSosAlarmModal } from './src/ui/screens/IncomingSosAlarmModal';
import { EmergencySOSModal } from './src/ui/screens/EmergencySOSModal';
import { BottomNavBar, NavTab } from './src/ui/components/BottomNavBar';
import { TopNavBar } from './src/ui/components/TopNavBar';
import { CircleSelectorModal } from './src/ui/components/CircleSelectorModal';
import { AppDialogProvider, useAppDialog } from './src/ui/components/AppDialog';
import { AnimatedLogoSplash } from './src/ui/components/AnimatedLogoSplash';
import { AppErrorBoundary } from './src/ui/components/AppErrorBoundary';
import * as Network from 'expo-network';
import { OnboardingFlow } from './src/ui/screens/onboarding/OnboardingFlow';
import { AuthScreen } from './src/ui/screens/AuthScreen';
import { CircleSetupScreen } from './src/ui/screens/CircleSetupScreen';
import { CallModal } from './src/ui/screens/CallModal';
import { WalkHomeTimerModal } from './src/ui/screens/hub/StandoutSafetyModals';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CircleMember, GeofenceZone } from './src/types';
import { getDmThreadId } from './src/core/firebase';
import { Theme, useAppTheme } from './src/ui/theme';

const formatTimerRemaining = (expiresAt: string | number, nowMs: number) => {
  const exp = new Date(expiresAt).getTime();
  const diffSec = Math.max(0, Math.floor((exp - nowMs) / 1000));
  const m = Math.floor(diffSec / 60);
  const s = diffSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
};

interface GlobalWalkHomeBannerProps {
  primaryTimer: any;
  extraCount: number;
  onPress: () => void;
}

const GlobalWalkHomeBanner: React.FC<GlobalWalkHomeBannerProps> = React.memo(({
  primaryTimer,
  extraCount,
  onPress,
}) => {
  const [nowMs, setNowMs] = useState(Date.now());

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  return (
    <TouchableOpacity
      activeOpacity={0.9}
      onPress={onPress}
      style={[
        styles.globalWalkHomeBanner,
        primaryTimer.status === 'ESCALATED' && styles.globalWalkHomeBannerEsc,
      ]}
    >
      <View style={styles.walkBannerLeft}>
        <View style={styles.walkBannerDot} />
        <View style={{ flex: 1 }}>
          <Text style={styles.walkBannerTitle} numberOfLines={1}>
            {primaryTimer.status === 'ESCALATED' ? 'WALK-HOME ESCALATED' : 'WALK-HOME GUARD ACTIVE'}
          </Text>
          <Text style={styles.walkBannerSub} numberOfLines={1}>
            {primaryTimer.userName} → {primaryTimer.destinationName}
            {extraCount > 0 ? ` (+${extraCount} more)` : ''}
          </Text>
        </View>
      </View>
      <View style={styles.walkBannerRight}>
        <Text style={styles.walkBannerCountdown}>
          {primaryTimer.status === 'ESCALATED' ? 'OVERDUE' : formatTimerRemaining(primaryTimer.expiresAt, nowMs)}
        </Text>
        <Text style={styles.walkBannerOpen}>Open ›</Text>
      </View>
    </TouchableOpacity>
  );
});

const MainNavigation: React.FC = () => {
  const [activeTab, setActiveTab] = useState<NavTab>('map');
  const [visitedTabs, setVisitedTabs] = useState<{ map: boolean; circle: boolean; alerts: boolean }>({
    map: true,
    circle: false,
    alerts: false,
  });
  const [isProfileOpen, setIsProfileOpen] = useState(false);

  const handleTabChange = useCallback((tab: NavTab) => {
    setActiveTab(tab);
    setVisitedTabs((prev) => (prev[tab] ? prev : { ...prev, [tab]: true }));
  }, []);
  const [isInboxOpen, setIsInboxOpen] = useState(false);
  const [pendingInboxChatId, setPendingInboxChatId] = useState<string | null>(null);
  const [lastInboxSeenAt, setLastInboxSeenAt] = useState<number>(Date.now());
  const [isCircleSelectorOpen, setIsCircleSelectorOpen] = useState(false);
  const [isMemberDetailOpen, setIsMemberDetailOpen] = useState(false);
  const [selectedCircleMember, setSelectedCircleMember] = useState<CircleMember | null>(null);
  const [pendingZoneEdit, setPendingZoneEdit] = useState<GeofenceZone | null>(null);
  const [pendingAddPlace, setPendingAddPlace] = useState(false);
  const [pendingQuickAction, setPendingQuickAction] = useState<'sos' | 'walkhome' | null>(null);
  const [pendingHubTool, setPendingHubTool] = useState<'tasks' | 'lists' | null>(null);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [onboardingChecked, setOnboardingChecked] = useState(false);
  const [splashDone, setSplashDone] = useState(false);
  const [isGlobalWalkHomeOpen, setIsGlobalWalkHomeOpen] = useState(false);
  const [isOffline, setIsOffline] = useState(false);

  useEffect(() => {
    let mounted = true;
    Network.getNetworkStateAsync()
      .then((s) => {
        if (mounted) setIsOffline(s.isConnected === false || s.isInternetReachable === false);
      })
      .catch(() => {});
    const sub = Network.addNetworkStateListener((s) => {
      if (mounted) setIsOffline(s.isConnected === false || s.isInternetReachable === false);
    });
    return () => {
      mounted = false;
      try { sub?.remove?.(); } catch {}
    };
  }, []);

  const [pendingJoinCode, setPendingJoinCode] = useState<{ code: string; name?: string } | null>(null);

  const routeDeepLink = useCallback((url: string | null) => {
    if (!url) return;
    const lower = url.toLowerCase();
    if (lower.includes('://join')) {
      const codeMatch = url.match(/[?&]code=([^&]+)/i);
      const nameMatch = url.match(/[?&]name=([^&]+)/i);
      if (codeMatch?.[1]) {
        const parsedCode = decodeURIComponent(codeMatch[1]).trim().toUpperCase();
        const parsedName = nameMatch?.[1] ? decodeURIComponent(nameMatch[1]).trim() : undefined;
        setPendingJoinCode({ code: parsedCode, name: parsedName });
      }
      return;
    }
    if (lower.includes('://sos')) {
      handleTabChange('map');
      setPendingQuickAction('sos');
    } else if (lower.includes('://walkhome')) {
      handleTabChange('map');
      setPendingQuickAction('walkhome');
    } else if (lower.includes('://tasks')) {
      handleTabChange('circle');
      setPendingHubTool('tasks');
    } else if (lower.includes('://lists')) {
      handleTabChange('circle');
      setPendingHubTool('lists');
    } else if (lower.includes('://map')) {
      handleTabChange('map');
    }
  }, [handleTabChange]);

  useEffect(() => {
    Linking.getInitialURL().then(routeDeepLink).catch(() => {});
    const sub = Linking.addEventListener('url', ({ url }) => routeDeepLink(url));
    return () => sub.remove();
  }, [routeDeepLink]);

  // Per-user onboarding check moved below useGuardian() so authUser is in scope

  const { showDialog } = useAppDialog();
  const { isDark, colors: themeColors } = useAppTheme();
  const {
    authUser,
    authLoading,
    needsCircleSetup,
    activeCall,
    voipState,
    isCallMuted,
    isCallSpeaker,
    toggleCallMute,
    toggleCallSpeaker,
    acceptIncomingCall,
    declineIncomingCall,
    endActiveCall,
    deviceId,
    userProfile,
    members,
    messages,
    circleId,
    circleName,
    activeInviteCode,
    userCircles,
    switchCircle,
    createCircle,
    joinCircle,
    joinRequests,
    isCrashAlarmActive,
    crashFeatures,
    cancelCrashAlarm,
    confirmCrashSOS,
    isSOSActive,
    incomingEmergency,
    isAmbientAudioStreaming,
    cancelSOS,
    updateSosMessage,
    silenceIncomingSOS,
    safetyTimers,
  } = useGuardian();

  const activeSafetyTimers = (safetyTimers || []).filter(
    (t) => t.status === 'ACTIVE' || t.status === 'CHECK_IN_PENDING' || t.status === 'ESCALATED'
  );
  const primaryActiveTimer = activeSafetyTimers[0] || null;

  const hasUnreadInbox = messages.some(
    (m) => m.senderId !== deviceId && (m.timestamp || 0) > lastInboxSeenAt
  );

  // Check per-account first-time setup flag immediately as soon as authUser is known
  useEffect(() => {
    if (!authUser?.uid) {
      setShowOnboarding(false);
      setOnboardingChecked(false);
      return;
    }
    let mounted = true;
    AsyncStorage.getItem(`@ournest_setup_done_${authUser.uid}`)
      .then((res) => {
        if (!mounted) return;
        setShowOnboarding(!res);
        setOnboardingChecked(true);
      })
      .catch(() => {
        if (!mounted) return;
        setShowOnboarding(false);
        setOnboardingChecked(true);
      });
    return () => {
      mounted = false;
    };
  }, [authUser?.uid]);

  const [fontsLoaded] = useFonts({
    'Fredoka-Regular': require('./assets/fonts/Fredoka-Regular.ttf'),
    'Fredoka-Medium': require('./assets/fonts/Fredoka-Medium.ttf'),
    'Fredoka-SemiBold': require('./assets/fonts/Fredoka-SemiBold.ttf'),
    'Fredoka-Bold': require('./assets/fonts/Fredoka-Bold.ttf'),
    'Nunito-Regular': require('./assets/fonts/Nunito-Regular.ttf'),
    'Nunito-Medium': require('./assets/fonts/Nunito-SemiBold.ttf'),
    'Nunito-SemiBold': require('./assets/fonts/Nunito-SemiBold.ttf'),
    'Nunito-Bold': require('./assets/fonts/Nunito-Bold.ttf'),
    'Nunito-ExtraBold': require('./assets/fonts/Nunito-ExtraBold.ttf'),
    'Fredoka': require('./assets/fonts/Fredoka-SemiBold.ttf'),
    'Nunito': require('./assets/fonts/Nunito-Bold.ttf'),
  });

  // When a user scans a Nest QR code (`ournest://join?code=...`), ask before sending a join request
  useEffect(() => {
    if (!pendingJoinCode || !authUser || !splashDone) return;
    const { code, name } = pendingJoinCode;
    setPendingJoinCode(null);
    showDialog({
      title: 'Request to Join Nest?',
      message: `Send a join request to ${name ? `"${name}"` : `Nest (${code})`}? Any existing member must accept before you can enter.`,
      type: 'info',
      buttons: [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Send Request',
          onPress: async () => {
            try {
              const res = await joinCircle(code);
              showDialog({
                title: res.status === 'ALREADY_MEMBER' ? 'Already a Member' : 'Request Sent!',
                message:
                  res.status === 'ALREADY_MEMBER'
                    ? `Switched to "${res.name}".`
                    : `Waiting for approval to join "${res.name}". As soon as any member accepts, you will enter automatically.`,
                type: res.status === 'ALREADY_MEMBER' ? 'success' : 'info',
              });
            } catch (err: any) {
              showDialog({
                title: 'Could Not Send Request',
                message: err?.message || 'Invalid invite code.',
                type: 'danger',
              });
            }
          },
        },
      ],
    });
  }, [pendingJoinCode, authUser, splashDone, joinCircle, showDialog]);

  const handleClearPendingZone = useCallback(() => {
    setPendingZoneEdit(null);
    setPendingAddPlace(false);
  }, []);
  const handleClearPendingQuickAction = useCallback(() => setPendingQuickAction(null), []);
  const handleClearPendingHubTool = useCallback(() => setPendingHubTool(null), []);
  const handleSelectCircleMember = useCallback((member: CircleMember) => {
    setSelectedCircleMember(member);
    setIsMemberDetailOpen(true);
  }, []);
  const handleEditZoneOnMap = useCallback((zone: GeofenceZone) => {
    setPendingZoneEdit(zone);
    handleTabChange('map');
  }, [handleTabChange]);
  const handleAddPlaceOnMap = useCallback(() => {
    setPendingAddPlace(true);
    handleTabChange('map');
  }, [handleTabChange]);
  const handleInboxPress = useCallback(() => {
    setLastInboxSeenAt(Date.now());
    setIsInboxOpen(true);
  }, []);
  const handleCirclePress = useCallback(() => setIsCircleSelectorOpen(true), []);
  const handleProfilePress = useCallback(() => setIsProfileOpen(true), []);
  const handleOpenGlobalWalkHome = useCallback(() => setIsGlobalWalkHomeOpen(true), []);

  const openChatWithMember = useCallback((member: CircleMember) => {
    setSelectedCircleMember(null);
    setIsMemberDetailOpen(false);
    const threadId = member.user_id === deviceId ? 'group' : getDmThreadId(deviceId || 'me', member.user_id);
    setPendingInboxChatId(threadId);
    setLastInboxSeenAt(Date.now());
    setIsInboxOpen(true);
  }, [deviceId]);

  const isAppReady = fontsLoaded && !authLoading && (!authUser || onboardingChecked);

  // Do not mount heavy MapScreen WebView behind the splash before auth/onboarding gates resolve
  if (!splashDone && !isAppReady) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: '#FFF9EF' }]}>
        <StatusBar style="dark" />
        <AnimatedLogoSplash ready={false} showLoadingHint={true} onFinish={() => setSplashDone(true)} />
      </SafeAreaView>
    );
  }

  // Auth, First-Time Setup (Profile + Role + Nest + 7 Permission Pages) & Nest Setup Gates
  if (splashDone && (authLoading || (authUser && !onboardingChecked))) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: '#FFF9EF' }]}>
        <StatusBar style="dark" />
        <AnimatedLogoSplash ready={false} showLoadingHint={true} onFinish={() => {}} />
      </SafeAreaView>
    );
  }

  if (splashDone && !authUser) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: '#FFF9EF' }]}>
        <StatusBar style="dark" />
        <AuthScreen />
      </SafeAreaView>
    );
  }

  if (splashDone && showOnboarding) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: '#FFF9EF' }]}>
        <StatusBar style="dark" />
        <OnboardingFlow
          visible={true}
          onComplete={async () => {
            if (authUser?.uid) {
              await AsyncStorage.setItem(`@ournest_setup_done_${authUser.uid}`, 'true').catch(() => {});
            }
            setShowOnboarding(false);
            handleTabChange('map');
          }}
        />
      </SafeAreaView>
    );
  }

  if (splashDone && needsCircleSetup) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: '#FFF9EF' }]}>
        <StatusBar style="dark" />
        <CircleSetupScreen />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: themeColors.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      {/* Persistent Tab Container: keeps Map WebView warm on tab switches */}
      <View style={styles.content}>
        <View style={[styles.tabPane, activeTab !== 'map' && styles.tabHidden]}>
          <MapScreen
            onMemberSelectChange={setIsMemberDetailOpen}
            onOpenMemberChat={openChatWithMember}
            pendingZoneEdit={pendingZoneEdit}
            pendingAddPlace={pendingAddPlace}
            onClearPendingZone={handleClearPendingZone}
            pendingQuickAction={pendingQuickAction}
            onClearPendingQuickAction={handleClearPendingQuickAction}
          />
        </View>
        {visitedTabs.circle && (
          <View style={[styles.tabPane, activeTab !== 'circle' && styles.tabHidden]}>
            <CircleScreen
              isActive={activeTab === 'circle'}
              onSelectMember={handleSelectCircleMember}
              onEditZoneOnMap={handleEditZoneOnMap}
              onAddPlaceOnMap={handleAddPlaceOnMap}
              pendingHubTool={pendingHubTool}
              onClearPendingHubTool={handleClearPendingHubTool}
            />
          </View>
        )}
        {visitedTabs.alerts && (
          <View style={[styles.tabPane, activeTab !== 'alerts' && styles.tabHidden]}>
            <AlertsScreen isActive={activeTab === 'alerts'} onOpenMemberChat={openChatWithMember} />
          </View>
        )}
      </View>

      {/* Modern Floating Top Bar (Uniform across all pages, hidden when modal is open) */}
      {!isInboxOpen && !isProfileOpen && !isMemberDetailOpen && (
        <TopNavBar
          circleName={circleName || 'Our Family'}
          profileInitial={userProfile.initial}
          profileColor={userProfile.avatarColor}
          profileAvatarUrl={userProfile.avatar_url}
          hasUnreadInbox={hasUnreadInbox}
          onInboxPress={handleInboxPress}
          onCirclePress={handleCirclePress}
          onProfilePress={handleProfilePress}
        />
      )}

      {/* Subtle Offline Status Pill when device has no internet */}
      {isOffline && !isInboxOpen && !isProfileOpen && !isMemberDetailOpen && (
        <View style={styles.offlineBanner} pointerEvents="none">
          <View style={styles.offlineDot} />
          <Text style={styles.offlineBannerText} numberOfLines={1}>
            Offline · routes &amp; location cached locally
          </Text>
        </View>
      )}

      {/* Global Walk-Home Guard Banner across ALL pages when active */}
      {primaryActiveTimer && !isInboxOpen && !isProfileOpen && !isMemberDetailOpen && (
        <GlobalWalkHomeBanner
          primaryTimer={primaryActiveTimer}
          extraCount={activeSafetyTimers.length - 1}
          onPress={handleOpenGlobalWalkHome}
        />
      )}

      {isGlobalWalkHomeOpen && (
        <WalkHomeTimerModal
          visible={isGlobalWalkHomeOpen}
          onClose={() => setIsGlobalWalkHomeOpen(false)}
        />
      )}

      {/* Modern Floating Bottom Navigation Bar (Hidden when member window or modal is open) */}
      {!isMemberDetailOpen && !isInboxOpen && !isProfileOpen && (
        <BottomNavBar
          activeTab={activeTab}
          onTabChange={handleTabChange}
          alertBadgeCount={joinRequests.length}
        />
      )}

      {/* Circle Switcher Modal (Lazy-mounted when open) */}
      {isCircleSelectorOpen && (
      <CircleSelectorModal
        visible={isCircleSelectorOpen}
        onClose={() => setIsCircleSelectorOpen(false)}
        currentCircle={circleName || 'Our Family'}
        currentCircleId={circleId}
        inviteCode={activeInviteCode}
        circles={userCircles.map((c) => ({
          id: c.id,
          name: c.name,
          memberCount: c.memberCount || 4,
          description: `Circle ID: ${c.id} · ${c.role || 'Member'}`,
        }))}
        onSelectCircle={async (id, name) => {
          await switchCircle(id, name);
          showDialog({
            title: 'Switched Nest',
            message: `You are now viewing "${name}". Safe zones, alerts, and live members updated.`,
            type: 'success',
          });
        }}
        onCreateCircle={() => {
          showDialog({
            title: 'Create New Nest',
            message: 'Enter a name for your new Family Nest:',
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
                      title: 'Nest Created!',
                      message: `Created "${res.name}". Invite code: ${res.inviteCode}`,
                      type: 'success',
                    });
                  } catch (err: any) {
                    showDialog({
                      title: 'Error',
                      message: err?.message || 'Failed to create nest.',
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
            title: 'Join Family Nest',
            message: 'Enter the 6-character invite code from your family organizer:',
            type: 'prompt',
            inputPlaceholder: 'e.g. SAFE-8921',
            buttons: [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Send Request',
                onPress: async (code) => {
                  if (!code || !code.trim()) return;
                  try {
                    const res = await joinCircle(code.trim().toUpperCase());
                    showDialog({
                      title: res.status === 'ALREADY_MEMBER' ? 'Already a Member' : 'Request Sent!',
                      message:
                        res.status === 'ALREADY_MEMBER'
                          ? `Switched to "${res.name}".`
                          : `Waiting for approval to join "${res.name}". As soon as any member accepts, you will enter automatically.`,
                      type: res.status === 'ALREADY_MEMBER' ? 'success' : 'info',
                    });
                  } catch (err: any) {
                    showDialog({
                      title: 'Request Failed',
                      message: err?.message || 'Could not find a nest with that invite code.',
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

      {/* Member Detail Window (Lazy-mounted when open) */}
      {!!selectedCircleMember && (
      <MemberDetailModal
        visible={!!selectedCircleMember}
        member={selectedCircleMember}
        initialExpanded={true}
        onClose={() => {
          setSelectedCircleMember(null);
          setIsMemberDetailOpen(false);
        }}
        onOpenChat={openChatWithMember}
        onDirections={() => {
          setSelectedCircleMember(null);
          setIsMemberDetailOpen(false);
          handleTabChange('map');
        }}
      />
      )}

      {/* User Profile / Family Modal */}
      {isProfileOpen && (
      <ProfileModal
        visible={isProfileOpen}
        onClose={() => setIsProfileOpen(false)}
        userName={userProfile.name}
        userRole={userProfile.role}
        memberCount={members.length + 1}
        onReplayOnboarding={() => setShowOnboarding(true)}
      />
      )}

      {/* Inbox & Notifications Modal */}
      {isInboxOpen && (
      <InboxModal
        visible={isInboxOpen && !activeCall}
        initialChatId={pendingInboxChatId}
        onClose={() => {
          setLastInboxSeenAt(Date.now());
          setIsInboxOpen(false);
          setPendingInboxChatId(null);
        }}
      />
      )}

      {/* Vehicle Crash Detection Countdown Alarm Modal */}
      {isCrashAlarmActive && (
        <CrashAlarmModal
          visible={isCrashAlarmActive}
          features={crashFeatures}
          onCancel={cancelCrashAlarm}
          onConfirmSOS={confirmCrashSOS}
        />
      )}

      {/* Sender's Active Emergency SOS Modal (with quick message sender) */}
      {isSOSActive && (
        <EmergencySOSModal
          visible={isSOSActive}
          isAmbientStreaming={isAmbientAudioStreaming}
          onCancel={cancelSOS}
          onSendMessage={updateSosMessage}
        />
      )}

      {/* Full-Screen Incoming SOS Alarm Modal for Other Nest Members */}
      {!!incomingEmergency && incomingEmergency.userId !== deviceId && (
        <IncomingSosAlarmModal
          visible={true}
          emergency={incomingEmergency}
          onSilence={silenceIncomingSOS}
          onOpenMap={() => {
            silenceIncomingSOS();
            handleTabChange('map');
          }}
        />
      )}

      {/* First-Time Setup Replay (handled via top-level gate on fresh sign-in) */}

      {/* In-App Family VoIP Voice Call Overlay (WebRTC + Firebase Firestore Signaling) */}
      <CallModal
        call={activeCall}
        currentUserId={deviceId}
        voipState={voipState}
        isMuted={isCallMuted}
        isSpeaker={isCallSpeaker}
        onToggleMute={toggleCallMute}
        onToggleSpeaker={toggleCallSpeaker}
        onAccept={acceptIncomingCall}
        onDecline={declineIncomingCall}
        onEnd={endActiveCall}
      />

      {/* Animated Thread-to-Logo Launch Splash */}
      {!splashDone && (
        <AnimatedLogoSplash ready={isAppReady} showLoadingHint={true} onFinish={() => setSplashDone(true)} />
      )}
    </SafeAreaView>
  );
};

export default function App() {
  return (
    <AppErrorBoundary>
      <GuardianProvider>
        <AppDialogProvider>
          <MainNavigation />
        </AppDialogProvider>
      </GuardianProvider>
    </AppErrorBoundary>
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
  tabPane: {
    flex: 1,
  },
  tabHidden: {
    display: 'none',
  },
  offlineBanner: {
    position: 'absolute',
    top: Platform.OS === 'android' ? (RNStatusBar.currentHeight || 28) + 64 : 110,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(15, 23, 42, 0.88)',
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.45)',
    zIndex: 44,
    elevation: 6,
  },
  offlineDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#F59E0B',
  },
  offlineBannerText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11.5,
    color: '#F8FAFC',
  },
  globalWalkHomeBanner: {
    position: 'absolute',
    top: Platform.OS === 'android' ? (RNStatusBar.currentHeight || 28) + 64 : 112,
    left: 16,
    right: 16,
    backgroundColor: '#D97706',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.22,
    shadowRadius: 10,
    elevation: 8,
    zIndex: 45,
  },
  globalWalkHomeBannerEsc: {
    backgroundColor: '#DC2626',
  },
  walkBannerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  walkBannerDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#FFFFFF',
  },
  walkBannerTitle: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 11,
    color: 'rgba(255,255,255,0.92)',
    letterSpacing: 0.6,
  },
  walkBannerSub: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 13.5,
    color: '#FFFFFF',
  },
  walkBannerRight: {
    alignItems: 'flex-end',
  },
  walkBannerCountdown: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 15,
    color: '#FFFFFF',
  },
  walkBannerOpen: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 10.5,
    color: 'rgba(255,255,255,0.9)',
  },
});
