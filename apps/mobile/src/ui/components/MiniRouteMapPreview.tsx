import React, { useEffect, useMemo, useState } from 'react';
import { View, TouchableOpacity, StyleSheet, Image, LayoutChangeEvent } from 'react-native';
import Svg, { Path, Circle } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { RoadRoutingService, RoadCoord } from '../../core/RoadRoutingService';
import { useAppTheme } from '../theme';

interface MiniRouteMapPreviewProps {
  points: { lat: number; lng: number }[];
  color?: string;
  height?: number;
  mode?: 'driving' | 'walking';
  onPlay: () => void;
}

const TILE_SIZE = 256;

function lngToTileX(lng: number, zoom: number): number {
  return ((lng + 180) / 360) * Math.pow(2, zoom);
}

function latToTileY(lat: number, zoom: number): number {
  const clamped = Math.max(-85, Math.min(85, lat));
  const latRad = (clamped * Math.PI) / 180;
  return (
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) *
    Math.pow(2, zoom)
  );
}

export const MiniRouteMapPreview: React.FC<MiniRouteMapPreviewProps> = React.memo(({
  points,
  color = '#2F5FD0',
  height = 124,
  mode = 'driving',
  onPlay,
}) => {
  const [width, setWidth] = useState<number>(300);
  const { isDark } = useAppTheme();
  const [roadPoints, setRoadPoints] = useState<RoadCoord[]>(points || []);
  const pointsKey = useMemo(() => JSON.stringify(points), [points]);

  useEffect(() => {
    setRoadPoints(points || []);
    let active = true;
    if (points && points.length >= 2) {
      RoadRoutingService.getRoadMatchedRoute(points, mode)
        .then((snapped) => {
          if (active && snapped && snapped.length >= 2) {
            setRoadPoints(snapped);
          }
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [pointsKey, mode]);

  const activeCoords = roadPoints && roadPoints.length >= 2 ? roadPoints : points;

  const { zoom, centerX, centerY, tileList, svgPath, startPt, endPt } = useMemo(() => {
    const coords = (activeCoords || []).filter(
      (c) => c && Number.isFinite(c.lat) && Number.isFinite(c.lng) && (c.lat !== 0 || c.lng !== 0)
    );
    if (coords.length < 2) {
      return {
        zoom: 15,
        centerX: 0,
        centerY: 0,
        tileList: [] as { key: string; url: string; left: number; top: number }[],
        svgPath: '',
        startPt: null as { x: number; y: number } | null,
        endPt: null as { x: number; y: number } | null,
      };
    }

    let minLat = coords[0].lat;
    let maxLat = coords[0].lat;
    let minLng = coords[0].lng;
    let maxLng = coords[0].lng;

    for (const c of coords) {
      if (c.lat < minLat) minLat = c.lat;
      if (c.lat > maxLat) maxLat = c.lat;
      if (c.lng < minLng) minLng = c.lng;
      if (c.lng > maxLng) maxLng = c.lng;
    }

    const cLat = (minLat + maxLat) / 2;
    const cLng = (minLng + maxLng) / 2;
    const span = Math.max(maxLat - minLat, maxLng - minLng);

    let z = 15;
    if (span < 0.0025) z = 16;
    else if (span < 0.009) z = 15;
    else if (span < 0.025) z = 14;
    else if (span < 0.06) z = 13;
    else if (span < 0.14) z = 12;
    else z = 11;

    const cx = lngToTileX(cLng, z);
    const cy = latToTileY(cLat, z);

    const baseTileX = Math.floor(cx);
    const baseTileY = Math.floor(cy);
    const maxTile = Math.pow(2, z);

    const tiles: { key: string; url: string; left: number; top: number }[] = [];
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const left = width / 2 + (baseTileX + dx - cx) * TILE_SIZE;
        const top = height / 2 + (baseTileY + dy - cy) * TILE_SIZE;
        // Skip off-screen tiles outside the visible viewport to slash image loads & memory by ~60%
        if (left + TILE_SIZE < 0 || left > width || top + TILE_SIZE < 0 || top > height) {
          continue;
        }
        const tx = (((baseTileX + dx) % maxTile) + maxTile) % maxTile;
        const ty = baseTileY + dy;
        if (ty >= 0 && ty < maxTile) {
          tiles.push({
            key: `${isDark ? 'd' : 'l'}_${z}_${tx}_${ty}`,
            url: isDark
              ? `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/${Math.min(z, 16)}/${ty}/${tx}`
              : `https://tile.openstreetmap.org/${z}/${tx}/${ty}.png`,
            left,
            top,
          });
        }
      }
    }

    const mapped = coords.map((c) => {
      const px = width / 2 + (lngToTileX(c.lng, z) - cx) * TILE_SIZE;
      const py = height / 2 + (latToTileY(c.lat, z) - cy) * TILE_SIZE;
      return { x: px, y: py };
    });

    const d = mapped
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');

    return {
      zoom: z,
      centerX: cx,
      centerY: cy,
      tileList: tiles,
      svgPath: d,
      startPt: mapped[0],
      endPt: mapped[mapped.length - 1],
    };
  }, [activeCoords, width, height, isDark]);

  const handleLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 20 && Math.abs(w - width) > 2) {
      setWidth(w);
    }
  };

  return (
    <TouchableOpacity
      style={[styles.container, { height }]}
      onLayout={handleLayout}
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        onPlay();
      }}
      activeOpacity={0.9}
    >
      {/* Subtle Offline Grid Backdrop */}
      <View style={styles.offlineGridBg}>
        <View style={[styles.gridRoadH, { top: height * 0.45 }]} />
        <View style={[styles.gridRoadV, { left: '38%' }]} />
        <View style={[styles.gridRoadDiag, { left: '72%' }]} />
      </View>

      {/* OpenStreetMap Real Map Tiles */}
      <View style={StyleSheet.absoluteFillObject} pointerEvents="none">
        {tileList.map((tile) => (
          <Image
            key={tile.key}
            source={{
              uri: tile.url,
              headers: { 'User-Agent': 'OurNestFamilyApp/1.0' },
            }}
            style={{
              position: 'absolute',
              left: tile.left,
              top: tile.top,
              width: TILE_SIZE,
              height: TILE_SIZE,
            }}
            resizeMode="cover"
          />
        ))}
      </View>

      {/* Route Polyline + Start / End Dots */}
      <Svg width={width} height={height} style={StyleSheet.absoluteFillObject} pointerEvents="none">
        {svgPath.length > 0 && (
          <>
            <Path
              d={svgPath}
              stroke="#FFFFFF"
              strokeWidth={7}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
              opacity={0.9}
            />
            <Path
              d={svgPath}
              stroke={color}
              strokeWidth={4}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          </>
        )}
        {startPt && (
          <Circle cx={startPt.x} cy={startPt.y} r={5.5} fill="#10B981" stroke="#FFFFFF" strokeWidth={2} />
        )}
        {endPt && (
          <Circle cx={endPt.x} cy={endPt.y} r={6} fill={color} stroke="#FFFFFF" strokeWidth={2.2} />
        )}
      </Svg>

      {/* Top-Right Play Button ONLY (Zero Text) */}
      <TouchableOpacity
        style={styles.playBtn}
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          onPlay();
        }}
        activeOpacity={0.85}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      >
        <Svg width={14} height={14} viewBox="0 0 24 24" fill="#FFFFFF">
          <Path d="M7 4v16l13-8z" />
        </Svg>
      </TouchableOpacity>
    </TouchableOpacity>
  );
});

const styles = StyleSheet.create({
  container: {
    width: '100%',
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#E8EFF8',
    borderWidth: 1,
    borderColor: '#DCE5F2',
    position: 'relative',
  },
  offlineGridBg: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#EAF1F8',
  },
  gridRoadH: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 10,
    backgroundColor: '#FFFFFF',
    opacity: 0.7,
  },
  gridRoadV: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 10,
    backgroundColor: '#FFFFFF',
    opacity: 0.7,
  },
  gridRoadDiag: {
    position: 'absolute',
    top: -20,
    bottom: -20,
    width: 8,
    backgroundColor: '#FFFFFF',
    opacity: 0.65,
    transform: [{ rotate: '22deg' }],
  },
  playBtn: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(23, 32, 58, 0.85)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 4,
  },
});
