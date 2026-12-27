# OUR NEST — End-to-End Backend Readiness Audit

> [!NOTE]
> **Implementation Status (Updated after Phase 1 & Phase 2 deploys to `safefamily-safety-app`):**
> **Completed & Live in Production:**
> - **Security Rules (`firestore.rules`, `storage.rules`):** Unblocked Family Hub/Senior Care (`prescriptions`, `seniorSuggestions`, `seniorHistory`, `budget.subscriptions`), VoIP `restartedAt`, `drivingTrips` (`distanceMiles`, `highSpeed`, `accidents`, `routePoints`), restricted `/users/{uid}` read to owner, blocked member `isOrganizer` self-escalation, fixed hazard merge updates, added `isCircleMember` checks + `avatars`/`documents`/`gallery`/`recipes`/`prescriptions`/`notes` Storage folders, added `fcmTokens`, `routeDays`, `memberStates`, `settings` (w/ strict schema validator), and `entitlements` (server write-only).
> - **Cloud Storage Uploads:** Wired for Profile Avatars (no base64), Prescriptions, Documents Vault, Recipes, Gallery, and Note attachments.
> - **Live Cloud Functions v2 (17 deployed on Node.js 22, `us-central1`):** `onEmergencyCreated`, `onCallCreated`, `onAlertCreated` (SOS deduped + preference-filtered + APNs), `onMessageCreated`, `onLocationUpdated` (live Guest Pass fan-out + server-side Geofence enter/exit alerts), `joinCircleByInviteCode`, `leaveCircle`, `deleteCircle`, `deleteUserAccountData`, `checkOverdueSafetyTimers`, `checkOverdueElderlyCheckIns` (timezone-aware), `cleanupExpiredData` (daily TTL), `aiFamilyAssistant` (multimodal Gemini 2.5 Flash), `getSubscriptionEntitlements`, `getWeatherAndAlerts` (cached proxy), `getRoadRoute` (cached proxy), and `getTurnCredentials`.
> - **Client Reliability:** Dead `192.168.110.152:8080` LAN API gated off by default; headless `BackgroundLocationTask` enforces Ghost Mode; Firestore `clearChatMessages` replaces dead LAN clear; multi-device `fcmTokens`, `routeDays` cloud sync, and notification preference/timezone sync active; `guest.html` upgraded to real-time `onSnapshot`; `VoipCallEngine` wired to `getTurnCredentials`.
>
> **Remaining External / Optional Configuration:**
> - Set `GEMINI_API_KEY` secret on Functions for live cloud Gemini voice/text AI (`firebase functions:secrets:set GEMINI_API_KEY`).
> - Provision dedicated production TURN credentials (`TURN_URL`, `TURN_USERNAME`, `TURN_CREDENTIAL`).
> - Connect Google Play Billing / RevenueCat webhook to write `/users/{uid}/entitlements/subscription`.
> - Enable Firebase App Check (Play Integrity / App Attest) before Play Store production rollout.
> - Optional: migrate monolithic `/circles/{circleId}/hub/state` doc into per-feature subcollections once approaching 1 MiB scale.

## Executive Summary & Architecture Snapshot

The repository (`d:\project\safe family`) currently has **two competing backend layers**:
1. **Firebase (Active Cloud Backend — Partially Deployed/Wired):**
   - `firebase.json`, `firestore.rules` (1,567 lines), `firestore.indexes.json` (2 composite indexes), `storage.rules` (23 lines), `functions/index.js` (5 Cloud Functions v2), and `public/` (Hosting: `guest.html`, `delete-account.html`, `privacy.html`, `index.html`).
   - Used by `apps/mobile/src/core/firebase.ts` (1,448 lines) and `apps/mobile/src/core/VoipCallEngine.ts`.
2. **Legacy / Unhosted Local Prototypes (Dead in Production):**
   - `services/server/` (Node/Express + Prisma SQLite) and `services/backend/` (Go + Redis/PostGIS/TimescaleDB), plus `infra/` (Docker/Terraform/SQL schemas).
   - `apps/mobile/src/core/api.ts` still hardcodes `http://192.168.110.152:8080` / `ws://192.168.110.152:8080`, and `GuardianContext.tsx`, `TelemetryClient.ts`, `WebRTCManager.ts`, `AntiTamperManager.ts`, `FamilyHubService.ts`, and `AiAndWeatherModals.tsx` still fire requests against it and silently swallow failures.

> [!CAUTION]
> **Critical Finding:** Even on the active Firebase backend, **three silent `PERMISSION_DENIED` schema mismatches** in `firestore.rules` currently break **Family Hub sync (100% of hub features)**, **VoIP call answering/ICE restarts**, and **live GPS location publishing whenever a user uploads a custom profile photo**. In addition, severe security rule gaps allow unauthorized circle joins and cross-user PII/FCM token reads, and all non-chat media stores local `file://` or base64 URIs instead of Firebase Storage.

---

## Feature-by-Feature Current State Matrix

| Feature / Module | Primary Files | Current State | Key Backend Gap |
|---|---|---|---|
| **Auth (Email/Password, Google, Reset, Delete Account)** | `firebase.ts`, `AuthScreen.tsx`, `GuardianContext.tsx` | **Cloud-backed (Partial)** | `deleteCurrentAccount` & `deleteCircle` never remove UID from `circles/{id}.memberIds` or clean up subcollections/inviteCodes. No custom claims/roles. |
| **Circles & Invite Codes / QR Join** | `firebase.ts:347-509`, `CircleSetupScreen.tsx`, `CircleScreen.tsx` | **Cloud-backed (Insecure)** | `firestore.rules:1159` lets ANY authenticated user create `/circles/{id}/members/{uid}` without an invite code, and set `isOrganizer: true` on create. |
| **Live GPS Tracking & Background Location** | `firebase.ts:658-787`, `BackgroundLocationTask.ts`, `GuardianContext.tsx:1352-1538` | **Cloud-backed (Broken w/ custom avatar)** | Base64 avatar breaks `publishLocation` (`size() <= 500`). Headless background task bypasses Ghost Mode fuzzing and skips geofence/low-battery checks. |
| **Ghost Mode / Privacy Modes** | `GhostModeModal.tsx`, `GuardianContext.tsx:516-528,1397-1424` | **Partial Firestore + Local** | `mode` (`exact`/`zone_only`/`fuzzy`) and `expiresAt` only in AsyncStorage; headless background task ignores Ghost Mode completely. |
| **Emergency SOS & Crash Detection** | `EmergencySOSModal.tsx`, `CrashAlarmModal.tsx`, `GuardianContext.tsx:2276-2339`, `functions/index.js:66-95` | **Cloud-backed (Partial)** | Duplicate FCM pushes (`onEmergencyCreated` + `onAlertCreated`). No iOS APNs critical alert payload. SOS ambient audio (`WebRTCManager.ts`) is a fake stub over dead LAN WS. |
| **Parent Voice Override / Ambient Audio** | `EmergencyAudioModal.tsx`, `WebRTCManager.ts`, `EmergencyVoiceOverride.ts` | **Stub / Dead LAN WS** | `WebRTCManager.ts:113` sends hardcoded dummy SDP to `ws://192.168.110.152:8080/ws/signaling`. Hardcoded `'user-parent-1'` target in `GuardianContext.tsx:2318`. |
| **In-App VoIP Calling (WebRTC)** | `VoipCallEngine.ts`, `CallModal.tsx`, `firebase.ts:979-1056`, `functions/index.js:97-129,209-247` | **Broken in Firestore Rules** | `VoipCallEngine.ts:143,344` writes `restartedAt` inside `offer`/`answer`, rejected by `isValidSdpDescription` (`hasOnly(['type','sdp'])`). Never calls `getTurnCredentials` Cloud Function; uses public OpenRelay fallback. |
| **Geofences (Safe & Danger Zones)** | `GeofenceScreen.tsx`, `AddPlaceModal.tsx`, `firebase.ts:790-857` | **Partial Cloud** | Evaluated client-side only in foreground (`GuardianContext.tsx:1453-1517`); never triggers when app is killed/backgrounded. Any member (even child) can delete/edit zones. |
| **Alerts Feed & Push Notifications** | `AlertsScreen.tsx`, `NotificationService.ts`, `functions/index.js:131-164` | **Cloud-backed (Partial)** | Single `fcmToken` per user (multi-device overwrites). No APNs/iOS config. No per-user notification preference filtering server-side. |
| **Family Chat (Group + DM + Photo + Voice)** | `InboxModal.tsx`, `firebase.ts:860-976`, `functions/index.js:166-207`, `storage.rules` | **Cloud-backed (Security Gap)** | `storage.rules` allows ANY signed-in user (even non-members) to read/write any circle's `chat_media`/`chat_audio`. `clearMessages` doesn't delete from Firestore. |
| **Driving Telematics, Route Playback & 15-Day Timeline** | `TravelTrackingService.ts`, `DrivingReportModal.tsx`, `DrivingRouteMapModal.tsx`, `RoutePlaybackModal.tsx`, `TimelineHistoryModal.tsx`, `MemberHeatmapModal.tsx` | **Mostly Local-Only AsyncStorage** | `breadcrumbs`, `activityLogs`, `customTimelineEvents`, and `trip.routePoints` are local-only (`recordCloudTrip` strips `routePoints`!). `getDayActivityLogs` returns `[]` for other members. No TTL/scheduled cleanup for 15/30-day history. |
| **Anti-Tamper (Airplane Mode / Location Off / Shutdown)** | `AntiTamperManager.ts`, `GuardianContext.tsx:1603-1681` | **Local / Dead LAN HTTP** | Posts 32-byte last-gasp to dead LAN IP. When airplane mode is toggled, device is offline so Firestore alert queues locally; no server-side presence/heartbeat watchdog. |
| **Walk-Home / Transit Guard Timers** | `StandoutSafetyModals.tsx`, `GuardianContext.tsx:2478-2572`, `firebase.ts:1139-1178` | **Partial Cloud (No Server Escalation)** | No server-side scheduled/Cloud Task escalation if phone dies or closes! `safePin` stored plaintext in Firestore and checked client-side. |
| **Temporary Guest Passes** | `StandoutSafetyModals.tsx`, `GuardianContext.tsx:2574-2632`, `firebase.ts:1265-1335`, `public/guest.html` | **Static Snapshot (Not Live)** | Lat/lng written ONCE at creation to `/guestPasses/{token}`, never updated as user moves; `guest.html` uses one-shot `getDoc` instead of `onSnapshot`. |
| **Elderly Care (Check-Ins, Prescriptions, History, Suggestions)** | `ElderlyCareModal.tsx`, `firebase.ts:1181-1215`, `FamilyHubService.ts` | **Broken Sync + Local-Only Alarms** | `prescriptions`, `seniorSuggestions`, `seniorHistory` rejected by `firestore.rules:848`. No server-side overdue check-in scheduler. Medicine alarms local-only on creator's device. Prescription `photoUri` is local `file://`. |
| **Family Hub (Lists, Calendar, Budget, Subscriptions, Meals, Pantry, Timetable, Notes, Tasks, ICE)** | `FamilyHubService.ts`, `ListsAndCalendarModals.tsx`, `BudgetAndDocsModals.tsx`, `PantryModal.tsx`, `NotesModal.tsx`, `SpecialDaysAndMealsModals.tsx`, `AppControlAndTasksModals.tsx` | **BROKEN in Firestore (100% Rejected)** | All 19 hub modules crammed into 1 doc `/circles/{id}/hub/state` -> rejected by `isValidHubDoc` (`hasOnly` missing `prescriptions`/`seniorSuggestions`/`seniorHistory`), 1 MiB doc limit risk, whole-doc overwrite conflicts. |
| **Documents Vault, Recipes & Family Gallery** | `BudgetAndDocsModals.tsx:778-801`, `TimetableRecipesGalleryModals.tsx:378-401,710-725` | **Broken Sync + Local `file://` URIs** | All images/photos stored as local `file://` URIs (`imageUri` / `uri`), invisible to other family members. `storage.rules` blocks all non-chat paths. |
| **Kid App Controls & Screen Time** | `AppControlAndTasksModals.tsx`, `AppBlockerService.ts`, `GuardianContext.tsx:1232-1240` | **Broken Sync + No Role Lock** | Stored inside broken `hub/state` doc. No role restriction preventing a child from disabling their own rules or approving own chore rewards. |
| **Paired Devices (Watch/Tag/OBD/Tracker)** | `DeviceDetailModal.tsx`, `CircleScreen.tsx`, `firebase.ts:1338-1377` | **Partial Cloud** | `pingDevice` and `sendDeviceTelemetry` only call dead `ApiService`, never write `healthSummary`/`fallDetected` to Firestore. |
| **Neighborhood Hazards & Weather** | `AiAndWeatherModals.tsx`, `WeatherService.ts`, `firebase.ts:1218-1252` | **Partial Cloud + Direct Public API** | Weather calls Open-Meteo directly from client (no severe-weather push alerts). `saveHazard` writes `createdAt: serverTimestamp()` on merge, breaking updates under `firestore.rules:1428`. |
| **AI Family Assistant & Pulse** | `AiAndWeatherModals.tsx`, `GuardianContext.tsx:1088-1102,2796-2816` | **Local Regex / Dead LAN API** | Calls dead `ApiService.parseAiText` / `getAiFamilyPulse`. No Gemini Cloud Function; attached flyer/receipt images are never OCR'd/analyzed. |
| **Profile Avatars** | `ProfileModal.tsx:132-206`, `firebase.ts:319-344` | **Broken (Base64 > 500 chars)** | Camera/gallery picks base64 data URI -> rejected by `firestore.rules` (`avatarUrl.size() <= 500`) on user, member, AND live location writes. |
| **Widgets & Home Screen** | `WidgetsModal.tsx`, `WidgetSyncService.ts` | **Local-Only AsyncStorage** | Widget preferences stored in `@safefamily_widgets_v1` (device-local, acceptable if intended per-device). |
| **Fun Games** | `FunGamesModal.tsx` | **Static UI Stub** | Hardcoded catalog (`GAME_CATALOG`), no multiplayer room/matchmaking backend or Firestore/RTDB game state. |
| **Subscriptions / Plans / Paywall** | None found in `apps/mobile/src/` | **Not Implemented** | No RevenueCat/Google Play Billing/Apple IAP, no `plan`/`entitlements` doc, no server-side feature gating (e.g. 15/30-day history, unlimited geofences). |
| **Google Calendar OAuth Sync** | None found in `ListsAndCalendarModals.tsx` | **Not Implemented** | Calendar is purely manual in-app events; no Google Calendar OAuth token exchange or 2-way sync Cloud Function. |

---

## P0 — Critical / Core Safety & Blocking Bugs (Fix Immediately)

### 1. Fix 3 Silent Firestore Rule Rejections Breaking Core Features
- **Profile Avatar Base64 Breaking Live GPS Tracking:**
  - *Where:* `apps/mobile/src/ui/screens/ProfileModal.tsx:149-155,194-200`, `GuardianContext.tsx:1444`, `firestore.rules:509,584-585,650+`.
  - *Fix:* Upload cropped avatar JPEGs to Firebase Storage at `users/{uid}/avatar.jpg` (with `storage.rules` allowing owner write, max 2 MB, `image/*`), and store only the HTTPS download URL (`< 500` chars) in `/users/{uid}`, `/circles/{circleId}/members/{uid}`, and `/circles/{circleId}/locations/{uid}`. Never store `data:image/...` base64 in Firestore.
- **VoIP Call Answering & ICE Restart Blocked by Rules:**
  - *Where:* `apps/mobile/src/core/VoipCallEngine.ts:140-145,341-345` vs `firestore.rules:979-986`.
  - *Fix:* Either remove `restartedAt` from `offer`/`answer` in `VoipCallEngine.ts` or allow optional `restartedAt` (number) in `isValidSdpDescription` in `firestore.rules`.
- **100% of Family Hub Writes Rejected by Rules:**
  - *Where:* `apps/mobile/src/core/firebase.ts:1117-1119` (`prescriptions`, `seniorSuggestions`, `seniorHistory`) vs `firestore.rules:847-855` (`isValidHubDoc` `allowedKeys` omits all 3).
  - *Fix:* Short-term, add those 3 keys (and `budget.subscriptions`) to `isValidHubDoc`; long-term (P1), split the monolithic `hub/state` doc into per-feature subcollections.

### 2. Close Critical Firestore & Storage Security Vulnerabilities
- **Unauthorized Circle Join & Organizer Privilege Escalation (`firestore.rules:1158-1163`):**
  - Currently `match /circles/{circleId}/members/{memberId}` allows `create` if `request.auth.uid == memberId` with NO invite-code verification and NO check that `isOrganizer == false` for non-creators. Any user with a `circleId` can self-join and elevate to organizer.
  - *Fix:* Move circle join to a **Callable Cloud Function (`joinCircleByInviteCode`)** using Firebase Admin SDK: validate `/inviteCodes/{code}` (optionally with expiry/max-uses/rate-limit), atomically create `/circles/{circleId}/members/{uid}` (`isOrganizer: false`), append UID to `circles/{circleId}.memberIds`, and create `/users/{uid}/circles/{circleId}`. Then lock `members/{memberId}` client `create` to creator-only (or deny client create completely).
- **Cross-User PII & FCM Token Exposure (`firestore.rules:1081-1083`):**
  - `match /users/{userId} { allow read: if isAuthenticated(); }` exposes every user's `email`, `phone`, `birthday`, and `fcmToken` to any authenticated account globally.
  - *Fix:* Restrict `/users/{userId}` `read` to `isOwner(userId)` only (or move `fcmTokens` to `/users/{userId}/private/tokens` readable only by owner & Admin SDK). Circle members already read display metadata from `/circles/{circleId}/members/{memberId}`.
- **Unscoped Cloud Storage Rules (`storage.rules:5-17`):**
  - `circles/{circleId}/chat_media` and `chat_audio` only check `request.auth != null`, NOT circle membership.
  - *Fix:* Use Firestore cross-service rules in `storage.rules`:
    `firestore.exists(/databases/(default)/documents/circles/$(circleId)/members/$(request.auth.uid))`
    and add scoped paths for avatars, documents, gallery, prescriptions, and recipes.

### 3. Role-Based Access Control (RBAC) & Circle Lifecycle Integrity
- **Hardcoded Role (`GuardianContext.tsx:398`):** `const [userRole] = useState<UserRole>(UserRole.PARENT);` — never derives role from `userProfile.role` or `/circles/{circleId}/members/{uid}`.
- **No Parent/Organizer Enforcement in `firestore.rules`:** Children can currently delete geofences (`:1199`), resolve/delete SOS emergencies (`:1244`), disable their own Kid App Controls (`:1343`), approve their own chore rewards, or delete safety timers/elderly check-ins.
  - *Fix:* Enforce `isCircleOrganizer(circleId)` (or `memberRole in ['Parent', 'Mom', 'Dad', 'Guardian', 'Organizer']`) on destructive/admin writes (geofence delete, kidAppControls write, task reward approval, circle delete, removing other members).
- **Incomplete Leave Circle / Delete Account Cleanup (`firebase.ts:287-316,499-509`):**
  - Leaving a circle or deleting an account does NOT remove the UID from `circles/{circleId}.memberIds` (causing ghost FCM pushes and stale membership) and deleting a circle leaves orphaned subcollections and `/inviteCodes/{code}`.
  - *Fix:* Implement `leaveCircle`, `deleteCircle`, and `deleteAccount` **Cloud Functions** (or `onDocumentDeleted` trigger on `circles/{circleId}/members/{uid}` + `circles/{circleId}`) to atomically `arrayRemove(uid)` from `memberIds`/`organizerIds`, recursively delete circle subcollections + Storage folder + `/inviteCodes/{code}` when a circle is deleted, and remove `/users/{otherUid}/circles/{circleId}` links.

### 4. Core Safety Server-Side Reliability (SOS, Walk-Home, Background Geofences, Anti-Tamper)
- **Duplicate SOS Push Notifications & Missing iOS APNs (`functions/index.js:66-164`):**
  - `GuardianContext.triggerSOS` writes to BOTH `emergencies` and `alerts`, firing both `onEmergencyCreated` and `onAlertCreated`.
  - *Fix:* Deduplicate (suppress `onAlertCreated` push when `type == 'sos'`, or have `onEmergencyCreated` create the alert doc server-side) and add `apns` critical-alert / sound / interruption-level payloads for iOS.
- **Background Location Ghost Mode & Geofence Gaps (`BackgroundLocationTask.ts:137-148`):**
  - Headless background task publishes raw exact GPS (leaking location when Ghost Mode is ON) and skips geofence enter/exit + low-battery detection.
  - *Fix:* Either evaluate geofences server-side in a Firestore `onDocumentWritten('circles/{circleId}/locations/{memberId}')` Cloud Function (tracks previous zone state per member in `/circles/{circleId}/memberStates/{uid}` and publishes arrival/departure/danger alerts + timeline events reliably even when the phone is backgrounded) AND read `@safefamily_ghost_mode` in `BackgroundLocationTask.ts` before publishing.
- **Walk-Home Guard Auto-Escalation (`StandoutSafetyModals.tsx`, `firebase.ts:1139-1178`):**
  - Currently zero server-side escalation if the user's phone dies or loses signal.
  - *Fix:* Add a **Scheduled Cloud Function** (every 1 minute via Cloud Scheduler) or **Cloud Tasks** delayed execution triggered on `safetyTimers` creation: query `status == 'ACTIVE'` and `expiresAt <= now` -> set `status: 'ESCALATED'`, publish critical SOS alert, and push high-priority FCM to all circle members. Also hash `safePin` and verify via callable function instead of plaintext in Firestore.
- **Anti-Tamper / Offline / Airplane Mode Presence Detection (`AntiTamperManager.ts`):**
  - A phone entering airplane mode cannot send an HTTP/Firestore alert until reconnected.
  - *Fix:* Store `lastHeartbeatAt` / `lastSeen` on `/circles/{circleId}/locations/{uid}` and run a scheduled presence check (or RTDB `onDisconnect()` presence mirror) to detect unexpected prolonged offline/tamper states when a member is actively moving or has an active Walk-Home timer.
- **SOS Ambient Audio / Parent Voice Override (`WebRTCManager.ts`, `GuardianContext.tsx:2318,2341-2362`):**
  - Currently a non-functional stub pointing to dead LAN WebSocket `ws://192.168.110.152:8080/ws/signaling` with hardcoded `'user-parent-1'`.
  - *Fix:* Rebuild on top of the existing Firestore WebRTC signaling (`VoipCallEngine.ts` pattern under `/circles/{circleId}/emergencies/{id}/audioSessions`) + `getTurnCredentials` Cloud Function, or remove the stubbed UI until implemented.

---

## P1 — Real-Time Family Sync, Media Storage & Multi-Device Conflict Resolution

### 1. Refactor Monolithic Family Hub Document into Subcollections
- *Problem:* `FamilyHubService.ts` + `firebase.ts:1097-1136` store all 19 Family Hub modules in a single Firestore document `/circles/{circleId}/hub/state`.
  - **1 MiB Firestore document limit** will be exceeded by documents/gallery/budget/recipes/tasks.
  - **Last-write-wins overwrites:** `setDoc(hubRef, payload, { merge: true })` replaces entire arrays (`lists`, `calendar`, `pantry`, `tasks`, `notes`, `budget.transactions`), causing silent data loss when two family members edit offline or concurrently.
  - `FamilyHubService.syncFromCloud` (`:415`) still calls dead `ApiService.getHubData` instead of Firestore.
- *Required Schema Migration:* Split into per-module subcollections under `/circles/{circleId}/`:
  - `lists/{listId}` (with `items` map keyed by `itemId` or `lists/{listId}/items/{itemId}` for atomic toggles)
  - `calendarEvents/{eventId}`, `tasks/{taskId}`, `pantry/{itemId}`, `notes/{noteId}` (with `sharedWith` security rule enforcement so `['PRIVATE']` notes are actually private!), `budgetTransactions/{txId}`, `budgetSubscriptions/{subId}`, `budgetMeta/config`, `documents/{docId}`, `recipes/{recipeId}`, `gallery/{itemId}`, `timetable/{entryId}`, `specialDays/{dayId}`, `meals/{dayKey}`, `iceCards/{cardId}`, `kidAppControls/{kidId}`, `prescriptions/{rxId}`, `seniorSuggestions/{sugId}`, `seniorHistory/{histId}`.
  - Enable Firestore offline persistence on mobile so concurrent offline edits merge at the individual document level instead of clobbering sibling arrays.

### 2. Cloud Storage Upload Pipeline for All Non-Chat Media
- *Problem:* Only `InboxModal.tsx` (`uploadChatImage`, `uploadChatAudio`) uploads to Firebase Storage. All other features save local `file://` or base64 URIs, which **fail to render on other family members' devices**:
  - **Profile Avatars:** `ProfileModal.tsx:154,199` (base64 data URI) -> migrate to `users/{uid}/avatar.jpg`
  - **Documents Vault:** `BudgetAndDocsModals.tsx:781,801` (`file://`) -> migrate to `circles/{circleId}/documents/{docId}.jpg`
  - **Family Gallery:** `TimetableRecipesGalleryModals.tsx:725` (`file://`) -> migrate to `circles/{circleId}/gallery/{itemId}.jpg` (+ video support if added)
  - **Recipe Photos:** `TimetableRecipesGalleryModals.tsx:383,401` (`file://`) -> migrate to `circles/{circleId}/recipes/{recipeId}.jpg`
  - **Prescription Photos:** `ElderlyCareModal.tsx:196,199,235` (`file://`) -> migrate to `circles/{circleId}/prescriptions/{rxId}.jpg`
  - **Chat Image Fallback:** `firebase.ts:870` falls back to returning local `file://` URI on upload error (broken for recipients).
- *Required Backend Work:*
  - Add `uploadCircleMedia(circleId, folder, uri, contentType)` helper in `firebase.ts` (with image compression/resize before upload).
  - Expand `storage.rules` with circle-membership checks and per-folder size/MIME limits (e.g., 10 MB images, 50 MB gallery videos, 2 MB avatars).
  - Add Firestore `onDocumentDeleted` cleanup triggers to delete associated Storage blobs when a gallery item, document, recipe, or prescription is deleted.

### 3. Cloud Sync for Travel History, Driving Routes & Activity Logs
- *Problem:* `TravelTrackingService.ts` stores `breadcrumbs`, `activityLogs`, `customTimelineEvents`, and `trip.routePoints` strictly in local `AsyncStorage`.
  - `firebase.ts:1059-1081` (`recordCloudTrip`) strips `routePoints`, so other family members cannot view a member's driving route map or playback.
  - `TravelTrackingService.ts:1151-1153` (`getDayActivityLogs`) returns `[]` for any member other than self.
  - `TravelTrackingService.ts:958-982` (`flushSyncQueue`) drops intermediate offline GPS pings (only pushes the last ping to Firestore and sends the batch to dead `ApiService`).
- *Required Backend Work:*
  - Add subcollections:
    - `/circles/{circleId}/trips/{tripId}` (add downsampled `routePoints` array or subcollection `routeChunks/{chunkId}` + `startAddress`/`endAddress`/`highSpeed`; update `isValidDrivingTrip` in `firestore.rules`).
    - `/circles/{circleId}/routeDays/{uid}_{YYYY-MM-DD}` (daily downsampled breadcrumbs + activity segments so family members can view each other's 15-day Route Playback, Activity Routes, and Heatmap).
  - Add composite indexes in `firestore.indexes.json` for:
    - `timeline`: `(userId ASC, timestamp DESC)` *(exists)*
    - `trips`: `(userId ASC, createdAt DESC)` *(exists)*
    - `routeDays`: `(userId ASC, dateKey DESC)` *(needed)*
    - `safetyTimers`: `(status ASC, expiresAt ASC)` *(collectionGroup index needed for scheduled escalation)*
    - `elderlyCheckIns`: `(enabled ASC, status ASC)` *(collectionGroup index needed for scheduled overdue checks)*
    - `messages`: `(threadId ASC, timestamp DESC)` *(needed if querying DM vs group threads efficiently)*
  - Update `flushSyncQueue` to batch-write offline breadcrumbs into `routeDays` in Firestore.

### 4. Make Guest Passes Truly Live
- *Problem:* `firebase.ts:1299-1315` writes lat/lng once to `/guestPasses/{token}` at creation; `public/guest.html:71` uses a one-shot `getDoc`.
- *Fix:*
  - In `onDocumentWritten('circles/{circleId}/locations/{memberId}')` Cloud Function, fan-out updated `latitude`/`longitude`/`updatedAt` to any active, non-expired `/guestPasses/{token}` created by that `memberId`.
  - Switch `public/guest.html` from `getDoc` to `onSnapshot` so the guest's map marker moves in real time and immediately hides if the pass is revoked or expires.

### 5. Fix Remaining Sync Gaps
- **VoIP TURN Credentials (`VoipCallEngine.ts:49-89`):** Wire `resolveIceServers()` to call the existing `getTurnCredentials` HTTPS Callable Cloud Function (`functions/index.js:209`) using Firebase Functions SDK, and provision real production TURN credentials (`TURN_URL`, `TURN_USERNAME`, `TURN_CREDENTIAL` in Secret Manager) instead of public OpenRelay.
- **Paired Devices Telemetry (`GuardianContext.tsx:2181-2186,2818-2862`):** Persist `pingDevice` and `sendDeviceTelemetry` (`healthSummary`, `fallDetected`, `battery`) to Firestore via `FirebaseService.saveDevice` instead of only calling dead `ApiService`.
- **Hazard Updates (`firebase.ts:1232` vs `firestore.rules:1428`):** Don't overwrite `createdAt` on merge updates to existing hazards (causes `PERMISSION_DENIED`).
- **Clear Chat Messages (`GuardianContext.tsx:2133-2138`):** Implement Firestore batch delete (or per-user `clearedBeforeTimestamp`) instead of calling dead `ApiService.clearMessages`.
- **Kid App Controls Usage Sync (`AppControlAndTasksModals.tsx`):** Periodically sync `AppBlockerService.getTodayUsageStats` from the child's device up to Firestore so parents see real screen-time usage remotely.
- **Nest Tile Order (Optional Cross-Device Sync):** Currently persisted per-device in AsyncStorage (`@ournest_nest_tile_order_${circleId}`); move to `/users/{uid}/preferences/nestLayout` if cross-device sync is wanted.
- **Task Reminders Across Devices:** Currently `NotificationService.scheduleTaskReminder` schedules locally only on the creator's device; push reminders to the `assignedTo` member's device via Cloud Scheduler/FCM (see P2).

---

## P2 — Smart Automation, Scheduled Jobs & Push Notifications

### 1. Multi-Device Push Tokens & Notification Preferences
- *Current:* `/users/{uid}.fcmToken` stores only 1 string (`firebase.ts:1255`). Signing in on a second device overwrites the first.
- *Fix:* Store `/users/{uid}/fcmTokens/{deviceId}` (with `token`, `platform: 'android'|'ios'`, `updatedAt`) and sync `AppSettings` (`notifyPlaces`, `notifyBattery`, `notifyDriving`, `notifySOS`, `emergencyAlerts`) to `/users/{uid}/settings/notifications` so Cloud Functions respect each recipient's preferences and deliver to all their devices.

### 2. Missing Push Notification Triggers (`functions/index.js`)
Currently only `emergencies`, `calls`, `alerts`, and `messages` trigger FCM. Add server-side push triggers for:
- **Elderly Care Overdue Check-In Scheduler (Scheduled every 5–15 min):** Check `elderlyCheckIns` where `enabled == true` and current time > `cutoffHour:cutoffMinute` (in circle/user timezone) with no `lastCheckInAt` today -> send gentle nudge push to senior at cutoff, escalate to `OVERDUE` + high-priority caregiver push after `graceMinutes`.
- **Medicine Reminders & Missed Dose Escalation:** Schedule/push medicine reminders to the *senior's* device (currently `NotificationService.scheduleMedicineReminders` only schedules locally on the device that created the prescription) and alert caregivers if not marked `takenToday` within grace window; also push notification to `assignedTo` caregiver when marked taken.
- **Walk-Home Overdue Escalation:** (See P0 #4) High-priority FCM push + alert creation when `expiresAt` passes without check-in.
- **ETA Arrival & Driving Safety Alerts:** `TravelTrackingService.ts` computes Home ETA and driving events locally, but never reliably pushes them if offline/backgrounded; ensure driving/ETA alerts publish to `circles/{circleId}/alerts` with `type: 'driving' | 'route'` and map `'driving'`/`'danger'` to high priority in `functions/index.js:141-142` (currently `'danger'` and `'driving'` are NOT in `isCritical` or `isHigh`).
- **Task Assigned / Task Reminders / Chore Approved / Prescription Added / Budget Limit Exceeded:** Optional normal-priority FCM notifications on hub subcollection writes and scheduled task due times.

### 3. Data Retention & TTL Cleanup (15-Day / 30-Day History)
- *Current:* Zero TTL policies or cleanup jobs. `timeline`, `trips`, `routeDays`, `alerts`, `messages`, `calls`, `hazards`, `guestPasses`, and `safetyTimers` grow unbounded forever.
- *Fix:*
  - Enable **Firestore Native TTL Policies** on `expireAt` timestamp fields for `timeline`, `trips`, `routeDays` (15 days free / 30 days pro), `hazards` (after `expiresAt`), `guestPasses` (24h after `expiresAt`), and `calls` (7 days, with a Cloud Function to clean up `callerCandidates`/`calleeCandidates` subcollections).
  - Or run a daily Scheduled Cloud Function to prune expired records and orphaned Storage files.

### 4. Remove Dead Local LAN Backend References
- Strip or gate behind a dev flag all calls to `ApiService` (`192.168.110.152:8080`), `TelemetryClient` (`ws://192.168.110.152:8080/ws/telemetry`), `WebRTCManager`, and `AntiTamperManager`'s HTTP POST to `gatewayUrl`. Currently every app launch and every GPS ping fires doomed network requests that time out after 5s and burn battery.

---

## P3 — Subscriptions, Third-Party Integrations & Production Hardening

### 1. Subscriptions & Plan Enforcement (Not Yet Built)
- **Billing Integration:** Integrate RevenueCat (or Google Play Billing + Apple StoreKit 2) with server-side webhook Cloud Function writing verified entitlements to `/users/{uid}/entitlements/subscription` (client read-only, Admin SDK write-only in `firestore.rules`).
- **Server-Side Feature Gating:** Enforce plan limits in Firestore Rules / Cloud Functions (e.g., max geofences per circle, 15-day vs 30-day route history retention, max gallery/document storage quota, AI assistant daily quota, multi-circle limit).

### 2. External API Proxies & Third-Party Integrations
- **AI Family Assistant & Flyer/Receipt OCR (`AiAndWeatherModals.tsx`):**
  - Replace dead `ApiService.parseAiText` / `getAiFamilyPulse` with authenticated HTTPS Callable Cloud Functions (`aiFamilyAssistant`, `aiParseMedia`) calling the **Gemini API** (multimodal for receipt/flyer photo scanning) with server-side API key in Firebase Secret Manager, rate limiting, and circle context injection.
- **Weather & Severe Weather Alerts (`WeatherService.ts`):**
  - Currently calls `api.open-meteo.com` directly from client. Add a cached Cloud Function proxy (or scheduled severe-weather checker per circle's Home geofence) to proactively push severe weather alerts to the circle even when the app is closed.
- **Road Routing / OSRM (`RoadRoutingService.ts:169`):**
  - Currently calls the public demo server `https://router.project-osrm.org` directly (which explicitly prohibits production/commercial traffic and rate-limits aggressively).
  - *Fix:* Proxy through a Cloud Function backed by a self-hosted OSRM instance, Mapbox Directions/Map Matching API, or Google Roads API with caching.
- **Google Calendar 2-Way OAuth Sync:**
  - Not implemented in `ListsAndCalendarModals.tsx`. Requires OAuth 2.0 consent (`calendar.events` scope), encrypted refresh-token storage in `/users/{uid}/private/googleCalendar` (Admin SDK only), and Cloud Functions for push/pull sync + webhook channel renewal.
- **Multiplayer Fun Games (`FunGamesModal.tsx`):**
  - Currently a static UI catalog. If multiplayer is desired, add `/circles/{circleId}/gameSessions/{sessionId}` (or Realtime Database) for low-latency turn/buzzer state.

### 3. Production Security, Observability & Hardening
- **Firebase App Check:** Enable Play Integrity (Android) and App Attest (iOS) on Firestore, Storage, and Cloud Functions to prevent API abuse and unauthorized quota burn.
- **Cloud Functions Cold-Start & Error Handling:** Add structured logging, Sentry/Crashlytics reporting, input validation, and rate limiting on callable functions (`joinCircleByInviteCode`, `getTurnCredentials`, `aiFamilyAssistant`).
- **Timezone Awareness:** Store `timezone` (IANA string, e.g. `Asia/Kathmandu`) on `/users/{uid}` and `/circles/{circleId}` so Elderly Care cutoffs, daily medicine resets (`takenToday`), and midnight screen-time resets fire at the family's local time.
- **Secret Hygiene:** Ensure `google-services.json`, TURN credentials, Gemini API keys, and OAuth client secrets are managed via Firebase Secret Manager / EAS Secrets, never committed to client bundles.

---

## Recommended 4-Week Execution Order
1. **Week 1 (Unblock Core App & Security):** Fix the 3 silent `firestore.rules` rejections (avatar upload to Storage, VoIP `restartedAt`, Hub `prescriptions`/`senior*`), lock down `users` read + `members` create (via `joinCircleByInviteCode` Cloud Function) + `storage.rules` membership checks, deduplicate SOS pushes + add APNs.
2. **Week 2 (Real-Time Sync & Storage):** Split `hub/state` into subcollections, upload all media (avatars, docs, gallery, recipes, prescriptions) to Cloud Storage, sync driving `routePoints` + daily `routeDays` to Firestore, make Guest Pass live via `onDocumentWritten` + `onSnapshot`, wire `VoipCallEngine` to `getTurnCredentials`.
3. **Week 3 (Automation & Cleanup):** Add Cloud Scheduler jobs for Walk-Home auto-escalation, Elderly Care overdue check-ins, server-side geofence evaluation, multi-device `fcmTokens`, TTL cleanup, and remove dead `192.168.110.152:8080` calls.
4. **Week 4 (Monetization & Integrations):** Gemini AI Cloud Functions, production routing/weather proxy, RevenueCat/IAP subscription entitlements, RBAC enforcement, and Firebase App Check.
