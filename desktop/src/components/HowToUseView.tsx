import React from 'react';
import type { PairingSessionInfo } from '@wavcam/shared';

interface HowToUseViewProps {
  session: PairingSessionInfo | null;
}

export function HowToUseView({ session }: HowToUseViewProps) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="page-header">
        <div>
          <h1>How to Use WavCam</h1>
          <p>100% offline local streaming. No app installation, no account, no cloud servers.</p>
        </div>
      </div>

      <div className="guide-grid">
        <section className="panel">
          <div className="panel-header">
            <span className="panel-title">Mode 1: Same Wi-Fi Connection Mode</span>
            <span className="badge-tag">Recommended</span>
          </div>
          <ol className="guide-steps">
            <li>
              Connect both your <strong>Windows PC</strong> and your <strong>phone</strong> to the
              same Wi-Fi router (internet access is not required).
            </li>
            <li>
              In the <strong>Dashboard</strong>, make sure your Wi-Fi network adapter is selected
              under <em>Network Adapter</em>.
            </li>
            <li>
              Open your phone&apos;s normal camera app and scan the <strong>Pairing QR code</strong>.
            </li>
            <li>
              Tap <strong>Enable Camera &amp; Connect</strong> in Chrome (Android) or Safari (iOS).
            </li>
          </ol>
        </section>

        <section className="panel">
          <div className="panel-header">
            <span className="panel-title">Mode 2: Hotspot Mode (No Router / Offline P2P)</span>
            <span className="badge-tag">Direct Link</span>
          </div>
          <ol className="guide-steps">
            <li>
              <strong>Option A (Windows Mobile Hotspot):</strong> Turn on{' '}
              <em>Settings → Network &amp; internet → Mobile hotspot</em> on Windows, then connect
              your phone to that hotspot. Select the <strong>Hotspot</strong> adapter (usually{' '}
              <span className="mono">192.168.137.1</span>) in Dashboard.
            </li>
            <li>
              <strong>Option B (Phone Hotspot):</strong> Turn on your phone&apos;s Personal Hotspot
              and connect your Windows PC to it. Select the Wi-Fi adapter in Dashboard.
            </li>
            <li>
              Scan the <strong>Pairing QR code</strong> — video streams directly between devices
              with zero router and zero internet.
            </li>
          </ol>
        </section>
      </div>

      <section className="panel">
        <div className="panel-header">
          <span className="panel-title">
            Remove Browser HTTPS Warning Permanently (One-Time Setup)
          </span>
          <span className="badge-tag">Local Root CA</span>
        </div>

        <div className="dashboard-grid" style={{ gridTemplateColumns: '220px 1fr' }}>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
            <div className="qr-box" style={{ width: 185, height: 185 }}>
              {session?.caCertQrDataUrl ? (
                <img src={session.caCertQrDataUrl} alt="WavCam Root CA Certificate QR" />
              ) : (
                <span style={{ color: '#52525b', fontSize: 12 }}>Loading QR...</span>
              )}
            </div>
            <span className="mono" style={{ color: 'var(--text-muted)', textAlign: 'center' }}>
              {session ? `${session.selectedIp}:${session.httpCertPort}/cert` : '—'}
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.5 }}>
              Mobile browsers require HTTPS for camera access. Installing your PC&apos;s unique{' '}
              <strong style={{ color: 'var(--text)' }}>WavCam Local Root CA</strong> once lets
              Android Chrome and iOS Safari trust your local PC without showing security warnings.
              (Or skip this and tap <em>Advanced → Proceed</em> / <em>Visit this website</em>.)
            </p>

            <div className="guide-grid">
              <div className="notice">
                <strong>Android (Chrome)</strong>
                <ol className="guide-steps" style={{ marginTop: 6 }}>
                  <li>Scan the Certificate QR on the left and download <span className="mono">WavCam-Local-Root-CA.crt</span>.</li>
                  <li>Open <strong>Settings → Security → Encryption &amp; credentials → Install a certificate → CA certificate</strong>.</li>
                  <li>Select the downloaded file, then restart Chrome.</li>
                </ol>
              </div>

              <div className="notice">
                <strong>iPhone / iPad (iOS Safari)</strong>
                <ol className="guide-steps" style={{ marginTop: 6 }}>
                  <li>Scan the Certificate QR in Safari and allow the profile download.</li>
                  <li>Open <strong>Settings → Profile Downloaded → Install</strong>.</li>
                  <li>Go to <strong>Settings → General → About → Certificate Trust Settings</strong> and enable full trust for <strong>WavCam Local Root CA</strong>.</li>
                </ol>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="panel">
        <span className="panel-title">Windows Firewall Note</span>
        <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.55 }}>
          On first launch, Windows Defender Firewall may prompt you to allow{' '}
          <strong style={{ color: 'var(--text)' }}>WavCam / Electron</strong>. Allow access on{' '}
          <strong style={{ color: 'var(--text)' }}>Private networks</strong> so your phone can reach
          the local HTTPS server and stream WebRTC video over Wi-Fi.
        </p>
      </section>
    </div>
  );
}
