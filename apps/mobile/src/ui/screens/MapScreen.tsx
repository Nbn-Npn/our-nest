import React, { useRef, useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert, Animated, useWindowDimensions } from 'react-native';
import Svg, { Path, Circle } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { useGuardian } from '../../context/GuardianContext';
import { CircleMember, GeofenceZone } from '../../types';
import { OpenStreetMapCanvas, OpenStreetMapRef } from '../components/OpenStreetMapCanvas';
import { MapPeopleSheet, MAP_PEOPLE_PEEK_HEIGHT } from '../components/MapPeopleSheet';
import { SendHelpModal } from './SendHelpModal';
import { MemberDetailModal } from './MemberDetailModal';
import { AddPlaceModal } from './AddPlaceModal';
import { WalkHomeTimerModal } from './hub/StandoutSafetyModals';
import { WeatherRadarModal } from './hub/AiAndWeatherModals';
import { getMemberTravelHistory } from '../../data/travelHistory';
import { useAppDialog } from '../components/AppDialog';
import { useAppTheme } from '../theme';

interface MapScreenProps {
  onMemberSelectChange?: (isOpen: boolean) => void;
  onOpenMemberChat?: (member: CircleMember) => void;
  pendingZoneEdit?: GeofenceZone | null;
  pendingAddPlace?: boolean;
  onClearPendingZone?: () => void;
  pendingQuickAction?: 'sos' | 'walkhome' | null;
  onClearPendingQuickAction?: () => void;
}

const ScrollingMarqueeText: React.FC<{
  text: string;
  style: any;
}> = ({ text, style }) => {
  const [containerWidth, setContainerWidth] = useState(0);
  const [textWidth, setTextWidth] = useState(0);
  const scrollX = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (containerWidth > 0 && textWidth > containerWidth) {
      const overflow = textWidth - containerWidth + 8;
      const duration = overflow * 45; // Smooth readable speed

      const anim = Animated.loop(
        Animated.sequence([
          Animated.delay(1200), // Pause before starting
          Animated.timing(scrollX, {
            toValue: -overflow,
            duration: duration,
            useNativeDriver: true,
          }),
          Animated.delay(1200), // Pause at end
          Animated.timing(scrollX, {
            toValue: 0,
            duration: duration,
            useNativeDriver: true,
          }),
        ])
      );
      anim.start();
      return () => anim.stop();
    } else {
      scrollX.setValue(0);
    }
  }, [containerWidth, textWidth, text]);

  return (
    <View
      style={{ flex: 1, overflow: 'hidden' }}
      onLayout={(e) => setContainerWidth(e.nativeEvent.layout.width)}
    >
      <Animated.Text
        numberOfLines={1}
        onLayout={(e) => setTextWidth(e.nativeEvent.layout.width)}
        style={[
          style,
          textWidth > containerWidth && {
            transform: [{ translateX: scrollX }],
            width: undefined,
          },
        ]}
      >
        {text}
      </Animated.Text>
    </View>
  );
};

export const MapScreen: React.FC<MapScreenProps> = React.memo(({
  onMemberSelectChange,
  onOpenMemberChat,
  pendingZoneEdit,
  pendingAddPlace,
  onClearPendingZone,
  pendingQuickAction,
  onClearPendingQuickAction,
}) => {
  const {
    deviceId,
    circleId,
    currentLocation,
    triggerSOS,
    cancelSOS,
    isSOSActive,
    members,
    geofences,
    userProfile,
    addGeofence,
    updateGeofence,
    deleteGeofence,
    ghostMode,
    hazards,
    showRadarOverlay,
    setShowRadarOverlay,
    safetyTimers,
    locationPermission,
    requestLocationPermission,
    refreshGpsNow,
  } = useGuardian();
  const { showDialog } = useAppDialog();
  const { isDark, colors: themeColors } = useAppTheme();
  const osmRef = useRef<OpenStreetMapRef | null>(null);
  const [isSendHelpOpen, setIsSendHelpOpen] = useState(false);
  const [isWalkHomeOpen, setIsWalkHomeOpen] = useState(false);
  const [isWeatherOpen, setIsWeatherOpen] = useState(false);
  const hasActiveGuard = (safetyTimers || []).some(
    (t) => t.status === 'ACTIVE' || t.status === 'CHECK_IN_PENDING' || t.status === 'ESCALATED'
  );
  const [selectedMember, setSelectedMember] = useState<CircleMember | null>(null);
  const [focusedMemberId, setFocusedMemberId] = useState<string | null>(null);
  const [isPeopleSheetExpanded, setIsPeopleSheetExpanded] = useState<boolean>(false);
  const [isTravelRouteActive, setIsTravelRouteActive] = useState<boolean>(false);
  const [longPressLocation, setLongPressLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const longPressLocationRef = useRef<{ latitude: number; longitude: number } | null>(null);
  const [editingZone, setEditingZone] = useState<GeofenceZone | null>(null);
  const [isAddPlaceFromCircle, setIsAddPlaceFromCircle] = useState<boolean>(false);
  const { height: winH } = useWindowDimensions();
  const peopleSheetHeight = useRef(new Animated.Value(MAP_PEOPLE_PEEK_HEIGHT)).current;

  // Reset people sheet height when hidden (member detail or zone editor open)
  useEffect(() => {
    if (selectedMember || longPressLocation || editingZone) {
      setIsPeopleSheetExpanded(false);
      peopleSheetHeight.setValue(MAP_PEOPLE_PEEK_HEIGHT);
    }
  }, [selectedMember, longPressLocation, editingZone, peopleSheetHeight]);

  // Smoothly move SOS and map controls with the Nest People drawer,
  // and fade out tall right-side tool stack if dragged high near the top bar.
  const toolsBottomAnim = useRef(Animated.add(peopleSheetHeight, 12)).current;
  const maxToolsHeight = Math.max(MAP_PEOPLE_PEEK_HEIGHT + 90, winH - 110 - 256);
  const rightToolsOpacity = peopleSheetHeight.interpolate({
    inputRange: [maxToolsHeight - 60, maxToolsHeight],
    outputRange: [1, 0],
    extrapolate: 'clamp',
  });
  const sosFadeStart = Math.max(MAP_PEOPLE_PEEK_HEIGHT + 160, winH - 220);
  const sosOpacity = peopleSheetHeight.interpolate({
    inputRange: [sosFadeStart, sosFadeStart + 60],
    outputRange: [1, 0],
    extrapolate: 'clamp',
  });

  const userLat = currentLocation?.latitude ?? 28.1882;
  const userLng = currentLocation?.longitude ?? 84.0621;

  // Handle incoming zone edit request from Circle Screen
  useEffect(() => {
    if (pendingZoneEdit) {
      setEditingZone(pendingZoneEdit);
      setIsAddPlaceFromCircle(false);
      const zLat = pendingZoneEdit.center?.latitude ?? pendingZoneEdit.coordinates?.[0]?.latitude ?? userLat;
      const zLng = pendingZoneEdit.center?.longitude ?? pendingZoneEdit.coordinates?.[0]?.longitude ?? userLng;
      const loc = { latitude: zLat, longitude: zLng };
      setLongPressLocation(loc);
      longPressLocationRef.current = loc;
      osmRef.current?.flyTo(zLat, zLng, 16);
      osmRef.current?.setZonePreview(zLat, zLng, pendingZoneEdit.radius_meters || 150, pendingZoneEdit.color || '#10B981');
    }
  }, [pendingZoneEdit]);

  // Handle incoming add place request from Circle Screen
  useEffect(() => {
    if (pendingAddPlace) {
      setEditingZone(null);
      setIsAddPlaceFromCircle(true);
      const loc = { latitude: userLat, longitude: userLng };
      setLongPressLocation(loc);
      longPressLocationRef.current = loc;
      osmRef.current?.flyTo(userLat, userLng, 16);
      osmRef.current?.setZonePreview(userLat, userLng, 150, '#10B981');
    }
  }, [pendingAddPlace]);

  // Handle widget deep links (SOS / Walk-Home Guard)
  useEffect(() => {
    if (pendingQuickAction === 'sos') {
      setIsSendHelpOpen(true);
      onClearPendingQuickAction?.();
    } else if (pendingQuickAction === 'walkhome') {
      setIsWalkHomeOpen(true);
      onClearPendingQuickAction?.();
    }
  }, [pendingQuickAction]);

  // Notify parent to hide bottom nav bar when member detail or zone setup is open
  useEffect(() => {
    onMemberSelectChange?.(Boolean(selectedMember || longPressLocation || editingZone));
  }, [selectedMember, longPressLocation, editingZone]);

  const hasCenteredUserOnStartup = useRef(false);
  useEffect(() => {
    if (currentLocation && !hasCenteredUserOnStartup.current) {
      hasCenteredUserOnStartup.current = true;
      osmRef.current?.flyTo(currentLocation.latitude, currentLocation.longitude, 16);
    }
  }, [currentLocation]);

  const handleLocateMe = async () => {
    const isStale = !currentLocation || Date.now() - (currentLocation.timestamp_epoch_ms || 0) > 20000;
    if (isStale) {
      await refreshGpsNow();
    }
    osmRef.current?.flyTo(userLat, userLng, 16);
  };

  const handleLocateMemberOnMap = (member: CircleMember) => {
    setFocusedMemberId(member.user_id);
    const isMe = member.user_id === deviceId || member.user_id === 'user-me';
    const lat = isMe
      ? (currentLocation?.latitude ?? member.last_location?.latitude ?? userLat)
      : (member.last_location?.latitude ?? userLat);
    const lng = isMe
      ? (currentLocation?.longitude ?? member.last_location?.longitude ?? userLng)
      : (member.last_location?.longitude ?? userLng);
    osmRef.current?.focusMember(lat, lng);
  };

  const handleSelectMember = (member: CircleMember) => {
    setFocusedMemberId(member.user_id);
    setSelectedMember(member);
    onMemberSelectChange?.(true);
    setIsTravelRouteActive(false);
    osmRef.current?.clearTravelRoute();
    const lat = member.last_location?.latitude ?? (currentLocation?.latitude ?? 28.188);
    const lng = member.last_location?.longitude ?? (currentLocation?.longitude ?? 84.062);
    osmRef.current?.focusMember(lat, lng);
  };

  const handleToggleTravelRoute = (member: CircleMember, timeRange: string, active: boolean) => {
    setIsTravelRouteActive(active);
    if (active) {
      const history = getMemberTravelHistory(
        member.user_id,
        member.name,
        member.color || '#2F5FD0',
        timeRange
      );
      osmRef.current?.showTravelRoute(history);
    } else {
      osmRef.current?.clearTravelRoute();
      const lat = member.last_location?.latitude ?? (currentLocation?.latitude ?? 28.188);
      const lng = member.last_location?.longitude ?? (currentLocation?.longitude ?? 84.062);
      osmRef.current?.focusMember(lat, lng);
    }
  };

  const handleCloseMemberModal = () => {
    setSelectedMember(null);
    onMemberSelectChange?.(false);
    setIsTravelRouteActive(false);
    osmRef.current?.clearTravelRoute();
  };

  const handleToggleLayer = () => {
    osmRef.current?.toggleTileLayer();
  };

  const handleSendHelpSOS = async () => {
    await triggerSOS();
  };

  const handleCancelSOS = async () => {
    await cancelSOS();
    setIsSendHelpOpen(false);
  };

  // Add Place / Zone handlers
  const handleMapLongPress = (lat: number, lng: number) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const loc = { latitude: lat, longitude: lng };
    setEditingZone(null);
    setIsAddPlaceFromCircle(false);
    longPressLocationRef.current = loc;
    setLongPressLocation(loc);
    osmRef.current?.setZonePreview(lat, lng, 150);
  };

  const handleRadiusChange = (radiusMeters: number, color?: string) => {
    const loc = longPressLocationRef.current || longPressLocation;
    if (loc) {
      osmRef.current?.setZonePreview(loc.latitude, loc.longitude, radiusMeters, color);
    }
  };

  const handleCloseAddPlace = () => {
    osmRef.current?.clearZonePreview();
    longPressLocationRef.current = null;
    setLongPressLocation(null);
    setEditingZone(null);
    setIsAddPlaceFromCircle(false);
    onClearPendingZone?.();
  };

  const handleSavePlace = async (zoneData: { name: string; radius: number; color: string; lat: number; lng: number; type: 'SAFE' | 'DANGER'; icon?: string }) => {
    osmRef.current?.clearZonePreview();

    if (editingZone) {
      await updateGeofence({
        ...editingZone,
        name: zoneData.name,
        radius_meters: zoneData.radius,
        color: zoneData.color,
        icon: zoneData.icon || (zoneData.type === 'DANGER' ? '⚠️' : '🏠'),
        type: zoneData.type,
      });
    } else {
      const newZone: GeofenceZone = {
        geofence_id: `geo-${Date.now()}`,
        circle_id: circleId,
        name: zoneData.name,
        type: zoneData.type || 'SAFE',
        is_active: true,
        radius_meters: zoneData.radius,
        center: { latitude: zoneData.lat, longitude: zoneData.lng },
        coordinates: [{ latitude: zoneData.lat, longitude: zoneData.lng }],
        h3_cells: [],
        color: zoneData.color,
        icon: zoneData.icon || (zoneData.type === 'DANGER' ? '⚠️' : '🏠'),
      };
      await addGeofence(newZone);
    }

    osmRef.current?.flyTo(zoneData.lat, zoneData.lng, 16);
    // Keep modal open so AddPlaceModal's success confirmation renders; onClose clears state.
  };

  const handleDeleteZone = async (zoneId: string) => {
    try {
      await deleteGeofence(zoneId);
      osmRef.current?.clearZonePreview();
      setEditingZone(null);
      setIsAddPlaceFromCircle(false);
      onClearPendingZone?.();
      showDialog({
        title: 'Place Deleted',
        message: 'The safe zone has been removed from your Nest.',
        type: 'info',
      });
    } catch (err) {
      console.error('Failed to delete zone:', err);
    }
  };

  return (
    <View style={styles.container}>
      {/* Clean Interactive Map */}
      <OpenStreetMapCanvas
        ref={osmRef}
        members={members}
        geofences={geofences}
        hazards={hazards}
        showRadarOverlay={showRadarOverlay}
        darkMode={isDark}
        currentLocation={currentLocation}
        userProfile={userProfile}
        ghostMode={ghostMode}
        onSelectMember={handleSelectMember}
        onMapLongPress={handleMapLongPress}
      />

      {/* Member Detail Window */}
      {!!selectedMember && (
      <MemberDetailModal
        visible={!!selectedMember}
        member={selectedMember}
        onClose={handleCloseMemberModal}
        onOpenChat={onOpenMemberChat}
        onToggleTravelRoute={handleToggleTravelRoute}
        isTravelRouteActive={isTravelRouteActive}
        onDirections={(member) => {
          handleCloseMemberModal();
          if (member.last_location) {
            osmRef.current?.flyTo(member.last_location.latitude, member.last_location.longitude, 16);
          }
        }}
      />
      )}

      {/* Add / Edit Place / Zone Modal (Interactive Live Diameter on Map) */}
      {(!!longPressLocation || !!editingZone) && (
      <AddPlaceModal
        visible={!!longPressLocation || !!editingZone}
        location={longPressLocation}
        initialZone={editingZone}
        startInEditMode={isAddPlaceFromCircle}
        onClose={handleCloseAddPlace}
        onSave={handleSavePlace}
        onRadiusChange={handleRadiusChange}
        onDelete={handleDeleteZone}
      />
      )}

      {/* Permission prompt pill when GPS access is not granted */}
      {locationPermission !== 'granted' && !selectedMember && !longPressLocation && !editingZone && (
        <TouchableOpacity
          style={styles.gpsPermPill}
          activeOpacity={0.85}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            requestLocationPermission().then(() => refreshGpsNow());
          }}
        >
          <Text style={styles.gpsPermPillText}>Tap to enable Live GPS tracking</Text>
        </TouchableOpacity>
      )}

      {/* 1. SOS Button on Bottom Left — glides cleanly above the Nest People sheet */}
      {!selectedMember && !longPressLocation && !editingZone && (
        <Animated.View
          style={[
            styles.sosButtonWrap,
            {
              bottom: toolsBottomAnim,
              opacity: sosOpacity,
            },
          ]}
          pointerEvents="box-none"
        >
          <TouchableOpacity
            style={[styles.sosButton, isSOSActive && styles.sosButtonActive]}
            activeOpacity={0.8}
            onPress={() => setIsSendHelpOpen(true)}
          >
            <Text style={styles.sosText}>{isSOSActive ? '!' : 'SOS'}</Text>
          </TouchableOpacity>
        </Animated.View>
      )}

      {/* Send Help / SOS Main Fullscreen Modal */}
      {(isSendHelpOpen || isSOSActive) && (
      <SendHelpModal
        visible={isSendHelpOpen || isSOSActive}
        isSOSActive={isSOSActive}
        onClose={() => setIsSendHelpOpen(false)}
        onSendHelp={handleSendHelpSOS}
        onCancelSOS={handleCancelSOS}
      />
      )}

      {/* 2. Floating Controls on Right — move smoothly with Nest People sheet and fade out if dragged near top bar */}
      {!longPressLocation && !editingZone && (
        <Animated.View
          style={[
            styles.floatingControls,
            selectedMember ? { bottom: 245, opacity: 1 } : { bottom: toolsBottomAnim, opacity: rightToolsOpacity },
          ]}
          pointerEvents={!selectedMember && isPeopleSheetExpanded && members.length > 3 ? 'none' : 'box-none'}
        >
          {/* Walk-Home Safety Guard Button */}
          <TouchableOpacity
            style={[
              styles.floatingButton,
              isDark && { backgroundColor: themeColors.navBg, borderWidth: 1, borderColor: themeColors.border },
              hasActiveGuard && { backgroundColor: '#FEF3C7', borderWidth: 2, borderColor: '#F59E0B' },
            ]}
            activeOpacity={0.8}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              setIsWalkHomeOpen(true);
            }}
          >
            <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={hasActiveGuard ? '#B45309' : themeColors.textPrimary} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
              <Path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              <Path d="M9 12l2 2 4-4" />
            </Svg>
          </TouchableOpacity>

          {/* Weather & Hazards Radar Toggle Button */}
          <TouchableOpacity
            style={[
              styles.floatingButton,
              isDark && { backgroundColor: themeColors.navBg, borderWidth: 1, borderColor: themeColors.border },
              showRadarOverlay && { backgroundColor: '#DBEAFE', borderWidth: 2, borderColor: '#2563EB' },
            ]}
            activeOpacity={0.8}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              setShowRadarOverlay(!showRadarOverlay);
            }}
            onLongPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              setIsWeatherOpen(true);
            }}
          >
            <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={showRadarOverlay ? '#1D4ED8' : themeColors.textPrimary} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
              <Path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z" />
            </Svg>
          </TouchableOpacity>

          {/* Layer Button */}
          <TouchableOpacity
            style={[styles.floatingButton, isDark && { backgroundColor: themeColors.navBg, borderWidth: 1, borderColor: themeColors.border }]}
            activeOpacity={0.8}
            onPress={handleToggleLayer}
          >
            <Svg
              width={24}
              height={24}
              viewBox="0 0 24 24"
              fill="none"
              stroke={themeColors.textPrimary}
              strokeWidth={2.2}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <Path d="m12 3 9 5-9 5-9-5z" />
              <Path d="m3 13 9 5 9-5" />
            </Svg>
          </TouchableOpacity>

          {/* Current Location Button */}
          <TouchableOpacity
            style={[styles.floatingButton, isDark && { backgroundColor: themeColors.navBg, borderWidth: 1, borderColor: themeColors.border }]}
            activeOpacity={0.8}
            onPress={handleLocateMe}
          >
            <Svg
              width={24}
              height={24}
              viewBox="0 0 24 24"
              fill="none"
              stroke={themeColors.textPrimary}
              strokeWidth={2.2}
              strokeLinecap="round"
            >
              <Circle cx={12} cy={12} r={6} />
              <Circle cx={12} cy={12} r={1.5} fill={themeColors.textPrimary} />
              <Path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
            </Svg>
          </TouchableOpacity>
        </Animated.View>
      )}

      {/* Pull-Up / Pull-Down Nest People Sheet peeking cleanly from behind floating BottomNavBar */}
      {!selectedMember && !longPressLocation && !editingZone && (
        <MapPeopleSheet
          members={members}
          currentUserId={deviceId}
          userProfile={userProfile}
          currentLocation={currentLocation}
          focusedMemberId={focusedMemberId}
          sheetHeightAnim={peopleSheetHeight}
          onExpandedChange={setIsPeopleSheetExpanded}
          onLocateMember={handleLocateMemberOnMap}
          onOpenDetails={handleSelectMember}
        />
      )}

      <WalkHomeTimerModal visible={isWalkHomeOpen} onClose={() => setIsWalkHomeOpen(false)} />
      <WeatherRadarModal visible={isWeatherOpen} onClose={() => setIsWeatherOpen(false)} />
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
  gpsPermPill: {
    position: 'absolute',
    top: 108,
    alignSelf: 'center',
    backgroundColor: '#FEF3C7',
    borderWidth: 1.5,
    borderColor: '#F59E0B',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    zIndex: 45,
    elevation: 6,
  },
  gpsPermPillText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 12.5,
    color: '#92400E',
  },

  /* SOS button wrapper on bottom left (animated bottom tracks Nest People sheet) */
  sosButtonWrap: {
    position: 'absolute',
    left: 16,
    bottom: 196,
    zIndex: 40,
  },
  sosButton: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#C73A27', // rgb(199, 58, 39)
    borderWidth: 2.4,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    // Exact user CSS box-shadow: rgba(199, 58, 39, 0.4) 0px 6px 16px 0px
    shadowColor: '#C73A27',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4,
    shadowRadius: 16,
    elevation: 8,
  },
  sosButtonActive: {
    backgroundColor: '#991B1B',
    borderColor: '#FEE2E2',
  },
  sosText: {
    color: '#FFFFFF',
    fontFamily: 'Fredoka-Bold',
    fontSize: 18,
    letterSpacing: 0.5,
  },

  /* Floating controls on right (Layer button & Current Location) sitting cleanly above peeking sheet */
  floatingControls: {
    position: 'absolute',
    right: 16,
    bottom: 196,
    flexDirection: 'column',
    gap: 12,
    alignItems: 'center',
    zIndex: 40,
  },
  floatingButton: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    // Exact user CSS box-shadow: rgba(23, 32, 58, 0.18) 0px 4px 14px 0px
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18,
    shadowRadius: 14,
    elevation: 6,
  },
});
