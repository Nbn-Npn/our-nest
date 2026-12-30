import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import Svg, { Path, Circle } from 'react-native-svg';
import { useResponsiveLayout } from '../hooks/useResponsiveLayout';
import { useAppTheme } from '../theme';

export type NavTab = 'alerts' | 'map' | 'circle';

interface BottomNavBarProps {
  activeTab: NavTab;
  onTabChange: (tab: NavTab) => void;
  alertBadgeCount?: number;
}

export const BottomNavBar: React.FC<BottomNavBarProps> = ({ activeTab, onTabChange, alertBadgeCount = 0 }) => {
  const { isDark, colors } = useAppTheme();
  const ACTIVE_COLOR = isDark ? '#60A5FA' : '#2F5FD0';
  const INACTIVE_COLOR = isDark ? '#94A3B8' : '#4A5372';
  const { isLandscape, isTablet } = useResponsiveLayout();

  return (
    <View
      style={[
        styles.navContainer,
        isDark && { backgroundColor: colors.navBg, borderWidth: 1, borderColor: colors.border },
        (isLandscape || isTablet) && { maxWidth: 420, height: isLandscape ? 58 : 66, bottom: isLandscape ? 10 : 18 },
      ]}
    >
      {/* 1. Alerts Tab (Left) */}
      <TouchableOpacity
        style={[styles.tabItem, activeTab === 'alerts' && (isDark ? { backgroundColor: colors.primarySoft } : styles.tabItemActive)]}
        onPress={() => onTabChange('alerts')}
        activeOpacity={0.8}
      >
        <View style={{ position: 'relative' }}>
          <Svg
            width={24}
            height={24}
            viewBox="0 0 24 24"
            fill="none"
            stroke={activeTab === 'alerts' ? ACTIVE_COLOR : INACTIVE_COLOR}
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <Path d="M6 17v-6a6 6 0 1 1 12 0v6l1.5 2h-15z" />
            <Path d="M10 21h4" />
          </Svg>
          {alertBadgeCount > 0 && (
            <View
              style={{
                position: 'absolute',
                top: -2,
                right: -5,
                minWidth: 16,
                height: 16,
                borderRadius: 8,
                backgroundColor: '#DC2626',
                alignItems: 'center',
                justifyContent: 'center',
                paddingHorizontal: 3,
                borderWidth: 1.5,
                borderColor: '#FFFFFF',
              }}
            >
              <Text style={{ color: '#FFFFFF', fontSize: 9.5, fontFamily: 'Nunito-ExtraBold' }}>
                {alertBadgeCount > 9 ? '9+' : alertBadgeCount}
              </Text>
            </View>
          )}
        </View>
        <Text style={[styles.tabLabel, isDark && { color: INACTIVE_COLOR }, activeTab === 'alerts' && { color: ACTIVE_COLOR }]}>
          Alerts
        </Text>
      </TouchableOpacity>

      {/* 2. Map Tab (Middle) */}
      <TouchableOpacity
        style={[styles.tabItem, activeTab === 'map' && (isDark ? { backgroundColor: colors.primarySoft } : styles.tabItemActive)]}
        onPress={() => onTabChange('map')}
        activeOpacity={0.8}
      >
        <Svg
          width={24}
          height={24}
          viewBox="0 0 24 24"
          fill="none"
          stroke={activeTab === 'map' ? ACTIVE_COLOR : INACTIVE_COLOR}
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <Path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2z" />
          <Path d="M9 4v14M15 6v14" />
        </Svg>
        <Text style={[styles.tabLabel, isDark && { color: INACTIVE_COLOR }, activeTab === 'map' && { color: ACTIVE_COLOR }]}>
          Map
        </Text>
      </TouchableOpacity>

      {/* 3. Circle Tab (Right: Combined Places, People, Pets, Devices, Safety) */}
      <TouchableOpacity
        style={[styles.tabItem, activeTab === 'circle' && (isDark ? { backgroundColor: colors.primarySoft } : styles.tabItemActive)]}
        onPress={() => onTabChange('circle')}
        activeOpacity={0.8}
      >
        <Svg
          width={24}
          height={24}
          viewBox="0 0 24 24"
          fill="none"
          stroke={activeTab === 'circle' ? ACTIVE_COLOR : INACTIVE_COLOR}
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <Circle cx="9" cy="8" r="3.5" />
          <Path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6" />
          <Circle cx="17.5" cy="9" r="2.5" />
          <Path d="M17 14c2.7 0 4.5 1.8 4.5 5" />
        </Svg>
        <Text style={[styles.tabLabel, isDark && { color: INACTIVE_COLOR }, activeTab === 'circle' && { color: ACTIVE_COLOR }]}>
          Nest
        </Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  navContainer: {
    position: 'absolute',
    bottom: Platform.OS === 'ios' ? 24 : 16,
    left: 16,
    right: 16,
    maxWidth: 380,
    alignSelf: 'center',
    height: 68,
    backgroundColor: '#FFFFFF',
    borderRadius: 28,
    padding: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    // Exact user CSS box-shadow: rgba(23, 32, 58, 0.22) 0px 8px 28px 0px
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.22,
    shadowRadius: 28,
    elevation: 12,
    zIndex: 50,
  },
  tabItem: {
    flex: 1,
    height: 56,
    borderRadius: 22,
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    backgroundColor: 'transparent',
  },
  tabItemActive: {
    backgroundColor: '#E3EBFC', // rgb(227, 235, 252)
  },
  tabLabel: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12.5,
    color: '#4A5372', // rgb(74, 83, 114)
    letterSpacing: -0.2,
  },
  tabLabelActive: {
    color: '#2F5FD0', // rgb(47, 95, 208)
  },
});
