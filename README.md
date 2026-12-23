# WavCam — 100% Offline Wireless Webcam & Microphone

WavCam turns any Android or iPhone into a wireless webcam (and microphone in Phase 2+) for your Windows PC over local Wi-Fi or Hotspot—with **no phone app installation, no login, and no cloud servers**.

## Architecture
- `desktop/`: Electron + React + TypeScript + Vite desktop dashboard, local Root CA certificate manager, expiring QR pairing session manager, and unified HTTPS + WSS signaling server.
- `mobile/`: Lightweight React + TypeScript + Vite mobile web app served directly by the desktop app over local HTTPS (compatible with Android Chrome and iOS Safari).
- `shared/`: Shared TypeScript signaling protocol and stream configuration types.
- `native/`: Reserved for Phase 3 Windows virtual webcam and virtual microphone bridges.

## Quick Start
```bash
npm run install:all
npm start
```

## Connection Modes
1. **Same Wi-Fi Mode**: Connect your PC and phone to the same Wi-Fi router (internet not required) and scan the QR code on the Dashboard.
2. **Hotspot Mode (Offline P2P)**: Enable Windows Mobile Hotspot (or Phone Personal Hotspot), select the matching adapter in the Dashboard, and scan the QR code.

## Removing Browser HTTPS Warnings Permanently
Open the **How to Use** tab in WavCam and scan the **Local Root CA** QR code once on your Android or iPhone to install and trust your PC's locally generated Root CA certificate.
