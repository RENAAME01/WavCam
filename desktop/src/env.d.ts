import type { PairingSessionInfo, SignalMessage } from '@wavcam/shared';

export interface WavCamElectronAPI {
  getSession: () => Promise<PairingSessionInfo>;
  regenerateSession: () => Promise<PairingSessionInfo>;
  selectInterface: (ip: string) => Promise<PairingSessionInfo>;
  disconnectPhone: () => Promise<PairingSessionInfo>;
  sendSignal: (msg: SignalMessage) => Promise<boolean>;
  getCaFingerprint: () => Promise<string>;
  resetCa: () => Promise<{ session: PairingSessionInfo; fingerprint: string }>;
  onSignal: (cb: (msg: SignalMessage) => void) => () => void;
  onPhoneConnected: (cb: () => void) => () => void;
  onPhoneDisconnected: (cb: (reason: string) => void) => () => void;
}

declare global {
  interface Window {
    wavcam: WavCamElectronAPI;
  }
}

export {};
