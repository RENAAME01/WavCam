# Changelog

## [0.1.0] - 2026-12-23
- Initial Electron + React + Vite desktop app with local HTTPS/WSS server on a single port
- Per-PC local Root CA and 390-day SAN leaf cert generator (`node-forge`) plus `/ca.crt` helper page
- Expiring single-use QR pairing tokens and LAN/Hotspot adapter picker
- Mobile web sender (`mobile/`) for Android Chrome and iOS Safari with WebRTC LAN P2P video, front/rear camera swap, wake lock, and auto-reconnect
- Desktop live preview with resolution/FPS controls, WebRTC stats, and Wi-Fi/Hotspot setup guide
- Optional Android companion app (`android/`) with offline ZXing QR scanner, LAN-scoped TLS handling, foreground service, and GitHub Actions APK workflow
