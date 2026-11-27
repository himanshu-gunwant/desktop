import React, { useEffect, useRef, useState } from 'react';
import { launchAppById } from '@/core/services/bootstrap';
import { useDesktopStore } from '@/core/services/desktopStore';
import './drawers.css';

export const Utilities: React.FC = () => {
  const isOpen = useDesktopStore((s) => s.drawers.utilities);
  const keepAwake = useDesktopStore((s) => s.keepAwake);
  const wifiEnabled = useDesktopStore((s) => s.wifiEnabled);
  const bluetoothEnabled = useDesktopStore((s) => s.bluetoothEnabled);
  const sourceMuted = useDesktopStore((s) => s.sourceMuted);
  const gameMode = useDesktopStore((s) => s.gameMode);
  const dnd = useDesktopStore((s) => s.dnd);
  const reducedMotion = useDesktopStore((s) => s.shell.reducedMotion);
  const lowPerformanceMode = useDesktopStore((s) => s.shell.lowPerformanceMode);

  const setDrawer = useDesktopStore((s) => s.setDrawer);
  const setAreaPickerOpen = useDesktopStore((s) => s.setAreaPickerOpen);
  const toggleQuickState = useDesktopStore((s) => s.toggleQuickState);
  const toggleSourceMute = useDesktopStore((s) => s.toggleSourceMute);
  const updateShellConfig = useDesktopStore((s) => s.updateShellConfig);
  const pushToast = useDesktopStore((s) => s.pushToast);

  const [awakeSince, setAwakeSince] = useState<string>('');
  const panelRef = useRef<HTMLDivElement | null>(null);
  const openedByHoverRef = useRef(false);
  const hoverCloseTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (hoverCloseTimerRef.current) window.clearTimeout(hoverCloseTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (keepAwake) {
      const now = new Date();
      setAwakeSince(`${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`);
    } else {
      setAwakeSince('');
    }
  }, [keepAwake]);

  // Bottom-right corner hover reveal (non-blocking when closed)
  useEffect(() => {
    const onMouseMove = (ev: MouseEvent) => {
      const st = useDesktopStore.getState();
      if (st.drawers.lock || st.areaPickerOpen || st.drawers.session) return;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      if (vw < 768) return;
      if (!st.drawers.utilities && ev.clientX >= vw - 220 && ev.clientY >= vh - 6 && ev.buttons === 0) {
        openedByHoverRef.current = true;
        setDrawer('utilities', true);
      }
    };
    window.addEventListener('mousemove', onMouseMove, { passive: true });
    return () => window.removeEventListener('mousemove', onMouseMove);
  }, [setDrawer]);

  useEffect(() => {
    if (!isOpen) {
      openedByHoverRef.current = false;
      return;
    }
    const onPointerDown = (ev: PointerEvent) => {
      const targetEl = ev.target as Element | null;
      if (
        targetEl?.closest('[data-testid="left-bar"], [data-testid="mobile-capsule-dock"], [data-testid="mobile-switcher"]')
      ) {
        return;
      }
      if (panelRef.current && !panelRef.current.contains(ev.target as Node)) {
        openedByHoverRef.current = false;
        setDrawer('utilities', false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setDrawer('utilities', false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, setDrawer]);

  const lowPerfActive = reducedMotion || lowPerformanceMode;

  return (
    <section
      ref={panelRef}
      className="cel-drawer-surface cel-utilities-shell"
      data-open={isOpen ? 'true' : 'false'}
      data-testid="utilities-drawer"
      aria-hidden={!isOpen}
      aria-label="Caelestia Utilities"
      onMouseEnter={() => {
        if (hoverCloseTimerRef.current) {
          window.clearTimeout(hoverCloseTimerRef.current);
          hoverCloseTimerRef.current = null;
        }
      }}
      onMouseLeave={() => {
        if (!openedByHoverRef.current) return;
        hoverCloseTimerRef.current = window.setTimeout(() => {
          if (openedByHoverRef.current) setDrawer('utilities', false);
        }, 320);
      }}
    >
      {/* Keep Awake Card */}
      <div className="cel-card" style={{ padding: 14, borderRadius: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div
            style={{
              width: 38,
              height: 38,
              borderRadius: 9999,
              background: keepAwake ? 'var(--m3-secondary)' : 'var(--m3-secondary-container)',
              color: keepAwake ? 'var(--m3-on-secondary)' : 'var(--m3-on-secondary-container)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <span className="material-icon" style={{ fontSize: 20 }}>
              coffee
            </span>
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 14, fontWeight: 600 }}>Keep Awake</div>
            <div style={{ fontSize: 12, color: 'var(--m3-on-surface-variant)' }}>
              {keepAwake ? 'Preventing sleep mode' : 'Normal power management'}
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={keepAwake}
            aria-label="Toggle Keep Awake"
            data-checked={keepAwake ? 'true' : 'false'}
            className="cel-switch"
            onClick={() => toggleQuickState('keepAwake')}
          >
            <span className="cel-switch-thumb" />
          </button>
        </div>

        {keepAwake && awakeSince && (
          <div>
            <span
              style={{
                display: 'inline-block',
                background: 'var(--m3-primary)',
                color: 'var(--m3-on-primary)',
                fontSize: 11,
                fontWeight: 600,
                padding: '3px 10px',
                borderRadius: 9999,
              }}
            >
              Active since {awakeSince}
            </span>
          </div>
        )}
      </div>

      {/* Screen Screenshot Card (opens AreaPicker) */}
      <div className="cel-card" style={{ padding: 14, borderRadius: 18, display: 'flex', alignItems: 'center', gap: 12 }}>
        <div
          style={{
            width: 38,
            height: 38,
            borderRadius: 9999,
            background: 'var(--m3-secondary-container)',
            color: 'var(--m3-on-secondary-container)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <span className="material-icon" style={{ fontSize: 20 }}>
            screenshot_region
          </span>
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 14, fontWeight: 600 }}>Screen Capture</div>
          <div style={{ fontSize: 12, color: 'var(--m3-on-surface-variant)' }}>
            Export region PNG via AreaPicker
          </div>
        </div>
        <button
          type="button"
          data-testid="utilities-screenshot-btn"
          onClick={() => {
            setDrawer('utilities', false);
            setAreaPickerOpen(true);
          }}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            padding: '8px 13px',
            borderRadius: 9999,
            border: 'none',
            background: 'var(--m3-primary)',
            color: 'var(--m3-on-primary)',
            fontSize: 12,
            fontWeight: 600,
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          <span className="material-icon" style={{ fontSize: 16 }}>
            photo_camera
          </span>
          <span>Capture</span>
        </button>
      </div>

      {/* Quick Toggles Pill Grid */}
      <div className="cel-card" style={{ padding: 14, borderRadius: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--m3-on-surface)' }}>Quick Toggles</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
          <button
            type="button"
            className="cel-toggle-pill"
            data-active={wifiEnabled ? 'true' : 'false'}
            aria-pressed={wifiEnabled}
            title="Toggle Wi-Fi"
            onClick={() => toggleQuickState('wifiEnabled')}
          >
            <span className="material-icon" style={{ fontSize: 19 }}>
              {wifiEnabled ? 'wifi' : 'wifi_off'}
            </span>
          </button>

          <button
            type="button"
            className="cel-toggle-pill"
            data-active={bluetoothEnabled ? 'true' : 'false'}
            aria-pressed={bluetoothEnabled}
            title="Toggle Bluetooth"
            onClick={() => toggleQuickState('bluetoothEnabled')}
          >
            <span className="material-icon" style={{ fontSize: 19 }}>
              {bluetoothEnabled ? 'bluetooth' : 'bluetooth_disabled'}
            </span>
          </button>

          <button
            type="button"
            className="cel-toggle-pill"
            data-active={!sourceMuted ? 'true' : 'false'}
            aria-pressed={!sourceMuted}
            title="Toggle Microphone"
            onClick={toggleSourceMute}
          >
            <span className="material-icon" style={{ fontSize: 19 }}>
              {sourceMuted ? 'mic_off' : 'mic'}
            </span>
          </button>

          <button
            type="button"
            className="cel-toggle-pill"
            data-active="false"
            title="Open Nexus Settings"
            onClick={() => {
              setDrawer('utilities', false);
              launchAppById('nexus');
            }}
          >
            <span className="material-icon" style={{ fontSize: 19 }}>
              settings
            </span>
          </button>

          <button
            type="button"
            className="cel-toggle-pill"
            data-active={gameMode ? 'true' : 'false'}
            aria-pressed={gameMode}
            title="Toggle GameMode"
            onClick={() => toggleQuickState('gameMode')}
            style={{ gridColumn: 'span 1' }}
          >
            <span className="material-icon" style={{ fontSize: 19 }}>
              gamepad
            </span>
          </button>

          <button
            type="button"
            className="cel-toggle-pill"
            data-active={dnd ? 'true' : 'false'}
            aria-pressed={dnd}
            title="Toggle Do Not Disturb"
            onClick={() => toggleQuickState('dnd')}
          >
            <span className="material-icon" style={{ fontSize: 19 }}>
              notifications_off
            </span>
          </button>

          <button
            type="button"
            className="cel-toggle-pill"
            data-active={lowPerfActive ? 'true' : 'false'}
            aria-pressed={lowPerfActive}
            title="Toggle Reduced Motion & Low-Performance Mode"
            onClick={() => {
              const next = !lowPerfActive;
              updateShellConfig({ reducedMotion: next, lowPerformanceMode: next });
              pushToast({
                title: next ? 'Low-Performance Mode On' : 'Full Effects Restored',
                message: next ? 'Reduced motion & paused background video' : 'Smooth Hyprland animations enabled',
                icon: 'bolt',
                severity: 'info',
              });
            }}
            style={{ gridColumn: 'span 2' }}
          >
            <span className="material-icon" style={{ fontSize: 18 }}>
              motion_photos_off
            </span>
            <span>Low-Perf</span>
          </button>
        </div>
      </div>
    </section>
  );
};

export default Utilities;
