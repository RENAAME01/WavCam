export type VideoResolution = '480p' | '720p' | '1080p';
export type VideoFps = 24 | 30 | 60;
export type CameraFacing = 'user' | 'environment';

export interface ResolutionSpec {
  width: number;
  height: number;
  label: string;
}

export const RESOLUTION_MAP: Record<VideoResolution, ResolutionSpec> = {
  '480p': { width: 854, height: 480, label: '480p (SD)' },
  '720p': { width: 1280, height: 720, label: '720p (HD)' },
  '1080p': { width: 1920, height: 1080, label: '1080p (Full HD)' },
};

export interface PhoneDeviceInfo {
  userAgent: string;
  platform: 'iOS' | 'Android' | 'Other';
  browser: string;
  screenWidth: number;
  screenHeight: number;
}

export interface StreamSettings {
  resolution: VideoResolution;
  fps: VideoFps;
  facingMode: CameraFacing;
  videoEnabled: boolean;
  audioEnabled: boolean;
}

export interface NetworkInterfaceOption {
  name: string;
  address: string;
  isHotspotLikely: boolean;
}

export interface PairingSessionInfo {
  sessionId: string;
  token: string;
  expiresAt: number;
  pairingUrl: string;
  caCertUrl: string;
  caCertQrDataUrl: string;
  pairingQrDataUrl: string;
  selectedIp: string;
  httpsPort: number;
  httpCertPort: number;
  interfaces: NetworkInterfaceOption[];
}

export type ConnectionState =
  | 'waiting'
  | 'pairing'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'disconnected';

export interface StreamStats {
  width: number;
  height: number;
  fps: number;
  bitrateKbps: number;
  rttMs: number;
  packetLossPct: number;
  quality: 'excellent' | 'good' | 'fair' | 'poor';
}

// WebSocket / IPC signaling messages between Phone <-> Desktop
export type SignalMessage =
  | {
      type: 'phone-hello';
      device: PhoneDeviceInfo;
      settings: StreamSettings;
    }
  | {
      type: 'desktop-ready';
      settings: StreamSettings;
    }
  | {
      type: 'offer';
      sdp: string;
    }
  | {
      type: 'answer';
      sdp: string;
    }
  | {
      type: 'ice-candidate';
      candidate: {
        candidate: string;
        sdpMid: string | null;
        sdpMLineIndex: number | null;
        usernameFragment?: string | null;
      };
    }
  | {
      type: 'control-update';
      patch: Partial<StreamSettings>;
    }
  | {
      type: 'state-sync';
      settings: StreamSettings;
      actualWidth?: number;
      actualHeight?: number;
      actualFps?: number;
    }
  | {
      type: 'ping';
      ts: number;
    }
  | {
      type: 'pong';
      ts: number;
    }
  | {
      type: 'disconnect';
      reason?: string;
    }
  | {
      type: 'error';
      code: string;
      message: string;
    };
