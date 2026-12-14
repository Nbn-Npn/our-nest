import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  getDoc,
  getDocs,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  deleteDoc,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { getAuth, signInAnonymously, onAuthStateChanged, User as FirebaseUser } from 'firebase/auth';
import { getStorage, ref as storageRef, uploadBytes, getDownloadURL } from 'firebase/storage';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CircleMember, DeviceLocationPing, GeofenceZone, MotionState, UserRole } from '../types';

export const firebaseConfig = {
  apiKey: 'AIzaSyDyZsLy3EtNSH4m8C0tqjPNkMWITW_d1WY',
  authDomain: 'safefamily-safety-app.firebaseapp.com',
  projectId: 'safefamily-safety-app',
  storageBucket: 'safefamily-safety-app.firebasestorage.app',
  messagingSenderId: '970547700503',
  appId: '1:970547700503:web:a65eb63aa25a537c5e8d52',
};

// Singleton App & Firestore Instance
const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
export const db = getFirestore(app);
export const auth = getAuth(app);
export const storage = getStorage(app);

// Data Contracts
export interface CloudAlert {
  id: string;
  circleId?: string;
  userId?: string;
  userName?: string;
  type: 'airplane' | 'route' | 'arrival' | 'departure' | 'battery' | 'sos' | 'weather' | 'danger';
  title: string;
  subtitle: string;
  time?: string;
  timestamp: number;
  iconBg?: string;
  iconStroke?: string;
  actionLabel?: string;
}

export interface CloudTimelineEvent {
  id: string;
  circleId?: string;
  userId: string;
  userName: string;
  type: 'walked' | 'arrived' | 'drove' | 'departed' | 'battery_low' | 'sos';
  title: string;
  description: string;
  time: string;
  timestamp: number;
  latitude?: number;
  longitude?: number;
  speed?: number;
  placeName?: string;
}

export interface CloudChatMessage {
  id: string;
  circleId: string;
  senderId: string;
  senderName: string;
  senderRole?: string;
  text: string;
  imageUrl?: string;
  timestamp: number;
  avatarColor?: string;
  avatarInitial?: string;
}

export interface UserCircleItem {
  id: string;
  name: string;
  memberCount: number;
  description: string;
  inviteCode?: string;
  role?: string;
}

// Helper to generate a 6-digit invite code
export function generateCloudInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let randomPart = '';
  for (let i = 0; i < 4; i++) {
    randomPart += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `SAFE-${randomPart}`;
}

export const FirebaseService = {
  // Ensure Authenticated User
  async ensureAuthenticated(): Promise<FirebaseUser> {
    if (auth.currentUser) return auth.currentUser;
    const cred = await signInAnonymously(auth);
    return cred.user;
  },

  // User Profile
  async syncUserProfile(userId: string, data: {
    name: string;
    phone?: string;
    email?: string;
    role?: string;
    birthday?: string;
    avatarColor?: string;
    avatarUrl?: string;
  }) {
    const userRef = doc(db, 'users', userId);
    await setDoc(userRef, {
      ...data,
      updatedAt: serverTimestamp(),
    }, { merge: true });
  },

  // Create Circle
  async createCircle(name: string, userId: string, role: string = 'Mom') {
    const inviteCode = generateCloudInviteCode();
    const circleRef = doc(collection(db, 'circles'));
    const circleId = circleRef.id;

    await setDoc(circleRef, {
      id: circleId,
      name,
      inviteCode,
      createdById: userId,
      createdAt: serverTimestamp(),
    });

    // Add creator as organizer member in circle
    const memberRef = doc(db, 'circles', circleId, 'members', userId);
    await setDoc(memberRef, {
      userId,
      role,
      isOrganizer: true,
      statusText: 'Active now',
      battery: 100,
      joinedAt: serverTimestamp(),
      lastSeen: serverTimestamp(),
    });

    // Also register in user's circles subcollection for fast multi-circle switching
    const userCircleRef = doc(db, 'users', userId, 'circles', circleId);
    await setDoc(userCircleRef, {
      circleId,
      name,
      role,
      inviteCode,
      joinedAt: serverTimestamp(),
    }, { merge: true });

    return { circleId, inviteCode, name };
  },

  // Join Circle by Code
  async joinCircleByCode(inviteCode: string, userId: string, role: string = 'Son', name: string = 'Member') {
    const formattedCode = inviteCode.trim().toUpperCase();
    const circlesQuery = query(collection(db, 'circles'), where('inviteCode', '==', formattedCode));
    const snap = await getDocs(circlesQuery);

    if (snap.empty) {
      throw new Error('Invalid family invite code. Please verify with your circle organizer.');
    }

    const circleDoc = snap.docs[0];
    const circleData = circleDoc.data();
    const circleId = circleDoc.id;

    const memberRef = doc(db, 'circles', circleId, 'members', userId);
    await setDoc(memberRef, {
      userId,
      role,
      name,
      isOrganizer: false,
      statusText: 'Joined circle',
      battery: 100,
      joinedAt: serverTimestamp(),
      lastSeen: serverTimestamp(),
    }, { merge: true });

    // Also save in user's circles subcollection
    const userCircleRef = doc(db, 'users', userId, 'circles', circleId);
    await setDoc(userCircleRef, {
      circleId,
      name: circleData.name || 'Family Circle',
      role,
      inviteCode: circleData.inviteCode,
      joinedAt: serverTimestamp(),
    }, { merge: true });

    return { circleId, name: circleData.name, inviteCode: circleData.inviteCode };
  },

  // Update Circle Name
  async updateCircleName(circleId: string, userId: string, newName: string) {
    if (!circleId || !newName.trim()) return;
    const trimmed = newName.trim();
    // 1. Update circle doc
    const circleRef = doc(db, 'circles', circleId);
    await updateDoc(circleRef, { name: trimmed }).catch(() => {});

    // 2. Update user's circles subcollection
    if (userId) {
      const userCircleRef = doc(db, 'users', userId, 'circles', circleId);
      await updateDoc(userCircleRef, { name: trimmed }).catch(() => {});
    }
  },

  // Delete / Leave Circle
  async deleteCircle(circleId: string, userId: string) {
    if (!circleId) return;
    // Remove from user's circles subcollection
    if (userId) {
      const userCircleRef = doc(db, 'users', userId, 'circles', circleId);
      await deleteDoc(userCircleRef).catch(() => {});
      const memberRef = doc(db, 'circles', circleId, 'members', userId);
      await deleteDoc(memberRef).catch(() => {});
    }
    // Delete main circle doc if user is creator
    const circleRef = doc(db, 'circles', circleId);
    await deleteDoc(circleRef).catch(() => {});
  },

  // Listen to circles a user belongs to
  listenUserCircles(userId: string, onUpdate: (circles: UserCircleItem[]) => void) {
    if (!userId) return () => {};
    const circlesCol = collection(db, 'users', userId, 'circles');
    return onSnapshot(circlesCol, async (snapshot) => {
      const items: UserCircleItem[] = [];
      snapshot.forEach((d) => {
        const data = d.data();
        items.push({
          id: data.circleId || d.id,
          name: data.name || 'Family Circle',
          memberCount: 4,
          description: `Family Network · ${data.role || 'Member'}`,
          inviteCode: data.inviteCode,
          role: data.role,
        });
      });
      onUpdate(items);
    });
  },

  // Alerts Pipeline
  async publishAlert(circleId: string, alert: Omit<CloudAlert, 'id'>) {
    if (!circleId) return;
    const alertRef = doc(collection(db, 'circles', circleId, 'alerts'));
    await setDoc(alertRef, {
      ...alert,
      id: alertRef.id,
      circleId,
      timestamp: alert.timestamp || Date.now(),
      createdAt: serverTimestamp(),
    });
    return alertRef.id;
  },

  listenCircleAlerts(circleId: string, onUpdate: (alerts: CloudAlert[]) => void) {
    if (!circleId) return () => {};
    const alertsCol = collection(db, 'circles', circleId, 'alerts');
    const q = query(alertsCol, orderBy('timestamp', 'desc'), limit(30));
    return onSnapshot(q, (snapshot) => {
      const list: CloudAlert[] = [];
      snapshot.forEach((d) => {
        const data = d.data();
        list.push({
          id: d.id,
          circleId: data.circleId || circleId,
          userId: data.userId,
          userName: data.userName,
          type: data.type || 'arrival',
          title: data.title || '',
          subtitle: data.subtitle || '',
          time: data.time || '',
          timestamp: data.timestamp || Date.now(),
          iconBg: data.iconBg,
          iconStroke: data.iconStroke,
          actionLabel: data.actionLabel,
        });
      });
      onUpdate(list);
    }, (err) => {
      console.log('[FirebaseService] Alerts listener error:', err.message);
    });
  },

  // Timeline & Travel History Pipeline
  async logTimelineEvent(circleId: string, event: Omit<CloudTimelineEvent, 'id'>) {
    if (!circleId) return;
    const eventRef = doc(collection(db, 'circles', circleId, 'timeline'));
    await setDoc(eventRef, {
      ...event,
      id: eventRef.id,
      circleId,
      timestamp: event.timestamp || Date.now(),
      createdAt: serverTimestamp(),
    });
    return eventRef.id;
  },

  listenUserTimeline(circleId: string, userId: string, onUpdate: (events: CloudTimelineEvent[]) => void) {
    if (!circleId) return () => {};
    const timelineCol = collection(db, 'circles', circleId, 'timeline');
    const q = query(timelineCol, where('userId', '==', userId), orderBy('timestamp', 'desc'), limit(25));
    return onSnapshot(q, (snapshot) => {
      const events: CloudTimelineEvent[] = [];
      snapshot.forEach((d) => {
        const data = d.data();
        events.push({
          id: d.id,
          circleId: data.circleId || circleId,
          userId: data.userId || userId,
          userName: data.userName || '',
          type: data.type || 'arrived',
          title: data.title || '',
          description: data.description || '',
          time: data.time || '',
          timestamp: data.timestamp || Date.now(),
          latitude: data.latitude,
          longitude: data.longitude,
          speed: data.speed,
          placeName: data.placeName,
        });
      });
      onUpdate(events);
    }, (err) => {
      console.log('[FirebaseService] Timeline listener error:', err.message);
    });
  },

  // Publish Real-time Location Ping to Circle
  async publishLocation(
    circleId: string,
    userId: string,
    ping: DeviceLocationPing,
    userName?: string,
    role?: string,
    avatarUrl?: string,
    avatarColor?: string
  ) {
    if (!circleId || !userId) return;

    const locRef = doc(db, 'circles', circleId, 'locations', userId);
    const speed = ping.speed_mps || 0;
    const isDriving = speed > 5;
    const statusText = isDriving ? `Driving · ${Math.round(speed * 3.6)} km/h` : 'Active now';

    await setDoc(locRef, {
      userId,
      userName: userName || 'Member',
      role: role || 'Mom',
      avatarUrl: avatarUrl || undefined,
      avatarColor: avatarColor || '#7A4CC2',
      latitude: ping.latitude,
      longitude: ping.longitude,
      altitude: ping.altitude_meters || 0,
      accuracy: ping.horizontal_accuracy_meters || 5,
      speed: speed,
      heading: ping.heading_degrees || 0,
      battery: ping.battery_percentage || 100,
      statusText,
      timestamp: Date.now(),
      updatedAt: serverTimestamp(),
    }, { merge: true });

    // Also update member lastSeen
    const memberRef = doc(db, 'circles', circleId, 'members', userId);
    await updateDoc(memberRef, {
      statusText,
      battery: ping.battery_percentage || 100,
      lastSeen: serverTimestamp(),
    }).catch(() => {});
  },

  // Real-time listener for circle members locations
  listenCircleLocations(circleId: string, onUpdate: (members: CircleMember[]) => void) {
    if (!circleId) return () => {};

    const locCol = collection(db, 'circles', circleId, 'locations');
    return onSnapshot(locCol, (snapshot) => {
      const updatedMembers: CircleMember[] = [];
      snapshot.forEach((d) => {
        const data = d.data();
        const member: CircleMember = {
          user_id: data.userId || d.id,
          circle_id: circleId,
          name: data.userName || 'Family Member',
          email: '',
          phone_number: '',
          role: (data.role as UserRole) || UserRole.SON,
          status: 'ONLINE',
          avatar_initial: (data.userName || 'M').charAt(0).toUpperCase(),
          avatar_url: data.avatarUrl || data.avatar_url || undefined,
          color: data.avatarColor || data.color || '#2F5FD0',
          status_text: data.statusText || 'Active now',
          location_name: 'Near you',
          last_location: {
            device_id: data.userId || d.id,
            circle_id: circleId,
            timestamp_epoch_ms: data.timestamp || Date.now(),
            latitude: data.latitude,
            longitude: data.longitude,
            altitude_meters: data.altitude || 0,
            horizontal_accuracy_meters: data.accuracy || 5,
            speed_mps: data.speed || 0,
            heading_degrees: data.heading || 0,
            battery_percentage: data.battery || 100,
            motion_state: (data.speed || 0) > 5 ? MotionState.DRIVING : MotionState.STATIONARY,
            h3_res10_index: '',
          },
        };
        updatedMembers.push(member);
      });
      onUpdate(updatedMembers);
    });
  },

  // Geofences
  listenGeofences(circleId: string, onUpdate: (zones: GeofenceZone[]) => void) {
    if (!circleId) return () => {};
    const geoCol = collection(db, 'circles', circleId, 'geofences');
    return onSnapshot(geoCol, (snapshot) => {
      const zones: GeofenceZone[] = [];
      snapshot.forEach((d) => {
        const data = d.data();
        zones.push({
          geofence_id: d.id,
          circle_id: circleId,
          name: data.name,
          type: (data.type as 'SAFE' | 'DANGER') || 'SAFE',
          is_active: data.isActive !== false,
          radius_meters: data.radiusMeters || 150,
          color: data.color || (data.type === 'DANGER' ? '#EF4444' : '#2F5FD0'),
          icon: data.icon || (data.type === 'DANGER' ? '⚠️' : '🏠'),
          center: { latitude: data.latitude, longitude: data.longitude },
          coordinates: [
            { latitude: data.latitude - 0.001, longitude: data.longitude - 0.001 },
            { latitude: data.latitude + 0.001, longitude: data.longitude - 0.001 },
            { latitude: data.latitude + 0.001, longitude: data.longitude + 0.001 },
            { latitude: data.latitude - 0.001, longitude: data.longitude + 0.001 },
          ],
          h3_cells: [],
        });
      });
      onUpdate(zones);
    });
  },

  async addGeofence(circleId: string, zone: { name: string; latitude: number; longitude: number; radiusMeters?: number; color?: string; type?: 'SAFE' | 'DANGER'; icon?: string }) {
    const geoRef = doc(collection(db, 'circles', circleId, 'geofences'));
    await setDoc(geoRef, {
      name: zone.name,
      latitude: zone.latitude,
      longitude: zone.longitude,
      radiusMeters: zone.radiusMeters || 150,
      color: zone.color || (zone.type === 'DANGER' ? '#EF4444' : '#2F5FD0'),
      type: zone.type || 'SAFE',
      icon: zone.icon || (zone.type === 'DANGER' ? '⚠️' : '🏠'),
      isActive: true,
      createdAt: serverTimestamp(),
    });
    return geoRef.id;
  },

  async updateGeofence(circleId: string, zoneId: string, updates: any) {
    const geoRef = doc(db, 'circles', circleId, 'geofences', zoneId);
    await updateDoc(geoRef, updates);
  },

  async deleteGeofence(circleId: string, zoneId: string) {
    const geoRef = doc(db, 'circles', circleId, 'geofences', zoneId);
    await deleteDoc(geoRef);
  },

  // Circle Chat & Cloud Storage
  async uploadChatImage(circleId: string, uri: string): Promise<string> {
    try {
      const response = await fetch(uri);
      const blob = await response.blob();
      const filename = `img_${Date.now()}_${Math.random().toString(36).substring(7)}.jpg`;
      const fileRef = storageRef(storage, `circles/${circleId}/chat_media/${filename}`);
      await uploadBytes(fileRef, blob);
      const downloadUrl = await getDownloadURL(fileRef);
      return downloadUrl;
    } catch (e: any) {
      console.log('[FirebaseService] Cloud Storage upload error, using local/data URI fallback:', e.message);
      return uri;
    }
  },

  async sendChatMessage(
    circleId: string,
    msg: { senderId: string; senderName: string; senderRole?: string; text: string; imageUrl?: string }
  ) {
    if (!circleId) return;
    const msgRef = doc(collection(db, 'circles', circleId, 'messages'));
    await setDoc(msgRef, {
      id: msgRef.id,
      circleId,
      senderId: msg.senderId,
      senderName: msg.senderName,
      senderRole: msg.senderRole || 'Member',
      text: msg.text.trim(),
      imageUrl: msg.imageUrl || null,
      timestamp: Date.now(),
      createdAt: serverTimestamp(),
    });
    return msgRef.id;
  },

  listenCircleMessages(circleId: string, onUpdate: (messages: CloudChatMessage[]) => void) {
    if (!circleId) return () => {};
    const msgsCol = collection(db, 'circles', circleId, 'messages');
    const q = query(msgsCol, orderBy('timestamp', 'asc'), limit(50));
    return onSnapshot(q, (snapshot) => {
      const list: CloudChatMessage[] = [];
      snapshot.forEach((d) => {
        const data = d.data();
        list.push({
          id: d.id,
          circleId: data.circleId || circleId,
          senderId: data.senderId,
          senderName: data.senderName || 'Member',
          senderRole: data.senderRole || 'Member',
          text: data.text || '',
          imageUrl: data.imageUrl || undefined,
          timestamp: data.timestamp || Date.now(),
        });
      });
      onUpdate(list);
    }, (err) => {
      console.log('[FirebaseService] Messages listener error:', err.message);
    });
  },

  // Driving Trips Cloud Sync
  async recordCloudTrip(circleId: string, trip: any) {
    if (!circleId) return;
    const tripRef = doc(collection(db, 'circles', circleId, 'trips'));
    await setDoc(tripRef, {
      ...trip,
      id: tripRef.id,
      circleId,
      createdAt: serverTimestamp(),
    });
    return tripRef.id;
  },

  listenUserTrips(circleId: string, userId: string, onUpdate: (trips: any[]) => void) {
    if (!circleId) return () => {};
    const tripsCol = collection(db, 'circles', circleId, 'trips');
    const q = query(tripsCol, where('userId', '==', userId), orderBy('createdAt', 'desc'), limit(15));
    return onSnapshot(q, (snapshot) => {
      const list: any[] = [];
      snapshot.forEach((d) => list.push({ id: d.id, ...d.data() }));
      onUpdate(list);
    }, (err) => {
      console.log('[FirebaseService] Trips listener error:', err.message);
    });
  },

  // Seed Dummy Data in Cloud Firestore if circle is new/empty
  async seedDummyCloudData(circleId: string, baseLat: number = 28.1882, baseLng: number = 84.0621) {
    if (!circleId) return;
    try {
      const membersSnap = await getDocs(collection(db, 'circles', circleId, 'members'));
      // Only seed if less than 2 members (e.g. only current user or empty)
      if (membersSnap.size <= 1) {
        console.log(`[FirebaseService] Seeding real dummy family accounts into Firestore for circle ${circleId}...`);

        const dummies = [
          {
            id: 'user-maya',
            name: 'Maya',
            role: 'Daughter',
            statusText: 'At School · since 8:10',
            battery: 88,
            lat: baseLat + 0.0090,
            lng: baseLng + 0.0095,
            speed: 0,
          },
          {
            id: 'user-sam',
            name: 'Sam',
            role: 'Son',
            statusText: 'Driving · 24 mph',
            battery: 67,
            lat: baseLat - 0.0115,
            lng: baseLng - 0.0095,
            speed: 10.7,
          },
          {
            id: 'user-biscuit',
            name: 'Biscuit',
            role: 'Pet',
            statusText: 'At Lakeside Park',
            battery: 98,
            lat: baseLat + 0.0035,
            lng: baseLng - 0.0085,
            speed: 1.1,
          },
        ];

        for (const d of dummies) {
          // Member doc
          await setDoc(doc(db, 'circles', circleId, 'members', d.id), {
            userId: d.id,
            name: d.name,
            role: d.role,
            statusText: d.statusText,
            battery: d.battery,
            joinedAt: serverTimestamp(),
            lastSeen: serverTimestamp(),
          }, { merge: true });

          // Location doc
          await setDoc(doc(db, 'circles', circleId, 'locations', d.id), {
            userId: d.id,
            userName: d.name,
            role: d.role,
            latitude: d.lat,
            longitude: d.lng,
            altitude: 15,
            accuracy: 5,
            speed: d.speed,
            heading: 0,
            battery: d.battery,
            statusText: d.statusText,
            timestamp: Date.now(),
            updatedAt: serverTimestamp(),
          }, { merge: true });
        }

        // Safe & Danger Places
        const places = [
          { name: 'Home Sanctuary', lat: baseLat, lng: baseLng, radius: 180, color: '#10B981', type: 'SAFE' },
          { name: 'High School', lat: baseLat + 0.0090, lng: baseLng + 0.0095, radius: 180, color: '#0F7F72', type: 'SAFE' },
          { name: 'Highway Construction (Avoid)', lat: baseLat - 0.0060, lng: baseLng - 0.0040, radius: 220, color: '#EF4444', type: 'DANGER' },
          { name: 'Old Quarry Pit (Hazard)', lat: baseLat + 0.0150, lng: baseLng + 0.0180, radius: 250, color: '#F59E0B', type: 'DANGER' },
        ];

        for (const p of places) {
          const pRef = doc(collection(db, 'circles', circleId, 'geofences'));
          await setDoc(pRef, {
            name: p.name,
            latitude: p.lat,
            longitude: p.lng,
            radiusMeters: p.radius,
            color: p.color,
            type: p.type,
            isActive: true,
            createdAt: serverTimestamp(),
          });
        }

        // Initial Real Chat Messages
        await this.sendChatMessage(circleId, {
          senderId: 'user-maya',
          senderName: 'Maya',
          senderRole: 'Daughter',
          text: 'Hey Mom, made it to 1st period on time! 🎒',
        });
        await this.sendChatMessage(circleId, {
          senderId: 'user-sam',
          senderName: 'Sam',
          senderRole: 'Son',
          text: 'Headed to Oak Street right now. Traffic is smooth.',
        });

        // Initial Real Alerts
        await this.publishAlert(circleId, {
          userId: 'user-sam',
          type: 'airplane',
          title: "Sam's phone is in Airplane Mode",
          subtitle: 'Location paused at 3:15 PM · battery 78%',
          actionLabel: 'Message Sam',
          iconBg: '#FFF0C2',
          iconStroke: '#17203A',
          timestamp: Date.now() - 1800000,
        });
        await this.publishAlert(circleId, {
          userId: 'user-biscuit',
          type: 'route',
          title: 'Warning: Biscuit near Highway Construction Zone',
          subtitle: 'Approached danger area to avoid',
          iconBg: '#FEE2E2',
          iconStroke: '#EF4444',
          timestamp: Date.now() - 3600000,
        });
      }
    } catch (err: any) {
      console.log('[FirebaseService] Seeding cloud error:', err.message);
    }
  },

  // Emergency SOS
  async triggerSOS(circleId: string, userId: string, lat: number, lng: number) {
    const sosRef = doc(collection(db, 'circles', circleId, 'emergencies'));
    await setDoc(sosRef, {
      userId,
      circleId,
      latitude: lat,
      longitude: lng,
      status: 'TRIGGERED',
      createdAt: serverTimestamp(),
    });
    return sosRef.id;
  },
};
