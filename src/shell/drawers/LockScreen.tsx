import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useDesktopStore } from '@/core/services/desktopStore';
import { useWmStore } from '@/core/wm/store';
import { CAELESTIA_PLAYLIST } from './Dashboard';
import './drawers.css';

const TERM_BOX_VARS = [
  'var(--term-0)',
  'var(--term-1)',
  'var(--term-2)',
  'var(--term-3)',
  'var(--term-4)',
  'var(--term-5)',
  'var(--term-6)',
  'var(--term-7)',
];

const LOCK_FORECAST = [
  { time: 'Now', temp: '28°', icon: 'partly_cloudy_day', precip: '10%' },
  { time: '15:00', temp: '30°', icon: 'clear_day', precip: '5%' },
  { time: '18:00', temp: '27°', icon: 'partly_cloudy_day', precip: '15%' },
  { time: '21:00', temp: '25°', icon: 'cloud', precip: '20%' },
];

export const LockScreen: React.FC = () => {
  const isLocked = useDesktopStore((s) => s.drawers.lock);
  const wallpapers = useDesktopStore((s) => s.wallpapers);
  const activeWallpaperId = useDesktopStore((s) => s.activeWallpaperId);
  const notifications = useDesktopStore((s) => s.notifications);
  const musicPlaying = useDesktopStore((s) => s.musicPlaying);
  const musicTrackIndex = useDesktopStore((s) => s.musicTrackIndex);

  const setDrawer = useDesktopStore((s) => s.setDrawer);
  const setMusicPlaying = useDesktopStore((s) => s.setMusicPlaying);
  const setMusicTrack = useDesktopStore((s) => s.setMusicTrack);
  const windowCount = useWmStore((s) => Object.keys(s.windows).length);

  const [password, setPassword] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const unlockTimerRef = useRef<number | null>(null);

  const currentWall = wallpapers.find((w) => w.id === activeWallpaperId) ?? wallpapers[0];
  const currentTrack =
    CAELESTIA_PLAYLIST[((musicTrackIndex % CAELESTIA_PLAYLIST.length) + CAELESTIA_PLAYLIST.length) % CAELESTIA_PLAYLIST.length];

  useEffect(() => {
    if (!isLocked) {
      setPassword('');
      setUnlocking(false);
      return;
    }
    setNow(new Date());
    const rafId = window.requestAnimationFrame(() => inputRef.current?.focus());
    const focusId = window.setTimeout(() => {
      if (!document.activeElement?.closest('[data-testid="lock-screen"]')) {
        inputRef.current?.focus();
      }
    }, 60);
    const clockId = window.setInterval(() => setNow(new Date()), 1000);
    const onTrapKeyDown = (ev: KeyboardEvent) => {
      if (ev.key !== 'Tab') return;
      const root = overlayRef.current;
      if (!root) return;
      const focusables = Array.from(
        root.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      );
      if (focusables.length === 0) return;
      const active = document.activeElement as HTMLElement | null;
      const idx = active ? focusables.indexOf(active) : -1;
      ev.preventDefault();
      const nextIdx = ev.shiftKey
        ? (idx <= 0 ? focusables.length - 1 : idx - 1)
        : (idx < 0 || idx >= focusables.length - 1 ? 0 : idx + 1);
      focusables[nextIdx]?.focus();
    };
    window.addEventListener('keydown', onTrapKeyDown, true);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(focusId);
      window.clearInterval(clockId);
      window.removeEventListener('keydown', onTrapKeyDown, true);
    };
  }, [isLocked]);

  useEffect(() => {
    return () => {
      if (unlockTimerRef.current) window.clearTimeout(unlockTimerRef.current);
    };
  }, []);

  const groupedNotifs = useMemo(() => {
    const map = new Map<string, typeof notifications>();
    for (const n of notifications) {
      const list = map.get(n.appName);
      if (list) list.push(n);
      else map.set(n.appName, [n]);
    }
    return Array.from(map.entries());
  }, [notifications]);

  if (!isLocked) return null;

  const triggerUnlock = () => {
    if (unlocking) return;
    setUnlocking(true);
    unlockTimerRef.current = window.setTimeout(() => {
      setDrawer('lock', false);
      setUnlocking(false);
      setPassword('');
    }, 240);
  };

  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const dateLabel = now
    .toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'short' })
    .replace(',', ' •')
    .toUpperCase();

  const cpuPct = Math.min(88, 16 + windowCount * 5);
  const memPct = Math.min(86, 36 + windowCount * 4);
  const diskPct = 28;

  return (
    <div
      ref={overlayRef}
      className="cel-lock-overlay"
      data-testid="lock-screen"
      role="dialog"
      aria-modal="true"
      aria-label="Desktop Lock Screen"
      style={{ opacity: unlocking ? 0 : 1 }}
    >
      {/* Blurred Wallpaper Backdrop */}
      <img
        src={currentWall.poster}
        alt=""
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: '-32px',
          width: 'calc(100% + 64px)',
          height: 'calc(100% + 64px)',
          objectFit: 'cover',
          filter: 'blur(28px) brightness(0.62)',
          transform: 'scale(1.06)',
        }}
      />

      {/* 3-Column Lock Container matching Lock/Content.qml */}
      <div className="cel-drawer-surface cel-lock-panel">
        {/* LEFT COLUMN: WeatherInfo + caelestiafetch.sh + Media */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, minHeight: 0 }}>
          {/* WeatherInfo Card */}
          <div
            className="cel-card"
            style={{ padding: 16, borderRadius: 24, display: 'flex', flexDirection: 'column', gap: 12 }}
          >
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 13, color: 'var(--m3-on-surface-variant)' }}>Partly Cloudy</div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, marginTop: 2 }}>
                <span style={{ fontSize: 34, fontWeight: 700, color: 'var(--m3-primary)' }}>28°C</span>
                <span className="material-icon" style={{ fontSize: 34, color: 'var(--m3-secondary)' }}>
                  partly_cloudy_day
                </span>
              </div>
              <div style={{ fontSize: 12, color: 'var(--m3-on-surface-variant)' }}>Feels like 30°C</div>
              <div style={{ fontSize: 11, color: 'var(--m3-outline)', marginTop: 2 }}>High 31° • Low 23°</div>
            </div>

            <div
              className="cel-card-elevated"
              style={{ padding: '10px 12px', borderRadius: 18, display: 'flex', flexDirection: 'column', gap: 8 }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600 }}>
                <span className="material-icon" style={{ fontSize: 16 }}>
                  schedule
                </span>
                <span>Hourly forecast</span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, textAlign: 'center' }}>
                {LOCK_FORECAST.map((slot, i) => (
                  <div key={slot.time} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
                    <span
                      style={{
                        padding: '3px 7px',
                        borderRadius: 10,
                        background: i === 0 ? 'var(--m3-primary)' : 'transparent',
                        color: i === 0 ? 'var(--m3-on-primary)' : 'var(--m3-on-surface)',
                        fontSize: 12,
                        fontWeight: 700,
                      }}
                    >
                      {slot.temp}
                    </span>
                    <span className="material-icon" style={{ fontSize: 18, color: 'var(--m3-secondary)' }}>
                      {slot.icon}
                    </span>
                    <span style={{ fontSize: 10, color: 'var(--m3-primary)' }}>{slot.precip}</span>
                    <span style={{ fontSize: 10, color: 'var(--m3-on-surface-variant)' }}>{slot.time}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* caelestiafetch.sh Terminal Card */}
          <div
            className="cel-card"
            style={{
              padding: 16,
              borderRadius: 18,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              fontFamily: 'var(--font-mono)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span
                style={{
                  padding: '2px 8px',
                  borderRadius: 8,
                  background: 'var(--m3-primary)',
                  color: 'var(--m3-on-primary)',
                  fontSize: 12,
                  fontWeight: 700,
                }}
              >
                &gt;
              </span>
              <span style={{ fontSize: 13, fontWeight: 600 }}>caelestiafetch.sh</span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <div
                style={{
                  width: 58,
                  height: 58,
                  flexShrink: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <svg viewBox="0 0 128 92" width="54" height="44" aria-hidden="true">
                  <path
                    fill="var(--m3-primary)"
                    d="m42.56,42.96c-7.76,1.6-16.36,4.22-22.44,6.22-.49.16-.88-.44-.53-.82,5.37-5.85,9.66-13.3,9.66-13.3,8.66-14.67,22.97-23.51,39.85-21.14,6.47.91,12.33,3.38,17.26,6.98.99.72,1.14,2.14.31,3.04-.4.44-.95.67-1.51.67-.34,0-.69-.09-1-.26-3.21-1.84-6.82-2.69-10.71-3.24-13.1-1.84-25.41,4.75-31.06,15.83-.94,1.84-.61,3.81.45,5.21.22.3.07.72-.29.8Z"
                  />
                  <path
                    fill="var(--m3-on-surface)"
                    d="m103.02,51.8c-.65.11-1.26-.37-1.28-1.03-.06-1.96.15-3.89-.2-5.78-.28-1.48-1.66-2.5-3.16-2.34h-.05c-6.53.73-24.63,3.1-48,9.32-6.89,1.83-9.83,10-5.67,15.79,4.62,6.44,11.84,10.93,20.41,12.13,11.82,1.66,22.99-3.36,29.21-12.65.54-.81,1.54-1.17,2.47-.86.91.3,1.47,1.15,1.47,2.04,0,.33-.08.66-.24.98-7.23,14.21-22.91,22.95-39.59,20.6-7.84-1.1-14.8-4.5-20.28-9.43,0,0,0,0-.02-.01-7.28-5.14-14.7-9.99-27.24-11.98-18.82-2.98-9.53-8.75.46-13.78,7.36-3.13,25.17-7.9,36.24-10.73,1.8-.42,4.38-1.06,7.9-1.95,10.62-2.58,24.63-5.62,37.74-7.34,1.02-.13,2.03-.26,3.03-.37,7.49-.87,14.58-1.26,20.42-.81,25.43,1.95-4.71,16.77-15.12,18.61Z"
                  />
                </svg>
              </div>
              <div style={{ fontSize: 12, lineHeight: 1.55, color: 'var(--m3-on-surface)', minWidth: 0 }}>
                <div>OS  : CachyOS Linux</div>
                <div>WM  : Hyprland</div>
                <div>USER: himanshu</div>
                <div>UP  : 4 hours, 21 mins</div>
                <div>BATT: (+) 94%</div>
              </div>
            </div>

            {/* 8 Terminal Color Boxes */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: 8, paddingTop: 2 }}>
              {TERM_BOX_VARS.map((bg, i) => (
                <span
                  key={i}
                  style={{
                    height: 22,
                    borderRadius: 7,
                    background: bg,
                    display: 'block',
                  }}
                />
              ))}
            </div>
          </div>

          {/* Media Card */}
          <div
            className="cel-card"
            style={{
              flex: 1,
              position: 'relative',
              borderRadius: 22,
              overflow: 'hidden',
              padding: 16,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
            }}
          >
            <img
              src={currentTrack.cover}
              alt=""
              aria-hidden="true"
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                opacity: 0.22,
              }}
            />
            <div style={{ position: 'relative', textAlign: 'center', width: '100%' }}>
              <div
                style={{
                  fontSize: 15,
                  fontWeight: 600,
                  color: 'var(--m3-primary)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {currentTrack.title}
              </div>
              <div style={{ fontSize: 12, color: 'var(--m3-on-surface-variant)' }}>{currentTrack.artist}</div>
            </div>
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 8, marginTop: 6 }}>
              <button
                type="button"
                aria-label="Previous track"
                onClick={() =>
                  setMusicTrack((musicTrackIndex - 1 + CAELESTIA_PLAYLIST.length) % CAELESTIA_PLAYLIST.length)
                }
                style={lockMediaBtnStyle}
              >
                <span className="material-icon" style={{ fontSize: 18 }}>
                  skip_previous
                </span>
              </button>
              <button
                type="button"
                aria-label={musicPlaying ? 'Pause music' : 'Play music'}
                onClick={() => setMusicPlaying(!musicPlaying)}
                style={{
                  ...lockMediaBtnStyle,
                  width: 52,
                  background: 'var(--m3-primary)',
                  color: 'var(--m3-on-primary)',
                }}
              >
                <span className="material-icon filled" style={{ fontSize: 20 }}>
                  {musicPlaying ? 'pause' : 'play_arrow'}
                </span>
              </button>
              <button
                type="button"
                aria-label="Next track"
                onClick={() => setMusicTrack((musicTrackIndex + 1) % CAELESTIA_PLAYLIST.length)}
                style={lockMediaBtnStyle}
              >
                <span className="material-icon" style={{ fontSize: 18 }}>
                  skip_next
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* CENTER COLUMN: Large Clock + Date + Avatar + PasswordInput */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 18,
          }}
        >
          {/* Large Split Clock */}
          <div
            style={{
              display: 'flex',
              alignItems: 'baseline',
              justifyContent: 'center',
              gap: 8,
              lineHeight: 0.9,
              fontWeight: 700,
              letterSpacing: -3,
            }}
          >
            <span style={{ fontSize: 96, color: 'var(--m3-primary)' }}>{hh}</span>
            <span style={{ fontSize: 96, color: 'var(--m3-secondary)' }}>{mm}</span>
          </div>

          <div
            style={{
              fontSize: 14,
              fontWeight: 600,
              letterSpacing: 1.5,
              color: 'var(--m3-on-surface)',
            }}
          >
            {dateLabel}
          </div>

          {/* ClamShell Profile Avatar */}
          <div
            style={{
              width: 176,
              height: 176,
              borderRadius: '44% 56% 48% 52% / 52% 44% 56% 48%',
              overflow: 'hidden',
              background: 'var(--m3-surface-container-highest)',
              border: '3px solid color-mix(in srgb, var(--m3-primary) 42%, transparent)',
              boxShadow: '0 12px 32px color-mix(in srgb, var(--m3-shadow) 36%, transparent)',
              margin: '10px 0',
            }}
          >
            <img
              src="/assets/sprites/kitty-featured.webp"
              alt="Himanshu profile"
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          </div>

          {/* Password Input Pill */}
          <form
            onSubmit={(ev) => {
              ev.preventDefault();
              triggerUnlock();
            }}
            style={{
              width: '100%',
              maxWidth: 290,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              background: 'var(--m3-surface-container)',
              borderRadius: 9999,
              padding: '6px 6px 6px 14px',
              border: '1px solid color-mix(in srgb, var(--m3-outline-variant) 55%, transparent)',
            }}
          >
            <span className="material-icon" style={{ fontSize: 19, color: 'var(--m3-on-surface-variant)' }}>
              lock
            </span>
            <input
              ref={inputRef}
              type="password"
              value={password}
              placeholder="Enter your password"
              aria-label="Lock screen password"
              data-testid="lock-password-input"
              onChange={(ev) => setPassword(ev.target.value)}
              style={{
                flex: 1,
                minWidth: 0,
                background: 'transparent',
                border: 'none',
                outline: 'none',
                color: 'var(--m3-on-surface)',
                fontFamily: 'var(--font-ui)',
                fontSize: 13,
              }}
            />
            <button
              type="submit"
              aria-label="Unlock desktop"
              data-testid="lock-unlock-btn"
              onClick={triggerUnlock}
              style={{
                width: 34,
                height: 34,
                borderRadius: password ? '12px 18px 18px 12px' : 9999,
                border: 'none',
                background: password ? 'var(--m3-primary)' : 'var(--m3-surface-container-high)',
                color: password ? 'var(--m3-on-primary)' : 'var(--m3-on-surface-variant)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                transition: 'all 160ms var(--curve-standard)',
              }}
            >
              <span className="material-icon" style={{ fontSize: 18 }}>
                arrow_forward
              </span>
            </button>
          </form>

          <div style={{ fontSize: 11, color: 'var(--m3-outline)' }}>
            Press Enter or click → to unlock
          </div>
        </div>

        {/* RIGHT COLUMN: Resources + NotifDock */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, minHeight: 0 }}>
          {/* Resources Card */}
          <div
            className="cel-card"
            style={{
              padding: 16,
              borderRadius: 22,
              display: 'grid',
              gridTemplateColumns: 'repeat(3, 1fr)',
              gap: 12,
            }}
          >
            <LockResourceShape
              icon="memory"
              value={`${cpuPct}%`}
              fillPct={cpuPct}
              fg="var(--m3-primary)"
              bg="var(--m3-primary-container)"
              shapeRadius="50% 50% 34% 34% / 44% 44% 56% 56%"
              badge="48°C"
            />
            <LockResourceShape
              icon="memory_alt"
              value={`${memPct}%`}
              fillPct={memPct}
              fg="var(--m3-tertiary)"
              bg="var(--m3-on-tertiary)"
              shapeRadius="24px"
            />
            <LockResourceShape
              icon="hard_disk"
              value={`${diskPct}%`}
              fillPct={diskPct}
              fg="var(--m3-secondary)"
              bg="var(--m3-secondary-container)"
              shapeRadius="34% 66% 42% 58% / 58% 36% 64% 42%"
            />
          </div>

          {/* NotifDock Card */}
          <div
            className="cel-card"
            style={{
              flex: 1,
              minHeight: 0,
              borderRadius: '18px 18px 26px 18px',
              padding: 16,
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              overflow: 'hidden',
            }}
          >
            <div style={{ fontSize: 12, fontWeight: 600, fontFamily: 'var(--font-mono)', color: 'var(--m3-outline)' }}>
              {notifications.length > 0
                ? `${notifications.length} notification${notifications.length === 1 ? '' : 's'}`
                : 'Notifications'}
            </div>

            {groupedNotifs.length === 0 ? (
              <div
                style={{
                  flex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  color: 'var(--m3-outline-variant)',
                }}
              >
                <span className="material-icon" style={{ fontSize: 40 }}>
                  notifications_off
                </span>
                <div style={{ fontSize: 13, fontFamily: 'var(--font-mono)' }}>No Notifications</div>
              </div>
            ) : (
              <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
                {groupedNotifs.map(([appName, items]) => (
                  <div
                    key={appName}
                    className="cel-card-elevated"
                    style={{ padding: 10, borderRadius: 14, display: 'flex', alignItems: 'center', gap: 10 }}
                  >
                    <div
                      style={{
                        width: 30,
                        height: 30,
                        borderRadius: 9999,
                        background: 'var(--m3-secondary-container)',
                        color: 'var(--m3-on-secondary-container)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <span className="material-icon" style={{ fontSize: 16 }}>
                        {items[0].icon || 'notifications'}
                      </span>
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 12, fontWeight: 600 }}>{items[0].summary}</div>
                      <div
                        style={{
                          fontSize: 11,
                          color: 'var(--m3-on-surface-variant)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {appName} · {items[0].body}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

const lockMediaBtnStyle: React.CSSProperties = {
  width: 34,
  height: 34,
  borderRadius: 9999,
  border: 'none',
  background: 'var(--m3-secondary-container)',
  color: 'var(--m3-on-secondary-container)',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  cursor: 'pointer',
};

const LockResourceShape: React.FC<{
  icon: string;
  value: string;
  fillPct: number;
  fg: string;
  bg: string;
  shapeRadius: string;
  badge?: string;
}> = ({ icon, value, fillPct, fg, bg, shapeRadius, badge }) => (
  <div style={{ position: 'relative', aspectRatio: '1 / 1' }}>
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        borderRadius: shapeRadius,
        background: bg,
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 2,
      }}
    >
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: `${fillPct}%`,
          background: `color-mix(in srgb, ${fg} 28%, transparent)`,
        }}
      />
      <span className="material-icon" style={{ fontSize: 18, color: 'var(--m3-secondary)', position: 'relative' }}>
        {icon}
      </span>
      <span style={{ fontSize: 18, fontWeight: 700, color: fg, position: 'relative' }}>{value}</span>
    </div>
    {badge && (
      <span
        style={{
          position: 'absolute',
          top: -4,
          right: -4,
          padding: '2px 6px',
          borderRadius: 9999,
          background: 'var(--m3-secondary-container)',
          color: 'var(--m3-secondary)',
          fontSize: 10,
          fontWeight: 700,
        }}
      >
        {badge}
      </span>
    )}
  </div>
);

export default LockScreen;
