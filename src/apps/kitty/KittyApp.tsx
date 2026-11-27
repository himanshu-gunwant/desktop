import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FitAddon } from '@xterm/addon-fit';
import { WebLinksAddon } from '@xterm/addon-web-links';
import { Terminal, type ITheme } from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';
import type { AppWindowProps, M3SchemeColours } from '@/core/contracts';
import { useDesktopStore } from '@/core/services/desktopStore';
import { buildFastfetchBoxLines, type ShellOverlayKind } from '@/core/shell/commands';
import { ShellSession } from '@/core/shell/interpreter';
import { HIMANSHU_ASCII_BANNER } from '@/core/vfs/seedManifest';
import { vfsExists, vfsReadText } from '@/core/vfs/vfs';
import { useWmStore } from '@/core/wm/store';
import './kitty.css';

interface SpriteAnchor {
  id: string;
  src: string;
  baseRow: number;
  col: number;
  widthCols: number;
  heightRows: number;
}

interface PositionedSprite extends SpriteAnchor {
  topPx: number;
  leftPx: number;
  widthPx: number;
  heightPx: number;
  visible: boolean;
}

const POKEDEX_ENTRIES = [
  { id: 'tentacruel', name: 'Tentacruel', dex: '#073 · Hoenn Surf', type: 'Water / Poison', src: '/assets/sprites/tentacruel.webp' },
  { id: 'bulbasaur', name: 'Bulbasaur', dex: '#001 · Seed Pokémon', type: 'Grass / Poison', src: '/assets/sprites/bulbasaur.webp' },
  { id: 'charizard', name: 'Charizard', dex: '#006 · Flame Pokémon', type: 'Fire / Flying', src: '/assets/sprites/charizard.webp' },
  { id: 'rapidash', name: 'Rapidash', dex: '#078 · Fire Horse', type: 'Fire', src: '/assets/sprites/rapidash.webp' },
  { id: 'mega-greninja', name: 'Ash-Greninja', dex: '#658 · Ninja Pokémon', type: 'Water / Dark', src: '/assets/sprites/mega-greninja.webp' },
  { id: 'mega-chesnaught', name: 'Mega Chesnaught', dex: '#652 · Spiny Armor', type: 'Grass / Fighting', src: '/assets/sprites/mega-chesnaught.webp' },
  { id: 'mega-drampa', name: 'Mega Drampa', dex: '#780 · Placid Pokémon', type: 'Normal / Dragon', src: '/assets/sprites/mega-drampa.webp' },
  { id: 'mega-golisopod', name: 'Mega Golisopod', dex: '#768 · Hard Scale', type: 'Bug / Water', src: '/assets/sprites/mega-golisopod.webp' },
  { id: 'iron-crown', name: 'Iron Crown', dex: '#1023 · Paradox', type: 'Steel / Psychic', src: '/assets/sprites/iron-crown.webp' },
  { id: 'kitty-featured', name: 'Hoenn Featured', dex: 'CachyOS Mascot', type: 'Pixel Sprite', src: '/assets/sprites/kitty-featured.webp' },
];

function hex(c: string | undefined, fallback: string): string {
  const clean = (c ?? fallback).replace(/^#/, '');
  return `#${clean}`;
}

function buildXtermTheme(colours: M3SchemeColours): ITheme {
  return {
    background: 'rgba(0, 0, 0, 0)',
    foreground: hex(colours.term7, 'cedcd0'),
    cursor: hex(colours.primary, '9dd1c2'),
    cursorAccent: hex(colours.surface, '0a0f0e'),
    selectionBackground: `${hex(colours.primary, '9dd1c2')}44`,
    black: hex(colours.term0, '343434'),
    red: hex(colours.term1, '769e00'),
    green: hex(colours.term2, '69e1ae'),
    yellow: hex(colours.term3, '92fbbc'),
    blue: hex(colours.term4, '77b6aa'),
    magenta: hex(colours.term5, '7aaee9'),
    cyan: hex(colours.term6, '88d9bd'),
    white: hex(colours.term7, 'cedcd0'),
    brightBlack: hex(colours.term8, '9ba59c'),
    brightRed: hex(colours.term9, '85b900'),
    brightGreen: hex(colours.term10, '60f7bb'),
    brightYellow: hex(colours.term11, 'd1ffdf'),
    brightBlue: hex(colours.term12, 'a5c8bd'),
    brightMagenta: hex(colours.term13, 'cec06b'),
    brightCyan: hex(colours.term14, '92edcc'),
    brightWhite: hex(colours.term15, 'ffffff'),
  };
}

function hexToAnsiFg(hexColor: string): string {
  const clean = hexColor.replace(/^#/, '');
  const r = Number.parseInt(clean.slice(0, 2), 16) || 146;
  const g = Number.parseInt(clean.slice(2, 4), 16) || 237;
  const b = Number.parseInt(clean.slice(4, 6), 16) || 204;
  return `\x1b[38;2;${r};${g};${b}m`;
}

function formatCompactDir(cwd: string): string {
  if (cwd === '/home/himanshu') return '⌂';
  if (cwd.startsWith('/home/himanshu/')) {
    const parts = cwd.slice('/home/himanshu/'.length).split('/').filter(Boolean);
    if (parts.length <= 2) return `⌂/${parts.join('/')}`;
    return `⌂/…/${parts.slice(-2).join('/')}`;
  }
  return cwd;
}

function formatPromptTime(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function formatDurationSec(ms: number): string {
  if (ms < 1000) return '0s';
  return `${Math.round(ms / 1000)}s`;
}

function parseNeoPalette(): string[] {
  const fallback = ['#1f2926', '#4d6760', '#9bcfc0', '#c8e6dc', '#ffffff'];
  try {
    if (!vfsExists('/home/himanshu/.config/neo_emerald.txt')) return fallback;
    const raw = vfsReadText('/home/himanshu/.config/neo_emerald.txt');
    const stops: string[] = [];
    for (const line of raw.split('\n')) {
      const m = line.trim().match(/^\d+,(\d+),(\d+),(\d+)$/);
      if (m) {
        const r = Math.min(255, Math.round((Number(m[1]) / 1000) * 255));
        const g = Math.min(255, Math.round((Number(m[2]) / 1000) * 255));
        const b = Math.min(255, Math.round((Number(m[3]) / 1000) * 255));
        stops.push(`rgb(${r}, ${g}, ${b})`);
      }
    }
    return stops.length >= 2 ? stops : fallback;
  } catch {
    return fallback;
  }
}

function parseCavaGradient(): string[] {
  const fallback = ['#94f2d1', '#a1eedc', '#95eadd', '#72d8cf', '#56cecd', '#84dbdd', '#5bd0df', '#c6c177'];
  try {
    if (!vfsExists('/home/himanshu/.config/cava/config')) return fallback;
    const raw = vfsReadText('/home/himanshu/.config/cava/config');
    const matches = Array.from(raw.matchAll(/gradient_color_\d+\s*=\s*['"](#[0-9a-fA-F]{6})['"]/g)).map(
      (m) => m[1],
    );
    return matches.length >= 2 ? matches : fallback;
  } catch {
    return fallback;
  }
}

function normalizeTerminalOutput(text: string): string {
  return text.replace(/\r?\n/g, '\r\n');
}

/* ---------------- Interactive Easter Egg Overlays ---------------- */

const NeoMatrixOverlay: React.FC<{ onExit: () => void }> = ({ onExit }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const reducedMotion = useDesktopStore((s) => s.shell.reducedMotion);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const palette = parseNeoPalette();
    const glyphs = 'ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎﾏﾐﾑﾒﾓﾔﾕﾖﾗﾘﾙﾚﾛﾜﾝ0123456789ABCDEF';
    const fontSize = 15;
    let drops: number[] = [];
    let rafId = 0;

    const resize = () => {
      canvas.width = canvas.clientWidth || 640;
      canvas.height = canvas.clientHeight || 400;
      const cols = Math.max(10, Math.floor(canvas.width / fontSize));
      drops = Array.from({ length: cols }, () => Math.floor(Math.random() * 24));
    };
    resize();

    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    let lastTick = 0;
    const drawFrame = (ts: number) => {
      if (reducedMotion && lastTick !== 0) return;
      if (ts - lastTick >= 55) {
        lastTick = ts;
        ctx.fillStyle = 'rgba(8, 12, 11, 0.16)';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.font = `${fontSize}px "JetBrainsMono Nerd Font", monospace`;

        for (let i = 0; i < drops.length; i++) {
          const ch = glyphs[Math.floor(Math.random() * glyphs.length)];
          const y = drops[i] * fontSize;
          const colorIdx = Math.min(palette.length - 1, Math.floor(Math.random() * palette.length));
          ctx.fillStyle = palette[colorIdx];
          ctx.fillText(ch, i * fontSize, y);

          if (y > canvas.height && Math.random() > 0.965) {
            drops[i] = 0;
          } else {
            drops[i]++;
          }
        }
      }
      if (!reducedMotion) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    if (reducedMotion) {
      for (let pass = 0; pass < 16; pass++) drawFrame(pass * 60);
    } else {
      rafId = requestAnimationFrame(drawFrame);
    }

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [reducedMotion]);

  return (
    <div data-testid="kitty-overlay-neo" className="kitty-overlay" tabIndex={-1}>
      <canvas ref={canvasRef} className="kitty-overlay-canvas" />
      <div className="kitty-overlay-hud">
        <span className="kitty-overlay-badge">neo-matrix · ~/.config/neo_emerald.txt</span>
        <button type="button" className="kitty-overlay-close" onClick={onExit}>
          q / Esc to exit
        </button>
      </div>
    </div>
  );
};

const CavaOverlay: React.FC<{ onExit: () => void }> = ({ onExit }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const musicPlaying = useDesktopStore((s) => s.musicPlaying);
  const reducedMotion = useDesktopStore((s) => s.shell.reducedMotion);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const stops = parseCavaGradient();
    const barCount = 48;
    const heights = new Float32Array(barCount);
    const peaks = new Float32Array(barCount);
    let rafId = 0;

    const resize = () => {
      canvas.width = canvas.clientWidth || 640;
      canvas.height = canvas.clientHeight || 400;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const draw = (ts: number) => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      const grad = ctx.createLinearGradient(0, h, 0, 48);
      stops.forEach((col, i) => {
        grad.addColorStop(i / Math.max(1, stops.length - 1), col);
      });

      const gap = 4;
      const barW = Math.max(3, (w - 40 - gap * (barCount - 1)) / barCount);
      const t = ts * 0.004;

      for (let i = 0; i < barCount; i++) {
        const norm = i / barCount;
        const target = musicPlaying
          ? 0.22 +
            0.35 * Math.abs(Math.sin(t * 1.9 + i * 0.28)) +
            0.28 * Math.abs(Math.cos(t * 3.1 - i * 0.17)) +
            0.14 * Math.sin(norm * Math.PI)
          : 0.06 + 0.07 * Math.abs(Math.sin(t * 0.65 + i * 0.22));

        heights[i] += (target - heights[i]) * (reducedMotion ? 1 : 0.22);
        peaks[i] = Math.max(heights[i], peaks[i] - 0.006);

        const barH = Math.max(4, heights[i] * (h - 84));
        const x = 20 + i * (barW + gap);
        const y = h - 20 - barH;

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.roundRect(x, y, barW, barH, Math.min(4, barW / 2));
        ctx.fill();

        const peakY = h - 20 - peaks[i] * (h - 84) - 4;
        ctx.fillStyle = stops[stops.length - 1];
        ctx.fillRect(x, peakY, barW, 2);
      }

      if (!reducedMotion) {
        rafId = requestAnimationFrame(draw);
      }
    };

    if (reducedMotion) {
      draw(1200);
    } else {
      rafId = requestAnimationFrame(draw);
    }

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [musicPlaying, reducedMotion]);

  return (
    <div data-testid="kitty-overlay-cava" className="kitty-overlay" tabIndex={-1}>
      <canvas ref={canvasRef} className="kitty-overlay-canvas" />
      <div className="kitty-overlay-hud">
        <span className="kitty-overlay-badge">
          cava · {musicPlaying ? 'LIVE AUDIO SPECTRUM' : 'IDLE WAVE (start Music for beat)'}
        </span>
        <button type="button" className="kitty-overlay-close" onClick={onExit}>
          q / Esc to exit
        </button>
      </div>
    </div>
  );
};

const PokedexOverlay: React.FC<{ onExit: () => void }> = ({ onExit }) => {
  const [index, setIndex] = useState(0);
  const current = POKEDEX_ENTRIES[index];

  const prev = useCallback(() => {
    setIndex((i) => (i - 1 + POKEDEX_ENTRIES.length) % POKEDEX_ENTRIES.length);
  }, []);

  const next = useCallback(() => {
    setIndex((i) => (i + 1) % POKEDEX_ENTRIES.length);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'h') {
        e.preventDefault();
        prev();
      } else if (e.key === 'ArrowRight' || e.key === 'l' || e.key === ' ') {
        e.preventDefault();
        next();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [prev, next]);

  return (
    <div data-testid="kitty-overlay-pokedex" className="kitty-overlay" tabIndex={-1}>
      <div className="kitty-overlay-hud">
        <span className="kitty-overlay-badge">
          hoenn-dex ({index + 1}/{POKEDEX_ENTRIES.length})
        </span>
        <button type="button" className="kitty-overlay-close" onClick={onExit}>
          q / Esc to exit
        </button>
      </div>
      <div className="kitty-pokedex-body">
        <div className="kitty-pokedex-card">
          <img src={current.src} alt={current.name} className="kitty-pokedex-sprite" />
          <div className="kitty-pokedex-title">{current.name}</div>
          <div className="kitty-pokedex-meta">
            {current.dex} · {current.type}
          </div>
          <div className="kitty-pokedex-controls">
            <button type="button" className="kitty-btn" onClick={prev}>
              ← Prev
            </button>
            <button type="button" className="kitty-btn" onClick={next}>
              Next →
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

const KurukuruOverlay: React.FC<{ onExit: () => void }> = ({ onExit }) => {
  const [spins, setSpins] = useState(1);

  return (
    <div data-testid="kitty-overlay-kurukuru" className="kitty-overlay" tabIndex={-1}>
      <div className="kitty-overlay-hud">
        <span className="kitty-overlay-badge">kuru-kuru · spins: {spins}</span>
        <button type="button" className="kitty-overlay-close" onClick={onExit}>
          q / Esc to exit
        </button>
      </div>
      <div className="kitty-kurukuru-body">
        <img
          src="/assets/kurukuru.webp"
          alt="Kurukuru"
          className="kitty-kurukuru-img"
          onClick={() => setSpins((s) => s + 1)}
        />
        <div className="kitty-pokedex-title">Kuru~ Kuru~!</div>
        <div className="kitty-pokedex-meta">Click sprite to boost spin counter ({spins})</div>
      </div>
    </div>
  );
};

/* ---------------- Main Kitty Terminal App ---------------- */

export const KittyApp: React.FC<AppWindowProps> = ({ windowId, launchArgs }) => {
  const scheme = useDesktopStore((s) => s.scheme);
  const isFocused = useWmStore((s) => s.focusedWindowId === windowId);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const sessionRef = useRef<ShellSession | null>(null);

  const [overlay, setOverlay] = useState<ShellOverlayKind | null>(null);
  const overlayRef = useRef<ShellOverlayKind | null>(null);
  overlayRef.current = overlay;

  const spriteAnchorsRef = useRef<SpriteAnchor[]>([]);
  const [positionedSprites, setPositionedSprites] = useState<PositionedSprite[]>([]);

  // Line editor refs
  const bufferRef = useRef('');
  const cursorRef = useRef(0);
  const historyIdxRef = useRef<number>(-1);
  const draftLineRef = useRef('');
  const busyRef = useRef(true);
  const greetingDoneRef = useRef(false);
  const searchModeRef = useRef<{ active: boolean; query: string; matchIndex: number; matchText: string | null }>({
    active: false,
    query: '',
    matchIndex: -1,
    matchText: null,
  });

  const recomputeSprites = useCallback(() => {
    const term = termRef.current;
    const host = hostRef.current;
    if (!term || !host || spriteAnchorsRef.current.length === 0) {
      setPositionedSprites([]);
      return;
    }

    const screenEl = host.querySelector('.xterm-screen') as HTMLElement | null;
    const cellW = screenEl && term.cols > 0 ? screenEl.clientWidth / term.cols : 8.4;
    const cellH = screenEl && term.rows > 0 ? screenEl.clientHeight / term.rows : 17.5;
    const viewportY = term.buffer.active.viewportY;
    const totalH = host.clientHeight;

    const next: PositionedSprite[] = spriteAnchorsRef.current.map((a) => {
      const relRow = a.baseRow - viewportY;
      const topPx = Math.round(relRow * cellH);
      const leftPx = Math.round(a.col * cellW);
      const heightPx = Math.max(64, Math.round(a.heightRows * cellH));
      const widthPx = Math.min(heightPx, Math.round(a.widthCols * cellW));
      const visible = topPx + heightPx > 0 && topPx < totalH;
      return { ...a, topPx, leftPx, widthPx, heightPx, visible };
    });

    setPositionedSprites(next);
  }, []);

  const drawPrompt = useCallback((clearFirst = true) => {
    const term = termRef.current;
    const session = sessionRef.current;
    if (!term || !session) return;

    const cols = Math.max(24, term.cols);
    const dirLabel = formatCompactDir(session.cwd);
    const timeStr = formatPromptTime();
    const durStr = formatDurationSec(session.lastDurationMs);
    const isErr = session.lastExitCode !== 0;
    const statusSym = isErr ? `○ ${session.lastExitCode}` : '◎';
    const leftVisible = `◄ ${durStr} ${statusSym} `;

    const colours = useDesktopStore.getState().scheme.colours;
    const primaryAnsi = hexToAnsiFg(colours.primary ?? '9dd1c2');
    const yellowAnsi = '\x1b[1;3;93m';
    const errAnsi = '\x1b[3;35m';
    const grayAnsi = '\x1b[90m';
    const reset = '\x1b[0m';

    const leftAnsi =
      `${grayAnsi}◄ \x1b[3m${durStr}${reset} ` +
      `${isErr ? errAnsi : yellowAnsi}${statusSym}${reset} `;

    const rightVisible = `${dirLabel} ${timeStr}`;
    const rightAnsi = `${primaryAnsi}${dirLabel}${reset} ${grayAnsi}${timeStr}${reset}`;

    if (searchModeRef.current.active) {
      const s = searchModeRef.current;
      const label = `(reverse-i-search)\`${s.query}': `;
      const matched = s.matchText ?? '';
      const out = `${clearFirst ? '\r\x1b[2K' : ''}${grayAnsi}${label}${reset}${matched}`;
      term.write(out);
      return;
    }

    const buf = bufferRef.current;
    const cur = Math.min(cursorRef.current, buf.length);

    let seq = clearFirst ? '\r\x1b[2K' : '';
    seq += leftAnsi + buf;

    const totalVisible = leftVisible.length + buf.length;
    if (totalVisible + 2 + rightVisible.length <= cols) {
      const rightCol = cols - rightVisible.length + 1;
      seq += `\x1b[${rightCol}G${rightAnsi}`;
    }

    // Reposition cursor accurately (single-line safe fallback if wrapped)
    if (leftVisible.length + cur < cols) {
      const targetCol = leftVisible.length + cur + 1;
      seq += `\x1b[${targetCol}G`;
    }
    term.write(seq);
  }, []);

  const printFastfetchBlock = useCallback(
    (includeBanner: boolean, onDone?: () => void) => {
      const term = termRef.current;
      const session = sessionRef.current;
      if (!term || !session) return;

      const colours = useDesktopStore.getState().scheme.colours;
      const bannerColor = hexToAnsiFg(colours.term14 ?? colours.primary ?? '92edcc');

      let prefixOut = '';
      if (includeBanner) {
        let banner = HIMANSHU_ASCII_BANNER;
        try {
          if (vfsExists('/home/himanshu/.config/fish/himanshu.txt')) {
            banner = vfsReadText('/home/himanshu/.config/fish/himanshu.txt');
          }
        } catch {
          // Use bundled banner fallback
        }
        const bannerLines = banner.replace(/\r?\n$/, '').split('\n');
        prefixOut += bannerLines.map((line) => `${bannerColor}${line}\x1b[0m\r\n`).join('') + '\r\n';
      }

      const compact = term.cols < 62;
      const indentCols = compact ? 14 : 22;
      const boxLines = buildFastfetchBoxLines(session.startTime, true, compact);
      const pad = ' '.repeat(indentCols);
      const boxOut = boxLines.map((line) => `${pad}${line}\r\n`).join('') + '\r\n';

      const writeBox = () => {
        const startRow = term.buffer.active.baseY + term.buffer.active.cursorY;
        spriteAnchorsRef.current.push({
          id: `sprite-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          src: '/assets/sprites/tentacruel.webp',
          baseRow: startRow + 1,
          col: compact ? 1 : 3,
          widthCols: indentCols - 3,
          heightRows: 8,
        });

        term.write(boxOut, () => {
          recomputeSprites();
          onDone?.();
        });
      };

      if (prefixOut) {
        term.write(prefixOut, writeBox);
      } else {
        writeBox();
      }
    },
    [recomputeSprites],
  );

  const runCommandLine = useCallback(
    async (cmdText: string) => {
      const term = termRef.current;
      const session = sessionRef.current;
      if (!term || !session) return;

      const trimmed = cmdText.trim();
      if (!trimmed) {
        drawPrompt(true);
        return;
      }

      busyRef.current = true;
      useWmStore
        .getState()
        .setWindowTitle(windowId, `kitty — ${trimmed.split(/\s+/)[0]}`);

      try {
        const res = await session.execute(trimmed);
        if (res.stdout) {
          term.write(normalizeTerminalOutput(res.stdout));
        }
        if (res.stderr) {
          term.write(`\x1b[31m${normalizeTerminalOutput(res.stderr)}\x1b[0m`);
        }
      } finally {
        busyRef.current = false;
        useWmStore
          .getState()
          .setWindowTitle(windowId, `kitty — ${formatCompactDir(session.cwd)}`);

        if (!overlayRef.current) {
          drawPrompt(true);
        }
        recomputeSprites();
      }
    },
    [drawPrompt, recomputeSprites, windowId],
  );

  // Sync terminal theme when Caelestia scheme changes
  useEffect(() => {
    if (termRef.current) {
      termRef.current.options.theme = buildXtermTheme(scheme.colours);
    }
  }, [scheme]);

  // Refocus terminal when window becomes focused or overlay closes
  useEffect(() => {
    if (isFocused && !overlay) {
      termRef.current?.focus();
    }
  }, [isFocused, overlay]);

  // Close interactive overlay on q / Esc / Ctrl+C
  useEffect(() => {
    if (!overlay) return;
    const handleOverlayKey = (e: KeyboardEvent) => {
      if (e.key === 'q' || e.key === 'Escape' || (e.ctrlKey && e.key.toLowerCase() === 'c')) {
        e.preventDefault();
        e.stopPropagation();
        setOverlay(null);
        requestAnimationFrame(() => {
          termRef.current?.focus();
          drawPrompt(true);
        });
      }
    };
    window.addEventListener('keydown', handleOverlayKey, true);
    return () => window.removeEventListener('keydown', handleOverlayKey, true);
  }, [overlay, drawPrompt]);

  // Mount xterm.js and shell session
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let disposed = false;
    const initialColours = useDesktopStore.getState().scheme.colours;

    const term = new Terminal({
      allowTransparency: true,
      cursorBlink: true,
      cursorStyle: 'block',
      fontFamily: "'JetBrainsMono Nerd Font', ui-monospace, SFMono-Regular, monospace",
      fontSize: 13.5,
      lineHeight: 1.24,
      scrollback: 2500,
      convertEol: false,
      theme: buildXtermTheme(initialColours),
    });

    const fitAddon = new FitAddon();
    const webLinksAddon = new WebLinksAddon((_event, uri) => {
      window.open(uri, '_blank', 'noopener,noreferrer');
    });
    term.loadAddon(fitAddon);
    term.loadAddon(webLinksAddon);
    term.open(host);

    // Lazy-load WebGL addon cleanly wrapped in try/catch for headless environments
    let webglAddon: { dispose: () => void } | null = null;
    void (async () => {
      try {
        const { WebglAddon } = await import('@xterm/addon-webgl');
        if (disposed) return;
        const addon = new WebglAddon();
        addon.onContextLoss(() => {
          try {
            addon.dispose();
          } catch {
            // ignore
          }
        });
        term.loadAddon(addon);
        webglAddon = addon;
      } catch {
        // Fallback smoothly to DOM/Canvas renderer in headless or non-WebGL browsers
      }
    })();

    try {
      fitAddon.fit();
    } catch {
      // ignore initial fit if container is zero-sized
    }

    const session = new ShellSession({
      windowId,
      initialCwd: launchArgs?.cwd,
      onCwdChange: (nextCwd) => {
        useWmStore.getState().setWindowTitle(windowId, `kitty — ${formatCompactDir(nextCwd)}`);
      },
      onClearScreen: () => {
        spriteAnchorsRef.current = [];
        setPositionedSprites([]);
        term.clear();
      },
      onCloseWindow: () => {
        useWmStore.getState().closeWindow(windowId);
      },
      onOpenOverlay: (kind) => {
        setOverlay(kind);
      },
      onFastfetch: () => {
        printFastfetchBlock(false);
      },
    });

    termRef.current = term;
    fitRef.current = fitAddon;
    sessionRef.current = session;

    useWmStore
      .getState()
      .setWindowTitle(windowId, `kitty — ${formatCompactDir(session.cwd)}`);

    // Print authentic Kitty + Fish + Fastfetch greeting
    busyRef.current = true;
    greetingDoneRef.current = false;
    printFastfetchBlock(true, () => {
      if (disposed) return;
      greetingDoneRef.current = true;
      busyRef.current = false;
      drawPrompt(true);

      if (launchArgs?.cmd) {
        const cmd = launchArgs.cmd;
        bufferRef.current = cmd;
        cursorRef.current = cmd.length;
        drawPrompt(true);
        term.write('\r\n');
        bufferRef.current = '';
        cursorRef.current = 0;
        void runCommandLine(cmd);
      }
    });

    const scrollDisp = term.onScroll(() => recomputeSprites());
    const parseDisp = term.onWriteParsed(() => recomputeSprites());

    const processTerminalInput = (data: string) => {
      if (!greetingDoneRef.current || busyRef.current || overlayRef.current) return;

      // Handle reverse-i-search mode
      if (searchModeRef.current.active) {
        const s = searchModeRef.current;
        if (data === '\r') {
          const accepted = s.matchText ?? '';
          s.active = false;
          bufferRef.current = accepted;
          cursorRef.current = accepted.length;
          drawPrompt(true);
          term.write('\r\n');
          bufferRef.current = '';
          cursorRef.current = 0;
          void runCommandLine(accepted);
          return;
        }
        if (data === '\x03' || data === '\x1b') {
          s.active = false;
          drawPrompt(true);
          return;
        }
        if (data === '\x12') {
          const nextIdx = s.matchIndex > 0 ? s.matchIndex - 1 : session.history.length - 1;
          const found = session.reverseSearch(s.query, nextIdx);
          s.matchIndex = found.index;
          s.matchText = found.match;
          drawPrompt(true);
          return;
        }
        if (data === '\x7f') {
          s.query = s.query.slice(0, -1);
          const found = session.reverseSearch(s.query);
          s.matchIndex = found.index;
          s.matchText = found.match;
          drawPrompt(true);
          return;
        }
        if (data.length >= 1 && data.charCodeAt(0) >= 32) {
          s.query += data;
          const found = session.reverseSearch(s.query);
          s.matchIndex = found.index;
          s.matchText = found.match;
          drawPrompt(true);
          return;
        }
        return;
      }

      // Control characters
      if (data === '\x03') {
        // Ctrl+C
        term.write('^C\r\n');
        bufferRef.current = '';
        cursorRef.current = 0;
        historyIdxRef.current = -1;
        drawPrompt(true);
        return;
      }

      if (data === '\x0c') {
        // Ctrl+L
        spriteAnchorsRef.current = [];
        setPositionedSprites([]);
        term.clear();
        drawPrompt(true);
        return;
      }

      if (data === '\x04') {
        // Ctrl+D
        if (bufferRef.current.length === 0) {
          useWmStore.getState().closeWindow(windowId);
        }
        return;
      }

      if (data === '\x12') {
        // Ctrl+R
        const found = session.reverseSearch('');
        searchModeRef.current = {
          active: true,
          query: '',
          matchIndex: found.index,
          matchText: found.match,
        };
        drawPrompt(true);
        return;
      }

      if (data === '\x01') {
        // Ctrl+A
        cursorRef.current = 0;
        drawPrompt(true);
        return;
      }

      if (data === '\x05') {
        // Ctrl+E
        cursorRef.current = bufferRef.current.length;
        drawPrompt(true);
        return;
      }

      if (data === '\x15') {
        // Ctrl+U
        bufferRef.current = bufferRef.current.slice(cursorRef.current);
        cursorRef.current = 0;
        drawPrompt(true);
        return;
      }

      if (data === '\x0b') {
        // Ctrl+K
        bufferRef.current = bufferRef.current.slice(0, cursorRef.current);
        drawPrompt(true);
        return;
      }

      if (data === '\x17') {
        // Ctrl+W delete previous word
        const before = bufferRef.current.slice(0, cursorRef.current);
        const trimmedBefore = before.replace(/\S+\s*$/, '');
        bufferRef.current = trimmedBefore + bufferRef.current.slice(cursorRef.current);
        cursorRef.current = trimmedBefore.length;
        drawPrompt(true);
        return;
      }

      if (data === '\t') {
        // Tab completion
        const res = session.complete(bufferRef.current, cursorRef.current);
        if (res.line !== bufferRef.current || res.cursor !== cursorRef.current) {
          bufferRef.current = res.line;
          cursorRef.current = res.cursor;
          drawPrompt(true);
        } else if (res.candidates.length > 1) {
          term.write('\r\n' + res.candidates.slice(0, 24).join('  ') + '\r\n');
          drawPrompt(true);
        }
        return;
      }

      if (data === '\r') {
        // Enter
        const cmd = bufferRef.current;
        term.write('\r\n');
        bufferRef.current = '';
        cursorRef.current = 0;
        historyIdxRef.current = -1;
        draftLineRef.current = '';
        void runCommandLine(cmd);
        return;
      }

      if (data === '\x7f') {
        // Backspace
        if (cursorRef.current > 0) {
          bufferRef.current =
            bufferRef.current.slice(0, cursorRef.current - 1) +
            bufferRef.current.slice(cursorRef.current);
          cursorRef.current -= 1;
          drawPrompt(true);
        }
        return;
      }

      // Escape sequences (Arrows, Home, End, Delete)
      if (data === '\x1b[A') {
        // Up arrow
        if (session.history.length === 0) return;
        if (historyIdxRef.current === -1) {
          draftLineRef.current = bufferRef.current;
          historyIdxRef.current = session.history.length - 1;
        } else if (historyIdxRef.current > 0) {
          historyIdxRef.current -= 1;
        }
        bufferRef.current = session.history[historyIdxRef.current] ?? '';
        cursorRef.current = bufferRef.current.length;
        drawPrompt(true);
        return;
      }

      if (data === '\x1b[B') {
        // Down arrow
        if (historyIdxRef.current === -1) return;
        if (historyIdxRef.current < session.history.length - 1) {
          historyIdxRef.current += 1;
          bufferRef.current = session.history[historyIdxRef.current] ?? '';
        } else {
          historyIdxRef.current = -1;
          bufferRef.current = draftLineRef.current;
        }
        cursorRef.current = bufferRef.current.length;
        drawPrompt(true);
        return;
      }

      if (data === '\x1b[D') {
        // Left
        if (cursorRef.current > 0) {
          cursorRef.current -= 1;
          drawPrompt(true);
        }
        return;
      }

      if (data === '\x1b[C') {
        // Right
        if (cursorRef.current < bufferRef.current.length) {
          cursorRef.current += 1;
          drawPrompt(true);
        }
        return;
      }

      if (data === '\x1b[H' || data === '\x1b[1~') {
        cursorRef.current = 0;
        drawPrompt(true);
        return;
      }

      if (data === '\x1b[F' || data === '\x1b[4~') {
        cursorRef.current = bufferRef.current.length;
        drawPrompt(true);
        return;
      }

      if (data === '\x1b[3~') {
        // Delete
        if (cursorRef.current < bufferRef.current.length) {
          bufferRef.current =
            bufferRef.current.slice(0, cursorRef.current) +
            bufferRef.current.slice(cursorRef.current + 1);
          drawPrompt(true);
        }
        return;
      }

      // Printable text / pasted text (filter out raw ANSI escape sequences)
      if (!data.startsWith('\x1b')) {
        const clean = data.replace(/[\r\n]+/g, ' ').replace(/[\x00-\x1f]/g, '');
        if (clean) {
          bufferRef.current =
            bufferRef.current.slice(0, cursorRef.current) +
            clean +
            bufferRef.current.slice(cursorRef.current);
          cursorRef.current += clean.length;
          drawPrompt(true);
        }
      }
    };

    const dataDisp = term.onData(processTerminalInput);
    const onVirtualKeyInput = (ev: Event) => {
      const detail = (ev as CustomEvent<{ windowId?: string; data?: string }>).detail;
      if (detail?.windowId === windowId && typeof detail.data === 'string') {
        processTerminalInput(detail.data);
        term.focus();
      }
    };
    window.addEventListener('cel-kitty-input', onVirtualKeyInput);

    let resizeRafId = 0;
    const ro = new ResizeObserver(() => {
      if (disposed || !host.clientWidth || !host.clientHeight) return;
      try {
        fitAddon.fit();
        term.refresh(0, Math.max(0, term.rows - 1));
        if (greetingDoneRef.current && !busyRef.current && !overlayRef.current) {
          drawPrompt(true);
        }
        recomputeSprites();
        cancelAnimationFrame(resizeRafId);
        resizeRafId = requestAnimationFrame(() => {
          if (disposed) return;
          try {
            term.refresh(0, Math.max(0, term.rows - 1));
            recomputeSprites();
          } catch {
            // ignore
          }
        });
      } catch {
        // ignore transient fit error
      }
    });
    ro.observe(host);

    term.focus();

    return () => {
      disposed = true;
      cancelAnimationFrame(resizeRafId);
      window.removeEventListener('cel-kitty-input', onVirtualKeyInput);
      ro.disconnect();
      scrollDisp.dispose();
      parseDisp.dispose();
      dataDisp.dispose();
      try {
        webglAddon?.dispose();
      } catch {
        // ignore
      }
      term.dispose();
      termRef.current = null;
      fitRef.current = null;
      sessionRef.current = null;
    };
  }, [drawPrompt, launchArgs?.cmd, launchArgs?.cwd, printFastfetchBlock, recomputeSprites, runCommandLine, windowId]);

  const closeOverlay = useCallback(() => {
    setOverlay(null);
    requestAnimationFrame(() => {
      termRef.current?.focus();
      drawPrompt(true);
    });
  }, [drawPrompt]);

  return (
    <div
      data-testid="kitty-terminal"
      className="kitty-root"
      onClick={() => {
        if (!overlay) termRef.current?.focus();
      }}
    >
      <div className="kitty-stage-wrap">
        <div ref={stageRef} className="kitty-terminal-stage">
          <div ref={hostRef} className="kitty-xterm-host" />
          <div className="kitty-sprite-layer" aria-hidden="true">
            {positionedSprites.map(
              (sp, idx) =>
                sp.visible && (
                  <img
                    key={sp.id}
                    data-testid={idx === 0 ? 'kitty-sprite' : `kitty-sprite-${idx}`}
                    src={sp.src}
                    alt="Hoenn Pokémon sprite"
                    className="kitty-sprite-img"
                    style={{
                      top: sp.topPx,
                      left: sp.leftPx,
                      width: sp.widthPx,
                      height: sp.heightPx,
                    }}
                  />
                ),
            )}
          </div>
        </div>
      </div>

      {overlay === 'neo' && <NeoMatrixOverlay onExit={closeOverlay} />}
      {overlay === 'cava' && <CavaOverlay onExit={closeOverlay} />}
      {overlay === 'pokedex' && <PokedexOverlay onExit={closeOverlay} />}
      {overlay === 'kurukuru' && <KurukuruOverlay onExit={closeOverlay} />}
    </div>
  );
};

export default KittyApp;
