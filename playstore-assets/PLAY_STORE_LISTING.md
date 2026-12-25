# OUR NEST — Google Play Store Listing Copy & Specs

> **Package ID:** `com.guardiannet.app`  
> **App Version:** `1.2.0` (`versionCode: 2`)  
> **Primary Brand Colors:** Royal Blue `#2F5FD0` · Sanctuary Teal `#0F7F72` · Light Canvas `#F8FAFC` · Deep Ink `#17203A`

---

## 1. Store Listing Text

### App Name *(29 / 30 characters)*
```
OUR NEST: Family GPS & Safety
```

### Short Description *(79 / 80 characters)*
```
Live family GPS, SOS alerts, driving safety, kids app control & private chat.
```

### Full Description *(~2,850 / 4,000 characters)*
```
Keep your whole family connected, safe, and organized in one calm, private place. OUR NEST brings together live family GPS tracking, real-time safety alerts, driving analytics, parental app controls, private chat with internet voice calls, and everyday family hub tools—all inside your private Family Nest.

LIVE FAMILY MAP & BACKGROUND ROUTES
• See every Nest member on a clean, real-time map with battery levels, live status, and precise GPS accuracy.
• Reliable background location tracking runs with a persistent foreground safety notification so routes and commutes are captured even when your screen is off.
• Review chronological activity routes, daily timelines, and interactive route playback for recorded trips.
• Set Safe Places and Danger Zones (home, school, work, or areas to avoid) with instant arrival and departure alerts.
• Use Ghost Mode whenever you want extra privacy—choose Exact, Zone Only, or Fuzzy approximate area sharing.

EMERGENCY SOS & WALK-HOME SAFETY
• Trigger an instant SOS Emergency Alert to notify your entire Nest with your live GPS location—even during Ghost Mode (emergency bypass automatically shares exact coordinates).
• Start a Walk-Home Guard safety timer with destination tracking, check-in PIN, and automatic escalation if you don't arrive on time.
• Set up Elderly Check-In routines with daily cutoffs and gentle caregiver nudges.
• Create revocable, expiring Guest Passes to temporarily share a live trip with trusted people outside your Nest.

DRIVING SAFETY ANALYTICS
• Automatically detect drives and record distance, duration, top speed, average speed, and safety score.
• Monitor hard braking, rapid acceleration, and high-speed events with real-time parent safety alerts.
• Explore 7-day driving safety trends and speed-range breakdowns powered by your real recorded trips.

KIDS APP CONTROL & SCREEN TIME
• Manage daily screen-time caps, bedtime device locks, and per-app allow/block rules for child devices.
• Sync real Android foreground app usage with Usage Access and enforce rules system-wide on child phones with Accessibility Guard.
• Pause or resume all apps instantly and reward completed chores with bonus minutes.

PRIVATE FAMILY CHAT, VOICE NOTES & INTERNET VOIP
• Message your entire Nest or start 1-on-1 private chats directly from any member preview or alert.
• Send photos and voice notes securely backed by Firebase.
• Make internet-based peer-to-peer VoIP voice calls directly inside the app with mute, speakerphone, and automatic reconnection recovery.

SHARED FAMILY HUB & HOME SCREEN WIDGETS
• Keep life organized with shared Lists, Family Calendar, Tasks & Chores with rewards, Notes with selective sharing, Household Budget, Documents with folders, Recipes, Meal Plans, Timetable, Special Days, and Gallery.
• Add native Android home screen widgets for Safety & SOS, Tasks, and Lists.

PRIVACY & CONTROL FIRST
• Every Nest is private and invite-code protected.
• Alerts are immutable safety logs with filter and sort controls.
• Sign in with Google or email/password, and manage or delete your account directly inside the app at any time.
```

---

## 2. Play Console Metadata & URLs

| Field | Value |
|---|---|
| **App category** | Parenting *(alt: Maps & Navigation / Lifestyle)* |
| **Tags** | Family locator, GPS tracking, Parental controls, Safety alerts, Family organizer |
| **Content rating** | Everyone *(pending questionnaire in Play Console)* |
| **Ads** | No ads |
| **Support email** | `sadhananabin@gmail.com` |
| **Privacy policy URL** | `https://safefamily-safety-app.web.app/privacy.html` |
| **Account deletion URL** | `https://safefamily-safety-app.web.app/delete-account.html` |
| **Guest pass web viewer** | `https://safefamily-safety-app.web.app/guest.html` |
| **Release notes (`1.2.0`)** | • True background GPS foreground service with derived speed & auto-finalized drives.<br>• Native Android Kids App Control & real screen-time tracking.<br>• Peer-to-peer internet VoIP calling with TURN relay & ICE restart.<br>• Push notifications via Cloud Functions for SOS, calls, alerts, and chat.<br>• Improved Activity Timeline & real-data Driving Safety report. |

---

## 3. Data Safety & Sensitive Permissions Declarations (Reminders)

Prepare these declarations in Play Console before production review:
- **Location (Approximate & Precise, Foreground & Background):** Core app functionality—live family sharing, geofence alerts, SOS location, activity routes, and driving safety. Include in-app disclosure / prominent consent flow (already built in Onboarding).
- **Microphone / Audio:** In-app VoIP voice calls and chat voice notes.
- **Physical Activity (`ACTIVITY_RECOGNITION`):** Motion state & driving/walking detection.
- **Notifications (`POST_NOTIFICATIONS`):** SOS, incoming calls, safety alerts, and chat messages.
- **Usage Access (`PACKAGE_USAGE_STATS`) & Accessibility Service (`BIND_ACCESSIBILITY_SERVICE`):** Optional, user-initiated on child devices strictly for **Kids App Control** parental enforcement.
- **Photos / Media:** Optional profile avatars, chat photos, documents, and family gallery uploads.
- **Authentication & Personal Info:** Name, email, optional phone number (Firebase Auth / Google Sign-In). Account deletion available in-app and via web URL.

---

## 4. Google Play Graphic Asset Specifications

| Asset | Dimensions | Format | Max Size | Status |
|---|---|---|---|---|
| **App Icon** | `512 × 512 px` | 32-bit PNG (no alpha corner hacks) | 1 MB | Source available in app mipmaps / icon |
| **Feature Graphic** | `1024 × 500 px` | PNG or JPEG (no alpha) | 15 MB | Ready: `designed/our-nest-feature-graphic-1024x500.png` |
| **Phone Screenshots** | `1080 × 1920 px` *(9:16)*, 2–8 images | PNG or JPEG | 8 MB each | Ready: 8/8 designed cards in `designed/` |

### Screenshot Storyboard (8/8 Designed Play Store Cards)
1. **Live Family Map & GPS** — *"Know Everyone's Safe — At a Glance"* (`designed/our-nest-01-live-map-1080x1920.png`, real `01-map.png`)
2. **Shared Family Hub** — *"One Calm Hub for Family Life"* (`designed/our-nest-02-family-hub-1080x1920.png`, real `02-nest-hub.png`)
3. **Permanent Safety Alerts** — *"Never Miss an Arrival or Alert"* (`designed/our-nest-03-safety-alerts-1080x1920.png`, real `03-alerts.png`)
4. **SOS & Walk-Home Guard** — *"Walk Home Safely, Every Time"* (`designed/our-nest-04-walk-home-guard-1080x1920.png`, real `05-tools.png`)
5. **Private Chat & Internet VoIP** — *"Message & Call Your Nest Free"* (`designed/our-nest-05-private-chat-voip-1080x1920.png`, real `04-chat.png`)
6. **Kids App Control** — *"Healthy Screen Time, Made Simple"* (`designed/our-nest-06-kids-app-control-1080x1920.png`, UI mockup)
7. **Driving Safety & Route History** — *"Safer Drives & Route History"* (`designed/our-nest-07-driving-safety-1080x1920.png`, UI mockup)
8. **Privacy & Ghost Mode** — *"Private by Design. Built for Trust."* (`designed/our-nest-08-privacy-ghost-mode-1080x1920.png`, UI mockup)

### Tablet Landscape Screenshots (4/4 — `1920 × 1080 px`, 16:9)
1. **Live Map (Landscape Split-View)** — *"Built for Tablets — In Full Landscape"* (`designed-tablet/our-nest-tablet-01-live-map-1920x1080.png`)
2. **Smart Pantry & Auto-Grocery Sync** — *"Track Pantry. Auto-Fill Groceries."* (`designed-tablet/our-nest-tablet-02-pantry-groceries-1920x1080.png`)
3. **Smart Meal Suggester** — *"What's for Dinner? Ask Your Pantry."* (`designed-tablet/our-nest-tablet-03-meal-suggester-1920x1080.png`)
4. **4-Column Hub & Safety Dashboard** — *"Safety, Screen Time & Daily Life — Together"* (`designed-tablet/our-nest-tablet-04-hub-safety-dashboard-1920x1080.png`)
