import { Platform } from 'react-native';

// Prefer direct Wi-Fi LAN IP so physical devices on the same Wi-Fi communicate directly out of the box,
// with localhost:8080 fallback for ADB reverse tunnel.
export const DEFAULT_API_HOST = Platform.OS === 'android' ? 'http://192.168.110.152:8080' : 'http://localhost:8080';
export const DEFAULT_WS_HOST = Platform.OS === 'android' ? 'ws://192.168.110.152:8080' : 'ws://localhost:8080';
// Legacy local LAN prototype backend is disabled by default in production; Firebase is the active cloud backend.
export const LEGACY_LAN_API_ENABLED = process.env.EXPO_PUBLIC_ENABLE_LEGACY_API === 'true';

let currentApiUrl = DEFAULT_API_HOST;
let currentWsUrl = DEFAULT_WS_HOST;

export const ApiConfig = {
  setBaseUrl: (url: string) => {
    currentApiUrl = url;
    currentWsUrl = url.replace(/^http/, 'ws');
  },
  getBaseUrl: () => currentApiUrl,
  getWsUrl: () => currentWsUrl,
};

async function fetchWithTimeout(url: string, options: RequestInit = {}, timeoutMs: number = 5000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function request<T>(endpoint: string, options: RequestInit = {}, timeoutMs: number = 5000): Promise<T> {
  if (!LEGACY_LAN_API_ENABLED) {
    throw new Error('Legacy LAN API disabled (using Firebase cloud backend).');
  }
  const url = `${currentApiUrl}${endpoint}`;
  try {
    const res = await fetchWithTimeout(url, options, timeoutMs);
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || `HTTP ${res.status}: Failed request to ${endpoint}`);
    }
    return data as T;
  } catch (err: any) {
    // If request to Wi-Fi IP failed on Android, attempt localhost fallback (for adb reverse)
    if (currentApiUrl.includes('192.168.')) {
      try {
        const fallbackUrl = `http://localhost:8080${endpoint}`;
        const res = await fetchWithTimeout(fallbackUrl, options, timeoutMs);
        const data = await res.json();
        if (res.ok) {
          currentApiUrl = 'http://localhost:8080';
          currentWsUrl = 'ws://localhost:8080';
          return data as T;
        }
      } catch {}
    }
    console.warn(`[API] Error on ${endpoint}:`, err.message);
    throw err;
  }
}

export const ApiService = {
  // Health
  async healthCheck() {
    return request<{ status: string; service: string; version: string; timestamp: number }>('/healthz', {}, 2500);
  },

  // Auth & Profile
  async loginOrRegister(payload: {
    userId?: string;
    name: string;
    phone?: string;
    email?: string;
    role?: string;
    birthday?: string;
    avatarColor?: string;
    avatarUrl?: string;
  }) {
    return request<{ success: boolean; user: any }>('/api/v1/auth/login-or-register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async getUserProfile(userId: string) {
    return request<{ success: boolean; user: any }>(`/api/v1/user/${userId}/profile`);
  },

  async updateUserProfile(userId: string, payload: {
    name?: string;
    phone?: string;
    email?: string;
    role?: string;
    birthday?: string;
    avatarColor?: string;
    avatarUrl?: string;
    fcmToken?: string;
    initial?: string;
  }) {
    return request<{ success: boolean; user: any }>(`/api/v1/user/${userId}/profile`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  // Circles
  async createCircle(name: string, userId: string, role?: string, userName?: string) {
    return request<{ success: boolean; circle: any }>('/api/v1/circles', {
      method: 'POST',
      body: JSON.stringify({ name, userId, role, userName }),
    });
  },

  async joinCircle(inviteCode: string, userId: string, role?: string, userName?: string) {
    return request<{ success: boolean; circle: any; member: any; message: string }>('/api/v1/circles/join', {
      method: 'POST',
      body: JSON.stringify({ inviteCode, userId, role, userName }),
    });
  },

  async getUserCircles(userId: string) {
    return request<{ success: boolean; circles: any[] }>(`/api/v1/user/${userId}/circles`);
  },

  async getCircleDetails(circleId: string) {
    return request<{ success: boolean; circle: any }>(`/api/v1/circles/${circleId}`);
  },

  async updateCircleName(circleId: string, name: string) {
    return request<{ success: boolean; circle: any }>(`/api/v1/circles/${circleId}`, {
      method: 'PUT',
      body: JSON.stringify({ name }),
    });
  },

  async deleteCircle(circleId: string, userId?: string) {
    const qs = userId ? `?userId=${encodeURIComponent(userId)}` : '';
    return request<{ success: boolean; action: string; circleId: string }>(`/api/v1/circles/${circleId}${qs}`, {
      method: 'DELETE',
    });
  },

  async updateGhostMode(circleId: string, userId: string, ghostMode: boolean, ghostDiameterMeters: number = 1000) {
    return request<{ success: boolean; member: any }>(`/api/v1/circles/${circleId}/members/${userId}/ghost-mode`, {
      method: 'PUT',
      body: JSON.stringify({ ghostMode, ghostDiameterMeters }),
    });
  },

  // Live Locations & Telemetry
  async getCircleLocations(circleId: string) {
    return request<{ success: boolean; locations: any[] }>(`/api/v1/circles/${circleId}/locations`);
  },

  async recordLocationBatch(circleId: string, pings: any[]) {
    return request<{ success: boolean; processed?: number }>(`/api/v1/circles/${circleId}/locations/batch`, {
      method: 'POST',
      body: JSON.stringify({ pings }),
    }).catch(() => ({ success: false }));
  },

  // Geofences / Places
  async getGeofences(circleId: string) {
    return request<{ success: boolean; geofences: any[] }>(`/api/v1/circles/${circleId}/geofences`);
  },

  async createGeofence(circleId: string, payload: {
    name: string;
    latitude: number;
    longitude: number;
    radiusMeters?: number;
    color?: string;
    icon?: string;
    type?: 'SAFE' | 'DANGER' | 'CUSTOM';
    notifyOnEntry?: boolean;
    notifyOnExit?: boolean;
  }) {
    return request<{ success: boolean; geofence: any }>(`/api/v1/circles/${circleId}/geofences`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateGeofence(id: string, data: any) {
    return request<{ success: boolean; geofence: any }>(`/api/v1/geofences/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  async deleteGeofence(id: string) {
    return request<{ success: boolean; message: string }>(`/api/v1/geofences/${id}`, {
      method: 'DELETE',
    });
  },

  // Timeline
  async getUserTimeline(userId: string) {
    return request<{ success: boolean; timeline: any[] }>(`/api/v1/users/${userId}/timeline`);
  },

  async getCircleTimeline(circleId: string) {
    return request<{ success: boolean; timeline: any[] }>(`/api/v1/circles/${circleId}/timeline`);
  },

  async logTimelineEvent(circleId: string, payload: any) {
    return request<{ success: boolean; event: any }>(`/api/v1/circles/${circleId}/timeline`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // Alerts
  async getAlerts(circleId: string) {
    return request<{ success: boolean; alerts: any[] }>(`/api/v1/circles/${circleId}/alerts`);
  },

  async publishAlert(circleId: string, alert: any) {
    return request<{ success: boolean; alert: any }>(`/api/v1/circles/${circleId}/alerts`, {
      method: 'POST',
      body: JSON.stringify(alert),
    });
  },

  async dismissAlert(circleId: string, alertId: string) {
    return request<{ success: boolean; alertId: string }>(`/api/v1/circles/${circleId}/alerts/${alertId}`, {
      method: 'DELETE',
    });
  },

  // Chat / Messages
  async getMessages(circleId: string, threadId?: string) {
    const qs = threadId ? `?threadId=${encodeURIComponent(threadId)}` : '';
    return request<{ success: boolean; messages: any[] }>(`/api/v1/circles/${circleId}/messages${qs}`);
  },

  async sendMessage(circleId: string, payload: {
    senderId: string;
    senderName: string;
    senderRole?: string;
    text: string;
    imageUrl?: string;
    threadId?: string;
    recipientId?: string;
    avatarColor?: string;
    avatarInitial?: string;
  }) {
    return request<{ success: boolean; message: any }>(`/api/v1/circles/${circleId}/messages`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async clearMessages(circleId: string, threadId?: string) {
    const qs = threadId ? `?threadId=${encodeURIComponent(threadId)}` : '';
    return request<{ success: boolean; deletedCount: number }>(`/api/v1/circles/${circleId}/messages${qs}`, {
      method: 'DELETE',
    });
  },

  // Driving Trips
  async getUserTrips(userId: string) {
    return request<{ success: boolean; trips: any[] }>(`/api/v1/users/${userId}/trips`);
  },

  async getCircleTrips(circleId: string) {
    return request<{ success: boolean; trips: any[] }>(`/api/v1/circles/${circleId}/trips`);
  },

  async recordTrip(circleId: string, payload: any) {
    return request<{ success: boolean; trip: any }>(`/api/v1/circles/${circleId}/trips`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // Emergencies & Voice Override
  async triggerEmergency(circleId: string, payload: {
    userId: string;
    emergencyType?: string;
    latitude: number;
    longitude: number;
    audioStreamSessionId?: string;
  }) {
    return request<{ success: boolean; emergency: any }>(`/api/v1/circles/${circleId}/emergencies`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async cancelEmergency(circleId: string, payload: { userId?: string; emergencyId?: string }) {
    return request<{ success: boolean; resolvedCount: number }>(`/api/v1/circles/${circleId}/emergencies/cancel`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async triggerVoiceOverride(payload: {
    requester_user_id: string;
    target_device_id: string;
    circle_id: string;
    enable_speakerphone?: boolean;
    max_volume?: boolean;
    phrase?: string;
  }) {
    return request<{ success: boolean; status: string; session_id: string }>('/api/v1/emergency/force-override', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // Paired Devices
  async getDevices(circleId: string) {
    return request<{ success: boolean; devices: any[] }>(`/api/v1/circles/${circleId}/devices`);
  },

  async addDevice(circleId: string, payload: {
    name: string;
    type: 'WATCH' | 'TAG' | 'OBD' | 'TRACKER';
    assignedTo: string;
    battery?: number;
    status?: 'ONLINE' | 'STANDBY';
    lastSync?: string;
  }) {
    return request<{ success: boolean; device: any }>(`/api/v1/circles/${circleId}/devices`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async pingDevice(circleId: string, deviceId: string) {
    return request<{ success: boolean; device: any; message: string }>(`/api/v1/circles/${circleId}/devices/${deviceId}/ping`, {
      method: 'POST',
    });
  },

  async deleteDevice(circleId: string, deviceId: string) {
    return request<{ success: boolean; message: string }>(`/api/v1/circles/${circleId}/devices/${deviceId}`, {
      method: 'DELETE',
    });
  },

  // Family Hub State
  async getHubData(circleId: string) {
    return request<{ success: boolean; hub: any | null; updatedAt: number | null }>(`/api/v1/circles/${circleId}/hub`);
  },

  async saveHubData(circleId: string, hub: any) {
    return request<{ success: boolean; hub: any; updatedAt: number }>(`/api/v1/circles/${circleId}/hub`, {
      method: 'PUT',
      body: JSON.stringify({ hub }),
    });
  },

  // Walk-Home / Transit Safety Timers
  async getSafetyTimers(circleId: string) {
    return request<{ success: boolean; timers: any[] }>(`/api/v1/circles/${circleId}/safety-timers`);
  },

  async createSafetyTimer(circleId: string, payload: {
    userId: string;
    userName: string;
    destinationName: string;
    destLat?: number;
    destLng?: number;
    durationMin: number;
    safePin?: string;
  }) {
    return request<{ success: boolean; timer: any }>(`/api/v1/circles/${circleId}/safety-timers`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async checkInSafetyTimer(circleId: string, timerId: string, pin?: string) {
    return request<{ success: boolean; timer: any }>(`/api/v1/circles/${circleId}/safety-timers/${timerId}/checkin`, {
      method: 'POST',
      body: JSON.stringify({ pin }),
    });
  },

  async extendSafetyTimer(circleId: string, timerId: string, extraMinutes: number = 10) {
    return request<{ success: boolean; timer: any }>(`/api/v1/circles/${circleId}/safety-timers/${timerId}/extend`, {
      method: 'POST',
      body: JSON.stringify({ extraMinutes }),
    });
  },

  async escalateSafetyTimer(circleId: string, timerId: string) {
    return request<{ success: boolean; timer: any }>(`/api/v1/circles/${circleId}/safety-timers/${timerId}/escalate`, {
      method: 'POST',
    });
  },

  async cancelSafetyTimer(circleId: string, timerId: string) {
    return request<{ success: boolean }>(`/api/v1/circles/${circleId}/safety-timers/${timerId}`, {
      method: 'DELETE',
    });
  },

  // Temporary Guest Passes
  async getGuestPasses(circleId: string) {
    return request<{ success: boolean; passes: any[] }>(`/api/v1/circles/${circleId}/guest-passes`);
  },

  async createGuestPass(circleId: string, payload: {
    createdById: string;
    createdByName: string;
    guestName: string;
    scope?: 'LIVE_LOCATION' | 'ACTIVE_TRIP';
    durationMin?: number;
  }) {
    return request<{ success: boolean; pass: any; sharePath: string }>(`/api/v1/circles/${circleId}/guest-passes`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async revokeGuestPass(circleId: string, passId: string) {
    return request<{ success: boolean; pass: any }>(`/api/v1/circles/${circleId}/guest-passes/${passId}`, {
      method: 'DELETE',
    });
  },

  async getGuestPassPublic(token: string) {
    return request<{ success: boolean; pass: any; liveLocations: any[] }>(`/api/v1/guest/${encodeURIComponent(token)}`);
  },

  // Proactive Elderly Care Check-Ins
  async getElderlyCheckIns(circleId: string) {
    return request<{ success: boolean; checkIns: any[] }>(`/api/v1/circles/${circleId}/elderly-checkins`);
  },

  async saveElderlyCheckIn(circleId: string, payload: {
    id?: string;
    memberUserId: string;
    memberName: string;
    enabled?: boolean;
    cutoffHour?: number;
    cutoffMinute?: number;
    graceMinutes?: number;
    caregiverName?: string;
  }) {
    return request<{ success: boolean; checkIn: any }>(`/api/v1/circles/${circleId}/elderly-checkins`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async recordElderlyCheckIn(circleId: string, id: string, source: string = 'MANUAL_TAP') {
    return request<{ success: boolean; checkIn: any }>(`/api/v1/circles/${circleId}/elderly-checkins/${id}/checkin`, {
      method: 'POST',
      body: JSON.stringify({ source }),
    });
  },

  async nudgeElderlyCheckIn(circleId: string, id: string, escalateToOverdue: boolean = false) {
    return request<{ success: boolean; checkIn: any }>(`/api/v1/circles/${circleId}/elderly-checkins/${id}/nudge`, {
      method: 'POST',
      body: JSON.stringify({ escalateToOverdue }),
    });
  },

  async deleteElderlyCheckIn(circleId: string, id: string) {
    return request<{ success: boolean }>(`/api/v1/circles/${circleId}/elderly-checkins/${id}`, {
      method: 'DELETE',
    });
  },

  // AI Family Hub Assistant
  async getAiFamilyPulse(circleId: string) {
    return request<{ success: boolean; pulse: { summary: string; highlights: string[]; generatedAt: number } }>(`/api/v1/circles/${circleId}/ai/pulse`);
  },

  async parseAiText(circleId: string, text: string, mode: 'auto' | 'flyer' | 'receipt' = 'auto') {
    return request<{ success: boolean; engine: string; suggestions: Array<{ target: string; item: any; summary: string }> }>(`/api/v1/circles/${circleId}/ai/parse-text`, {
      method: 'POST',
      body: JSON.stringify({ text, mode }),
    });
  },

  // Neighborhood Safety & Severe Weather Hazards
  async getHazards(circleId: string, lat?: number, lng?: number) {
    const qs = lat !== undefined && lng !== undefined ? `?lat=${lat}&lng=${lng}` : '';
    return request<{ success: boolean; hazards: any[]; weather: any }>(`/api/v1/circles/${circleId}/hazards${qs}`);
  },

  async reportHazard(circleId: string, payload: {
    title: string;
    category: 'WEATHER' | 'TRAFFIC' | 'CRIME' | 'FLOOD' | 'FIRE';
    severity: 'INFO' | 'WARNING' | 'CRITICAL';
    latitude: number;
    longitude: number;
    radiusMeters?: number;
    description?: string;
    reportedBy?: string;
    durationHours?: number;
  }) {
    return request<{ success: boolean; hazard: any; affectedMembers: string[] }>(`/api/v1/circles/${circleId}/hazards`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async deleteHazard(circleId: string, hazardId: string) {
    return request<{ success: boolean }>(`/api/v1/circles/${circleId}/hazards/${hazardId}`, {
      method: 'DELETE',
    });
  },

  // Smart Device Health Telemetry (Wearables & Car OBD-II)
  async sendDeviceTelemetry(circleId: string, deviceId: string, payload: {
    battery?: number;
    healthSummary?: string;
    fallDetected?: boolean;
    obdFaultCode?: string;
  }) {
    return request<{ success: boolean; device: any }>(`/api/v1/circles/${circleId}/devices/${deviceId}/telemetry`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};
