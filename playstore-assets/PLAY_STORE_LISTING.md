# OUR NEST — Google Play Store Listing Copy, Assets & Publishing Package (v1.3.0)

> **Package ID:** `com.ournest.pnda`  
> **App Version:** `1.3.0` (`versionCode: 7`, Target API `36`)  
> **Signed Play Store Bundle (AAB):** `apps/mobile/android/app/build/outputs/bundle/release/app-release.aab` (`29.37 MB`, `arm64-v8a` + `armeabi-v7a`, 14/14 native `.so` parity)  
> **Release APK (Direct Phone Test):** `apps/mobile/android/app/build/outputs/apk/release/app-release.apk`  
> **Primary Brand Colors:** Royal Blue `#2F5FD0` · Sanctuary Teal `#0F7F72` · Obsidian Night `#0B1120` · Warm Cream `#FFF9EF`

---

## 1. Store Listing Text

### App Name *(28 / 30 characters)*
```
Our Nest: Protect & Organize
```

### Short Description *(79 / 80 characters)*
```
Live family GPS, Dark Mode night map, SOS siren, driving safety & family hub.
```

### Full Description *(~2,780 / 4,000 characters)*
```
Keep your whole family connected, safe, and organized in one calm, private place. OUR NEST brings together live family GPS tracking, full-app Dark Mode with a Night Map, instant Emergency SOS alarms, driving safety telematics, private family chat with internet voice calls, and an all-in-one shared Family Hub—all inside your invite-only Family Nest.

LIVE FAMILY MAP, NEST PEOPLE BAR & NIGHT MODE
• See every approved Nest member on a clean real-time map with battery levels, live motion status (walking, driving, stationary), and custom line-art Safe Places & Danger Zones.
• Swipe up the Nest People drawer directly over the map to locate any member in one tap.
• Switch seamlessly between Warm Light Mode and zero-glare Obsidian Dark Mode with a built-in Night Map.
• Reliable background location tracking runs with a persistent foreground safety notification so routes and commutes stay accurate even when your screen is off.
• Turn on Ghost Mode anytime for extra privacy—choose Exact, Zone Only, or Fuzzy approximate area sharing.

ACTIVITY ROUTES & DRIVING SAFETY TELEMATICS
• Automatically detect walks, runs, and drives with accurate start/end timestamps, distance, steps, and 15-day route history.
• Replay recorded routes on the map with top speed pins and driving event flags.
• Monitor hard braking, rapid acceleration, high-speed driving, and crash alerts with a real-data Driving Summary.

EMERGENCY SOS, FULL-SCREEN ALARM & WALK-HOME GUARD
• Hold the SOS button to trigger a loud full-screen emergency alarm on family members' phones—even when locked—with exact live GPS breadcrumbs and offline SMS fallback.
• Add Medical ICE emergency cards directly inside SOS for first responders.
• Start a Walk-Home Guard timer with destination check-in and automatic escalation.
• Set up Senior Care daily check-ins, medicine reminders, and prescriptions, or share revocable expiring Guest Passes.

PRIVATE FAMILY CHAT, VOICE NOTES & INTERNET VOIP
• Message your whole Nest or chat 1-on-1 with photos, voice notes, and real-time Firebase delivery.
• Make encrypted peer-to-peer internet voice calls inside the app with mute, speakerphone, and headset routing.

ALL-IN-ONE SHARED FAMILY HUB & AI ASSISTANT
• Organize daily life with shared Lists, Family Calendar (with .ics import), Tasks & Chores, Smart Pantry, Recipes, Meal Plans, Notes with drawing & photos, Household Budget & Subscriptions, Documents Vault, Family Gallery, Party Games, and Home Screen Widgets.
• Ask or speak to the built-in AI Assistant to add pantry items, tasks, or expenses hands-free.

PRIVATE BY DESIGN
• Every Nest is private—new members require approval from an existing member before joining.
• Zero ads, zero location resale, and instant in-app or web account deletion anytime.
```

---

## 2. Play Console Metadata, URLs & Release Notes

| Field | Value |
|---|---|
| **App Category** | Parenting *(alt: Maps & Navigation / Lifestyle)* |
| **Tags** | Family locator, GPS tracking, Safety alerts, Driving safety, Family organizer |
| **Content Rating** | Everyone *(complete IARC questionnaire in Play Console)* |
| **Ads** | No ads |
| **Support Email** | `sadhananabin@gmail.com` |
| **Privacy Policy URL** | `https://safefamily-safety-app.web.app/privacy.html` *(live)* |
| **Terms of Service URL** | `https://safefamily-safety-app.web.app/terms.html` *(live)* |
| **Account Deletion URL** | `https://safefamily-safety-app.web.app/delete-account.html` *(live)* |
| **Child Safety Standards URL** | `https://safefamily-safety-app.web.app/child-safety.html` *(live)* |
| **Support Page URL** | `https://safefamily-safety-app.web.app/support.html` *(live)* |
| **Release Notes (`1.3.0`)** | • Full-app Dark Mode with Night Map tiles.<br>• Pull-up Nest People drawer over the live map.<br>• Rebuilt GPS Activity Routes & Driving Telematics with top-speed pins & flags.<br>• Crisp line-art Safe Place & Danger Zone icons.<br>• Unified single-source profile pictures across Map, People & Chat.<br>• Improved Android VoIP call audio focus & headset routing.<br>• Major performance optimizations & 40% smaller Play Store bundle. |

---

## 3. Ready-to-Upload Graphic & Video Assets (`playstore-assets/`)

| Asset Type | Dimensions / Format | File Path |
|---|---|---|
| **Play Store App Icon** | `512 × 512 px` PNG | `playstore-assets/designed/our-nest-icon-512x512.png` |
| **Feature Graphic** | `1024 × 500 px` RGB PNG | `playstore-assets/designed/our-nest-feature-graphic-1024x500.png` |
| **Phone Screenshots (8/8)** | `1080 × 1920 px` PNG (real v1.3.0 screens) | `playstore-assets/designed/our-nest-01-live-map-1080x1920.png` through `our-nest-08-budget-family-1080x1920.png` |
| **Tablet / Landscape Cards (4/4)** | `1920 × 1080 px` PNG | `playstore-assets/designed-tablet/our-nest-tablet-01-live-map-1920x1080.png` through `our-nest-tablet-04-chat-alerts-1920x1080.png` |
| **Play Store Promo Video (16:9)** | `1920 × 1080` 30fps H.264/AAC MP4 (~29s) | `playstore-assets/promo-video/our-nest-playstore-promo-1080p.mp4` *(upload to YouTube Unlisted/Public & paste URL in Play Console)* |
| **Vertical Promo Short (9:16)** | `1080 × 1920` 30fps H.264/AAC MP4 (~27s) | `playstore-assets/promo-video/our-nest-promo-vertical-9x16.mp4` *(for Shorts / Reels / App Previews)* |

---

## 4. Final Play Console Submission Checklist

1. **Upload AAB:** Upload `apps/mobile/android/app/build/outputs/bundle/release/app-release.aab` (`versionCode 7`, `1.3.0`) to Internal/Closed Testing or Production.
2. **Play App Signing SHA-1:** After Play Console generates your App Signing key certificate, copy its **SHA-1 & SHA-256** into Firebase Console → Project Settings → Android App (`com.ournest.pnda`) so Google Sign-In works on Play Store downloads.
3. **Promo Video on Play Store:** Upload `playstore-assets/promo-video/our-nest-playstore-promo-1080p.mp4` to YouTube (Public or Unlisted, monetization off, embedding on) and paste the YouTube URL into **Store Presence → Main store listing → Video**.
4. **Sensitive Permission Declarations (App Content):**
   - **Background Location (`ACCESS_BACKGROUND_LOCATION`):** Explain core live family map, geofence alerts, and SOS breadcrumbs; reference the in-app Background Location Prominent Disclosure in Onboarding & Privacy Policy.
   - **Foreground Service (`location` & `mediaPlayback`):** Document live safety tracking and urgent SOS alarm siren.
   - **Full-Screen Intent (`USE_FULL_SCREEN_INTENT`):** Declare emergency SOS alarm & incoming family voice call notifications.
   - **Data Safety Form:** Declare Account Info (name, email, optional phone), Precise & Approximate Location (foreground + background), Photos/Camera & Audio (user-initiated uploads, voice notes, VoIP calls), App Activity / Device IDs (FCM push token); mark **Encrypted in transit**, **Not sold/shared with third parties**, and **Data deletion available** (`https://safefamily-safety-app.web.app/delete-account.html`).
5. **Firebase Blaze Plan Note:** Once you upgrade `safefamily-safety-app` to Blaze in Firebase Console, run `firebase deploy --only functions` to activate server-side push notifications and Cloud Functions (Firestore rules, Storage rules, and Hosting are already live).
6. **Future Android 15+ 16 KB Page-Size Upgrade Note:** `expo.useLegacyPackaging=false` is enabled and all `arm64-v8a` / `armeabi-v7a` `.so` libraries match 14/14. If Play Console flags the Android 15 16 KB ELF alignment check on React Native 0.76.7's bundled `.so` binaries (`libhermes.so`, `libreactnative.so`), upgrading to **Expo SDK 53 / React Native 0.79 + NDK r28** resolves it automatically.
