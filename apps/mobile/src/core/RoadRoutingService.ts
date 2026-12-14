import AsyncStorage from '@react-native-async-storage/async-storage';
import precomputedRoadsData from '../data/precomputedRoads.json';

export interface RoadCoord {
  lat: number;
  lng: number;
}

const STORAGE_PREFIX = '@safefamily_road_cache_v2_';

function getCoordHash(points: RoadCoord[]): string {
  if (points.length === 0) return 'empty';
  const first = points[0];
  const last = points[points.length - 1];
  const mid = points[Math.floor(points.length / 2)];
  return `${points.length}_${first.lat.toFixed(4)}_${first.lng.toFixed(4)}_${mid.lat.toFixed(4)}_${mid.lng.toFixed(4)}_${last.lat.toFixed(4)}_${last.lng.toFixed(4)}`;
}

/**
 * Catmull-Rom spline interpolation between coordinates for smooth offline fallback
 */
function interpolateCatmullRom(
  p0: RoadCoord,
  p1: RoadCoord,
  p2: RoadCoord,
  p3: RoadCoord,
  t: number
): RoadCoord {
  const t2 = t * t;
  const t3 = t2 * t;

  const lat =
    0.5 *
    (2 * p1.lat +
      (-p0.lat + p2.lat) * t +
      (2 * p0.lat - 5 * p1.lat + 4 * p2.lat - p3.lat) * t2 +
      (-p0.lat + 3 * p1.lat - 3 * p2.lat + p3.lat) * t3);

  const lng =
    0.5 *
    (2 * p1.lng +
      (-p0.lng + p2.lng) * t +
      (2 * p0.lng - 5 * p1.lng + 4 * p2.lng - p3.lng) * t2 +
      (-p0.lng + 3 * p1.lng - 3 * p2.lng + p3.lng) * t3);

  return { lat, lng };
}

function smoothPolyline(points: RoadCoord[], stepsPerSegment: number = 6): RoadCoord[] {
  if (points.length < 3) return points;
  const smoothed: RoadCoord[] = [];

  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];

    for (let step = 0; step < stepsPerSegment; step++) {
      const t = step / stepsPerSegment;
      smoothed.push(interpolateCatmullRom(p0, p1, p2, p3, t));
    }
  }
  smoothed.push(points[points.length - 1]);
  return smoothed;
}

/**
 * Downsamples dense GPS breadcrumbs to fit within OSRM URL limits while preserving turning points
 */
function downsamplePoints(points: RoadCoord[], maxPoints: number = 50): RoadCoord[] {
  if (points.length <= maxPoints) return points;
  const step = (points.length - 1) / (maxPoints - 1);
  const result: RoadCoord[] = [points[0]];
  for (let i = 1; i < maxPoints - 1; i++) {
    const idx = Math.round(i * step);
    result.push(points[idx]);
  }
  result.push(points[points.length - 1]);
  return result;
}

export class RoadRoutingService {
  private static memoryCache: Map<string, RoadCoord[]> = new Map();

  /**
   * Resolves an array of waypoints or GPS breadcrumbs into true street-following road coordinates.
   * Leverages pre-computed OSM routes, offline AsyncStorage cache, OSRM API, and smooth spline fallback.
   */
  public static async getRoadMatchedRoute(
    points: RoadCoord[],
    mode: 'driving' | 'walking' = 'driving'
  ): Promise<RoadCoord[]> {
    if (!points || points.length < 2) {
      return points || [];
    }

    // 1. Check known built-in routes (Pokhara / Begnas area)
    const first = points[0];
    const last = points[points.length - 1];

    // Sarah / User-Me Default (Home <-> Talchowk)
    if (
      Math.abs(first.lat - 28.1882) < 0.005 &&
      Math.abs(first.lng - 84.0621) < 0.005 &&
      points.some((p) => Math.abs(p.lat - 28.1865) < 0.003 && Math.abs(p.lng - 84.064) < 0.003)
    ) {
      if (precomputedRoadsData.sarahRoad && precomputedRoadsData.sarahRoad.length > 0) {
        return (precomputedRoadsData.sarahRoad as [number, number][]).map(([lat, lng]) => ({ lat, lng }));
      }
    }

    // Maya School Route
    if (
      Math.abs(first.lat - 28.1882) < 0.005 &&
      Math.abs(last.lat - 28.1924) < 0.005 &&
      Math.abs(last.lng - 84.0675) < 0.005
    ) {
      if (precomputedRoadsData.mayaRoad && precomputedRoadsData.mayaRoad.length > 0) {
        return (precomputedRoadsData.mayaRoad as [number, number][]).map(([lat, lng]) => ({ lat, lng }));
      }
    }

    // Sam Office Highway Commute
    if (
      Math.abs(first.lat - 28.208) < 0.005 &&
      Math.abs(last.lat - 28.1812) < 0.005
    ) {
      if (precomputedRoadsData.samRoad && precomputedRoadsData.samRoad.length > 0) {
        return (precomputedRoadsData.samRoad as [number, number][]).map(([lat, lng]) => ({ lat, lng }));
      }
    }

    // Fallback Driving Trip Route
    if (
      Math.abs(first.lat - 28.1852) < 0.005 &&
      Math.abs(last.lat - 28.1712) < 0.005
    ) {
      if (precomputedRoadsData.drivingRoad && precomputedRoadsData.drivingRoad.length > 0) {
        return (precomputedRoadsData.drivingRoad as [number, number][]).map(([lat, lng]) => ({ lat, lng }));
      }
    }

    // 2. Check Memory Cache
    const hash = getCoordHash(points);
    if (this.memoryCache.has(hash)) {
      return this.memoryCache.get(hash)!;
    }

    // 3. Check Persistent AsyncStorage Cache
    const storageKey = `${STORAGE_PREFIX}${hash}`;
    try {
      const cachedJson = await AsyncStorage.getItem(storageKey);
      if (cachedJson) {
        const cachedCoords: RoadCoord[] = JSON.parse(cachedJson);
        if (Array.isArray(cachedCoords) && cachedCoords.length > 0) {
          this.memoryCache.set(hash, cachedCoords);
          return cachedCoords;
        }
      }
    } catch {
      // ignore
    }

    // 4. Query OSRM Routing API for true road snapping
    try {
      const sampled = downsamplePoints(points, 45);
      const coordStr = sampled.map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(';');
      const url = `https://router.project-osrm.org/route/v1/${mode}/${coordStr}?overview=full&geometries=geojson`;

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4500);

      const resp = await fetch(url, { signal: controller.signal });
      clearTimeout(timeoutId);

      if (resp.ok) {
        const data = await resp.json();
        if (data.code === 'Ok' && data.routes && data.routes[0]?.geometry?.coordinates) {
          const rawCoords: [number, number][] = data.routes[0].geometry.coordinates;
          const roadCoords: RoadCoord[] = rawCoords.map((c) => ({
            lat: Number(c[1].toFixed(6)),
            lng: Number(c[0].toFixed(6)),
          }));

          if (roadCoords.length > 1) {
            // Save to memory and storage cache
            this.memoryCache.set(hash, roadCoords);
            AsyncStorage.setItem(storageKey, JSON.stringify(roadCoords)).catch(() => {});
            return roadCoords;
          }
        }
      }
    } catch (err) {
      console.log('[RoadRoutingService] OSRM query failed or offline, falling back to smoothed road geometry:', err);
    }

    // 5. Offline Fallback: If network is offline or OSRM unavailable, generate smooth Catmull-Rom road geometry
    const smoothed = smoothPolyline(points, 8);
    this.memoryCache.set(hash, smoothed);
    return smoothed;
  }
}
