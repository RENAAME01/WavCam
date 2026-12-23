import React, { useState } from 'react';
import type { PairingSessionInfo } from '@wavcam/shared';

interface SettingsViewProps {
  session: PairingSessionInfo | null;
  caFingerprint: string;
  onResetCa: () => Promise<void>;
}

export function SettingsView({ session, caFingerprint, onResetCa }: SettingsViewProps) {
  const [resetting, setResetting] = useState(false);

  const handleReset = async () => {
    setResetting(true);
    try {
      await onResetCa();
    } finally {
      setResetting(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="page-header">
        <div>
          <h1>Settings &amp; Security</h1>
          <p>Local network endpoints, certificate management, and Phase status.</p>
        </div>
      </div>

      <section className="panel">
        <span className="panel-title">Local Server Diagnostics</span>
        <div className="kv-list">
          <div className="kv-row">
            <span className="kv-key">Selected LAN IP</span>
            <span className="kv-val mono">{session?.selectedIp || '—'}</span>
          </div>
          <div className="kv-row">
            <span className="kv-key">HTTPS + WSS Signaling Port</span>
            <span className="kv-val mono">{session?.httpsPort ?? '—'}</span>
          </div>
          <div className="kv-row">
            <span className="kv-key">Local Certificate Helper Port</span>
            <span className="kv-val mono">{session?.httpCertPort ?? '—'}</span>
          </div>
          <div className="kv-row">
            <span className="kv-key">Cloud / External Servers</span>
            <span className="kv-val">Disabled (100% Offline LAN)</span>
          </div>
        </div>
      </section>

      <section className="panel">
        <div className="panel-header">
          <span className="panel-title">Local Root CA Certificate</span>
          <button
            type="button"
            className="btn btn-danger"
            onClick={handleReset}
            disabled={resetting}
          >
            {resetting ? 'Regenerating...' : 'Regenerate Local CA'}
          </button>
        </div>

        <div className="kv-list">
          <div className="kv-row">
            <span className="kv-key">CA SHA-256 Fingerprint</span>
            <span className="kv-val mono">{caFingerprint}</span>
          </div>
        </div>

        <div className="notice">
          Your Root CA private key is generated locally on this Windows PC and never leaves this
          machine. If you regenerate it, phones that previously installed the old CA will need to
          install the new certificate from <strong>How to Use</strong>.
        </div>
      </section>
    </div>
  );
}
