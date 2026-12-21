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
} from 'react-native';
import Svg, { Path, Circle, Rect } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { useAppDialog } from '../components/AppDialog';
import { useGuardian } from '../../context/GuardianContext';
import { FirebaseService } from '../../core/firebase';
import AsyncStorage from '@react-native-async-storage/async-storage';

interface InboxModalProps {
  visible: boolean;
  onClose: () => void;
}

interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderInitial: string;
  avatarColor: string;
  text: string;
  imageUrl?: string;
  timestamp: string;
  isMe: boolean;
}

interface ChatThread {
  id: string;
  name: string;
  isGroup: boolean;
  memberCount?: number;
  initial: string;
  avatarColor: string;
  statusText: string;
  unreadCount: number;
  messages: ChatMessage[];
}

const INITIAL_CHATS: ChatThread[] = [
  {
    id: 'chat-group-family',
    name: 'Our Family Group',
    isGroup: true,
    memberCount: 4,
    initial: '👨‍👩‍👧‍👦',
    avatarColor: '#2F5FD0',
    statusText: '4 members · All online',
    unreadCount: 2,
    messages: [
      {
        id: 'm-g-1',
        senderId: 'dad',
        senderName: 'Dad',
        senderInitial: 'D',
        avatarColor: '#8B5CF6',
        text: 'Morning everyone! Drive safe on the freeway today.',
        timestamp: '7:40 AM',
        isMe: false,
      },
      {
        id: 'm-g-2',
        senderId: 'me',
        senderName: 'YOU',
        senderInitial: 'YOU',
        avatarColor: '#2F5FD0',
        text: 'Just checked in at home. Maya, did you remember your track shoes?',
        timestamp: '8:05 AM',
        isMe: true,
      },
      {
        id: 'm-g-3',
        senderId: 'maya',
        senderName: 'Maya',
        senderInitial: 'M',
        avatarColor: '#2F5FD0',
        text: 'Yes mom, they are in my locker! School finishes at 3:15 today!',
        timestamp: '12:10 PM',
        isMe: false,
      },
    ],
  },
  {
    id: 'chat-maya',
    name: 'Maya',
    isGroup: false,
    initial: 'M',
    avatarColor: '#2F5FD0',
    statusText: 'Active now · Lincoln High School',
    unreadCount: 1,
    messages: [
      {
        id: 'm-m-1',
        senderId: 'maya',
        senderName: 'Maya',
        senderInitial: 'M',
        avatarColor: '#2F5FD0',
        text: 'Hey mom, I arrived safely at high school!',
        timestamp: '8:12 AM',
        isMe: false,
      },
      {
        id: 'm-m-2',
        senderId: 'me',
        senderName: 'YOU',
        senderInitial: 'YOU',
        avatarColor: '#2F5FD0',
        text: 'Have a wonderful day sweetheart! Let me know when track practice starts.',
        timestamp: '8:15 AM',
        isMe: true,
      },
      {
        id: 'm-m-3',
        senderId: 'maya',
        senderName: 'Maya',
        senderInitial: 'M',
        avatarColor: '#2F5FD0',
        text: 'Hey, can you pick me up after track practice today around 4:30?',
        timestamp: '11:45 AM',
        isMe: false,
      },
    ],
  },
  {
    id: 'chat-sam',
    name: 'Sam',
    isGroup: false,
    initial: 'S',
    avatarColor: '#F59E0B',
    statusText: 'Active now · Driving (24 mph)',
    unreadCount: 0,
    messages: [
      {
        id: 'm-s-1',
        senderId: 'me',
        senderName: 'YOU',
        senderInitial: 'YOU',
        avatarColor: '#2F5FD0',
        text: 'Sam, please drive carefully on Oak Street.',
        timestamp: '9:50 AM',
        isMe: true,
      },
      {
        id: 'm-s-2',
        senderId: 'sam',
        senderName: 'Sam',
        senderInitial: 'S',
        avatarColor: '#F59E0B',
        text: 'Understood mom! Heading to the library now with friends.',
        timestamp: '10:20 AM',
        isMe: false,
      },
    ],
  },
  {
    id: 'chat-dad',
    name: 'Dad',
    isGroup: false,
    initial: 'D',
    avatarColor: '#8B5CF6',
    statusText: 'Away · At Office',
    unreadCount: 0,
    messages: [
      {
        id: 'm-d-1',
        senderId: 'dad',
        senderName: 'Dad',
        senderInitial: 'D',
        avatarColor: '#8B5CF6',
        text: "I'll grab groceries on the way home 👍",
        timestamp: '9:15 AM',
        isMe: false,
      },
      {
        id: 'm-d-2',
        senderId: 'me',
        senderName: 'YOU',
        senderInitial: 'YOU',
        avatarColor: '#2F5FD0',
        text: 'Thank you! Grab some fresh fruit too please.',
        timestamp: '9:20 AM',
        isMe: true,
      },
    ],
  },
];

const SUGGESTED_REPLIES = [
  'On my way! 🚗',
  'Where are you?',
  'Love you! ❤️',
  'Call me when free 📞',
  'Safe and sound 👍',
];

export const InboxModal: React.FC<InboxModalProps> = ({ visible, onClose }) => {
  const { showDialog } = useAppDialog();
  const {
    deviceId,
    circleId,
    members,
    messages: liveCircleMessages,
    sendMessage: sendLiveMessage,
    clearMessages: clearLiveMessages,
    userProfile,
    circleName,
  } = useGuardian();

  const [chats, setChats] = useState<ChatThread[]>(INITIAL_CHATS);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [inputText, setInputText] = useState('');
  const [showChatSettings, setShowChatSettings] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);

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

  // Build real threads dynamically from active circle members + real-time messages
  useEffect(() => {
    const mapCloudMsg = (m: any): ChatMessage => {
      const isMe =
        m.senderId === deviceId ||
        m.senderId === 'me' ||
        m.senderName === 'YOU' ||
        m.senderName === userProfile?.name;
      return {
        id: m.id,
        senderId: m.senderId,
        senderName: isMe ? 'YOU' : m.senderName,
        senderInitial:
          m.avatarInitial ||
          (isMe ? (userProfile?.initial || 'M') : (m.senderName || 'M').charAt(0).toUpperCase()),
        avatarColor: m.avatarColor || (isMe ? (userProfile?.avatarColor || '#2F5FD0') : '#2F5FD0'),
        text: m.text,
        imageUrl: m.imageUrl,
        timestamp: formatMsgTime(m.timestamp || m.createdAt),
        isMe,
      };
    };

    const groupMsgs = (liveCircleMessages || [])
      .filter((m) => !m.threadId || m.threadId === 'group')
      .map(mapCloudMsg);

    const groupThread: ChatThread = {
      id: 'group',
      name: circleName ? `${circleName} Group` : 'Our Family Group',
      isGroup: true,
      memberCount: members.length + 1,
      initial: '👨‍👩‍👧‍👦',
      avatarColor: '#2F5FD0',
      statusText: `${members.length + 1} members · Active`,
      unreadCount: 0,
      messages: groupMsgs,
    };

    const directThreads: ChatThread[] = members
      .filter((m) => m.user_id !== deviceId && m.name !== 'YOU')
      .map((m) => {
        const threadId = `dm_${m.user_id}`;
        const threadMsgs = (liveCircleMessages || [])
          .filter((msg) => msg.threadId === threadId)
          .map(mapCloudMsg);
        return {
          id: threadId,
          name: m.name,
          isGroup: false,
          initial: m.avatar_initial || m.name.charAt(0).toUpperCase(),
          avatarColor: m.color || '#2F5FD0',
          statusText: m.status_text || m.location_name || 'Online',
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
        quality: 0.75,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const localUri = result.assets[0].uri;
        setIsUploadingImage(true);

        const targetCircleId = circleId || 'circle-family-1';
        const cloudUrl = await FirebaseService.uploadChatImage(targetCircleId, localUri);

        await handleSendMessage(undefined, cloudUrl);
        setIsUploadingImage(false);
      }
    } catch (err: any) {
      setIsUploadingImage(false);
      console.log('Error picking/uploading chat image:', err);
    }
  };

  const handleSendMessage = async (textToSend?: string, imageUrl?: string) => {
    const msg = (textToSend !== undefined ? textToSend : inputText).trim();
    if ((!msg && !imageUrl) || !activeChatId) return;

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setInputText('');

    const targetChat = chats.find((c) => c.id === activeChatId);
    const threadId = targetChat?.isGroup ? 'group' : (targetChat?.id || 'group');
    const recipientId = targetChat?.isGroup ? undefined : targetChat?.id.replace(/^dm_/, '');

    // Persist both Group and 1-on-1 messages to live Firestore & Unified Server
    try {
      await sendLiveMessage(msg || (imageUrl ? '📷 Photo' : ''), imageUrl, threadId, recipientId);
    } catch (err) {
      console.log('Live message error:', err);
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
        if (showChatSettings) {
          setShowChatSettings(false);
        } else if (activeChatId) {
          setActiveChatId(null);
        } else {
          onClose();
        }
      }}
    >
      <StatusBar
        barStyle="dark-content"
        backgroundColor="#FFFFFF"
        translucent={true}
      />
      <View style={styles.container}>
        {/* ========================================================== */}
        {/* HEADER                                                     */}
        {/* ========================================================== */}
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.backButton}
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
            <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="#17203A" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
              <Path d="m15 18-6-6 6-6" />
            </Svg>
          </TouchableOpacity>

          <View style={styles.headerTitleCol}>
            <View style={styles.titleRow}>
              <Text style={styles.headerTitle}>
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
                ? (currentChat?.isGroup ? 'Family Circle members & permissions' : `Preferences for ${currentChat?.name}`)
                : (activeChatId && currentChat ? currentChat.statusText : 'Direct messages & circle group chat')}
            </Text>
          </View>

          {/* Right Header Action: Settings Gear in Chat, Done in Settings, or Close in List */}
          {!activeChatId ? (
            <TouchableOpacity onPress={onClose} style={styles.closeHeaderBtn} activeOpacity={0.7}>
              <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#17203A" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
                <Path d="M18 6L6 18M6 6l12 12" />
              </Svg>
            </TouchableOpacity>
          ) : showChatSettings ? (
            <TouchableOpacity
              onPress={() => setShowChatSettings(false)}
              style={styles.doneBtn}
              activeOpacity={0.7}
            >
              <Text style={styles.doneBtnText}>Done</Text>
            </TouchableOpacity>
          ) : (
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
          )}
        </View>

        {/* ========================================================== */}
        {/* VIEW 1: INBOX CONVERSATION LIST (GROUP & DIRECT CHATS)     */}
        {/* ========================================================== */}
        {!activeChatId && (
          <ScrollView style={styles.list} contentContainerStyle={styles.listContent} showsVerticalScrollIndicator={false}>
            {/* Section: Circle Group Chat */}
            <Text style={styles.chatSectionHeader}>CIRCLE GROUP CHAT</Text>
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
                    <Text style={{ fontSize: 24 }}>{chat.initial}</Text>
                  </View>

                  <View style={styles.chatInfoCol}>
                    <View style={styles.chatTopRow}>
                      <Text style={styles.chatContactName}>{chat.name}</Text>
                      <Text style={styles.chatTimestamp}>{lastMsg?.timestamp || ''}</Text>
                    </View>

                    <View style={styles.chatSnippetRow}>
                      <Text style={styles.groupSnippetSender}>
                        {lastMsg?.isMe ? 'You: ' : `${lastMsg?.senderName}: `}
                      </Text>
                      <Text style={styles.chatSnippetText} numberOfLines={1}>
                        {lastMsg?.text || ''}
                      </Text>
                    </View>

                    <Text style={styles.groupMetaText}>{members.length + 1} Circle Members · Active</Text>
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
            {chats.filter((c) => !c.isGroup).map((chat) => {
              const lastMsg = chat.messages[chat.messages.length - 1];
              return (
                <TouchableOpacity
                  key={chat.id}
                  style={styles.chatCard}
                  onPress={() => handleOpenChat(chat.id)}
                  activeOpacity={0.85}
                >
                  <View style={{ position: 'relative' }}>
                    <View style={[styles.chatAvatarCircle, { backgroundColor: chat.avatarColor }]}>
                      <Text style={styles.chatAvatarText}>{chat.initial}</Text>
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
            })}
          </ScrollView>
        )}

        {/* ========================================================== */}
        {/* VIEW 2: ACTIVE CONVERSATION SCREEN (GROUP & 1-ON-1)        */}
        {/* ========================================================== */}
        {activeChatId && currentChat && !showChatSettings && (
          <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
          >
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
                  Messages are end-to-end encrypted within your Family Circle
                </Text>
              </View>

              {currentChat.messages.map((m) => {
                if (m.isMe) {
                  return (
                    <View key={m.id} style={styles.myBubbleRow}>
                      <View style={styles.myBubble}>
                        {m.imageUrl ? (
                          <Image
                            source={{ uri: m.imageUrl }}
                            style={styles.bubbleImage}
                            resizeMode="cover"
                          />
                        ) : null}
                        {m.text && m.text !== '📷 Photo' ? (
                          <Text style={styles.myBubbleText}>{m.text}</Text>
                        ) : null}
                        <Text style={styles.myBubbleTime}>{m.timestamp}</Text>
                      </View>
                    </View>
                  );
                }

                return (
                  <View key={m.id} style={styles.otherBubbleRow}>
                    <View style={[styles.bubbleAvatar, { backgroundColor: m.avatarColor }]}>
                      <Text style={styles.bubbleAvatarText}>{m.senderInitial}</Text>
                    </View>

                    <View style={styles.otherBubble}>
                      {currentChat.isGroup && (
                        <Text style={[styles.bubbleSenderName, { color: m.avatarColor }]}>
                          {m.senderName}
                        </Text>
                      )}
                      {m.imageUrl ? (
                        <Image
                          source={{ uri: m.imageUrl }}
                          style={styles.bubbleImage}
                          resizeMode="cover"
                        />
                      ) : null}
                      {m.text && m.text !== '📷 Photo' ? (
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

            {/* Input Row */}
            <View style={styles.inputContainer}>
              <TouchableOpacity
                style={styles.attachButton}
                onPress={handlePickImage}
                activeOpacity={0.7}
                disabled={isUploadingImage}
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
                style={styles.chatTextInput}
                placeholder={isUploadingImage ? 'Uploading photo...' : `Message ${currentChat.name}...`}
                placeholderTextColor="#94A3B8"
                value={inputText}
                onChangeText={setInputText}
                onSubmitEditing={() => handleSendMessage()}
                returnKeyType="send"
              />

              <TouchableOpacity
                style={[
                  styles.sendButton,
                  inputText.trim().length > 0 && styles.sendButtonActive,
                ]}
                onPress={() => handleSendMessage()}
                activeOpacity={0.8}
                disabled={inputText.trim().length === 0}
              >
                <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
                  <Path d="m22 2-7 20-4-9-9-4Z" />
                  <Path d="M22 2 11 13" />
                </Svg>
              </TouchableOpacity>
            </View>
          </KeyboardAvoidingView>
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
              <View style={[styles.settingsAvatarCircle, { backgroundColor: currentChat.avatarColor }]}>
                {currentChat.isGroup ? (
                  <Text style={{ fontSize: 36 }}>{currentChat.initial}</Text>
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

            {/* IF GROUP CHAT: Show Group Members List */}
            {currentChat.isGroup && (
              <View style={styles.settingsSection}>
                <Text style={styles.settingsSectionTitle}>CIRCLE MEMBERS (4)</Text>

                {/* YOU */}
                <View style={styles.memberSettingCard}>
                  <View style={[styles.miniAvatar, { backgroundColor: '#7A4CC2' }]}>
                    <Text style={styles.miniAvatarText}>YOU</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <View style={styles.memberNameRow}>
                      <Text style={styles.memberSettingName}>YOU (Mom)</Text>
                      <View style={styles.roleAdminPill}>
                        <Text style={styles.roleAdminPillText}>Organizer</Text>
                      </View>
                    </View>
                    <Text style={styles.memberSettingSub}>Online · Live GPS</Text>
                  </View>
                </View>

                {/* Dad */}
                <View style={styles.memberSettingCard}>
                  <View style={[styles.miniAvatar, { backgroundColor: '#8B5CF6' }]}>
                    <Text style={styles.miniAvatarText}>D</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <View style={styles.memberNameRow}>
                      <Text style={styles.memberSettingName}>Dad</Text>
                      <View style={styles.roleAdminPill}>
                        <Text style={styles.roleAdminPillText}>Admin</Text>
                      </View>
                    </View>
                    <Text style={styles.memberSettingSub}>At Office · Battery 92%</Text>
                  </View>
                </View>

                {/* Maya */}
                <View style={styles.memberSettingCard}>
                  <View style={[styles.miniAvatar, { backgroundColor: '#2F5FD0' }]}>
                    <Text style={styles.miniAvatarText}>M</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <View style={styles.memberNameRow}>
                      <Text style={styles.memberSettingName}>Maya</Text>
                      <View style={[styles.roleAdminPill, { backgroundColor: '#E0F2FE' }]}>
                        <Text style={[styles.roleAdminPillText, { color: '#0369A1' }]}>Teen</Text>
                      </View>
                    </View>
                    <Text style={styles.memberSettingSub}>Lincoln High School · Battery 88%</Text>
                  </View>
                </View>

                {/* Sam */}
                <View style={styles.memberSettingCard}>
                  <View style={[styles.miniAvatar, { backgroundColor: '#F59E0B' }]}>
                    <Text style={styles.miniAvatarText}>S</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <View style={styles.memberNameRow}>
                      <Text style={styles.memberSettingName}>Sam</Text>
                      <View style={[styles.roleAdminPill, { backgroundColor: '#FEF3C7' }]}>
                        <Text style={[styles.roleAdminPillText, { color: '#B45309' }]}>Child</Text>
                      </View>
                    </View>
                    <Text style={styles.memberSettingSub}>In Transit · Battery 74%</Text>
                  </View>
                </View>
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
                  <Text style={styles.settingToggleSub}>Always ring loudly for urgent circle SOS alerts even if muted</Text>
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
    </Modal>
  );
};

const styles = StyleSheet.create({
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
});
