# Trading Jarvis AI — Android APK Build, Installation & Update Guide

## Architecture Overview
- **Minimum Supported Version:** Android 10 (API 29) · **Target SDK:** Android 15 (API 35)
- **Wrapper Type:** Secure Native Kotlin WebView (`com.tradingjarvis.app`) loading your existing hosted Trading Jarvis AI web application with full live market feeds, 8 AI agents, Gemini Master AI, interactive charts, GEX heatmap, risk management, and $10,000 paper trading engine.
- **Security & Secret Hygiene:** Zero secret API keys (`GEMINI_API_KEY`, exchange keys, etc.) are compiled into the APK. All API keys stay strictly on your backend server.
- **Minimal Permissions:** Only `INTERNET` and `ACCESS_NETWORK_STATE`.
- **Paper Trading Safety:** Strictly simulated paper trading ($10,000 virtual balance). No real-money broker connections or real order execution exist.

---

## Option A: Install Immediately on Android (No PC / No SDK Required)
Trading Jarvis AI is also configured as an installable **Android Progressive Web App (PWA)**:
1. Open the deployed Trading Jarvis URL in **Chrome on Android**.
2. Tap the **Install App** button in the top header (or Chrome menu `⋮` → **Install app**).
3. Launch **JarvisAI** directly from your Android home screen in fullscreen standalone mode.

---

## Option B: Build the Native `.apk` File Locally (Android Studio or CLI)
Prerequisites: **JDK 17** and **Android SDK (API 35)** installed on your machine (the AI Studio web sandbox does not include JDK or Android SDK).

### 1. Generate a Release Signing Keystore (One-Time)
```bash
keytool -genkeypair -v -keystore release-keystore.jks \
  -keyalg RSA -keysize 2048 -validity 10000 -alias tradingjarvis
```

### 2. Build Signed Release APK via Gradle
```bash
cd android
export ANDROID_KEYSTORE_PATH="/absolute/path/to/release-keystore.jks"
export ANDROID_KEYSTORE_PASSWORD="YOUR_STORE_PASSWORD"
export ANDROID_KEY_ALIAS="tradingjarvis"
export ANDROID_KEY_PASSWORD="YOUR_KEY_PASSWORD"

gradle assembleRelease -PAPP_BASE_URL="https://ais-pre-fht24i6ns5b3awe4izjxte-701812975811.asia-northeast1.run.app"
```
Output APK path:
- `android/app/build/outputs/apk/release/app-release.apk`
- Debug APK (`gradle assembleDebug`): `android/app/build/outputs/apk/debug/app-debug.apk`

### 3. Build Automatically via GitHub Actions (No Local Android Studio Needed)
1. Push this repository to GitHub.
2. Optionally add repository secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`) for a Play-Store-ready signed release build.
3. Open **Actions → Build Trading Jarvis Android APK → Run workflow**.
4. Download the generated `.apk` from the workflow **Artifacts**.

---

## Installing the APK on an Android 10+ Device
1. Transfer `app-release.apk` (or `app-debug.apk`) to your Android phone.
2. Tap the `.apk` file in your Android Files app.
3. If prompted, enable **Install unknown apps** for your Files app/browser.
4. Tap **Install**, then open **Trading Jarvis AI**.

---

## Updating Trading Jarvis in the Future
- **Web / AI / Strategy / Chart Updates:** Because the Android APK loads your hosted Trading Jarvis server, every update you deploy to the web app appears **automatically** inside the installed Android app with no APK rebuild required.
- **Native Shell Updates (Icon, Permissions, Target URL):** Bump `versionCode` and `versionName` in `android/app/build.gradle.kts`, then re-run `gradle assembleRelease` or the GitHub Actions workflow.
