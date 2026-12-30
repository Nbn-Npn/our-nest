import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  StatusBar,
  Switch,
  Image,
  ActivityIndicator,
  Linking,
} from 'react-native';
import Svg, { Path, Circle, Rect } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { Audio } from 'expo-av';
import { useAppDialog } from '../components/AppDialog';
import { KeyboardSafeView, useKeyboardHeight } from '../components/KeyboardSafeView';
import { useAppTheme, useThemedStyles } from '../theme';
import { useGuardian } from '../../context/GuardianContext';
import { FirebaseService, getDmThreadId } from '../../core/firebase';
import AsyncStorage from '@react-native-async-storage/async-storage';

interface InboxModalProps {
  visible: boolean;
  onClose: () => void;
  initialChatId?: string | null;
}

interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderInitial: string;
  avatarColor: string;
  avatarUrl?: string;
  messageType?: 'text' | 'image' | 'voice';
  text: string;
  imageUrl?: string;
  audioUrl?: string;
  audioDurationSec?: number;
  timestamp: string;
  isMe: boolean;
}

interface ChatThread {
  id: string;
  name: string;
  isGroup: boolean;
  peerUserId?: string;
  peerPhone?: string;
  memberCount?: number;
  initial: string;
  avatarColor: string;
  avatarUrl?: string;
  statusText: string;
  unreadCount: number;
  messages: ChatMessage[];
}

const SUGGESTED_REPLIES = [
  'On my way',
  'Where are you?',
  'Love you',
  'Call me when free',
  'Safe and sound',
];

function formatDurationSec(sec: number): string {
  const safe = Math.max(0, Math.round(sec || 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export const InboxModal: React.FC<InboxModalProps> = ({ visible, onClose, initialChatId }) => {
  const { showDialog } = useAppDialog();
  const keyboardHeight = useKeyboardHeight();
  const { isDark, colors: themeColors } = useAppTheme();
  const styles = useThemedStyles(baseStyles);
  const {
    deviceId,
    circleId,
    members,
    messages: liveCircleMessages,
    sendMessage: sendLiveMessage,
    clearMessages: clearLiveMessages,
    userProfile,
    circleName,
    startMemberCall,
  } = useGuardian();

  const [chats, setChats] = useState<ChatThread[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(initialChatId || null);

  useEffect(() => {
    if (visible && initialChatId) {
      setActiveChatId(initialChatId);
      setShowChatSettings(false);
    } else if (!visible) {
      setActiveChatId(null);
      setShowChatSettings(false);
    }
  }, [visible, initialChatId]);
  const [inputText, setInputText] = useState('');
  const [showChatSettings, setShowChatSettings] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [viewingImageUrl, setViewingImageUrl] = useState<string | null>(null);
  const [failedImageIds, setFailedImageIds] = useState<Record<string, boolean>>({});

  // Voice Note Recording & Playback state (ALL hooks before early return)
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [isSendingVoice, setIsSendingVoice] = useState(false);
  const [playingMessageId, setPlayingMessageId] = useState<string | null>(null);
  const recordingRef = useRef<Audio.Recording | null>(null);
  const recordingTimerRef = useRef<any>(null);
  const soundRef = useRef<Audio.Sound | null>(null);

  useEffect(() => {
    return () => {
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      if (recordingRef.current) {
        recordingRef.current.stopAndUnloadAsync().catch(() => {});
        recordingRef.current = null;
      }
      if (soundRef.current) {
        soundRef.current.unloadAsync().catch(() => {});
        soundRef.current = null;
      }
    };
  }, []);

  const formatMsgTime = (rawTs: any): string => {
    const num =
      typeof rawTs === 'number' && Number.isFinite(rawTs)
        ? rawTs
        : rawTs
        ? new Date(rawTs).getTime()
        : Date.now();
    const d = new Date(Number.isFinite(num) ? num : Date.now());
    let hours = d.getHours();
    const minutes = d.getMinutes().toString().padStart(2, '0');
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12 || 12;
    return `${hours}:${minutes} ${ampm}`;
  };

  // Build real threads dynamically from active circle members + real-time Firebase messages
  useEffect(() => {
    const memberAvatarById = new Map<string, string>();
    members.forEach((mem) => {
      if (mem.user_id && mem.avatar_url) {
        memberAvatarById.set(mem.user_id, mem.avatar_url);
      }
    });
    const mapCloudMsg = (m: any): ChatMessage => {
      const isMe = m.senderId === deviceId;
      return {
        id: m.id,
        senderId: m.senderId,
        senderName: isMe ? 'YOU' : (m.senderName || 'Member'),
        senderInitial:
          m.avatarInitial ||
          (isMe ? (userProfile?.initial || 'M') : (m.senderName || 'M').charAt(0).toUpperCase()),
        avatarColor: m.avatarColor || (isMe ? (userProfile?.avatarColor || '#2F5FD0') : '#2F5FD0'),
        avatarUrl: isMe ? userProfile?.avatar_url : (m.avatarUrl || memberAvatarById.get(m.senderId)),
        messageType: m.messageType || (m.audioUrl ? 'voice' : m.imageUrl ? 'image' : 'text'),
        text: m.text || '',
        imageUrl: m.imageUrl,
        audioUrl: m.audioUrl,
        audioDurationSec: typeof m.audioDurationSec === 'number' ? m.audioDurationSec : undefined,
        timestamp: formatMsgTime(m.timestamp || m.createdAt),
        isMe,
      };
    };

    const groupMsgs = (liveCircleMessages || [])
      .filter((m) => !m.threadId || m.threadId === 'group')
      .map(mapCloudMsg);

    const groupThread: ChatThread = {
      id: 'group',
      name: circleName ? `${circleName} Group` : 'Family Group Chat',
      isGroup: true,
      memberCount: members.length + 1,
      initial: 'G',
      avatarColor: '#2F5FD0',
      statusText: `${members.length + 1} ${members.length === 0 ? 'member' : 'members'} · Firebase Live`,
      unreadCount: 0,
      messages: groupMsgs,
    };

    const directThreads: ChatThread[] = members
      .filter((m) => m.user_id && m.user_id !== deviceId)
      .map((m) => {
        const canonicalId = getDmThreadId(deviceId || 'me', m.user_id);
        const legacyIdA = `dm_${m.user_id}`;
        const legacyIdB = `dm_${deviceId}`;
        const threadMsgs = (liveCircleMessages || [])
          .filter(
            (msg) =>
              msg.threadId === canonicalId ||
              (msg.threadId === legacyIdA && (msg.senderId === deviceId || msg.senderId === m.user_id)) ||
              (msg.threadId === legacyIdB && (msg.senderId === m.user_id || msg.recipientId === m.user_id))
          )
          .map(mapCloudMsg);
        return {
          id: canonicalId,
          peerUserId: m.user_id,
          peerPhone: m.phone_number || undefined,
          name: m.name,
          isGroup: false,
          initial: m.avatar_initial || (m.name || 'M').charAt(0).toUpperCase(),
          avatarColor: m.color || '#2F5FD0',
          avatarUrl: m.avatar_url || undefined,
          statusText: m.status_text || m.location_name || 'In Nest',
          unreadCount: 0,
          messages: threadMsgs,
        };
      });

    setChats([groupThread, ...directThreads]);
  }, [liveCircleMessages, userProfile, circleName, members, deviceId]);

  // Group & Direct Chat Settings Toggles (persisted in AsyncStorage)
  const [groupMute, setGroupMute] = useState(false);
  const [groupSosOverride, setGroupSosOverride] = useState(true);
  const [groupDrivingAlerts, setGroupDrivingAlerts] = useState(true);
  const [groupLiveLocation, setGroupLiveLocation] = useState(true);

  const [directMute, setDirectMute] = useState(false);
  const [directSosOverride, setDirectSosOverride] = useState(true);
  const [directCheckInAlerts, setDirectCheckInAlerts] = useState(true);
  const [directDrivingAlerts, setDirectDrivingAlerts] = useState(true);

  useEffect(() => {
    AsyncStorage.getItem('@safefamily_chat_settings')
      .then((raw) => {
        if (!raw) return;
        const s = JSON.parse(raw);
        if (s.groupMute !== undefined) setGroupMute(Boolean(s.groupMute));
        if (s.groupSosOverride !== undefined) setGroupSosOverride(Boolean(s.groupSosOverride));
        if (s.groupDrivingAlerts !== undefined) setGroupDrivingAlerts(Boolean(s.groupDrivingAlerts));
        if (s.groupLiveLocation !== undefined) setGroupLiveLocation(Boolean(s.groupLiveLocation));
        if (s.directMute !== undefined) setDirectMute(Boolean(s.directMute));
        if (s.directSosOverride !== undefined) setDirectSosOverride(Boolean(s.directSosOverride));
        if (s.directCheckInAlerts !== undefined) setDirectCheckInAlerts(Boolean(s.directCheckInAlerts));
        if (s.directDrivingAlerts !== undefined) setDirectDrivingAlerts(Boolean(s.directDrivingAlerts));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    AsyncStorage.setItem(
      '@safefamily_chat_settings',
      JSON.stringify({
        groupMute,
        groupSosOverride,
        groupDrivingAlerts,
        groupLiveLocation,
        directMute,
        directSosOverride,
        directCheckInAlerts,
        directDrivingAlerts,
      })
    ).catch(() => {});
  }, [
    groupMute,
    groupSosOverride,
    groupDrivingAlerts,
    groupLiveLocation,
    directMute,
    directSosOverride,
    directCheckInAlerts,
    directDrivingAlerts,
  ]);

  const chatScrollRef = useRef<ScrollView | null>(null);

  useEffect(() => {
    if (activeChatId && !showChatSettings && chatScrollRef.current) {
      setTimeout(() => {
        chatScrollRef.current?.scrollToEnd({ animated: true });
      }, 150);
    }
  }, [activeChatId, showChatSettings]);

  if (!visible) return null;

  const currentChat = chats.find((c) => c.id === activeChatId);

  const handleOpenChat = (chatId: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setActiveChatId(chatId);
    setShowChatSettings(false);
    setChats((prev) =>
      prev.map((c) => (c.id === chatId ? { ...c, unreadCount: 0 } : c))
    );
  };

  const handleClearHistory = () => {
    showDialog({
      title: 'Clear Chat History',
      message: `Are you sure you want to clear all messages in this ${currentChat?.isGroup ? 'group chat' : 'conversation'}?`,
      type: 'danger',
      buttons: [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear',
          style: 'destructive',
          onPress: async () => {
            if (!activeChatId) return;
            await clearLiveMessages(activeChatId).catch(() => {});
            setChats((prev) =>
              prev.map((c) =>
                c.id === activeChatId ? { ...c, messages: [] } : c
              )
            );
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          },
        },
      ],
    });
  };

  const handlePickImage = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        showDialog({
          title: 'Photo Library Permission Required',
          message: 'SafeFamily needs access to your photos so you can send photos in family chat.',
          type: 'warning',
        });
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        quality: 0.7,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        const localUri = asset.uri;
        setIsUploadingImage(true);

        const targetCircleId = circleId;
        if (!targetCircleId) {
          setIsUploadingImage(false);
          showDialog({ title: 'No Active Nest', message: 'Create or join a nest first.', type: 'warning' });
          return;
        }
        const cloudUrl = await FirebaseService.uploadChatImage(targetCircleId, localUri);

        await handleSendMessage(undefined, cloudUrl);
        setIsUploadingImage(false);
      }
    } catch (err: any) {
      setIsUploadingImage(false);
      showDialog({
        title: 'Photo Upload Failed',
        message: err?.message || 'Could not send photo. Please try again.',
        type: 'danger',
      });
    }
  };

  const handleStartVoiceRecording = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      const perm = await Audio.requestPermissionsAsync();
      if (!perm.granted) {
        showDialog({
          title: 'Microphone Permission Needed',
          message: 'Allow microphone access to record and send voice notes in family chat.',
          type: 'warning',
        });
        return;
      }
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
      });
      const { recording } = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.LOW_QUALITY
      );
      recordingRef.current = recording;
      setRecordingSec(0);
      setIsRecording(true);
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = setInterval(() => {
        setRecordingSec((s) => s + 1);
      }, 1000);
    } catch (err: any) {
      setIsRecording(false);
      showDialog({
        title: 'Could Not Start Recording',
        message: err?.message || 'Please check microphone permissions and try again.',
        type: 'danger',
      });
    }
  };

  const handleCancelVoiceRecording = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    if (recordingRef.current) {
      await recordingRef.current.stopAndUnloadAsync().catch(() => {});
      recordingRef.current = null;
    }
    setIsRecording(false);
    setRecordingSec(0);
  };

  const handleSendVoiceNote = async () => {
    if (!recordingRef.current || !activeChatId || !circleId) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    const duration = Math.max(1, recordingSec);
    setIsRecording(false);
    setRecordingSec(0);
    setIsSendingVoice(true);

    try {
      const rec = recordingRef.current;
      recordingRef.current = null;
      await rec.stopAndUnloadAsync();
      const uri = rec.getURI();
      await Audio.setAudioModeAsync({ allowsRecordingIOS: false, playsInSilentModeIOS: true });
      if (!uri) throw new Error('No audio recorded.');

      const audioUrl = await FirebaseService.uploadChatAudio(circleId, uri);
      const targetChat = chats.find((c) => c.id === activeChatId);
      const threadId = targetChat?.isGroup ? 'group' : (targetChat?.id || 'group');
      const recipientId = targetChat?.isGroup ? undefined : targetChat?.peerUserId;

      await sendLiveMessage('Voice note', undefined, threadId, recipientId, {
        messageType: 'voice',
        audioUrl,
        audioDurationSec: duration,
      });
      setTimeout(() => {
        chatScrollRef.current?.scrollToEnd({ animated: true });
      }, 150);
    } catch (err: any) {
      showDialog({
        title: 'Voice Note Failed',
        message: err?.message || 'Could not send voice note. Please try again.',
        type: 'danger',
      });
    } finally {
      setIsSendingVoice(false);
    }
  };

  const handleTogglePlayVoice = async (msg: ChatMessage) => {
    if (!msg.audioUrl) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      if (playingMessageId === msg.id && soundRef.current) {
        await soundRef.current.stopAsync().catch(() => {});
        await soundRef.current.unloadAsync().catch(() => {});
        soundRef.current = null;
        setPlayingMessageId(null);
        return;
      }
      if (soundRef.current) {
        await soundRef.current.unloadAsync().catch(() => {});
        soundRef.current = null;
      }
      await Audio.setAudioModeAsync({ allowsRecordingIOS: false, playsInSilentModeIOS: true });
      const { sound } = await Audio.Sound.createAsync(
        { uri: msg.audioUrl },
        { shouldPlay: true }
      );
      soundRef.current = sound;
      setPlayingMessageId(msg.id);
      sound.setOnPlaybackStatusUpdate((status: any) => {
        if (status?.didJustFinish) {
          setPlayingMessageId(null);
          sound.unloadAsync().catch(() => {});
          if (soundRef.current === sound) soundRef.current = null;
        }
      });
    } catch (err: any) {
      setPlayingMessageId(null);
      showDialog({
        title: 'Playback Error',
        message: err?.message || 'Could not play this voice note.',
        type: 'warning',
      });
    }
  };

  const handleCallPeer = () => {
    if (!currentChat || currentChat.isGroup || !currentChat.peerUserId) return;
    const peerMember = members.find((m) => m.user_id === currentChat.peerUserId);
    if (!peerMember) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    const buttons: any[] = [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'In-App Call',
        onPress: async () => {
          try {
            onClose();
            await startMemberCall(peerMember);
          } catch (err: any) {
            showDialog({ title: 'Call Failed', message: err?.message || 'Could not place call.', type: 'danger' });
          }
        },
      },
    ];
    if (peerMember.phone_number) {
      buttons.push({
        text: 'Phone Dial',
        onPress: () => Linking.openURL(`tel:${peerMember.phone_number}`).catch(() => {}),
      });
    }
    showDialog({
      title: `Call ${peerMember.name}`,
      message: peerMember.phone_number
        ? `Choose how you want to reach ${peerMember.name}:`
        : `Start an in-app OUR NEST voice call with ${peerMember.name}?`,
      type: 'info',
      buttons,
    });
  };

  const handleSendMessage = async (textToSend?: string, imageUrl?: string) => {
    const msg = (textToSend !== undefined ? textToSend : inputText).trim();
    if ((!msg && !imageUrl) || !activeChatId) return;

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setInputText('');

    const targetChat = chats.find((c) => c.id === activeChatId);
    const threadId = targetChat?.isGroup ? 'group' : (targetChat?.id || 'group');
    const recipientId = targetChat?.isGroup ? undefined : targetChat?.peerUserId;

    try {
      await sendLiveMessage(msg || (imageUrl ? 'Photo' : ''), imageUrl, threadId, recipientId, {
        messageType: imageUrl ? 'image' : 'text',
      });
    } catch (err: any) {
      if (textToSend === undefined && msg) setInputText(msg);
      showDialog({
        title: 'Message Not Sent',
        message: err?.message || 'Could not send message. Please check your connection.',
        type: 'danger',
      });
    }
    setTimeout(() => {
      chatScrollRef.current?.scrollToEnd({ animated: true });
    }, 100);
  };

  const totalUnreadChatCount = chats.reduce((acc, c) => acc + c.unreadCount, 0);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={false}
      statusBarTranslucent={true}
      onRequestClose={() => {
        if (viewingImageUrl) {
          setViewingImageUrl(null);
        } else if (showChatSettings) {
          setShowChatSettings(false);
        } else if (activeChatId) {
          if (isRecording) handleCancelVoiceRecording().catch(() => {});
          setActiveChatId(null);
        } else {
          if (isRecording) handleCancelVoiceRecording().catch(() => {});
          onClose();
        }
      }}
    >
      <StatusBar
        barStyle={isDark ? 'light-content' : 'dark-content'}
        backgroundColor={isDark ? themeColors.surface : '#FFFFFF'}
        translucent={true}
      />
      <View style={[styles.container, isDark && { backgroundColor: themeColors.background }]}>
        {/* ========================================================== */}
        {/* HEADER                                                     */}
        {/* ========================================================== */}
        <View style={[styles.header, isDark && { backgroundColor: themeColors.surface, borderBottomColor: themeColors.border }]}>
          <TouchableOpacity
            style={[styles.backButton, isDark && { backgroundColor: themeColors.surfaceAlt }]}
            onPress={() => {
              if (showChatSettings) {
                setShowChatSettings(false);
              } else if (activeChatId) {
                setActiveChatId(null);
              } else {
                onClose();
              }
            }}
            activeOpacity={0.7}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={themeColors.textPrimary} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
              <Path d="m15 18-6-6 6-6" />
            </Svg>
          </TouchableOpacity>

          <View style={styles.headerTitleCol}>
            <View style={styles.titleRow}>
              <Text style={[styles.headerTitle, isDark && { color: themeColors.textPrimary }]}>
                {showChatSettings
                  ? (currentChat?.isGroup ? 'Group Settings' : 'Chat Settings')
                  : (activeChatId && currentChat ? currentChat.name : 'Inbox')}
              </Text>
              {!activeChatId && totalUnreadChatCount > 0 && (
                <View style={styles.unreadHeaderBadge}>
                  <Text style={styles.unreadHeaderBadgeText}>{totalUnreadChatCount} new</Text>
                </View>
              )}
            </View>
            <Text style={styles.headerSub}>
              {showChatSettings
                ? (currentChat?.isGroup ? 'Family Nest members & permissions' : `Preferences for ${currentChat?.name}`)
                : (activeChatId && currentChat ? currentChat.statusText : 'Direct messages & nest group chat')}
            </Text>
          </View>

          {/* Right Header Action: Settings Gear in Chat, Done in Settings, or spacer on root Inbox */}
          {!activeChatId ? (
            <View style={{ width: 32 }} />
          ) : showChatSettings ? (
            <TouchableOpacity
              onPress={() => setShowChatSettings(false)}
              style={styles.doneBtn}
              activeOpacity={0.7}
            >
              <Text style={styles.doneBtnText}>Done</Text>
            </TouchableOpacity>
          ) : (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              {currentChat && !currentChat.isGroup && (
                <TouchableOpacity
                  onPress={handleCallPeer}
                  style={styles.settingsHeaderBtn}
                  activeOpacity={0.7}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#0F7F72" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                    <Path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z" />
                  </Svg>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  setShowChatSettings(true);
                }}
                style={styles.settingsHeaderBtn}
                activeOpacity={0.7}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Svg width={21} height={21} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                  <Circle cx="12" cy="12" r="3" />
                  <Path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
                </Svg>
              </TouchableOpacity>
            </View>
          )}
        </View>

        {/* ========================================================== */}
        {/* VIEW 1: INBOX CONVERSATION LIST (GROUP & DIRECT CHATS)     */}
        {/* ========================================================== */}
        {!activeChatId && (
          <ScrollView style={styles.list} contentContainerStyle={styles.listContent} showsVerticalScrollIndicator={false}>
            {/* Section: Circle Group Chat */}
            <Text style={styles.chatSectionHeader}>NEST GROUP CHAT</Text>
            {chats.filter((c) => c.isGroup).map((chat) => {
              const lastMsg = chat.messages[chat.messages.length - 1];
              return (
                <TouchableOpacity
                  key={chat.id}
                  style={[styles.chatCard, styles.groupChatCard]}
                  onPress={() => handleOpenChat(chat.id)}
                  activeOpacity={0.85}
                >
                  <View style={[styles.chatAvatarCircle, { backgroundColor: chat.avatarColor }]}>
                    <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round">
                      <Path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                      <Circle cx="9" cy="7" r="4" />
                      <Path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                      <Path d="M16 3.13a4 4 0 0 1 0 7.75" />
                    </Svg>
                  </View>

                  <View style={styles.chatInfoCol}>
                    <View style={styles.chatTopRow}>
                      <Text style={styles.chatContactName}>{chat.name}</Text>
                      <Text style={styles.chatTimestamp}>{lastMsg?.timestamp || ''}</Text>
                    </View>

                    <View style={styles.chatSnippetRow}>
                      {lastMsg ? (
                        <>
                          <Text style={styles.groupSnippetSender}>
                            {lastMsg.isMe ? 'You: ' : `${lastMsg.senderName}: `}
                          </Text>
                          <Text style={styles.chatSnippetText} numberOfLines={1}>
                            {lastMsg.messageType === 'voice' ? 'Voice note' : lastMsg.text}
                          </Text>
                        </>
                      ) : (
                        <Text style={styles.chatSnippetText} numberOfLines={1}>
                          Tap to start chatting with your family
                        </Text>
                      )}
                    </View>

                    <Text style={styles.groupMetaText}>
                      {members.length + 1} {members.length + 1 === 1 ? 'Nest Member' : 'Nest Members'} · Active
                    </Text>
                  </View>

                  {chat.unreadCount > 0 && (
                    <View style={styles.chatUnreadBadge}>
                      <Text style={styles.chatUnreadBadgeText}>{chat.unreadCount}</Text>
                    </View>
                  )}
                </TouchableOpacity>
              );
            })}

            {/* Section: Direct Messages */}
            <Text style={[styles.chatSectionHeader, { marginTop: 18 }]}>DIRECT MESSAGES</Text>
            {chats.filter((c) => !c.isGroup).length === 0 ? (
              <View style={styles.emptyDmCard}>
                <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                  <Path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                  <Circle cx="9" cy="7" r="4" />
                  <Path d="M19 8v6M22 11h-6" />
                </Svg>
                <Text style={styles.emptyDmTitle}>No other members yet</Text>
                <Text style={styles.emptyDmSub}>
                  Share your nest invite code so family members can join, chat, send voice notes, and call each other.
                </Text>
              </View>
            ) : (
              chats.filter((c) => !c.isGroup).map((chat) => {
              const lastMsg = chat.messages[chat.messages.length - 1];
              return (
                <TouchableOpacity
                  key={chat.id}
                  style={styles.chatCard}
                  onPress={() => handleOpenChat(chat.id)}
                  activeOpacity={0.85}
                >
                  <View style={{ position: 'relative' }}>
                    <View style={[styles.chatAvatarCircle, { backgroundColor: chat.avatarColor, overflow: 'hidden' }]}>
                      {chat.avatarUrl ? (
                        <Image source={{ uri: chat.avatarUrl }} style={StyleSheet.absoluteFillObject} resizeMode="cover" />
                      ) : (
                        <Text style={styles.chatAvatarText}>{chat.initial}</Text>
                      )}
                    </View>
                    <View style={styles.onlineStatusDot} />
                  </View>

                  <View style={styles.chatInfoCol}>
                    <View style={styles.chatTopRow}>
                      <Text style={styles.chatContactName}>{chat.name}</Text>
                      <Text style={styles.chatTimestamp}>{lastMsg?.timestamp || ''}</Text>
                    </View>

                    <Text style={styles.chatSnippetText} numberOfLines={1}>
                      {lastMsg?.isMe ? 'You: ' : ''}{lastMsg?.text || ''}
                    </Text>

                    <Text style={styles.directSubText}>{chat.statusText}</Text>
                  </View>

                  {chat.unreadCount > 0 && (
                    <View style={styles.chatUnreadBadge}>
                      <Text style={styles.chatUnreadBadgeText}>{chat.unreadCount}</Text>
                    </View>
                  )}
                </TouchableOpacity>
              );
            }))}
          </ScrollView>
        )}

        {/* ========================================================== */}
        {/* VIEW 2: ACTIVE CONVERSATION SCREEN (GROUP & 1-ON-1)        */}
        {/* ========================================================== */}
        {activeChatId && currentChat && !showChatSettings && (
          <KeyboardSafeView style={{ flex: 1 }}>
            {/* Messages Feed */}
            <ScrollView
              ref={chatScrollRef}
              style={styles.messageList}
              contentContainerStyle={styles.messageListContent}
              showsVerticalScrollIndicator={false}
            >
              <View style={styles.secureBanner}>
                <Svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="#64748B" strokeWidth={2}>
                  <Rect x={3} y={11} width={18} height={11} rx={2} ry={2} />
                  <Path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </Svg>
                <Text style={styles.secureBannerText}>
                  Messages are end-to-end encrypted within your Family Nest
                </Text>
              </View>

              {currentChat.messages.length === 0 && (
                <View style={styles.emptyThreadCard}>
                  <Text style={styles.emptyThreadText}>
                    No messages yet. Say hello or tap the mic to send a voice note.
                  </Text>
                </View>
              )}

              {currentChat.messages.map((m) => {
                const isVoice = m.messageType === 'voice' || Boolean(m.audioUrl);
                const isPlaying = playingMessageId === m.id;
                if (m.isMe) {
                  return (
                    <View key={m.id} style={styles.myBubbleRow}>
                      <View style={styles.myBubble}>
                        {m.imageUrl ? (
                          failedImageIds[m.id] || m.imageUrl.startsWith('file://') ? (
                            <View style={styles.brokenImageBoxMe}>
                              <Text style={styles.brokenImageTextMe}>Photo unavailable</Text>
                            </View>
                          ) : (
                            <TouchableOpacity activeOpacity={0.9} onPress={() => setViewingImageUrl(m.imageUrl || null)}>
                              <Image
                                source={{ uri: m.imageUrl }}
                                style={styles.bubbleImage}
                                resizeMode="cover"
                                onError={() => setFailedImageIds((prev) => ({ ...prev, [m.id]: true }))}
                              />
                            </TouchableOpacity>
                          )
                        ) : null}
                        {isVoice && m.audioUrl ? (
                          <TouchableOpacity
                            style={styles.voiceBubbleRow}
                            onPress={() => handleTogglePlayVoice(m)}
                            activeOpacity={0.8}
                          >
                            <View style={styles.voicePlayBtnMe}>
                              <Svg width={14} height={14} viewBox="0 0 24 24" fill="#2F5FD0">
                                {isPlaying ? (
                                  <Path d="M6 4h4v16H6zM14 4h4v16h-4z" />
                                ) : (
                                  <Path d="M8 5v14l11-7z" />
                                )}
                              </Svg>
                            </View>
                            <View style={styles.voiceWaveRow}>
                              {[8, 14, 18, 10, 16, 12, 19, 9, 13, 11].map((h, idx) => (
                                <View
                                  key={idx}
                                  style={[styles.voiceBarMe, { height: h, opacity: isPlaying ? 1 : 0.72 }]}
                                />
                              ))}
                            </View>
                            <Text style={styles.voiceDurMe}>{formatDurationSec(m.audioDurationSec || 0)}</Text>
                          </TouchableOpacity>
                        ) : null}
                        {!isVoice && m.text && m.text !== 'Photo' && m.text !== '📷 Photo' ? (
                          <Text style={styles.myBubbleText}>{m.text}</Text>
                        ) : null}
                        <Text style={styles.myBubbleTime}>{m.timestamp}</Text>
                      </View>
                    </View>
                  );
                }

                return (
                  <View key={m.id} style={styles.otherBubbleRow}>
                    <View style={[styles.bubbleAvatar, { backgroundColor: m.avatarColor, overflow: 'hidden' }]}>
                      {m.avatarUrl ? (
                        <Image source={{ uri: m.avatarUrl }} style={StyleSheet.absoluteFillObject} resizeMode="cover" />
                      ) : (
                        <Text style={styles.bubbleAvatarText}>{m.senderInitial}</Text>
                      )}
                    </View>

                    <View style={styles.otherBubble}>
                      {currentChat.isGroup && (
                        <Text style={[styles.bubbleSenderName, { color: m.avatarColor }]}>
                          {m.senderName}
                        </Text>
                      )}
                      {m.imageUrl ? (
                        failedImageIds[m.id] || m.imageUrl.startsWith('file://') ? (
                          <View style={styles.brokenImageBoxOther}>
                            <Text style={styles.brokenImageTextOther}>Photo unavailable</Text>
                          </View>
                        ) : (
                          <TouchableOpacity activeOpacity={0.9} onPress={() => setViewingImageUrl(m.imageUrl || null)}>
                            <Image
                              source={{ uri: m.imageUrl }}
                              style={styles.bubbleImage}
                              resizeMode="cover"
                              onError={() => setFailedImageIds((prev) => ({ ...prev, [m.id]: true }))}
                            />
                          </TouchableOpacity>
                        )
                      ) : null}
                      {isVoice && m.audioUrl ? (
                        <TouchableOpacity
                          style={styles.voiceBubbleRow}
                          onPress={() => handleTogglePlayVoice(m)}
                          activeOpacity={0.8}
                        >
                          <View style={styles.voicePlayBtnOther}>
                            <Svg width={14} height={14} viewBox="0 0 24 24" fill="#FFFFFF">
                              {isPlaying ? (
                                <Path d="M6 4h4v16H6zM14 4h4v16h-4z" />
                              ) : (
                                <Path d="M8 5v14l11-7z" />
                              )}
                            </Svg>
                          </View>
                          <View style={styles.voiceWaveRow}>
                            {[8, 14, 18, 10, 16, 12, 19, 9, 13, 11].map((h, idx) => (
                              <View
                                key={idx}
                                style={[styles.voiceBarOther, { height: h, opacity: isPlaying ? 1 : 0.65 }]}
                              />
                            ))}
                          </View>
                          <Text style={styles.voiceDurOther}>{formatDurationSec(m.audioDurationSec || 0)}</Text>
                        </TouchableOpacity>
                      ) : null}
                      {!isVoice && m.text && m.text !== 'Photo' && m.text !== '📷 Photo' ? (
                        <Text style={styles.otherBubbleText}>{m.text}</Text>
                      ) : null}
                      <Text style={styles.otherBubbleTime}>{m.timestamp}</Text>
                    </View>
                  </View>
                );
              })}
            </ScrollView>

            {/* Quick Suggested Replies */}
            <View style={styles.suggestedRepliesWrapper}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.suggestedChips}>
                {SUGGESTED_REPLIES.map((reply) => (
                  <TouchableOpacity
                    key={reply}
                    style={styles.suggestedChip}
                    onPress={() => handleSendMessage(reply)}
                    activeOpacity={0.75}
                  >
                    <Text style={styles.suggestedChipText}>{reply}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>

            {/* Input Row (Text + Photo + Voice Note Recording) */}
            <View style={[styles.inputContainer, { paddingBottom: keyboardHeight > 0 ? 8 : 24 }]}>
              {isRecording ? (
                <View style={styles.recordingBar}>
                  <TouchableOpacity onPress={handleCancelVoiceRecording} style={styles.cancelRecBtn} activeOpacity={0.75}>
                    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#DC2626" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
                      <Path d="M18 6L6 18M6 6l12 12" />
                    </Svg>
                  </TouchableOpacity>
                  <View style={styles.recStatusWrap}>
                    <View style={styles.recPulseDot} />
                    <Text style={styles.recTimerText}>Recording · {formatDurationSec(recordingSec)}</Text>
                  </View>
                  <TouchableOpacity onPress={handleSendVoiceNote} style={[styles.sendButton, styles.sendButtonActive]} activeOpacity={0.85}>
                    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
                      <Path d="m22 2-7 20-4-9-9-4Z" />
                      <Path d="M22 2 11 13" />
                    </Svg>
                  </TouchableOpacity>
                </View>
              ) : (
                <>
                  <TouchableOpacity
                    style={styles.attachButton}
                    onPress={handlePickImage}
                    activeOpacity={0.7}
                    disabled={isUploadingImage || isSendingVoice}
                  >
                    {isUploadingImage ? (
                      <ActivityIndicator size="small" color="#2F5FD0" />
                    ) : (
                      <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="#64748B" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                        <Rect width="18" height="18" x="3" y="3" rx="4" ry="4" />
                        <Circle cx="9" cy="9" r="2" />
                        <Path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
                      </Svg>
                    )}
                  </TouchableOpacity>

                  <TextInput
                    style={[
                      styles.chatTextInput,
                      isDark && { backgroundColor: themeColors.inputBg, color: themeColors.textPrimary, borderColor: themeColors.border },
                    ]}
                    placeholder={
                      isSendingVoice
                        ? 'Sending voice note...'
                        : isUploadingImage
                        ? 'Uploading photo...'
                        : `Message ${currentChat.name}...`
                    }
                    placeholderTextColor="#94A3B8"
                    value={inputText}
                    onChangeText={setInputText}
                    onSubmitEditing={() => handleSendMessage()}
                    returnKeyType="send"
                  />

                  {inputText.trim().length > 0 ? (
                    <TouchableOpacity
                      style={[styles.sendButton, styles.sendButtonActive]}
                      onPress={() => handleSendMessage()}
                      activeOpacity={0.8}
                    >
                      <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
                        <Path d="m22 2-7 20-4-9-9-4Z" />
                        <Path d="M22 2 11 13" />
                      </Svg>
                    </TouchableOpacity>
                  ) : (
                    <TouchableOpacity
                      style={[styles.sendButton, { backgroundColor: '#0F7F72' }]}
                      onPress={handleStartVoiceRecording}
                      activeOpacity={0.8}
                      disabled={isSendingVoice}
                    >
                      {isSendingVoice ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                          <Path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                          <Path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v4M8 23h8" />
                        </Svg>
                      )}
                    </TouchableOpacity>
                  )}
                </>
              )}
            </View>
          </KeyboardSafeView>
        )}

        {/* ========================================================== */}
        {/* VIEW 3: SETTINGS VIEW (GROUP SETTINGS OR CHAT SETTINGS)   */}
        {/* ========================================================== */}
        {activeChatId && currentChat && showChatSettings && (
          <ScrollView
            style={styles.settingsScroll}
            contentContainerStyle={[styles.settingsScrollContent, { flexGrow: 1 }]}
            showsVerticalScrollIndicator={false}
            nestedScrollEnabled={true}
          >
            {/* Profile Header Card */}
            <View style={styles.settingsHeaderCard}>
              <View style={[styles.settingsAvatarCircle, { backgroundColor: currentChat.avatarColor, overflow: 'hidden' }]}>
                {!currentChat.isGroup && currentChat.avatarUrl ? (
                  <Image source={{ uri: currentChat.avatarUrl }} style={StyleSheet.absoluteFillObject} resizeMode="cover" />
                ) : currentChat.isGroup ? (
                  <Text style={{ fontSize: 36, color: '#FFFFFF', fontFamily: 'Fredoka-Bold' }}>{currentChat.initial}</Text>
                ) : (
                  <Text style={styles.settingsAvatarText}>{currentChat.initial}</Text>
                )}
              </View>
              <Text style={styles.settingsProfileName}>{currentChat.name}</Text>
              <View style={styles.settingsStatusBadge}>
                <View style={[styles.settingsDot, { backgroundColor: '#10B981' }]} />
                <Text style={styles.settingsStatusText}>{currentChat.statusText}</Text>
              </View>
            </View>

            {/* IF GROUP CHAT: Show Real Circle Members List */}
            {currentChat.isGroup && (
              <View style={styles.settingsSection}>
                <Text style={styles.settingsSectionTitle}>
                  NEST MEMBERS ({members.length + 1})
                </Text>

                <View style={styles.memberSettingCard}>
                  <View style={[styles.miniAvatar, { backgroundColor: userProfile.avatarColor || '#2F5FD0', overflow: 'hidden' }]}>
                    {userProfile.avatar_url ? (
                      <Image source={{ uri: userProfile.avatar_url }} style={StyleSheet.absoluteFillObject} resizeMode="cover" />
                    ) : (
                      <Text style={styles.miniAvatarText}>{userProfile.initial || 'Y'}</Text>
                    )}
                  </View>
                  <View style={{ flex: 1 }}>
                    <View style={styles.memberNameRow}>
                      <Text style={styles.memberSettingName}>{userProfile.name || 'You'}</Text>
                      <View style={styles.roleAdminPill}>
                        <Text style={styles.roleAdminPillText}>{userProfile.role || 'Member'}</Text>
                      </View>
                    </View>
                    <Text style={styles.memberSettingSub}>You · Connected</Text>
                  </View>
                </View>

                {members.map((mem) => (
                  <View key={mem.user_id} style={styles.memberSettingCard}>
                    <View style={[styles.miniAvatar, { backgroundColor: mem.color || '#2F5FD0', overflow: 'hidden' }]}>
                      {mem.avatar_url ? (
                        <Image source={{ uri: mem.avatar_url }} style={StyleSheet.absoluteFillObject} resizeMode="cover" />
                      ) : (
                        <Text style={styles.miniAvatarText}>
                          {mem.avatar_initial || (mem.name || 'M').charAt(0).toUpperCase()}
                        </Text>
                      )}
                    </View>
                    <View style={{ flex: 1 }}>
                      <View style={styles.memberNameRow}>
                        <Text style={styles.memberSettingName}>{mem.name}</Text>
                        <View style={styles.roleAdminPill}>
                          <Text style={styles.roleAdminPillText}>{String(mem.role || 'Member')}</Text>
                        </View>
                      </View>
                      <Text style={styles.memberSettingSub}>
                        {mem.status_text || mem.location_name || 'In Nest'}
                      </Text>
                    </View>
                  </View>
                ))}
              </View>
            )}

            {/* Section: Notifications */}
            <View style={styles.settingsSection}>
              <Text style={styles.settingsSectionTitle}>NOTIFICATIONS & PREFERENCES</Text>

              <View style={styles.settingToggleRow}>
                <View style={styles.settingToggleInfo}>
                  <Text style={styles.settingToggleTitle}>Mute Notifications</Text>
                  <Text style={styles.settingToggleSub}>Silence notifications from this {currentChat.isGroup ? 'group' : 'chat'}</Text>
                </View>
                <Switch
                  value={currentChat.isGroup ? groupMute : directMute}
                  onValueChange={(val) => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    if (currentChat.isGroup) setGroupMute(val);
                    else setDirectMute(val);
                  }}
                  trackColor={{ false: '#CBD5E1', true: '#2F5FD0' }}
                  thumbColor="#FFFFFF"
                />
              </View>

              <View style={styles.settingToggleRow}>
                <View style={styles.settingToggleInfo}>
                  <Text style={styles.settingToggleTitle}>Emergency SOS Override</Text>
                  <Text style={styles.settingToggleSub}>Always ring loudly for urgent nest SOS alerts even if muted</Text>
                </View>
                <Switch
                  value={currentChat.isGroup ? groupSosOverride : directSosOverride}
                  onValueChange={(val) => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    if (currentChat.isGroup) setGroupSosOverride(val);
                    else setDirectSosOverride(val);
                  }}
                  trackColor={{ false: '#CBD5E1', true: '#2F5FD0' }}
                  thumbColor="#FFFFFF"
                />
              </View>

              {currentChat.isGroup ? (
                <>
                  <View style={styles.settingToggleRow}>
                    <View style={styles.settingToggleInfo}>
                      <Text style={styles.settingToggleTitle}>Driving & Crash Broadcasts</Text>
                      <Text style={styles.settingToggleSub}>Post telemetry alerts when high speed or crash is detected</Text>
                    </View>
                    <Switch
                      value={groupDrivingAlerts}
                      onValueChange={(val) => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                        setGroupDrivingAlerts(val);
                      }}
                      trackColor={{ false: '#CBD5E1', true: '#2F5FD0' }}
                      thumbColor="#FFFFFF"
                    />
                  </View>

                  <View style={styles.settingToggleRow}>
                    <View style={styles.settingToggleInfo}>
                      <Text style={styles.settingToggleTitle}>Auto-Attach Live GPS</Text>
                      <Text style={styles.settingToggleSub}>Show live location tag under your family messages</Text>
                    </View>
                    <Switch
                      value={groupLiveLocation}
                      onValueChange={(val) => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                        setGroupLiveLocation(val);
                      }}
                      trackColor={{ false: '#CBD5E1', true: '#2F5FD0' }}
                      thumbColor="#FFFFFF"
                    />
                  </View>
                </>
              ) : (
                <>
                  <View style={styles.settingToggleRow}>
                    <View style={styles.settingToggleInfo}>
                      <Text style={styles.settingToggleTitle}>Place Check-in Updates</Text>
                      <Text style={styles.settingToggleSub}>Send alert in chat when {currentChat.name} arrives at safe places</Text>
                    </View>
                    <Switch
                      value={directCheckInAlerts}
                      onValueChange={(val) => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                        setDirectCheckInAlerts(val);
                      }}
                      trackColor={{ false: '#CBD5E1', true: '#2F5FD0' }}
                      thumbColor="#FFFFFF"
                    />
                  </View>

                  <View style={styles.settingToggleRow}>
                    <View style={styles.settingToggleInfo}>
                      <Text style={styles.settingToggleTitle}>Driving Safety Notifications</Text>
                      <Text style={styles.settingToggleSub}>Notify in conversation on hard braking or phone usage</Text>
                    </View>
                    <Switch
                      value={directDrivingAlerts}
                      onValueChange={(val) => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                        setDirectDrivingAlerts(val);
                      }}
                      trackColor={{ false: '#CBD5E1', true: '#2F5FD0' }}
                      thumbColor="#FFFFFF"
                    />
                  </View>
                </>
              )}
            </View>

            {/* Section: Actions */}
            <View style={styles.settingsSection}>
              <Text style={styles.settingsSectionTitle}>ACTIONS</Text>

              <TouchableOpacity
                style={styles.clearHistoryBtn}
                onPress={handleClearHistory}
                activeOpacity={0.8}
              >
                <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#EF4444" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                  <Path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                </Svg>
                <Text style={styles.clearHistoryBtnText}>Clear Chat History</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        )}
      </View>

      {/* Full-Screen Image Viewer */}
      {viewingImageUrl && (
        <View style={styles.imagePreviewOverlay}>
          <TouchableOpacity
            style={styles.imagePreviewClose}
            onPress={() => setViewingImageUrl(null)}
            activeOpacity={0.8}
          >
            <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth={2.5} strokeLinecap="round">
              <Path d="M18 6L6 18M6 6l12 12" />
            </Svg>
          </TouchableOpacity>
          <Image
            source={{ uri: viewingImageUrl }}
            style={styles.imagePreviewFull}
            resizeMode="contain"
          />
        </View>
      )}
    </Modal>
  );
};

const baseStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  header: {
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 28) + 12 : 54,
    paddingHorizontal: 16,
    paddingBottom: 14,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitleCol: {
    flex: 1,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerTitle: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 22,
    color: '#17203A',
  },
  unreadHeaderBadge: {
    backgroundColor: '#2F5FD0',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
  },
  unreadHeaderBadgeText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 11,
    color: '#FFFFFF',
  },
  headerSub: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  closeHeaderBtn: {
    padding: 6,
  },
  settingsHeaderBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#EBF2FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneBtn: {
    backgroundColor: '#2F5FD0',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 16,
  },
  doneBtnText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 13,
    color: '#FFFFFF',
  },

  /* List */
  list: {
    flex: 1,
  },
  listContent: {
    padding: 16,
    gap: 10,
    paddingBottom: 40,
  },

  /* Chat List Cards */
  chatSectionHeader: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 12,
    letterSpacing: 0.6,
    color: '#64748B',
    marginBottom: 4,
    marginLeft: 4,
  },
  chatCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 14,
    gap: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 3,
  },
  groupChatCard: {
    backgroundColor: '#F8FAFF',
    borderColor: '#BFDBFE',
    borderWidth: 1.5,
  },
  chatAvatarCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chatAvatarText: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 20,
    color: '#FFFFFF',
  },
  onlineStatusDot: {
    position: 'absolute',
    bottom: 1,
    right: 1,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#10B981',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  chatInfoCol: {
    flex: 1,
  },
  chatTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  chatContactName: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 16.5,
    color: '#17203A',
  },
  chatTimestamp: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11.5,
    color: '#94A3B8',
  },
  chatSnippetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
  },
  groupSnippetSender: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 13,
    color: '#2F5FD0',
  },
  chatSnippetText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 13,
    color: '#475569',
    marginTop: 1,
  },
  groupMetaText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11.5,
    color: '#0F7F72',
    marginTop: 3,
  },
  directSubText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 3,
  },
  chatUnreadBadge: {
    backgroundColor: '#2F5FD0',
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  chatUnreadBadgeText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 11,
    color: '#FFFFFF',
  },

  /* Active Chat Messages */
  messageList: {
    flex: 1,
  },
  messageListContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 16,
    gap: 10,
  },
  secureBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 12,
    backgroundColor: '#E2E8F0',
    borderRadius: 12,
    alignSelf: 'center',
    marginBottom: 8,
  },
  secureBannerText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11.5,
    color: '#475569',
  },
  myBubbleRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginVertical: 2,
  },
  myBubble: {
    maxWidth: '78%',
    backgroundColor: '#2F5FD0',
    borderRadius: 20,
    borderBottomRightRadius: 4,
    paddingVertical: 10,
    paddingHorizontal: 15,
    shadowColor: '#2F5FD0',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 3,
  },
  myBubbleText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 14.5,
    color: '#FFFFFF',
    lineHeight: 20,
  },
  myBubbleTime: {
    fontFamily: 'Nunito-Bold',
    fontSize: 10,
    color: 'rgba(255, 255, 255, 0.75)',
    alignSelf: 'flex-end',
    marginTop: 4,
  },
  otherBubbleRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    marginVertical: 2,
  },
  bubbleAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  bubbleAvatarText: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 12,
    color: '#FFFFFF',
  },
  otherBubble: {
    maxWidth: '76%',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderBottomLeftRadius: 4,
    paddingVertical: 10,
    paddingHorizontal: 15,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 3,
    elevation: 2,
  },
  bubbleSenderName: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 12,
    marginBottom: 2,
  },
  otherBubbleText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 14.5,
    color: '#17203A',
    lineHeight: 20,
  },
  otherBubbleTime: {
    fontFamily: 'Nunito-Bold',
    fontSize: 10,
    color: '#94A3B8',
    alignSelf: 'flex-start',
    marginTop: 4,
  },

  /* Suggested Replies */
  suggestedRepliesWrapper: {
    paddingVertical: 8,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  suggestedChips: {
    paddingHorizontal: 16,
    gap: 8,
  },
  suggestedChip: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  suggestedChipText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12.5,
    color: '#334155',
  },

  bubbleImage: {
    width: 220,
    height: 160,
    borderRadius: 14,
    marginBottom: 6,
    backgroundColor: '#E2E8F0',
  },
  brokenImageBoxMe: {
    width: 200,
    height: 92,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  brokenImageTextMe: {
    color: 'rgba(255,255,255,0.88)',
    fontFamily: 'Nunito-Bold',
    fontSize: 12.5,
  },
  brokenImageBoxOther: {
    width: 200,
    height: 92,
    borderRadius: 12,
    backgroundColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  brokenImageTextOther: {
    color: '#64748B',
    fontFamily: 'Nunito-Bold',
    fontSize: 12.5,
  },
  imagePreviewOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(15, 23, 42, 0.96)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 999,
  },
  imagePreviewClose: {
    position: 'absolute',
    top: Platform.OS === 'android' ? (StatusBar.currentHeight || 28) + 16 : 56,
    right: 18,
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  imagePreviewFull: {
    width: '100%',
    height: '82%',
  },
  attachButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
  },
  /* Input Container */
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: '#FFFFFF',
    gap: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingBottom: Platform.OS === 'android' ? 14 : 24,
  },
  chatTextInput: {
    flex: 1,
    height: 44,
    backgroundColor: '#F8FAFC',
    borderRadius: 22,
    paddingHorizontal: 16,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    fontFamily: 'Nunito-Bold',
    fontSize: 14.5,
    color: '#17203A',
  },
  sendButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#94A3B8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendButtonActive: {
    backgroundColor: '#2F5FD0',
    shadowColor: '#2F5FD0',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 5,
    elevation: 4,
  },

  /* Settings View Styles */
  settingsScroll: {
    flex: 1,
    backgroundColor: '#F3F7FF',
  },
  settingsScrollContent: {
    padding: 16,
    paddingBottom: 50,
    gap: 16,
  },
  settingsHeaderCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 20,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 3,
  },
  settingsAvatarCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
    shadowColor: '#2F5FD0',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 4,
  },
  settingsAvatarText: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 32,
    color: '#FFFFFF',
  },
  settingsProfileName: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 20,
    color: '#17203A',
  },
  settingsStatusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    marginTop: 6,
  },
  settingsDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  settingsStatusText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12,
    color: '#475569',
  },
  settingsSection: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  settingsSectionTitle: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 11.5,
    letterSpacing: 0.6,
    color: '#64748B',
    marginBottom: 12,
  },
  memberSettingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  miniAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniAvatarText: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 14,
    color: '#FFFFFF',
  },
  memberNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  memberSettingName: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 15,
    color: '#17203A',
  },
  roleAdminPill: {
    backgroundColor: '#EDE9FE',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
  },
  roleAdminPillText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 10,
    color: '#7C3AED',
  },
  memberSettingSub: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 2,
  },
  settingToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F8FAFC',
  },
  settingToggleInfo: {
    flex: 1,
    paddingRight: 12,
  },
  settingToggleTitle: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 14.5,
    color: '#17203A',
  },
  settingToggleSub: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 2,
  },
  clearHistoryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#FEF2F2',
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  clearHistoryBtnText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 13.5,
    color: '#EF4444',
  },
  emptyDmCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 18,
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  emptyDmTitle: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 15.5,
    color: '#17203A',
    marginTop: 2,
  },
  emptyDmSub: {
    fontFamily: 'Nunito-Regular',
    fontSize: 12.5,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
  },
  emptyThreadCard: {
    backgroundColor: '#F3F7FF',
    borderRadius: 14,
    padding: 14,
    alignItems: 'center',
    marginVertical: 14,
  },
  emptyThreadText: {
    fontFamily: 'Nunito-SemiBold',
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
  },
  voiceBubbleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minWidth: 155,
    paddingVertical: 2,
  },
  voicePlayBtnMe: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  voicePlayBtnOther: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#2F5FD0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  voiceWaveRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    height: 22,
  },
  voiceBarMe: {
    width: 3,
    borderRadius: 2,
    backgroundColor: '#FFFFFF',
  },
  voiceBarOther: {
    width: 3,
    borderRadius: 2,
    backgroundColor: '#2F5FD0',
  },
  voiceDurMe: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11,
    color: 'rgba(255,255,255,0.9)',
  },
  voiceDurOther: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11,
    color: '#475569',
  },
  recordingBar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FEF2F2',
    borderRadius: 24,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  cancelRecBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  recStatusWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  recPulseDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#DC2626',
  },
  recTimerText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 13.5,
    color: '#B91C1C',
  },
});
