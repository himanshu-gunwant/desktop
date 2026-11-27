import React, { useEffect, useMemo, useRef, useState } from 'react';
import type {
  AppId,
  NormalWorkspaceId,
  PopoutName,
  SpecialWorkspaceId,
} from '@/core/contracts';
import { useDesktopStore } from '@/core/services/desktopStore';
import { selectHasFullscreenOnActiveWorkspace, useWmStore } from '@/core/wm/store';
import {
  cancelPopoutClose,
  closePopout,
  getHoverOpenedAt,
  isPopoutPinned,
  markPopoutHoverOpened,
  pinPopout,
  schedulePopoutClose,
} from '@/shell/BarPopouts';
import { MaterialShape, type MaterialShapeName } from '@/shell/MaterialShape';
import './shell.css';

const WORKSPACE_SLOTS_PER_GROUP = 5;
const SLOT_SIZE = 34;
const SLOT_GAP = 2;
const SLOT_PITCH = SLOT_SIZE + SLOT_GAP;
const TRACK_HEIGHT = WORKSPACE_SLOTS_PER_GROUP * SLOT_SIZE + (WORKSPACE_SLOTS_PER_GROUP - 1) * SLOT_GAP;

const WORKSPACE_ACTIVE_SHAPES: readonly MaterialShapeName[] = [
  'Circle',
  'SoftBurst',
  'Cookie6Sided',
  'Clover4Leaf',
  'Pentagon',
  'Diamond',
  'Pill',
  'Square',
];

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

const SPECIAL_WORKSPACE_ICONS: Record<SpecialWorkspaceId, { icon: string; label: string }> = {
  'special:special': { icon: 'star', label: 'Scratchpad' },
  'special:sysmon': { icon: 'monitor_heart', label: 'System Monitor' },
  'special:music': { icon: 'music_note', label: 'Music & Cava' },
  'special:communication': { icon: 'forum', label: 'Communication' },
  'special:todo': { icon: 'checklist', label: 'Todo' },
};

const TRAY_SERVICES = [
  { id: 'caelestia', icon: 'auto_awesome', label: 'Caelestia Shell' },
  { id: 'pipewire', icon: 'graphic_eq', label: 'PipeWire Audio' },
  { id: 'nm', icon: 'lan', label: 'NetworkManager' },
];

function getCompactTitle(title: string | undefined): string {
  if (!title) return 'Desktop';
  const parts = title.split(/\s+[-\u2013\u2014]\s+/);
  if (parts.length > 1) {
    return parts[parts.length - 1].trim();
  }
  return title;
}

function getBatteryBarIcon(pct: number, charging: boolean): string {
  if (pct >= 0.98) return charging ? 'battery_charging_full' : 'battery_full';
  const level = Math.max(1, Math.min(6, Math.floor(pct * 7)));
  return charging ? `battery_charging_${(level + 3) * 10}` : `battery_${level}_bar`;
}

function formatClockParts(now: Date): { hh: string; mm: string } {
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return { hh, mm };
}

export const LeftBar: React.FC = () => {
  const toggleDrawer = useDesktopStore((s) => s.toggleDrawer);
  const setPopout = useDesktopStore((s) => s.setPopout);
  const activePopout = useDesktopStore((s) => s.activePopout);
  const adjustVolume = useDesktopStore((s) => s.adjustVolume);
  const adjustBrightness = useDesktopStore((s) => s.adjustBrightness);
  const wifiEnabled = useDesktopStore((s) => s.wifiEnabled);
  const bluetoothEnabled = useDesktopStore((s) => s.bluetoothEnabled);
  const volume = useDesktopStore((s) => s.volume);
  const muted = useDesktopStore((s) => s.muted);

  const activeWorkspace = useWmStore((s) => s.activeWorkspace);
  const activeSpecial = useWmStore((s) => s.activeSpecial);
  const focusedWindowId = useWmStore((s) => s.focusedWindowId);
  const windows = useWmStore((s) => s.windows);
  const setWorkspace = useWmStore((s) => s.setWorkspace);
  const stepWorkspace = useWmStore((s) => s.stepWorkspace);
  const toggleSpecialWorkspace = useWmStore((s) => s.toggleSpecialWorkspace);
  const hasFullscreen = useWmStore(selectHasFullscreenOnActiveWorkspace);

  const barRef = useRef<HTMLElement | null>(null);
  const statusPillRef = useRef<HTMLDivElement | null>(null);
  const [trayExpanded, setTrayExpanded] = useState(false);
  const [clock, setClock] = useState(() => formatClockParts(new Date()));

  // Track previous workspace slot index synchronously so dual-speed trailing morph
  // commits with the right edge durations on the exact same frame.
  const currentWsIdx = (activeWorkspace - 1) % WORKSPACE_SLOTS_PER_GROUP;
  const [prevWsIdx, setPrevWsIdx] = useState(currentWsIdx);
  const [trailDir, setTrailDir] = useState<'down' | 'up'>('down');

  if (prevWsIdx !== currentWsIdx) {
    setTrailDir(currentWsIdx > prevWsIdx ? 'down' : 'up');
    setPrevWsIdx(currentWsIdx);
  }

  useEffect(() => {
    const id = window.setInterval(() => {
      setClock(formatClockParts(new Date()));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const groupOffset =
    Math.floor((activeWorkspace - 1) / WORKSPACE_SLOTS_PER_GROUP) * WORKSPACE_SLOTS_PER_GROUP;

  const slots = useMemo(
    () =>
      Array.from({ length: WORKSPACE_SLOTS_PER_GROUP }, (_, idx) => {
        const ws = (groupOffset + idx + 1) as NormalWorkspaceId;
        return { idx, ws };
      }),
    [groupOffset],
  );

  const occupiedMap = useMemo(() => {
    const occ: Record<number, boolean> = {};
    for (const win of Object.values(windows)) {
      if (typeof win.workspace === 'number') {
        occ[win.workspace] = true;
      }
    }
    return occ;
  }, [windows]);

  // Compute contiguous occupied runs for OccupiedBg pills
  const occupiedRuns = useMemo(() => {
    const runs: Array<{ startIdx: number; endIdx: number }> = [];
    let runStart: number | null = null;
    for (const slot of slots) {
      if (occupiedMap[slot.ws]) {
        if (runStart === null) runStart = slot.idx;
      } else if (runStart !== null) {
        runs.push({ startIdx: runStart, endIdx: slot.idx - 1 });
        runStart = null;
      }
    }
    if (runStart !== null) {
      runs.push({ startIdx: runStart, endIdx: slots.length - 1 });
    }
    return runs;
  }, [slots, occupiedMap]);

  // Special workspaces visible when activeSpecial != null
  const specialEntries = useMemo(() => {
    const keys = new Set<SpecialWorkspaceId>(['special:special', 'special:sysmon', 'special:music']);
    for (const win of Object.values(windows)) {
      if (typeof win.workspace === 'string' && win.workspace.startsWith('special:')) {
        keys.add(win.workspace);
      }
    }
    if (activeSpecial) {
      keys.add(activeSpecial);
    }
    return Array.from(keys);
  }, [windows, activeSpecial]);

  const effectiveWs = activeSpecial ?? activeWorkspace;
  const candidateWin = focusedWindowId ? windows[focusedWindowId] : undefined;
  const activeWindow =
    candidateWin && (candidateWin.pinned || candidateWin.workspace === effectiveWs)
      ? candidateWin
      : undefined;
  const activeWinIcon = activeWindow
    ? APP_CATEGORY_ICONS[activeWindow.appId] ?? 'desktop_windows'
    : 'desktop_windows';
  const activeWinTitle = getCompactTitle(activeWindow?.title);

  // Workspace active shape: Circle on WS 1 matching desktop-empty.jpg,
  // morphing expressively across workspaces as user switches.
  const activeShape: MaterialShapeName =
    WORKSPACE_ACTIVE_SHAPES[(activeWorkspace - 1) % WORKSPACE_ACTIVE_SHAPES.length];

  const indicatorTop = currentWsIdx * SLOT_PITCH;
  const indicatorBottom = TRACK_HEIGHT - (indicatorTop + SLOT_SIZE);

  const openPopoutForElement = (name: PopoutName, el: HTMLElement | null) => {
    cancelPopoutClose();
    if (activePopout === name) return;
    if (isPopoutPinned() && activePopout) return;
    markPopoutHoverOpened();
    const rect = el?.getBoundingClientRect();
    const anchorY = rect ? rect.top + rect.height / 2 : 500;
    setPopout(name, anchorY);
  };

  const togglePopoutForElement = (name: PopoutName, el: HTMLElement | null) => {
    cancelPopoutClose();
    if (activePopout === name) {
      if (!isPopoutPinned() || Date.now() - getHoverOpenedAt() < 500) {
        pinPopout();
        return;
      }
      closePopout();
      return;
    }
    pinPopout();
    const rect = el?.getBoundingClientRect();
    const anchorY = rect ? rect.top + rect.height / 2 : 500;
    setPopout(name, anchorY);
  };

  const handleBarWheel = (e: React.WheelEvent<HTMLElement>) => {
    if (hasFullscreen) return;
    const delta = e.deltaY < 0 ? 0.05 : -0.05;
    const barRect = barRef.current?.getBoundingClientRect();
    const midY = barRect ? barRect.top + barRect.height / 2 : window.innerHeight / 2;
    if (e.clientY < midY) {
      adjustVolume(delta);
    } else {
      adjustBrightness(delta);
    }
  };

  const handleWorkspacesWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (activeSpecial) {
      toggleSpecialWorkspace(activeSpecial);
      return;
    }
    stepWorkspace(e.deltaY > 0 ? 1 : -1);
  };

  const handleStatusPillWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const delta = e.deltaY < 0 ? 0.05 : -0.05;
    const rect = statusPillRef.current?.getBoundingClientRect();
    const midY = rect ? rect.top + rect.height / 2 : 0;
    if (e.clientY < midY) {
      adjustVolume(delta);
    } else {
      adjustBrightness(delta);
    }
  };

  const volumeIcon = muted
    ? 'no_sound'
    : volume >= 0.5
      ? 'volume_up'
      : volume > 0
        ? 'volume_down'
        : 'volume_mute';

  const networkIcon = wifiEnabled ? 'network_wifi' : 'wifi_off';
  const bluetoothIcon = bluetoothEnabled ? 'bluetooth_connected' : 'bluetooth_disabled';
  const batteryIcon = getBatteryBarIcon(0.88, false);

  return (
    <aside
      ref={barRef}
      className={`left-bar${hasFullscreen ? ' is-fullscreen' : ''}`}
      data-testid="left-bar"
      aria-label="Caelestia Status Bar"
      onWheel={handleBarWheel}
    >
      {/* Top: Caelestia swirl logo toggling Launcher */}
      <button
        type="button"
        className="bar-logo-btn"
        data-testid="bar-logo-btn"
        aria-label="Toggle Launcher"
        title="App Launcher (Alt+Space)"
        onClick={() => toggleDrawer('launcher')}
      >
        <span className="bar-logo-mask" aria-hidden="true" />
      </button>

      {/* Workspaces Pill */}
      <div
        className={`bar-workspaces-pill${activeSpecial ? ' is-special' : ''}`}
        data-testid="bar-workspaces"
        data-active-workspace={activeWorkspace}
        data-active-special={activeSpecial ?? ''}
        onWheel={handleWorkspacesWheel}
      >
        {/* Normal 1-5 / 6-10 Workspace Track */}
        <div
          className={`bar-ws-normal-view${activeSpecial ? ' is-dimmed' : ''}`}
          style={{ height: `${TRACK_HEIGHT}px` }}
        >
          {/* Occupied contiguous background pills */}
          <div className="bar-ws-occupied-bg" aria-hidden="true">
            {occupiedRuns.map((run) => {
              const top = run.startIdx * SLOT_PITCH;
              const height = (run.endIdx - run.startIdx) * SLOT_PITCH + SLOT_SIZE;
              return (
                <div
                  key={`${run.startIdx}-${run.endIdx}`}
                  className="bar-ws-occupied-run"
                  style={{ top: `${top}px`, height: `${height}px` }}
                />
              );
            })}
          </div>

          {/* Dual-speed trailing Active Indicator pill */}
          <div
            className={`bar-ws-active-indicator trail-${trailDir}`}
            data-testid="ws-active-indicator"
            style={{
              top: `${indicatorTop}px`,
              bottom: `${indicatorBottom}px`,
            }}
            aria-hidden="true"
          />

          {/* 5 Workspace Slots */}
          <div className="bar-ws-slots">
            {slots.map(({ ws }) => {
              const isFocused = ws === activeWorkspace;
              const isOccupied = Boolean(occupiedMap[ws]);

              const shape: MaterialShapeName = isFocused
                ? activeShape
                : isOccupied
                  ? 'Square'
                  : 'Circle';

              const scale = isFocused ? 2 / 3 : isOccupied ? 1 / 3 : 1 / 4;
              const color = isFocused
                ? 'var(--m3-on-primary)'
                : isOccupied
                  ? 'var(--m3-on-surface)'
                  : 'var(--m3-outline-variant)';

              return (
                <button
                  key={ws}
                  type="button"
                  className={`bar-ws-slot${isFocused ? ' is-focused' : ''}${isOccupied ? ' is-occupied' : ''}`}
                  data-testid={`workspace-slot-${ws}`}
                  data-occupied={String(isOccupied)}
                  aria-label={`Workspace ${ws}`}
                  aria-current={isFocused ? 'page' : undefined}
                  onClick={() => {
                    if (activeWorkspace !== ws) {
                      setWorkspace(ws);
                    } else {
                      toggleSpecialWorkspace('special:special');
                    }
                  }}
                >
                  <MaterialShape
                    shape={shape}
                    size={SLOT_SIZE}
                    scale={scale}
                    color={color}
                  />
                </button>
              );
            })}
          </div>
        </div>

        {/* Special Workspaces Morph View */}
        {activeSpecial && (
          <div className="bar-ws-special-view" data-testid="bar-special-workspaces">
            {specialEntries.map((spec) => {
              const meta = SPECIAL_WORKSPACE_ICONS[spec] ?? {
                icon: 'workspaces',
                label: spec,
              };
              const isActive = activeSpecial === spec;
              return (
                <button
                  key={spec}
                  type="button"
                  className={`bar-special-slot${isActive ? ' is-active' : ''}`}
                  data-testid={`special-slot-${spec}`}
                  title={meta.label}
                  aria-label={meta.label}
                  onClick={() => toggleSpecialWorkspace(spec)}
                >
                  <span className="material-icon filled">{meta.icon}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Middle Spacer + ActiveWindow */}
      <div className="bar-spacer" />

      <button
        type="button"
        className={`bar-active-window${activePopout === 'activewindow' ? ' is-open' : ''}`}
        data-testid="bar-active-window"
        aria-label={`Active window: ${activeWinTitle}`}
        onMouseEnter={(e) => openPopoutForElement('activewindow', e.currentTarget)}
        onMouseLeave={() => schedulePopoutClose()}
        onClick={(e) => togglePopoutForElement('activewindow', e.currentTarget)}
      >
        <span className="material-icon bar-aw-icon">{activeWinIcon}</span>
        <span className="bar-aw-title">{activeWinTitle}</span>
      </button>

      <div className="bar-spacer" />

      {/* Bottom: Tray -> Clock -> StatusIcons -> Power */}
      <div className="bar-bottom-stack">
        {/* Collapsible Tray Indicator */}
        <div
          className={`bar-tray${trayExpanded ? ' is-expanded' : ''}`}
          data-testid="bar-tray"
        >
          {trayExpanded && (
            <div className="bar-tray-items" data-testid="bar-tray-items">
              {TRAY_SERVICES.map((svc) => (
                <span
                  key={svc.id}
                  className="bar-tray-item material-icon"
                  title={svc.label}
                >
                  {svc.icon}
                </span>
              ))}
            </div>
          )}
          <button
            type="button"
            className="bar-tray-toggle"
            data-testid="bar-tray-toggle"
            aria-label={trayExpanded ? 'Collapse system tray' : 'Expand system tray'}
            aria-expanded={trayExpanded}
            onClick={() => setTrayExpanded((v) => !v)}
          >
            <span className="material-icon">expand_less</span>
          </button>
        </div>

        {/* Stacked Clock */}
        <button
          type="button"
          className="bar-clock"
          data-testid="bar-clock"
          aria-label={`Time ${clock.hh}:${clock.mm}, open dashboard`}
          title="Open Dashboard (Alt+D)"
          onClick={() => toggleDrawer('dashboard')}
        >
          <span className="material-icon bar-clock-icon">calendar_month</span>
          <span className="bar-clock-hh">{clock.hh}</span>
          <span className="bar-clock-mm">{clock.mm}</span>
        </button>

        {/* StatusIcons Pill */}
        <div
          ref={statusPillRef}
          className="bar-status-pill"
          data-testid="bar-status-icons"
          onWheel={handleStatusPillWheel}
        >
          <button
            type="button"
            className={`bar-status-btn${activePopout === 'network' ? ' is-open' : ''}`}
            data-testid="status-icon-network"
            aria-label="Network status"
            onMouseEnter={(e) => openPopoutForElement('network', e.currentTarget)}
            onMouseLeave={() => schedulePopoutClose()}
            onClick={(e) => togglePopoutForElement('network', e.currentTarget)}
          >
            <span className="material-icon">{networkIcon}</span>
          </button>

          <button
            type="button"
            className={`bar-status-btn${activePopout === 'bluetooth' ? ' is-open' : ''}`}
            data-testid="status-icon-bluetooth"
            aria-label="Bluetooth status"
            onMouseEnter={(e) => openPopoutForElement('bluetooth', e.currentTarget)}
            onMouseLeave={() => schedulePopoutClose()}
            onClick={(e) => togglePopoutForElement('bluetooth', e.currentTarget)}
          >
            <span className="material-icon">{bluetoothIcon}</span>
          </button>

          <button
            type="button"
            className={`bar-status-btn${activePopout === 'battery' ? ' is-open' : ''}`}
            data-testid="status-icon-battery"
            aria-label="Battery & power profile"
            onMouseEnter={(e) => openPopoutForElement('battery', e.currentTarget)}
            onMouseLeave={() => schedulePopoutClose()}
            onClick={(e) => togglePopoutForElement('battery', e.currentTarget)}
          >
            <span className="material-icon filled">{batteryIcon}</span>
          </button>

          <button
            type="button"
            className={`bar-status-btn${activePopout === 'audio' ? ' is-open' : ''}`}
            data-testid="status-icon-audio"
            aria-label="Audio & microphone volume"
            onMouseEnter={(e) => openPopoutForElement('audio', e.currentTarget)}
            onMouseLeave={() => schedulePopoutClose()}
            onClick={(e) => togglePopoutForElement('audio', e.currentTarget)}
          >
            <span className="material-icon filled">{volumeIcon}</span>
          </button>
        </div>

        {/* Red Power Button */}
        <button
          type="button"
          className="bar-power-btn"
          data-testid="bar-power-btn"
          aria-label="Power & Session Menu"
          title="Session Menu"
          onClick={() => toggleDrawer('session')}
        >
          <span className="material-icon">power_settings_new</span>
        </button>
      </div>
    </aside>
  );
};

export default LeftBar;
