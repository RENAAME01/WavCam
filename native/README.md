# WavCam Native Integration Layer (Phase 3)

This directory is reserved for Phase 3 Windows virtual device integrations, kept strictly decoupled from the Electron UI:

1. **Virtual Webcam (`virtual-camera/`)**: User-mode DirectShow / Media Foundation virtual camera bridge that receives raw video frames over shared memory from Electron and exposes `WavCam` to OBS, Zoom, Discord, and Google Meet.
2. **Virtual Microphone (`virtual-audio/`)**: Dedicated low-latency audio routing bridge supporting VB-Cable auto-routing (signed, zero-cost v1) and a clean interface for a future EV-signed SYSVAD kernel-mode virtual audio driver.
