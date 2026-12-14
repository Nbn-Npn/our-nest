/**
 * GuardianNet - Shared TypeScript Types
 * Aligned with Protocol Buffer v3 schemas
 */

export enum MotionState {
  STATIONARY = 0,
  WALKING = 1,
  DRIVING = 2,
  HIGH_SPEED_TRANSIT = 3,
}

export interface DeviceLocationPing {
  device_id: string;
  circle_id: string;
  timestamp_epoch_ms: number;
  latitude: number;
  longitude: number;
  altitude_meters: number;
  horizontal_accuracy_meters: number;
  speed_mps: number;
  heading_degrees: number;
  battery_percentage: number;
  motion_state: MotionState;
  h3_res10_index: string;
}

export enum UserRole {
  PARENT = 'PARENT',
  CHILD = 'CHILD',
  TEEN = 'TEEN',
  PET_TRACKER = 'PET_TRACKER',
}

export interface CircleMember {
  user_id: string;
  circle_id: string;
  name: string;
  email: string;
  phone_number: string;
  role: UserRole;
  avatar_url?: string;
  last_location?: DeviceLocationPing;
  status: MemberStatus;
  diagnostic_alert?: string;
}

export type MemberStatus =
  | 'ONLINE'
  | 'OFFLINE'
  | 'AIRPLANE_MODE_ON'
  | 'CELLULAR_DATA_OFF'
  | 'LOCATION_PERM_REVOKED'
  | 'BATTERY_DEPLETED'
  | 'SOS_ACTIVE'
  | 'CRASH_DETECTED';

export interface Geofence {
  geofence_id: string;
  circle_id: string;
  name: string;
  coordinates: Array<{ latitude: number; longitude: number }>;
  h3_cells: string[];
  radius_meters?: number;
  is_active: boolean;
  type: 'SAFE' | 'DANGER' | 'CUSTOM';
}

export enum EvasionEvent {
  AIRPLANE_MODE_TOGGLED = 0,
  CELLULAR_DATA_DISABLED = 1,
  LOCATION_PERMISSIONS_REVOKED = 2,
  SYSTEM_SHUTDOWN_INITIATED = 3,
  FORCE_STOP_EXECUTED = 4,
  BATTERY_DEPLETED = 5,
  WIFI_DISCONNECTED = 6,
}

export interface TamperAlertPacket {
  device_id: string;
  circle_id: string;
  timestamp_epoch_ms: number;
  event_type: EvasionEvent;
  last_battery_pct: number;
  last_known_latitude: number;
  last_known_longitude: number;
}

export interface VehicleCrashFeatures {
  peak_g_force: number;
  delta_velocity_mps: number;
  rotational_energy: number;
  zero_crossing_rate: number;
  acoustic_impulse_db: number;
  crash_probability: number;
  sample_count: number;
}

export enum EmergencyType {
  SOS_BUTTON = 'SOS_BUTTON',
  VEHICLE_CRASH = 'VEHICLE_CRASH',
  PARENT_FORCED_OVERRIDE = 'PARENT_FORCED_OVERRIDE',
  GEOFENCE_EXCLUSION_BREACH = 'GEOFENCE_EXCLUSION_BREACH',
}

export interface SOSEventPayload {
  event_id: string;
  device_id: string;
  circle_id: string;
  emergency_type: EmergencyType;
  timestamp_epoch_ms: number;
  latitude: number;
  longitude: number;
  speed_mps: number;
  battery_pct: number;
  audio_stream_session_id?: string;
  crash_data?: VehicleCrashFeatures;
}
