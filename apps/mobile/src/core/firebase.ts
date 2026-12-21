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
  arrayUnion,
} from 'firebase/firestore';
import { getAuth, signInAnonymously, User as FirebaseUser } from 'firebase/auth';
import { getStorage, ref as storageRef, uploadBytes, getDownloadURL } from 'firebase/storage';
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

// Remove undefined keys so Firestore SDK never crashes on setDoc/updateDoc
function stripUndefined<T extends Record<string, any>>(obj: T): Partial<T> {
  const out: Record<string, any> = {};
  Object.keys(obj).forEach((k) => {
    if (obj[k] !== undefined) {
      out[k] = obj[k];
    }
  });
  return out as Partial<T>;
}

// Data Contracts
export interface CloudAlert {
  id: string;
  circleId?: string;
  userId?: string;
  userName?: string;
  type: 'airplane' | 'route' | 'arrival' | 'departure' | 'battery' | 'sos' | 'weather' | 'danger' | 'driving';
  title: string;
  subtitle: string;
  time?: string;
  timestamp: number;
  iconBg?: string;
  iconStroke?: string;
  actionLabel?: string;
  dismissed?: boolean;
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
  threadId?: string;
  recipientId?: string;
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

// Helper to generate a friendly invite code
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
    initial?: string;
  }) {
    if (!userId) return;
    const userRef = doc(db, 'users', userId);
    const payload = stripUndefined({
      id: userId,
      name: data.name || 'Member',
      phone: data.phone || undefined,
      email: data.email && data.email.includes('@') ? data.email : undefined,
      role: data.role,
      birthday: data.birthday,
      avatarColor: data.avatarColor,
      avatarUrl: data.avatarUrl,
      initial: data.initial || (data.name ? data.name.trim().charAt(0).toUpperCase() : undefined),
      updatedAt: serverTimestamp(),
    });
    await setDoc(userRef, payload, { merge: true });
  },

  // Create Circle + exact-lookup invite code doc
  async createCircle(name: string, userId: string, role: string = 'Mom', explicitInviteCode?: string) {
    const inviteCode = (explicitInviteCode || generateCloudInviteCode()).trim().toUpperCase();
    const circleRef = doc(collection(db, 'circles'));
    const circleId = circleRef.id;

    await setDoc(circleRef, {
      id: circleId,
      name,
      inviteCode,
      createdById: userId,
      memberIds: [userId],
      organizerIds: [userId],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Add creator as organizer member in circle
    const memberRef = doc(db, 'circles', circleId, 'members', userId);
    await setDoc(memberRef, {
      id: userId,
      circleId,
      userId,
      role,
      isOrganizer: true,
      statusText: 'Active now',
      batteryPct: 100,
      createdAt: serverTimestamp(),
      joinedAt: serverTimestamp(),
      lastSeen: serverTimestamp(),
    });

    // Publish exact-lookup invite code document (no list queries needed by joiners)
    const codeRef = doc(db, 'inviteCodes', inviteCode);
    await setDoc(codeRef, {
      circleId,
      name,
      inviteCode,
      createdById: userId,
      createdAt: serverTimestamp(),
    }).catch(() => {});

    // Also register in user's circles subcollection for fast multi-circle switching
    const userCircleRef = doc(db, 'users', userId, 'circles', circleId);
    await setDoc(userCircleRef, {
      id: circleId,
      circleId,
      name,
      role,
      inviteCode,
      joinedAt: serverTimestamp(),
    }, { merge: true });

    return { circleId, inviteCode, name };
  },

  // Join Circle by exact Invite Code lookup
  async joinCircleByCode(inviteCode: string, userId: string, role: string = 'Son', name: string = 'Member') {
    const formattedCode = inviteCode.trim().toUpperCase();
    let circleId = '';
    let circleName = 'Family Circle';

    // 1. Exact lookup on /inviteCodes/{code} (works under strict rules)
    const codeSnap = await getDoc(doc(db, 'inviteCodes', formattedCode)).catch(() => null);
    if (codeSnap && codeSnap.exists()) {
      const codeData = codeSnap.data();
      circleId = codeData.circleId;
      circleName = codeData.name || circleName;
    } else {
      // 2. Fallback query on /circles if user is already a member or rules permit
      const circlesQuery = query(collection(db, 'circles'), where('inviteCode', '==', formattedCode));
      const snap = await getDocs(circlesQuery).catch(() => null);
      if (!snap || snap.empty) {
        throw new Error('Invalid family invite code. Please verify with your circle organizer.');
      }
      const circleDoc = snap.docs[0];
      circleId = circleDoc.id;
      circleName = circleDoc.data().name || circleName;
    }

    // Create member document first so existsAfter(...) passes on circle memberIds update
    const memberRef = doc(db, 'circles', circleId, 'members', userId);
    await setDoc(memberRef, {
      id: userId,
      circleId,
      userId,
      role,
      name,
      isOrganizer: false,
      statusText: 'Joined circle',
      batteryPct: 100,
      joinedAt: serverTimestamp(),
      lastSeen: serverTimestamp(),
    }, { merge: true });

    // Append self to parent circle's memberIds
    const circleRef = doc(db, 'circles', circleId);
    await updateDoc(circleRef, {
      memberIds: arrayUnion(userId),
      updatedAt: serverTimestamp(),
    }).catch(() => {});

    // Save in user's circles subcollection
    const userCircleRef = doc(db, 'users', userId, 'circles', circleId);
    await setDoc(userCircleRef, {
      id: circleId,
      circleId,
      name: circleName,
      role,
      inviteCode: formattedCode,
      joinedAt: serverTimestamp(),
    }, { merge: true });

    return { circleId, name: circleName, inviteCode: formattedCode };
  },

  // Update Circle Name
  async updateCircleName(circleId: string, userId: string, newName: string) {
    if (!circleId || !newName.trim()) return;
    const trimmed = newName.trim();
    const circleRef = doc(db, 'circles', circleId);
    await updateDoc(circleRef, { name: trimmed, updatedAt: serverTimestamp() }).catch(() => {});

    if (userId) {
      const userCircleRef = doc(db, 'users', userId, 'circles', circleId);
      await updateDoc(userCircleRef, { name: trimmed }).catch(() => {});
    }
  },

  // Delete / Leave Circle
  async deleteCircle(circleId: string, userId: string) {
    if (!circleId) return;
    if (userId) {
      const userCircleRef = doc(db, 'users', userId, 'circles', circleId);
      await deleteDoc(userCircleRef).catch(() => {});
      const memberRef = doc(db, 'circles', circleId, 'members', userId);
      await deleteDoc(memberRef).catch(() => {});
    }
    const circleRef = doc(db, 'circles', circleId);
    await deleteDoc(circleRef).catch(() => {});
  },

  // Update Member Ghost Mode
  async updateMemberGhostMode(
    circleId: string,
    userId: string,
    ghostMode: boolean,
    ghostDiameterMeters: number = 1000
  ) {
    if (!circleId || !userId) return;
    const memberRef = doc(db, 'circles', circleId, 'members', userId);
    await updateDoc(memberRef, {
      ghostMode: Boolean(ghostMode),
      ghostDiameterMeters: Math.max(0, Math.min(50000, Math.round(ghostDiameterMeters))),
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  },

  // Listen to circles a user belongs to (computes real member count when accessible)
  listenUserCircles(userId: string, onUpdate: (circles: UserCircleItem[]) => void) {
    if (!userId) return () => {};
    const circlesCol = collection(db, 'users', userId, 'circles');
    return onSnapshot(circlesCol, async (snapshot) => {
      const items: UserCircleItem[] = await Promise.all(
        snapshot.docs.map(async (d) => {
          const data = d.data();
          const cId = data.circleId || d.id;
          let memberCount = 1;
          try {
            const membersSnap = await getDocs(collection(db, 'circles', cId, 'members'));
            if (membersSnap.size > 0) memberCount = membersSnap.size;
          } catch {}
          return {
            id: cId,
            name: data.name || 'Family Circle',
            memberCount,
            description: `Family Network · ${data.role || 'Member'}`,
            inviteCode: data.inviteCode,
            role: data.role,
          };
        })
      );
      onUpdate(items);
    }, (err) => {
      console.log('[FirebaseService] User circles listener error:', err.message);
    });
  },

  // Alerts Pipeline
  async publishAlert(circleId: string, alert: Omit<CloudAlert, 'id'>) {
    if (!circleId) return;
    const alertRef = doc(collection(db, 'circles', circleId, 'alerts'));
    const payload = stripUndefined({
      ...alert,
      id: alertRef.id,
      circleId,
      timestamp: alert.timestamp || Date.now(),
      dismissed: false,
      createdAt: serverTimestamp(),
    });
    await setDoc(alertRef, payload);
    return alertRef.id;
  },

  async deleteAlert(circleId: string, alertId: string) {
    if (!circleId || !alertId) return;
    const alertRef = doc(db, 'circles', circleId, 'alerts', alertId);
    await updateDoc(alertRef, { dismissed: true, updatedAt: serverTimestamp() }).catch(async () => {
      await deleteDoc(alertRef).catch(() => {});
    });
  },

  listenCircleAlerts(circleId: string, onUpdate: (alerts: CloudAlert[]) => void) {
    if (!circleId) return () => {};
    const alertsCol = collection(db, 'circles', circleId, 'alerts');
    const q = query(alertsCol, orderBy('timestamp', 'desc'), limit(40));
    return onSnapshot(q, (snapshot) => {
      const list: CloudAlert[] = [];
      snapshot.forEach((d) => {
        const data = d.data();
        if (data.dismissed === true) return;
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
          dismissed: Boolean(data.dismissed),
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
    const payload = stripUndefined({
      ...event,
      id: eventRef.id,
      circleId,
      timestamp: event.timestamp || Date.now(),
      createdAt: serverTimestamp(),
    });
    await setDoc(eventRef, payload);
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
    avatarColor?: string,
    ghostOptions?: { isGhost?: boolean; ghostRadiusMeters?: number }
  ) {
    if (!circleId || !userId) return;

    const locRef = doc(db, 'circles', circleId, 'locations', userId);
    const speed = Math.max(0, ping.speed_mps || 0);
    const isDriving = speed > 5;
    const statusText = isDriving ? `Driving · ${Math.round(speed * 3.6)} km/h` : 'Active now';
    const batteryPct = Math.max(0, Math.min(100, Math.round(ping.battery_percentage ?? 100)));

    const payload = stripUndefined({
      id: userId,
      device_id: userId,
      circleId,
      userId,
      userName: userName || 'Member',
      role: role || 'Mom',
      avatarUrl: avatarUrl || null,
      avatarColor: avatarColor || '#7A4CC2',
      latitude: ping.latitude,
      longitude: ping.longitude,
      altitude: ping.altitude_meters || 0,
      accuracy: Math.max(0, ping.horizontal_accuracy_meters || 5),
      speed,
      heading: Math.max(0, Math.min(360, ping.heading_degrees || 0)),
      battery: batteryPct,
      batteryPct,
      statusText,
      isGhost: Boolean(ghostOptions?.isGhost),
      ghostRadiusMeters: ghostOptions?.isGhost ? Math.max(0, Math.min(50000, ghostOptions.ghostRadiusMeters || 1000)) : 0,
      timestamp: Date.now(),
      updatedAt: serverTimestamp(),
    });

    await setDoc(locRef, payload, { merge: true });

    const memberRef = doc(db, 'circles', circleId, 'members', userId);
    await updateDoc(memberRef, {
      statusText,
      batteryPct,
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
          device_id: data.device_id || data.userId || d.id,
          circle_id: circleId,
          name: data.userName || 'Family Member',
          email: '',
          phone_number: '',
          role: (data.role as UserRole) || UserRole.SON,
          status: 'ONLINE',
          avatar_initial: (data.userName || 'M').charAt(0).toUpperCase(),
          avatar_url: data.avatarUrl || data.avatar_url || undefined,
          color: data.avatarColor || data.color || '#2F5FD0',
          status_text: data.isGhost ? 'Ghost Mode · Approximate area' : (data.statusText || 'Active now'),
          location_name: data.isGhost ? 'Approximate Area' : 'Near you',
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
            battery_percentage: data.batteryPct ?? data.battery ?? 100,
            motion_state: (data.speed || 0) > 5 ? MotionState.DRIVING : MotionState.STATIONARY,
            h3_res10_index: '',
          },
        };
        updatedMembers.push(member);
      });
      onUpdate(updatedMembers);
    }, (err) => {
      console.log('[FirebaseService] Locations listener error:', err.message);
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
          type: (data.type as 'SAFE' | 'DANGER' | 'CUSTOM') || 'SAFE',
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
    }, (err) => {
      console.log('[FirebaseService] Geofences listener error:', err.message);
    });
  },

  async addGeofence(circleId: string, zone: {
    name: string;
    latitude: number;
    longitude: number;
    radiusMeters?: number;
    color?: string;
    type?: 'SAFE' | 'DANGER' | 'CUSTOM';
    icon?: string;
  }) {
    const geoRef = doc(collection(db, 'circles', circleId, 'geofences'));
    await setDoc(geoRef, {
      id: geoRef.id,
      circleId,
      name: zone.name,
      latitude: zone.latitude,
      longitude: zone.longitude,
      radiusMeters: zone.radiusMeters || 150,
      color: zone.color || (zone.type === 'DANGER' ? '#EF4444' : '#2F5FD0'),
      type: zone.type || 'SAFE',
      icon: zone.icon || (zone.type === 'DANGER' ? '⚠️' : '🏠'),
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return geoRef.id;
  },

  async updateGeofence(circleId: string, zoneId: string, updates: any) {
    const geoRef = doc(db, 'circles', circleId, 'geofences', zoneId);
    await updateDoc(geoRef, stripUndefined({ ...updates, updatedAt: serverTimestamp() }));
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
      return await getDownloadURL(fileRef);
    } catch (e: any) {
      console.log('[FirebaseService] Cloud Storage upload error, using local/data URI fallback:', e.message);
      return uri;
    }
  },

  async sendChatMessage(
    circleId: string,
    msg: {
      senderId: string;
      senderName: string;
      senderRole?: string;
      text: string;
      imageUrl?: string;
      threadId?: string;
      recipientId?: string;
      avatarColor?: string;
      avatarInitial?: string;
    }
  ) {
    if (!circleId) return;
    const msgRef = doc(collection(db, 'circles', circleId, 'messages'));
    const payload = stripUndefined({
      id: msgRef.id,
      circleId,
      senderId: msg.senderId,
      senderName: msg.senderName,
      senderRole: msg.senderRole || 'Member',
      threadId: msg.threadId || 'group',
      recipientId: msg.recipientId || null,
      avatarColor: msg.avatarColor,
      avatarInitial: msg.avatarInitial,
      text: msg.text.trim(),
      imageUrl: msg.imageUrl || null,
      timestamp: Date.now(),
      createdAt: serverTimestamp(),
    });
    await setDoc(msgRef, payload);
    return msgRef.id;
  },

  listenCircleMessages(circleId: string, onUpdate: (messages: CloudChatMessage[]) => void) {
    if (!circleId) return () => {};
    const msgsCol = collection(db, 'circles', circleId, 'messages');
    const q = query(msgsCol, orderBy('timestamp', 'asc'), limit(100));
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
          threadId: data.threadId || 'group',
          recipientId: data.recipientId || undefined,
          avatarColor: data.avatarColor,
          avatarInitial: data.avatarInitial,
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
    const allowedTrip = stripUndefined({
      id: tripRef.id,
      circleId,
      userId: trip.userId,
      title: trip.title,
      startTime: trip.startTime,
      endTime: trip.endTime,
      durationMin: trip.durationMin,
      distanceKm: trip.distanceKm,
      topSpeedKmh: trip.topSpeedKmh,
      avgSpeedKmh: trip.avgSpeedKmh,
      hardBraking: trip.hardBraking,
      rapidAccel: trip.rapidAccel,
      phoneUsageMin: trip.phoneUsageMin,
      safetyScore: trip.safetyScore,
      createdAt: serverTimestamp(),
    });
    await setDoc(tripRef, allowedTrip);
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

  // Family Hub Cloud Sync (/circles/{circleId}/hub/state)
  async saveHubData(circleId: string, hub: any, updatedBy?: string) {
    if (!circleId || !hub) return;
    const hubRef = doc(db, 'circles', circleId, 'hub', 'state');
    const payload = stripUndefined({
      lists: hub.lists || [],
      calendar: hub.calendar || [],
      budget: hub.budget || { monthlyLimit: 2500, transactions: [] },
      documents: hub.documents || [],
      documentFolders: hub.documentFolders || [],
      specialDays: hub.specialDays || [],
      meals: hub.meals || {},
      timetable: hub.timetable || [],
      recipes: hub.recipes || [],
      gallery: hub.gallery || [],
      galleryAlbums: hub.galleryAlbums || [],
      notes: hub.notes || [],
      tasks: hub.tasks || [],
      kidAppControls: hub.kidAppControls || [],
      iceCards: hub.iceCards || [],
      updatedBy: updatedBy || auth.currentUser?.uid,
      updatedAt: serverTimestamp(),
    });
    await setDoc(hubRef, payload, { merge: true }).catch(() => {});
  },

  listenHubData(circleId: string, onUpdate: (hub: any) => void) {
    if (!circleId) return () => {};
    const hubRef = doc(db, 'circles', circleId, 'hub', 'state');
    return onSnapshot(hubRef, (snap) => {
      if (snap.exists()) {
        onUpdate(snap.data());
      }
    }, (err) => {
      console.log('[FirebaseService] Hub listener error:', err.message);
    });
  },

  // Paired Devices Cloud Sync (/circles/{circleId}/devices/{deviceId})
  async saveDevice(circleId: string, device: {
    id: string;
    name: string;
    type: 'WATCH' | 'TAG' | 'OBD' | 'TRACKER';
    assignedTo: string;
    battery: number;
    status: 'ONLINE' | 'STANDBY';
    lastSync: string;
  }) {
    if (!circleId || !device.id) return;
    const devRef = doc(db, 'circles', circleId, 'devices', device.id);
    await setDoc(devRef, {
      id: device.id,
      circleId,
      name: device.name,
      type: device.type,
      assignedTo: device.assignedTo,
      battery: Math.max(0, Math.min(100, Math.round(device.battery))),
      status: device.status,
      lastSync: device.lastSync,
      updatedAt: serverTimestamp(),
    }, { merge: true }).catch(() => {});
  },

  async deleteDevice(circleId: string, deviceId: string) {
    if (!circleId || !deviceId) return;
    await deleteDoc(doc(db, 'circles', circleId, 'devices', deviceId)).catch(() => {});
  },

  listenDevices(circleId: string, onUpdate: (devices: any[]) => void) {
    if (!circleId) return () => {};
    const col = collection(db, 'circles', circleId, 'devices');
    return onSnapshot(col, (snap) => {
      const items: any[] = [];
      snap.forEach((d) => items.push({ id: d.id, ...d.data() }));
      onUpdate(items);
    }, (err) => {
      console.log('[FirebaseService] Devices listener error:', err.message);
    });
  },

  // Seed safe initial geofences/messages/alerts in Firestore for a newly created circle
  async seedDummyCloudData(circleId: string, baseLat: number = 28.1882, baseLng: number = 84.0621) {
    if (!circleId) return;
    try {
      const geoSnap = await getDocs(collection(db, 'circles', circleId, 'geofences'));
      if (geoSnap.empty) {
        const places: Array<{ name: string; lat: number; lng: number; radius: number; color: string; type: 'SAFE' | 'DANGER'; icon: string }> = [
          { name: 'Home Sanctuary', lat: baseLat, lng: baseLng, radius: 180, color: '#10B981', type: 'SAFE', icon: '🏠' },
          { name: 'High School', lat: baseLat + 0.009, lng: baseLng + 0.0095, radius: 180, color: '#0F7F72', type: 'SAFE', icon: '🎓' },
          { name: 'Highway Construction (Avoid)', lat: baseLat - 0.006, lng: baseLng - 0.004, radius: 220, color: '#EF4444', type: 'DANGER', icon: '⚠️' },
        ];
        for (const p of places) {
          await this.addGeofence(circleId, {
            name: p.name,
            latitude: p.lat,
            longitude: p.lng,
            radiusMeters: p.radius,
            color: p.color,
            type: p.type,
            icon: p.icon,
          }).catch(() => {});
        }
      }
    } catch (err: any) {
      console.log('[FirebaseService] Seeding cloud error:', err.message);
    }
  },

  // Emergency SOS
  async triggerSOS(circleId: string, userId: string, lat: number, lng: number) {
    const sosRef = doc(collection(db, 'circles', circleId, 'emergencies'));
    await setDoc(sosRef, {
      id: sosRef.id,
      userId,
      circleId,
      emergencyType: 'SOS',
      latitude: lat,
      longitude: lng,
      status: 'TRIGGERED',
      timestamp: Date.now(),
      createdAt: serverTimestamp(),
    });
    return sosRef.id;
  },

  async resolveSOS(circleId: string, emergencyId?: string) {
    if (!circleId) return;
    if (emergencyId) {
      await updateDoc(doc(db, 'circles', circleId, 'emergencies', emergencyId), {
        status: 'RESOLVED',
        resolvedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch(() => {});
      return;
    }
    const q = query(collection(db, 'circles', circleId, 'emergencies'), where('status', '==', 'TRIGGERED'));
    const snap = await getDocs(q).catch(() => null);
    if (snap) {
      await Promise.all(
        snap.docs.map((d) =>
          updateDoc(d.ref, {
            status: 'RESOLVED',
            resolvedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }).catch(() => {})
        )
      );
    }
  },
};
