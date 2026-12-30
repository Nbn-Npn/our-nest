import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  Platform,
  StatusBar,
  Dimensions,
  PanResponder,
  Image,
} from 'react-native';
import { WebView } from 'react-native-webview';
import Svg, { Path, Circle } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { CircleMember } from '../../types';
import { TravelPoint } from '../../data/travelHistory';
import { LEAFLET_CSS, LEAFLET_JS } from '../components/leafletBundle';
import { useGuardian } from '../../context/GuardianContext';
import { RoadRoutingService, RoadCoord } from '../../core/RoadRoutingService';
import { DrivingIncident, TopSpeedPoint } from '../../core/TravelTrackingService';
import { SpeedLineIcon } from '../components/LineArtIcons';
import { useAppTheme, useThemedStyles } from '../theme';

function convertUriToBase64(uri: string): Promise<string> {
  return new Promise((resolve) => {
    try {
      const xhr = new XMLHttpRequest();
      xhr.onload = function () {
        const reader = new FileReader();
        reader.onloadend = function () {
          if (typeof reader.result === 'string') {
            resolve(reader.result);
          } else {
            resolve(uri);
          }
        };
        reader.onerror = () => resolve(uri);
        reader.readAsDataURL(xhr.response);
      };
      xhr.onerror = () => resolve(uri);
      xhr.open('GET', uri);
      xhr.responseType = 'blob';
      xhr.send();
    } catch {
      resolve(uri);
    }
  });
}

interface RoutePlaybackModalProps {
  visible: boolean;
  member: CircleMember | null;
  timeRange?: string;
  customPoints?: TravelPoint[];
  routeMode?: 'driving' | 'walking';
  topSpeedPoint?: TopSpeedPoint;
  incidents?: DrivingIncident[];
  onClose: () => void;
}

export const RoutePlaybackModal: React.FC<RoutePlaybackModalProps> = (props) => {
  if (!props.visible || !props.member) return null;
  return <RoutePlaybackModalInner {...props} member={props.member} />;
};

const RoutePlaybackModalInner: React.FC<Omit<RoutePlaybackModalProps, 'member'> & { member: CircleMember }> = ({
  visible,
  member,
  timeRange = 'Today',
  customPoints,
  routeMode = 'driving',
  topSpeedPoint,
  incidents = [],
  onClose,
}) => {
  const { deviceId, userProfile } = useGuardian();
  const { isDark } = useAppTheme();
  const styles = useThemedStyles(baseStyles);

  const isMe =
    member.user_id === deviceId ||
    member.user_id === 'user-me' ||
    member.name === 'YOU' ||
    (Boolean(userProfile.name) && member.name === userProfile.name);
  const realName = isMe ? (userProfile.name || 'Member') : member.name;
  const avatarUrl = isMe ? (userProfile.avatar_url || member.avatar_url) : member.avatar_url;
  const avatarColor = isMe ? (userProfile.avatarColor || member.color || '#7A4CC2') : (member.color || '#2F5FD0');
  const initial = isMe ? (userProfile.initial || userProfile.name?.charAt(0).toUpperCase() || 'M') : (member.avatar_initial || member.name?.charAt(0).toUpperCase() || 'M');

  const [resolvedAvatar, setResolvedAvatar] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    if (!avatarUrl) {
      setResolvedAvatar(null);
      return;
    }
    if (avatarUrl.startsWith('data:') || avatarUrl.startsWith('http://') || avatarUrl.startsWith('https://')) {
      setResolvedAvatar(avatarUrl);
      return;
    }
    convertUriToBase64(avatarUrl)
      .then((b64) => {
        if (isMounted) setResolvedAvatar(b64);
      })
      .catch(() => {
        if (isMounted) setResolvedAvatar(avatarUrl);
      });

    return () => {
      isMounted = false;
    };
  }, [avatarUrl]);

  const points: TravelPoint[] = useMemo(() => {
    if (!Array.isArray(customPoints)) return [];
    return customPoints.filter(
      (p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lng) && (p.lat !== 0 || p.lng !== 0)
    );
  }, [customPoints]);
  const totalPoints = points.length;

  const effectiveTopSpeed = useMemo<TopSpeedPoint | null>(() => {
    if (topSpeedPoint && Number.isFinite(topSpeedPoint.lat) && Number.isFinite(topSpeedPoint.lng) && topSpeedPoint.speedMph > 0) {
      return topSpeedPoint;
    }
    let best: TopSpeedPoint | null = null;
    for (const pt of points as any[]) {
      const mph =
        typeof pt.speedMph === 'number'
          ? pt.speedMph
          : typeof pt.speed === 'string'
          ? parseInt(pt.speed, 10) || 0
          : 0;
      if (mph >= 2 && (!best || mph > best.speedMph)) {
        best = {
          lat: pt.lat,
          lng: pt.lng,
          timestamp: pt.timestamp || 0,
          time: pt.time || '--',
          speedMph: mph,
        };
      }
    }
    return best;
  }, [topSpeedPoint, points]);

  const initialRoad: RoadCoord[] = useMemo(() => {
    return points.map((p) => ({ lat: p.lat, lng: p.lng }));
  }, [points]);

  const [roadCoords, setRoadCoords] = useState<RoadCoord[]>(initialRoad);

  useEffect(() => {
    setRoadCoords(initialRoad);
    let isMounted = true;
    if (points.length >= 2) {
      RoadRoutingService.getRoadMatchedRoute(
        points.map((p) => ({ lat: p.lat, lng: p.lng })),
        routeMode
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
  }, [points, initialRoad]);

  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [playbackSpeed, setPlaybackSpeed] = useState<1 | 2 | 4>(1);
  const [progress, setProgress] = useState<number>(0); // 0 to 1
  const [trackWidth, setTrackWidth] = useState<number>(260);

  // Reset playback to exact start whenever a new activity route is opened
  useEffect(() => {
    setProgress(0);
    setIsPlaying(totalPoints >= 2);
  }, [customPoints, totalPoints]);

  const webViewRef = useRef<WebView | null>(null);
  const playTimerRef = useRef<any>(null);
  const progressRef = useRef<number>(0);

  progressRef.current = progress;

  // Compute current interpolated point along the real road path
  const activePath = roadCoords.length > 0 ? roadCoords : points.map((p) => ({ lat: p.lat, lng: p.lng }));
  const totalPathPoints = activePath.length;

  const currentFloatIndex = progress * Math.max(0, totalPathPoints - 1);
  const baseIndex = Math.min(Math.floor(currentFloatIndex), totalPathPoints - 1);
  const nextIndex = Math.min(baseIndex + 1, totalPathPoints - 1);
  const fraction = currentFloatIndex - baseIndex;

  const ptA = activePath[baseIndex] || { lat: 28.188, lng: 84.062 };
  const ptB = activePath[nextIndex] || ptA;

  const currentLat = ptA.lat + (ptB.lat - ptA.lat) * fraction;
  const currentLng = ptA.lng + (ptB.lng - ptA.lng) * fraction;

  // Milestone status, label, and timestamp from original waypoints
  const milestoneFloatIndex = progress * Math.max(0, totalPoints - 1);
  const milestoneBase = Math.min(Math.floor(milestoneFloatIndex), totalPoints - 1);
  const milestoneNext = Math.min(milestoneBase + 1, totalPoints - 1);
  const milestoneFrac = milestoneFloatIndex - milestoneBase;

  const mPtA = points[milestoneBase] || { lat: currentLat, lng: currentLng, time: '--', speed: '0 mph', label: 'Recorded Route' };
  const mPtB = points[milestoneNext] || mPtA;

  const currentTime = milestoneFrac > 0.5 && mPtB.time ? mPtB.time : (mPtA.time || '--');
  const currentSpeed = milestoneFrac > 0.5 && mPtB.speed ? mPtB.speed : (mPtA.speed || '0 mph');
  const currentLabel = mPtB.label || mPtA.label || 'Recorded Route';

  // Inject position update into WebView
  useEffect(() => {
    if (webViewRef.current && totalPathPoints > 0) {
      const js = `if (window.setPlaybackMarker) { window.setPlaybackMarker(${currentLat}, ${currentLng}, "${currentLabel}"); } true;`;
      webViewRef.current.injectJavaScript(js);
    }
  }, [currentLat, currentLng, currentLabel, totalPathPoints]);

  // Inject road coordinates update into WebView whenever resolved
  useEffect(() => {
    if (webViewRef.current && roadCoords.length > 1) {
      const js = `if (window.setRoadRoute) { window.setRoadRoute(${JSON.stringify(roadCoords)}); } true;`;
      webViewRef.current.injectJavaScript(js);
    }
  }, [roadCoords]);

  // Auto-play timer
  useEffect(() => {
    if (isPlaying) {
      const stepDuration = 100; // ms
      const totalPlaybackTime = 12000 / playbackSpeed; // 12 seconds for full route at 1x
      const increment = stepDuration / totalPlaybackTime;

      playTimerRef.current = setInterval(() => {
        setProgress((prev) => {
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
    if (progress >= 1) {
      setProgress(0);
      setIsPlaying(true);
    } else {
      setIsPlaying(!isPlaying);
    }
  };

  const handleCycleSpeed = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setPlaybackSpeed((prev) => (prev === 1 ? 2 : prev === 2 ? 4 : 1));
  };

  const handleSeek = (locX: number) => {
    const width = trackWidth || 260;
    const ratio = Math.max(0, Math.min(1, locX / width));
    setProgress(ratio);
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (evt) => {
        handleSeek(evt.nativeEvent.locationX);
      },
      onPanResponderMove: (evt) => {
        handleSeek(evt.nativeEvent.locationX);
      },
    })
  ).current;

  // HTML content for Leaflet map with route and playback marker
  const routePointsPayload = JSON.stringify(points);
  const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <style>
    ${LEAFLET_CSS}
  </style>
  <script>
    ${LEAFLET_JS}
  </script>
  <style>
    * { margin:0; padding:0; box-sizing:border-box; }
    html, body, #map { width:100%; height:100%; background:${isDark ? '#0B1120' : '#e2e8f0'}; }
    ${isDark ? '.leaflet-tile-pane { filter: invert(100%) hue-rotate(180deg) brightness(90%) contrast(94%) saturate(80%); }' : ''}
    .playback-avatar-marker {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
    }
    .avatar-bubble {
      width: 44px;
      height: 44px;
      border-radius: 50%;
      background: ${avatarColor};
      border: 3px solid #FFFFFF;
      box-shadow: 0 4px 14px rgba(0,0,0,0.35);
      display: flex;
      align-items: center;
      justify-content: center;
      color: #FFFFFF;
      font-family: sans-serif;
      font-weight: 800;
      font-size: 18px;
      position: relative;
      overflow: hidden;
    }
    .avatar-bubble img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      border-radius: 50%;
    }
    .pulse-halo {
      position: absolute;
      top: -8px; left: -8px; right: -8px; bottom: -8px;
      border-radius: 50%;
      background: ${avatarColor};
      opacity: 0.35;
      animation: pulse 1.6s infinite ease-out;
      z-index: -1;
    }
    @keyframes pulse {
      0% { transform: scale(0.9); opacity: 0.5; }
      100% { transform: scale(1.6); opacity: 0; }
    }
    .avatar-pointer {
      width: 0; height: 0;
      border-left: 6px solid transparent;
      border-right: 6px solid transparent;
      border-top: 8px solid ${avatarColor};
      margin-top: -2px;
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    var points = ${routePointsPayload};
    var initialLat = points[0] ? points[0].lat : 28.188;
    var initialLng = points[0] ? points[0].lng : 84.062;

    var map = L.map('map', { zoomControl: false }).setView([initialLat, initialLng], 15);

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OSM'
    }).addTo(map);

    var roadPoints = ${JSON.stringify(activePath)};
    var latlngs = roadPoints.map(function(p) { return [p.lat, p.lng]; });

    // Polyline shadow & main line
    var shadowRoute = L.polyline(latlngs, {
      color: '#FFFFFF',
      weight: 8,
      opacity: 0.9,
      lineCap: 'round',
      lineJoin: 'round'
    }).addTo(map);

    var mainRoute = L.polyline(latlngs, {
      color: '${avatarColor}',
      weight: 5,
      opacity: 0.95,
      lineCap: 'round',
      lineJoin: 'round'
    }).addTo(map);

    // Dashed directional line
    var dashRoute = L.polyline(latlngs, {
      color: '#FFFFFF',
      weight: 2,
      dashArray: '6, 10',
      opacity: 0.8
    }).addTo(map);

    window.setRoadRoute = function(newCoords) {
      if (!map || !newCoords || newCoords.length < 2) return;
      var newLatLngs = newCoords.map(function(p) { return [p.lat, p.lng]; });
      if (shadowRoute) shadowRoute.setLatLngs(newLatLngs);
      if (mainRoute) mainRoute.setLatLngs(newLatLngs);
      if (dashRoute) dashRoute.setLatLngs(newLatLngs);
      try {
        map.fitBounds(mainRoute.getBounds(), {
          paddingTopLeft: [60, 40],
          paddingBottomRight: [60, 200],
          maxZoom: 16
        });
      } catch(e) {}
    };

    // Waypoint dots (start & end pins + sparse dots)
    points.forEach(function(pt, idx) {
      var isStart = idx === 0;
      var isEnd = idx === points.length - 1;
      if (!isStart && !isEnd && points.length > 20 && idx % Math.ceil(points.length / 16) !== 0) return;
      var bg = isStart ? '#10B981' : isEnd ? '${avatarColor}' : '#64748B';
      var sz = (isStart || isEnd) ? 14 : 8;
      var dotHtml = '<div style="width:' + sz + 'px; height:' + sz + 'px; border-radius:50%; background:' + bg + '; border:2px solid #FFFFFF; box-shadow:0 2px 6px rgba(0,0,0,0.3);"></div>';
      var dotIcon = L.divIcon({ className: '', html: dotHtml, iconSize: [sz, sz], iconAnchor: [sz/2, sz/2] });
      L.marker([pt.lat, pt.lng], { icon: dotIcon }).addTo(map);
    });

    // Top Speed Location Pin (exact GPS coordinate where peak speed occurred)
    var topSpeedPt = ${JSON.stringify(effectiveTopSpeed)};
    if (topSpeedPt && typeof topSpeedPt.lat === 'number' && typeof topSpeedPt.lng === 'number' && topSpeedPt.speedMph > 0) {
      var tsHtml = '<div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);">' +
        '<div style="background:#0F172A;color:#F8FAFC;font-size:10.5px;font-weight:800;padding:3px 8px;border-radius:10px;white-space:nowrap;border:1.5px solid #F59E0B;box-shadow:0 3px 10px rgba(0,0,0,0.32);">Top ' + topSpeedPt.speedMph + ' mph' + (topSpeedPt.time ? ' · ' + topSpeedPt.time : '') + '</div>' +
        '<div style="width:12px;height:12px;border-radius:50%;background:#F59E0B;border:2.5px solid #FFFFFF;margin-top:3px;box-shadow:0 2px 6px rgba(0,0,0,0.35);"></div>' +
      '</div>';
      var tsIcon = L.divIcon({ className: '', html: tsHtml, iconSize: [0, 0], iconAnchor: [0, 0] });
      L.marker([topSpeedPt.lat, topSpeedPt.lng], { icon: tsIcon, zIndexOffset: 900 }).addTo(map);
    }

    // Driving Incident / Flag Pins at exact GPS locations
    var flagPins = ${JSON.stringify(incidents || [])};
    flagPins.forEach(function(inc) {
      if (!inc || typeof inc.lat !== 'number' || typeof inc.lng !== 'number') return;
      var col = inc.type === 'rapid_accel' ? '#0D9488' : (inc.type === 'high_speed' ? '#F59E0B' : (inc.type === 'phone_usage' ? '#7C3AED' : '#EF4444'));
      var fHtml = '<div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);">' +
        '<div style="background:#FFFFFF;color:#0F172A;font-size:10px;font-weight:800;padding:2px 7px;border-radius:10px;white-space:nowrap;border:1.5px solid ' + col + ';box-shadow:0 2px 8px rgba(0,0,0,0.22);">' + String(inc.label || 'Flag').replace(/</g, '') + '</div>' +
        '<div style="width:11px;height:11px;border-radius:50%;background:' + col + ';border:2px solid #FFFFFF;margin-top:2px;"></div>' +
      '</div>';
      var fIcon = L.divIcon({ className: '', html: fHtml, iconSize: [0, 0], iconAnchor: [0, 0] });
      L.marker([inc.lat, inc.lng], { icon: fIcon, zIndexOffset: 850 }).addTo(map);
    });

    try {
      map.fitBounds(mainRoute.getBounds(), {
        paddingTopLeft: [60, 40],
        paddingBottomRight: [60, 200],
        maxZoom: 16
      });
    } catch(e) {}

    // Moving playback marker
    var avatarSrc = ${JSON.stringify(resolvedAvatar || avatarUrl || '')};
    var avatarInner = avatarSrc
      ? '<img src="' + avatarSrc + '" onerror="this.style.display=\\'none\\'; if(this.nextElementSibling) this.nextElementSibling.style.display=\\'flex\\';" /><span style="display:none;">${initial}</span>'
      : '<span>${initial}</span>';

    var playbackMarkerHtml = '<div class="playback-avatar-marker">' +
      '<div class="pulse-halo"></div>' +
      '<div class="avatar-bubble">' + avatarInner + '</div>' +
      '<div class="avatar-pointer"></div>' +
    '</div>';

    var playbackIcon = L.divIcon({
      className: '',
      html: playbackMarkerHtml,
      iconSize: [50, 60],
      iconAnchor: [25, 52]
    });

    var activeMarker = L.marker([initialLat, initialLng], { icon: playbackIcon, zIndexOffset: 1000 }).addTo(map);

    window.setPlaybackMarker = function(lat, lng, label) {
      if (!activeMarker) return;
      activeMarker.setLatLng([lat, lng]);
    };
  </script>
</body>
</html>
  `;

  if (points.length < 2) {
    return (
      <Modal
        visible={visible}
        animationType="slide"
        transparent={false}
        statusBarTranslucent={true}
        onRequestClose={onClose}
      >
        <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" translucent={true} />
        <View style={{ flex: 1, backgroundColor: '#F8FAFC', justifyContent: 'center', alignItems: 'center', padding: 28 }}>
          <Text style={{ fontFamily: 'Fredoka-SemiBold', fontSize: 20, color: '#17203A', marginBottom: 8, textAlign: 'center' }}>
            No Route Recorded Yet
          </Text>
          <Text style={{ fontFamily: 'Nunito-Bold', fontSize: 14, color: '#64748B', textAlign: 'center', marginBottom: 24 }}>
            There aren&apos;t enough GPS points to play back a route for {realName} in this time window.
          </Text>
          <TouchableOpacity
            onPress={onClose}
            style={{ backgroundColor: '#2F5FD0', paddingHorizontal: 24, paddingVertical: 12, borderRadius: 14 }}
          >
            <Text style={{ fontFamily: 'Nunito-ExtraBold', fontSize: 14.5, color: '#FFFFFF' }}>Go Back</Text>
          </TouchableOpacity>
        </View>
      </Modal>
    );
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={false}
      statusBarTranslucent={true}
      onRequestClose={onClose}
    >
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" translucent={true} />
      <View style={styles.container}>
        {/* Fullscreen Map Canvas */}
        <View style={styles.mapWrapper}>
          <WebView
            ref={webViewRef}
            originWhitelist={['*']}
            source={{ html: htmlContent, baseUrl: 'https://tile.openstreetmap.org' }}
            style={styles.webView}
            javaScriptEnabled={true}
            domStorageEnabled={true}
          />
        </View>

        {/* Top Header Bar */}
        <View style={styles.topHeader}>
          <TouchableOpacity
            style={styles.backButton}
            onPress={onClose}
            activeOpacity={0.75}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={isDark ? '#F1F5F9' : '#17203A'} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
              <Path d="m15 18-6-6 6-6" />
            </Svg>
          </TouchableOpacity>

          <View style={styles.headerTitleCol}>
            <Text style={styles.headerTitle}>{realName}'s Route</Text>
            <Text style={styles.headerSubtitle}>
              {points.length >= 2
                ? `${timeRange} · ${points[0]?.time || '--'} – ${points[points.length - 1]?.time || '--'}${effectiveTopSpeed ? ` · Top ${effectiveTopSpeed.speedMph} mph` : ''}`
                : `${timeRange} · No route recorded`}
            </Text>
          </View>

          <View style={[styles.avatarBadge, { backgroundColor: avatarColor, overflow: 'hidden' }]}>
            {avatarUrl ? (
              <Image source={{ uri: avatarUrl }} style={StyleSheet.absoluteFillObject} resizeMode="cover" />
            ) : (
              <Text style={styles.avatarBadgeText}>{initial}</Text>
            )}
          </View>
        </View>

        {/* Bottom Playback HUD & Controller */}
        <View style={styles.bottomHudContainer}>
          {/* Live Telemetry Pill */}
          <View style={styles.liveTelemetryCard}>
            <View style={styles.telemetryLeftCol}>
              <View style={styles.telemetryTimeRow}>
                <View style={[styles.statusDot, { backgroundColor: isPlaying ? '#10B981' : '#F59E0B' }]} />
                <Text style={styles.telemetryTimeText}>{currentTime}</Text>
                <View style={styles.speedBadge}>
                  <Text style={styles.speedBadgeText}>{currentSpeed}</Text>
                </View>
              </View>
              <Text style={styles.telemetryLabelText} numberOfLines={1}>
                {currentLabel}
              </Text>
            </View>

            <TouchableOpacity style={styles.speedToggleBtn} onPress={handleCycleSpeed} activeOpacity={0.8}>
              <Text style={styles.speedToggleText}>{playbackSpeed}x</Text>
            </TouchableOpacity>
          </View>

          {/* Scrubber Progress Bar */}
          <View style={styles.scrubberContainer}>
            <Text style={styles.timeBoundText}>{points[0]?.time || 'Start'}</Text>
            <View
              style={styles.scrubberTrackArea}
              onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width)}
              {...panResponder.panHandlers}
            >
              <View style={styles.scrubberBg}>
                <View style={[styles.scrubberFill, { width: `${progress * 100}%`, backgroundColor: avatarColor }]} />
              </View>
              <View
                style={[
                  styles.scrubberThumb,
                  { left: `${progress * 100}%`, borderColor: avatarColor },
                ]}
              />
            </View>
            <Text style={styles.timeBoundText}>{points[totalPoints - 1]?.time || 'End'}</Text>
          </View>

          {/* Controls Row */}
          <View style={styles.controlsRow}>
            <TouchableOpacity
              style={styles.skipBtn}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setProgress(0);
              }}
              activeOpacity={0.7}
            >
              <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#64748B" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                <Path d="m11 19-9-7 9-7v14z" fill="#64748B" />
                <Path d="M22 19l-9-7 9-7v14z" fill="#64748B" />
              </Svg>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.playPauseBtn, { backgroundColor: avatarColor }]}
              onPress={handleTogglePlay}
              activeOpacity={0.85}
            >
              {isPlaying ? (
                <Svg width={24} height={24} viewBox="0 0 24 24" fill="none">
                  <Path d="M6 4h4v16H6zM14 4h4v16h-4z" fill="#FFFFFF" />
                </Svg>
              ) : (
                <Svg width={24} height={24} viewBox="0 0 24 24" fill="none">
                  <Path d="M5 3l14 9-14 9V3z" fill="#FFFFFF" />
                </Svg>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.skipBtn}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setProgress(1);
                setIsPlaying(false);
              }}
              activeOpacity={0.7}
            >
              <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#64748B" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                <Path d="m13 5 9 7-9 7V5z" fill="#64748B" />
                <Path d="M2 5l9 7-9 7V5z" fill="#64748B" />
              </Svg>
            </TouchableOpacity>
          </View>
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
  mapWrapper: {
    ...StyleSheet.absoluteFillObject,
  },
  webView: {
    flex: 1,
  },
  topHeader: {
    position: 'absolute',
    top: Platform.OS === 'android' ? (StatusBar.currentHeight || 28) + 12 : 54,
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 22,
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.14,
    shadowRadius: 10,
    elevation: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitleCol: {
    flex: 1,
  },
  headerTitle: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 18,
    color: '#17203A',
  },
  headerSubtitle: {
    fontFamily: 'Nunito-Bold',
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 1,
  },
  avatarBadge: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarBadgeText: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 15,
    color: '#FFFFFF',
  },

  /* Bottom HUD */
  bottomHudContainer: {
    position: 'absolute',
    bottom: 24,
    left: 16,
    right: 16,
    backgroundColor: '#FFFFFF',
    borderRadius: 26,
    padding: 16,
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18,
    shadowRadius: 14,
    elevation: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 14,
  },
  liveTelemetryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  telemetryLeftCol: {
    flex: 1,
  },
  telemetryTimeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  telemetryTimeText: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 15,
    color: '#17203A',
  },
  speedBadge: {
    backgroundColor: '#E0F2FE',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
  },
  speedBadgeText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 11,
    color: '#0284C7',
  },
  telemetryLabelText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12.5,
    color: '#475569',
    marginTop: 3,
  },
  speedToggleBtn: {
    backgroundColor: '#EDE9FE',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
  },
  speedToggleText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 12.5,
    color: '#7C3AED',
  },

  /* Scrubber */
  scrubberContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  timeBoundText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 10.5,
    color: '#94A3B8',
  },
  scrubberTrackArea: {
    flex: 1,
    height: 32,
    justifyContent: 'center',
    position: 'relative',
  },
  scrubberBg: {
    height: 6,
    backgroundColor: '#E2E8F0',
    borderRadius: 3,
    overflow: 'hidden',
  },
  scrubberFill: {
    height: '100%',
    borderRadius: 3,
  },
  scrubberThumb: {
    position: 'absolute',
    top: 6,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 3,
    marginLeft: -10,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3,
    elevation: 3,
  },

  /* Controls */
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 28,
  },
  skipBtn: {
    padding: 8,
  },
  playPauseBtn: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#2F5FD0',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 6,
  },
});
