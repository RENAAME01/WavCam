import crypto from 'crypto';

export interface ActiveSession {
  sessionId: string;
  token: string;
  createdAt: number;
  expiresAt: number;
  paired: boolean;
}

const DEFAULT_TTL_MS = 5 * 60 * 1000; // 5 minutes for initial pairing

export class PairingSessionManager {
  private current: ActiveSession;

  constructor() {
    this.current = this.createFresh();
  }

  private createFresh(): ActiveSession {
    const now = Date.now();
    return {
      sessionId: crypto.randomBytes(8).toString('hex'),
      token: crypto.randomBytes(24).toString('base64url'),
      createdAt: now,
      expiresAt: now + DEFAULT_TTL_MS,
      paired: false,
    };
  }

  public getCurrent(): ActiveSession {
    if (!this.current.paired && Date.now() > this.current.expiresAt) {
      this.current = this.createFresh();
    }
    return this.current;
  }

  public regenerate(): ActiveSession {
    this.current = this.createFresh();
    return this.current;
  }

  public validateConnection(
    token: string | null,
    sid: string | null,
    hasActiveSocket: boolean
  ): { ok: true } | { ok: false; code: string; message: string } {
    if (!token || !sid) {
      return {
        ok: false,
        code: 'MISSING_TOKEN',
        message: 'Pairing token missing. Please scan the QR code again.',
      };
    }

    if (sid !== this.current.sessionId) {
      return {
        ok: false,
        code: 'INVALID_SESSION',
        message: 'Pairing session expired or replaced. Please scan the new QR code.',
      };
    }

    const expectedBuf = Buffer.from(this.current.token);
    const providedBuf = Buffer.from(token);
    const matches =
      expectedBuf.length === providedBuf.length && crypto.timingSafeEqual(expectedBuf, providedBuf);

    if (!matches) {
      return {
        ok: false,
        code: 'INVALID_TOKEN',
        message: 'Invalid pairing token. Connection rejected.',
      };
    }

    // If not yet paired, enforce token expiry strictly.
    // Once paired, allow the same paired phone to reconnect after brief Wi-Fi drops.
    if (!this.current.paired && Date.now() > this.current.expiresAt) {
      return {
        ok: false,
        code: 'EXPIRED_TOKEN',
        message: 'Pairing QR code expired. Generate a fresh QR code on your PC.',
      };
    }

    if (hasActiveSocket) {
      return {
        ok: false,
        code: 'ALREADY_CONNECTED',
        message: 'Another device is already connected to this WavCam session.',
      };
    }

    this.current.paired = true;
    return { ok: true };
  }
}
