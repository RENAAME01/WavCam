import React, { useRef } from 'react';
import { useWavCamSender } from './hooks/useWavCamSender';

export default function App() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const {
    connectionState,
    error,
    settings,
    actualResolution,
    actualFps,
    hasStarted,
    hasToken,
    startStreaming,
    disconnect,
    toggleCamera,
    switchCamera,
  } = useWavCamSender(videoRef);

  const statusLabel =
    connectionState === 'connected'
      ? 'Live on PC'
      : connectionState === 'connecting'
      ? 'Connecting...'
      : connectionState === 'reconnecting'
      ? 'Reconnecting...'
      : connectionState === 'disconnected'
      ? 'Disconnected'
      : 'Ready to Pair';

  return (
    <div className="mobile-shell">
      <header className="top-bar">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <path d="M23 7l-7 5 7 5V7z" />
              <rect x="1" y="5" width="15" height="14" rx="2" />
            </svg>
          </div>
          <span>WavCam</span>
        </div>

        <div className={`status-pill ${error && connectionState !== 'connected' ? 'error' : connectionState}`}>
          <span className="status-dot" />
          <span>{statusLabel}</span>
        </div>
      </header>

      <main className="stage">
        <video
          ref={videoRef}
          className={`preview-video ${settings.facingMode === 'user' ? 'mirrored' : ''} ${
            !settings.videoEnabled || !hasStarted ? 'hidden' : ''
          }`}
          autoPlay
          playsInline
          muted
        />

        {hasStarted && (
          <div className="meta-badges">
            <span className="meta-chip">
              {actualResolution} {actualFps ? `· ${actualFps} FPS` : ''}
            </span>
            <span className="meta-chip">
              {settings.facingMode === 'environment' ? 'Rear Cam' : 'Front Cam'}
            </span>
          </div>
        )}

        {!hasStarted && (
          <div className="stage-overlay">
            <h2>Connect Phone Camera</h2>
            <p>
              Stream directly to your Windows PC over local Wi-Fi or Hotspot. No cloud servers, no
              app install.
            </p>
            {error && <div className="error-box">{error}</div>}
            <button
              type="button"
              className="primary-btn"
              onClick={startStreaming}
              disabled={!hasToken || connectionState === 'connecting'}
            >
              {connectionState === 'connecting' ? 'Starting Camera...' : 'Enable Camera & Connect'}
            </button>
            <span className="hint-note">
              Keep this page open while streaming so iOS/Android keeps the camera active.
            </span>
          </div>
        )}

        {hasStarted && !settings.videoEnabled && (
          <div className="stage-overlay">
            <h2>Camera Paused</h2>
            <p>Video transmission is paused. Tap Camera below to resume streaming.</p>
          </div>
        )}

        {hasStarted && error && (
          <div
            style={{
              position: 'absolute',
              bottom: 14,
              left: 14,
              right: 14,
              display: 'flex',
              justifyContent: 'center',
            }}
          >
            <div className="error-box">{error}</div>
          </div>
        )}
      </main>

      <footer className="controls-dock">
        <button
          type="button"
          className="ctrl-btn"
          onClick={switchCamera}
          disabled={!hasStarted}
          aria-label="Switch Camera"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
            <path d="M11 19H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h5" />
            <path d="M13 5h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-5" />
            <circle cx="12" cy="12" r="3" />
            <path d="m18 22-3-3 3-3" />
            <path d="m6 2 3 3-3 3" />
          </svg>
          <span>Flip</span>
        </button>

        <button
          type="button"
          className={`ctrl-btn ${!settings.videoEnabled ? 'off' : ''}`}
          onClick={toggleCamera}
          disabled={!hasStarted}
          aria-label="Toggle Camera"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
            {settings.videoEnabled ? (
              <>
                <path d="M23 7l-7 5 7 5V7z" />
                <rect x="1" y="5" width="15" height="14" rx="2" />
              </>
            ) : (
              <>
                <path d="M16 16v1a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2" />
                <path d="M10.66 5H14a2 2 0 0 1 2 2v3.34l1 1L23 7v10" />
                <line x1="1" y1="1" x2="23" y2="23" />
              </>
            )}
          </svg>
          <span>{settings.videoEnabled ? 'Camera On' : 'Camera Off'}</span>
        </button>

        <button
          type="button"
          className="ctrl-btn danger"
          onClick={disconnect}
          disabled={!hasStarted && connectionState !== 'connected'}
          aria-label="Disconnect"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
            <path d="M18.36 6.64a9 9 0 1 1-12.73 0" />
            <line x1="12" y1="2" x2="12" y2="12" />
          </svg>
          <span>Disconnect</span>
        </button>
      </footer>
    </div>
  );
}
