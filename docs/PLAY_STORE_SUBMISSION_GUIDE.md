# OUR NEST — Google Play Store Submission Guide (`v1.2.1`)

- **Package Name**: `com.guardiannet.app`
- **Version**: `1.2.1` (`versionCode 3`)
- **SDK Targets**: `minSdkVersion 24` (Android 7.0+), `compileSdkVersion 35`, `targetSdkVersion 35` (Android 15)
- **Supported ABIs**: `arm64-v8a`, `armeabi-v7a`, `x86`, `x86_64` (Play splits enabled for ABI, density, and language)
- **Upload Signing**: Signed with `upload-signing.properties` keystore (`jarsigner -verify` verified)

---

## 1. Live Policy & Support URLs (Hosted on Firebase Hosting)

| Play Console Field | Live URL |
|---|---|
| Privacy Policy URL | `https://safefamily-safety-app.web.app/privacy.html` |
| Account / Data Deletion URL | `https://safefamily-safety-app.web.app/delete-account.html` |
| Child Safety Standards (CSAE) URL | `https://safefamily-safety-app.web.app/child-safety.html` |
| Terms of Service URL | `https://safefamily-safety-app.web.app/terms.html` |
| Support Website | `https://safefamily-safety-app.web.app/support.html` |
| Developer Contact Email | `sadhananabin@gmail.com` |
| Home / Landing Page | `https://safefamily-safety-app.web.app/` |

---

## 2. Security Audit Summary (Pre-Release)
- **Cleartext HTTP Disabled**: `android:usesCleartextTraffic="false"` in `AndroidManifest.xml`; zero hardcoded `http://` endpoints in `src/`.
- **Backup Hardened**: `android:allowBackup="false"` prevents unauthorized ADB/cloud backup extraction of local caches & keys.
- **No Embedded Private Secrets**: Verified zero `sk-`, `AIzaSy...` server keys, or `BEGIN PRIVATE KEY` strings in client code or `functions/index.js`.
- **Restricted Unused Permissions Removed**: Stripped `PACKAGE_USAGE_STATS`, `SYSTEM_ALERT_WINDOW`, and `AppBlockerAccessibilityService` / `BlockedAppActivity` from `AndroidManifest.xml` (no longer used by UI) to prevent automatic Play Store policy rejections.
- **Approval-Only Family Joining**: Server-enforced via Cloud Functions (`joinCircleByInviteCode` + transactional `respondToJoinRequest`); direct client self-join bypasses removed from `firestore.rules`.
- **Strict Rules**: `firestore.rules` and `storage.rules` enforce authenticated Nest membership, field-level type/size validation, and server-only writes on `joinRequests`, `memberStates`, and `entitlements`.
- **R8 / ProGuard**: Minification & resource shrinking enabled; native keep rules added for `com.guardiannet.app.sos.**` and `com.guardiannet.app.widgets.**`.
- **Console Logs Stripped**: `drop_console: true` in `metro.config.js`.
- **Native Binary Storage Uploads**: Switched to `expo-file-system` `FileSystem.uploadAsync` streaming with Firebase ID token (zero Hermes Blob polyfill crashes).

---

## 3. Google Play Data Safety Form Answers
- **Does your app collect or share required user data types?** Yes (collected only — NOT sold, NO ads, shared solely with user-approved Nest members).
- **Is all user data encrypted in transit?** Yes (HTTPS/TLS).
- **Do you provide a way for users to request data deletion?** Yes — both in-app (`Profile → Account & Privacy → Delete Account`) and web (`https://safefamily-safety-app.web.app/delete-account.html`).
- **Data types collected**:
  - **Personal info**: Name, Email address, Phone number (optional) — *App functionality, Account management*.
  - **Location**: Precise location (foreground & background) — *App functionality (core family safety)*.
  - **Messages & Audio**: In-app chat messages, voice notes, WebRTC voice calls — *App functionality*.
  - **Photos & Videos**: Profile avatars, chat photos, gallery/recipe/prescription photos — *App functionality*.
  - **App info & performance / Device IDs**: FCM push tokens, battery/motion telemetry — *App functionality (alerts & crash detection)*.

---

## 4. Permission Declaration Justifications (Play Console)
- **`ACCESS_BACKGROUND_LOCATION`**: Core family safety app — powers live Nest map updates, safe-zone entry/exit alerts, Walk-Home Guard timers, driving trip detection, and Emergency SOS breadcrumbs even when closed. Record a short 30-second video showing the prominent disclosure inside onboarding before the system permission prompt.
- **`USE_FULL_SCREEN_INTENT`**: Core Emergency SOS alarm feature — wakes other approved Nest members' locked screens with a loud full-screen alarm showing the sender's SOS message and GPS coordinates (`SosAlarmActivity`).
- **`FOREGROUND_SERVICE_LOCATION`**: Keeps continuous GPS tracking reliable during active family location sharing and driving trips.
- **`FOREGROUND_SERVICE_MEDIA_PLAYBACK`**: Plays the loud looped SOS emergency alarm ringtone (`STREAM_ALARM`) until acknowledged/silenced or cancelled by the sender.
- **`RECORD_AUDIO`**: Used strictly for user-initiated Family Chat voice notes, member-to-member WebRTC voice calls, and AI voice mode.
- **`ACTIVITY_RECOGNITION`**: Distinguishes walking, running, stationary, and driving states for accurate safety summaries and driving reports.

---

## 5. Final Play Console Checklist Before Clicking "Send for Review"
- [ ] Upload `OUR-NEST-v1.2.1.aab` (`versionCode 3`, `targetSdkVersion 35`).
- [ ] Paste the 5 live URLs from Section 1 into App Content.
- [ ] Complete **Data Safety**, **Child Safety Standards**, **Government Apps (No)**, **Ads (No)**, and **Content Rating**.
- [ ] Add a **Review Demo Account** (email + password) in *App Access* so Google Play reviewers can sign in cleanly.
- [ ] Record & upload the short **Background Location** demo video showing the in-app disclosure before the permission dialog.
- [ ] Check **Release to Closed Testing / Production** (new personal developer accounts require 12 testers opted in for 14 days before Production access).
