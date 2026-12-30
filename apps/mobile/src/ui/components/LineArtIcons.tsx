import React from 'react';
import Svg, { Path, Circle, Rect, Polyline, Line } from 'react-native-svg';
import { ActivityMode, MotionState } from '../../types';

interface IconProps {
  size?: number;
  color?: string;
  strokeWidth?: number;
}

export const ModeLineIcon: React.FC<{
  mode: ActivityMode | 'stationary';
  size?: number;
  color?: string;
}> = ({ mode, size = 16, color = '#2F5FD0' }) => {
  switch (mode) {
    case 'walking':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round">
          <Circle cx={13} cy={4} r={2} />
          <Path d="M9 20l3-6 3 2 2 4M6 14l4-3 3 2 3-5M10 10l-2 4" />
        </Svg>
      );
    case 'running':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
          <Circle cx={15} cy={4} r={2} />
          <Path d="M4 17l4-2 3-5 4 2 4-2M11 10l-1 5 4 3v4" />
        </Svg>
      );
    case 'metro':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round">
          <Rect x={5} y={3} width={14} height={14} rx={3} />
          <Path d="M5 11h14M9 17l-2 4M15 17l2 4" />
          <Circle cx={9} cy={14} r={0.8} fill={color} />
          <Circle cx={15} cy={14} r={0.8} fill={color} />
        </Svg>
      );
    case 'flying':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z" />
        </Svg>
      );
    case 'stationary':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
          <Circle cx={12} cy={12} r={9} />
          <Line x1={10} y1={9} x2={10} y2={15} />
          <Line x1={14} y1={9} x2={14} y2={15} />
        </Svg>
      );
    case 'driving':
    default:
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3H5c-.6 0-1.1.4-1.4.9l-1.5 2.8C2 10.9 2 11 2 11.2V16c0 .6.4 1 1 1h2" />
          <Circle cx={7} cy={17} r={2} />
          <Circle cx={17} cy={17} r={2} />
        </Svg>
      );
  }
};

export function motionStateToMode(state: MotionState | number | undefined, speedMps: number = 0): ActivityMode | 'stationary' {
  if (state === MotionState.FLYING || speedMps > 38) return 'flying';
  if (state === MotionState.METRO) return 'metro';
  if (state === MotionState.DRIVING || speedMps >= 5.5) return 'driving';
  if (state === MotionState.RUNNING || (speedMps >= 2.5 && speedMps < 5.5)) return 'running';
  if (state === MotionState.WALKING || (speedMps >= 0.75 && speedMps < 2.5)) return 'walking';
  return 'stationary';
}

export const ClockLineIcon: React.FC<IconProps> = ({ size = 13, color = '#64748B', strokeWidth = 2.1 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
    <Circle cx={12} cy={12} r={9} />
    <Polyline points="12 7 12 12 15.5 14" />
  </Svg>
);

export const DistanceLineIcon: React.FC<IconProps> = ({ size = 13, color = '#64748B', strokeWidth = 2.1 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
    <Circle cx={6} cy={19} r={2.5} />
    <Circle cx={18} cy={5} r={2.5} />
    <Path d="M8.5 19h5a3.5 3.5 0 0 0 0-7h-3a3.5 3.5 0 0 1 0-7h5" />
  </Svg>
);

export const StepsLineIcon: React.FC<IconProps> = ({ size = 13, color = '#64748B', strokeWidth = 2.1 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
    <Path d="M4 16v-2.38C4 11.5 2.97 10.5 3 8c.03-2.72 1.49-6 4.5-6C9.37 2 10 3.8 10 5.5c0 3.11-2 5.66-2 8.68V16a2 2 0 1 1-4 0Z" />
    <Path d="M20 20v-2.38c0-2.12 1.03-3.12 1-5.62-.03-2.72-1.49-6-4.5-6C14.63 6 14 7.8 14 9.5c0 3.11 2 5.66 2 8.68V20a2 2 0 1 0 4 0Z" />
  </Svg>
);

export const FlagLineIcon: React.FC<IconProps> = ({ size = 13, color = '#EF4444', strokeWidth = 2.1 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
    <Path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
    <Line x1={4} y1={22} x2={4} y2={15} />
  </Svg>
);

export const SpeedLineIcon: React.FC<IconProps> = ({ size = 13, color = '#2F5FD0', strokeWidth = 2.1 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
    <Path d="M12 14l4-4" />
    <Path d="M3.34 19a10 10 0 1 1 17.32 0" />
    <Circle cx={12} cy={14} r={1.5} />
  </Svg>
);

export const ZapLineIcon: React.FC<IconProps> = ({ size = 13, color = '#F59E0B', strokeWidth = 2.1 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
    <Path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />
  </Svg>
);

export const CheckLineIcon: React.FC<IconProps> = ({ size = 13, color = '#10B981', strokeWidth = 2.4 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
    <Polyline points="20 6 9 17 4 12" />
  </Svg>
);

export const HomeLineIcon: React.FC<IconProps> = ({ size = 16, color = '#059669', strokeWidth = 2.1 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
    <Path d="M3 10.5L12 3l9 7.5" />
    <Path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5" />
    <Path d="M9.5 21v-6h5v6" />
  </Svg>
);

export const ExitLineIcon: React.FC<IconProps> = ({ size = 16, color = '#2F5FD0', strokeWidth = 2.1 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
    <Path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
    <Polyline points="16 17 21 12 16 7" />
    <Line x1={21} y1={12} x2={9} y2={12} />
  </Svg>
);

export const AlertLineIcon: React.FC<IconProps> = ({ size = 16, color = '#EF4444', strokeWidth = 2.1 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
    <Path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
    <Line x1={12} y1={9} x2={12} y2={13} />
    <Line x1={12} y1={17} x2={12.01} y2={17} />
  </Svg>
);

export const BatteryLineIcon: React.FC<IconProps> = ({ size = 16, color = '#D97706', strokeWidth = 2.1 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
    <Rect x={2} y={7} width={16} height={10} rx={2} />
    <Line x1={22} y1={11} x2={22} y2={13} />
    <Line x1={6} y1={11} x2={10} y2={11} />
  </Svg>
);

export const ShieldLineIcon: React.FC<IconProps> = ({ size = 16, color = '#10B981', strokeWidth = 2.1 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
    <Path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    <Polyline points="9 12 11 14 15 10" />
  </Svg>
);

export const LockLineIcon: React.FC<IconProps> = ({ size = 14, color = '#10B981', strokeWidth = 2.1 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
    <Rect x={5} y={11} width={14} height={10} rx={2} />
    <Path d="M8 11V7a4 4 0 0 1 8 0v4" />
  </Svg>
);

export const MoonLineIcon: React.FC<IconProps> = ({ size = 20, color = '#2F5FD0', strokeWidth = 2 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
    <Path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
  </Svg>
);

export const SunLineIcon: React.FC<IconProps> = ({ size = 20, color = '#F59E0B', strokeWidth = 2 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
    <Circle cx={12} cy={12} r={4} />
    <Path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
  </Svg>
);

export type ZoneIconKey =
  | 'home'
  | 'school'
  | 'work'
  | 'gym'
  | 'park'
  | 'cafe'
  | 'hospital'
  | 'warning'
  | 'shield'
  | 'heart'
  | 'car'
  | 'pin';

export function normalizeZoneIconKey(raw?: string, isDanger?: boolean): ZoneIconKey {
  const v = String(raw || '').trim().toLowerCase();
  if (v === 'home' || v === '🏠') return 'home';
  if (v === 'school' || v === '🎓' || v === '🏫') return 'school';
  if (v === 'work' || v === '💼') return 'work';
  if (v === 'gym' || v === '🏋️' || v === '🏋') return 'gym';
  if (v === 'park' || v === '🌳') return 'park';
  if (v === 'cafe' || v === '☕') return 'cafe';
  if (v === 'hospital' || v === '🏥') return 'hospital';
  if (v === 'warning' || v === 'danger' || v === '⚠️' || v === '⚠') return 'warning';
  if (v === 'shield' || v === '🛡️' || v === '🛡') return 'shield';
  if (v === 'heart' || v === '❤️' || v === '❤') return 'heart';
  if (v === 'car' || v === '🚗') return 'car';
  if (v === 'pin' || v === '📍') return 'pin';
  return isDanger ? 'warning' : 'home';
}

export const ZoneLineIcon: React.FC<{
  icon?: string;
  isDanger?: boolean;
  size?: number;
  color?: string;
}> = ({ icon, isDanger, size = 18, color = '#10B981' }) => {
  const key = normalizeZoneIconKey(icon, isDanger);
  switch (key) {
    case 'school':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M22 10v6M2 10l10-5 10 5-10 5z" />
          <Path d="M6 12v5c3 3 9 3 12 0v-5" />
        </Svg>
      );
    case 'work':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round">
          <Rect x={2} y={7} width={20} height={14} rx={2} />
          <Path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
        </Svg>
      );
    case 'gym':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M6.5 6.5h11M6.5 17.5h11" />
          <Path d="M3 10v4M6 8v8M18 8v8M21 10v4M6 12h12" />
        </Svg>
      );
    case 'park':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M12 22v-7" />
          <Path d="M7 15h10l-3-6h2l-4-7-4 7h2z" />
        </Svg>
      );
    case 'cafe':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M17 8h1a4 4 0 1 1 0 8h-1" />
          <Path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z" />
          <Line x1={6} y1={2} x2={6} y2={4} />
          <Line x1={10} y1={2} x2={10} y2={4} />
          <Line x1={14} y1={2} x2={14} y2={4} />
        </Svg>
      );
    case 'hospital':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round">
          <Rect x={3} y={3} width={18} height={18} rx={3} />
          <Path d="M12 8v8M8 12h8" />
        </Svg>
      );
    case 'warning':
      return <AlertLineIcon size={size} color={color} />;
    case 'shield':
      return <ShieldLineIcon size={size} color={color} />;
    case 'heart':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
        </Svg>
      );
    case 'car':
      return <ModeLineIcon mode="driving" size={size} color={color} />;
    case 'pin':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
          <Circle cx={12} cy={10} r={3} />
        </Svg>
      );
    case 'home':
    default:
      return <HomeLineIcon size={size} color={color} />;
  }
};
