export enum MotionState {
  STATIONARY = 0,
  WALKING = 1,
  DRIVING = 2,
  HIGH_SPEED_TRANSIT = 3,
  RUNNING = 4,
  METRO = 5,
  FLYING = 6,
}

export type ActivityMode = 'walking' | 'running' | 'driving' | 'metro' | 'flying';

export interface DeviceLocationPing {
  device_id: string;
  circle_id: string;
  timestamp_epoch_ms: number;
  latitude: number;
  longitude: number;
  altitude_meters: number;
  horizontal_accuracy_meters: number;
  speed_mps: number;
  raw_doppler_speed_mps?: number;
  heading_degrees: number;
  battery_percentage: number;
  motion_state: MotionState;
  h3_res10_index: string;
}

export enum UserRole {
  MOM = 'Mom',
  DAD = 'Dad',
  SON = 'Son',
  DAUGHTER = 'Daughter',
  GRANDPARENT = 'Grandparent',
  FRIEND = 'Friend',
  PET = 'Pet',
  PARENT = 'PARENT',
  CHILD = 'CHILD',
  TEEN = 'TEEN',
  PET_TRACKER = 'PET_TRACKER',
}

export type FamilyRole = 'Mom' | 'Dad' | 'Son' | 'Daughter' | 'Grandparent' | 'Friend' | 'Pet';

export const getFamilyRoleTitle = (role: UserRole | string): string => {
  const r = String(role || '').toUpperCase();
  if (r === 'PARENT' || r === 'MOM' || r.includes('ORGANIZER')) return 'Mom';
  if (r === 'DAD') return 'Dad';
  if (r === 'TEEN' || r === 'DAUGHTER') return 'Daughter';
  if (r === 'CHILD' || r === 'SON') return 'Son';
  if (r === 'PET_TRACKER' || r === 'PET') return 'Pet';
  if (r === 'GRANDPARENT') return 'Grandparent';
  if (r === 'FRIEND') return 'Friend';
  return String(role);
};

export type MemberStatus =
  | 'ONLINE'
  | 'OFFLINE'
  | 'AIRPLANE_MODE_ON'
  | 'CELLULAR_DATA_OFF'
  | 'LOCATION_PERM_REVOKED'
  | 'BATTERY_DEPLETED'
  | 'SOS_ACTIVE'
  | 'CRASH_DETECTED';

export interface CircleMember {
  user_id: string;
  device_id?: string;
  circle_id: string;
  name: string;
  email: string;
  phone_number: string;
  role: UserRole;
  avatar_url?: string;
  avatar_initial?: string;
  color?: string;
  status_text?: string;
  location_name?: string;
  last_location?: DeviceLocationPing;
  status: MemberStatus;
  diagnostic_alert?: string;
}

export interface TamperAlertPacket {
  device_id: string;
  circle_id: string;
  event_type: EvasionEventType;
  timestamp_epoch_ms: number;
  last_battery_pct: number;
  last_known_latitude: number;
  last_known_longitude: number;
}

export interface GeofenceZone {
  geofence_id: string;
  circle_id: string;
  name: string;
  coordinates: Array<{ latitude: number; longitude: number }>;
  h3_cells: string[];
  type: 'SAFE' | 'DANGER' | 'CUSTOM';
  is_active: boolean;
  radius_meters?: number;
  center?: { latitude: number; longitude: number };
  color?: string;
  icon?: string;
}

export enum EvasionEventType {
  AIRPLANE_MODE_TOGGLED = 0,
  CELLULAR_DATA_DISABLED = 1,
  LOCATION_PERMISSIONS_REVOKED = 2,
  SYSTEM_SHUTDOWN_INITIATED = 3,
  FORCE_STOP_EXECUTED = 4,
  BATTERY_DEPLETED = 5,
  WIFI_DISCONNECTED = 6,
}

export interface CrashFeatureVector {
  peak_g_force: number;
  delta_velocity_mps: number;
  rotational_energy: number;
  zero_crossing_rate: number;
  acoustic_impulse_db: number;
  crash_probability: number;
  sample_count: number;
}
