import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AppWindowProps, WindowState } from '@/core/contracts';
import { useDesktopStore } from '@/core/services/desktopStore';
import { useWmStore } from '@/core/wm/store';
import './btop.css';

interface SimDaemon {
  pid: number;
  name: string;
  user: string;
  baseCpu: number;
  memMiB: number;
  isWindow: false;
}

interface ProcEntry {
  pid: number;
  name: string;
  user: string;
  cpu: number;
  memMiB: number;
  workspaceLabel?: string;
  isWindow: boolean;
}

type SortKey = 'cpu' | 'mem' | 'pid';

const SIM_DAEMONS: SimDaemon[] = [
  { pid: 912, name: 'Hyprland', user: 'himanshu', baseCpu: 3.4, memMiB: 214, isWindow: false },
  { pid: 1048, name: 'quickshell', user: 'himanshu', baseCpu: 2.1, memMiB: 168, isWindow: false },
  { pid: 1340, name: 'mpvpaper', user: 'himanshu', baseCpu: 1.8, memMiB: 142, isWindow: false },
  { pid: 1184, name: 'pipewire', user: 'himanshu', baseCpu: 0.7, memMiB: 38, isWindow: false },
  { pid: 1201, name: 'wireplumber', user: 'himanshu', baseCpu: 0.3, memMiB: 24, isWindow: false },
  { pid: 742, name: 'NetworkManager', user: 'root', baseCpu: 0.2, memMiB: 19, isWindow: false },
  { pid: 1880, name: 'fish', user: 'himanshu', baseCpu: 0.1, memMiB: 14, isWindow: false },
  { pid: 1, name: 'systemd', user: 'root', baseCpu: 0.1, memMiB: 16, isWindow: false },
];

const APP_RAM_ESTIMATE: Record<string, number> = {
  projects: 420,
  codium: 310,
  thunar: 118,
  kitty: 84,
  btop: 62,
  qalculate: 54,
  music: 148,
  nexus: 192,
  shortcuts: 46,
};

// Unicode Braille 2x4 dot bit offsets
const BRAILLE_LEFT = [0x01, 0x02, 0x04, 0x40];
const BRAILLE_RIGHT = [0x08, 0x10, 0x20, 0x80];

function renderBrailleRows(samples: number[], rows: number): string[] {
  const cols = Math.floor(samples.length / 2);
  const totalLevels = rows * 4;
  const out: string[] = [];

  for (let r = 0; r < rows; r++) {
    let line = '';
    const rowTopLevel = (rows - r) * 4;
    const rowBottomLevel = rowTopLevel - 4;
    for (let c = 0; c < cols; c++) {
      const sL = Math.round((samples[c * 2] / 100) * totalLevels);
      const sR = Math.round((samples[c * 2 + 1] / 100) * totalLevels);
      let mask = 0;
      for (let d = 0; d < 4; d++) {
        // d = 0 is top dot in row (rowTopLevel), d = 3 is bottom dot (rowBottomLevel + 1)
        const threshold = rowTopLevel - d;
        if (sL >= threshold && sL > rowBottomLevel) mask |= BRAILLE_LEFT[d];
        if (sR >= threshold && sR > rowBottomLevel) mask |= BRAILLE_RIGHT[d];
      }
      line += String.fromCharCode(0x2800 + mask);
    }
    out.push(line);
  }
  return out;
}

function getTempColor(pct: number): string {
  if (pct >= 78) return 'var(--m3-error, #fa746f)';
  if (pct >= 52) return 'var(--term-13, #cec06b)';
  if (pct >= 28) return 'var(--term-6, #88d9bd)';
  return 'var(--term-2, #69e1ae)';
}

function formatWorkspaceShort(ws: WindowState['workspace']): string {
  if (typeof ws === 'number') return `ws:${ws}`;
  return ws.replace('special:', 'sp:');
}

const BtopApp: React.FC<AppWindowProps> = () => {
  const windows = useWmStore((s) => s.windows);
  const closeWindowByPid = useWmStore((s) => s.closeWindowByPid);
  const reducedMotion = useDesktopStore((s) => s.shell.reducedMotion);
  const lowPerf = useDesktopStore((s) => s.shell.lowPerformanceMode);

  const [cpuHistory, setCpuHistory] = useState<number[]>(() =>
    Array.from({ length: 64 }, (_, i) => 14 + Math.round(Math.sin(i * 0.35) * 6 + Math.random() * 5)),
  );
  const [coreLoads, setCoreLoads] = useState<number[]>(() =>
    Array.from({ length: 16 }, (_, i) => Math.round(8 + ((i * 7) % 22))),
  );
  const [netDownHistory, setNetDownHistory] = useState<number[]>(() =>
    Array.from({ length: 48 }, () => Math.round(12 + Math.random() * 24)),
  );
  const [netRates, setNetRates] = useState({ downKBs: 184.2, upKBs: 32.6, totalDownMiB: 412.8, totalUpMiB: 68.4 });
  const [tick, setTick] = useState(0);

  const [filterText, setFilterText] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('cpu');
  const [sortAsc, setSortAsc] = useState(false);
  const [selectedPid, setSelectedPid] = useState<number | null>(null);

  const filterRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const intervalMs = reducedMotion || lowPerf ? 2400 : 1100;
    const id = window.setInterval(() => {
      setTick((t) => t + 1);
      setCoreLoads((prev) =>
        prev.map((val, idx) => {
          const drift = (Math.random() - 0.48) * 14 + Math.sin(Date.now() / 1800 + idx) * 4;
          return Math.max(2, Math.min(96, Math.round(val * 0.65 + (14 + drift) * 0.35)));
        }),
      );
      const down = Number((60 + Math.random() * 340).toFixed(1));
      const up = Number((12 + Math.random() * 58).toFixed(1));
      setNetRates((prev) => ({
        downKBs: down,
        upKBs: up,
        totalDownMiB: Number((prev.totalDownMiB + down / 1024).toFixed(1)),
        totalUpMiB: Number((prev.totalUpMiB + up / 1024).toFixed(1)),
      }));
      setNetDownHistory((prev) => [...prev.slice(1), Math.min(100, Math.round((down / 500) * 100))]);
    }, intervalMs);

    return () => window.clearInterval(id);
  }, [reducedMotion, lowPerf]);

  const totalCpuPct = useMemo(
    () => Math.round(coreLoads.reduce((sum, v) => sum + v, 0) / coreLoads.length),
    [coreLoads],
  );

  useEffect(() => {
    setCpuHistory((prev) => [...prev.slice(1), totalCpuPct]);
  }, [totalCpuPct]);

  const processes = useMemo<ProcEntry[]>(() => {
    const windowProcs: ProcEntry[] = Object.values(windows).map((w, idx) => {
      const jitter = ((tick + idx) % 5) * 0.2;
      const baseCpu = w.appId === 'projects' ? 2.4 : w.appId === 'btop' ? 1.5 : 0.9;
      return {
        pid: w.pid,
        name: w.wmClass,
        user: 'himanshu',
        cpu: Number((baseCpu + jitter).toFixed(1)),
        memMiB: APP_RAM_ESTIMATE[w.appId] ?? 96,
        workspaceLabel: formatWorkspaceShort(w.workspace),
        isWindow: true,
      };
    });

    const simProcs: ProcEntry[] = SIM_DAEMONS.map((d, idx) => ({
      pid: d.pid,
      name: d.name,
      user: d.user,
      cpu: Number(Math.max(0.1, d.baseCpu + (((tick + idx) % 4) - 1) * 0.1).toFixed(1)),
      memMiB: d.memMiB,
      isWindow: false,
    }));

    const q = filterText.trim().toLowerCase();
    const combined = [...windowProcs, ...simProcs].filter((p) => {
      if (!q) return true;
      return p.name.toLowerCase().includes(q) || String(p.pid).includes(q);
    });

    combined.sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'cpu') cmp = a.cpu - b.cpu;
      else if (sortKey === 'mem') cmp = a.memMiB - b.memMiB;
      else cmp = a.pid - b.pid;
      return sortAsc ? cmp : -cmp;
    });

    return combined;
  }, [windows, tick, filterText, sortKey, sortAsc]);

  // Keep selection valid
  useEffect(() => {
    if (selectedPid === null && processes.length > 0) {
      setSelectedPid(processes[0].pid);
    } else if (selectedPid !== null && !processes.some((p) => p.pid === selectedPid)) {
      setSelectedPid(processes[0]?.pid ?? null);
    }
  }, [processes, selectedPid]);

  const selectedProc = useMemo(
    () => processes.find((p) => p.pid === selectedPid) ?? null,
    [processes, selectedPid],
  );

  const killSelected = useCallback(() => {
    if (!selectedProc) return;
    if (selectedProc.isWindow) {
      const ok = closeWindowByPid(selectedProc.pid);
      if (ok) {
        useDesktopStore.getState().pushToast({
          title: 'Process Terminated (SIGKILL)',
          message: `Closed ${selectedProc.name} (PID ${selectedProc.pid})`,
          icon: 'dangerous',
          severity: 'warning',
          durationMs: 3200,
        });
      }
    } else {
      useDesktopStore.getState().pushToast({
        title: 'Protected System Process',
        message: `${selectedProc.name} (PID ${selectedProc.pid}) is a core CachyOS session daemon`,
        icon: 'shield',
        severity: 'info',
        durationMs: 2800,
      });
    }
  }, [closeWindowByPid, selectedProc]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      const inInput = document.activeElement?.tagName === 'INPUT';
      if (inInput) {
        if (e.key === 'Escape') {
          (document.activeElement as HTMLInputElement).blur();
        }
        return;
      }
      if (e.key === '/') {
        e.preventDefault();
        filterRef.current?.focus();
      } else if (e.key.toLowerCase() === 'k') {
        e.preventDefault();
        killSelected();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        const idx = processes.findIndex((p) => p.pid === selectedPid);
        if (idx < processes.length - 1) setSelectedPid(processes[idx + 1].pid);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const idx = processes.findIndex((p) => p.pid === selectedPid);
        if (idx > 0) setSelectedPid(processes[idx - 1].pid);
      }
    },
    [killSelected, processes, selectedPid],
  );

  const totalRamGiB = 32.0;
  const usedRamMiB = useMemo(() => {
    const procSum = processes.reduce((s, p) => s + p.memMiB, 0);
    return 4820 + procSum;
  }, [processes]);
  const usedRamGiB = Number((usedRamMiB / 1024).toFixed(2));
  const cachedRamGiB = 4.62;
  const availRamGiB = Number((totalRamGiB - usedRamGiB).toFixed(2));
  const ramPct = Math.min(98, Math.round((usedRamGiB / totalRamGiB) * 100));

  const cpuBrailleLines = useMemo(() => renderBrailleRows(cpuHistory, 5), [cpuHistory]);
  const netBrailleLines = useMemo(() => renderBrailleRows(netDownHistory, 3), [netDownHistory]);

  const pkgTemp = Math.round(44 + totalCpuPct * 0.36);

  return (
    <div
      className="btop-root"
      data-testid="btop-app"
      tabIndex={0}
      onKeyDown={handleKeyDown}
    >
      {/* Top TUI Status Strip */}
      <div className="btop-topbar">
        <div className="btop-brand">
          <span className="btop-brand-title">btop++ 1.4.0</span>
          <span>himanshu@OMEN</span>
          <span className="btop-kernel-pill">7.3.5-2-cachyos</span>
        </div>
        <div>
          <span>up 03:42:18 · load avg: {(totalCpuPct / 28).toFixed(2)} {(totalCpuPct / 34).toFixed(2)} 0.64</span>
        </div>
      </div>

      <div className="btop-grid">
        {/* CPU Box */}
        <section className="btop-box cpu" data-testid="btop-cpu-box">
          <div className="btop-box-title">
            <span>cpu</span>
            <span className="sub">AMD Ryzen 7 7840HS · {totalCpuPct}%</span>
          </div>
          <div className="btop-box-right-label">Tctl {pkgTemp}°C</div>

          <div className="btop-cpu-body">
            <div className="btop-braille-graph" aria-label="CPU usage braille graph">
              {cpuBrailleLines.map((line, idx) => (
                <div
                  key={idx}
                  className="btop-braille-row"
                  style={{
                    color:
                      idx === 0
                        ? 'var(--m3-error, #fa746f)'
                        : idx <= 1
                          ? 'var(--term-13, #cec06b)'
                          : 'var(--term-2, #69e1ae)',
                  }}
                >
                  {line}
                </div>
              ))}
            </div>

            <div className="btop-cores-grid">
              {coreLoads.map((load, i) => (
                <div key={i} className="btop-core-row">
                  <span className="btop-core-label">C{i}</span>
                  <div className="btop-bar-track">
                    <div
                      className="btop-bar-fill"
                      style={{ width: `${load}%`, backgroundColor: getTempColor(load) }}
                    />
                  </div>
                  <span className="btop-core-pct" style={{ color: getTempColor(load) }}>
                    {load}%
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Left Column: Mem + Net */}
        <div className="btop-left-stack">
          <section className="btop-box mem" data-testid="btop-mem-box">
            <div className="btop-box-title">
              <span>mem</span>
              <span className="sub">{totalRamGiB.toFixed(1)} GiB</span>
            </div>
            <div className="btop-mem-rows">
              <div className="btop-mem-item">
                <div className="btop-mem-head">
                  <span>Used</span>
                  <span>
                    {usedRamGiB.toFixed(2)} GiB ({ramPct}%)
                  </span>
                </div>
                <div className="btop-bar-track" style={{ height: 9 }}>
                  <div
                    className="btop-bar-fill"
                    style={{ width: `${ramPct}%`, backgroundColor: 'var(--term-6, #88d9bd)' }}
                  />
                </div>
              </div>

              <div className="btop-mem-item">
                <div className="btop-mem-head">
                  <span>Swap (zram)</span>
                  <span>0.42 / 8.00 GiB (5%)</span>
                </div>
                <div className="btop-bar-track" style={{ height: 7 }}>
                  <div
                    className="btop-bar-fill"
                    style={{ width: '5%', backgroundColor: 'var(--m3-tertiary, #b6ebfc)' }}
                  />
                </div>
              </div>

              <div className="btop-mem-stats">
                <span>Available: {availRamGiB.toFixed(2)} GiB</span>
                <span>Cached: {cachedRamGiB.toFixed(2)} GiB</span>
              </div>
            </div>
          </section>

          <section className="btop-box net" data-testid="btop-net-box">
            <div className="btop-box-title">
              <span>net</span>
              <span className="sub">wlan0</span>
            </div>
            <div className="btop-net-stats">
              <span style={{ color: 'var(--term-2, #69e1ae)' }}>
                ▼ {netRates.downKBs.toFixed(1)} KB/s ({netRates.totalDownMiB.toFixed(1)} MiB)
              </span>
              <span style={{ color: 'var(--m3-tertiary, #b6ebfc)' }}>
                ▲ {netRates.upKBs.toFixed(1)} KB/s ({netRates.totalUpMiB.toFixed(1)} MiB)
              </span>
            </div>
            <div className="btop-braille-graph">
              {netBrailleLines.map((line, idx) => (
                <div
                  key={idx}
                  className="btop-braille-row"
                  style={{ color: idx === 0 ? 'var(--m3-tertiary, #b6ebfc)' : 'var(--term-2, #69e1ae)' }}
                >
                  {line}
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Right Column: Live Proc Box */}
        <section className="btop-box btop-proc-box" data-testid="btop-proc-box">
          <div className="btop-box-title">
            <span>proc</span>
            <span className="sub">{processes.length} tasks</span>
          </div>

          <div className="btop-proc-controls">
            <div className="btop-filter-box">
              <span style={{ color: 'var(--m3-primary)' }}>/</span>
              <input
                ref={filterRef}
                type="text"
                data-testid="btop-filter-input"
                placeholder="filter proc..."
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
              />
            </div>

            {(['cpu', 'mem', 'pid'] as const).map((key) => (
              <button
                key={key}
                type="button"
                className={`btop-tui-btn ${sortKey === key ? 'active' : ''}`}
                data-testid={`btop-sort-${key}`}
                onClick={() => {
                  if (sortKey === key) setSortAsc((v) => !v);
                  else {
                    setSortKey(key);
                    setSortAsc(key === 'pid');
                  }
                }}
              >
                {key}
                {sortKey === key ? (sortAsc ? '↑' : '↓') : ''}
              </button>
            ))}

            <button
              type="button"
              className="btop-tui-btn kill"
              data-testid="btop-kill-btn"
              disabled={!selectedProc}
              title="Send SIGKILL to selected process (k)"
              onClick={killSelected}
            >
              Kill (k)
            </button>
          </div>

          <div className="btop-proc-table-wrap">
            <div className="btop-proc-header">
              <span>PID</span>
              <span>Program</span>
              <span>User</span>
              <span className="btop-num">Mem</span>
              <span className="btop-num">CPU%</span>
            </div>
            {processes.map((proc) => {
              const selected = proc.pid === selectedPid;
              return (
                <button
                  key={`${proc.pid}-${proc.name}`}
                  type="button"
                  className={`btop-proc-row ${selected ? 'selected' : ''}`}
                  data-testid={`btop-proc-${proc.pid}`}
                  data-pid={proc.pid}
                  data-window={String(proc.isWindow)}
                  onClick={() => setSelectedPid(proc.pid)}
                >
                  <span style={{ color: proc.isWindow ? 'var(--m3-primary)' : 'inherit' }}>
                    {proc.pid}
                  </span>
                  <span className="btop-proc-name-cell">
                    <span className="btop-proc-cmd">{proc.name}</span>
                    {proc.workspaceLabel && (
                      <span className="btop-ws-badge">{proc.workspaceLabel}</span>
                    )}
                  </span>
                  <span style={{ color: 'var(--m3-on-surface-variant)' }}>{proc.user}</span>
                  <span className="btop-num">{proc.memMiB}M</span>
                  <span className="btop-num" style={{ color: getTempColor(proc.cpu * 8) }}>
                    {proc.cpu.toFixed(1)}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      </div>

      <div className="btop-footer-hint">
        <span>↑/↓ select · / filter · k SIGKILL live Hyprland window</span>
        <span>
          {selectedProc
            ? `Selected: ${selectedProc.name} (PID ${selectedProc.pid})${selectedProc.isWindow ? ' [Hyprland]' : ''}`
            : 'No selection'}
        </span>
      </div>
    </div>
  );
};

export default BtopApp;
