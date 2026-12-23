import { contextBridge, ipcRenderer } from 'electron';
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

const api: WavCamElectronAPI = {
  getSession: () => ipcRenderer.invoke('wavcam:get-session'),
  regenerateSession: () => ipcRenderer.invoke('wavcam:regenerate-session'),
  selectInterface: (ip: string) => ipcRenderer.invoke('wavcam:select-interface', ip),
  disconnectPhone: () => ipcRenderer.invoke('wavcam:disconnect-phone'),
  sendSignal: (msg: SignalMessage) => ipcRenderer.invoke('wavcam:send-signal', msg),
  getCaFingerprint: () => ipcRenderer.invoke('wavcam:get-ca-fingerprint'),
  resetCa: () => ipcRenderer.invoke('wavcam:reset-ca'),
  onSignal: (cb) => {
    const listener = (_event: Electron.IpcRendererEvent, msg: SignalMessage) => cb(msg);
    ipcRenderer.on('wavcam:signal', listener);
    return () => ipcRenderer.removeListener('wavcam:signal', listener);
  },
  onPhoneConnected: (cb) => {
    const listener = () => cb();
    ipcRenderer.on('wavcam:phone-connected', listener);
    return () => ipcRenderer.removeListener('wavcam:phone-connected', listener);
  },
  onPhoneDisconnected: (cb) => {
    const listener = (_event: Electron.IpcRendererEvent, reason: string) => cb(reason);
    ipcRenderer.on('wavcam:phone-disconnected', listener);
    return () => ipcRenderer.removeListener('wavcam:phone-disconnected', listener);
  },
};

contextBridge.exposeInMainWorld('wavcam', api);
