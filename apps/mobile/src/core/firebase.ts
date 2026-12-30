import { initializeApp, getApps, getApp } from 'firebase/app';
import AsyncStorage from '@react-native-async-storage/async-storage';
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
  Timestamp,
} from 'firebase/firestore';
import {
  getAuth,
  initializeAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  updateProfile as fbUpdateProfile,
  GoogleAuthProvider,
  signInWithCredential,
  signOut as fbSignOut,
  deleteUser,
  onAuthStateChanged as fbOnAuthStateChanged,
  User as FirebaseUser,
  Auth,
} from 'firebase/auth';
import { getStorage, ref as storageRef, getDownloadURL } from 'firebase/storage';
import * as FileSystem from 'expo-file-system';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { CircleMember, DeviceLocationPing, GeofenceZone, MotionState, UserRole } from '../types';

export const firebaseConfig = {
  apiKey: 'AIzaSyDyZsLy3EtNSH4m8C0tqjPNkMWITW_d1WY',
  authDomain: 'safefamily-safety-app.firebaseapp.com',
  projectId: 'safefamily-safety-app',
  storageBucket: 'safefamily-safety-app.firebasestorage.app',
  messagingSenderId: '970547700503',
  appId: '1:970547700503:web:a65eb63aa25a537c5e8d52',
};

/**
 * Paste your Firebase OAuth 2.0 Web Client ID here after enabling Google Sign-In
 * in Firebase Console -> Authentication -> Sign-in method -> Google (and adding your
 * Android SHA-1 / SHA-256 fingerprint in Project Settings).
 */
export const GOOGLE_WEB_CLIENT_ID = '970547700503-ofld4ihiaos3p02fr4lbsfp00jlg70eh.apps.googleusercontent.com';

// Singleton App, Auth (with RN AsyncStorage persistence), Firestore & Storage
const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

function createPersistentAuth(): Auth {
  try {
    // getReactNativePersistence is exposed on the React Native build of firebase/auth
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const fbAuthPkg = require('firebase/auth');
    if (typeof fbAuthPkg.getReactNativePersistence === 'function') {
      return initializeAuth(app, {
        persistence: fbAuthPkg.getReactNativePersistence(AsyncStorage),
      });
    }
  } catch {
    // Fallback if already initialized (e.g. Fast Refresh) or runtime doesn't expose RN persistence
  }
  return getAuth(app);
}

export const db = getFirestore(app);
export const auth: Auth = createPersistentAuth();
export const storage = getStorage(app);
export const functions = getFunctions(app);

// Native Firebase Storage REST upload using expo-file-system (bypasses React Native's broken Blob/ArrayBuffer polyfill)
async function uploadFileToFirebaseStorage(
  storagePath: string,
  localUri: string,
  contentType: string
): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in to upload files.');
  }
  const idToken = await user.getIdToken();
  const bucket = firebaseConfig.storageBucket;
  const uploadUrl = `https://firebasestorage.googleapis.com/v0/b/${bucket}/o?uploadType=media&name=${encodeURIComponent(
    storagePath
  )}`;

  let uploadSourceUri = localUri;
  let tempFileUri: string | null = null;
  if (localUri.startsWith('content://') && FileSystem.cacheDirectory) {
    tempFileUri = `${FileSystem.cacheDirectory}upload_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.tmp`;
    await FileSystem.copyAsync({ from: localUri, to: tempFileUri });
    uploadSourceUri = tempFileUri;
  }

  let res: FileSystem.FileSystemUploadResult;
  try {
    res = await FileSystem.uploadAsync(uploadUrl, uploadSourceUri, {
      httpMethod: 'POST',
      uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
      headers: {
        Authorization: `Firebase ${idToken}`,
        'Content-Type': contentType,
      },
    });
  } finally {
    if (tempFileUri) {
      FileSystem.deleteAsync(tempFileUri, { idempotent: true }).catch(() => {});
    }
  }

  if (res.status < 200 || res.status >= 300) {
    let errMsg = `Storage upload failed (HTTP ${res.status}).`;
    try {
      const parsed = JSON.parse(res.body || '{}');
      if (parsed?.error?.message) errMsg = String(parsed.error.message);
    } catch {}
    if (res.status === 401 || res.status === 403) {
      throw new Error(`Photo upload blocked (HTTP ${res.status}): ${errMsg}`);
    }
    throw new Error(errMsg);
  }

  let data: any = {};
  try {
    data = JSON.parse(res.body || '{}');
  } catch {}

  const rawTokens = typeof data?.downloadTokens === 'string' ? data.downloadTokens : '';
  const firstToken = rawTokens.split(',').map((t: string) => t.trim()).filter(Boolean)[0];
  if (firstToken) {
    return `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodeURIComponent(
      data.name || storagePath
    )}?alt=media&token=${encodeURIComponent(firstToken)}`;
  }

  // Fallback to SDK getDownloadURL if token wasn't returned inline
  return await getDownloadURL(storageRef(storage, data.name || storagePath));
}

function guessImageContentType(uri: string): string {
  const lower = (uri || '').toLowerCase().split('?')[0];
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.pdf')) return 'application/pdf';
  return 'image/jpeg';
}

// Recursively remove undefined keys so Firestore SDK v13 never crashes on nested arrays/objects
function deepStripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => deepStripUndefined(item)) as unknown as T;
  }
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    const out: Record<string, any> = {};
    for (const k of Object.keys(value as Record<string, any>)) {
      const v = (value as Record<string, any>)[k];
      if (v !== undefined) {
        out[k] = deepStripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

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
  type: 'airplane' | 'route' | 'arrival' | 'departure' | 'battery' | 'sos' | 'weather' | 'danger' | 'driving' | 'join_request';
  title: string;
  subtitle: string;
  time?: string;
  timestamp: number;
  iconBg?: string;
  iconStroke?: string;
  actionLabel?: string;
  dismissed?: boolean;
}

export interface CloudJoinRequest {
  id: string;
  circleId: string;
  circleName: string;
  inviteCode: string;
  requesterId: string;
  requesterName: string;
  requesterRole: string;
  email?: string | null;
  phone?: string | null;
  avatarUrl?: string | null;
  avatarColor: string;
  avatarInitial: string;
  status: 'PENDING' | 'APPROVED' | 'DECLINED';
  decidedByName?: string | null;
  timestamp: number;
}

export interface CloudUserJoinRequest {
  id: string;
  circleId: string;
  circleName: string;
  inviteCode: string;
  status: 'PENDING' | 'APPROVED' | 'DECLINED';
  decidedByName?: string | null;
  timestamp: number;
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
  messageType?: 'text' | 'image' | 'voice';
  text: string;
  imageUrl?: string;
  audioUrl?: string;
  audioDurationSec?: number;
  timestamp: number;
  avatarColor?: string;
  avatarInitial?: string;
}

export interface CloudCallSession {
  id: string;
  circleId: string;
  callerId: string;
  callerName: string;
  calleeId: string;
  calleeName: string;
  callerPhone?: string;
  calleePhone?: string;
  callType: 'voice';
  status: 'RINGING' | 'ACCEPTED' | 'DECLINED' | 'ENDED' | 'MISSED';
  offer?: { type: 'offer'; sdp: string };
  answer?: { type: 'answer'; sdp: string };
  timestamp: number;
}

export function getDmThreadId(uidA: string, uidB: string): string {
  return `dm_${[uidA, uidB].sort().join('__')}`;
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
  // Listen to Firebase Auth state changes
  onAuthStateChanged(callback: (user: FirebaseUser | null) => void) {
    return fbOnAuthStateChanged(auth, callback);
  },

  // Get current authenticated user without creating ghost anonymous accounts
  getCurrentUser(): FirebaseUser | null {
    return auth.currentUser;
  },

  async ensureAuthenticated(): Promise<FirebaseUser | null> {
    return auth.currentUser;
  },

  // Create Account with Email & Password + write /users/{uid}
  async signUpWithEmail(params: {
    name: string;
    email: string;
    password: string;
    role: string;
    phone?: string;
    avatarColor?: string;
  }): Promise<FirebaseUser> {
    const cleanEmail = params.email.trim().toLowerCase();
    const cleanName = params.name.trim();
    const cred = await createUserWithEmailAndPassword(auth, cleanEmail, params.password);
    if (cleanName) {
      await fbUpdateProfile(cred.user, { displayName: cleanName }).catch(() => {});
    }
    const avatarColor = params.avatarColor || '#2F5FD0';
    const initial = (cleanName || cleanEmail || 'M').charAt(0).toUpperCase();
    await setDoc(
      doc(db, 'users', cred.user.uid),
      stripUndefined({
        id: cred.user.uid,
        name: cleanName || 'Member',
        email: cleanEmail,
        phone: params.phone?.trim() || undefined,
        role: params.role || 'Parent',
        avatarColor,
        initial,
        statusText: 'Active now',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
      { merge: true }
    );
    return cred.user;
  },

  // Sign In with Email & Password
  async signInWithEmail(email: string, password: string): Promise<FirebaseUser> {
    const cred = await signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
    return cred.user;
  },

  // Password Reset Email
  async sendPasswordReset(email: string): Promise<void> {
    await sendPasswordResetEmail(auth, email.trim().toLowerCase());
  },

  // Sign In / Up with Google ID token (requires Google provider enabled in Firebase Console)
  async signInWithGoogleIdToken(idToken: string): Promise<FirebaseUser> {
    const credential = GoogleAuthProvider.credential(idToken);
    const cred = await signInWithCredential(auth, credential);
    const userRef = doc(db, 'users', cred.user.uid);
    const existing = await getDoc(userRef).catch(() => null);
    if (!existing || !existing.exists()) {
      const displayName = cred.user.displayName || 'Family Member';
      await setDoc(
        userRef,
        stripUndefined({
          id: cred.user.uid,
          name: displayName,
          email: cred.user.email || undefined,
          phone: cred.user.phoneNumber || undefined,
          role: 'Parent',
          avatarColor: '#2F5FD0',
          avatarUrl: cred.user.photoURL || undefined,
          initial: displayName.charAt(0).toUpperCase(),
          statusText: 'Active now',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
        { merge: true }
      );
    }
    return cred.user;
  },

  // Fetch /users/{uid} profile
  async getUserProfile(userId: string): Promise<any | null> {
    if (!userId) return null;
    try {
      const snap = await getDoc(doc(db, 'users', userId));
      return snap.exists() ? snap.data() : null;
    } catch {
      return null;
    }
  },

  // Sign Out
  async signOutUser(): Promise<void> {
    await fbSignOut(auth);
  },

  // Delete Account (Play Console mandatory in-app account deletion)
  async deleteCurrentAccount(circleIds: string[] = []): Promise<void> {
    const user = auth.currentUser;
    if (!user) throw new Error('No signed-in user found.');
    const uid = user.uid;

    // 1. Prefer atomic server-side account data cleanup Cloud Function
    try {
      const cleanupFn = httpsCallable(functions, 'deleteUserAccountData');
      await cleanupFn({ circleIds });
    } catch {
      // Fallback client cleanup if Cloud Function is unreachable
      for (const cid of circleIds) {
        if (!cid) continue;
        await deleteDoc(doc(db, 'circles', cid, 'members', uid)).catch(() => {});
        await deleteDoc(doc(db, 'users', uid, 'circles', cid)).catch(() => {});
      }
      const userCirclesSnap = await getDocs(collection(db, 'users', uid, 'circles')).catch(() => null);
      if (userCirclesSnap) {
        await Promise.all(
          userCirclesSnap.docs.map(async (d) => {
            const cid = d.data().circleId || d.id;
            if (cid) {
              await deleteDoc(doc(db, 'circles', cid, 'members', uid)).catch(() => {});
            }
            await deleteDoc(d.ref).catch(() => {});
          })
        );
      }
      await deleteDoc(doc(db, 'users', uid)).catch(() => {});
    }

    // 2. Finally delete the Firebase Auth account
    await deleteUser(user);
  },

  // Sync per-user notification preferences & IANA timezone to /users/{uid}/settings/notifications
  async saveUserNotificationSettings(userId: string, settings: Record<string, any>) {
    if (!userId || !settings) return;
    let timezone = 'UTC';
    try {
      timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    } catch {}
    await setDoc(
      doc(db, 'users', userId, 'settings', 'notifications'),
      stripUndefined({
        notifyPlaces: settings.notifyPlaces !== false,
        notifyBattery: settings.notifyBattery !== false,
        notifyDriving: settings.notifyDriving !== false,
        notifySOS: settings.notifySOS !== false,
        emergencyAlerts: settings.emergencyAlerts !== false,
        timezone,
        updatedAt: serverTimestamp(),
      }),
      { merge: true }
    ).catch(() => {});
  },

  // Clear messages in Firestore for a circle (optionally scoped to a single threadId)
  async clearChatMessages(circleId: string, threadId?: string) {
    if (!circleId) return;
    const msgCol = collection(db, 'circles', circleId, 'messages');
    const q = threadId ? query(msgCol, where('threadId', '==', threadId), limit(200)) : query(msgCol, limit(200));
    const snap = await getDocs(q).catch(() => null);
    if (!snap || snap.empty) return;
    await Promise.all(snap.docs.map((d) => deleteDoc(d.ref).catch(() => {})));
  },

  // Fetch normalized subscription entitlements (falls back cleanly to Free tier)
  async getSubscriptionEntitlements(): Promise<{
    plan: string;
    active: boolean;
    historyDays: number;
    maxGeofences: number;
    aiDailyLimit: number;
  }> {
    try {
      const fn = httpsCallable(functions, 'getSubscriptionEntitlements');
      const res: any = await fn({});
      if (res?.data?.plan) return res.data;
    } catch {}
    return { plan: 'free', active: true, historyDays: 15, maxGeofences: 5, aiDailyLimit: 25 };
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
    const targetUid = auth.currentUser?.uid || userId;
    if (!targetUid) return;
    const userRef = doc(db, 'users', targetUid);
    const trimmedEmail = (data.email || '').trim();
    const validEmail = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(trimmedEmail) ? trimmedEmail.slice(0, 150) : undefined;
    const payload = stripUndefined({
      id: targetUid,
      name: (data.name || 'Member').trim().slice(0, 100) || 'Member',
      phone: data.phone ? data.phone.trim().slice(0, 30) : undefined,
      email: validEmail,
      role: data.role ? data.role.trim().slice(0, 50) : undefined,
      birthday: data.birthday ? data.birthday.trim().slice(0, 30) : undefined,
      avatarColor: data.avatarColor ? data.avatarColor.trim().slice(0, 30) : undefined,
      avatarUrl: data.avatarUrl !== undefined ? data.avatarUrl.slice(0, 500) : undefined,
      initial: (data.initial || (data.name ? data.name.trim().charAt(0).toUpperCase() : '')).slice(0, 10) || undefined,
      updatedAt: serverTimestamp(),
    });
    await setDoc(userRef, payload, { merge: true });
  },

  // Update member profile fields inside an active circle
  async updateMemberProfile(
    circleId: string,
    userId: string,
    updates: {
      name?: string;
      role?: string;
      phoneNumber?: string;
      email?: string;
      color?: string;
      avatarUrl?: string;
      avatar_url?: string;
      avatarInitial?: string;
      avatar_initial?: string;
    }
  ) {
    const targetUid = auth.currentUser?.uid || userId;
    if (!circleId || !targetUid) return;
    const memberRef = doc(db, 'circles', circleId, 'members', targetUid);
    const payload = stripUndefined({
      name: updates.name ? updates.name.trim().slice(0, 100) : undefined,
      role: updates.role ? updates.role.trim().slice(0, 50) : undefined,
      phoneNumber: updates.phoneNumber !== undefined ? updates.phoneNumber.trim().slice(0, 30) : undefined,
      phone_number: updates.phoneNumber !== undefined ? updates.phoneNumber.trim().slice(0, 30) : undefined,
      email: updates.email !== undefined ? updates.email.trim().slice(0, 150) : undefined,
      color: updates.color ? updates.color.trim().slice(0, 30) : undefined,
      avatarUrl: updates.avatarUrl !== undefined ? updates.avatarUrl.slice(0, 500) : undefined,
      avatar_url: updates.avatar_url !== undefined ? updates.avatar_url.slice(0, 500) : undefined,
      avatarInitial: updates.avatarInitial ? updates.avatarInitial.slice(0, 10) : undefined,
      avatar_initial: updates.avatar_initial ? updates.avatar_initial.slice(0, 10) : undefined,
      updatedAt: serverTimestamp(),
    });
    await setDoc(memberRef, payload, { merge: true });

    // Keep live location doc avatar in sync so Map, People sheet, and Chat share one canonical photo
    if (updates.avatarUrl !== undefined || updates.name || updates.color || updates.role) {
      const locRef = doc(db, 'circles', circleId, 'locations', targetUid);
      const locPatch = stripUndefined({
        userName: updates.name ? updates.name.trim().slice(0, 100) : undefined,
        role: updates.role ? updates.role.trim().slice(0, 50) : undefined,
        avatarColor: updates.color ? updates.color.trim().slice(0, 30) : undefined,
        avatarUrl: updates.avatarUrl !== undefined ? (updates.avatarUrl ? updates.avatarUrl.slice(0, 500) : null) : undefined,
        updatedAt: serverTimestamp(),
      });
      await updateDoc(locRef, locPatch).catch(() => {});
    }
  },

  // Create Circle + exact-lookup invite code doc
  async createCircle(
    name: string,
    userId: string,
    role: string = 'Mom',
    explicitInviteCode?: string,
    profileMeta?: { name?: string; email?: string; phone?: string; avatarColor?: string; avatarUrl?: string; initial?: string }
  ) {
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
    await setDoc(memberRef, stripUndefined({
      id: userId,
      circleId,
      userId,
      name: profileMeta?.name || 'Member',
      email: profileMeta?.email || undefined,
      phone_number: profileMeta?.phone || undefined,
      color: profileMeta?.avatarColor || '#2F5FD0',
      avatar_url: profileMeta?.avatarUrl || undefined,
      avatar_initial: profileMeta?.initial || (profileMeta?.name ? profileMeta.name.trim().charAt(0).toUpperCase() : 'M'),
      role,
      isOrganizer: true,
      statusText: 'Active now',
      batteryPct: 100,
      createdAt: serverTimestamp(),
      joinedAt: serverTimestamp(),
      lastSeen: serverTimestamp(),
    }));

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

  // Request to Join Circle by Invite Code (server-enforced approval required — no self-join bypass!)
  async joinCircleByCode(
    inviteCode: string,
    _userId: string,
    role: string = 'Son',
    name: string = 'Member',
    profileMeta?: { email?: string; phone?: string; avatarColor?: string; avatarUrl?: string; initial?: string }
  ): Promise<{
    status: 'PENDING' | 'ALREADY_MEMBER';
    circleId: string;
    name: string;
    inviteCode: string;
    alreadyPending?: boolean;
  }> {
    const formattedCode = inviteCode.trim().toUpperCase();
    try {
      const joinFn = httpsCallable(functions, 'joinCircleByInviteCode');
      const res: any = await joinFn({
        inviteCode: formattedCode,
        name,
        role,
        profileMeta: profileMeta || {},
      });
      if (res?.data?.circleId) {
        return {
          status: res.data.status === 'ALREADY_MEMBER' ? 'ALREADY_MEMBER' : 'PENDING',
          circleId: String(res.data.circleId),
          name: String(res.data.name || 'Family Nest'),
          inviteCode: formattedCode,
          alreadyPending: Boolean(res.data.alreadyPending),
        };
      }
      throw new Error('Could not send join request. Please try again.');
    } catch (fnErr: any) {
      const code = String(fnErr?.code || '');
      const msg = String(fnErr?.message || '');
      if (code === 'functions/not-found' || msg.toLowerCase().includes('invite')) {
        throw new Error('Invalid family invite code. Please check with a Nest member.');
      }
      if (code === 'functions/unauthenticated') {
        throw new Error('Please sign in before requesting to join a Nest.');
      }
      throw new Error(msg || 'Could not send join request. Please check your connection and try again.');
    }
  },

  // Any member of a Nest can accept or decline a pending join request
  async respondToJoinRequest(
    circleId: string,
    requesterId: string,
    decision: 'APPROVE' | 'DECLINE'
  ): Promise<{
    ok: boolean;
    alreadyDecided?: boolean;
    status: 'APPROVED' | 'DECLINED';
    requesterName?: string;
    decidedByName?: string;
    circleName?: string;
  }> {
    const respondFn = httpsCallable(functions, 'respondToJoinRequest');
    const res: any = await respondFn({ circleId, requesterId, decision });
    return res?.data || { ok: true, status: decision === 'APPROVE' ? 'APPROVED' : 'DECLINED' };
  },

  // Live listener for incoming PENDING join requests inside a Nest
  listenCircleJoinRequests(circleId: string, onUpdate: (requests: CloudJoinRequest[]) => void) {
    if (!circleId) return () => {};
    const q = query(
      collection(db, 'circles', circleId, 'joinRequests'),
      where('status', '==', 'PENDING')
    );
    return onSnapshot(
      q,
      (snap) => {
        const items: CloudJoinRequest[] = [];
        snap.forEach((d) => {
          const data = d.data() || {};
          items.push({
            id: d.id,
            circleId: String(data.circleId || circleId),
            circleName: String(data.circleName || 'Family Nest'),
            inviteCode: String(data.inviteCode || ''),
            requesterId: String(data.requesterId || d.id),
            requesterName: String(data.requesterName || 'Member'),
            requesterRole: String(data.requesterRole || 'Member'),
            email: data.email || null,
            phone: data.phone || null,
            avatarUrl: data.avatarUrl || null,
            avatarColor: String(data.avatarColor || '#2F5FD0'),
            avatarInitial: String(data.avatarInitial || 'M'),
            status: (data.status || 'PENDING') as CloudJoinRequest['status'],
            decidedByName: data.decidedByName || null,
            timestamp: typeof data.timestamp === 'number' ? data.timestamp : Date.now(),
          });
        });
        items.sort((a, b) => b.timestamp - a.timestamp);
        onUpdate(items);
      },
      (err) => {
        console.log('[FirebaseService] JoinRequests listener error:', err.message);
      }
    );
  },

  // Live listener for the signed-in user's own outgoing join requests
  listenUserJoinRequests(userId: string, onUpdate: (requests: CloudUserJoinRequest[]) => void) {
    if (!userId) return () => {};
    const col = collection(db, 'users', userId, 'joinRequests');
    return onSnapshot(
      col,
      (snap) => {
        const items: CloudUserJoinRequest[] = [];
        snap.forEach((d) => {
          const data = d.data() || {};
          items.push({
            id: d.id,
            circleId: String(data.circleId || d.id),
            circleName: String(data.circleName || 'Family Nest'),
            inviteCode: String(data.inviteCode || ''),
            status: (data.status || 'PENDING') as CloudUserJoinRequest['status'],
            decidedByName: data.decidedByName || null,
            timestamp: typeof data.timestamp === 'number' ? data.timestamp : Date.now(),
          });
        });
        items.sort((a, b) => b.timestamp - a.timestamp);
        onUpdate(items);
      },
      (err) => {
        console.log('[FirebaseService] User JoinRequests listener error:', err.message);
      }
    );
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

  // Leave Circle (cleans up memberIds via Cloud Function when deployed)
  async leaveCircleCloud(circleId: string, userId: string) {
    if (!circleId) return;
    try {
      const leaveFn = httpsCallable(functions, 'leaveCircle');
      await leaveFn({ circleId });
      return;
    } catch {}
    if (userId) {
      await deleteDoc(doc(db, 'users', userId, 'circles', circleId)).catch(() => {});
      await deleteDoc(doc(db, 'circles', circleId, 'members', userId)).catch(() => {});
    }
  },

  // Delete / Leave Circle
  async deleteCircle(circleId: string, userId: string) {
    if (!circleId) return;
    try {
      const delFn = httpsCallable(functions, 'deleteCircle');
      await delFn({ circleId });
      return;
    } catch {}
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
      title: String(alert.title || 'OUR NEST Alert').trim().slice(0, 150) || 'OUR NEST Alert',
      subtitle: alert.subtitle ? String(alert.subtitle).trim().slice(0, 250) : undefined,
      userName: alert.userName ? String(alert.userName).trim().slice(0, 100) : undefined,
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
    const memberPatch: Record<string, any> = {
      statusText,
      batteryPct,
      lastSeen: serverTimestamp(),
    };
    if (avatarUrl && avatarUrl.startsWith('http')) {
      memberPatch.avatarUrl = avatarUrl.slice(0, 500);
      memberPatch.avatar_url = avatarUrl.slice(0, 500);
    }
    await updateDoc(memberRef, memberPatch).catch(() => {});
  },

    // Real-time listener for circle members metadata (so newly joined members appear immediately)
  listenCircleMembers(circleId: string, onUpdate: (members: CircleMember[]) => void) {
    if (!circleId) return () => {};
    const membersCol = collection(db, 'circles', circleId, 'members');
    return onSnapshot(membersCol, (snapshot) => {
      const list: CircleMember[] = [];
      snapshot.forEach((d) => {
        const data = d.data();
        const uid = data.userId || data.user_id || d.id;
        const displayName = data.name || data.userName || 'Family Member';
        list.push({
          user_id: uid,
          device_id: data.device_id || uid,
          circle_id: circleId,
          name: displayName,
          email: data.email || '',
          phone_number: data.phone_number || data.phoneNumber || '',
          role: (data.role as UserRole) || UserRole.PARENT,
          status: (data.status as any) || 'ONLINE',
          avatar_initial: data.avatar_initial || data.avatarInitial || displayName.charAt(0).toUpperCase(),
          avatar_url: data.avatar_url || data.avatarUrl || undefined,
          color: data.color || data.avatarColor || '#2F5FD0',
          status_text: data.ghostMode ? 'Ghost Mode · Approximate area' : (data.statusText || 'Joined circle'),
          location_name: data.location_name || data.locationName || 'Location pending',
          last_location: data.last_location || undefined,
        });
      });
      onUpdate(list);
    }, (err) => {
      console.log('[FirebaseService] Members listener error:', err.message);
    });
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

  // Upload User Profile Avatar to Firebase Storage (returns HTTPS URL < 500 chars; never stores base64)
  async uploadUserAvatar(userId: string, uri: string): Promise<string> {
    if (!uri) return '';
    if (uri.startsWith('http://') || uri.startsWith('https://')) return uri;
    if (uri.startsWith('data:')) {
      throw new Error('Base64 avatars are not supported in Firestore. Please choose a photo file.');
    }
    const targetUid = auth.currentUser?.uid || userId;
    const contentType = guessImageContentType(uri);
    const ext = contentType === 'image/png' ? 'png' : contentType === 'image/webp' ? 'webp' : 'jpg';
    const filename = `avatar_${Date.now()}.${ext}`;
    return await uploadFileToFirebaseStorage(`users/${targetUid}/avatar/${filename}`, uri, contentType);
  },

  // Upload Circle Media (Documents, Gallery, Recipes, Prescriptions, Notes) to Firebase Storage
  async uploadCircleMedia(
    circleId: string,
    folder: 'documents' | 'gallery' | 'recipes' | 'prescriptions' | 'notes',
    uri: string
  ): Promise<string> {
    if (!circleId || !uri) return uri;
    if (uri.startsWith('http://') || uri.startsWith('https://')) return uri;
    try {
      const contentType = guessImageContentType(uri);
      const ext =
        contentType === 'application/pdf'
          ? 'pdf'
          : contentType === 'image/png'
          ? 'png'
          : contentType === 'image/webp'
          ? 'webp'
          : 'jpg';
      const filename = `${folder}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
      return await uploadFileToFirebaseStorage(`circles/${circleId}/${folder}/${filename}`, uri, contentType);
    } catch (e: any) {
      console.log(`[FirebaseService] ${folder} Storage upload error:`, e?.message || e);
      return uri;
    }
  },

  // Circle Chat & Cloud Storage (native binary upload — never crashes on Hermes Blob polyfill)
  async uploadChatImage(circleId: string, uri: string, _base64?: string | null): Promise<string> {
    if (!circleId) throw new Error('No active Nest selected.');
    if (!uri) throw new Error('No photo selected.');
    if (uri.startsWith('http://') || uri.startsWith('https://')) return uri;
    const contentType = guessImageContentType(uri);
    const ext = contentType === 'image/png' ? 'png' : contentType === 'image/webp' ? 'webp' : 'jpg';
    const filename = `img_${Date.now()}_${Math.random().toString(36).substring(2, 9)}.${ext}`;
    return await uploadFileToFirebaseStorage(`circles/${circleId}/chat_media/${filename}`, uri, contentType);
  },

  // Upload voice note (.m4a) to Firebase Storage, with base64 data URI fallback for short clips
  async uploadChatAudio(circleId: string, uri: string): Promise<string> {
    const filename = `voice_${Date.now()}_${Math.random().toString(36).substring(7)}.m4a`;
    try {
      return await uploadFileToFirebaseStorage(`circles/${circleId}/chat_audio/${filename}`, uri, 'audio/mp4');
    } catch (e: any) {
      console.log('[FirebaseService] Audio Storage upload failed, trying inline base64 fallback:', e?.message);
      const info = await FileSystem.getInfoAsync(uri).catch(() => null);
      if (info && info.exists && (info.size || 0) <= 450 * 1024) {
        const b64 = await FileSystem.readAsStringAsync(uri, {
          encoding: FileSystem.EncodingType.Base64,
        });
        return `data:audio/mp4;base64,${b64}`;
      }
      throw new Error('Voice note upload failed. Check your connection and try again.');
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
      audioUrl?: string;
      audioDurationSec?: number;
      messageType?: 'text' | 'image' | 'voice';
      threadId?: string;
      recipientId?: string;
      avatarColor?: string;
      avatarInitial?: string;
    }
  ) {
    if (!circleId) throw new Error('No active circle selected.');
    const msgRef = doc(collection(db, 'circles', circleId, 'messages'));
    const inferredType: 'text' | 'image' | 'voice' =
      msg.messageType || (msg.audioUrl ? 'voice' : msg.imageUrl ? 'image' : 'text');
    const payload = stripUndefined({
      id: msgRef.id,
      circleId,
      senderId: msg.senderId,
      senderName: String(msg.senderName || 'Member').trim().slice(0, 100),
      senderRole: String(msg.senderRole || 'Member').trim().slice(0, 50),
      threadId: msg.threadId || 'group',
      recipientId: msg.recipientId || null,
      avatarColor: msg.avatarColor ? String(msg.avatarColor).slice(0, 30) : undefined,
      avatarInitial: msg.avatarInitial ? String(msg.avatarInitial).slice(0, 10) : undefined,
      messageType: inferredType,
      text: (msg.text || '').trim().slice(0, 2000),
      imageUrl: msg.imageUrl ? String(msg.imageUrl).slice(0, 1000) : null,
      audioUrl: msg.audioUrl || null,
      audioDurationSec: msg.audioDurationSec !== undefined ? Math.max(0, Math.min(600, Math.round(msg.audioDurationSec))) : undefined,
      timestamp: Date.now(),
      createdAt: serverTimestamp(),
    });
    await setDoc(msgRef, payload);
    return msgRef.id;
  },

  listenCircleMessages(circleId: string, onUpdate: (messages: CloudChatMessage[]) => void) {
    if (!circleId) return () => {};
    const msgsCol = collection(db, 'circles', circleId, 'messages');
    // Fetch newest 100 messages and reverse so chat displays oldest -> newest chronologically
    const q = query(msgsCol, orderBy('timestamp', 'desc'), limit(100));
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
          messageType: data.messageType || (data.audioUrl ? 'voice' : data.imageUrl ? 'image' : 'text'),
          text: data.text || '',
          imageUrl: data.imageUrl || undefined,
          audioUrl: data.audioUrl || undefined,
          audioDurationSec: typeof data.audioDurationSec === 'number' ? data.audioDurationSec : undefined,
          timestamp: data.timestamp || Date.now(),
        });
      });
      list.reverse();
      onUpdate(list);
    }, (err) => {
      console.log('[FirebaseService] Messages listener error:', err.message);
    });
  },

  // Member-to-Member Voice Call Signaling (/circles/{circleId}/calls/{callId})
  async startCall(
    circleId: string,
    payload: {
      callerId: string;
      callerName: string;
      calleeId: string;
      calleeName: string;
      callerPhone?: string;
      calleePhone?: string;
    }
  ): Promise<CloudCallSession> {
    if (!circleId) throw new Error('No active circle selected.');
    const callRef = doc(collection(db, 'circles', circleId, 'calls'));
    const session: CloudCallSession = {
      id: callRef.id,
      circleId,
      callerId: payload.callerId,
      callerName: payload.callerName,
      calleeId: payload.calleeId,
      calleeName: payload.calleeName,
      callerPhone: payload.callerPhone || undefined,
      calleePhone: payload.calleePhone || undefined,
      callType: 'voice',
      status: 'RINGING',
      timestamp: Date.now(),
    };
    await setDoc(
      callRef,
      stripUndefined({
        ...session,
        callerPhone: payload.callerPhone || null,
        calleePhone: payload.calleePhone || null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    return session;
  },

  async updateCallStatus(
    circleId: string,
    callId: string,
    status: CloudCallSession['status']
  ): Promise<void> {
    if (!circleId || !callId) return;
    await updateDoc(doc(db, 'circles', circleId, 'calls', callId), {
      status,
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  },

  listenCircleCalls(circleId: string, onUpdate: (calls: CloudCallSession[]) => void) {
    if (!circleId) return () => {};
    const callsCol = collection(db, 'circles', circleId, 'calls');
    const q = query(callsCol, orderBy('timestamp', 'desc'), limit(20));
    return onSnapshot(q, (snapshot) => {
      const list: CloudCallSession[] = [];
      snapshot.forEach((d) => {
        const data = d.data();
        list.push({
          id: d.id,
          circleId: data.circleId || circleId,
          callerId: data.callerId,
          callerName: data.callerName || 'Member',
          calleeId: data.calleeId,
          calleeName: data.calleeName || 'Member',
          callerPhone: data.callerPhone || undefined,
          calleePhone: data.calleePhone || undefined,
          callType: 'voice',
          status: data.status || 'ENDED',
          timestamp: data.timestamp || Date.now(),
        });
      });
      onUpdate(list);
    }, (err) => {
      console.log('[FirebaseService] Calls listener error:', err.message);
    });
  },

  // Driving Trips Cloud Sync
  async recordCloudTrip(circleId: string, trip: any) {
    if (!circleId) return;
    const rawId = typeof trip.id === 'string' && trip.id.trim().length > 0 && !trip.id.includes('/') ? trip.id.trim() : '';
    const tripRef = rawId
      ? doc(db, 'circles', circleId, 'trips', rawId)
      : doc(collection(db, 'circles', circleId, 'trips'));
    const rawPoints: any[] = Array.isArray(trip.routePoints) ? trip.routePoints : [];
    const maxPts = 120;
    const step = rawPoints.length > maxPts ? Math.ceil(rawPoints.length / maxPts) : 1;
    const sampledPoints = rawPoints
      .filter((_, idx) => idx % step === 0 || idx === rawPoints.length - 1)
      .slice(0, maxPts)
      .map((p) =>
        stripUndefined({
          lat: Number(p.lat),
          lng: Number(p.lng),
          timestamp: Number(p.timestamp || Date.now()),
          time: p.time ? String(p.time) : '',
          speedMph: Number(p.speedMph || 0),
          speedKmh: Number(p.speedKmh || 0),
          incident: p.incident,
          incidentLabel: p.incidentLabel,
        })
      );

    const allowedTrip = stripUndefined({
      id: tripRef.id,
      circleId,
      userId: trip.userId,
      title: trip.title,
      startTime: trip.startTime,
      endTime: trip.endTime,
      durationMin: trip.durationMin,
      distanceKm: trip.distanceKm,
      distanceMiles: trip.distanceMiles ?? Number(((trip.distanceKm || 0) * 0.621371).toFixed(2)),
      topSpeedKmh: trip.topSpeedKmh ?? Math.round((trip.topSpeedMph || 0) * 1.60934),
      avgSpeedKmh: trip.avgSpeedKmh ?? Math.round((trip.avgSpeedMph || 0) * 1.60934),
      hardBraking: Number(trip.hardBraking || 0),
      rapidAccel: Number(trip.rapidAccel || 0),
      highSpeed: Number(trip.highSpeed || 0),
      phoneUsageMin: Number(trip.phoneUsageMin || 0),
      accidents: Number(trip.accidents || 0),
      safetyScore: trip.safetyScore,
      routePoints: sampledPoints.length > 0 ? sampledPoints : undefined,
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
    const rawBudget = hub.budget && typeof hub.budget === 'object' ? hub.budget : { monthlyLimit: 2500, transactions: [] };
    const safeBudget = {
      ...rawBudget,
      monthlyLimit: Math.max(0, Number.isFinite(Number(rawBudget.monthlyLimit)) ? Number(rawBudget.monthlyLimit) : 2500),
      transactions: Array.isArray(rawBudget.transactions) ? rawBudget.transactions.slice(0, 500) : [],
      subscriptions: Array.isArray(rawBudget.subscriptions) ? rawBudget.subscriptions.slice(0, 100) : [],
    };
    const payload = {
      ...deepStripUndefined({
        lists: (hub.lists || []).slice(0, 50),
        calendar: (hub.calendar || []).slice(0, 300),
        budget: safeBudget,
        documents: (hub.documents || []).slice(0, 200),
        documentFolders: (hub.documentFolders || []).slice(0, 50),
        specialDays: (hub.specialDays || []).slice(0, 100),
        meals: hub.meals || {},
        pantry: (hub.pantry || []).slice(0, 300),
        timetable: (hub.timetable || []).slice(0, 100),
        recipes: (hub.recipes || []).slice(0, 150),
        gallery: (hub.gallery || []).slice(0, 200),
        galleryAlbums: (hub.galleryAlbums || []).slice(0, 50),
        notes: (hub.notes || []).slice(0, 200),
        tasks: (hub.tasks || []).slice(0, 200),
        kidAppControls: (hub.kidAppControls || []).slice(0, 20),
        iceCards: (hub.iceCards || []).slice(0, 50),
        prescriptions: (hub.prescriptions || []).slice(0, 100),
        seniorSuggestions: (hub.seniorSuggestions || []).slice(0, 100),
        seniorHistory: (hub.seniorHistory || []).slice(0, 100),
        updatedBy: updatedBy || auth.currentUser?.uid,
      }),
      updatedAt: serverTimestamp(),
    };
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

  // Walk-Home Guard Safety Timers (/circles/{circleId}/safetyTimers/{timerId})
  async saveSafetyTimer(circleId: string, timer: any) {
    if (!circleId || !timer?.id) return;
    const payload = stripUndefined({
      id: String(timer.id).slice(0, 128),
      circleId,
      userId: timer.userId ? String(timer.userId).slice(0, 128) : undefined,
      userName: String(timer.userName || 'Member').slice(0, 100),
      destinationName: String(timer.destinationName || 'Destination').slice(0, 150),
      destLat: typeof timer.destLat === 'number' ? timer.destLat : null,
      destLng: typeof timer.destLng === 'number' ? timer.destLng : null,
      durationMin: Math.max(1, Math.min(720, Math.round(Number(timer.durationMin || 20)))),
      safePin: timer.safePin ? String(timer.safePin).slice(0, 20) : null,
      status: ['ACTIVE', 'CHECK_IN_PENDING', 'ESCALATED', 'COMPLETED', 'CANCELLED'].includes(timer.status)
        ? timer.status
        : 'ACTIVE',
      startedAt: timer.startedAt || timer.createdAt || new Date().toISOString(),
      expiresAt: timer.expiresAt || new Date(Date.now() + 20 * 60000).toISOString(),
      lastMoveAt: timer.lastMoveAt || undefined,
      completedAt: timer.completedAt || null,
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'circles', circleId, 'safetyTimers', String(timer.id)), payload, { merge: true }).catch(() => {});
  },

  async deleteSafetyTimer(circleId: string, timerId: string) {
    if (!circleId || !timerId) return;
    await deleteDoc(doc(db, 'circles', circleId, 'safetyTimers', timerId)).catch(() => {});
  },

  listenSafetyTimers(circleId: string, onUpdate: (timers: any[]) => void) {
    if (!circleId) return () => {};
    return onSnapshot(collection(db, 'circles', circleId, 'safetyTimers'), (snap) => {
      const list: any[] = [];
      snap.forEach((d) => list.push({ id: d.id, ...d.data() }));
      list.sort((a, b) => new Date(b.startedAt || 0).getTime() - new Date(a.startedAt || 0).getTime());
      onUpdate(list);
    }, (err) => {
      console.log('[FirebaseService] SafetyTimers listener error:', err.message);
    });
  },

  // Elderly Check-In Routines (/circles/{circleId}/elderlyCheckIns/{checkInId})
  async saveElderlyCheckIn(circleId: string, ci: any) {
    if (!circleId || !ci?.id) return;
    const payload = stripUndefined({
      id: String(ci.id).slice(0, 128),
      circleId,
      memberUserId: String(ci.memberUserId || ci.id).slice(0, 128),
      memberName: String(ci.memberName || 'Member').slice(0, 100),
      enabled: ci.enabled !== false,
      cutoffHour: Math.max(0, Math.min(23, Math.round(Number(ci.cutoffHour ?? 10)))),
      cutoffMinute: Math.max(0, Math.min(59, Math.round(Number(ci.cutoffMinute ?? 0)))),
      graceMinutes: Math.max(0, Math.min(240, Math.round(Number(ci.graceMinutes ?? 30)))),
      lastCheckInAt: ci.lastCheckInAt || null,
      lastActivitySource: ci.lastActivitySource ? String(ci.lastActivitySource).slice(0, 50) : 'ROUTINE_CREATED',
      status: ['OK', 'NUDGE_SENT', 'OVERDUE'].includes(ci.status) ? ci.status : 'OK',
      caregiverName: ci.caregiverName ? String(ci.caregiverName).slice(0, 100) : null,
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'circles', circleId, 'elderlyCheckIns', String(ci.id)), payload, { merge: true }).catch(() => {});
  },

  async deleteElderlyCheckIn(circleId: string, checkInId: string) {
    if (!circleId || !checkInId) return;
    await deleteDoc(doc(db, 'circles', circleId, 'elderlyCheckIns', checkInId)).catch(() => {});
  },

  listenElderlyCheckIns(circleId: string, onUpdate: (checkIns: any[]) => void) {
    if (!circleId) return () => {};
    return onSnapshot(collection(db, 'circles', circleId, 'elderlyCheckIns'), (snap) => {
      const list: any[] = [];
      snap.forEach((d) => list.push({ id: d.id, ...d.data() }));
      onUpdate(list);
    }, (err) => {
      console.log('[FirebaseService] ElderlyCheckIns listener error:', err.message);
    });
  },

  // Safety Hazards (/circles/{circleId}/hazards/{hazardId})
  async saveHazard(circleId: string, hz: any) {
    if (!circleId || !hz?.id) return;
    const payload = stripUndefined({
      id: String(hz.id).slice(0, 128),
      circleId,
      title: String(hz.title || 'Hazard').slice(0, 150),
      category: ['WEATHER', 'TRAFFIC', 'CRIME', 'FLOOD', 'FIRE'].includes(hz.category) ? hz.category : 'WEATHER',
      severity: ['INFO', 'WARNING', 'CRITICAL'].includes(hz.severity) ? hz.severity : 'WARNING',
      latitude: Number(hz.latitude),
      longitude: Number(hz.longitude),
      radiusMeters: Math.max(0, Math.min(100000, Number(hz.radiusMeters ?? 600))),
      description: hz.description ? String(hz.description).slice(0, 1000) : undefined,
      reportedBy: hz.reportedBy ? String(hz.reportedBy).slice(0, 100) : undefined,
      expiresAt: hz.expiresAt || new Date(Date.now() + 6 * 3600000).toISOString(),
      ...(hz.createdAt ? {} : { createdAt: serverTimestamp() }),
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'circles', circleId, 'hazards', String(hz.id)), payload, { merge: true }).catch(() => {});
  },

  async deleteHazard(circleId: string, hazardId: string) {
    if (!circleId || !hazardId) return;
    await deleteDoc(doc(db, 'circles', circleId, 'hazards', hazardId)).catch(() => {});
  },

  listenHazards(circleId: string, onUpdate: (hazards: any[]) => void) {
    if (!circleId) return () => {};
    return onSnapshot(collection(db, 'circles', circleId, 'hazards'), (snap) => {
      const list: any[] = [];
      snap.forEach((d) => list.push({ id: d.id, ...d.data() }));
      onUpdate(list);
    }, (err) => {
      console.log('[FirebaseService] Hazards listener error:', err.message);
    });
  },

  // Save native FCM push token on /users/{uid} (legacy) AND /users/{uid}/fcmTokens/{tokenId} (multi-device)
  async saveUserFcmToken(userId: string, fcmToken: string) {
    if (!userId || !fcmToken) return;
    const cleanToken = fcmToken.trim().slice(0, 500);
    if (!cleanToken) return;
    // Safe Firestore doc ID derived from token
    const tokenId = cleanToken.replace(/[^a-zA-Z0-9_-]/g, '').slice(-120) || 'default';
    await Promise.all([
      updateDoc(doc(db, 'users', userId), {
        fcmToken: cleanToken,
        updatedAt: serverTimestamp(),
      }).catch(() => {}),
      setDoc(
        doc(db, 'users', userId, 'fcmTokens', tokenId),
        { token: cleanToken, updatedAt: serverTimestamp() },
        { merge: true }
      ).catch(() => {}),
    ]);
  },

  // Daily Activity Route Summary Sync (/circles/{circleId}/routeDays/{uid}_{YYYY-MM-DD})
  async saveRouteDay(
    circleId: string,
    userId: string,
    dateKey: string,
    activities: any[]
  ) {
    if (!circleId || !userId || !dateKey || dateKey.length !== 10) return;
    const docId = `${userId}_${dateKey}`;
    const trimmed = activities.slice(0, 40).map((a) => {
      const pts: any[] = Array.isArray(a.points) ? a.points : [];
      const maxPts = 40;
      const step = pts.length > maxPts ? Math.ceil(pts.length / maxPts) : 1;
      const sampled = pts
        .filter((_, idx) => idx % step === 0 || idx === pts.length - 1)
        .slice(0, maxPts)
        .map((p) =>
          stripUndefined({
            lat: Number(p.lat),
            lng: Number(p.lng),
            time: String(p.time || ''),
            speed: p.speed ? String(p.speed) : undefined,
          })
        );
      return stripUndefined({
        id: String(a.id || ''),
        mode: String(a.mode || 'walking'),
        isOngoing: false,
        fromLocation: String(a.fromLocation || 'Origin').slice(0, 120),
        toLocation: String(a.toLocation || 'Destination').slice(0, 120),
        startTime: Number(a.startTime || 0),
        endTime: Number(a.endTime || 0),
        timeStr: String(a.timeStr || ''),
        durationMin: Number(a.durationMin || 0),
        distanceMeters: Number(a.distanceMeters || 0),
        distanceKm: Number(a.distanceKm || 0),
        distanceMiles: Number(a.distanceMiles || 0),
        steps: typeof a.steps === 'number' ? a.steps : undefined,
        topSpeedMph: typeof a.topSpeedMph === 'number' ? a.topSpeedMph : undefined,
        avgSpeedMph: typeof a.avgSpeedMph === 'number' ? a.avgSpeedMph : undefined,
        topSpeedPoint: a.topSpeedPoint
          ? stripUndefined({
              lat: Number(a.topSpeedPoint.lat),
              lng: Number(a.topSpeedPoint.lng),
              time: String(a.topSpeedPoint.time || ''),
              timestamp: Number(a.topSpeedPoint.timestamp || 0),
              speedMph: Number(a.topSpeedPoint.speedMph || 0),
            })
          : undefined,
        drivingFlags: a.drivingFlags || undefined,
        incidents: Array.isArray(a.incidents)
          ? a.incidents.slice(0, 20).map((inc: any) =>
              stripUndefined({
                id: String(inc.id || ''),
                type: String(inc.type || 'hard_braking'),
                label: String(inc.label || 'Event'),
                time: String(inc.time || ''),
                timestamp: Number(inc.timestamp || 0),
                lat: Number(inc.lat),
                lng: Number(inc.lng),
                speedMph: Number(inc.speedMph || 0),
              })
            )
          : undefined,
        safetyScore: typeof a.safetyScore === 'number' ? a.safetyScore : undefined,
        points: sampled,
      });
    });

    await setDoc(
      doc(db, 'circles', circleId, 'routeDays', docId),
      {
        id: docId,
        circleId,
        userId,
        dateKey,
        activities: trimmed,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    ).catch(() => {});
  },

  listenUserRouteDays(circleId: string, userId: string, onUpdate: (daysMap: Record<string, any[]>) => void) {
    if (!circleId || !userId) return () => {};
    const q = query(collection(db, 'circles', circleId, 'routeDays'), where('userId', '==', userId), limit(30));
    return onSnapshot(
      q,
      (snap) => {
        const map: Record<string, any[]> = {};
        snap.forEach((d) => {
          const data = d.data();
          if (data?.dateKey && Array.isArray(data.activities)) {
            map[data.dateKey] = data.activities;
          }
        });
        onUpdate(map);
      },
      () => {}
    );
  },

  // Guest Passes (/circles/{circleId}/guestPasses + public exact-token /guestPasses/{token})
  async saveGuestPass(
    circleId: string,
    pass: {
      id: string;
      token: string;
      guestName: string;
      scope: 'LIVE_LOCATION' | 'ACTIVE_TRIP';
      createdById: string;
      createdByName: string;
      expiresAt: string;
      latitude?: number | null;
      longitude?: number | null;
    }
  ) {
    if (!circleId || !pass.id || !pass.token) return;
    const token = pass.token.trim().toUpperCase();
    await setDoc(
      doc(db, 'circles', circleId, 'guestPasses', pass.id),
      stripUndefined({
        id: pass.id,
        circleId,
        token,
        guestName: pass.guestName.slice(0, 100),
        scope: pass.scope,
        createdById: pass.createdById,
        createdByName: pass.createdByName.slice(0, 100),
        isRevoked: false,
        expiresAt: pass.expiresAt,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
      { merge: true }
    ).catch(() => {});

    await setDoc(
      doc(db, 'guestPasses', token),
      stripUndefined({
        token,
        circleId,
        guestName: pass.guestName.slice(0, 100),
        scope: pass.scope,
        createdByName: pass.createdByName.slice(0, 100),
        memberName: pass.createdByName.slice(0, 100),
        isRevoked: false,
        expiresAt: Timestamp.fromDate(new Date(pass.expiresAt)),
        latitude: typeof pass.latitude === 'number' ? pass.latitude : null,
        longitude: typeof pass.longitude === 'number' ? pass.longitude : null,
        updatedAt: serverTimestamp(),
      }),
      { merge: true }
    ).catch(() => {});
  },

  async revokeGuestPass(circleId: string, passId: string, token?: string) {
    if (!circleId || !passId) return;
    await deleteDoc(doc(db, 'circles', circleId, 'guestPasses', passId)).catch(() => {});
    if (token) {
      await deleteDoc(doc(db, 'guestPasses', token.trim().toUpperCase())).catch(() => {});
    }
  },

  listenGuestPasses(circleId: string, onUpdate: (passes: any[]) => void) {
    if (!circleId) return () => {};
    return onSnapshot(collection(db, 'circles', circleId, 'guestPasses'), (snap) => {
      const list: any[] = [];
      snap.forEach((d) => list.push({ id: d.id, ...d.data() }));
      onUpdate(list);
    }, (err) => {
      console.log('[FirebaseService] GuestPasses listener error:', err.message);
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
  async triggerSOS(
    circleId: string,
    userId: string,
    lat: number,
    lng: number,
    meta?: { senderName?: string; message?: string; phone?: string }
  ) {
    if (!circleId || !userId) return '';
    const sosRef = doc(collection(db, 'circles', circleId, 'emergencies'));
    const senderName = (meta?.senderName || 'Family Member').trim().slice(0, 100);
    const message = (
      meta?.message || `${senderName} triggered an Emergency SOS. Please respond immediately.`
    ).trim().slice(0, 500);
    await setDoc(sosRef, stripUndefined({
      id: sosRef.id,
      userId,
      circleId,
      emergencyType: 'SOS',
      senderName,
      message,
      phone: meta?.phone ? meta.phone.trim().slice(0, 30) : null,
      latitude: lat,
      longitude: lng,
      status: 'TRIGGERED',
      timestamp: Date.now(),
      createdAt: serverTimestamp(),
    }));
    return sosRef.id;
  },

  async updateEmergencyMessage(circleId: string, emergencyId: string, message: string) {
    if (!circleId || !emergencyId || !message.trim()) return;
    await updateDoc(doc(db, 'circles', circleId, 'emergencies', emergencyId), {
      message: message.trim().slice(0, 500),
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  },

  listenEmergencies(circleId: string, onUpdate: (emergencies: any[]) => void) {
    if (!circleId) return () => {};
    const q = query(
      collection(db, 'circles', circleId, 'emergencies'),
      where('status', '==', 'TRIGGERED')
    );
    return onSnapshot(
      q,
      (snap) => {
        const items: any[] = [];
        snap.forEach((d) => items.push({ id: d.id, ...d.data() }));
        items.sort((a, b) => Number(b.timestamp || 0) - Number(a.timestamp || 0));
        onUpdate(items);
      },
      (err) => {
        console.log('[FirebaseService] Emergencies listener error:', err.message);
      }
    );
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
