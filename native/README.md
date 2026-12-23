# Native Bridges (Phase 3)

Kept separate from the Electron UI:

- `virtual-camera/` — User-mode DirectShow / Media Foundation virtual camera bridge reading frames from shared memory so OBS, Zoom, Discord, and Meet see `WavCam`.
- `virtual-audio/` — Audio output routing bridge (VB-Cable auto-routing for v1; swappable later if an EV-signed SYSVAD kernel driver is added).
