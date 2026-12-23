import React from 'react';
import type {
  ConnectionState,
  StreamSettings,
  StreamStats,
  VideoFps,
  VideoResolution,
} from '@wavcam/shared';

interface VideoPreviewProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  connectionState: ConnectionState;
  settings: StreamSettings;
  stats: StreamStats | null;
  statusMessage: string | null;
  onResolutionChange: (res: VideoResolution) => void;
  onFpsChange: (fps: VideoFps) => void;
  onFlipCamera: () => void;
  onToggleCamera: () => void;
  onDisconnect: () => void;
}

export function VideoPreview({
  videoRef,
  connectionState,
  settings,
  stats,
  statusMessage,
  onResolutionChange,
  onFpsChange,
  onFlipCamera,
  onToggleCamera,
  onDisconnect,
}: VideoPreviewProps) {
  const isConnected = connectionState === 'connected';

  return (
    <section className="panel">
      <div className="panel-header">
        <span className="panel-title">Live Camera Preview</span>
        {isConnected && stats && (
          <span className={`chip ${stats.quality}`}>
            Quality: {stats.quality.toUpperCase()} · {stats.rttMs} ms
          </span>
        )}
      </div>

      <div className="video-stage">
        <video
          ref={videoRef}
          className={`video-el ${!isConnected || !settings.videoEnabled ? 'hidden' : ''}`}
          autoPlay
          playsInline
          muted
        />

        {isConnected && stats && (
          <div className="telemetry-bar">
            <span className="chip mono">
              {stats.width > 0 ? `${stats.width}×${stats.height}` : settings.resolution} ·{' '}
              {stats.fps || settings.fps} FPS
            </span>
            <span className="chip mono">{stats.bitrateKbps} kbps</span>
          </div>
        )}

        {!isConnected && (
          <div className="video-placeholder">
            <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M23 7l-7 5 7 5V7z" />
              <rect x="1" y="5" width="15" height="14" rx="2" />
            </svg>
            <h3>
              {connectionState === 'reconnecting'
                ? 'Reconnecting to Phone...'
                : connectionState === 'connecting' || connectionState === 'pairing'
                ? 'Establishing Local WebRTC Stream...'
                : 'No Camera Connected'}
            </h3>
            <p>
              {statusMessage ||
                'Scan the QR code on the right with your Android or iPhone camera to start streaming over local Wi-Fi or Hotspot.'}
            </p>
          </div>
        )}

        {isConnected && !settings.videoEnabled && (
          <div className="video-placeholder">
            <h3>Camera Paused</h3>
            <p>Click Resume Camera below or toggle it on your phone.</p>
          </div>
        )}
      </div>

      <div className="controls-bar">
        <div className="control-group">
          <label className="field-label" htmlFor="res-select">
            Resolution
          </label>
          <select
            id="res-select"
            className="select-input"
            value={settings.resolution}
            onChange={(e) => onResolutionChange(e.target.value as VideoResolution)}
          >
            <option value="480p">480p (Low Bandwidth)</option>
            <option value="720p">720p (Balanced)</option>
            <option value="1080p">1080p (Full HD)</option>
          </select>

          <label className="field-label" htmlFor="fps-select">
            FPS
          </label>
          <select
            id="fps-select"
            className="select-input"
            value={settings.fps}
            onChange={(e) => onFpsChange(Number(e.target.value) as VideoFps)}
          >
            <option value={24}>24 FPS</option>
            <option value={30}>30 FPS</option>
            <option value={60}>60 FPS</option>
          </select>
        </div>

        <div className="control-group">
          <button type="button" className="btn" onClick={onFlipCamera} disabled={!isConnected}>
            Switch Camera ({settings.facingMode === 'environment' ? 'Rear' : 'Front'})
          </button>
          <button type="button" className="btn" onClick={onToggleCamera} disabled={!isConnected}>
            {settings.videoEnabled ? 'Pause Camera' : 'Resume Camera'}
          </button>
          <button
            type="button"
            className="btn btn-danger"
            onClick={onDisconnect}
            disabled={!isConnected && connectionState !== 'reconnecting'}
          >
            Disconnect
          </button>
        </div>
      </div>
    </section>
  );
}
