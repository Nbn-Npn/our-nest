import React, { useRef, useImperativeHandle, forwardRef, useEffect, useMemo, useState } from 'react';
import { View, StyleSheet, useWindowDimensions } from 'react-native';
import { WebView } from 'react-native-webview';
import { CircleMember, GeofenceZone, DeviceLocationPing, UserRole } from '../../types';
import { UserProfile, GhostModeSettings } from '../../context/GuardianContext';
import { LEAFLET_CSS, LEAFLET_JS } from './leafletBundle';

export interface OpenStreetMapRef {
  flyTo: (lat: number, lng: number, zoom?: number) => void;
  focusMember: (lat: number, lng: number, offsetForBottomSheet?: boolean) => void;
  toggleTileLayer: () => void;
  showTravelRoute: (route: any) => void;
  clearTravelRoute: () => void;
  setZonePreview: (lat: number, lng: number, radiusMeters: number, color?: string) => void;
  clearZonePreview: () => void;
}

interface OpenStreetMapCanvasProps {
  members?: CircleMember[];
  geofences?: GeofenceZone[];
  hazards?: any[];
  showRadarOverlay?: boolean;
  currentLocation?: DeviceLocationPing | null;
  userProfile?: UserProfile;
  ghostMode?: GhostModeSettings;
  onSelectMember?: (member: CircleMember) => void;
  onMapLongPress?: (lat: number, lng: number) => void;
}

const convertUriToBase64 = (uri: string): Promise<string> => {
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
};

export const OpenStreetMapCanvas = React.memo(forwardRef<OpenStreetMapRef, OpenStreetMapCanvasProps>(
  ({ members = [], geofences = [], hazards = [], showRadarOverlay = false, currentLocation, userProfile, ghostMode, onSelectMember, onMapLongPress }, ref) => {
    const webViewRef = useRef<WebView | null>(null);

    useImperativeHandle(ref, () => ({
      flyTo: (lat: number, lng: number, zoom = 16) => {
        const js = `if (window.map) { window.map.flyTo([${lat}, ${lng}], ${zoom}, { duration: 1.0 }); } true;`;
        webViewRef.current?.injectJavaScript(js);
      },
      focusMember: (lat: number, lng: number) => {
        const js = `if (window.focusLocation) { window.focusLocation(${lat}, ${lng}); } true;`;
        webViewRef.current?.injectJavaScript(js);
      },
      toggleTileLayer: () => {
        const js = `if (window.toggleLayer) { window.toggleLayer(); } true;`;
        webViewRef.current?.injectJavaScript(js);
      },
      showTravelRoute: (route: any) => {
        const payload = JSON.stringify(route);
        const js = `if (window.setTravelRoute) { window.setTravelRoute(${payload}); } true;`;
        webViewRef.current?.injectJavaScript(js);
      },
      clearTravelRoute: () => {
        const js = `if (window.clearTravelRoute) { window.clearTravelRoute(); } true;`;
        webViewRef.current?.injectJavaScript(js);
      },
      setZonePreview: (lat: number, lng: number, radiusMeters: number, color?: string) => {
        const js = `if (window.setZonePreview) { window.setZonePreview(${lat}, ${lng}, ${radiusMeters}, '${color || '#2F5FD0'}'); } true;`;
        webViewRef.current?.injectJavaScript(js);
      },
      clearZonePreview: () => {
        const js = `if (window.clearZonePreview) { window.clearZonePreview(); } true;`;
        webViewRef.current?.injectJavaScript(js);
      },
    }));

    const [resolvedUserAvatar, setResolvedUserAvatar] = useState<string | null>(null);

    useEffect(() => {
      let isMounted = true;
      const raw = userProfile?.avatar_url;
      if (!raw) {
        setResolvedUserAvatar(null);
        return;
      }
      if (raw.startsWith('data:') || raw.startsWith('http://') || raw.startsWith('https://')) {
        setResolvedUserAvatar(raw);
        return;
      }
      // If local file:// or content:// URI, read to base64 data URI for WebView compatibility
      convertUriToBase64(raw)
        .then((b64) => {
          if (isMounted) setResolvedUserAvatar(b64);
        })
        .catch(() => {
          if (isMounted) setResolvedUserAvatar(raw);
        });

      return () => {
        isMounted = false;
      };
    }, [userProfile?.avatar_url]);

    const dataPayload = useMemo(
      () =>
        JSON.stringify({
          members: members.map((m) => ({
            userId: m.user_id,
            name: m.name,
            role: m.role,
            lat: m.last_location?.latitude ?? 28.188,
            lng: m.last_location?.longitude ?? 84.062,
            battery: m.last_location?.battery_percentage ?? 100,
            speed: Math.round((m.last_location?.speed_mps ?? 0) * 3.6),
            color: m.color || (m.role === 'PARENT' ? '#7A4CC2' : m.role === 'PET_TRACKER' ? '#10B981' : '#2F5FD0'),
            initial: m.avatar_initial || m.name.charAt(0).toUpperCase(),
            avatarUrl: m.avatar_url || null,
            statusText: m.status_text || (m.role === 'PARENT' ? 'At Home' : m.role === 'PET_TRACKER' ? 'In Backyard' : 'Active'),
          })),
          geofences: (geofences || [])
            .filter((g) => g.is_active !== false)
            .map((g) => ({
              id: g.geofence_id,
              name: g.name,
              lat: g.center ? g.center.latitude : (g.coordinates?.[0]?.latitude ?? 28.188),
              lng: g.center ? g.center.longitude : (g.coordinates?.[0]?.longitude ?? 84.062),
              radius: g.radius_meters || 150,
              color: g.color || (g.type === 'DANGER' ? '#EF4444' : g.type === 'SAFE' ? '#10B981' : '#2F5FD0'),
              type: g.type || 'SAFE',
              icon: g.icon || (g.type === 'DANGER' ? '⚠️' : '🏠'),
            })),
          hazards: (hazards || []).map((h) => ({
            id: h.id,
            title: h.title,
            category: h.category || 'WEATHER',
            severity: h.severity || 'WARNING',
            lat: Number(h.latitude),
            lng: Number(h.longitude),
            radius: Number(h.radiusMeters || 600),
          })),
          showRadarOverlay: Boolean(showRadarOverlay),
          user: {
            name: userProfile?.name || 'Mom',
            initial: userProfile?.initial || 'M',
            color: userProfile?.avatarColor || '#7A4CC2',
            statusText: userProfile?.statusText || 'Here · Live GPS',
            avatarUrl: resolvedUserAvatar || userProfile?.avatar_url || null,
          },
          ghostMode: ghostMode || { enabled: false, duration: '2h', diameterMeters: 1000 },
          userLocation: currentLocation
            ? { lat: currentLocation.latitude, lng: currentLocation.longitude }
            : null,
        }),
      [
        members,
        geofences,
        hazards,
        showRadarOverlay,
        currentLocation?.latitude,
        currentLocation?.longitude,
        userProfile?.name,
        userProfile?.initial,
        userProfile?.avatarColor,
        userProfile?.statusText,
        userProfile?.avatar_url,
        resolvedUserAvatar,
        ghostMode,
      ]
    );

    const isMapReadyRef = useRef(false);
    const latestPayloadRef = useRef(dataPayload);
    latestPayloadRef.current = dataPayload;
    const lastSentPayloadRef = useRef('');

    const sendDataToWebView = (force: boolean = false) => {
      if (webViewRef.current && isMapReadyRef.current) {
        if (!force && lastSentPayloadRef.current === latestPayloadRef.current) {
          return;
        }
        lastSentPayloadRef.current = latestPayloadRef.current;
        const js = `if (window.updateMapData) { window.updateMapData(${latestPayloadRef.current}); } true;`;
        webViewRef.current.injectJavaScript(js);
      }
    };

    const { width: winW, height: winH } = useWindowDimensions();

    // Update map data when members, geofences, or user location change
    useEffect(() => {
      if (isMapReadyRef.current) {
        sendDataToWebView();
      }
    }, [dataPayload]);

    // Trigger Leaflet resize cleanly on phone rotation / tablet split-screen
    useEffect(() => {
      if (!isMapReadyRef.current || !webViewRef.current) return;
      const t = setTimeout(() => {
        webViewRef.current?.injectJavaScript(
          'if (typeof map !== "undefined" && map) { try { map.invalidateSize(true); } catch(e) {} } true;'
        );
      }, 180);
      return () => clearTimeout(t);
    }, [winW, winH]);

    const STATIC_HTML = useMemo(() => `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <style>
    ${LEAFLET_CSS}
  </style>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    html, body, #map {
      width: 100%;
      height: 100%;
      margin: 0;
      padding: 0;
      overflow: hidden;
      background: #E8ECEF;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    }
    .leaflet-control-attribution { display: none !important; }

    /* Blue GPS User Dot */
    .user-dot-container {
      position: relative;
      width: 32px;
      height: 32px;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .user-pulse-halo {
      position: absolute;
      top: -10px;
      left: -10px;
      width: 86px;
      height: 86px;
      border-radius: 50%;
      background: rgba(47, 95, 208, 0.28);
      animation: userPulse 2s infinite ease-out;
      pointer-events: none;
      z-index: 0;
    }
    @keyframes userPulse {
      0% { transform: scale(0.8); opacity: 0.95; }
      100% { transform: scale(1.6); opacity: 0; }
    }

    /* Custom Member Marker */
    .custom-member-div {
      background: transparent !important;
      border: none !important;
    }
    .member-marker-pin {
      display: flex;
      flex-direction: column;
      align-items: center;
      cursor: pointer;
      user-select: none;
      -webkit-user-select: none;
      transition: transform 0.15s ease-out;
    }
    .member-marker-pin:active {
      transform: scale(0.92);
    }
    .member-avatar-wrapper {
      position: relative;
      display: flex;
      flex-direction: column;
      align-items: center;
    }
    .member-avatar {
      width: 66px;
      height: 66px;
      border-radius: 50%;
      border: 4px solid #FFFFFF;
      box-shadow: 0 6px 20px rgba(23, 32, 58, 0.42);
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 28px;
      font-weight: 800;
      color: #FFFFFF;
      overflow: hidden;
      position: relative;
      z-index: 2;
    }
    .member-avatar img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      position: absolute;
      top: 0;
      left: 0;
      border-radius: 50%;
    }
    .avatar-fallback {
      width: 100%;
      height: 100%;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 28px;
      font-weight: 800;
      color: #FFFFFF;
    }
    .member-pin-pointer {
      width: 0;
      height: 0;
      border-left: 9px solid transparent;
      border-right: 9px solid transparent;
      border-top: 10px solid #FFFFFF;
      margin-top: -3px;
      filter: drop-shadow(0 2px 4px rgba(23, 32, 58, 0.35));
      position: relative;
      z-index: 1;
    }
    .custom-zone-center-div {
      background: transparent !important;
      border: none !important;
    }
    .zone-center-badge {
      width: 38px;
      height: 38px;
      border-radius: 50%;
      background: #FFFFFF;
      border: 2.8px solid #10B981;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 4px 12px rgba(23, 32, 58, 0.28);
      font-size: 19px;
      cursor: pointer;
      user-select: none;
      -webkit-user-select: none;
      transition: transform 0.15s ease;
    }
    .zone-center-badge:active {
      transform: scale(1.18);
    }
    .custom-zone-active-tag {
      background: transparent !important;
      border: none !important;
    }
  </style>
  <script>
    ${LEAFLET_JS}
  </script>
</head>
<body>
  <div id="map"></div>

  <script>
    window.onerror = function(msg, url, line) {
      if (window.ReactNativeWebView) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'JS_ERR', msg: String(msg), line: line }));
      }
    };

    var map = null;
    var userLocationLayer = null;
    var markerLayer = null;
    var geofenceLayer = null;
    var hazardsLayer = null;
    var travelRouteLayer = null;
    var activeZoneLabelLayer = null;
    var selectedZoneId = null;
    var hasInitialCentered = false;
    var currentLayerIndex = 0;
    var layerList = [];
    var pendingMapData = null;

    function initMap() {
      if (map) return;

      map = L.map('map', {
        zoomControl: false,
        attributionControl: false
      }).setView([28.1882, 84.0621], 15);

      // Multiple tile layers: Standard OSM & Satellite
      var osmLayer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19
      });

      var satelliteLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 19
      });

      layerList = [osmLayer, satelliteLayer];
      osmLayer.addTo(map);

      userLocationLayer = L.layerGroup().addTo(map);
      markerLayer = L.layerGroup().addTo(map);
      geofenceLayer = L.layerGroup().addTo(map);
      hazardsLayer = L.layerGroup().addTo(map);
      travelRouteLayer = L.layerGroup().addTo(map);
      activeZoneLabelLayer = L.layerGroup().addTo(map);

      setupEvents();

      setTimeout(function() {
        if (map) map.invalidateSize();
      }, 50);
      setTimeout(function() {
        if (map) map.invalidateSize();
      }, 250);
      setTimeout(function() {
        if (map) map.invalidateSize();
      }, 600);

      if (window.ReactNativeWebView) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'MAP_READY' }));
      }

      if (pendingMapData) {
        window.updateMapData(pendingMapData);
      }
    }

    window.toggleLayer = function() {
      if (!map || layerList.length === 0) return;
      map.removeLayer(layerList[currentLayerIndex]);
      currentLayerIndex = (currentLayerIndex + 1) % layerList.length;
      map.addLayer(layerList[currentLayerIndex]);
    };

    window.focusLocation = function(lat, lng) {
      if (!lat || !lng || !map) return;
      map.flyTo([lat, lng], 15, { animate: true, duration: 0.8 });
    };

    window.setTravelRoute = function(route) {
      if (!travelRouteLayer) return;
      travelRouteLayer.clearLayers();
      if (!route || !route.points || route.points.length === 0) return;

      var latlngs = route.points.map(function(p) { return [p.lat, p.lng]; });
      var routeColor = route.color || '#2F5FD0';

      // 1. Route casing / shadow line
      L.polyline(latlngs, {
        color: '#FFFFFF',
        weight: 8,
        opacity: 0.9,
        lineCap: 'round',
        lineJoin: 'round'
      }).addTo(travelRouteLayer);

      // 2. Main route polyline
      var mainLine = L.polyline(latlngs, {
        color: routeColor,
        weight: 5,
        opacity: 0.95,
        lineCap: 'round',
        lineJoin: 'round'
      }).addTo(travelRouteLayer);

      // 3. Dashed directional accent
      L.polyline(latlngs, {
        color: '#FFFFFF',
        weight: 2,
        dashArray: '6, 10',
        opacity: 0.8
      }).addTo(travelRouteLayer);

      // 4. Waypoint markers
      route.points.forEach(function(pt, idx) {
        var isStart = idx === 0;
        var isEnd = idx === route.points.length - 1;
        if (isStart || isEnd || pt.label) {
          var bgDot = isStart ? '#10B981' : isEnd ? routeColor : '#64748B';
          var markerHtml = '<div style="display:flex; flex-direction:column; align-items:center;">' +
            '<div style="width:14px; height:14px; border-radius:50%; background:' + bgDot + '; border:2.5px solid #FFFFFF; box-shadow:0 2px 6px rgba(0,0,0,0.3);"></div>' +
            (pt.label ? '<div style="background:#FFFFFF; color:#17203A; font-weight:800; font-size:10px; padding:2px 6px; border-radius:10px; box-shadow:0 2px 6px rgba(0,0,0,0.18); margin-top:2px; white-space:nowrap; border:1px solid rgba(23,32,58,0.08);">' + (pt.time ? pt.time + ' · ' : '') + pt.label + '</div>' : '') +
          '</div>';

          var wpIcon = L.divIcon({
            className: 'custom-member-div',
            html: markerHtml,
            iconSize: [140, 40],
            iconAnchor: [70, 7]
          });
          L.marker([pt.lat, pt.lng], { icon: wpIcon }).addTo(travelRouteLayer);
        }
      });

      try {
        var bounds = mainLine.getBounds();
        map.fitBounds(bounds, {
          paddingTopLeft: [40, 40],
          paddingBottomRight: [40, Math.round(window.innerHeight * 0.48)],
          maxZoom: 16
        });
      } catch (e) {}
    };

    window.clearTravelRoute = function() {
      if (travelRouteLayer) travelRouteLayer.clearLayers();
    };

    function updateUserMarker(lat, lng, userData, ghostMode) {
      if (!userLocationLayer) return;
      userLocationLayer.clearLayers();
      if (!lat || !lng) return;
      var initial = userData ? userData.initial : 'M';
      var color = userData ? userData.color : '#7A4CC2';
      var isGhost = ghostMode && ghostMode.enabled;

      if (isGhost) {
        var radiusM = (ghostMode.diameterMeters || 1000) / 2;
        L.circle([lat, lng], {
          radius: radiusM,
          color: '#8B5CF6',
          fillColor: '#8B5CF6',
          fillOpacity: 0.18,
          weight: 2,
          dashArray: '6, 6'
        }).addTo(userLocationLayer);

        var html = '<div class="member-marker-pin user-self-pin ghost-pin">' +
          '<div class="member-avatar-wrapper">' +
            '<div class="user-pulse-halo" style="background: rgba(139, 92, 246, 0.4);"></div>' +
            '<div class="member-avatar" style="background-color: #8B5CF6; border-color: #EDE9FE; box-shadow: 0 4px 14px rgba(139, 92, 246, 0.45); font-size: 24px;">👻</div>' +
            '<div class="member-pin-pointer" style="border-top-color: #8B5CF6;"></div>' +
          '</div>' +
        '</div>';

        var icon = L.divIcon({
          className: 'custom-member-div',
          html: html,
          iconSize: [68, 80],
          iconAnchor: [34, 76]
        });
        var userMarker = L.marker([lat, lng], { icon: icon }).addTo(userLocationLayer);
        userMarker.on('click', function() {
          onMarkerClick('user-me');
        });
      } else {
        var userImgHtml = (userData && userData.avatarUrl)
          ? '<img src="' + userData.avatarUrl + '" onerror="this.style.display=\\'none\\'; if(this.nextElementSibling) this.nextElementSibling.style.display=\\'flex\\';" onload="if(this.nextElementSibling) this.nextElementSibling.style.display=\\'none\\';" />'
          : '';
        var userFallbackHtml = '<span class="avatar-fallback" style="display:' + (userData && userData.avatarUrl ? 'none' : 'flex') + ';">' + initial + '</span>';
        var userAvatarInner = userImgHtml + userFallbackHtml;

        var html = '<div class="member-marker-pin user-self-pin">' +
          '<div class="member-avatar-wrapper">' +
            '<div class="user-pulse-halo"></div>' +
            '<div class="member-avatar" style="background-color:' + color + '; border-color: #FFFFFF; box-shadow: 0 6px 20px rgba(47, 95, 208, 0.42);">' + userAvatarInner + '</div>' +
            '<div class="member-pin-pointer"></div>' +
          '</div>' +
        '</div>';

        var icon = L.divIcon({
          className: 'custom-member-div',
          html: html,
          iconSize: [68, 80],
          iconAnchor: [34, 76]
        });
        var userMarker = L.marker([lat, lng], { icon: icon }).addTo(userLocationLayer);
        userMarker.on('click', function() {
          onMarkerClick('user-me');
        });
      }
    }

    var zonePreviewCircle = null;
    window.setZonePreview = function(lat, lng, radiusMeters, color) {
      if (!map || !lat || !lng || !radiusMeters) return;
      var c = color || '#2F5FD0';
      if (zonePreviewCircle) {
        zonePreviewCircle.setLatLng([lat, lng]);
        zonePreviewCircle.setRadius(radiusMeters);
        zonePreviewCircle.setStyle({
          color: c,
          fillColor: c
        });
      } else {
        zonePreviewCircle = L.circle([lat, lng], {
          radius: radiusMeters,
          color: c,
          fillColor: c,
          fillOpacity: 0.25,
          weight: 2.5,
          dashArray: '6, 6'
        }).addTo(map);
      }
    };

    window.clearZonePreview = function() {
      if (zonePreviewCircle && map) {
        map.removeLayer(zonePreviewCircle);
        zonePreviewCircle = null;
      }
    };

    function setupEvents() {
      if (!map) return;
      map.on('click', function() {
        if (activeZoneLabelLayer) {
          activeZoneLabelLayer.clearLayers();
          selectedZoneId = null;
        }
      });

      var longPressTimer = null;
      var touchLatLng = null;

      map.on('contextmenu', function(e) {
        if (e && e.latlng) {
          notifyLongPress(e.latlng.lat, e.latlng.lng);
        }
      });

      map.on('mousedown touchstart', function(e) {
        touchLatLng = e.latlng;
        longPressTimer = setTimeout(function() {
          if (touchLatLng) {
            notifyLongPress(touchLatLng.lat, touchLatLng.lng);
          }
        }, 500);
      });

      map.on('mouseup touchend mousemove touchmove zoomstart movestart', function() {
        if (longPressTimer) {
          clearTimeout(longPressTimer);
          longPressTimer = null;
        }
      });
    }

    function notifyLongPress(lat, lng) {
      if (window.ReactNativeWebView) {
        window.ReactNativeWebView.postMessage(JSON.stringify({
          type: 'MAP_LONG_PRESS',
          lat: lat,
          lng: lng
        }));
      }
    }

    window.updateMapData = function(data) {
      if (!map || !markerLayer || !geofenceLayer || !userLocationLayer) {
        pendingMapData = data;
        return;
      }
      try { map.invalidateSize(); } catch(e) {}
      markerLayer.clearLayers();
      geofenceLayer.clearLayers();
      if (hazardsLayer) hazardsLayer.clearLayers();

      // Render Weather & Neighborhood Safety Hazards overlay when toggled on
      if (data.showRadarOverlay && hazardsLayer && data.hazards && data.hazards.length > 0) {
        var catEmoji = { WEATHER: '⛈️', FLOOD: '🌊', FIRE: '🔥', TRAFFIC: '🚧', CRIME: '🚨' };
        data.hazards.forEach(function(hz) {
          if (!hz.lat || !hz.lng) return;
          var hColor = hz.severity === 'CRITICAL' ? '#DC2626' : hz.severity === 'WARNING' ? '#EA580C' : '#0284C7';
          L.circle([hz.lat, hz.lng], {
            radius: hz.radius || 600,
            color: hColor,
            fillColor: hColor,
            fillOpacity: hz.severity === 'CRITICAL' ? 0.24 : 0.16,
            weight: 2.2,
            dashArray: '8, 6',
            interactive: false
          }).addTo(hazardsLayer);

          var emoji = catEmoji[hz.category] || '⚠️';
          var hHtml = '<div style="display:inline-flex;align-items:center;gap:4px;background:' + hColor + ';color:#FFFFFF;padding:3px 8px;border-radius:12px;font-size:11px;font-weight:800;white-space:nowrap;box-shadow:0 3px 10px rgba(0,0,0,0.28);border:2px solid #FFFFFF;transform:translate(-50%,-50%);">' +
            '<span>' + emoji + '</span><span>' + String(hz.title || '').slice(0, 22) + '</span>' +
          '</div>';
          var hIcon = L.divIcon({
            className: 'custom-zone-active-tag',
            html: hHtml,
            iconSize: [0, 0],
            iconAnchor: [0, 0]
          });
          L.marker([hz.lat, hz.lng], { icon: hIcon, zIndexOffset: 200 }).addTo(hazardsLayer);
        });
      }

      if (data.userLocation && data.userLocation.lat && data.userLocation.lng) {
        updateUserMarker(data.userLocation.lat, data.userLocation.lng, data.user, data.ghostMode);
        if (!hasInitialCentered) {
          hasInitialCentered = true;
          map.setView([data.userLocation.lat, data.userLocation.lng], 16);
        }
      }

      // Render Geofence Zones (clean colored circles without cluttered static text)
      if (data.geofences && data.geofences.length > 0) {
        data.geofences.forEach(function(zone) {
          if (!zone.lat || !zone.lng) return;
          if (zone.isActive === false) return;
          var radius = zone.radius || 150;
          var isDanger = zone.type === 'DANGER';
          var color = zone.color || (isDanger ? '#EF4444' : '#10B981');

          var circle = L.circle([zone.lat, zone.lng], {
            radius: radius,
            color: color,
            fillColor: color,
            fillOpacity: isDanger ? 0.22 : 0.16,
            weight: isDanger ? 2.8 : 2.2,
            dashArray: isDanger ? '6, 8' : undefined,
            interactive: true
          }).addTo(geofenceLayer);

          function renderZoneLabel() {
            activeZoneLabelLayer.clearLayers();
            selectedZoneId = zone.id;

            var labelLat = zone.lat + ((radius + 14) / 111139);

            var typeBadge = isDanger
              ? '<span style="background:#FEE2E2; color:#B91C1C; font-size:10px; font-weight:800; padding:2px 6px; border-radius:6px; letter-spacing:0.4px;">⚠️ AVOID</span>'
              : '<span style="background:#ECFDF5; color:#047857; font-size:10px; font-weight:800; padding:2px 6px; border-radius:6px; letter-spacing:0.4px;">🛡️ SAFE</span>';

            var tagHtml = '<div style="background:#FFFFFF; color:#17203A; font-weight:700; font-size:12px; padding:4px 12px; border-radius:14px; box-shadow:0 3px 12px rgba(0,0,0,0.22); border:2px solid ' + color + '; white-space:nowrap; display:inline-flex; align-items:center; gap:6px; transform:translate(-50%, -100%); pointer-events:auto; cursor:pointer;">' +
              '<span style="width:8px; height:8px; border-radius:4px; background:' + color + ';"></span>' +
              '<span>' + zone.name + '</span>' +
              typeBadge +
            '</div>';

            var tagIcon = L.divIcon({
              className: 'custom-zone-active-tag',
              html: tagHtml,
              iconSize: [0, 0],
              iconAnchor: [0, 0]
            });

            var labelMarker = L.marker([labelLat, zone.lng], { icon: tagIcon }).addTo(activeZoneLabelLayer);
            labelMarker.on('click', function(ev) {
              if (ev && ev.originalEvent) ev.originalEvent.stopPropagation();
              activeZoneLabelLayer.clearLayers();
              selectedZoneId = null;
            });
          }

          if (selectedZoneId === zone.id) {
            renderZoneLabel();
          }

          circle.on('click', function(e) {
            if (e && e.originalEvent) e.originalEvent.stopPropagation();
            if (selectedZoneId === zone.id) {
              activeZoneLabelLayer.clearLayers();
              selectedZoneId = null;
            } else {
              renderZoneLabel();
            }
          });

          // Center Icon Badge for Zone/Place on Map
          var zoneIconEmoji = zone.icon || (isDanger ? '⚠️' : '🏠');
          var centerBadgeHtml = '<div class="zone-center-badge" style="border-color:' + color + ';">' +
            '<span style="font-size:18px; line-height:1;">' + zoneIconEmoji + '</span>' +
          '</div>';

          var centerBadgeIcon = L.divIcon({
            className: 'custom-zone-center-div',
            html: centerBadgeHtml,
            iconSize: [38, 38],
            iconAnchor: [19, 19]
          });

          var centerMarker = L.marker([zone.lat, zone.lng], {
            icon: centerBadgeIcon,
            interactive: true,
            zIndexOffset: -50
          }).addTo(geofenceLayer);

          centerMarker.on('click', function(e) {
            if (e && e.originalEvent) e.originalEvent.stopPropagation();
            if (selectedZoneId === zone.id) {
              activeZoneLabelLayer.clearLayers();
              selectedZoneId = null;
            } else {
              renderZoneLabel();
            }
          });
        });
      }

      // Render Members if any
      if (data.members && data.members.length > 0) {
        data.members.forEach(function(member) {
          var bg = member.color || '#2F5FD0';
          
          var memImgHtml = member.avatarUrl
            ? '<img src="' + member.avatarUrl + '" onerror="this.style.display=\\'none\\'; if(this.nextElementSibling) this.nextElementSibling.style.display=\\'flex\\';" onload="if(this.nextElementSibling) this.nextElementSibling.style.display=\\'none\\';" />'
            : '';
          var memFallbackHtml = '<span class="avatar-fallback" style="display:' + (member.avatarUrl ? 'none' : 'flex') + ';">' + member.initial + '</span>';
          var avatarInner = memImgHtml + memFallbackHtml;

          var html = '<div class="member-marker-pin">' +
            '<div class="member-avatar-wrapper">' +
              '<div class="member-avatar" style="background-color:' + bg + ';">' + avatarInner + '</div>' +
              '<div class="member-pin-pointer"></div>' +
            '</div>' +
            '</div>';

          var markerIcon = L.divIcon({
            className: 'custom-member-div',
            html: html,
            iconSize: [68, 80],
            iconAnchor: [34, 76]
          });

          var memMarker = L.marker([member.lat, member.lng], { icon: markerIcon }).addTo(markerLayer);
          memMarker.on('click', function() {
            onMarkerClick(member.userId);
          });
        });
      }
    };

    function onMarkerClick(userId) {
      if (window.ReactNativeWebView) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'MARKER_CLICK', userId: userId }));
      }
    }

    initMap();
  </script>
</body>
</html>
    `, []);

    const htmlSource = useMemo(() => ({ html: STATIC_HTML, baseUrl: 'https://tile.openstreetmap.org' }), [STATIC_HTML]);

    const handleMessage = (event: any) => {
      try {
        const data = JSON.parse(event.nativeEvent.data);
        if (data.type === 'MAP_READY') {
          isMapReadyRef.current = true;
          sendDataToWebView();
        } else if (data.type === 'MARKER_CLICK' && onSelectMember) {
          if (data.userId === 'user-me') {
            onSelectMember({
              user_id: 'user-me',
              circle_id: 'circle-family-1',
              name: 'YOU',
              email: userProfile?.email || 'mom@safefamily.io',
              phone_number: userProfile?.phone || '+1 (555) 234-5678',
              role: UserRole.PARENT,
              avatar_initial: userProfile?.initial || 'S',
              avatar_url: userProfile?.avatar_url || undefined,
              color: userProfile?.avatarColor || '#7A4CC2',
              status_text: 'Here · Live GPS',
              location_name: 'Your Current Location',
              last_location: currentLocation || undefined,
              status: 'ONLINE',
            });
          } else {
            const found = members.find((m) => m.user_id === data.userId);
            if (found) onSelectMember(found);
          }
        } else if (data.type === 'MAP_LONG_PRESS' && onMapLongPress) {
          onMapLongPress(data.lat, data.lng);
        }
      } catch (err) {
        // ignore parse error
      }
    };

    return (
      <View style={styles.container}>
        <WebView
          ref={webViewRef}
          originWhitelist={['*']}
          source={htmlSource}
          style={styles.webView}
          javaScriptEnabled={true}
          domStorageEnabled={true}
          allowFileAccess={true}
          allowFileAccessFromFileURLs={true}
          allowUniversalAccessFromFileURLs={true}
          mixedContentMode="always"
          scrollEnabled={false}
          androidLayerType="hardware"
          cacheEnabled={true}
          cacheMode="LOAD_CACHE_ELSE_NETWORK"
          onLoadEnd={() => {
            isMapReadyRef.current = true;
            sendDataToWebView(true);
          }}
          onMessage={handleMessage}
        />
      </View>
    );
  }
));

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#E8ECEF',
  },
  webView: {
    flex: 1,
    backgroundColor: '#E8ECEF',
  },
});
