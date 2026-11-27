import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { AppId } from '@/core/contracts';
import { launchAppById } from '@/core/services/bootstrap';
import { useDesktopStore } from '@/core/services/desktopStore';
import { selectHasFullscreenOnActiveWorkspace, useWmStore } from '@/core/wm/store';
import './shell.css';

let popoutCloseTimer: number | null = null;
let popoutPinned = false;
let hoverOpenedAt = 0;
const pinListeners = new Set<(pinned: boolean) => void>();

function notifyPinListeners(): void {
  for (const listener of pinListeners) {
    listener(popoutPinned);
  }
}

export function isPopoutPinned(): boolean {
  return popoutPinned;
}

export function getHoverOpenedAt(): number {
  return hoverOpenedAt;
}

export function markPopoutHoverOpened(): void {
  popoutPinned = false;
  hoverOpenedAt = Date.now();
  notifyPinListeners();
}

export function pinPopout(): void {
  cancelPopoutClose();
  popoutPinned = true;
  hoverOpenedAt = 0;
  notifyPinListeners();
}

export function resetPopoutPinState(): void {
  cancelPopoutClose();
  popoutPinned = false;
  hoverOpenedAt = 0;
  notifyPinListeners();
}

export function closePopout(): void {
  resetPopoutPinState();
  useDesktopStore.getState().setPopout(null);
}

export function cancelPopoutClose(): void {
  if (popoutCloseTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(popoutCloseTimer);
    popoutCloseTimer = null;
  }
}

export function schedulePopoutClose(delayMs = 200): void {
  if (popoutPinned) return;
  cancelPopoutClose();
  if (typeof window === 'undefined') return;
  popoutCloseTimer = window.setTimeout(() => {
    popoutCloseTimer = null;
    if (popoutPinned) return;
    hoverOpenedAt = 0;
    useDesktopStore.getState().setPopout(null);
  }, delayMs);
}

interface SimNetwork {
  ssid: string;
  strength: number;
  secure: boolean;
  band: string;
}

const SIMULATED_NETWORKS: SimNetwork[] = [
  { ssid: 'CachyOS-5GHz', strength: 92, secure: true, band: '5 GHz' },
  { ssid: 'HomeNet-6E', strength: 78, secure: true, band: '6 GHz' },
  { ssid: 'CoffeeLab-Guest', strength: 56, secure: false, band: '2.4 GHz' },
  { ssid: 'eduroam', strength: 42, secure: true, band: '5 GHz' },
];

interface SimBluetoothDevice {
  id: string;
  name: string;
  icon: string;
  battery: number;
  connected: boolean;
}

const INITIAL_BT_DEVICES: SimBluetoothDevice[] = [
  { id: 'wh1000xm5', name: 'WH-1000XM5', icon: 'headphones', battery: 84, connected: true },
  { id: 'keychron-k2', name: 'Keychron K2 Pro', icon: 'keyboard', battery: 62, connected: true },
  { id: 'mx-master-3s', name: 'MX Master 3S', icon: 'mouse', battery: 91, connected: false },
];

type PowerProfile = 'saver' | 'balanced' | 'performance';

const APP_CATEGORY_ICONS: Record<AppId, string> = {
  kitty: 'terminal',
  thunar: 'folder',
  projects: 'web',
  codium: 'code',
  btop: 'monitor_heart',
  qalculate: 'calculate',
  music: 'queue_music',
  nexus: 'settings',
  shortcuts: 'keyboard',
};

function getWifiStrengthIcon(strength: number): string {
  if (strength >= 80) return 'network_wifi';
  if (strength >= 60) return 'network_wifi_3_bar';
  if (strength >= 40) return 'network_wifi_2_bar';
  if (strength >= 20) return 'network_wifi_1_bar';
  return 'signal_wifi_0_bar';
}

const ActiveWindowPopout: React.FC = () => {
  const focusedWindowId = useWmStore((s) => s.focusedWindowId);
  const windows = useWmStore((s) => s.windows);
  const activeWorkspace = useWmStore((s) => s.activeWorkspace);
  const activeSpecial = useWmStore((s) => s.activeSpecial);
  const closeWindow = useWmStore((s) => s.closeWindow);
  const toggleFloating = useWmStore((s) => s.toggleFloating);
  const togglePin = useWmStore((s) => s.togglePin);
  const toggleFullscreen = useWmStore((s) => s.toggleFullscreen);
  const setPopout = useDesktopStore((s) => s.setPopout);
  const toggleDrawer = useDesktopStore((s) => s.toggleDrawer);

  const candidateWin = focusedWindowId ? windows[focusedWindowId] : undefined;
  const effectiveWs = activeSpecial ?? activeWorkspace;
  const activeWin =
    candidateWin && (candidateWin.pinned || candidateWin.workspace === effectiveWs)
      ? candidateWin
      : undefined;

  if (!activeWin) {
    const wsLabel = activeSpecial ?? `Workspace ${activeWorkspace}`;
    return (
      <div className="popout-section" data-testid="popout-activewindow">
        <div className="popout-aw-header">
          <div className="popout-aw-icon-badge">
            <span className="material-icon">desktop_windows</span>
          </div>
          <div className="popout-aw-meta">
            <div className="popout-title">Desktop</div>
            <div className="popout-subtitle">{wsLabel} · No active window</div>
          </div>
        </div>
        <button
          type="button"
          className="popout-action-btn primary"
          onClick={() => {
            setPopout(null);
            toggleDrawer('launcher');
          }}
        >
          <span className="material-icon">rocket_launch</span>
          <span>Open Launcher</span>
        </button>
      </div>
    );
  }

  const rect = activeWin.floating ? activeWin.floatRect : activeWin.tiledRect;
  const appIcon = APP_CATEGORY_ICONS[activeWin.appId] ?? 'desktop_windows';

  const handleTogglePin = () => {
    if (!activeWin.floating) {
      toggleFloating(activeWin.id);
    }
    togglePin(activeWin.id);
  };

  return (
    <div className="popout-section" data-testid="popout-activewindow">
      <div className="popout-aw-header">
        <div className="popout-aw-icon-badge">
          <span className="material-icon">{appIcon}</span>
        </div>
        <div className="popout-aw-meta">
          <div className="popout-title" title={activeWin.title}>
            {activeWin.title}
          </div>
          <div className="popout-subtitle">
            {activeWin.wmClass} · PID {activeWin.pid}
          </div>
        </div>
      </div>

      <div className="popout-aw-chips">
        <span className="popout-chip">
          WS {typeof activeWin.workspace === 'string' ? activeWin.workspace.replace('special:', '') : activeWin.workspace}
        </span>
        <span className="popout-chip">{activeWin.floating ? 'Floating' : 'Tiled'}</span>
        {activeWin.pinned && <span className="popout-chip accent">Pinned</span>}
        <span className="popout-chip">
          {Math.round(rect.width)}×{Math.round(rect.height)}
        </span>
      </div>

      <div className="popout-aw-controls">
        <button
          type="button"
          className={`popout-ctrl-btn${activeWin.floating ? ' is-active' : ''}`}
          data-testid="popout-win-float"
          onClick={() => toggleFloating(activeWin.id)}
          title={activeWin.floating ? 'Tile window' : 'Float window'}
        >
          <span className="material-icon">
            {activeWin.floating ? 'grid_view' : 'picture_in_picture_alt'}
          </span>
          <span>{activeWin.floating ? 'Tile' : 'Float'}</span>
        </button>

        <button
          type="button"
          className={`popout-ctrl-btn${activeWin.pinned ? ' is-active' : ''}`}
          data-testid="popout-win-pin"
          onClick={handleTogglePin}
          title={activeWin.pinned ? 'Unpin window' : 'Pin across workspaces'}
        >
          <span className="material-icon">keep</span>
          <span>{activeWin.pinned ? 'Pinned' : 'Pin'}</span>
        </button>

        <button
          type="button"
          className={`popout-ctrl-btn${activeWin.fullscreen === 'fullscreen' ? ' is-active' : ''}`}
          data-testid="popout-win-fullscreen"
          onClick={() => toggleFullscreen('fullscreen', activeWin.id)}
          title="Toggle fullscreen"
        >
          <span className="material-icon">
            {activeWin.fullscreen === 'fullscreen' ? 'fullscreen_exit' : 'fullscreen'}
          </span>
          <span>Full</span>
        </button>

        <button
          type="button"
          className="popout-ctrl-btn danger"
          data-testid="popout-win-close"
          onClick={() => {
            closeWindow(activeWin.id);
            setPopout(null);
          }}
          title="Close window"
        >
          <span className="material-icon">close</span>
          <span>Close</span>
        </button>
      </div>
    </div>
  );
};

const NetworkPopout: React.FC = () => {
  const wifiEnabled = useDesktopStore((s) => s.wifiEnabled);
  const vpnConnected = useDesktopStore((s) => s.vpnConnected);
  const toggleQuickState = useDesktopStore((s) => s.toggleQuickState);

  const [activeSsid, setActiveSsid] = useState<string | null>('CachyOS-5GHz');
  const [scanning, setScanning] = useState(false);
  const scanTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (scanTimerRef.current !== null) {
        window.clearTimeout(scanTimerRef.current);
      }
    };
  }, []);

  const handleRescan = () => {
    if (!wifiEnabled || scanning) return;
    setScanning(true);
    scanTimerRef.current = window.setTimeout(() => {
      scanTimerRef.current = null;
      setScanning(false);
    }, 850);
  };

  return (
    <div className="popout-section" data-testid="popout-network">
      <div className="popout-heading">Wireless</div>

      <div className="popout-toggle-row">
        <span>Wi-Fi Enabled</span>
        <button
          type="button"
          role="switch"
          aria-checked={wifiEnabled}
          aria-label="Toggle Wi-Fi"
          data-testid="popout-wifi-toggle"
          className={`m3-switch${wifiEnabled ? ' checked' : ''}`}
          onClick={() => toggleQuickState('wifiEnabled')}
        >
          <span className="m3-switch-thumb" />
        </button>
      </div>

      <div className="popout-toggle-row">
        <span>WireGuard VPN</span>
        <button
          type="button"
          role="switch"
          aria-checked={vpnConnected}
          aria-label="Toggle VPN"
          className={`m3-switch${vpnConnected ? ' checked' : ''}`}
          onClick={() => toggleQuickState('vpnConnected')}
        >
          <span className="m3-switch-thumb" />
        </button>
      </div>

      {wifiEnabled ? (
        <>
          <div className="popout-subtitle">
            {SIMULATED_NETWORKS.length} networks available
          </div>
          <div className="popout-list">
            {SIMULATED_NETWORKS.map((net) => {
              const isConnected = activeSsid === net.ssid;
              return (
                <div
                  key={net.ssid}
                  className={`popout-list-row${isConnected ? ' is-connected' : ''}`}
                >
                  <span className="material-icon popout-row-icon">
                    {getWifiStrengthIcon(net.strength)}
                  </span>
                  {net.secure && (
                    <span className="material-icon popout-lock-icon">lock</span>
                  )}
                  <div className="popout-row-label">
                    <span className="popout-row-name">{net.ssid}</span>
                    <span className="popout-row-meta">{net.band} · {net.strength}%</span>
                  </div>
                  <button
                    type="button"
                    className={`popout-link-btn${isConnected ? ' active' : ''}`}
                    onClick={() => setActiveSsid(isConnected ? null : net.ssid)}
                    title={isConnected ? 'Disconnect' : 'Connect'}
                    aria-label={isConnected ? `Disconnect from ${net.ssid}` : `Connect to ${net.ssid}`}
                  >
                    <span className="material-icon">{isConnected ? 'link_off' : 'link'}</span>
                  </button>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            className="popout-action-btn tonal"
            onClick={handleRescan}
            disabled={scanning}
          >
            <span className={`material-icon${scanning ? ' spin' : ''}`}>wifi_find</span>
            <span>{scanning ? 'Scanning…' : 'Rescan networks'}</span>
          </button>
        </>
      ) : (
        <div className="popout-empty-note">Wi-Fi adapter is powered off.</div>
      )}
    </div>
  );
};

const BluetoothPopout: React.FC = () => {
  const bluetoothEnabled = useDesktopStore((s) => s.bluetoothEnabled);
  const toggleQuickState = useDesktopStore((s) => s.toggleQuickState);
  const setPopout = useDesktopStore((s) => s.setPopout);

  const [discovering, setDiscovering] = useState(false);
  const [devices, setDevices] = useState<SimBluetoothDevice[]>(INITIAL_BT_DEVICES);

  const toggleDevice = (id: string) => {
    if (!bluetoothEnabled) return;
    setDevices((prev) =>
      prev.map((d) => (d.id === id ? { ...d, connected: !d.connected } : d)),
    );
  };

  const connectedCount = bluetoothEnabled
    ? devices.filter((d) => d.connected).length
    : 0;

  return (
    <div className="popout-section" data-testid="popout-bluetooth">
      <div className="popout-heading">Bluetooth</div>

      <div className="popout-toggle-row">
        <span>Enabled</span>
        <button
          type="button"
          role="switch"
          aria-checked={bluetoothEnabled}
          aria-label="Toggle Bluetooth"
          data-testid="popout-bt-toggle"
          className={`m3-switch${bluetoothEnabled ? ' checked' : ''}`}
          onClick={() => toggleQuickState('bluetoothEnabled')}
        >
          <span className="m3-switch-thumb" />
        </button>
      </div>

      <div className="popout-toggle-row">
        <span>Discovering</span>
        <button
          type="button"
          role="switch"
          aria-checked={discovering && bluetoothEnabled}
          aria-label="Toggle Bluetooth Discovery"
          disabled={!bluetoothEnabled}
          className={`m3-switch${discovering && bluetoothEnabled ? ' checked' : ''}`}
          onClick={() => setDiscovering((v) => !v)}
        >
          <span className="m3-switch-thumb" />
        </button>
      </div>

      <div className="popout-subtitle">
        {devices.length} devices available
        {connectedCount > 0 ? ` (${connectedCount} connected)` : ''}
      </div>

      <div className="popout-list">
        {devices.map((dev) => {
          const isConn = bluetoothEnabled && dev.connected;
          return (
            <div key={dev.id} className={`popout-list-row${isConn ? ' is-connected' : ''}`}>
              <span className="material-icon popout-row-icon">{dev.icon}</span>
              <div className="popout-row-label">
                <span className="popout-row-name">{dev.name}</span>
                {isConn && (
                  <span className="popout-row-meta">Battery {dev.battery}%</span>
                )}
              </div>
              <button
                type="button"
                className={`popout-link-btn${isConn ? ' active' : ''}`}
                disabled={!bluetoothEnabled}
                onClick={() => toggleDevice(dev.id)}
                title={isConn ? 'Disconnect' : 'Connect'}
                aria-label={isConn ? `Disconnect ${dev.name}` : `Connect ${dev.name}`}
              >
                <span className="material-icon">{isConn ? 'link_off' : 'link'}</span>
              </button>
            </div>
          );
        })}
      </div>

      <button
        type="button"
        className="popout-action-btn tonal"
        onClick={() => {
          setPopout(null);
          launchAppById('nexus');
        }}
      >
        <span className="material-icon">settings</span>
        <span>Open settings</span>
      </button>
    </div>
  );
};

const BatteryPopout: React.FC = () => {
  const brightness = useDesktopStore((s) => s.brightness);
  const gameMode = useDesktopStore((s) => s.gameMode);
  const toggleQuickState = useDesktopStore((s) => s.toggleQuickState);

  const [profile, setProfile] = useState<PowerProfile>('balanced');
  const [batteryPct, setBatteryPct] = useState(88);
  const [charging, setCharging] = useState(false);

  useEffect(() => {
    const nav = navigator as Navigator & {
      getBattery?: () => Promise<{ level: number; charging: boolean }>;
    };
    if (typeof nav.getBattery !== 'function') return;
    nav
      .getBattery()
      .then((bat) => {
        if (typeof bat.level === 'number') {
          setBatteryPct(Math.round(bat.level * 100));
        }
        setCharging(Boolean(bat.charging));
      })
      .catch(() => {});
  }, []);

  const profileLabels: Record<PowerProfile, string> = {
    saver: 'Power Saver',
    balanced: 'Balanced',
    performance: 'Performance',
  };

  const timeText = charging
    ? batteryPct >= 99
      ? 'Fully charged!'
      : 'Time until charged: 24 mins'
    : 'Time remaining: 4 hours, 18 mins';

  return (
    <div className="popout-section" data-testid="popout-battery">
      <div className="popout-heading">Power &amp; Battery</div>

      <div className="popout-battery-stats">
        <div className="popout-battery-main">
          <span className="material-icon">
            {charging ? 'battery_charging_full' : 'battery_5_bar'}
          </span>
          <span>Remaining: {batteryPct}%</span>
        </div>
        <div className="popout-subtitle">{timeText}</div>
        <div className="popout-subtitle">
          Profile: {profileLabels[profile]} · Brightness {Math.round(brightness * 100)}%
        </div>
      </div>

      <div className="popout-profile-pill" role="radiogroup" aria-label="Power profile">
        <div className={`popout-profile-indicator pos-${profile}`} />
        <button
          type="button"
          role="radio"
          aria-checked={profile === 'saver'}
          aria-label="Power Saver"
          className={`popout-profile-btn${profile === 'saver' ? ' active' : ''}`}
          onClick={() => setProfile('saver')}
          title="Power Saver"
        >
          <span className="material-icon">energy_savings_leaf</span>
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={profile === 'balanced'}
          aria-label="Balanced"
          className={`popout-profile-btn${profile === 'balanced' ? ' active' : ''}`}
          onClick={() => setProfile('balanced')}
          title="Balanced"
        >
          <span className="material-icon">balance</span>
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={profile === 'performance'}
          aria-label="Performance"
          className={`popout-profile-btn${profile === 'performance' ? ' active' : ''}`}
          onClick={() => setProfile('performance')}
          title="Performance"
        >
          <span className="material-icon">rocket_launch</span>
        </button>
      </div>

      <div className="popout-toggle-row">
        <span>GameMode Boost</span>
        <button
          type="button"
          role="switch"
          aria-checked={gameMode}
          aria-label="Toggle GameMode"
          className={`m3-switch${gameMode ? ' checked' : ''}`}
          onClick={() => toggleQuickState('gameMode')}
        >
          <span className="m3-switch-thumb" />
        </button>
      </div>
    </div>
  );
};

const AudioPopout: React.FC = () => {
  const volume = useDesktopStore((s) => s.volume);
  const muted = useDesktopStore((s) => s.muted);
  const sourceVolume = useDesktopStore((s) => s.sourceVolume);
  const sourceMuted = useDesktopStore((s) => s.sourceMuted);
  const setVolume = useDesktopStore((s) => s.setVolume);
  const toggleMute = useDesktopStore((s) => s.toggleMute);
  const setSourceVolume = useDesktopStore((s) => s.setSourceVolume);
  const toggleSourceMute = useDesktopStore((s) => s.toggleSourceMute);
  const adjustVolume = useDesktopStore((s) => s.adjustVolume);
  const setPopout = useDesktopStore((s) => s.setPopout);

  const [sinkIdx, setSinkIdx] = useState(0);
  const sinks = ['Built-in Speakers', 'USB-C Studio DAC'];

  const volPct = Math.round(volume * 100);
  const micPct = Math.round(sourceVolume * 100);

  return (
    <div className="popout-section" data-testid="popout-audio">
      <div className="popout-heading">
        Output ({muted ? 'Muted' : `${volPct}%`})
      </div>

      <div className="popout-device-chips">
        {sinks.map((label, idx) => (
          <button
            key={label}
            type="button"
            className={`popout-chip-btn${sinkIdx === idx ? ' active' : ''}`}
            onClick={() => setSinkIdx(idx)}
          >
            {label}
          </button>
        ))}
      </div>

      <div
        className="popout-slider-row"
        onWheel={(e) => adjustVolume(e.deltaY < 0 ? 0.05 : -0.05)}
      >
        <button
          type="button"
          className={`popout-mute-btn${muted ? ' is-muted' : ''}`}
          data-testid="popout-speaker-mute"
          onClick={toggleMute}
          aria-label={muted ? 'Unmute speaker' : 'Mute speaker'}
          title={muted ? 'Unmute' : 'Mute'}
        >
          <span className="material-icon">
            {muted ? 'no_sound' : volume >= 0.5 ? 'volume_up' : volume > 0 ? 'volume_down' : 'volume_mute'}
          </span>
        </button>
        <input
          type="range"
          min={0}
          max={100}
          value={muted ? 0 : volPct}
          aria-label="Speaker volume"
          data-testid="popout-speaker-slider"
          className="m3-slider"
          style={{ ['--slider-pct' as string]: `${muted ? 0 : volPct}%` }}
          onChange={(e) => setVolume(Number(e.target.value) / 100)}
        />
      </div>

      <div className="popout-heading">
        Input · Mic ({sourceMuted ? 'Muted' : `${micPct}%`})
      </div>

      <div className="popout-slider-row">
        <button
          type="button"
          className={`popout-mute-btn${sourceMuted ? ' is-muted' : ''}`}
          data-testid="popout-mic-mute"
          onClick={toggleSourceMute}
          aria-label={sourceMuted ? 'Unmute microphone' : 'Mute microphone'}
          title={sourceMuted ? 'Unmute mic' : 'Mute mic'}
        >
          <span className="material-icon">{sourceMuted ? 'mic_off' : 'mic'}</span>
        </button>
        <input
          type="range"
          min={0}
          max={100}
          value={sourceMuted ? 0 : micPct}
          aria-label="Microphone volume"
          data-testid="popout-mic-slider"
          className="m3-slider"
          style={{ ['--slider-pct' as string]: `${sourceMuted ? 0 : micPct}%` }}
          onChange={(e) => setSourceVolume(Number(e.target.value) / 100)}
        />
      </div>

      <button
        type="button"
        className="popout-action-btn tonal"
        onClick={() => {
          setPopout(null);
          launchAppById('nexus');
        }}
      >
        <span className="material-icon">settings</span>
        <span>Open settings</span>
      </button>
    </div>
  );
};

export const BarPopouts: React.FC = () => {
  const activePopout = useDesktopStore((s) => s.activePopout);
  const popoutAnchorY = useDesktopStore((s) => s.popoutAnchorY);
  const shell = useDesktopStore((s) => s.shell);
  const hasFullscreen = useWmStore(selectHasFullscreenOnActiveWorkspace);
  const viewport = useWmStore((s) => s.viewport);

  const popoutRef = useRef<HTMLDivElement | null>(null);
  const [measuredHeight, setMeasuredHeight] = useState(240);
  const [pinned, setPinned] = useState(popoutPinned);

  useEffect(() => {
    pinListeners.add(setPinned);
    setPinned(popoutPinned);
    return () => {
      pinListeners.delete(setPinned);
    };
  }, []);

  useEffect(() => {
    if (!activePopout) {
      resetPopoutPinState();
    }
  }, [activePopout]);

  useLayoutEffect(() => {
    const el = popoutRef.current;
    if (!el || !activePopout) return;
    const h = el.getBoundingClientRect().height || el.offsetHeight;
    if (h > 0) setMeasuredHeight(h);
  }, [activePopout]);

  useEffect(() => {
    if (!activePopout) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closePopout();
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('[data-testid="bar-popout"]') || target.closest('[data-testid="left-bar"]')) {
        return;
      }
      closePopout();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointerdown', onPointerDown);
    };
  }, [activePopout]);

  if (!activePopout || hasFullscreen || viewport.width < 768) {
    return null;
  }

  const border = shell.borderThickness;
  const maxTop = Math.max(border, viewport.height - border - measuredHeight);
  const clampedTop = Math.max(border, Math.min(popoutAnchorY - measuredHeight / 2, maxTop));
  const filletRadius = shell.borderRounding;

  const renderContent = () => {
    switch (activePopout) {
      case 'activewindow':
        return <ActiveWindowPopout />;
      case 'network':
        return <NetworkPopout />;
      case 'bluetooth':
        return <BluetoothPopout />;
      case 'battery':
        return <BatteryPopout />;
      case 'audio':
        return <AudioPopout />;
      default:
        return null;
    }
  };

  return (
    <div
      ref={popoutRef}
      className="bar-popout-shell"
      data-testid="bar-popout"
      data-popout-name={activePopout}
      data-pinned={String(pinned)}
      style={{
        left: `${shell.barWidth}px`,
        top: `${clampedTop}px`,
        ['--popout-rounding' as string]: `${filletRadius}px`,
      }}
      onMouseEnter={cancelPopoutClose}
      onMouseLeave={() => schedulePopoutClose()}
    >
      {/* Top concave fillet joining popout smoothly to the 60px bar */}
      <svg
        className="bar-popout-fillet bar-popout-fillet-top"
        width={filletRadius}
        height={filletRadius}
        viewBox="0 0 22 22"
        aria-hidden="true"
      >
        <path d="M 0 0 L 0 22 L 22 22 A 22 22 0 0 1 0 0 Z" fill="var(--m3-surface-alpha)" />
      </svg>

      <div className="bar-popout-content">{renderContent()}</div>

      {/* Bottom concave fillet joining popout smoothly to the 60px bar */}
      <svg
        className="bar-popout-fillet bar-popout-fillet-bottom"
        width={filletRadius}
        height={filletRadius}
        viewBox="0 0 22 22"
        aria-hidden="true"
      >
        <path d="M 0 22 L 0 0 L 22 0 A 22 22 0 0 0 0 22 Z" fill="var(--m3-surface-alpha)" />
      </svg>
    </div>
  );
};

export default BarPopouts;
