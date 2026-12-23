import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CameraFacing,
  ConnectionState,
  PhoneDeviceInfo,
  RESOLUTION_MAP,
  SignalMessage,
  StreamSettings,
  VideoFps,
  VideoResolution,
} from '@wavcam/shared';

interface SenderState {
  connectionState: ConnectionState;
  error: string | null;
  settings: StreamSettings;
  actualResolution: string;
  actualFps: number | null;
  hasStarted: boolean;
  wakeLockActive: boolean;
  hasToken: boolean;
}

function detectDeviceInfo(): PhoneDeviceInfo {
  const ua = navigator.userAgent || '';
  const isIOS = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const platform: PhoneDeviceInfo['platform'] = isIOS ? 'iOS' : isAndroid ? 'Android' : 'Other';

  let browser = 'Browser';
  if (/CriOS|Chrome/i.test(ua) && !/Edg/i.test(ua)) browser = 'Chrome';
  else if (/Safari/i.test(ua) && !/Chrome|CriOS/i.test(ua)) browser = 'Safari';
  else if (/Firefox|FxiOS/i.test(ua)) browser = 'Firefox';
  else if (/Edg/i.test(ua)) browser = 'Edge';

  return {
    userAgent: ua,
    platform,
    browser,
    screenWidth: window.screen.width,
    screenHeight: window.screen.height,
  };
}

function getTargetBitrateBps(res: VideoResolution, fps: VideoFps): number {
  const base = res === '1080p' ? 4_500_000 : res === '720p' ? 2_500_000 : 1_200_000;
  return fps >= 60 ? Math.round(base * 1.35) : base;
}

export function useWavCamSender(videoRef: React.RefObject<HTMLVideoElement | null>) {
  const initialParams = useRef<{ token: string; sid: string } | null>(null);
  if (initialParams.current === null) {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('token') || '';
    const sid = params.get('sid') || '';
    initialParams.current = { token, sid };
    if (token || sid) {
      // Remove pairing token from URL bar / browser history immediately
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }

  const [state, setState] = useState<SenderState>({
    connectionState: 'waiting',
    error: null,
    settings: {
      resolution: '720p',
      fps: 30,
      facingMode: 'environment',
      videoEnabled: true,
      audioEnabled: false,
    },
    actualResolution: '—',
    actualFps: null,
    hasStarted: false,
    wakeLockActive: false,
    hasToken: Boolean(initialParams.current.token),
  });

  const settingsRef = useRef<StreamSettings>(state.settings);
  settingsRef.current = state.settings;

  const wsRef = useRef<WebSocket | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const manualDisconnectRef = useRef(false);
  const reconnectTimerRef = useRef<number | null>(null);

  const sendSignal = useCallback((msg: SignalMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }, []);

  const requestWakeLock = useCallback(async () => {
    try {
      if ('wakeLock' in navigator && navigator.wakeLock) {
        wakeLockRef.current = await navigator.wakeLock.request('screen');
        setState((s) => ({ ...s, wakeLockActive: true }));
        wakeLockRef.current.addEventListener('release', () => {
          setState((s) => ({ ...s, wakeLockActive: false }));
        });
      }
    } catch {
      // Wake lock can fail on low-power mode or older Safari; non-fatal.
    }
  }, []);

  const releaseWakeLock = useCallback(async () => {
    try {
      if (wakeLockRef.current) {
        await wakeLockRef.current.release();
        wakeLockRef.current = null;
      }
    } catch {
      // ignore
    }
  }, []);

  const syncTrackMetadata = useCallback(
    (track: MediaStreamTrack | undefined, nextSettings: StreamSettings) => {
      if (!track) return;
      const trackSettings = track.getSettings();
      const w = trackSettings.width;
      const h = trackSettings.height;
      const fps = trackSettings.frameRate ? Math.round(trackSettings.frameRate) : null;
      setState((s) => ({
        ...s,
        actualResolution: w && h ? `${w}×${h}` : RESOLUTION_MAP[nextSettings.resolution].label,
        actualFps: fps,
      }));
      sendSignal({
        type: 'state-sync',
        settings: nextSettings,
        actualWidth: w,
        actualHeight: h,
        actualFps: fps ?? undefined,
      });
    },
    [sendSignal]
  );

  const applyBitrateCap = useCallback(async (res: VideoResolution, fps: VideoFps) => {
    const pc = pcRef.current;
    if (!pc) return;
    const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
    if (!sender) return;
    try {
      const params = sender.getParameters();
      if (!params.encodings || params.encodings.length === 0) {
        params.encodings = [{}];
      }
      params.encodings[0].maxBitrate = getTargetBitrateBps(res, fps);
      params.encodings[0].maxFramerate = fps;
      await sender.setParameters(params);
    } catch {
      // Some Safari builds restrict maxFramerate/maxBitrate mutations; safe to ignore.
    }
  }, []);

  const acquireCameraTrack = useCallback(async (nextSettings: StreamSettings): Promise<MediaStreamTrack> => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error(
        'Camera API unavailable. Make sure you opened WavCam over HTTPS (accept the local certificate prompt if shown).'
      );
    }

    // Stop existing video tracks first so iOS Safari releases the hardware lock cleanly.
    if (streamRef.current) {
      for (const track of streamRef.current.getVideoTracks()) {
        track.stop();
      }
    }

    const spec = RESOLUTION_MAP[nextSettings.resolution];
    const constraints: MediaStreamConstraints = {
      video: {
        facingMode: { ideal: nextSettings.facingMode },
        width: { ideal: spec.width },
        height: { ideal: spec.height },
        frameRate: { ideal: nextSettings.fps, max: nextSettings.fps },
      },
      audio: false,
    };

    const media = await navigator.mediaDevices.getUserMedia(constraints);
    const [videoTrack] = media.getVideoTracks();
    if (!videoTrack) {
      throw new Error('No camera video track was returned by the browser.');
    }

    videoTrack.enabled = nextSettings.videoEnabled;
    streamRef.current = media;

    if (videoRef.current) {
      videoRef.current.srcObject = media;
      await videoRef.current.play().catch(() => {});
    }

    return videoTrack;
  }, [videoRef]);

  const cleanupPeerAndSocket = useCallback(() => {
    if (reconnectTimerRef.current) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    if (wsRef.current) {
      wsRef.current.onopen = null;
      wsRef.current.onmessage = null;
      wsRef.current.onclose = null;
      wsRef.current.onerror = null;
      wsRef.current.close();
      wsRef.current = null;
    }
  }, []);

  const updateCameraSettings = useCallback(
    async (patch: Partial<StreamSettings>) => {
      const prev = settingsRef.current;
      const next: StreamSettings = { ...prev, ...patch };
      settingsRef.current = next;
      setState((s) => ({ ...s, settings: next, error: null }));

      const needsReacquire =
        patch.facingMode !== undefined ||
        patch.resolution !== undefined ||
        patch.fps !== undefined;

      try {
        if (needsReacquire && streamRef.current) {
          const newTrack = await acquireCameraTrack(next);
          const pc = pcRef.current;
          if (pc) {
            const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
            if (sender) {
              await sender.replaceTrack(newTrack);
            }
          }
          await applyBitrateCap(next.resolution, next.fps);
          syncTrackMetadata(newTrack, next);
        } else if (patch.videoEnabled !== undefined && streamRef.current) {
          const [track] = streamRef.current.getVideoTracks();
          if (track) {
            track.enabled = next.videoEnabled;
            syncTrackMetadata(track, next);
          }
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to update camera settings.';
        setState((s) => ({ ...s, error: message }));
      }
    },
    [acquireCameraTrack, applyBitrateCap, syncTrackMetadata]
  );

  const createAndSendOffer = useCallback(async () => {
    if (!streamRef.current) return;
    if (pcRef.current) {
      pcRef.current.close();
    }

    // 100% local LAN P2P: no external STUN/TURN servers required.
    const pc = new RTCPeerConnection({
      iceServers: [],
      bundlePolicy: 'max-bundle',
    });
    pcRef.current = pc;

    for (const track of streamRef.current.getTracks()) {
      pc.addTrack(track, streamRef.current);
    }

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        sendSignal({
          type: 'ice-candidate',
          candidate: {
            candidate: event.candidate.candidate,
            sdpMid: event.candidate.sdpMid,
            sdpMLineIndex: event.candidate.sdpMLineIndex,
            usernameFragment: event.candidate.usernameFragment,
          },
        });
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        setState((s) => ({ ...s, connectionState: 'connected', error: null }));
        void applyBitrateCap(settingsRef.current.resolution, settingsRef.current.fps);
      } else if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
        if (!manualDisconnectRef.current) {
          setState((s) => ({ ...s, connectionState: 'reconnecting' }));
        }
      }
    };

    const offer = await pc.createOffer({ offerToReceiveAudio: false, offerToReceiveVideo: false });
    await pc.setLocalDescription(offer);
    if (offer.sdp) {
      sendSignal({ type: 'offer', sdp: offer.sdp });
    }
  }, [applyBitrateCap, sendSignal]);

  const openSignalingSocket = useCallback(() => {
    const { token, sid } = initialParams.current!;
    if (!token) {
      setState((s) => ({
        ...s,
        connectionState: 'disconnected',
        error: 'Missing pairing token. Please scan the QR code from WavCam on your Windows PC.',
      }));
      return;
    }

    const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${wsProtocol}//${window.location.host}/ws?token=${encodeURIComponent(token)}&sid=${encodeURIComponent(sid)}`;

    setState((s) => ({ ...s, connectionState: 'connecting', error: null }));
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      sendSignal({
        type: 'phone-hello',
        device: detectDeviceInfo(),
        settings: settingsRef.current,
      });
      const [track] = streamRef.current?.getVideoTracks() ?? [];
      syncTrackMetadata(track, settingsRef.current);
    };

    ws.onmessage = async (event) => {
      try {
        const msg = JSON.parse(String(event.data)) as SignalMessage;
        switch (msg.type) {
          case 'desktop-ready': {
            const merged: StreamSettings = {
              ...settingsRef.current,
              resolution: msg.settings.resolution,
              fps: msg.settings.fps,
            };
            if (
              merged.resolution !== settingsRef.current.resolution ||
              merged.fps !== settingsRef.current.fps
            ) {
              await updateCameraSettings({ resolution: merged.resolution, fps: merged.fps });
            }
            await createAndSendOffer();
            break;
          }
          case 'answer': {
            if (pcRef.current) {
              await pcRef.current.setRemoteDescription({ type: 'answer', sdp: msg.sdp });
            }
            break;
          }
          case 'ice-candidate': {
            if (pcRef.current) {
              await pcRef.current.addIceCandidate(msg.candidate);
            }
            break;
          }
          case 'control-update': {
            await updateCameraSettings(msg.patch);
            break;
          }
          case 'ping': {
            sendSignal({ type: 'pong', ts: msg.ts });
            break;
          }
          case 'disconnect': {
            manualDisconnectRef.current = true;
            cleanupPeerAndSocket();
            setState((s) => ({
              ...s,
              connectionState: 'disconnected',
              error: msg.reason || 'Disconnected by desktop.',
            }));
            break;
          }
          case 'error': {
            manualDisconnectRef.current = true;
            setState((s) => ({
              ...s,
              connectionState: 'disconnected',
              error: msg.message,
            }));
            break;
          }
        }
      } catch {
        // Ignore malformed messages
      }
    };

    ws.onerror = () => {
      setState((s) => ({
        ...s,
        error: 'Unable to reach desktop signaling server. Verify both devices are on the same Wi-Fi or Hotspot.',
      }));
    };

    ws.onclose = () => {
      if (!manualDisconnectRef.current && streamRef.current) {
        setState((s) => ({ ...s, connectionState: 'reconnecting' }));
        reconnectTimerRef.current = window.setTimeout(() => {
          openSignalingSocket();
        }, 2500);
      }
    };
  }, [cleanupPeerAndSocket, createAndSendOffer, sendSignal, syncTrackMetadata, updateCameraSettings]);

  const startStreaming = useCallback(async () => {
    manualDisconnectRef.current = false;
    setState((s) => ({ ...s, error: null, connectionState: 'connecting' }));
    try {
      const track = await acquireCameraTrack(settingsRef.current);
      setState((s) => ({ ...s, hasStarted: true }));
      syncTrackMetadata(track, settingsRef.current);
      await requestWakeLock();
      openSignalingSocket();
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Camera permission was denied. Please allow camera access and try again.';
      setState((s) => ({ ...s, connectionState: 'waiting', error: message }));
    }
  }, [acquireCameraTrack, openSignalingSocket, requestWakeLock, syncTrackMetadata]);

  const disconnect = useCallback(() => {
    manualDisconnectRef.current = true;
    sendSignal({ type: 'disconnect', reason: 'Disconnected from phone.' });
    cleanupPeerAndSocket();
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    void releaseWakeLock();
    setState((s) => ({
      ...s,
      connectionState: 'disconnected',
      hasStarted: false,
    }));
  }, [cleanupPeerAndSocket, releaseWakeLock, sendSignal, videoRef]);

  const toggleCamera = useCallback(() => {
    void updateCameraSettings({ videoEnabled: !settingsRef.current.videoEnabled });
  }, [updateCameraSettings]);

  const switchCamera = useCallback(() => {
    const nextFacing: CameraFacing =
      settingsRef.current.facingMode === 'environment' ? 'user' : 'environment';
    void updateCameraSettings({ facingMode: nextFacing });
  }, [updateCameraSettings]);

  // Handle iOS/Android backgrounding and foreground resume gracefully
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible' && state.hasStarted && !manualDisconnectRef.current) {
        void requestWakeLock();
        const [track] = streamRef.current?.getVideoTracks() ?? [];
        if (!track || track.readyState === 'ended') {
          void updateCameraSettings({ facingMode: settingsRef.current.facingMode });
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [requestWakeLock, state.hasStarted, updateCameraSettings]);

  useEffect(() => {
    return () => {
      manualDisconnectRef.current = true;
      cleanupPeerAndSocket();
      void releaseWakeLock();
      if (streamRef.current) {
        for (const t of streamRef.current.getTracks()) t.stop();
      }
    };
  }, [cleanupPeerAndSocket, releaseWakeLock]);

  return {
    ...state,
    startStreaming,
    disconnect,
    toggleCamera,
    switchCamera,
  };
}
