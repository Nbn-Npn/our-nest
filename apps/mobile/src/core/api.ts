import { Platform } from 'react-native';

// Prefer direct Wi-Fi LAN IP so physical devices on the same Wi-Fi communicate directly out of the box,
// with localhost:8080 fallback for ADB reverse tunnel.
export const DEFAULT_API_HOST = Platform.OS === 'android' ? 'http://192.168.110.152:8080' : 'http://localhost:8080';
export const DEFAULT_WS_HOST = Platform.OS === 'android' ? 'ws://192.168.110.152:8080' : 'ws://localhost:8080';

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

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  let url = `${currentApiUrl}${endpoint}`;
  try {
    const res = await fetch(url, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
    });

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
        const res = await fetch(fallbackUrl, {
          ...options,
          headers: {
            'Content-Type': 'application/json',
            ...(options.headers || {}),
          },
        });
        const data = await res.json();
        if (res.ok) {
          // Switch current base url to working fallback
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
  // Auth & Profile
  async loginOrRegister(payload: {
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

  // Circles
  async createCircle(name: string, userId: string, role?: string) {
    return request<{ success: boolean; circle: any }>('/api/v1/circles', {
      method: 'POST',
      body: JSON.stringify({ name, userId, role }),
    });
  },

  async joinCircle(inviteCode: string, userId: string, role?: string) {
    return request<{ success: boolean; circle: any; member: any; message: string }>('/api/v1/circles/join', {
      method: 'POST',
      body: JSON.stringify({ inviteCode, userId, role }),
    });
  },

  async getUserCircles(userId: string) {
    return request<{ success: boolean; circles: any[] }>(`/api/v1/user/${userId}/circles`);
  },

  async getCircleDetails(circleId: string) {
    return request<{ success: boolean; circle: any }>(`/api/v1/circles/${circleId}`);
  },

  async updateGhostMode(circleId: string, userId: string, ghostMode: boolean, ghostDiameterMeters: number = 1000) {
    return request<{ success: boolean; member: any }>(`/api/v1/circles/${circleId}/members/${userId}/ghost-mode`, {
      method: 'PUT',
      body: JSON.stringify({ ghostMode, ghostDiameterMeters }),
    });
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
    type?: 'SAFE' | 'DANGER';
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

  // Chat / Messages
  async getMessages(circleId: string) {
    return request<{ success: boolean; messages: any[] }>(`/api/v1/circles/${circleId}/messages`);
  },

  async sendMessage(circleId: string, payload: { senderId: string; senderName: string; senderRole?: string; text: string }) {
    return request<{ success: boolean; message: any }>(`/api/v1/circles/${circleId}/messages`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // Driving Trips
  async getUserTrips(userId: string) {
    return request<{ success: boolean; trips: any[] }>(`/api/v1/users/${userId}/trips`);
  },

  async recordTrip(circleId: string, payload: any) {
    return request<{ success: boolean; trip: any }>(`/api/v1/circles/${circleId}/trips`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async recordLocationBatch(circleId: string, pings: any[]) {
    return request<{ success: boolean }>(`/api/v1/circles/${circleId}/locations/batch`, {
      method: 'POST',
      body: JSON.stringify({ pings }),
    }).catch(() => ({ success: false }));
  },
};
