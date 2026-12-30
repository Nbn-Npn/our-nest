import { NativeModules, PermissionsAndroid, Platform } from 'react-native';
import {
  RTCPeerConnection,
  RTCSessionDescription,
  RTCIceCandidate,
  mediaDevices,
  MediaStream,
} from 'react-native-webrtc';
import { Audio } from 'expo-av';
import {
  doc,
  collection,
  addDoc,
  getDoc,
  onSnapshot,
  updateDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from './firebase';

export type VoipConnectionState = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'failed' | 'closed';

interface IceServerConfig {
  urls: string | string[];
  username?: string;
  credential?: string;
}

const DEFAULT_STUN_SERVERS: IceServerConfig[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
];

const OPENRELAY_TURN_FALLBACK: IceServerConfig[] = [
  {
    urls: [
      'turn:openrelay.metered.ca:80',
      'turn:openrelay.metered.ca:443',
      'turn:openrelay.metered.ca:443?transport=tcp',
      'turns:openrelay.metered.ca:443?transport=tcp',
    ],
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
];

let cachedDynamicIce: { servers: IceServerConfig[]; expiresAt: number } | null = null;

async function resolveIceServers(): Promise<IceServerConfig[]> {
  const servers: IceServerConfig[] = [...DEFAULT_STUN_SERVERS];

  const envTurnUrl = process.env.EXPO_PUBLIC_TURN_URL?.trim();
  const envTurnUser = process.env.EXPO_PUBLIC_TURN_USERNAME?.trim();
  const envTurnCred = process.env.EXPO_PUBLIC_TURN_CREDENTIAL?.trim();
  if (envTurnUrl && envTurnUser && envTurnCred) {
    servers.push({
      urls: envTurnUrl.includes(',')
        ? envTurnUrl.split(',').map((u: string) => u.trim()).filter(Boolean)
        : envTurnUrl,
      username: envTurnUser,
      credential: envTurnCred,
    });
    return servers;
  }

  if (cachedDynamicIce && Date.now() < cachedDynamicIce.expiresAt) {
    return [...servers, ...cachedDynamicIce.servers];
  }

  // Primary: authenticated Firebase Cloud Function getTurnCredentials
  try {
    const getTurnFn = httpsCallable(functions, 'getTurnCredentials');
    const res: any = await Promise.race([
      getTurnFn({}),
      new Promise((_, reject) => setTimeout(() => reject(new Error('TURN timeout')), 3500)),
    ]);
    const rawList = Array.isArray(res?.data?.iceServers) ? res.data.iceServers : [];
    const valid = rawList.filter((s: any) => s && s.urls);
    if (valid.length > 0) {
      cachedDynamicIce = { servers: valid, expiresAt: Date.now() + 10 * 60 * 1000 };
      return [...servers, ...valid];
    }
  } catch {}

  const endpoint = process.env.EXPO_PUBLIC_TURN_ENDPOINT?.trim();
  if (endpoint) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 3000);
      const res = await fetch(endpoint, { signal: ctrl.signal });
      clearTimeout(timer);
      if (res.ok) {
        const data = await res.json();
        const rawList = Array.isArray(data) ? data : Array.isArray(data?.iceServers) ? data.iceServers : [];
        const valid = rawList.filter((s: any) => s && s.urls);
        if (valid.length > 0) {
          cachedDynamicIce = { servers: valid, expiresAt: Date.now() + 10 * 60 * 1000 };
          return [...servers, ...valid];
        }
      }
    } catch {}
  }

  return [...servers, ...OPENRELAY_TURN_FALLBACK];
}

class VoipCallEngineImpl {
  private pc: RTCPeerConnection | null = null;
  private localStream: MediaStream | null = null;
  private remoteStream: MediaStream | null = null;
  private unsubs: Array<() => void> = [];
  private activeCallId: string | null = null;
  private onState: ((s: VoipConnectionState) => void) | null = null;
  private isMuted = false;
  private isSpeaker = false;
  private iceRestartAttempted = false;
  private lastOfferSdp = '';
  private connectTimeout: ReturnType<typeof setTimeout> | null = null;

  private emit(state: VoipConnectionState) {
    this.onState?.(state);
  }

  private async prepareAudioSession(speakerOn: boolean) {
    if (Platform.OS === 'android') {
      const res = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
      if (res !== PermissionsAndroid.RESULTS.GRANTED) {
        throw new Error('Microphone permission is required for voice calls.');
      }
      NativeModules.OurNestSos?.setCallAudioMode?.(true, speakerOn);
      return;
    }
    const perm = await Audio.requestPermissionsAsync().catch(() => null);
    if (perm && !perm.granted) {
      throw new Error('Microphone permission is required for voice calls.');
    }
    await Audio.setAudioModeAsync({
      allowsRecordingIOS: true,
      playsInSilentModeIOS: true,
      staysActiveInBackground: true,
      shouldDuckAndroid: false,
      playThroughEarpieceAndroid: !speakerOn,
    }).catch(() => {});
  }

  private async acquireLocalAudio(): Promise<MediaStream> {
    const stream = await mediaDevices.getUserMedia({
      audio: true,
      video: false,
    });
    stream.getAudioTracks().forEach((track) => {
      track.enabled = !this.isMuted;
    });
    return stream as MediaStream;
  }

  private async attemptIceRestart(pc: RTCPeerConnection, circleId: string, callId: string) {
    if (this.iceRestartAttempted || this.activeCallId !== callId || this.pc !== pc) return;
    this.iceRestartAttempted = true;
    this.emit('reconnecting');
    try {
      const offer = await pc.createOffer({
        offerToReceiveAudio: true,
        offerToReceiveVideo: false,
        iceRestart: true,
      } as any);
      await pc.setLocalDescription(offer);
      const callRef = doc(db, 'circles', circleId, 'calls', callId);
      await updateDoc(callRef, {
        offer: {
          type: 'offer',
          sdp: offer.sdp || '',
          restartedAt: Date.now(),
        },
        updatedAt: serverTimestamp(),
      });
    } catch {
      this.emit('failed');
    }
  }

  private bindPeerConnectionEvents(
    pc: RTCPeerConnection,
    circleId: string,
    callId: string,
    role: 'caller' | 'callee'
  ) {
    const candColName = role === 'caller' ? 'callerCandidates' : 'calleeCandidates';
    const candCol = collection(db, 'circles', circleId, 'calls', callId, candColName);

    (pc as any).addEventListener('track', (event: any) => {
      if (event?.track) {
        try {
          event.track.enabled = true;
        } catch {}
      }
      if (event?.streams && event.streams[0]) {
        this.remoteStream = event.streams[0] as MediaStream;
      }
      if (Platform.OS === 'android') {
        NativeModules.OurNestSos?.setCallAudioMode?.(true, this.isSpeaker);
      }
    });

    (pc as any).addEventListener('icecandidate', (event: any) => {
      if (
        event?.candidate &&
        typeof event.candidate.candidate === 'string' &&
        event.candidate.candidate.length > 0
      ) {
        addDoc(candCol, {
          candidate: event.candidate.candidate,
          sdpMid: event.candidate.sdpMid ?? null,
          sdpMLineIndex:
            typeof event.candidate.sdpMLineIndex === 'number' ? event.candidate.sdpMLineIndex : null,
        }).catch(() => {});
      }
    });

    (pc as any).addEventListener('connectionstatechange', () => {
      const state = String((pc as any).connectionState || '');
      if (state === 'connected') {
        if (this.connectTimeout) {
          clearTimeout(this.connectTimeout);
          this.connectTimeout = null;
        }
        this.iceRestartAttempted = false;
        if (Platform.OS === 'android') {
          NativeModules.OurNestSos?.setCallAudioMode?.(true, this.isSpeaker);
        }
        this.emit('connected');
      } else if (state === 'connecting') {
        this.emit('connecting');
      } else if (state === 'disconnected') {
        this.emit('reconnecting');
      } else if (state === 'failed') {
        if (role === 'caller' && !this.iceRestartAttempted) {
          this.attemptIceRestart(pc, circleId, callId);
        } else {
          this.emit('failed');
        }
      } else if (state === 'closed') {
        this.emit('closed');
      }
    });

    (pc as any).addEventListener('iceconnectionstatechange', () => {
      const ice = String((pc as any).iceConnectionState || '');
      if (ice === 'connected' || ice === 'completed') {
        if (this.connectTimeout) {
          clearTimeout(this.connectTimeout);
          this.connectTimeout = null;
        }
        this.iceRestartAttempted = false;
        if (Platform.OS === 'android') {
          NativeModules.OurNestSos?.setCallAudioMode?.(true, this.isSpeaker);
        }
        this.emit('connected');
      } else if (ice === 'disconnected') {
        this.emit('reconnecting');
      } else if (ice === 'failed') {
        if (role === 'caller' && !this.iceRestartAttempted) {
          this.attemptIceRestart(pc, circleId, callId);
        } else {
          this.emit('failed');
        }
      }
    });
  }

  async startOutgoingCall(
    circleId: string,
    callId: string,
    onStateChange?: (state: VoipConnectionState) => void
  ): Promise<void> {
    await this.endCall();
    this.activeCallId = callId;
    this.isMuted = false;
    this.iceRestartAttempted = false;
    this.lastOfferSdp = '';
    this.onState = onStateChange || null;
    this.emit('connecting');

    const iceServers = await resolveIceServers();
    await this.prepareAudioSession(false);
    const stream = await this.acquireLocalAudio();
    this.localStream = stream;

    const pc = new RTCPeerConnection({
      iceServers,
      iceTransportPolicy: 'all',
      iceCandidatePoolSize: 4,
    } as any);
    this.pc = pc;
    this.bindPeerConnectionEvents(pc, circleId, callId, 'caller');
    stream.getTracks().forEach((track) => pc.addTrack(track, stream));

    const offer = await pc.createOffer({
      offerToReceiveAudio: true,
      offerToReceiveVideo: false,
    });
    await pc.setLocalDescription(offer);

    const callRef = doc(db, 'circles', circleId, 'calls', callId);
    await updateDoc(callRef, {
      offer: {
        type: 'offer',
        sdp: offer.sdp || '',
      },
      updatedAt: serverTimestamp(),
    });

    let lastAnswerSdp = '';
    let remoteSet = false;
    const queuedCandidates: any[] = [];

    const unsubCall = onSnapshot(callRef, async (snap) => {
      if (!this.pc || this.activeCallId !== callId) return;
      const data = snap.data();
      if (!data) return;
      const answerSdp = data.answer?.sdp;
      if (answerSdp && answerSdp !== lastAnswerSdp) {
        lastAnswerSdp = answerSdp;
        if (this.connectTimeout) clearTimeout(this.connectTimeout);
        this.connectTimeout = setTimeout(() => {
          if (this.activeCallId === callId && this.pc === pc) {
            const st = String((pc as any).iceConnectionState || '');
            if (st !== 'connected' && st !== 'completed') {
              if (!this.iceRestartAttempted) {
                this.attemptIceRestart(pc, circleId, callId);
              } else {
                this.emit('failed');
              }
            }
          }
        }, 15000);
        try {
          await pc.setRemoteDescription(
            new RTCSessionDescription({ type: 'answer', sdp: answerSdp })
          );
          remoteSet = true;
          while (queuedCandidates.length > 0) {
            const c = queuedCandidates.shift();
            await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
          }
        } catch {
          this.emit('failed');
        }
      }
    });
    this.unsubs.push(unsubCall);

    const calleeCandCol = collection(db, 'circles', circleId, 'calls', callId, 'calleeCandidates');
    const unsubCands = onSnapshot(calleeCandCol, (snap) => {
      if (!this.pc || this.activeCallId !== callId) return;
      snap.docChanges().forEach((change) => {
        if (change.type === 'added') {
          const d = change.doc.data();
          if (!d?.candidate) return;
          const candInit = {
            candidate: d.candidate,
            sdpMid: d.sdpMid ?? undefined,
            sdpMLineIndex: typeof d.sdpMLineIndex === 'number' ? d.sdpMLineIndex : undefined,
          };
          if (remoteSet) {
            pc.addIceCandidate(new RTCIceCandidate(candInit)).catch(() => {});
          } else {
            queuedCandidates.push(candInit);
          }
        }
      });
    });
    this.unsubs.push(unsubCands);
  }

  async acceptIncomingCall(
    circleId: string,
    callId: string,
    onStateChange?: (state: VoipConnectionState) => void
  ): Promise<void> {
    await this.endCall();
    this.activeCallId = callId;
    this.isMuted = false;
    this.iceRestartAttempted = false;
    this.lastOfferSdp = '';
    this.onState = onStateChange || null;
    this.emit('connecting');

    const iceServers = await resolveIceServers();
    await this.prepareAudioSession(false);
    const stream = await this.acquireLocalAudio();
    this.localStream = stream;

    const pc = new RTCPeerConnection({
      iceServers,
      iceTransportPolicy: 'all',
      iceCandidatePoolSize: 4,
    } as any);
    this.pc = pc;
    this.bindPeerConnectionEvents(pc, circleId, callId, 'callee');
    stream.getTracks().forEach((track) => pc.addTrack(track, stream));

    if (this.connectTimeout) clearTimeout(this.connectTimeout);
    this.connectTimeout = setTimeout(() => {
      if (this.activeCallId === callId && this.pc === pc) {
        const st = String((pc as any).iceConnectionState || '');
        if (st !== 'connected' && st !== 'completed') {
          this.emit('failed');
        }
      }
    }, 15000);

    const callRef = doc(db, 'circles', circleId, 'calls', callId);
    // Mark ACCEPTED immediately so fast taps never snap back to RINGING before caller's offer arrives
    await updateDoc(callRef, {
      status: 'ACCEPTED',
      updatedAt: serverTimestamp(),
    }).catch(() => {});

    let remoteSet = false;
    const queuedCandidates: any[] = [];

    const processOffer = async (offerSdp: string) => {
      if (!offerSdp || offerSdp === this.lastOfferSdp || !this.pc || this.activeCallId !== callId) return;
      this.lastOfferSdp = offerSdp;
      await pc.setRemoteDescription(new RTCSessionDescription({ type: 'offer', sdp: offerSdp }));
      remoteSet = true;
      while (queuedCandidates.length > 0) {
        const c = queuedCandidates.shift();
        await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
      }
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await updateDoc(callRef, {
        answer: {
          type: 'answer',
          sdp: answer.sdp || '',
          restartedAt: Date.now(),
        },
        status: 'ACCEPTED',
        updatedAt: serverTimestamp(),
      });
    };

    const initialSnap = await getDoc(callRef).catch(() => null);
    const initialOffer = initialSnap?.data()?.offer?.sdp;
    if (initialOffer) {
      await processOffer(initialOffer);
    }

    // Keep listening for updated offers (supports ICE restart recovery from caller)
    const unsubOffer = onSnapshot(callRef, async (snap) => {
      const offerSdp = snap.data()?.offer?.sdp;
      if (offerSdp && offerSdp !== this.lastOfferSdp) {
        await processOffer(offerSdp).catch(() => {
          this.emit('failed');
        });
      }
    });
    this.unsubs.push(unsubOffer);

    const callerCandCol = collection(db, 'circles', circleId, 'calls', callId, 'callerCandidates');
    const unsubCands = onSnapshot(callerCandCol, (snap) => {
      if (!this.pc || this.activeCallId !== callId) return;
      snap.docChanges().forEach((change) => {
        if (change.type === 'added') {
          const d = change.doc.data();
          if (!d?.candidate) return;
          const candInit = {
            candidate: d.candidate,
            sdpMid: d.sdpMid ?? undefined,
            sdpMLineIndex: typeof d.sdpMLineIndex === 'number' ? d.sdpMLineIndex : undefined,
          };
          if (remoteSet) {
            pc.addIceCandidate(new RTCIceCandidate(candInit)).catch(() => {});
          } else {
            queuedCandidates.push(candInit);
          }
        }
      });
    });
    this.unsubs.push(unsubCands);
  }

  setMuted(muted: boolean) {
    this.isMuted = muted;
    if (this.localStream) {
      this.localStream.getAudioTracks().forEach((track) => {
        track.enabled = !muted;
      });
    }
  }

  async setSpeaker(enabled: boolean) {
    this.isSpeaker = enabled;
    if (Platform.OS === 'android') {
      NativeModules.OurNestSos?.setCallAudioMode?.(true, enabled);
      return;
    }
    await Audio.setAudioModeAsync({
      allowsRecordingIOS: true,
      playsInSilentModeIOS: true,
      staysActiveInBackground: true,
      shouldDuckAndroid: false,
      playThroughEarpieceAndroid: !enabled,
    }).catch(() => {});
  }

  async endCall(): Promise<void> {
    if (this.connectTimeout) {
      clearTimeout(this.connectTimeout);
      this.connectTimeout = null;
    }
    this.unsubs.forEach((u) => {
      try { u(); } catch {}
    });
    this.unsubs = [];

    if (this.localStream) {
      try {
        this.localStream.getTracks().forEach((t) => {
          try { t.stop(); } catch {}
        });
      } catch {}
      this.localStream = null;
    }
    this.remoteStream = null;

    if (this.pc) {
      try { this.pc.close(); } catch {}
      this.pc = null;
    }

    this.activeCallId = null;
    this.isMuted = false;
    this.isSpeaker = false;
    this.iceRestartAttempted = false;
    this.lastOfferSdp = '';
    this.emit('idle');
    this.onState = null;

    if (Platform.OS === 'android') {
      NativeModules.OurNestSos?.setCallAudioMode?.(false, false);
      return;
    }
    await Audio.setAudioModeAsync({
      allowsRecordingIOS: false,
      playsInSilentModeIOS: true,
      staysActiveInBackground: false,
      shouldDuckAndroid: true,
      playThroughEarpieceAndroid: false,
    }).catch(() => {});
  }
}

export const VoipCallEngine = new VoipCallEngineImpl();
