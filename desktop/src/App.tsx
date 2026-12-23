import React, { useRef, useState } from 'react';
import { Sidebar, NavTab } from './components/Sidebar';
import { PairingPanel } from './components/PairingPanel';
import { VideoPreview } from './components/VideoPreview';
import { HowToUseView } from './components/HowToUseView';
import { SettingsView } from './components/SettingsView';
import { useWavCamReceiver } from './hooks/useWavCamReceiver';

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const {
    session,
    caFingerprint,
    connectionState,
    phoneInfo,
    settings,
    stats,
    statusMessage,
    setResolution,
    setFps,
    flipCamera,
    toggleCamera,
    disconnect,
    regenerateQr,
    selectInterface,
    resetCa,
  } = useWavCamReceiver(videoRef);

  return (
    <div className="app-layout">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        connectionState={connectionState}
        selectedIp={session?.selectedIp}
      />

      <main className="main-area">
        {activeTab === 'dashboard' && (
          <>
            <div className="page-header">
              <div>
                <h1>Dashboard</h1>
                <p>Pair your phone over local Wi-Fi or Hotspot for low-latency wireless video.</p>
              </div>
            </div>

            <div className="dashboard-grid">
              <VideoPreview
                videoRef={videoRef}
                connectionState={connectionState}
                settings={settings}
                stats={stats}
                statusMessage={statusMessage}
                onResolutionChange={setResolution}
                onFpsChange={setFps}
                onFlipCamera={flipCamera}
                onToggleCamera={toggleCamera}
                onDisconnect={disconnect}
              />

              <PairingPanel
                session={session}
                connectionState={connectionState}
                phoneInfo={phoneInfo}
                onRegenerateQr={regenerateQr}
                onSelectInterface={selectInterface}
                onOpenGuide={() => setActiveTab('guide')}
              />
            </div>
          </>
        )}

        {activeTab === 'guide' && <HowToUseView session={session} />}

        {activeTab === 'settings' && (
          <SettingsView session={session} caFingerprint={caFingerprint} onResetCa={resetCa} />
        )}
      </main>
    </div>
  );
}
