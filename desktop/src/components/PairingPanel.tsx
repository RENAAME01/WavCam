import React, { useEffect, useState } from 'react';
import type { ConnectionState, PairingSessionInfo, PhoneDeviceInfo } from '@wavcam/shared';

interface PairingPanelProps {
  session: PairingSessionInfo | null;
  connectionState: ConnectionState;
  phoneInfo: PhoneDeviceInfo | null;
  onRegenerateQr: () => void;
  onSelectInterface: (ip: string) => void;
  onOpenGuide: () => void;
}

export function PairingPanel({
  session,
  connectionState,
  phoneInfo,
  onRegenerateQr,
  onSelectInterface,
  onOpenGuide,
}: PairingPanelProps) {
  const [secondsLeft, setSecondsLeft] = useState<number>(0);

  useEffect(() => {
    if (!session) return;
    const update = () => {
      const diff = Math.max(0, Math.floor((session.expiresAt - Date.now()) / 1000));
      setSecondsLeft(diff);
    };
    update();
    const id = window.setInterval(update, 1000);
    return () => window.clearInterval(id);
  }, [session]);

  const mins = Math.floor(secondsLeft / 60);
  const secs = String(secondsLeft % 60).padStart(2, '0');

  return (
    <section className="panel">
      <div className="panel-header">
        <span className="panel-title">
          {connectionState === 'connected' ? 'Connected Device' : 'Scan to Pair'}
        </span>
        <button type="button" className="btn" onClick={onRegenerateQr}>
          New QR
        </button>
      </div>

      {connectionState === 'connected' && phoneInfo ? (
        <div className="kv-list">
          <div className="kv-row">
            <span className="kv-key">Platform</span>
            <span className="kv-val">{phoneInfo.platform}</span>
          </div>
          <div className="kv-row">
            <span className="kv-key">Browser</span>
            <span className="kv-val">{phoneInfo.browser}</span>
          </div>
          <div className="kv-row">
            <span className="kv-key">Display</span>
            <span className="kv-val">
              {phoneInfo.screenWidth} × {phoneInfo.screenHeight}
            </span>
          </div>
          <div className="kv-row">
            <span className="kv-key">Transport</span>
            <span className="kv-val">Local WebRTC P2P</span>
          </div>
        </div>
      ) : (
        <>
          <div className="qr-box">
            {session?.pairingQrDataUrl ? (
              <img src={session.pairingQrDataUrl} alt="WavCam Pairing QR Code" />
            ) : (
              <span style={{ color: '#52525b', fontSize: 12 }}>Generating QR...</span>
            )}
          </div>

          <div className="kv-list">
            <div className="kv-row">
              <span className="kv-key">Token expires</span>
              <span className="kv-val mono">
                {secondsLeft > 0 ? `${mins}:${secs}` : 'Expired — click New QR'}
              </span>
            </div>
            <div className="kv-row">
              <span className="kv-key">Local Endpoint</span>
              <span className="kv-val mono">
                {session ? `${session.selectedIp}:${session.httpsPort}` : '—'}
              </span>
            </div>
          </div>

          {session && session.interfaces.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <label className="field-label" htmlFor="iface-select">
                Network Adapter (Wi-Fi / Hotspot)
              </label>
              <select
                id="iface-select"
                className="select-input"
                value={session.selectedIp}
                onChange={(e) => onSelectInterface(e.target.value)}
              >
                {session.interfaces.map((iface) => (
                  <option key={`${iface.name}-${iface.address}`} value={iface.address}>
                    {iface.name} ({iface.address}){iface.isHotspotLikely ? ' · Hotspot' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="notice">
            <strong>100% Offline Local HTTPS.</strong> First scan shows a browser warning unless you
            install WavCam&apos;s local Root CA once.{' '}
            <button
              type="button"
              onClick={onOpenGuide}
              style={{
                background: 'none',
                border: 0,
                padding: 0,
                color: '#60a5fa',
                cursor: 'pointer',
                fontSize: 'inherit',
                textDecoration: 'underline',
              }}
            >
              Remove warning &amp; setup guide
            </button>
          </div>
        </>
      )}
    </section>
  );
}
