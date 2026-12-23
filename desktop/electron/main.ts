import path from 'path';
import { app, BrowserWindow, ipcMain } from 'electron';
import type { SignalMessage } from '@wavcam/shared';
import { WavCamLocalServer } from './server';

let mainWindow: BrowserWindow | null = null;
let localServer: WavCamLocalServer | null = null;

function resolveMobileDistDir(): string {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'mobile-dist');
  }
  return path.resolve(__dirname, '../../../../mobile/dist');
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1220,
    height: 780,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: '#09090b',
    title: 'WavCam',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const devServerUrl = process.env.WAVCAM_DEV_URL;
  if (devServerUrl) {
    void mainWindow.loadURL(devServerUrl);
  } else {
    const rendererIndex = path.resolve(__dirname, '../../../dist/index.html');
    void mainWindow.loadFile(rendererIndex);
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

async function bootstrap(): Promise<void> {
  const userDataDir = app.getPath('userData');
  localServer = new WavCamLocalServer(userDataDir, resolveMobileDistDir(), {
    onSignalFromPhone: (msg: SignalMessage) => {
      mainWindow?.webContents.send('wavcam:signal', msg);
    },
    onPhoneConnected: () => {
      mainWindow?.webContents.send('wavcam:phone-connected');
    },
    onPhoneDisconnected: (reason: string) => {
      mainWindow?.webContents.send('wavcam:phone-disconnected', reason);
    },
  });

  await localServer.start();

  ipcMain.handle('wavcam:get-session', async () => {
    return localServer!.getPairingSessionInfo();
  });

  ipcMain.handle('wavcam:regenerate-session', async () => {
    return localServer!.regenerateSession();
  });

  ipcMain.handle('wavcam:select-interface', async (_event, ip: string) => {
    return localServer!.selectInterface(ip);
  });

  ipcMain.handle('wavcam:disconnect-phone', async () => {
    localServer!.disconnectPhone('Disconnected by user on Windows PC.');
    return localServer!.getPairingSessionInfo();
  });

  ipcMain.handle('wavcam:send-signal', (_event, msg: SignalMessage) => {
    return localServer!.sendSignalToPhone(msg);
  });

  ipcMain.handle('wavcam:get-ca-fingerprint', () => {
    return localServer!.getCaFingerprint();
  });

  ipcMain.handle('wavcam:reset-ca', async () => {
    return localServer!.resetCA();
  });

  createWindow();
}

app.whenReady().then(() => {
  void bootstrap();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  void localServer?.stop();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
