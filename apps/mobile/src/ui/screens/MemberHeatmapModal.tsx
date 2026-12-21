import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  Platform,
  StatusBar,
  ScrollView,
} from 'react-native';
import { WebView } from 'react-native-webview';
import Svg, { Path, Circle } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { CircleMember } from '../../types';
import { LEAFLET_CSS, LEAFLET_JS } from '../components/leafletBundle';
import { getMemberTravelHistory } from '../../data/travelHistory';

interface MemberHeatmapModalProps {
  visible: boolean;
  member: CircleMember | null;
  onClose: () => void;
}

interface HeatSpot {
  lat: number;
  lng: number;
  label: string;
  intensity: number; // 0.3 to 1.0
  visits: number;
  dwellText: string;
}

const PERIOD_OPTIONS = ['24h', '7 Days', '15 Days', '30 Days'] as const;

export const MemberHeatmapModal: React.FC<MemberHeatmapModalProps> = (props) => {
  if (!props.visible || !props.member) return null;
  return <MemberHeatmapModalInner {...props} member={props.member} />;
};

const MemberHeatmapModalInner: React.FC<Omit<MemberHeatmapModalProps, 'member'> & { member: CircleMember }> = ({
  visible,
  member,
  onClose,
}) => {
  const [period, setPeriod] = useState<(typeof PERIOD_OPTIONS)[number]>('7 Days');

  const hotspots: HeatSpot[] = useMemo(() => {
    const route = getMemberTravelHistory(
      member.user_id,
      member.name,
      member.color || '#2F5FD0',
      period === '24h' ? 'Past 24h' : 'Past 7 days'
    );
    const mult = period === '24h' ? 1 : period === '7 Days' ? 4 : period === '15 Days' ? 9 : 16;

    const baseSpots: HeatSpot[] = (route.points || []).map((p, idx) => {
      const isTerminal = idx === 0 || idx === route.points.length - 1;
      const intensity = isTerminal ? 0.95 : 0.45 + ((idx % 3) * 0.15);
      return {
        lat: p.lat,
        lng: p.lng,
        label: p.label || `Waypoint ${idx + 1}`,
        intensity: Math.min(1, intensity),
        visits: Math.max(1, Math.round((isTerminal ? 3 : 1) * mult)),
        dwellText: isTerminal
          ? `${Math.round(45 * mult)}m total dwell`
          : `${Math.round(12 * mult)}m visited`,
      };
    });

    if (member.last_location?.latitude && member.last_location?.longitude) {
      const exists = baseSpots.some(
        (s) =>
          Math.abs(s.lat - member.last_location!.latitude) < 0.0008 &&
          Math.abs(s.lng - member.last_location!.longitude) < 0.0008
      );
      if (!exists) {
        baseSpots.unshift({
          lat: member.last_location.latitude,
          lng: member.last_location.longitude,
          label: member.location_name || 'Current Location',
          intensity: 1,
          visits: 4 * mult,
          dwellText: `${Math.round(60 * mult)}m total dwell`,
        });
      }
    }

    return baseSpots;
  }, [member.user_id, member.name, period]);

  const topHotspots = useMemo(() => {
    return [...hotspots].sort((a, b) => b.visits - a.visits).slice(0, 3);
  }, [hotspots]);

  const htmlContent = useMemo(() => {
    const spotsJson = JSON.stringify(hotspots);
    return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <style>${LEAFLET_CSS}</style>
  <script>${LEAFLET_JS}</script>
  <style>
    * { margin:0; padding:0; box-sizing:border-box; }
    html, body, #map { width:100%; height:100%; background:#e2e8f0; }
    .leaflet-control-attribution { display: none !important; }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    var spots = ${spotsJson};
    var initLat = spots[0] ? spots[0].lat : 28.1882;
    var initLng = spots[0] ? spots[0].lng : 84.0621;

    var map = L.map('map', { zoomControl: false }).setView([initLat, initLng], 15);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(map);

    var bounds = [];
    spots.forEach(function(spot) {
      bounds.push([spot.lat, spot.lng]);
      // Outer amber glow
      L.circle([spot.lat, spot.lng], {
        radius: 160 * spot.intensity,
        stroke: false,
        fillColor: '#FACC15',
        fillOpacity: 0.22 * spot.intensity
      }).addTo(map);
      // Mid orange glow
      L.circle([spot.lat, spot.lng], {
        radius: 100 * spot.intensity,
        stroke: false,
        fillColor: '#F97316',
        fillOpacity: 0.34 * spot.intensity
      }).addTo(map);
      // Hot crimson core
      L.circle([spot.lat, spot.lng], {
        radius: 52 * spot.intensity,
        stroke: false,
        fillColor: '#EF4444',
        fillOpacity: 0.55 * spot.intensity
      }).addTo(map);

      L.circleMarker([spot.lat, spot.lng], {
        radius: 4,
        color: '#FFFFFF',
        weight: 1.5,
        fillColor: '#B91C1C',
        fillOpacity: 1
      }).bindTooltip(spot.label + ' (' + spot.visits + ' visits)', { direction: 'top' }).addTo(map);
    });

    if (bounds.length >= 2) {
      try {
        map.fitBounds(bounds, { padding: [50, 50], maxZoom: 16 });
      } catch(e) {}
    }
  </script>
</body>
</html>
    `;
  }, [hotspots]);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent={true}>
      <View style={styles.container}>
        <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" translucent={true} />

        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.closeBtn}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              onClose();
            }}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="#17203A" strokeWidth={2.4}>
              <Path d="M18 6L6 18M6 6l12 12" />
            </Svg>
          </TouchableOpacity>

          <View style={styles.headerTitleWrap}>
            <Text style={styles.headerTitle}>{member.name}'s Heat Map</Text>
            <Text style={styles.headerSub}>Frequent Locations & Dwell Zones</Text>
          </View>

          <View style={styles.heatBadge}>
            <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="#EA580C" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round">
              <Path d="M12 2c1 3 4 4.5 4 8a4 4 0 1 1-8 0c0-1.5.5-3 1.5-4.5C9.5 7 11 8 11 8s-.5-3 1-6z" />
            </Svg>
          </View>
        </View>

        {/* Period Filter Row */}
        <View style={styles.periodBar}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.periodScroll}>
            {PERIOD_OPTIONS.map((opt) => {
              const active = opt === period;
              return (
                <TouchableOpacity
                  key={opt}
                  style={[styles.periodPill, active && styles.periodPillActive]}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    setPeriod(opt);
                  }}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.periodText, active && styles.periodTextActive]}>{opt}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {/* Interactive Leaflet Heatmap */}
        <View style={styles.mapWrap}>
          <WebView
            originWhitelist={['*']}
            source={{ html: htmlContent }}
            style={StyleSheet.absoluteFillObject}
            javaScriptEnabled={true}
            domStorageEnabled={true}
          />

          {/* Intensity Legend */}
          <View style={styles.legendCard}>
            <Text style={styles.legendLabel}>Low</Text>
            <View style={[styles.legendDot, { backgroundColor: '#FACC15' }]} />
            <View style={[styles.legendDot, { backgroundColor: '#F97316' }]} />
            <View style={[styles.legendDot, { backgroundColor: '#EF4444' }]} />
            <Text style={styles.legendLabel}>High Dwell</Text>
          </View>
        </View>

        {/* Top Hotspots Bottom Card */}
        <View style={styles.bottomCard}>
          <Text style={styles.bottomTitle}>Top Visited Places ({period})</Text>
          {topHotspots.map((spot, idx) => (
            <View key={`${spot.label}-${idx}`} style={styles.hotspotRow}>
              <View style={[styles.rankBadge, { backgroundColor: idx === 0 ? '#FEE2E2' : idx === 1 ? '#FFEDD5' : '#FEF9C3' }]}>
                <Text style={[styles.rankText, { color: idx === 0 ? '#DC2626' : idx === 1 ? '#EA580C' : '#CA8A04' }]}>
                  #{idx + 1}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.spotName} numberOfLines={1}>{spot.label}</Text>
                <Text style={styles.spotMeta}>{spot.dwellText}</Text>
              </View>
              <View style={styles.visitPill}>
                <Text style={styles.visitPillText}>{spot.visits} visits</Text>
              </View>
            </View>
          ))}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F3F7FF',
  },
  header: {
    paddingTop: Platform.OS === 'ios' ? 52 : (StatusBar.currentHeight || 28) + 12,
    paddingHorizontal: 18,
    paddingBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitleWrap: {
    alignItems: 'center',
  },
  headerTitle: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 18,
    color: '#17203A',
  },
  headerSub: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 1,
  },
  heatBadge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#FFF7ED',
    borderWidth: 1,
    borderColor: '#FED7AA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  periodBar: {
    backgroundColor: '#FFFFFF',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  periodScroll: {
    paddingHorizontal: 16,
    gap: 8,
  },
  periodPill: {
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: 18,
    backgroundColor: '#F1F5F9',
  },
  periodPillActive: {
    backgroundColor: '#EA580C',
  },
  periodText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 13,
    color: '#475569',
  },
  periodTextActive: {
    color: '#FFFFFF',
    fontFamily: 'Nunito-ExtraBold',
  },
  mapWrap: {
    flex: 1,
    position: 'relative',
  },
  legendCard: {
    position: 'absolute',
    top: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.95)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.14,
    shadowRadius: 6,
    elevation: 4,
  },
  legendLabel: {
    fontFamily: 'Nunito-Bold',
    fontSize: 10.5,
    color: '#475569',
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  bottomCard: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 26,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    gap: 10,
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 10,
  },
  bottomTitle: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 15,
    color: '#17203A',
  },
  hotspotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  rankBadge: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankText: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 13,
  },
  spotName: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 13.5,
    color: '#17203A',
  },
  spotMeta: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11,
    color: '#64748B',
  },
  visitPill: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 10,
  },
  visitPillText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 11,
    color: '#2F5FD0',
  },
});
