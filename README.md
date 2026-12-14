# GuardianNet: Enterprise-Grade Family, Child & Pet Safety Platform

[![Platform](https://img.shields.io/badge/Platforms-iOS%20%7C%20Android-blue.svg)](#)
[![Stack](https://img.shields.io/badge/Mobile-React%20Native%20%2F%20Expo-61DAFB.svg)](#)
[![Backend](https://img.shields.io/badge/Backend-Golang%201.23-00ADD8.svg)](#)
[![Spatial](https://img.shields.io/badge/Spatial-Uber%20H3%20Res--10-8B5CF6.svg)](#)

---

## 1. System Performance SLAs & Target Thresholds

| Performance Metric | Target SLA / Threshold | Engineering & Algorithmic Strategy |
| :--- | :--- | :--- |
| **Location Telemetry Latency** | **< 800ms** (P99 Edge-to-Client) | WebSockets, gRPC, Redis H3 Spatial Caching |
| **Geofence Breach Notification** | **< 1.5 seconds** (Event-to-Push) | Two-Tier H3 Res-10 Screening + PostGIS Pipeline |
| **Crash Detection Latency** | **< 300ms** Edge Classification | On-device TFLite Decision Tree + 100 Hz Buffer |
| **Evasion / Tamper Alert Ping** | **< 500ms** (Local Event to Gateway) | OS Intent Intercept + 32-byte Last-Gasp Binary Packet |
| **Emergency Voice Override** | **< 1.0 second** Auto-Connect | PushKit / CallKit (iOS) & FCM Full-Screen Intent (Android) |
| **Ambient Audio Stream Latency** | **< 1.5 seconds** P2P Connection | Background WebRTC (DTLS-SRTP, Opus 24 kbps VBR) |
| **Emergency SOS Delivery** | **< 2.0 seconds** Omni-Channel | APNs Critical Alerts + Twilio Fallback Voice/SMS |
| **Mobile Battery Consumption** | **< 3% battery drop per 24 hours** | Motion-triggered adaptive sensor sampling |
| **Ingestion Throughput** | **100,000 pings/sec** | Partitioned Apache Kafka / Redpanda Cluster |

---

## 2. Monorepo Architecture Layout

```
d:\project\safe family\
├── apps/
│   └── mobile/                       # Cross-Platform React Native (iOS & Android)
│       ├── src/
│       │   ├── core/
│       │   │   ├── LocationEngine.ts      # Adaptive sampling matrix (Stationary, Walking, Driving)
│       │   │   ├── MotionManager.ts       # Accelerometer variance activity classifier
│       │   │   ├── SensorRingBuffer.ts    # 100 Hz rolling 10-second ring buffer (1000 samples)
│       │   │   └── AntiTamperManager.ts   # Intent intercept & 32-byte Last-Gasp dense binary packet
│       │   ├── crash/
│       │   │   └── CrashDetector.ts       # Peak G-force (>=3.0g), Δv integration, TFLite classifier
│       │   ├── emergency/
│       │   │   ├── EmergencyVoiceOverride.ts # CallKit & FCM Full-Screen speakerphone override
│       │   │   └── WebRTCManager.ts       # P2P DTLS-SRTP encrypted ambient audio stream (Opus 24kbps)
│       │   ├── telemetry/
│       │   │   └── TelemetryClient.ts     # Resilient WebSocket pipeline with offline queueing
│       │   ├── context/
│       │   │   └── GuardianContext.tsx    # Reactive context coordinating all safety subsystems
│       │   ├── ui/                        # Decoupled UI layer (Ready for custom UI replacement!)
│       │   │   ├── screens/               # MapScreen, CircleScreen, GeofenceScreen, SettingsScreen, CrashAlarmModal, EmergencySOSModal
│       │   │   ├── components/            # TelemetryPill, MemberCard, SOSButton
│       │   │   └── theme/                 # Design tokens and theme colors
│       │   └── types/                     # Shared TypeScript domain models
│       ├── android/                       # Native Android manifest, Foreground Service, IntentReceiver
│       └── ios/                           # Native iOS CoreLocation, AntiTamper, CallKit, AVAudioSession
├── services/
│   └── backend/                           # Golang Microservices
│       ├── cmd/
│       │   ├── gateway/                   # Ingestion Gateway (REST, WebSocket, 32-byte Last-Gasp parser)
│       │   ├── geofence/                  # Two-Tier Geofence Engine (H3 Res-10 O(1) + PostGIS)
│       │   └── emergency/                 # SOS Dispatcher & PushKit/FCM Full-Screen coordinator
│       └── internal/                      # Domain models, Redis spatial cache, WebRTC signaling
├── shared/
│   ├── proto/                             # Protocol Buffer v3 schemas (telemetry.proto, emergency.proto, tamper.proto)
│   └── types/                             # Generated shared types
├── pipelines/
│   └── flink/                             # Apache Flink 1.19+ streaming anomaly jobs
└── infra/
    ├── db/                                # PostgreSQL 16 + PostGIS & TimescaleDB migrations
    ├── terraform/                         # AWS EKS 1.30, Redis 7.2 ElastiCache, Aurora PostGIS
    └── docker-compose.yml                 # Local development container orchestration
```

---

## 3. UI Replacement & Customization Guide

The UI in `apps/mobile/src/ui/` is **strictly decoupled** from the core safety services and state machine:
- All core functions, real-time telemetry, crash detection alarms, and emergency overrides are accessed via the reactive `useGuardian()` hook from `src/context/GuardianContext.tsx`.
- When you are ready to drop in your custom UI:
  1. Replace the files in `apps/mobile/src/ui/screens/` and `apps/mobile/src/ui/components/`.
  2. Simply import `useGuardian()` to access all capabilities:
     ```tsx
     const {
       currentLocation,
       currentMotionState,
       telemetryLatencyMs,
       members,
       geofences,
       isCrashAlarmActive,
       isSOSActive,
       triggerSOS,
       cancelSOS,
       cancelCrashAlarm,
       triggerParentVoiceOverride,
       startAmbientAudio,
     } = useGuardian();
     ```
  3. No modification is required in `src/core/`, `src/crash/`, `src/emergency/`, or `src/telemetry/`.

---

## 4. How to Run

### Mobile App (React Native):
```bash
cd apps/mobile
npm install
npm run start
# For Android: npm run android
# For iOS: npm run ios
```

### Local Backend Infrastructure:
```bash
# Start PostgreSQL PostGIS, TimescaleDB, and Redis
docker compose -f infra/docker-compose.yml up -d
```
