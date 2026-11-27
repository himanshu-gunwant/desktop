import React, { useEffect, useRef, useState } from 'react';
import { useDesktopStore } from '@/core/services/desktopStore';
import { useWmStore } from '@/core/wm/store';
import './drawers.css';

type PowerSplashMode = 'none' | 'shutdown' | 'halted' | 'reboot';

export const SessionMenu: React.FC = () => {
  const isOpen = useDesktopStore((s) => s.drawers.session);
  const setDrawer = useDesktopStore((s) => s.setDrawer);
  const closeTransientDrawers = useDesktopStore((s) => s.closeTransientDrawers);
  const pushToast = useDesktopStore((s) => s.pushToast);

  const [focusedIdx, setFocusedIdx] = useState(0);
  const [hasOpened, setHasOpened] = useState(isOpen);
  const [splash, setSplash] = useState<PowerSplashMode>('none');
  const capsuleRef = useRef<HTMLDivElement | null>(null);
  const btnRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const splashTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (isOpen) {
      setHasOpened(true);
      setFocusedIdx(0);
      const id = window.setTimeout(() => {
        btnRefs.current[0]?.focus();
      }, 30);
      return () => window.clearTimeout(id);
    }
  }, [isOpen]);

  useEffect(() => {
    return () => {
      if (splashTimerRef.current) window.clearTimeout(splashTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const onPointerDown = (ev: PointerEvent) => {
      const targetEl = ev.target as Element | null;
      if (
        targetEl?.closest('[data-testid="left-bar"], [data-testid="mobile-capsule-dock"], [data-testid="mobile-switcher"]')
      ) {
        return;
      }
      if (capsuleRef.current && !capsuleRef.current.contains(ev.target as Node)) {
        setDrawer('session', false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        setDrawer('session', false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, setDrawer]);

  const handleLogout = () => {
    closeTransientDrawers();
    const wm = useWmStore.getState();
    for (const id of Object.keys(wm.windows)) {
      wm.closeWindow(id);
    }
    wm.setWorkspace(1);
    pushToast({
      title: 'Session Reset',
      message: 'Closed active windows and returned to Workspace 1',
      icon: 'logout',
      severity: 'info',
    });
  };

  const handleShutdown = () => {
    setDrawer('session', false);
    setSplash('shutdown');
    if (splashTimerRef.current) window.clearTimeout(splashTimerRef.current);
    splashTimerRef.current = window.setTimeout(() => {
      setSplash('halted');
    }, 950);
  };

  const handleHibernate = () => {
    setDrawer('session', false);
    setDrawer('lock', true);
    pushToast({
      title: 'Sleep Mode',
      message: 'Session suspended & locked',
      icon: 'bedtime',
      severity: 'info',
    });
  };

  const handleReboot = () => {
    setDrawer('session', false);
    setSplash('reboot');
    if (splashTimerRef.current) window.clearTimeout(splashTimerRef.current);
    splashTimerRef.current = window.setTimeout(() => {
      setSplash('none');
      pushToast({
        title: 'CachyOS Rebooted',
        message: 'Hyprland & Caelestia Quickshell online',
        icon: 'restart_alt',
        severity: 'success',
      });
    }, 1500);
  };

  const handleWakeFromShutdown = () => {
    if (splashTimerRef.current) window.clearTimeout(splashTimerRef.current);
    setSplash('reboot');
    splashTimerRef.current = window.setTimeout(() => {
      setSplash('none');
      pushToast({
        title: 'System Powered On',
        message: 'Welcome back to CachyOS · Hyprland',
        icon: 'auto_awesome',
        severity: 'success',
      });
    }, 1100);
  };

  const handleBtnKeyDown = (idx: number, ev: React.KeyboardEvent<HTMLButtonElement>) => {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      setDrawer('session', false);
      return;
    }
    const move = (next: number) => {
      const wrapped = (next + 4) % 4;
      setFocusedIdx(wrapped);
      btnRefs.current[wrapped]?.focus();
    };
    if (ev.key === 'ArrowDown' || (ev.key === 'Tab' && !ev.shiftKey) || (ev.ctrlKey && (ev.key === 'j' || ev.key === 'n'))) {
      ev.preventDefault();
      move(idx + 1);
    } else if (ev.key === 'ArrowUp' || (ev.key === 'Tab' && ev.shiftKey) || (ev.ctrlKey && (ev.key === 'k' || ev.key === 'p'))) {
      ev.preventDefault();
      move(idx - 1);
    }
  };

  return (
    <>
      {isOpen && <div className="cel-backdrop-scrim" style={{ zIndex: 6290 }} aria-hidden="true" />}

      <div
        ref={capsuleRef}
        className="cel-drawer-surface cel-session-shell"
        data-open={isOpen ? 'true' : 'false'}
        data-testid="session-drawer"
        aria-hidden={!isOpen}
        role="dialog"
        aria-label="Session Power Menu"
      >
        {hasOpened && (
          <>
        <button
          ref={(el) => {
            btnRefs.current[0] = el;
          }}
          type="button"
          className="cel-session-btn"
          data-focused={focusedIdx === 0 ? 'true' : 'false'}
          aria-label="Logout"
          title="Logout / Reset Session"
          onFocus={() => setFocusedIdx(0)}
          onKeyDown={(ev) => handleBtnKeyDown(0, ev)}
          onClick={handleLogout}
        >
          <span className="material-icon" style={{ fontSize: 28 }}>
            logout
          </span>
        </button>

        <button
          ref={(el) => {
            btnRefs.current[1] = el;
          }}
          type="button"
          className="cel-session-btn"
          data-focused={focusedIdx === 1 ? 'true' : 'false'}
          aria-label="Shutdown"
          title="Shutdown"
          onFocus={() => setFocusedIdx(1)}
          onKeyDown={(ev) => handleBtnKeyDown(1, ev)}
          onClick={handleShutdown}
        >
          <span className="material-icon" style={{ fontSize: 28, color: 'var(--m3-error)' }}>
            power_settings_new
          </span>
        </button>

        {/* Centered animated kurukuru.webp */}
        <div
          style={{
            width: 64,
            height: 64,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: 20,
            overflow: 'hidden',
          }}
        >
          <img
            src="/assets/kurukuru.webp"
            alt="Kuru kuru"
            style={{ width: 62, height: 62, objectFit: 'contain' }}
          />
        </div>

        <button
          ref={(el) => {
            btnRefs.current[2] = el;
          }}
          type="button"
          className="cel-session-btn"
          data-focused={focusedIdx === 2 ? 'true' : 'false'}
          aria-label="Hibernate / Sleep"
          title="Hibernate / Sleep"
          onFocus={() => setFocusedIdx(2)}
          onKeyDown={(ev) => handleBtnKeyDown(2, ev)}
          onClick={handleHibernate}
        >
          <span className="material-icon" style={{ fontSize: 28 }}>
            bedtime
          </span>
        </button>

        <button
          ref={(el) => {
            btnRefs.current[3] = el;
          }}
          type="button"
          className="cel-session-btn"
          data-focused={focusedIdx === 3 ? 'true' : 'false'}
          aria-label="Reboot"
          title="Reboot"
          onFocus={() => setFocusedIdx(3)}
          onKeyDown={(ev) => handleBtnKeyDown(3, ev)}
          onClick={handleReboot}
        >
          <span className="material-icon" style={{ fontSize: 28 }}>
            restart_alt
          </span>
        </button>
          </>
        )}
      </div>

      {/* CachyOS Shutdown / Reboot Splash Overlay */}
      {splash !== 'none' && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="session-power-splash"
          onClick={splash === 'halted' ? handleWakeFromShutdown : undefined}
          onKeyDown={splash === 'halted' ? handleWakeFromShutdown : undefined}
          tabIndex={0}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9800,
            background: '#050808',
            color: '#dde8e3',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 18,
            cursor: splash === 'halted' ? 'pointer' : 'wait',
            fontFamily: 'var(--font-mono)',
            padding: 24,
            textAlign: 'center',
          }}
        >
          <img
            src="/assets/logo.svg"
            alt="Caelestia"
            style={{
              width: 68,
              height: 68,
              opacity: splash === 'halted' ? 0.35 : 0.92,
              transition: 'opacity 300ms ease',
            }}
          />

          {splash === 'shutdown' && (
            <>
              <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--m3-primary)' }}>
                Shutting down CachyOS...
              </div>
              <div style={{ fontSize: 12, color: 'var(--m3-outline)', lineHeight: 1.7 }}>
                <div>[ OK ] Stopped Hyprland Wayland Compositor</div>
                <div>[ OK ] Unmounted /home/himanshu</div>
                <div>[ OK ] Reached target Power-Off</div>
              </div>
            </>
          )}

          {splash === 'halted' && (
            <>
              <div style={{ fontSize: 18, fontWeight: 600, color: 'var(--m3-on-surface)' }}>
                System Halted
              </div>
              <div
                style={{
                  fontSize: 13,
                  color: 'var(--m3-primary)',
                  padding: '8px 18px',
                  borderRadius: 9999,
                  border: '1px solid color-mix(in srgb, var(--m3-primary) 40%, transparent)',
                }}
              >
                Click anywhere or press any key to wake up
              </div>
            </>
          )}

          {splash === 'reboot' && (
            <>
              <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--m3-primary)' }}>
                Booting CachyOS (linux-cachyos)...
              </div>
              <div style={{ fontSize: 12, color: 'var(--term-2, #69e1ae)', lineHeight: 1.7 }}>
                <div>[ OK ] Started systemd-journald</div>
                <div>[ OK ] Started NetworkManager &amp; PipeWire</div>
                <div>[ OK ] Launching Hyprland + Caelestia Quickshell</div>
              </div>
            </>
          )}
        </div>
      )}
    </>
  );
};

export default SessionMenu;
