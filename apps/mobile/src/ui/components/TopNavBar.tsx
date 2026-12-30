import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Platform,
  StatusBar as RNStatusBar,
  Image,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useResponsiveLayout } from '../hooks/useResponsiveLayout';
import { useAppTheme } from '../theme';

interface TopNavBarProps {
  circleName?: string;
  profileInitial?: string;
  profileColor?: string;
  profileAvatarUrl?: string;
  hasUnreadInbox?: boolean;
  onInboxPress?: () => void;
  onCirclePress?: () => void;
  onProfilePress?: () => void;
}

export const TopNavBar: React.FC<TopNavBarProps> = ({
  circleName = 'Our Family',
  profileInitial = 'M',
  profileColor = '#0F7F72',
  profileAvatarUrl,
  hasUnreadInbox = true,
  onInboxPress,
  onCirclePress,
  onProfilePress,
}) => {
  const { isLandscape, isTablet } = useResponsiveLayout();
  const { isDark, colors } = useAppTheme();
  return (
    <View
      style={[
        styles.topContainer,
        isLandscape && { top: Platform.OS === 'android' ? 14 : 16 },
      ]}
      pointerEvents="box-none"
    >
      <View
        style={[
          styles.contentRow,
          (isTablet || isLandscape) && { maxWidth: 980 },
        ]}
      >
        {/* 1. Left: Inbox Button */}
        <TouchableOpacity
          style={[styles.inboxButton, isDark && { backgroundColor: colors.navBg, borderWidth: 1, borderColor: colors.border }]}
          onPress={onInboxPress}
          activeOpacity={0.8}
        >
          <Svg
            width={24}
            height={24}
            viewBox="0 0 24 24"
            fill="none"
            stroke={colors.textPrimary}
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <Path d="M3 13l2.5-7.5A2 2 0 0 1 7.4 4h9.2a2 2 0 0 1 1.9 1.5L21 13" />
            <Path d="M3 13v5a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5h-5l-1.5 2.5h-5L8 13z" />
          </Svg>

          {/* Red unread badge dot */}
          {hasUnreadInbox && <View style={styles.unreadBadge} />}
        </TouchableOpacity>

        {/* 2. Middle: Circle Name Selection Menu */}
        <TouchableOpacity
          style={[styles.circleSelectorPill, isDark && { backgroundColor: colors.navBg, borderWidth: 1, borderColor: colors.border }]}
          onPress={onCirclePress}
          activeOpacity={0.85}
        >
          <Text style={[styles.circleSelectorText, isDark && { color: colors.textPrimary }]} numberOfLines={1}>
            {circleName}
          </Text>
          <Svg
            width={18}
            height={18}
            viewBox="0 0 24 24"
            fill="none"
            stroke={colors.textSecondary}
            strokeWidth={2.6}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <Path d="m6 9 6 6 6-6" />
          </Svg>
        </TouchableOpacity>

        {/* 3. Right: Profile Button */}
        <TouchableOpacity
          style={[styles.profileButton, !profileAvatarUrl && { backgroundColor: profileColor }]}
          onPress={onProfilePress}
          activeOpacity={0.8}
        >
          {profileAvatarUrl ? (
            <Image
              source={{ uri: profileAvatarUrl }}
              style={styles.profileAvatarImg}
              resizeMode="cover"
            />
          ) : (
            <Text style={styles.profileText}>{profileInitial}</Text>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
};

const ANDROID_TOP_OFFSET = RNStatusBar.currentHeight ? RNStatusBar.currentHeight + 8 : 40;

const styles = StyleSheet.create({
  topContainer: {
    position: 'absolute',
    top: Platform.OS === 'android' ? ANDROID_TOP_OFFSET : 54,
    left: 0,
    right: 0,
    zIndex: 999,
    elevation: 20,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    maxWidth: 400,
  },

  /* Inbox button */
  inboxButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    // Exact user CSS box-shadow: rgba(23, 32, 58, 0.14) 0px 4px 14px 0px
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.14,
    shadowRadius: 14,
    elevation: 5,
  },
  unreadBadge: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#C73A27', // rgb(199, 58, 39)
    borderWidth: 1.6,
    borderColor: '#FFFFFF',
    position: 'absolute',
    top: 5,
    right: 5,
  },

  /* Middle Circle Name Selection Pill */
  circleSelectorPill: {
    height: 48,
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    paddingLeft: 18,
    paddingRight: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    // Exact user CSS box-shadow: rgba(23, 32, 58, 0.14) 0px 4px 14px 0px
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.14,
    shadowRadius: 14,
    elevation: 5,
  },
  circleSelectorText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 18,
    color: '#17203A', // rgb(23, 32, 58)
    letterSpacing: -0.2,
  },

  /* Right Profile Button */
  profileButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#0F7F72', // rgb(15, 127, 114)
    borderWidth: 2.4,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    // Exact user CSS box-shadow: rgba(23, 32, 58, 0.18) 0px 4px 14px 0px
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18,
    shadowRadius: 14,
    elevation: 6,
  },
  profileAvatarImg: {
    width: '100%',
    height: '100%',
    borderRadius: 24,
  },
  profileText: {
    color: '#FFFFFF',
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 20,
  },
});
