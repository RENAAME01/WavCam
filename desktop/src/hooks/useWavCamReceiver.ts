import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  CameraFacing,
  ConnectionState,
  PairingSessionInfo,
  PhoneDeviceInfo,
  SignalMessage,
  StreamSettings,
  StreamStats,
  VideoFps,
  VideoResolution,
} from '@wavcam/shared';

const DEFAULT_SETTINGS: StreamSettings = {
  resolution: '720p',
  fps: 30,
  facingMode: 'environment',
  videoEnabled: true,
  audioEnabled: false,
};

export function useWavCamReceiver(videoRef: React.RefObject<HTMLVideoElement | null>) {
  const [session, setSession] = useState<PairingSessionInfo | null>(null);
  const [caFingerprint, setCaFingerprint] = useState<string>('—');
  const [connectionState, setConnectionState] = useState<ConnectionState>('waiting');
  const [phoneInfo, setPhoneInfo] = useState<PhoneDeviceInfo | null>(null);
  const [settings, setSettings] = useState<StreamSettings>(DEFAULT_SETTINGS);
  const [stats, setStats] = useState<StreamStats | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const settingsRef = useRef<StreamSettings>(settings);
  settingsRef.current = settings;

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const prevBytesRef = useRef<{ bytes: number; ts: number } | null>(null);

  const closePeerConnection = useCallback(() => {
    if (pcRef.current) {
      pcRef.current.ontrack = null;
      pcRef.current.onicecandidate = null;
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    remoteStreamRef.current = null;
    prevBytesRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setStats(null);
  }, [videoRef]);

  const loadInitialSession = useCallback(async () => {
    const [info, fp] = await Promise.all([
      window.wavcam.getSession(),
      window.wavcam.getCaFingerprint(),
    ]);
    setSession(info);
    setCaFingerprint(fp);
  }, []);

  useEffect(() => {
    void loadInitialSession();
  }, [loadInitialSession]);

  const handleOffer = useCallback(
    async (sdp: string) => {
      closePeerConnection();
      setConnectionState('connecting');

      const pc = new RTCPeerConnection({
        iceServers: [],
        bundlePolicy: 'max-bundle',
      });
      pcRef.current = pc;

      pc.ontrack = (event) => {
        const stream = event.streams[0] || new MediaStream([event.track]);
        remoteStreamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {});
        }
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          void window.wavcam.sendSignal({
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
          setConnectionState('connected');
          setStatusMessage(null);
        } else if (pc.connectionState === 'disconnected') {
          setConnectionState('reconnecting');
          setStatusMessage('Wi-Fi interruption detected. Waiting for phone to reconnect...');
        } else if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          setConnectionState('waiting');
        }
      };

      await pc.setRemoteDescription({ type: 'offer', sdp });
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      if (answer.sdp) {
        await window.wavcam.sendSignal({ type: 'answer', sdp: answer.sdp });
      }
    },
    [closePeerConnection, videoRef]
  );

  // Subscribe to Electron IPC signaling events
  useEffect(() => {
    const offConnected = window.wavcam.onPhoneConnected(() => {
      setConnectionState('pairing');
      setStatusMessage(null);
    });

    const offDisconnected = window.wavcam.onPhoneDisconnected((reason) => {
      closePeerConnection();
      setPhoneInfo(null);
      setConnectionState('waiting');
      setStatusMessage(reason || null);
      void window.wavcam.getSession().then(setSession);
    });

    const offSignal = window.wavcam.onSignal((msg: SignalMessage) => {
      switch (msg.type) {
        case 'phone-hello':
          setPhoneInfo(msg.device);
          setSettings((prev) => ({
            ...prev,
            facingMode: msg.settings.facingMode,
            videoEnabled: msg.settings.videoEnabled,
          }));
          void window.wavcam.sendSignal({
            type: 'desktop-ready',
            settings: settingsRef.current,
          });
          break;
        case 'offer':
          void handleOffer(msg.sdp);
          break;
        case 'ice-candidate':
          if (pcRef.current) {
            void pcRef.current.addIceCandidate(msg.candidate).catch(() => {});
          }
          break;
        case 'state-sync':
          setSettings(msg.settings);
          break;
        case 'disconnect':
          closePeerConnection();
          setPhoneInfo(null);
          setConnectionState('waiting');
          setStatusMessage(msg.reason || 'Phone disconnected.');
          void window.wavcam.getSession().then(setSession);
          break;
      }
    });

    return () => {
      offConnected();
      offDisconnected();
      offSignal();
    };
  }, [closePeerConnection, handleOffer]);

  // Poll real WebRTC inbound-rtp stats every second while connected
  useEffect(() => {
    if (connectionState !== 'connected') return;

    const timer = window.setInterval(async () => {
      const pc = pcRef.current;
      if (!pc) return;
      try {
        const report = await pc.getStats();
        let width = 0;
        let height = 0;
        let fps = 0;
        let bitrateKbps = 0;
        let rttMs = 0;
        let packetLossPct = 0;

        report.forEach((stat) => {
          if (stat.type === 'inbound-rtp' && stat.kind === 'video') {
            width = stat.frameWidth || width;
            height = stat.frameHeight || height;
            fps = Math.round(stat.framesPerSecond || 0);

            const bytes = stat.bytesReceived || 0;
            const ts = stat.timestamp || Date.now();
            if (prevBytesRef.current && ts > prevBytesRef.current.ts) {
              const deltaBytes = bytes - prevBytesRef.current.bytes;
              const deltaSec = (ts - prevBytesRef.current.ts) / 1000;
              bitrateKbps = Math.max(0, Math.round((deltaBytes * 8) / deltaSec / 1000));
            }
            prevBytesRef.current = { bytes, ts };

            const lost = stat.packetsLost || 0;
            const recv = stat.packetsReceived || 0;
            if (recv + lost > 0) {
              packetLossPct = Number(((lost / (recv + lost)) * 100).toFixed(1));
            }
          }
          if (stat.type === 'candidate-pair' && stat.state === 'succeeded' && stat.currentRoundTripTime != null) {
            rttMs = Math.round(stat.currentRoundTripTime * 1000);
          }
        });

        let quality: StreamStats['quality'] = 'excellent';
        if (packetLossPct > 5 || rttMs > 120) quality = 'poor';
        else if (packetLossPct > 2 || rttMs > 60) quality = 'fair';
        else if (packetLossPct > 0.5 || rttMs > 25) quality = 'good';

        setStats({ width, height, fps, bitrateKbps, rttMs, packetLossPct, quality });
      } catch {
        // ignore transient stats errors
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [connectionState]);

  const sendControlPatch = useCallback((patch: Partial<StreamSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
    void window.wavcam.sendSignal({ type: 'control-update', patch });
  }, []);

  const setResolution = useCallback(
    (resolution: VideoResolution) => sendControlPatch({ resolution }),
    [sendControlPatch]
  );

  const setFps = useCallback(
    (fps: VideoFps) => sendControlPatch({ fps }),
    [sendControlPatch]
  );

  const flipCamera = useCallback(() => {
    const next: CameraFacing =
      settingsRef.current.facingMode === 'environment' ? 'user' : 'environment';
    sendControlPatch({ facingMode: next });
  }, [sendControlPatch]);

  const toggleCamera = useCallback(() => {
    sendControlPatch({ videoEnabled: !settingsRef.current.videoEnabled });
  }, [sendControlPatch]);

  const disconnect = useCallback(async () => {
    closePeerConnection();
    setPhoneInfo(null);
    setConnectionState('waiting');
    const updated = await window.wavcam.disconnectPhone();
    setSession(updated);
  }, [closePeerConnection]);

  const regenerateQr = useCallback(async () => {
    closePeerConnection();
    setPhoneInfo(null);
    setConnectionState('waiting');
    const updated = await window.wavcam.regenerateSession();
    setSession(updated);
  }, [closePeerConnection]);

  const selectInterface = useCallback(async (ip: string) => {
    const updated = await window.wavcam.selectInterface(ip);
    setSession(updated);
  }, []);

  const resetCa = useCallback(async () => {
    closePeerConnection();
    setPhoneInfo(null);
    setConnectionState('waiting');
    const result = await window.wavcam.resetCa();
    setSession(result.session);
    setCaFingerprint(result.fingerprint);
  }, [closePeerConnection]);

  return {
    session,
    caFingerprint,
    connectionState,
    phoneInfo,
    settings,
    stats,
    statusMessage,
    setResolution,
    setFps,
    flipCamera,
    toggleCamera,
    disconnect,
    regenerateQr,
    selectInterface,
    resetCa,
  };
}
