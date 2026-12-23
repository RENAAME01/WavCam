# WavCam

Use an Android or iPhone as a wireless webcam for a Windows PC over your local network. Everything runs locally—no accounts, no cloud relays, and no required phone app.

## Structure
- `desktop/` — Electron + React + Vite app. Runs the local HTTPS/WSS server, generates a per-PC local Root CA, and renders the live preview.
- `mobile/` — React + Vite web client served directly by the desktop app for Android Chrome and iOS Safari.
- `android/` — Optional Kotlin Android companion app with an offline QR scanner and foreground service to keep streams alive in the background.
- `shared/` — TypeScript types for signaling and stream settings.
- `native/` — Notes and future home for Phase 3 Windows virtual webcam/mic bridges.

## Run Locally
```bash
npm run install:all
npm start
```

## Connecting a Phone
- **Same Wi-Fi**: Put your PC and phone on the same router (internet not required), pick the matching adapter in the Dashboard, and scan the Pairing QR.
- **Hotspot**: Turn on Windows Mobile Hotspot (usually `192.168.137.1`) or your phone's hotspot, select that adapter in the Dashboard, and scan the QR.

## Local HTTPS Certificate
Mobile browsers block `getUserMedia()` on plain HTTP. WavCam generates a local Root CA on your PC and signs a short-lived leaf cert for your LAN IPs.
- To skip browser warnings permanently, open **How to Use** in the desktop app and scan the Local Root CA QR once on your phone.
- Or skip CA setup and tap **Advanced → Proceed** (Chrome) / **Visit this website** (Safari).
- The optional Android APK trusts only the LAN IP scanned from the QR code, so it skips the warning automatically.

## Android APK
Push to GitHub and run the **Build WavCam Android APK** workflow under Actions to download `app-debug.apk`.
