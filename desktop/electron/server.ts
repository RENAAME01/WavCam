import fs from 'fs';
import http from 'http';
import https from 'https';
import path from 'path';
import { URL } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import QRCode from 'qrcode';
import type { NetworkInterfaceOption, PairingSessionInfo, SignalMessage } from '@wavcam/shared';
import { CertBundle, LocalCertManager } from './certs';
import { getLocalNetworkInterfaces } from './network';
import { PairingSessionManager } from './session';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.crt': 'application/x-x509-ca-cert',
};

export interface WavCamServerEvents {
  onSignalFromPhone: (msg: SignalMessage) => void;
  onPhoneConnected: () => void;
  onPhoneDisconnected: (reason: string) => void;
}

export class WavCamLocalServer {
  private certManager: LocalCertManager;
  private sessionManager: PairingSessionManager;
  private mobileDistDir: string;
  private events: WavCamServerEvents;

  private httpsServer: https.Server | null = null;
  private httpCertServer: http.Server | null = null;
  private wss: WebSocketServer | null = null;
  private activePhoneSocket: WebSocket | null = null;

  private httpsPort = 8443;
  private httpCertPort = 8444;
  private selectedIp = '127.0.0.1';
  private interfaces: NetworkInterfaceOption[] = [];
  private certBundle: CertBundle | null = null;

  constructor(userDataDir: string, mobileDistDir: string, events: WavCamServerEvents) {
    this.certManager = new LocalCertManager(userDataDir);
    this.sessionManager = new PairingSessionManager();
    this.mobileDistDir = mobileDistDir;
    this.events = events;
  }

  public async start(): Promise<PairingSessionInfo> {
    this.interfaces = getLocalNetworkInterfaces();
    this.selectedIp = this.interfaces[0]?.address || '127.0.0.1';
    this.certBundle = this.certManager.ensureCertificates(this.interfaces.map((i) => i.address));

    await this.startHttpsServer();
    await this.startHttpCertHelper();

    return this.getPairingSessionInfo();
  }

  private async startHttpsServer(): Promise<void> {
    if (!this.certBundle) throw new Error('Certificates not initialized');

    const tryBind = (port: number): Promise<number> =>
      new Promise((resolve, reject) => {
        const server = https.createServer(
          {
            key: this.certBundle!.serverKeyPem,
            cert: this.certBundle!.serverCertPem,
          },
          (req, res) => this.handleHttpsRequest(req, res)
        );

        server.once('error', (err: NodeJS.ErrnoException) => {
          if (err.code === 'EADDRINUSE') {
            resolve(tryBind(port + 1));
          } else {
            reject(err);
          }
        });

        server.listen(port, '0.0.0.0', () => {
          this.httpsServer = server;
          this.httpsPort = port;
          this.attachWebSocketServer(server);
          resolve(port);
        });
      });

    await tryBind(this.httpsPort);
  }

  private async startHttpCertHelper(): Promise<void> {
    const startPort = this.httpsPort + 1;
    const tryBind = (port: number): Promise<number> =>
      new Promise((resolve, reject) => {
        const server = http.createServer((req, res) => this.handleHttpCertRequest(req, res));
        server.once('error', (err: NodeJS.ErrnoException) => {
          if (err.code === 'EADDRINUSE') {
            resolve(tryBind(port + 1));
          } else {
            reject(err);
          }
        });
        server.listen(port, '0.0.0.0', () => {
          this.httpCertServer = server;
          this.httpCertPort = port;
          resolve(port);
        });
      });

    await tryBind(startPort);
  }

  private attachWebSocketServer(server: https.Server): void {
    this.wss = new WebSocketServer({ server, path: '/ws' });

    this.wss.on('connection', (ws, req) => {
      const parsed = new URL(req.url || '/', 'https://localhost');
      const token = parsed.searchParams.get('token');
      const sid = parsed.searchParams.get('sid');

      const check = this.sessionManager.validateConnection(
        token,
        sid,
        this.activePhoneSocket !== null && this.activePhoneSocket.readyState === WebSocket.OPEN
      );

      if (!check.ok) {
        const errMsg: SignalMessage = {
          type: 'error',
          code: check.code,
          message: check.message,
        };
        ws.send(JSON.stringify(errMsg));
        ws.close(4001, check.code);
        return;
      }

      this.activePhoneSocket = ws;
      this.events.onPhoneConnected();

      ws.on('message', (data) => {
        try {
          const msg = JSON.parse(data.toString()) as SignalMessage;
          this.events.onSignalFromPhone(msg);
        } catch {
          // Ignore invalid JSON payloads
        }
      });

      ws.on('close', () => {
        if (this.activePhoneSocket === ws) {
          this.activePhoneSocket = null;
          this.events.onPhoneDisconnected('Phone connection closed.');
        }
      });
    });
  }

  private handleHttpCertRequest(req: http.IncomingMessage, res: http.ServerResponse): void {
    const reqUrl = new URL(req.url || '/', 'http://localhost');
    if (reqUrl.pathname === '/ca.crt' && this.certBundle) {
      res.writeHead(200, {
        'Content-Type': 'application/x-x509-ca-cert',
        'Content-Disposition': 'attachment; filename="WavCam-Local-Root-CA.crt"',
        'Cache-Control': 'no-store',
      });
      res.end(this.certBundle.caCertPem);
      return;
    }

    // Minimal 1-page offline certificate installer helper for iOS & Android
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(`<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>WavCam Local Certificate</title>
  <style>
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #09090b; color: #f4f4f5; padding: 24px; line-height: 1.5; }
    .card { max-width: 440px; margin: 16px auto; background: #121216; border: 1px solid rgba(255,255,255,0.1); border-radius: 14px; padding: 22px; }
    h1 { margin: 0 0 8px; font-size: 20px; }
    p { margin: 0 0 16px; color: #a1a1aa; font-size: 14px; }
    a.btn { display: block; text-align: center; background: #3b82f6; color: #fff; text-decoration: none; font-weight: 600; padding: 13px 16px; border-radius: 10px; margin-bottom: 18px; }
    h2 { font-size: 14px; margin: 16px 0 6px; color: #e4e4e7; }
    ol { margin: 0; padding-left: 18px; color: #a1a1aa; font-size: 13px; }
    li { margin-bottom: 6px; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Trust WavCam Locally</h1>
    <p>Install this PC's local WavCam Root CA once to remove browser HTTPS warnings permanently. 100% offline & private to your PC.</p>
    <a class="btn" href="/ca.crt">Download WavCam Root CA (.crt)</a>
    <h2>iPhone / iPad (iOS Safari)</h2>
    <ol>
      <li>Tap <strong>Download</strong> above and allow profile download.</li>
      <li>Open <strong>Settings → Profile Downloaded → Install</strong>.</li>
      <li>Go to <strong>Settings → General → About → Certificate Trust Settings</strong> and enable full trust for <strong>WavCam Local Root CA</strong>.</li>
    </ol>
    <h2>Android (Chrome)</h2>
    <ol>
      <li>Tap <strong>Download</strong> above.</li>
      <li>Open <strong>Settings → Security → Encryption & credentials → Install a certificate → CA certificate</strong>.</li>
      <li>Select <strong>WavCam-Local-Root-CA.crt</strong>, then restart Chrome.</li>
    </ol>
  </div>
</body>
</html>`);
  }

  private handleHttpsRequest(req: http.IncomingMessage, res: http.ServerResponse): void {
    const reqUrl = new URL(req.url || '/', 'https://localhost');

    if (reqUrl.pathname === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(
        JSON.stringify({
          status: 'ok',
          httpsPort: this.httpsPort,
          httpCertPort: this.httpCertPort,
          selectedIp: this.selectedIp,
          connected: this.activePhoneSocket !== null,
        })
      );
      return;
    }

    if (reqUrl.pathname === '/ca.crt' && this.certBundle) {
      res.writeHead(200, {
        'Content-Type': 'application/x-x509-ca-cert',
        'Content-Disposition': 'attachment; filename="WavCam-Local-Root-CA.crt"',
      });
      res.end(this.certBundle.caCertPem);
      return;
    }

    // Serve compiled mobile web app static files safely
    let relPath = reqUrl.pathname === '/' ? 'index.html' : reqUrl.pathname.replace(/^\/+/, '');
    relPath = path.normalize(relPath).replace(/^(\.\.[/\\])+/, '');
    let fullPath = path.join(this.mobileDistDir, relPath);

    if (!fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
      fullPath = path.join(this.mobileDistDir, 'index.html');
    }

    if (!fs.existsSync(fullPath)) {
      res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('WavCam mobile client build not found. Run npm run build:mobile.');
      return;
    }

    const ext = path.extname(fullPath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' ? 'no-store' : 'public, max-age=3600',
    });
    fs.createReadStream(fullPath).pipe(res);
  }

  public sendSignalToPhone(msg: SignalMessage): boolean {
    if (this.activePhoneSocket && this.activePhoneSocket.readyState === WebSocket.OPEN) {
      this.activePhoneSocket.send(JSON.stringify(msg));
      return true;
    }
    return false;
  }

  public disconnectPhone(reason = 'Disconnected from desktop.'): void {
    if (this.activePhoneSocket) {
      try {
        const msg: SignalMessage = { type: 'disconnect', reason };
        if (this.activePhoneSocket.readyState === WebSocket.OPEN) {
          this.activePhoneSocket.send(JSON.stringify(msg));
        }
        this.activePhoneSocket.close(1000, 'Desktop disconnect');
      } catch {
        // ignore
      }
      this.activePhoneSocket = null;
    }
    this.sessionManager.regenerate();
  }

  public async selectInterface(ip: string): Promise<PairingSessionInfo> {
    this.interfaces = getLocalNetworkInterfaces();
    const match = this.interfaces.find((item) => item.address === ip);
    if (match) {
      this.selectedIp = match.address;
    }
    return this.getPairingSessionInfo();
  }

  public async regenerateSession(): Promise<PairingSessionInfo> {
    this.disconnectPhone('Session regenerated.');
    this.interfaces = getLocalNetworkInterfaces();
    if (!this.interfaces.some((i) => i.address === this.selectedIp)) {
      this.selectedIp = this.interfaces[0]?.address || '127.0.0.1';
    }
    return this.getPairingSessionInfo();
  }

  public async resetCA(): Promise<{ session: PairingSessionInfo; fingerprint: string }> {
    this.interfaces = getLocalNetworkInterfaces();
    this.certBundle = this.certManager.resetRootCA(this.interfaces.map((i) => i.address));
    await this.restartHttpsOnly();
    const session = await this.getPairingSessionInfo();
    return { session, fingerprint: this.certBundle.caFingerprint };
  }

  private async restartHttpsOnly(): Promise<void> {
    this.disconnectPhone('Certificate regenerated.');
    await new Promise<void>((resolve) => {
      if (this.wss) {
        this.wss.close(() => resolve());
      } else {
        resolve();
      }
    });
    await new Promise<void>((resolve) => {
      if (this.httpsServer) {
        this.httpsServer.close(() => resolve());
      } else {
        resolve();
      }
    });
    await this.startHttpsServer();
  }

  public getCaFingerprint(): string {
    return this.certBundle?.caFingerprint || '—';
  }

  public async getPairingSessionInfo(): Promise<PairingSessionInfo> {
    this.interfaces = getLocalNetworkInterfaces();
    if (!this.interfaces.some((i) => i.address === this.selectedIp)) {
      this.selectedIp = this.interfaces[0]?.address || '127.0.0.1';
    }

    const active = this.sessionManager.getCurrent();
    const pairingUrl = `https://${this.selectedIp}:${this.httpsPort}/?token=${encodeURIComponent(
      active.token
    )}&sid=${encodeURIComponent(active.sessionId)}`;
    const caCertUrl = `http://${this.selectedIp}:${this.httpCertPort}/cert`;

    const [pairingQrDataUrl, caCertQrDataUrl] = await Promise.all([
      QRCode.toDataURL(pairingUrl, {
        width: 260,
        margin: 1,
        color: { dark: '#09090b', light: '#ffffff' },
      }),
      QRCode.toDataURL(caCertUrl, {
        width: 220,
        margin: 1,
        color: { dark: '#09090b', light: '#ffffff' },
      }),
    ]);

    return {
      sessionId: active.sessionId,
      token: active.token,
      expiresAt: active.expiresAt,
      pairingUrl,
      caCertUrl,
      caCertQrDataUrl,
      pairingQrDataUrl,
      selectedIp: this.selectedIp,
      httpsPort: this.httpsPort,
      httpCertPort: this.httpCertPort,
      interfaces: this.interfaces,
    };
  }

  public async stop(): Promise<void> {
    this.disconnectPhone('Server shutting down.');
    this.wss?.close();
    this.httpsServer?.close();
    this.httpCertServer?.close();
  }
}
