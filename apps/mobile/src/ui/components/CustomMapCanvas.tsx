import React from 'react';
import { View, StyleSheet, Dimensions, Text } from 'react-native';
import { Theme } from '../theme';
import { CircleMember } from '../../types';

interface CustomMapCanvasProps {
  members: CircleMember[];
}

const { width: SCREEN_WIDTH } = Dimensions.get('window');

export const CustomMapCanvas: React.FC<CustomMapCanvasProps> = ({ members }) => {
  return (
    <View style={styles.container}>
      {/* 1. Map Base (Soft Green Grass Land) */}
      <View style={styles.landBase} />

      {/* 2. Top Water Basin / Bay (#BFDDF5) */}
      <View style={styles.waterBasin} />
      <View style={styles.waterWave1} />
      <View style={styles.waterWave2} />

      {/* 3. Parks / Green Reserves (#CDE6C5) */}
      <View style={styles.parkRight} />
      <View style={styles.parkLeft} />

      {/* 4. Road Network */}
      {/* Arterial Highway (#FFE7A0 - 20px) */}
      <View style={styles.highway} />

      {/* White Grid Streets (#FFFFFF - 16px, 12px, 10px) */}
      <View style={styles.streetHorizontal1} />
      <View style={styles.streetHorizontal2} />
      <View style={styles.streetHorizontal3} />
      <View style={styles.streetVertical1} />
      <View style={styles.streetVertical2} />

      {/* 5. Safe Zones (Geofence Circles) */}
      {/* Zone 1: Safe Home Sanctuary (Blue Dashed) */}
      <View style={styles.zoneBlue}>
        <View style={styles.zoneBlueInner} />
        <View style={styles.zoneBadgeBlue}>
          <Text style={styles.zoneBadgeText}>HOME</Text>
        </View>
      </View>

      {/* Zone 2: School / Activity Zone (Purple Dashed) */}
      <View style={styles.zonePurple}>
        <View style={styles.zonePurpleInner} />
        <View style={styles.zoneBadgePurple}>
          <Text style={styles.zoneBadgeText}>SCHOOL</Text>
        </View>
      </View>

      {/* 6. Dotted Transit / Breadcrumb Trail */}
      <View style={styles.trailDot1} />
      <View style={styles.trailDot2} />
      <View style={styles.trailDot3} />
      <View style={styles.trailDot4} />

      {/* 7. Live Family Member Avatars */}
      {members.map((member, index) => {
        const positions = [
          { top: 180, left: 95 }, // Inside Home Zone
          { top: 290, left: 240 }, // On Transit / Highway
          { top: 150, left: 295 }, // Near School Zone
        ];
        const pos = positions[index % positions.length];

        return (
          <View key={member.user_id} style={[styles.avatarMarker, { top: pos.top, left: pos.left }]}>
            <View style={styles.avatarPulse} />
            <View
              style={[
                styles.avatarCircle,
                member.role === 'PARENT' ? styles.avatarParent : styles.avatarChild,
              ]}
            >
              <Text style={styles.avatarInitials}>{member.name[0]}</Text>
            </View>
            <View style={styles.avatarBadge}>
              <Text style={styles.avatarName}>{member.name.split(' ')[0]}</Text>
              <Text style={styles.avatarSub}>
                {member.last_location ? `${member.last_location.battery_percentage}%` : 'Online'}
              </Text>
            </View>
          </View>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: Theme.colors.map.land,
    overflow: 'hidden',
  },
  landBase: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: Theme.colors.map.land,
  },

  // Water Basin
  waterBasin: {
    position: 'absolute',
    top: -20,
    left: -20,
    right: -20,
    height: 100,
    backgroundColor: Theme.colors.map.water,
    borderBottomLeftRadius: 60,
    borderBottomRightRadius: 80,
  },
  waterWave1: {
    position: 'absolute',
    top: 50,
    left: 40,
    width: 140,
    height: 50,
    backgroundColor: Theme.colors.map.water,
    borderRadius: 25,
  },
  waterWave2: {
    position: 'absolute',
    top: 40,
    right: 30,
    width: 160,
    height: 60,
    backgroundColor: Theme.colors.map.water,
    borderRadius: 30,
  },

  // Parks
  parkRight: {
    position: 'absolute',
    top: 250,
    left: 236,
    width: 170,
    height: 130,
    borderRadius: 30,
    backgroundColor: Theme.colors.map.park,
  },
  parkLeft: {
    position: 'absolute',
    top: 250,
    left: 20,
    width: 56,
    height: 100,
    borderRadius: 14,
    backgroundColor: Theme.colors.map.park,
    opacity: 0.6,
  },

  // Roads
  highway: {
    position: 'absolute',
    top: 285,
    left: -20,
    right: -20,
    height: 20,
    backgroundColor: Theme.colors.map.highway,
    transform: [{ rotate: '1.5deg' }],
  },
  streetHorizontal1: {
    position: 'absolute',
    top: 190,
    left: -20,
    right: -20,
    height: 16,
    backgroundColor: Theme.colors.map.road,
    transform: [{ rotate: '3deg' }],
  },
  streetHorizontal2: {
    position: 'absolute',
    top: 390,
    left: -20,
    right: -20,
    height: 12,
    backgroundColor: Theme.colors.map.road,
    transform: [{ rotate: '-3.5deg' }],
  },
  streetHorizontal3: {
    position: 'absolute',
    top: 500,
    left: -20,
    right: -20,
    height: 10,
    backgroundColor: Theme.colors.map.road,
    transform: [{ rotate: '2.5deg' }],
  },
  streetVertical1: {
    position: 'absolute',
    top: 90,
    bottom: -20,
    left: 100,
    width: 16,
    backgroundColor: Theme.colors.map.road,
    transform: [{ rotate: '2.5deg' }],
  },
  streetVertical2: {
    position: 'absolute',
    top: 90,
    bottom: -20,
    left: 300,
    width: 12,
    backgroundColor: Theme.colors.map.road,
    transform: [{ rotate: '1.8deg' }],
  },

  // Geofence Zones
  zoneBlue: {
    position: 'absolute',
    top: 153,
    left: 58,
    width: 104,
    height: 104,
    borderRadius: 52,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: Theme.colors.map.routeBlue,
    backgroundColor: 'rgba(47, 95, 208, 0.12)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  zoneBlueInner: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: 'rgba(47, 95, 208, 0.06)',
  },
  zoneBadgeBlue: {
    position: 'absolute',
    bottom: -6,
    backgroundColor: Theme.colors.map.routeBlue,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  zonePurple: {
    position: 'absolute',
    top: 117,
    left: 262,
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: Theme.colors.map.zonePurple,
    backgroundColor: 'rgba(122, 76, 194, 0.12)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  zonePurpleInner: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: 'rgba(122, 76, 194, 0.06)',
  },
  zoneBadgePurple: {
    position: 'absolute',
    bottom: -6,
    backgroundColor: Theme.colors.map.zonePurple,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  zoneBadgeText: {
    color: '#FFFFFF',
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 0.5,
  },

  // Trail dots
  trailDot1: {
    position: 'absolute',
    top: 220,
    left: 140,
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: Theme.colors.map.routeBlue,
  },
  trailDot2: {
    position: 'absolute',
    top: 245,
    left: 175,
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: Theme.colors.map.routeBlue,
  },
  trailDot3: {
    position: 'absolute',
    top: 270,
    left: 215,
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: Theme.colors.map.routeBlue,
  },
  trailDot4: {
    position: 'absolute',
    top: 300,
    left: 255,
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: Theme.colors.map.routeBlue,
  },

  // Member Markers
  avatarMarker: {
    position: 'absolute',
    alignItems: 'center',
    zIndex: 20,
  },
  avatarPulse: {
    position: 'absolute',
    top: -4,
    left: 4,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(47, 95, 208, 0.25)',
  },
  avatarCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
    ...Theme.shadows.card,
  },
  avatarParent: {
    backgroundColor: Theme.colors.primary,
  },
  avatarChild: {
    backgroundColor: Theme.colors.accentPurple,
  },
  avatarInitials: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 14,
  },
  avatarBadge: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: Theme.borderRadius.sm,
    marginTop: 4,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...Theme.shadows.card,
  },
  avatarName: {
    fontSize: 11,
    fontWeight: '700',
    color: Theme.colors.textPrimary,
  },
  avatarSub: {
    fontSize: 9,
    fontWeight: '600',
    color: Theme.colors.success,
  },
});
