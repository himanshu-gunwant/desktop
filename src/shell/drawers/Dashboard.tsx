import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useDesktopStore } from '@/core/services/desktopStore';
import { selectHasFullscreenOnActiveWorkspace, useWmStore } from '@/core/wm/store';
import './drawers.css';

interface TrackInfo {
  id: string;
  title: string;
  artist: string;
  album: string;
  durationSec: number;
  cover: string;
  bpm: number;
}

export const CAELESTIA_PLAYLIST: TrackInfo[] = [
  {
    id: 'hoenn-waterfall',
    title: 'Hoenn Waterfall (Lofi Edit)',
    artist: 'Caelestia Synthwave',
    album: 'Route 119 Sessions',
    durationSec: 214,
    cover: '/assets/wallpaper/pokemon-poster.webp',
    bpm: 92,
  },
  {
    id: 'iron-crown-protocol',
    title: 'Iron Crown Protocol',
    artist: 'Herta & CachyOS',
    album: 'Wayland Compositor OST',
    durationSec: 186,
    cover: '/assets/sprites/iron-crown.webp',
    bpm: 118,
  },
  {
    id: 'emerald-canopy',
    title: 'Emerald Canopy Nocturne',
    artist: 'KuruKuru Collective',
    album: 'Hyprland Midnight',
    durationSec: 242,
    cover: '/assets/sprites/mega-greninja.webp',
    bpm: 104,
  },
  {
    id: 'charizard-ember',
    title: 'Solar Flare Overclock',
    artist: 'M3 Expressive',
    album: 'TonalSpot Vol. 4',
    durationSec: 198,
    cover: '/assets/sprites/charizard.webp',
    bpm: 128,
  },
];

interface WeatherSlot {
  label: string;
  subLabel: string;
  icon: string;
  tempC: number;
  minC: number;
  maxC: number;
  precip: number;
  desc: string;
}

const HOURLY_SLOTS: WeatherSlot[] = [
  { label: 'Now', subLabel: '28°', icon: 'partly_cloudy_day', tempC: 28, minC: 24, maxC: 31, precip: 10, desc: 'Partly Cloudy' },
  { label: '15:00', subLabel: '30°', icon: 'clear_day', tempC: 30, minC: 24, maxC: 31, precip: 5, desc: 'Warm Sun' },
  { label: '18:00', subLabel: '27°', icon: 'partly_cloudy_day', tempC: 27, minC: 24, maxC: 30, precip: 15, desc: 'Breezy Dusk' },
  { label: '21:00', subLabel: '25°', icon: 'cloud', tempC: 25, minC: 23, maxC: 27, precip: 20, desc: 'Scattered Clouds' },
  { label: '00:00', subLabel: '24°', icon: 'rainy', tempC: 24, minC: 22, maxC: 25, precip: 45, desc: 'Light Shower' },
  { label: '03:00', subLabel: '23°', icon: 'foggy', tempC: 23, minC: 22, maxC: 24, precip: 25, desc: 'Cool Mist' },
];

const DAILY_FORECAST: WeatherSlot[] = [
  { label: 'Today', subLabel: 'Nov 27', icon: 'partly_cloudy_day', tempC: 28, minC: 23, maxC: 31, precip: 15, desc: 'Partly Cloudy' },
  { label: 'Sat', subLabel: 'Nov 28', icon: 'clear_day', tempC: 31, minC: 24, maxC: 32, precip: 5, desc: 'Clear' },
  { label: 'Sun', subLabel: 'Nov 29', icon: 'rainy', tempC: 26, minC: 22, maxC: 28, precip: 65, desc: 'Passing Showers' },
  { label: 'Mon', subLabel: 'Nov 30', icon: 'thunderstorm', tempC: 25, minC: 22, maxC: 27, precip: 80, desc: 'Evening Storm' },
  { label: 'Tue', subLabel: 'Dec 1', icon: 'cloud', tempC: 27, minC: 22, maxC: 29, precip: 25, desc: 'Overcast' },
  { label: 'Wed', subLabel: 'Dec 2', icon: 'partly_cloudy_day', tempC: 29, minC: 23, maxC: 30, precip: 10, desc: 'Mild Breeze' },
  { label: 'Thu', subLabel: 'Dec 3', icon: 'clear_day', tempC: 30, minC: 23, maxC: 32, precip: 5, desc: 'Sunny' },
];

const DASHBOARD_TABS = [
  { id: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
  { id: 'media', label: 'Media', icon: 'queue_music' },
  { id: 'performance', label: 'Performance', icon: 'speed' },
  { id: 'weather', label: 'Weather', icon: 'cloud' },
] as const;

interface TelemetrySnapshot {
  cpuPct: number;
  cpuTemp: number;
  gpuPct: number;
  gpuTemp: number;
  memPct: number;
  memUsedGb: number;
  memTotalGb: number;
  storagePct: number;
  downKbps: number;
  upKbps: number;
  downHistory: number[];
  upHistory: number[];
  totalDownMb: number;
  totalUpMb: number;
  batteryPct: number;
  windowCount: number;
}

function readBrowserTelemetry(windowCount: number, tick: number, prev: TelemetrySnapshot): TelemetrySnapshot {
  const perfMem = (performance as unknown as { memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number } }).memory;
  const heapRatio = perfMem && perfMem.jsHeapSizeLimit > 0 ? perfMem.usedJSHeapSize / perfMem.jsHeapSizeLimit : 0.18;
  const loadWave = Math.sin(tick * 0.55) * 0.06 + Math.cos(tick * 0.31) * 0.04;
  const cpuPct = Math.min(0.95, Math.max(0.08, 0.16 + windowCount * 0.045 + loadWave));
  const gpuPct = Math.min(0.92, Math.max(0.06, 0.12 + windowCount * 0.035 + Math.cos(tick * 0.42) * 0.05));
  const memPct = Math.min(0.92, Math.max(0.24, 0.34 + windowCount * 0.03 + heapRatio * 0.35));
  const memTotalGb = 16;
  const memUsedGb = Number((memTotalGb * memPct).toFixed(1));
  const downKbps = Math.max(12, Math.round(140 + Math.sin(tick * 0.7) * 95 + windowCount * 28));
  const upKbps = Math.max(4, Math.round(28 + Math.cos(tick * 0.5) * 18 + windowCount * 7));

  return {
    cpuPct,
    cpuTemp: Math.round(44 + cpuPct * 32),
    gpuPct,
    gpuTemp: Math.round(41 + gpuPct * 28),
    memPct,
    memUsedGb,
    memTotalGb,
    storagePct: 0.28,
    downKbps,
    upKbps,
    downHistory: [...prev.downHistory.slice(-19), downKbps],
    upHistory: [...prev.upHistory.slice(-19), upKbps],
    totalDownMb: Number((prev.totalDownMb + downKbps / 1024).toFixed(1)),
    totalUpMb: Number((prev.totalUpMb + upKbps / 1024).toFixed(1)),
    batteryPct: 0.94,
    windowCount,
  };
}

function formatDuration(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

function formatUptime(startMs: number): string {
  const elapsedSec = Math.max(0, Math.floor((Date.now() - startMs) / 1000)) + 4 * 3600 + 21 * 60;
  const h = Math.floor(elapsedSec / 3600);
  const m = Math.floor((elapsedSec % 3600) / 60);
  return `up ${h}h ${m}m`;
}

export const Dashboard: React.FC = () => {
  const isOpen = useDesktopStore((s) => s.drawers.dashboard);
  const dashboardTab = useDesktopStore((s) => s.dashboardTab);
  const dashboardShowOnHover = useDesktopStore((s) => s.shell.dashboardShowOnHover);
  const visualiserBars = useDesktopStore((s) => s.shell.visualiserBars);
  const lockOpen = useDesktopStore((s) => s.drawers.lock);
  const areaPickerOpen = useDesktopStore((s) => s.areaPickerOpen);
  const hasFullscreen = useWmStore(selectHasFullscreenOnActiveWorkspace);

  const musicPlaying = useDesktopStore((s) => s.musicPlaying);
  const musicTrackIndex = useDesktopStore((s) => s.musicTrackIndex);
  const musicProgressSec = useDesktopStore((s) => s.musicProgressSec);
  const setMusicPlaying = useDesktopStore((s) => s.setMusicPlaying);
  const setMusicTrack = useDesktopStore((s) => s.setMusicTrack);
  const setMusicProgress = useDesktopStore((s) => s.setMusicProgress);

  const setDrawer = useDesktopStore((s) => s.setDrawer);
  const setDashboardTab = useDesktopStore((s) => s.setDashboardTab);

  const windowCount = useWmStore((s) => Object.keys(s.windows).length);

  const [now, setNow] = useState(() => new Date());
  const [hasOpened, setHasOpened] = useState(isOpen);
  const [calCursor, setCalCursor] = useState(() => {
    const d = new Date();
    return { year: d.getFullYear(), month: d.getMonth() };
  });
  const [selectedDay, setSelectedDay] = useState<number>(() => new Date().getDate());
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const [tick, setTick] = useState(0);
  const [sessionBootMs] = useState<number>(() => Date.now());
  const cardRef = useRef<HTMLDivElement | null>(null);
  const openedByHoverRef = useRef(false);
  const hoverCloseTimerRef = useRef<number | null>(null);

  const [telemetry, setTelemetry] = useState<TelemetrySnapshot>(() => ({
    cpuPct: 0.22,
    cpuTemp: 49,
    gpuPct: 0.16,
    gpuTemp: 45,
    memPct: 0.4,
    memUsedGb: 6.4,
    memTotalGb: 16,
    storagePct: 0.28,
    downKbps: 148,
    upKbps: 32,
    downHistory: [88, 120, 140, 115, 165, 190, 152, 130, 174, 148, 122, 138, 155, 148],
    upHistory: [18, 22, 26, 20, 34, 41, 28, 24, 30, 27, 25, 29, 31, 32],
    totalDownMb: 184.2,
    totalUpMb: 36.4,
    batteryPct: 0.94,
    windowCount,
  }));

  useEffect(() => {
    if (isOpen) setHasOpened(true);
  }, [isOpen]);

  const currentTrack = CAELESTIA_PLAYLIST[((musicTrackIndex % CAELESTIA_PLAYLIST.length) + CAELESTIA_PLAYLIST.length) % CAELESTIA_PLAYLIST.length];

  // Top-edge hover reveal when shell.dashboardShowOnHover is true
  useEffect(() => {
    if (!dashboardShowOnHover) return;
    const handleMouseMove = (ev: MouseEvent) => {
      if (lockOpen || areaPickerOpen || hasFullscreen) return;
      const vw = window.innerWidth;
      const barWidth = vw >= 768 ? 60 : 0;
      const centerX = barWidth + (vw - barWidth) / 2;
      const inHorizontalZone = Math.abs(ev.clientX - centerX) <= 320;
      const atTopEdge = ev.clientY <= 6;

      if (!useDesktopStore.getState().drawers.dashboard && atTopEdge && inHorizontalZone && ev.buttons === 0) {
        openedByHoverRef.current = true;
        setDrawer('dashboard', true);
      }
    };
    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    return () => window.removeEventListener('mousemove', handleMouseMove);
  }, [dashboardShowOnHover, lockOpen, areaPickerOpen, hasFullscreen, setDrawer]);

  useEffect(() => {
    return () => {
      if (hoverCloseTimerRef.current) window.clearTimeout(hoverCloseTimerRef.current);
    };
  }, []);

  // Outside click & Escape close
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
      if (cardRef.current && !cardRef.current.contains(ev.target as Node)) {
        openedByHoverRef.current = false;
        setDrawer('dashboard', false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setDrawer('dashboard', false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, setDrawer]);

  // 1000ms telemetry + clock + music progress ticker while open (and music ticker while playing)
  useEffect(() => {
    if (!isOpen && !musicPlaying) return;
    const timer = window.setInterval(() => {
      setTick((t) => {
        const nextTick = t + 1;
        if (isOpen) {
          setNow(new Date());
          setTelemetry((prev) => readBrowserTelemetry(useWmStore.getState() ? Object.keys(useWmStore.getState().windows).length : 0, nextTick, prev));
        }
        return nextTick;
      });
      const st = useDesktopStore.getState();
      if (st.musicPlaying) {
        const track = CAELESTIA_PLAYLIST[st.musicTrackIndex % CAELESTIA_PLAYLIST.length];
        if (st.musicProgressSec + 1 >= track.durationSec) {
          if (repeat) {
            st.setMusicProgress(0);
          } else {
            const nextIdx = shuffle
              ? Math.floor(Math.random() * CAELESTIA_PLAYLIST.length)
              : (st.musicTrackIndex + 1) % CAELESTIA_PLAYLIST.length;
            st.setMusicTrack(nextIdx);
          }
        } else {
          st.setMusicProgress(st.musicProgressSec + 1);
        }
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isOpen, musicPlaying, repeat, shuffle]);

  const stepTrack = (delta: number) => {
    const len = CAELESTIA_PLAYLIST.length;
    const next = shuffle && delta > 0
      ? (musicTrackIndex + 1 + Math.floor(Math.random() * Math.max(1, len - 1))) % len
      : (musicTrackIndex + delta + len) % len;
    setMusicTrack(next);
  };

  // Calendar grid generation
  const calendarCells = useMemo(() => {
    const firstDay = new Date(calCursor.year, calCursor.month, 1).getDay();
    const daysInMonth = new Date(calCursor.year, calCursor.month + 1, 0).getDate();
    const daysInPrev = new Date(calCursor.year, calCursor.month, 0).getDate();
    const cells: Array<{ day: number; inMonth: boolean; isWeekend: boolean; isToday: boolean }> = [];

    for (let i = firstDay - 1; i >= 0; i--) {
      const col = cells.length % 7;
      cells.push({ day: daysInPrev - i, inMonth: false, isWeekend: col === 0 || col === 6, isToday: false });
    }
    const todayYear = now.getFullYear();
    const todayMonth = now.getMonth();
    const todayDay = now.getDate();
    for (let d = 1; d <= daysInMonth; d++) {
      const col = cells.length % 7;
      const isToday =
        d === todayDay &&
        calCursor.month === todayMonth &&
        calCursor.year === todayYear;
      cells.push({ day: d, inMonth: true, isWeekend: col === 0 || col === 6, isToday });
    }
    while (cells.length < 42) {
      const col = cells.length % 7;
      const d = cells.length - (firstDay + daysInMonth) + 1;
      cells.push({ day: d, inMonth: false, isWeekend: col === 0 || col === 6, isToday: false });
    }
    return cells;
  }, [calCursor.year, calCursor.month, now]);

  const monthTitle = new Date(calCursor.year, calCursor.month, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const trackPct = currentTrack.durationSec > 0 ? Math.min(1, musicProgressSec / currentTrack.durationSec) : 0;

  return (
    <div
      className="cel-dashboard-shell"
      data-open={isOpen ? 'true' : 'false'}
      data-testid="dashboard-drawer"
      aria-hidden={!isOpen}
      onMouseEnter={() => {
        if (hoverCloseTimerRef.current) {
          window.clearTimeout(hoverCloseTimerRef.current);
          hoverCloseTimerRef.current = null;
        }
      }}
      onMouseLeave={() => {
        if (!openedByHoverRef.current) return;
        hoverCloseTimerRef.current = window.setTimeout(() => {
          if (openedByHoverRef.current) setDrawer('dashboard', false);
        }, 320);
      }}
    >
      <div ref={cardRef} className="cel-drawer-surface cel-dashboard-card" role="dialog" aria-label="Caelestia Dashboard">
        {hasOpened && (
          <>
        {/* Top Tab Bar */}
        <div
          className="cel-dashboard-tabs"
          role="tablist"
          onWheel={(ev) => {
            if (ev.deltaY > 0) setDashboardTab(Math.min(3, dashboardTab + 1));
            else if (ev.deltaY < 0) setDashboardTab(Math.max(0, dashboardTab - 1));
          }}
        >
          {DASHBOARD_TABS.map((tab, idx) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={dashboardTab === idx}
              data-active={dashboardTab === idx ? 'true' : 'false'}
              className="cel-dashboard-tab"
              onClick={() => setDashboardTab(idx)}
            >
              <span className={`material-icon ${dashboardTab === idx ? 'filled' : ''}`} style={{ fontSize: 19 }}>
                {tab.icon}
              </span>
              <span>{tab.label}</span>
            </button>
          ))}
          <div
            className="cel-dashboard-tab-indicator"
            style={{ transform: `translate3d(${dashboardTab * 100}%, 0, 0)` }}
          />
        </div>

        {/* Animated Tab Content Viewport */}
        <div className="cel-dashboard-body">
          {dashboardTab === 0 && (
            <div className="cel-dash-grid" data-testid="dashboard-tab-dash">
              {/* Top-left: SmallWeather */}
              <div
                className="cel-card"
                style={{
                  padding: '14px 10px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  borderRadius: 24,
                  cursor: 'pointer',
                }}
                onClick={() => setDashboardTab(3)}
                title="Open Weather Tab"
              >
                <span className="material-icon" style={{ fontSize: 34, color: 'var(--m3-secondary)' }}>
                  partly_cloudy_day
                </span>
                <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--m3-primary)' }}>28°C</div>
                <div style={{ fontSize: 11, color: 'var(--m3-on-surface-variant)', textAlign: 'center' }}>
                  Partly Cloudy
                </div>
              </div>

              {/* Top-center (spans 2 cols): User Profile Card */}
              <div
                className="cel-card"
                style={{
                  gridColumn: 'span 2',
                  padding: 14,
                  borderRadius: 22,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 14,
                  position: 'relative',
                }}
              >
                {/* Avatar + Caelestia Badge */}
                <div style={{ position: 'relative', width: 76, height: 76, flexShrink: 0 }}>
                  <div
                    style={{
                      width: 76,
                      height: 76,
                      borderRadius: '38% 62% 52% 48% / 44% 48% 52% 56%',
                      overflow: 'hidden',
                      background: 'var(--m3-surface-container-highest)',
                      border: '2px solid color-mix(in srgb, var(--m3-primary) 45%, transparent)',
                    }}
                  >
                    <img
                      src="/assets/sprites/kitty-featured.webp"
                      alt="Himanshu avatar"
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  </div>
                  <div
                    title="Caelestia Shell"
                    style={{
                      position: 'absolute',
                      top: -6,
                      left: -6,
                      width: 28,
                      height: 28,
                      borderRadius: 10,
                      background: 'var(--m3-primary-container)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      transform: 'rotate(-8deg)',
                    }}
                  >
                    <CaelestiaSwirlLogo size={18} />
                  </div>
                  <div
                    style={{
                      position: 'absolute',
                      bottom: -4,
                      right: -4,
                      width: 24,
                      height: 24,
                      borderRadius: '50%',
                      background: 'var(--m3-tertiary-container)',
                      color: 'var(--m3-on-tertiary-container)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <span className="material-icon" style={{ fontSize: 15 }}>
                      clock_arrow_up
                    </span>
                  </div>
                </div>

                {/* WM speech bubble + user + uptime */}
                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: 9999,
                        background: 'var(--m3-secondary-container)',
                        flexShrink: 0,
                      }}
                    />
                    <span
                      style={{
                        width: 11,
                        height: 11,
                        borderRadius: 9999,
                        background: 'var(--m3-secondary-container)',
                        flexShrink: 0,
                      }}
                    />
                    <div
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        background: 'var(--m3-secondary-container)',
                        color: 'var(--m3-on-secondary-container)',
                        padding: '4px 10px',
                        borderRadius: 14,
                        fontSize: 12,
                        fontStyle: 'italic',
                      }}
                    >
                      <span className="material-icon" style={{ fontSize: 14 }}>
                        select_window
                      </span>
                      <span>Hyprland...</span>
                    </div>
                  </div>
                  <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--m3-on-surface)' }}>
                    himanshu@OMEN
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--m3-on-surface-variant)', fontFamily: 'var(--font-mono)' }}>
                    {formatUptime(sessionBootMs)} · {windowCount} win{windowCount === 1 ? '' : 's'}
                  </div>
                </div>
              </div>

              {/* Right column (spans 2 rows): Media Mini-Widget */}
              <div
                className="cel-card"
                style={{
                  gridRow: 'span 2',
                  borderRadius: 28,
                  padding: 14,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <div style={{ position: 'relative', width: 120, height: 120, display: 'grid', placeItems: 'center' }}>
                  <CircularRing
                    value={trackPct}
                    size={120}
                    strokeWidth={5}
                    color="var(--m3-primary)"
                    dashed={musicPlaying}
                  />
                  <img
                    src={currentTrack.cover}
                    alt={currentTrack.title}
                    style={{
                      width: 96,
                      height: 96,
                      borderRadius: '50%',
                      objectFit: 'cover',
                      position: 'relative',
                    }}
                  />
                </div>

                <div style={{ width: '100%', textAlign: 'center' }}>
                  <div
                    style={{
                      fontSize: 14,
                      fontWeight: 600,
                      color: 'var(--m3-primary)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {currentTrack.title}
                  </div>
                  <div
                    style={{
                      fontSize: 11,
                      color: 'var(--m3-outline)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {currentTrack.album}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--m3-secondary)' }}>{currentTrack.artist}</div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 6, width: '100%' }}>
                  <button
                    type="button"
                    aria-label="Previous track"
                    onClick={() => stepTrack(-1)}
                    style={{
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
                    }}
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
                      flex: 1,
                      height: 36,
                      borderRadius: musicPlaying ? 14 : 9999,
                      border: 'none',
                      background: 'var(--m3-primary)',
                      color: 'var(--m3-on-primary)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                      transition: 'border-radius 180ms var(--curve-standard)',
                    }}
                  >
                    <span className="material-icon filled" style={{ fontSize: 20 }}>
                      {musicPlaying ? 'pause' : 'play_arrow'}
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label="Next track"
                    onClick={() => stepTrack(1)}
                    style={{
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
                    }}
                  >
                    <span className="material-icon" style={{ fontSize: 18 }}>
                      skip_next
                    </span>
                  </button>
                </div>
              </div>

              {/* Row 2, Col 1: DateTime stacked */}
              <div
                className="cel-card"
                style={{
                  borderRadius: 18,
                  padding: '14px 10px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <div style={{ fontSize: 30, fontWeight: 700, lineHeight: 0.95, color: 'var(--m3-secondary)' }}>{hh}</div>
                <div style={{ fontSize: 18, lineHeight: 1.1, color: 'var(--m3-primary)', letterSpacing: 2 }}>•••</div>
                <div style={{ fontSize: 30, fontWeight: 700, lineHeight: 0.95, color: 'var(--m3-secondary)' }}>{mm}</div>
              </div>

              {/* Row 2, Col 2: Interactive Calendar */}
              <div
                className="cel-card"
                style={{ borderRadius: 22, padding: 12, display: 'flex', flexDirection: 'column', gap: 6 }}
                onWheel={(ev) => {
                  const dir = ev.deltaY > 0 ? 1 : -1;
                  const d = new Date(calCursor.year, calCursor.month + dir, 1);
                  setCalCursor({ year: d.getFullYear(), month: d.getMonth() });
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                  <button
                    type="button"
                    aria-label="Previous month"
                    onClick={() => {
                      const d = new Date(calCursor.year, calCursor.month - 1, 1);
                      setCalCursor({ year: d.getFullYear(), month: d.getMonth() });
                    }}
                    style={iconCircleBtnStyle}
                  >
                    <span className="material-icon" style={{ fontSize: 16 }}>
                      chevron_left
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const d = new Date();
                      setCalCursor({ year: d.getFullYear(), month: d.getMonth() });
                      setSelectedDay(d.getDate());
                    }}
                    title="Jump to Today"
                    style={{
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--m3-primary)',
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {monthTitle}
                  </button>
                  <button
                    type="button"
                    aria-label="Next month"
                    onClick={() => {
                      const d = new Date(calCursor.year, calCursor.month + 1, 1);
                      setCalCursor({ year: d.getFullYear(), month: d.getMonth() });
                    }}
                    style={iconCircleBtnStyle}
                  >
                    <span className="material-icon" style={{ fontSize: 16 }}>
                      chevron_right
                    </span>
                  </button>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 2, textAlign: 'center' }}>
                  {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((wd, i) => (
                    <div
                      key={wd}
                      style={{
                        fontSize: 10,
                        fontWeight: 600,
                        color: i === 0 || i === 6 ? 'var(--m3-tertiary)' : 'var(--m3-on-surface)',
                      }}
                    >
                      {wd}
                    </div>
                  ))}
                  {calendarCells.map((cell, idx) => {
                    const isPicked = cell.inMonth && cell.day === selectedDay && !cell.isToday;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => cell.inMonth && setSelectedDay(cell.day)}
                        style={{
                          height: 22,
                          border: 'none',
                          borderRadius: cell.isToday ? '42% 58% 45% 55% / 55% 42% 58% 45%' : 9999,
                          background: cell.isToday
                            ? 'var(--m3-primary)'
                            : isPicked
                              ? 'var(--m3-surface-container-highest)'
                              : 'transparent',
                          color: cell.isToday
                            ? 'var(--m3-on-primary)'
                            : cell.isWeekend
                              ? 'var(--m3-tertiary)'
                              : 'var(--m3-on-surface-variant)',
                          opacity: cell.inMonth ? 1 : 0.35,
                          fontSize: 11,
                          fontWeight: cell.isToday ? 700 : 400,
                          cursor: cell.inMonth ? 'pointer' : 'default',
                          padding: 0,
                        }}
                      >
                        {cell.day}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Row 2, Col 3: Resources Circular Rings */}
              <div
                className="cel-card"
                style={{
                  borderRadius: 18,
                  padding: '10px 8px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'space-around',
                  gap: 8,
                  cursor: 'pointer',
                }}
                onClick={() => setDashboardTab(2)}
                title="Open Performance Tab"
              >
                <ResourceRing icon="memory" value={telemetry.cpuPct} color="var(--m3-primary)" label={`CPU ${Math.round(telemetry.cpuPct * 100)}%`} />
                <ResourceRing icon="memory_alt" value={telemetry.memPct} color="var(--m3-tertiary)" label={`RAM ${Math.round(telemetry.memPct * 100)}%`} />
                <ResourceRing icon="hard_disk" value={telemetry.storagePct} color="var(--m3-secondary)" label={`Disk ${Math.round(telemetry.storagePct * 100)}%`} />
              </div>
            </div>
          )}

          {dashboardTab === 1 && (
            <div
              data-testid="dashboard-tab-media"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                gap: 18,
                alignItems: 'center',
                padding: '6px 4px',
              }}
            >
              {/* Left: Album Visualiser */}
              <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
                <RadialAlbumVisualiser
                  cover={currentTrack.cover}
                  title={currentTrack.title}
                  playing={musicPlaying}
                  barCount={Math.min(48, Math.max(20, visualiserBars))}
                  tick={tick}
                />
              </div>

              {/* Right: Track Details, Controls, and Queue */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div>
                  <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--m3-on-surface)' }}>{currentTrack.title}</div>
                  <div style={{ fontSize: 14, color: 'var(--m3-on-surface-variant)' }}>{currentTrack.artist}</div>
                  <div style={{ fontSize: 13, color: 'var(--m3-secondary)' }}>{currentTrack.album}</div>
                </div>

                {/* Progress Scrubber */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ fontSize: 11, fontFamily: 'var(--font-mono)', color: 'var(--m3-on-surface-variant)', minWidth: 34 }}>
                    {formatDuration(musicProgressSec)}
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={currentTrack.durationSec}
                    value={Math.min(musicProgressSec, currentTrack.durationSec)}
                    aria-label="Seek track position"
                    onChange={(ev) => setMusicProgress(Number(ev.target.value))}
                    style={{ flex: 1, accentColor: 'var(--m3-primary)', cursor: 'pointer' }}
                  />
                  <span style={{ fontSize: 11, fontFamily: 'var(--font-mono)', color: 'var(--m3-on-surface-variant)', minWidth: 34 }}>
                    {formatDuration(currentTrack.durationSec)}
                  </span>
                </div>

                {/* Transport Row */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <button
                    type="button"
                    aria-label="Toggle shuffle"
                    onClick={() => setShuffle((v) => !v)}
                    style={{
                      ...iconCircleBtnStyle,
                      width: 38,
                      height: 38,
                      background: shuffle ? 'var(--m3-primary)' : 'var(--m3-surface-container-highest)',
                      color: shuffle ? 'var(--m3-on-primary)' : 'var(--m3-on-surface-variant)',
                    }}
                  >
                    <span className="material-icon" style={{ fontSize: 18 }}>
                      shuffle
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label="Previous"
                    onClick={() => stepTrack(-1)}
                    style={{ ...iconCircleBtnStyle, width: 40, height: 40, background: 'var(--m3-secondary-container)', color: 'var(--m3-on-secondary-container)' }}
                  >
                    <span className="material-icon" style={{ fontSize: 20 }}>
                      skip_previous
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label={musicPlaying ? 'Pause' : 'Play'}
                    onClick={() => setMusicPlaying(!musicPlaying)}
                    style={{
                      flex: 1,
                      height: 42,
                      borderRadius: musicPlaying ? 16 : 9999,
                      border: 'none',
                      background: 'var(--m3-primary)',
                      color: 'var(--m3-on-primary)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    <span className="material-icon filled" style={{ fontSize: 22 }}>
                      {musicPlaying ? 'pause' : 'play_arrow'}
                    </span>
                    <span>{musicPlaying ? 'Pause' : 'Play'}</span>
                  </button>
                  <button
                    type="button"
                    aria-label="Next"
                    onClick={() => stepTrack(1)}
                    style={{ ...iconCircleBtnStyle, width: 40, height: 40, background: 'var(--m3-secondary-container)', color: 'var(--m3-on-secondary-container)' }}
                  >
                    <span className="material-icon" style={{ fontSize: 20 }}>
                      skip_next
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label="Toggle repeat"
                    onClick={() => setRepeat((v) => !v)}
                    style={{
                      ...iconCircleBtnStyle,
                      width: 38,
                      height: 38,
                      background: repeat ? 'var(--m3-primary)' : 'var(--m3-surface-container-highest)',
                      color: repeat ? 'var(--m3-on-primary)' : 'var(--m3-on-surface-variant)',
                    }}
                  >
                    <span className="material-icon" style={{ fontSize: 18 }}>
                      {repeat ? 'repeat_one' : 'repeat'}
                    </span>
                  </button>
                </div>

                {/* Playlist Selector */}
                <div className="cel-card" style={{ padding: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {CAELESTIA_PLAYLIST.map((track, idx) => {
                    const active = idx === ((musicTrackIndex % CAELESTIA_PLAYLIST.length) + CAELESTIA_PLAYLIST.length) % CAELESTIA_PLAYLIST.length;
                    return (
                      <button
                        key={track.id}
                        type="button"
                        onClick={() => {
                          setMusicTrack(idx);
                          setMusicPlaying(true);
                        }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 10,
                          padding: '6px 8px',
                          borderRadius: 12,
                          border: 'none',
                          background: active ? 'color-mix(in srgb, var(--m3-primary) 16%, transparent)' : 'transparent',
                          color: 'var(--m3-on-surface)',
                          cursor: 'pointer',
                          textAlign: 'left',
                        }}
                      >
                        <img
                          src={track.cover}
                          alt={track.title}
                          style={{ width: 28, height: 28, borderRadius: 8, objectFit: 'cover' }}
                        />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 12, fontWeight: active ? 600 : 500, color: active ? 'var(--m3-primary)' : 'var(--m3-on-surface)' }}>
                            {track.title}
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--m3-outline)' }}>{track.artist}</div>
                        </div>
                        <span style={{ fontSize: 11, fontFamily: 'var(--font-mono)', color: 'var(--m3-on-surface-variant)' }}>
                          {formatDuration(track.durationSec)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {dashboardTab === 2 && (
            <div
              data-testid="dashboard-tab-performance"
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 122px',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {/* CPU & GPU Hero Cards */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <HeroPerfCard
                    icon="memory"
                    label="CPU"
                    subLabel={`Ryzen 7 7840HS · ${telemetry.windowCount} window${telemetry.windowCount === 1 ? '' : 's'}`}
                    usage={telemetry.cpuPct}
                    temp={telemetry.cpuTemp}
                    accent="var(--m3-primary)"
                  />
                  <HeroPerfCard
                    icon="desktop_windows"
                    label="GPU"
                    subLabel="Radeon 780M · Hyprland"
                    usage={telemetry.gpuPct}
                    temp={telemetry.gpuTemp}
                    accent="var(--m3-secondary)"
                  />
                </div>

                {/* Storage, Network, Memory */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.25fr 1fr', gap: 12 }}>
                  {/* StorageCard */}
                  <div className="cel-card" style={{ padding: 14, borderRadius: 22, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <div style={{ position: 'relative', width: 92, height: 92, display: 'grid', placeItems: 'center' }}>
                      <CircularRing value={telemetry.storagePct} size={92} strokeWidth={7} color="var(--m3-secondary)" arcDegrees={270} />
                      <div style={{ textAlign: 'center', position: 'relative' }}>
                        <span className="material-icon" style={{ fontSize: 16, color: 'var(--m3-secondary)' }}>
                          hard_drive
                        </span>
                        <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--m3-secondary)' }}>
                          {Math.round(telemetry.storagePct * 100)}%
                        </div>
                      </div>
                    </div>
                    <div style={{ textAlign: 'center' }}>
                      <div style={{ fontSize: 13, fontWeight: 600 }}>Storage</div>
                      <div style={{ fontSize: 11, color: 'var(--m3-secondary)' }}>142 / 512 GiB</div>
                      <div style={{ fontSize: 10, color: 'var(--m3-outline)', fontFamily: 'var(--font-mono)' }}>/dev/nvme0n1p2</div>
                    </div>
                  </div>

                  {/* NetworkCard */}
                  <div className="cel-card" style={{ padding: 14, borderRadius: 22, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span className="material-icon" style={{ fontSize: 18, color: 'var(--m3-primary)' }}>
                        swap_vert
                      </span>
                      <span style={{ fontSize: 14, fontWeight: 600 }}>Network</span>
                    </div>
                    <NetworkSparkline down={telemetry.downHistory} up={telemetry.upHistory} />
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: 'var(--m3-on-surface-variant)' }}>↓ Download</span>
                        <span style={{ color: 'var(--m3-tertiary)', fontWeight: 600, fontFamily: 'var(--font-mono)' }}>{telemetry.downKbps} KB/s</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: 'var(--m3-on-surface-variant)' }}>↑ Upload</span>
                        <span style={{ color: 'var(--m3-secondary)', fontWeight: 600, fontFamily: 'var(--font-mono)' }}>{telemetry.upKbps} KB/s</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--m3-outline)' }}>
                        <span>Total</span>
                        <span style={{ fontFamily: 'var(--font-mono)' }}>↓{telemetry.totalDownMb}M ↑{telemetry.totalUpMb}M</span>
                      </div>
                    </div>
                  </div>

                  {/* MemoryCard */}
                  <div className="cel-card" style={{ padding: 14, borderRadius: 22, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span className="material-icon filled" style={{ fontSize: 17, color: 'var(--m3-tertiary)' }}>
                        memory_alt
                      </span>
                      <span style={{ fontSize: 14, fontWeight: 600 }}>Memory</span>
                    </div>
                    <div style={{ position: 'relative', width: 92, height: 92, display: 'grid', placeItems: 'center' }}>
                      <CircularRing value={telemetry.memPct} size={92} strokeWidth={7} color="var(--m3-tertiary)" arcDegrees={270} />
                      <div style={{ textAlign: 'center', position: 'relative' }}>
                        <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--m3-tertiary)' }}>
                          {Math.round(telemetry.memPct * 100)}%
                        </div>
                        <div style={{ fontSize: 10, color: 'var(--m3-on-surface-variant)' }}>Used</div>
                      </div>
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--m3-on-surface)', fontFamily: 'var(--font-mono)' }}>
                      {telemetry.memUsedGb} / {telemetry.memTotalGb} GiB
                    </div>
                  </div>
                </div>
              </div>

              {/* BatteryTank */}
              <div
                style={{
                  position: 'relative',
                  borderRadius: 20,
                  background: 'var(--m3-secondary-container)',
                  overflow: 'hidden',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  padding: 12,
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    left: 0,
                    right: 0,
                    bottom: 0,
                    height: `${Math.round(telemetry.batteryPct * 100)}%`,
                    background: 'var(--m3-secondary)',
                    transition: 'height 350ms var(--curve-standard)',
                  }}
                />
                <div style={{ position: 'relative', zIndex: 1, color: 'var(--m3-on-secondary)' }}>
                  <span className="material-icon" style={{ fontSize: 22 }}>
                    battery_full
                  </span>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>Battery</div>
                </div>
                <div style={{ position: 'relative', zIndex: 1, textAlign: 'right', color: 'var(--m3-on-secondary)' }}>
                  <div style={{ fontSize: 11, opacity: 0.85 }}>Charging</div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 2 }}>
                    <span className="material-icon filled" style={{ fontSize: 18 }}>
                      bolt
                    </span>
                    <span style={{ fontSize: 22, fontWeight: 700 }}>{Math.round(telemetry.batteryPct * 100)}%</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {dashboardTab === 3 && (
            <div data-testid="dashboard-tab-weather" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {/* City + Sunrise/Sunset Header */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 8px' }}>
                <div>
                  <div style={{ fontSize: 22, fontWeight: 700 }}>Tiruchirappalli</div>
                  <div style={{ fontSize: 12, color: 'var(--m3-on-surface-variant)' }}>
                    {now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 18 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span className="material-icon" style={{ fontSize: 22, color: 'var(--m3-tertiary)' }}>
                      wb_twilight
                    </span>
                    <div>
                      <div style={{ fontSize: 10, color: 'var(--m3-on-surface-variant)' }}>Sunrise</div>
                      <div style={{ fontSize: 12, fontWeight: 600 }}>06:14</div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span className="material-icon" style={{ fontSize: 22, color: 'var(--m3-tertiary)' }}>
                      bedtime
                    </span>
                    <div>
                      <div style={{ fontSize: 10, color: 'var(--m3-on-surface-variant)' }}>Sunset</div>
                      <div style={{ fontSize: 12, fontWeight: 600 }}>17:48</div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Big Weather Hero */}
              <div
                className="cel-card"
                style={{
                  borderRadius: 28,
                  padding: '14px 20px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 20,
                }}
              >
                <span className="material-icon" style={{ fontSize: 64, color: 'var(--m3-secondary)' }}>
                  partly_cloudy_day
                </span>
                <div>
                  <div style={{ fontSize: 42, fontWeight: 600, lineHeight: 1, color: 'var(--m3-primary)' }}>28°C</div>
                  <div style={{ fontSize: 13, color: 'var(--m3-on-surface-variant)', marginTop: 4 }}>
                    Partly Cloudy · Gentle Breeze
                  </div>
                </div>
              </div>

              {/* Detail Strip */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
                {[
                  { icon: 'water_drop', label: 'Humidity', value: '62%', color: 'var(--m3-secondary)' },
                  { icon: 'thermostat', label: 'Feels Like', value: '30°C', color: 'var(--m3-primary)' },
                  { icon: 'air', label: 'Wind', value: '14 km/h', color: 'var(--m3-tertiary)' },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="cel-card"
                    style={{
                      padding: '10px 14px',
                      borderRadius: 16,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 10,
                    }}
                  >
                    <span className="material-icon" style={{ fontSize: 22, color: stat.color }}>
                      {stat.icon}
                    </span>
                    <div>
                      <div style={{ fontSize: 11, color: 'var(--m3-on-surface-variant)' }}>{stat.label}</div>
                      <div style={{ fontSize: 13, fontWeight: 600 }}>{stat.value}</div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Hourly Slots */}
              <div style={{ fontSize: 12, fontWeight: 600, paddingLeft: 6, color: 'var(--m3-on-surface)' }}>
                Hourly Forecast
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 8 }}>
                {HOURLY_SLOTS.map((slot, i) => (
                  <div
                    key={slot.label}
                    className="cel-card"
                    style={{
                      padding: '10px 6px',
                      borderRadius: 16,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 4,
                      border: i === 0 ? '1px solid color-mix(in srgb, var(--m3-primary) 50%, transparent)' : 'none',
                    }}
                  >
                    <div style={{ fontSize: 11, fontWeight: 600, color: i === 0 ? 'var(--m3-primary)' : 'var(--m3-on-surface-variant)' }}>
                      {slot.label}
                    </div>
                    <span className="material-icon" style={{ fontSize: 24, color: 'var(--m3-secondary)' }}>
                      {slot.icon}
                    </span>
                    <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--m3-primary)' }}>{slot.tempC}°</div>
                    <div style={{ fontSize: 10, color: 'var(--m3-tertiary)' }}>{slot.precip}%</div>
                  </div>
                ))}
              </div>

              {/* 7-Day Forecast */}
              <div style={{ fontSize: 12, fontWeight: 600, paddingLeft: 6, color: 'var(--m3-on-surface)' }}>
                7-Day Forecast
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 8 }}>
                {DAILY_FORECAST.map((day, idx) => (
                  <div
                    key={day.label}
                    className="cel-card"
                    style={{
                      padding: '10px 6px',
                      borderRadius: 16,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 4,
                    }}
                  >
                    <div style={{ fontSize: 12, fontWeight: 600, color: idx === 0 ? 'var(--m3-primary)' : 'var(--m3-on-surface)' }}>
                      {day.label}
                    </div>
                    <div style={{ fontSize: 10, color: 'var(--m3-on-surface-variant)' }}>{day.subLabel}</div>
                    <span className="material-icon" style={{ fontSize: 24, color: 'var(--m3-secondary)' }}>
                      {day.icon}
                    </span>
                    <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--m3-tertiary)' }}>
                      {day.minC}° / {day.maxC}°
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
          </>
        )}
      </div>
    </div>
  );
};

const iconCircleBtnStyle: React.CSSProperties = {
  width: 26,
  height: 26,
  borderRadius: 9999,
  border: 'none',
  background: 'var(--m3-surface-container-high)',
  color: 'var(--m3-on-surface)',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  cursor: 'pointer',
};

const CaelestiaSwirlLogo: React.FC<{ size?: number }> = ({ size = 20 }) => (
  <svg viewBox="0 0 128 92" width={size} height={size} aria-hidden="true">
    <path
      fill="var(--m3-primary)"
      d="m42.56,42.96c-7.76,1.6-16.36,4.22-22.44,6.22-.49.16-.88-.44-.53-.82,5.37-5.85,9.66-13.3,9.66-13.3,8.66-14.67,22.97-23.51,39.85-21.14,6.47.91,12.33,3.38,17.26,6.98.99.72,1.14,2.14.31,3.04-.4.44-.95.67-1.51.67-.34,0-.69-.09-1-.26-3.21-1.84-6.82-2.69-10.71-3.24-13.1-1.84-25.41,4.75-31.06,15.83-.94,1.84-.61,3.81.45,5.21.22.3.07.72-.29.8Z"
    />
    <path
      fill="var(--m3-on-primary-container)"
      d="m103.02,51.8c-.65.11-1.26-.37-1.28-1.03-.06-1.96.15-3.89-.2-5.78-.28-1.48-1.66-2.5-3.16-2.34h-.05c-6.53.73-24.63,3.1-48,9.32-6.89,1.83-9.83,10-5.67,15.79,4.62,6.44,11.84,10.93,20.41,12.13,11.82,1.66,22.99-3.36,29.21-12.65.54-.81,1.54-1.17,2.47-.86.91.3,1.47,1.15,1.47,2.04,0,.33-.08.66-.24.98-7.23,14.21-22.91,22.95-39.59,20.6-7.84-1.1-14.8-4.5-20.28-9.43,0,0,0,0-.02-.01-7.28-5.14-14.7-9.99-27.24-11.98-18.82-2.98-9.53-8.75.46-13.78,7.36-3.13,25.17-7.9,36.24-10.73,1.8-.42,4.38-1.06,7.9-1.95,10.62-2.58,24.63-5.62,37.74-7.34,1.02-.13,2.03-.26,3.03-.37,7.49-.87,14.58-1.26,20.42-.81,25.43,1.95-4.71,16.77-15.12,18.61Z"
    />
    <path
      fill="var(--m3-primary)"
      d="m98.12.06c-.29,2.08-1.72,8.42-8.36,9.19-.09,0-.09.13,0,.14,6.64.78,8.07,7.11,8.36,9.19.01.08.13.08.14,0,.29-2.08,1.72-8.42,8.36-9.19.09,0,.09-.13,0-.14-6.64-.78-8.07-7.11-8.36-9.19-.01-.08-.13-.08-.14,0Z"
    />
  </svg>
);

const CircularRing: React.FC<{
  value: number;
  size: number;
  strokeWidth: number;
  color: string;
  arcDegrees?: number;
  dashed?: boolean;
}> = ({ value, size, strokeWidth, color, arcDegrees = 360, dashed = false }) => {
  const r = (size - strokeWidth) / 2;
  const circ = 2 * Math.PI * r;
  const arcLen = circ * (arcDegrees / 360);
  const clamped = Math.min(1, Math.max(0, value));
  const filledLen = arcLen * clamped;
  const startAngle = arcDegrees === 360 ? -90 : -90 - arcDegrees / 2;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      style={{ position: 'absolute', inset: 0, transform: `rotate(${startAngle}deg)` }}
      aria-hidden="true"
    >
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="var(--m3-surface-container-highest)"
        strokeWidth={strokeWidth}
        strokeDasharray={`${arcLen} ${circ}`}
        strokeLinecap="round"
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeDasharray={dashed ? `4 4` : `${filledLen} ${circ}`}
        strokeLinecap="round"
        style={{ transition: 'stroke-dasharray 280ms var(--curve-standard)' }}
      />
    </svg>
  );
};

const ResourceRing: React.FC<{ icon: string; value: number; color: string; label: string }> = ({
  icon,
  value,
  color,
  label,
}) => (
  <div title={label} style={{ position: 'relative', width: 52, height: 52, display: 'grid', placeItems: 'center' }}>
    <CircularRing value={value} size={52} strokeWidth={4} color={color} />
    <span className="material-icon" style={{ fontSize: 18, color, position: 'relative' }}>
      {icon}
    </span>
  </div>
);

const HeroPerfCard: React.FC<{
  icon: string;
  label: string;
  subLabel: string;
  usage: number;
  temp: number;
  accent: string;
}> = ({ icon, label, subLabel, usage, temp, accent }) => {
  const pct = Math.round(usage * 100);
  const shapeRadius =
    usage >= 0.8
      ? '24% 76% 32% 68% / 64% 28% 72% 36%'
      : usage >= 0.4
        ? '38% 62% 52% 48% / 44% 58% 42% 56%'
        : '26px';

  return (
    <div className="cel-card" style={{ padding: 14, borderRadius: 22, display: 'flex', justifyContent: 'space-between', gap: 10 }}>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ position: 'relative', width: 42, height: 42, display: 'grid', placeItems: 'center', flexShrink: 0 }}>
            <CircularRing value={usage} size={42} strokeWidth={4} color={accent} />
            <span className="material-icon" style={{ fontSize: 18, color: accent, position: 'relative' }}>
              {icon}
            </span>
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 15, fontWeight: 700, color: accent }}>{label}</div>
            <div style={{ fontSize: 11, color: 'var(--m3-on-surface-variant)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {subLabel}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12 }}>
            <span className="material-icon filled" style={{ fontSize: 15, color: temp > 90 ? 'var(--m3-error)' : accent }}>
              thermostat
            </span>
            <span>{temp}°C</span>
          </div>
          <div style={{ width: '100%', height: 6, borderRadius: 9999, background: 'var(--m3-surface-container-highest)', overflow: 'hidden' }}>
            <div
              style={{
                width: `${Math.min(100, temp)}%`,
                height: '100%',
                background: accent,
                borderRadius: 9999,
                transition: 'width 300ms var(--curve-standard)',
              }}
            />
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', gap: 4 }}>
        <span style={{ fontSize: 10, color: 'var(--m3-on-surface-variant)' }}>Usage</span>
        <div
          style={{
            width: 66,
            height: 66,
            borderRadius: shapeRadius,
            background: 'var(--m3-secondary-container)',
            display: 'grid',
            placeItems: 'center',
            fontSize: 18,
            fontWeight: 700,
            color: accent,
            transition: 'border-radius 300ms var(--curve-standard)',
          }}
        >
          {pct}%
        </div>
      </div>
    </div>
  );
};

const NetworkSparkline: React.FC<{ down: number[]; up: number[] }> = ({ down, up }) => {
  const w = 180;
  const h = 56;
  const maxVal = Math.max(200, ...down, ...up);
  const toPoints = (arr: number[]) =>
    arr
      .map((v, i) => {
        const x = (i / Math.max(1, arr.length - 1)) * w;
        const y = h - (v / maxVal) * (h - 6) - 3;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

  return (
    <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 56, overflow: 'visible' }} aria-hidden="true">
      <polyline fill="none" stroke="var(--m3-tertiary)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" points={toPoints(down)} />
      <polyline fill="none" stroke="var(--m3-secondary)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" points={toPoints(up)} />
    </svg>
  );
};

const RadialAlbumVisualiser: React.FC<{
  cover: string;
  title: string;
  playing: boolean;
  barCount: number;
  tick: number;
}> = ({ cover, title, playing, barCount, tick }) => {
  const size = 230;
  const cx = size / 2;
  const cy = size / 2;
  const innerR = 68;

  return (
    <div style={{ position: 'relative', width: size, height: size, display: 'grid', placeItems: 'center' }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ position: 'absolute', inset: 0 }}>
        {Array.from({ length: barCount }, (_, i) => {
          const angle = (i * 2 * Math.PI) / barCount;
          const mag = playing
            ? 0.25 + 0.75 * Math.abs(Math.sin(i * 0.65 + tick * 1.4) * Math.cos(i * 0.25 - tick * 0.9))
            : 0.14;
          const len = 8 + mag * 34;
          const x1 = cx + innerR * Math.cos(angle);
          const y1 = cy + innerR * Math.sin(angle);
          const x2 = cx + (innerR + len) * Math.cos(angle);
          const y2 = cy + (innerR + len) * Math.sin(angle);
          return (
            <line
              key={i}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke="var(--m3-primary)"
              strokeWidth={3.2}
              strokeLinecap="round"
              style={{ transition: 'all 220ms ease-out' }}
            />
          );
        })}
      </svg>
      <div
        style={{
          width: 118,
          height: 118,
          borderRadius: '34% 66% 58% 42% / 44% 38% 62% 56%',
          overflow: 'hidden',
          border: '2px solid color-mix(in srgb, var(--m3-primary) 50%, transparent)',
          boxShadow: '0 8px 24px color-mix(in srgb, var(--m3-shadow) 40%, transparent)',
          position: 'relative',
        }}
      >
        <img src={cover} alt={title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      </div>
    </div>
  );
};

export default Dashboard;
