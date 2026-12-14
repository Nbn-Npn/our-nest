import { TravelTrackingService } from '../core/TravelTrackingService';

export interface TravelPoint {
  lat: number;
  lng: number;
  time: string;
  speed?: string;
  label?: string;
}

export interface TravelRoute {
  memberId: string;
  memberName: string;
  color: string;
  timeRange: string;
  points: TravelPoint[];
  distanceKm: string;
  duration: string;
}

function getHaversineDist(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371e3;
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const deltaPhi = ((lat2 - lat1) * Math.PI) / 180;
  const deltaLambda = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export const getMemberTravelHistory = (
  memberId: string,
  memberName: string,
  color: string,
  timeRange: string = 'Today'
): TravelRoute => {
  const normId = memberId.toLowerCase();
  const normName = memberName.toLowerCase();

  // Maya (Kid / Student)
  if (normId.includes('maya') || normName.includes('maya')) {
    if (timeRange === 'Past 24h') {
      return {
        memberId,
        memberName,
        color: color || '#2F5FD0',
        timeRange,
        distanceKm: '8.4 km',
        duration: '1h 15m active',
        points: [
          { lat: 28.1924, lng: 84.0675, time: 'Yesterday 3:30 PM', speed: '0 mph', label: 'Lincoln High School' },
          { lat: 28.1905, lng: 84.0650, time: 'Yesterday 4:00 PM', speed: '12 mph', label: 'City Library' },
          { lat: 28.1882, lng: 84.0621, time: 'Yesterday 5:15 PM', speed: '0 mph', label: 'Home Sanctuary' },
          { lat: 28.1882, lng: 84.0621, time: 'Today 7:45 AM', speed: '0 mph', label: 'Departed Home' },
          { lat: 28.1895, lng: 84.0632, time: 'Today 7:58 AM', speed: '14 mph', label: 'Annapurna Ave' },
          { lat: 28.1908, lng: 84.0648, time: 'Today 8:12 AM', speed: '18 mph', label: 'Prithvi Junction' },
          { lat: 28.1924, lng: 84.0675, time: 'Today 8:25 AM', speed: '0 mph', label: 'Lincoln High School (Current)' },
        ],
      };
    } else if (timeRange === 'Yesterday') {
      return {
        memberId,
        memberName,
        color: color || '#2F5FD0',
        timeRange,
        distanceKm: '5.1 km',
        duration: '42m active',
        points: [
          { lat: 28.1882, lng: 84.0621, time: 'Yesterday 7:50 AM', speed: '0 mph', label: 'Departed Home' },
          { lat: 28.1908, lng: 84.0648, time: 'Yesterday 8:15 AM', speed: '16 mph', label: 'Prithvi Junction' },
          { lat: 28.1924, lng: 84.0675, time: 'Yesterday 8:28 AM', speed: '0 mph', label: 'Lincoln High School' },
          { lat: 28.1905, lng: 84.0650, time: 'Yesterday 4:10 PM', speed: '12 mph', label: 'City Library' },
          { lat: 28.1882, lng: 84.0621, time: 'Yesterday 5:20 PM', speed: '0 mph', label: 'Returned Home' },
        ],
      };
    } else if (timeRange === 'Past 7 days') {
      return {
        memberId,
        memberName,
        color: color || '#2F5FD0',
        timeRange,
        distanceKm: '32.6 km',
        duration: '5h 40m active',
        points: [
          { lat: 28.1882, lng: 84.0621, time: 'Home Base', label: 'Home Sanctuary' },
          { lat: 28.1895, lng: 84.0632, time: 'Weekday Commute', label: 'Annapurna Ave' },
          { lat: 28.1908, lng: 84.0648, time: 'Transit', label: 'Prithvi Junction' },
          { lat: 28.1924, lng: 84.0675, time: 'School Zone', label: 'Lincoln High School' },
          { lat: 28.1950, lng: 84.0700, time: 'Weekend Sports', label: 'Sports Complex' },
          { lat: 28.1905, lng: 84.0650, time: 'Study Center', label: 'City Library' },
          { lat: 28.1882, lng: 84.0621, time: 'Home Base', label: 'Home Sanctuary' },
        ],
      };
    }

    // Default: 'Today'
    return {
      memberId,
      memberName,
      color: color || '#2F5FD0',
      timeRange: 'Today',
      distanceKm: '3.2 km',
      duration: '28m',
      points: [
        { lat: 28.1882, lng: 84.0621, time: '7:45 AM', speed: '0 mph', label: 'Departed Home' },
        { lat: 28.1895, lng: 84.0632, time: '7:58 AM', speed: '14 mph', label: 'Annapurna Ave' },
        { lat: 28.1908, lng: 84.0648, time: '8:12 AM', speed: '18 mph', label: 'Prithvi Junction' },
        { lat: 28.1918, lng: 84.0662, time: '8:20 AM', speed: '8 mph', label: 'School Entrance' },
        { lat: 28.1924, lng: 84.0675, time: '8:25 AM', speed: '0 mph', label: 'Lincoln High School (Current)' },
      ],
    };
  }

  // Sam (Driving / Husband)
  if (normId.includes('sam') || normName.includes('sam')) {
    return {
      memberId,
      memberName,
      color: color || '#F59E0B',
      timeRange,
      distanceKm: timeRange === 'Past 7 days' ? '128.4 km' : '14.8 km',
      duration: timeRange === 'Past 7 days' ? '8h 20m' : '38m',
      points: [
        { lat: 28.2080, lng: 84.0410, time: '8:30 AM', speed: '0 mph', label: 'Corporate Office' },
        { lat: 28.1985, lng: 84.0495, time: '8:55 AM', speed: '38 mph', label: 'North Expressway' },
        { lat: 28.1890, lng: 84.0545, time: '9:15 AM', speed: '30 mph', label: 'Central Corridor' },
        { lat: 28.1812, lng: 84.0582, time: '9:35 AM', speed: '24 mph', label: 'Prithvi Highway (Current)' },
      ],
    };
  }

  // Biscuit (Pet Dog)
  if (normId.includes('biscuit') || normName.includes('biscuit')) {
    return {
      memberId,
      memberName,
      color: color || '#10B981',
      timeRange,
      distanceKm: '0.8 km',
      duration: '45m roaming',
      points: [
        { lat: 28.1882, lng: 84.0621, time: '8:30 AM', speed: '0 mph', label: 'Living Room' },
        { lat: 28.1880, lng: 84.0625, time: '9:00 AM', speed: '2 mph', label: 'Back Patio' },
        { lat: 28.1874, lng: 84.0617, time: '9:40 AM', speed: '3 mph', label: 'South Perimeter' },
        { lat: 28.1875, lng: 84.0615, time: '10:10 AM', speed: '0 mph', label: 'In Backyard (Current)' },
      ],
    };
  }

  // User / Sarah / Mom ('user-me')
  // Check if real GPS breadcrumbs have been recorded by TravelTrackingService
  try {
    const crumbs = TravelTrackingService.getInstance().getTodayBreadcrumbs();
    if (crumbs && crumbs.length >= 2) {
      let totalDistMeters = 0;
      for (let i = 1; i < crumbs.length; i++) {
        totalDistMeters += getHaversineDist(crumbs[i - 1].lat, crumbs[i - 1].lng, crumbs[i].lat, crumbs[i].lng);
      }
      const distKm = (totalDistMeters / 1000).toFixed(1) + ' km';
      const durationSec = (crumbs[crumbs.length - 1].timestamp - crumbs[0].timestamp) / 1000;
      const durationMin = Math.max(1, Math.round(durationSec / 60));
      const durStr = durationMin >= 60 ? `${Math.floor(durationMin / 60)}h ${durationMin % 60}m` : `${durationMin}m`;

      return {
        memberId,
        memberName: 'YOU',
        color: color || '#7A4CC2',
        timeRange,
        distanceKm: distKm,
        duration: durStr,
        points: crumbs.map((c, idx) => ({
          lat: c.lat,
          lng: c.lng,
          time: c.time,
          speed: `${c.speedMph} mph`,
          label:
            idx === 0
              ? 'Start of Journey'
              : idx === crumbs.length - 1
              ? 'Current Location'
              : c.speedMph > 15
              ? `${c.speedMph} mph`
              : undefined,
        })),
      };
    }
  } catch (e) {
    // fallback
  }

  return {
    memberId,
    memberName: 'YOU',
    color: color || '#7A4CC2',
    timeRange,
    distanceKm: '2.4 km',
    duration: '22m',
    points: [
      { lat: 28.1882, lng: 84.0621, time: '8:30 AM', speed: '0 mph', label: 'Home Sanctuary' },
      { lat: 28.1865, lng: 84.0640, time: '8:52 AM', speed: '15 mph', label: 'Talchowk Market' },
      { lat: 28.1882, lng: 84.0621, time: '9:25 AM', speed: '0 mph', label: 'Home Sanctuary (Current)' },
    ],
  };
};
