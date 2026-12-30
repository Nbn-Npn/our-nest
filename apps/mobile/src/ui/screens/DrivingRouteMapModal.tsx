import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  StatusBar,
  useWindowDimensions,
  PanResponder,
} from 'react-native';
import { WebView } from 'react-native-webview';
import Svg, { Path, Circle, Rect } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { CircleMember } from '../../types';
import { LEAFLET_CSS, LEAFLET_JS } from '../components/leafletBundle';
import { TravelTrackingService } from '../../core/TravelTrackingService';
import { useGuardian } from '../../context/GuardianContext';
import { RoadRoutingService, RoadCoord } from '../../core/RoadRoutingService';
import { ModeLineIcon } from '../components/LineArtIcons';
import { useAppTheme, useThemedStyles, adaptColorForDark } from '../theme';

interface DrivingRouteMapModalProps {
  visible: boolean;
  member: CircleMember | null;
  tripData?: any;
  onClose: () => void;
}

interface IncidentPin {
  id: string;
  type: 'rapid_accel' | 'hard_braking' | 'phone_usage' | 'high_speed' | 'accident';
  label: string;
  time: string;
  lat: number;
  lng: number;
  color: string;
}

export const DrivingRouteMapModal: React.FC<DrivingRouteMapModalProps> = (props) => {
  if (!props.visible) return null;
  return <DrivingRouteMapModalInner {...props} />;
};

const DrivingRouteMapModalInner: React.FC<DrivingRouteMapModalProps> = ({
  visible,
  member,
  tripData,
  onClose,
}) => {
  const { deviceId, userProfile } = useGuardian();
  const { isDark } = useAppTheme();
  const styles = useThemedStyles(baseStyles);
  const isMe =
    !member ||
    member.user_id === deviceId ||
    member.user_id === 'user-me' ||
    member.name === 'YOU' ||
    (Boolean(userProfile.name) && member.name === userProfile.name);
  const effectiveTrip = tripData || (isMe ? TravelTrackingService.getInstance().getLatestTrip() : null);
  const displayName = isMe ? (userProfile.name || 'YOU') : member?.name || 'Member';
  const avatarUrl = isMe ? (userProfile.avatar_url || member?.avatar_url) : member?.avatar_url;
  const initial = isMe ? (userProfile.initial || userProfile.name?.charAt(0).toUpperCase() || 'M') : member?.avatar_initial || displayName.charAt(0).toUpperCase();
  const avatarColor = member?.color || (isMe ? userProfile.avatarColor : '#F97316') || '#F97316';

  const { width: winW } = useWindowDimensions();
  const [sliderProgress, setSliderProgress] = useState(0.85); // 0 to 1
  const [sliderWidth, setSliderWidth] = useState(Math.max(200, winW - 64));
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<1 | 2 | 4>(1);
  const playTimerRef = useRef<any>(null);
  const webViewRef = useRef<WebView | null>(null);

  // Auto-play timer effect
  useEffect(() => {
    if (isPlaying) {
      const stepDuration = 100;
      const totalPlaybackTime = 12000 / playbackSpeed;
      const increment = stepDuration / totalPlaybackTime;

      playTimerRef.current = setInterval(() => {
        setSliderProgress((prev) => {
          if (prev >= 1) {
            setIsPlaying(false);
            return 1;
          }
          return Math.min(1, prev + increment);
        });
      }, stepDuration);
    } else {
      if (playTimerRef.current) clearInterval(playTimerRef.current);
    }

    return () => {
      if (playTimerRef.current) clearInterval(playTimerRef.current);
    };
  }, [isPlaying, playbackSpeed]);

  const handleTogglePlay = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (sliderProgress >= 1) {
      setSliderProgress(0);
      setIsPlaying(true);
    } else {
      setIsPlaying(!isPlaying);
    }
  };

  const handleCycleSpeed = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setPlaybackSpeed((prev) => (prev === 1 ? 2 : prev === 2 ? 4 : 1));
  };

  // Strictly real GPS recorded route points (zero fake fallback routes)
  const routePoints = useMemo(() => {
    const rawPts = effectiveTrip?.routePoints || effectiveTrip?.points;
    if (Array.isArray(rawPts) && rawPts.length >= 2) {
      return rawPts
        .filter((p: any) => p && Number.isFinite(p.lat) && Number.isFinite(p.lng) && (p.lat !== 0 || p.lng !== 0))
        .map((p: any) => ({
          lat: p.lat,
          lng: p.lng,
          time: p.time || '--',
          speed: typeof p.speed === 'string' ? p.speed : `${p.speedMph ?? 0} mph`,
          incident: p.incident,
          incidentLabel: p.incidentLabel,
        }));
    }
    return [];
  }, [effectiveTrip?.routePoints, effectiveTrip?.points]);

  const initialRoad: RoadCoord[] = useMemo(() => {
    return routePoints.map((p: any) => ({ lat: p.lat, lng: p.lng }));
  }, [routePoints]);

  const [roadCoords, setRoadCoords] = useState<RoadCoord[]>(initialRoad);

  useEffect(() => {
    setRoadCoords(initialRoad);
    let isMounted = true;
    if (routePoints.length >= 2) {
      RoadRoutingService.getRoadMatchedRoute(
        routePoints.map((p: any) => ({ lat: p.lat, lng: p.lng })),
        'driving'
      )
        .then((coords) => {
          if (isMounted && coords && coords.length > 1) {
            setRoadCoords(coords);
          }
        })
        .catch(() => {});
    }
    return () => {
      isMounted = false;
    };
  }, [routePoints, initialRoad]);

  const incidents: IncidentPin[] = useMemo(() => {
    const list: IncidentPin[] = [];
    if (Array.isArray(effectiveTrip?.incidents)) {
      effectiveTrip.incidents.forEach((inc: any, idx: number) => {
        if (!inc || !Number.isFinite(inc.lat) || !Number.isFinite(inc.lng)) return;
        list.push({
          id: inc.id || `inc-trip-${idx}`,
          type: inc.type || 'hard_braking',
          label: inc.label || 'Driving Event',
          time: inc.time || '--',
          lat: inc.lat,
          lng: inc.lng,
          color:
            inc.type === 'rapid_accel'
              ? '#0D9488'
              : inc.type === 'hard_braking' || inc.type === 'accident'
              ? '#EF4444'
              : inc.type === 'phone_usage'
              ? '#7C3AED'
              : '#F59E0B',
        });
      });
    }
    routePoints.forEach((pt: any, idx: number) => {
      if (pt.incident) {
        list.push({
          id: `inc-${idx}`,
          type: pt.incident,
          label: pt.incidentLabel || (pt.incident === 'rapid_accel' ? 'Rapid Accel' : pt.incident === 'hard_braking' ? 'Hard Braking' : 'High Speed'),
          time: pt.time,
          lat: pt.lat,
          lng: pt.lng,
          color: pt.incident === 'rapid_accel' ? '#0D9488' : pt.incident === 'hard_braking' ? '#EF4444' : '#F59E0B',
        });
      }
    });
    return list;
  }, [routePoints, effectiveTrip?.incidents]);

  // Compute interpolated scrubber position along real road path
  const activePath = roadCoords.length > 0 ? roadCoords : routePoints.map((p: any) => ({ lat: p.lat, lng: p.lng }));
  const totalPathPoints = activePath.length;
  const floatIndex = sliderProgress * Math.max(0, totalPathPoints - 1);
  const baseIndex = Math.min(Math.floor(floatIndex), totalPathPoints - 1);
  const nextIndex = Math.min(baseIndex + 1, totalPathPoints - 1);
  const fraction = floatIndex - baseIndex;

  const ptA = activePath[baseIndex] || { lat: 28.1852, lng: 84.0315 };
  const ptB = activePath[nextIndex] || ptA;
  const currentLat = ptA.lat + (ptB.lat - ptA.lat) * fraction;
  const currentLng = ptA.lng + (ptB.lng - ptA.lng) * fraction;

  // Milestone time and speed from discrete route points
  const totalWaypoints = routePoints.length;
  const milestoneFloat = sliderProgress * Math.max(0, totalWaypoints - 1);
  const mBase = Math.min(Math.floor(milestoneFloat), totalWaypoints - 1);
  const mNext = Math.min(mBase + 1, totalWaypoints - 1);
  const mFrac = milestoneFloat - mBase;
  const mPtA = routePoints[mBase] || { time: '5:50 PM', speed: '15 mph' };
  const mPtB = routePoints[mNext] || mPtA;
  const currentTime = mFrac > 0.5 ? mPtB.time : mPtA.time;
  const currentSpeed = mFrac > 0.5 ? mPtB.speed : mPtA.speed;

  // Update map marker when slider moves
  useEffect(() => {
    if (webViewRef.current && totalPathPoints > 0) {
      const js = `if (window.setCarPosition) { window.setCarPosition(${currentLat}, ${currentLng}, "${currentTime}"); } true;`;
      webViewRef.current.injectJavaScript(js);
    }
  }, [currentLat, currentLng, currentTime, totalPathPoints]);

  // Update road geometry if resolved asynchronously
  useEffect(() => {
    if (webViewRef.current && roadCoords.length > 1) {
      const js = `if (window.setRoadRoute) { window.setRoadRoute(${JSON.stringify(roadCoords)}); } true;`;
      webViewRef.current.injectJavaScript(js);
    }
  }, [roadCoords]);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (evt) => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        updateProgressFromTouch(evt.nativeEvent.locationX);
      },
      onPanResponderMove: (evt) => {
        updateProgressFromTouch(evt.nativeEvent.locationX);
      },
      onPanResponderRelease: () => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      },
    })
  ).current;

  const updateProgressFromTouch = (touchX: number) => {
    const clamped = Math.max(0, Math.min(sliderWidth, touchX));
    setSliderProgress(clamped / sliderWidth);
  };

  const reCenterMap = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (webViewRef.current) {
      webViewRef.current.injectJavaScript(`if (window.fitRouteBounds) { window.fitRouteBounds(); } true;`);
    }
  };

  const distMiles = effectiveTrip?.distanceMiles ?? (effectiveTrip?.distanceKm ? Number((effectiveTrip.distanceKm * 0.621371).toFixed(1)) : 0);
  const maxMph = effectiveTrip?.topSpeedMph ?? (effectiveTrip?.topSpeedKmh ? Math.round(effectiveTrip.topSpeedKmh * 0.621371) : 0);

  const topSpeedPt = useMemo(() => {
    if (effectiveTrip?.topSpeedPoint?.lat && effectiveTrip?.topSpeedPoint?.lng) {
      return effectiveTrip.topSpeedPoint;
    }
    let best: any = null;
    for (const p of routePoints as any[]) {
      const mph = parseInt(String(p.speed || '0'), 10) || 0;
      if (mph > 0 && (!best || mph > best.speedMph)) {
        best = { lat: p.lat, lng: p.lng, time: p.time, speedMph: mph };
      }
    }
    return best;
  }, [effectiveTrip?.topSpeedPoint, routePoints]);

  const tripStats = {
    distanceStr: distMiles > 0 ? `${distMiles} mi Trip` : 'No Drive Recorded',
    maxSpeed: maxMph,
    highSpeed: effectiveTrip?.highSpeed ?? 0,
    phoneUsage: effectiveTrip?.phoneUsageMin ?? 0,
    hardBraking: effectiveTrip?.hardBraking ?? 0,
    rapidAccel: effectiveTrip?.rapidAccel ?? 0,
    startLoc: effectiveTrip?.startAddress || 'Start Location',
    startTime: routePoints[0]?.time || '--',
    endLoc: effectiveTrip?.endAddress || 'Destination',
    endTime: routePoints[routePoints.length - 1]?.time || '--',
  };

  const hasRoute = routePoints.length >= 2;
  const routeCoordsJson = JSON.stringify(activePath.map((p: any) => [p.lat, p.lng]));
  const incidentsJson = JSON.stringify(incidents);
  const topSpeedJson = JSON.stringify(topSpeedPt || null);
  const startPtJson = JSON.stringify(hasRoute ? [routePoints[0].lat, routePoints[0].lng] : [0, 0]);
  const endPtJson = JSON.stringify(hasRoute ? [routePoints[routePoints.length - 1].lat, routePoints[routePoints.length - 1].lng] : [0, 0]);

  const htmlContent = useMemo(
    () => `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <style>
    ${LEAFLET_CSS}
  </style>
  <style>
    html, body, #map {
      width: 100%;
      height: 100%;
      margin: 0;
      padding: 0;
      background: ${isDark ? '#0B1120' : '#E8ECEF'};
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    }
    ${isDark ? '.leaflet-tile-pane { filter: invert(100%) hue-rotate(180deg) brightness(90%) contrast(94%) saturate(80%); }' : ''}
    .leaflet-control-attribution { display: none !important; }
    
    .incident-marker-wrap {
      display: flex;
      flex-direction: column;
      align-items: center;
      transform: translate(-50%, -50%);
    }
    .incident-pill {
      background: #FFFFFF;
      color: #1E293B;
      font-size: 11px;
      font-weight: 700;
      padding: 3px 8px;
      border-radius: 12px;
      box-shadow: 0 2px 8px rgba(0,0,0,0.18);
      margin-bottom: 4px;
      white-space: nowrap;
    }
    .incident-donut {
      width: 18px;
      height: 18px;
      border-radius: 50%;
      background: #FFFFFF;
      border: 4px solid #0D9488;
      box-shadow: 0 2px 6px rgba(0,0,0,0.25);
    }

    .start-dot {
      width: 14px;
      height: 14px;
      border-radius: 50%;
      background: #2563EB;
      border: 3px solid #FFFFFF;
      box-shadow: 0 2px 6px rgba(0,0,0,0.3);
    }
    .end-dot {
      width: 18px;
      height: 18px;
      border-radius: 50%;
      background: #2563EB;
      border: 4px solid #FFFFFF;
      box-shadow: 0 2px 8px rgba(0,0,0,0.35);
    }

    .car-avatar-pin {
      width: 38px;
      height: 38px;
      border-radius: 50%;
      background: ${avatarColor};
      color: #FFFFFF;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 17px;
      font-weight: 800;
      border: 3px solid #FFFFFF;
      box-shadow: 0 4px 14px rgba(249, 115, 22, 0.45);
      position: relative;
    }
    .car-avatar-pin::after {
      content: '';
      position: absolute;
      bottom: -6px;
      left: 50%;
      transform: translateX(-50%);
      width: 0;
      height: 0;
      border-left: 5px solid transparent;
      border-right: 5px solid transparent;
      border-top: 6px solid #FFFFFF;
    }
  </style>
  <script>
    ${LEAFLET_JS}
  </script>
</head>
<body>
  <div id="map"></div>
  <script>
    var routeCoords = ${routeCoordsJson};
    var incidents = ${incidentsJson};
    var topSpeedPt = ${topSpeedJson};
    var startPt = ${startPtJson};
    var endPt = ${endPtJson};

    var map = L.map('map', {
      zoomControl: false,
      attributionControl: false
    }).setView(startPt, 14);

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19
    }).addTo(map);

    if (topSpeedPt && typeof topSpeedPt.lat === 'number' && typeof topSpeedPt.lng === 'number' && topSpeedPt.speedMph > 0) {
      var tsHtml = '<div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);">' +
        '<div style="background:#0F172A;color:#FFFFFF;font-size:10.5px;font-weight:800;padding:3px 8px;border-radius:10px;white-space:nowrap;border:1.5px solid #F59E0B;box-shadow:0 3px 10px rgba(0,0,0,0.32);">Top ' + topSpeedPt.speedMph + ' mph' + (topSpeedPt.time ? ' · ' + topSpeedPt.time : '') + '</div>' +
        '<div style="width:12px;height:12px;border-radius:50%;background:#F59E0B;border:2.5px solid #FFFFFF;margin-top:3px;"></div>' +
      '</div>';
      L.marker([topSpeedPt.lat, topSpeedPt.lng], {
        icon: L.divIcon({ className: '', html: tsHtml, iconSize: [0, 0], iconAnchor: [0, 0] }),
        zIndexOffset: 900
      }).addTo(map);
    }

    // 1. Blue Route Line
    var polyline = L.polyline(routeCoords, {
      color: '#3B82F6',
      weight: 6,
      opacity: 0.9,
      lineCap: 'round',
      lineJoin: 'round'
    }).addTo(map);

    window.fitRouteBounds = function() {
      try {
        map.fitBounds(polyline.getBounds(), { padding: [60, 60] });
      } catch(e) {}
    };
    fitRouteBounds();

    window.setRoadRoute = function(newCoords) {
      if (!map || !newCoords || newCoords.length < 2) return;
      var newLatLngs = newCoords.map(function(p) { return [p.lat, p.lng]; });
      if (polyline) polyline.setLatLngs(newLatLngs);
      fitRouteBounds();
    };

    // 2. Start Marker
    L.marker(startPt, {
      icon: L.divIcon({
        className: 'start-marker-icon',
        html: '<div class="start-dot"></div>',
        iconSize: [14, 14],
        iconAnchor: [7, 7]
      })
    }).addTo(map);

    // 3. End Marker
    L.marker(endPt, {
      icon: L.divIcon({
        className: 'end-marker-icon',
        html: '<div class="end-dot"></div>',
        iconSize: [18, 18],
        iconAnchor: [9, 9]
      })
    }).addTo(map);

    // 4. Incident Markers
    incidents.forEach(function(inc) {
      L.marker([inc.lat, inc.lng], {
        icon: L.divIcon({
          className: 'incident-icon',
          html: '<div class="incident-marker-wrap"><div class="incident-pill">' + inc.time + '</div><div class="incident-donut" style="border-color:' + inc.color + '"></div></div>',
          iconSize: [60, 40],
          iconAnchor: [30, 30]
        })
      }).addTo(map);
    });

    // 5. Scrubber Avatar Car Pin
    var carAvatarHtml = '${avatarUrl}'
      ? '<img src="${avatarUrl}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;" onerror="this.style.display=\\'none\\'; if(this.nextElementSibling) this.nextElementSibling.style.display=\\'flex\\';" /><span style="display:none;">${initial}</span>'
      : '<span>${initial}</span>';

    var carMarker = L.marker(routeCoords[Math.floor(routeCoords.length * 0.85)] || startPt, {
      icon: L.divIcon({
        className: 'car-icon',
        html: '<div class="car-avatar-pin" style="overflow:hidden;display:flex;align-items:center;justify-content:center;">' + carAvatarHtml + '</div>',
        iconSize: [38, 44],
        iconAnchor: [19, 42]
      }),
      zIndexOffset: 1000
    }).addTo(map);

    window.setCarPosition = function(lat, lng) {
      if (carMarker) {
        carMarker.setLatLng([lat, lng]);
      }
    };
  </script>
</body>
</html>
  `,
    [avatarColor, avatarUrl, initial, routeCoordsJson, incidentsJson, topSpeedJson, startPtJson, endPtJson, isDark]
  );

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent={true}>
      <View style={styles.container}>
        <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} backgroundColor="transparent" translucent={true} />

        {/* Offline-Ready Leaflet Map Canvas */}
        <WebView
          ref={webViewRef}
          originWhitelist={['*']}
          source={{ html: htmlContent, baseUrl: 'https://tile.openstreetmap.org' }}
          style={styles.map}
          javaScriptEnabled={true}
          domStorageEnabled={true}
          scrollEnabled={false}
        />

        {/* Top Floating Bar */}
        <View style={styles.topBar}>
          <TouchableOpacity style={styles.topBackBtn} onPress={onClose} activeOpacity={0.8}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={isDark ? '#F1F5F9' : '#1E293B'} strokeWidth={2.5}>
              <Path d="M15 18l-6-6 6-6" />
            </Svg>
          </TouchableOpacity>

          <View style={styles.tripBadge}>
            <Text style={styles.tripBadgeText}>{tripStats.distanceStr}</Text>
          </View>

          <View style={styles.topRightControls}>
            <TouchableOpacity style={styles.topCircleBtn} activeOpacity={0.8}>
              <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="#2563EB" strokeWidth={2.2}>
                <Circle cx="12" cy="12" r="10" />
                <Path d="M12 8v4M12 16h.01" />
              </Svg>
            </TouchableOpacity>

            <TouchableOpacity style={styles.topCircleBtn} onPress={reCenterMap} activeOpacity={0.8}>
              <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={isDark ? '#F1F5F9' : '#1E293B'} strokeWidth={2.2}>
                <Circle cx="12" cy="12" r="3" />
                <Circle cx="12" cy="12" r="7" strokeDasharray="3 3" />
              </Svg>
            </TouchableOpacity>
          </View>
        </View>

        {/* Bottom Floating Telematics Card */}
        <View style={styles.bottomCard}>
          {/* Telematics Metrics Icons & Numbers */}
          <View style={styles.metricsRow}>
            {/* 1. Max Speed */}
            <View style={styles.metricItem}>
              <View style={[styles.metricIconWrap, { backgroundColor: '#FFEDD5' }]}>
                <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#EA580C" strokeWidth={2.2}>
                  <Path d="M12 2v2M12 20v2M2 12h2M20 12h2" />
                  <Circle cx="12" cy="12" r="4" />
                </Svg>
              </View>
              <Text style={styles.metricValue}>{tripStats.maxSpeed}</Text>
              <Text style={styles.metricLabel}>Max Speed</Text>
            </View>

            {/* 2. High Speed */}
            <View style={styles.metricItem}>
              <View style={[styles.metricIconWrap, { backgroundColor: '#FFEDD5' }]}>
                <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#F97316" strokeWidth={2.2}>
                  <Rect x="4" y="8" width="16" height="8" rx="4" />
                </Svg>
              </View>
              <Text style={styles.metricValue}>{tripStats.highSpeed}</Text>
              <Text style={styles.metricLabel}>High Speed</Text>
            </View>

            {/* 3. Phone Usage */}
            <View style={styles.metricItem}>
              <View style={[styles.metricIconWrap, { backgroundColor: adaptColorForDark('#FEE2E2', isDark, 'input') }]}>
                <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#EF4444" strokeWidth={2.2}>
                  <Circle cx="12" cy="12" r="5" />
                </Svg>
              </View>
              <Text style={styles.metricValue}>{tripStats.phoneUsage}</Text>
              <Text style={styles.metricLabel}>Phone Usage</Text>
            </View>

            {/* 4. Hard Braking */}
            <View style={styles.metricItem}>
              <View style={[styles.metricIconWrap, { backgroundColor: '#EDE9FE' }]}>
                <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#8B5CF6" strokeWidth={2.2}>
                  <Circle cx="12" cy="12" r="5" />
                </Svg>
              </View>
              <Text style={styles.metricValue}>{tripStats.hardBraking}</Text>
              <Text style={styles.metricLabel}>Hard Braking</Text>
            </View>

            {/* 5. Rapid Accel */}
            <View style={styles.metricItem}>
              <View style={[styles.metricIconWrap, { backgroundColor: '#CCFBF1' }]}>
                <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#0D9488" strokeWidth={2.2}>
                  <Circle cx="12" cy="12" r="5" />
                </Svg>
              </View>
              <Text style={styles.metricValue}>{tripStats.rapidAccel}</Text>
              <Text style={styles.metricLabel}>Rapid Accel</Text>
            </View>
          </View>

          {/* Scrubber Speed Callout & Playback Controls */}
          <View style={styles.playbackControlsRow}>
            <TouchableOpacity
              style={styles.playPauseBtn}
              onPress={handleTogglePlay}
              activeOpacity={0.8}
            >
              {isPlaying ? (
                <Svg width={16} height={16} viewBox="0 0 24 24" fill="#2563EB">
                  <Rect x="6" y="4" width="4" height="16" rx="1" />
                  <Rect x="14" y="4" width="4" height="16" rx="1" />
                </Svg>
              ) : (
                <Svg width={16} height={16} viewBox="0 0 24 24" fill="#2563EB">
                  <Path d="M5 3l14 9-14 9V3z" />
                </Svg>
              )}
            </TouchableOpacity>

            <View style={styles.speedCalloutRow}>
              <ModeLineIcon mode="driving" size={16} color="#2563EB" />
              <Text style={styles.speedCalloutText}>
                {currentTime} · {currentSpeed}
              </Text>
            </View>

            <TouchableOpacity
              style={styles.speedPillBtn}
              onPress={handleCycleSpeed}
              activeOpacity={0.8}
            >
              <Text style={styles.speedPillText}>{playbackSpeed}x</Text>
            </TouchableOpacity>
          </View>

          {/* Interactive Timeline Scrubber Slider */}
          <View
            style={styles.scrubberContainer}
            onLayout={(e) => setSliderWidth(e.nativeEvent.layout.width)}
            {...panResponder.panHandlers}
          >
            <View style={styles.scrubberTrack}>
              <View style={[styles.scrubberProgress, { width: `${sliderProgress * 100}%` }]} />
            </View>
            <View
              style={[
                styles.scrubberThumb,
                {
                  left: Math.max(0, Math.min(sliderWidth - 36, sliderProgress * sliderWidth - 18)),
                  backgroundColor: avatarColor,
                },
              ]}
            >
              <Text style={styles.scrubberThumbInitial}>{initial}</Text>
            </View>
          </View>

          {/* Start and End Locations */}
          <View style={styles.tripPointsCard}>
            {/* Start Point */}
            <View style={styles.locationRow}>
              <View style={styles.pointDotContainer}>
                <View style={styles.bluePinDot} />
                <View style={styles.dottedConnector} />
              </View>
              <View style={styles.locInfo}>
                <Text style={styles.locName}>{tripStats.startLoc}</Text>
              </View>
              <Text style={styles.locTime}>{tripStats.startTime}</Text>
            </View>

            {/* End Point */}
            <View style={styles.locationRow}>
              <View style={styles.pointDotContainer}>
                <Svg width={18} height={18} viewBox="0 0 24 24" fill="#2563EB">
                  <Path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z" />
                </Svg>
              </View>
              <View style={styles.locInfo}>
                <Text style={styles.locName}>{tripStats.endLoc}</Text>
              </View>
              <Text style={styles.locTime}>{tripStats.endTime}</Text>
            </View>
          </View>

          {/* Bottom gesture line */}
          <View style={styles.homeIndicator} />
        </View>
      </View>
    </Modal>
  );
};

const baseStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  map: {
    ...StyleSheet.absoluteFillObject,
  },
  topBar: {
    position: 'absolute',
    top: 48,
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 20,
  },
  topBackBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 4,
  },
  tripBadge: {
    backgroundColor: '#99F6E4',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    shadowColor: '#0D9488',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
    elevation: 3,
  },
  tripBadgeText: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 16,
    color: '#0F172A',
  },
  topRightControls: {
    flexDirection: 'row',
    gap: 8,
  },
  topCircleBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 4,
  },
  bottomCard: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 16,
    paddingHorizontal: 20,
    paddingBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.1,
    shadowRadius: 18,
    elevation: 16,
    zIndex: 20,
  },
  metricsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  metricItem: {
    alignItems: 'center',
    flex: 1,
  },
  metricIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  metricValue: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 18,
    color: '#0F172A',
    lineHeight: 22,
  },
  metricLabel: {
    fontFamily: 'Nunito-SemiBold',
    fontSize: 10.5,
    color: '#94A3B8',
    textAlign: 'center',
    marginTop: 2,
  },
  playbackControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  playPauseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  speedPillBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  speedPillText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12,
    color: '#2563EB',
  },
  speedCalloutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  carEmoji: {
    fontSize: 16,
  },
  speedCalloutText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12.5,
    color: '#64748B',
  },
  scrubberContainer: {
    height: 36,
    justifyContent: 'center',
    position: 'relative',
    marginBottom: 16,
  },
  scrubberTrack: {
    height: 6,
    backgroundColor: '#E2E8F0',
    borderRadius: 3,
    overflow: 'hidden',
    width: '100%',
  },
  scrubberProgress: {
    height: '100%',
    backgroundColor: '#2563EB',
    borderRadius: 3,
  },
  scrubberThumb: {
    position: 'absolute',
    top: 2,
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 3,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 5,
    elevation: 6,
  },
  scrubberThumbInitial: {
    color: '#FFFFFF',
    fontFamily: 'Fredoka-Bold',
    fontSize: 15,
  },
  tripPointsCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 18,
    padding: 14,
    gap: 12,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  pointDotContainer: {
    width: 24,
    alignItems: 'center',
    position: 'relative',
  },
  bluePinDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#2563EB',
  },
  dottedConnector: {
    position: 'absolute',
    top: 14,
    bottom: -16,
    width: 2,
    borderStyle: 'dashed',
    borderWidth: 1,
    borderColor: '#93C5FD',
  },
  locInfo: {
    flex: 1,
    marginLeft: 8,
  },
  locName: {
    fontFamily: 'Nunito-Bold',
    fontSize: 13,
    color: '#1E293B',
  },
  locTime: {
    fontFamily: 'Nunito-SemiBold',
    fontSize: 12,
    color: '#94A3B8',
  },
  homeIndicator: {
    width: 134,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: '#1E293B',
    alignSelf: 'center',
    marginTop: 12,
  },
});
