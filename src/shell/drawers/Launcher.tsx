import React, { useEffect, useMemo, useRef, useState } from 'react';
import fuzzysort from 'fuzzysort';
import { APP_REGISTRY } from '@/apps/registry';
import { safeEvaluateMath } from '@/core/calc/safeEval';
import type { DesktopAppManifest, M3Variant, SchemeMode, WallpaperEntry } from '@/core/contracts';
import { launchAppById } from '@/core/services/bootstrap';
import { useDesktopStore } from '@/core/services/desktopStore';
import { listSchemePresets } from '@/core/theme/themeEngine';
import { selectHasFullscreenOnActiveWorkspace, useWmStore } from '@/core/wm/store';
import './drawers.css';

interface SchemePresetEntry {
  name: string;
  flavour: string;
  modes: SchemeMode[];
  previewPrimary: string;
  previewSurface: string;
}

interface VariantOption {
  variant: M3Variant;
  icon: string;
  name: string;
  description: string;
}

interface ActionOption {
  id: string;
  name: string;
  description: string;
  icon: string;
  run: () => void;
}

const M3_VARIANTS: VariantOption[] = [
  {
    variant: 'tonalspot',
    icon: 'android',
    name: 'Tonal Spot',
    description: 'Default for Material theme colours. A pastel palette with a low chroma.',
  },
  {
    variant: 'vibrant',
    icon: 'sentiment_very_dissatisfied',
    name: 'Vibrant',
    description: "A high chroma palette. The primary palette's chroma is at maximum.",
  },
  {
    variant: 'expressive',
    icon: 'compare_arrows',
    name: 'Expressive',
    description: "A medium chroma palette. The primary palette's hue differs from the seed colour.",
  },
  {
    variant: 'fidelity',
    icon: 'compare',
    name: 'Fidelity',
    description: 'Matches the seed colour, even if the seed colour is very bright.',
  },
  {
    variant: 'content',
    icon: 'sentiment_calm',
    name: 'Content',
    description: 'Almost identical to fidelity, tuned for content surfaces.',
  },
  {
    variant: 'fruitsalad',
    icon: 'nutrition',
    name: 'Fruit Salad',
    description: "A playful theme — the seed colour's hue does not appear in the theme.",
  },
  {
    variant: 'rainbow',
    icon: 'looks',
    name: 'Rainbow',
    description: 'A playful multi-hue palette across tonal roles.',
  },
  {
    variant: 'neutral',
    icon: 'contrast',
    name: 'Neutral',
    description: 'Close to grayscale, with a subtle hint of chroma.',
  },
  {
    variant: 'monochrome',
    icon: 'filter_b_and_w',
    name: 'Monochrome',
    description: 'All colours are grayscale, zero chroma.',
  },
];

const FAVOURITE_APP_IDS = new Set(['kitty', 'projects', 'thunar', 'codium']);

type LauncherMode = 'apps' | 'calc' | 'scheme' | 'variant' | 'wallpaper' | 'actions';

function detectMode(query: string): LauncherMode {
  if (!query.startsWith('>')) return 'apps';
  if (query.startsWith('>calc ')) return 'calc';
  if (query.startsWith('>scheme ')) return 'scheme';
  if (query.startsWith('>variant ')) return 'variant';
  if (query.startsWith('>wallpaper ')) return 'wallpaper';
  return 'actions';
}

function evaluateMathExpr(expr: string): { ok: true; formatted: string; raw: string } | { ok: false; error: string } {
  return safeEvaluateMath(expr);
}

export const Launcher: React.FC = () => {
  const isOpen = useDesktopStore((s) => s.drawers.launcher);
  const initialQuery = useDesktopStore((s) => s.launcherInitialQuery);
  const launcherShowOnHover = useDesktopStore((s) => s.shell.launcherShowOnHover);
  const scheme = useDesktopStore((s) => s.scheme);
  const wallpapers = useDesktopStore((s) => s.wallpapers);
  const activeWallpaperId = useDesktopStore((s) => s.activeWallpaperId);
  const lockOpen = useDesktopStore((s) => s.drawers.lock);
  const areaPickerOpen = useDesktopStore((s) => s.areaPickerOpen);
  const hasFullscreen = useWmStore(selectHasFullscreenOnActiveWorkspace);

  const setDrawer = useDesktopStore((s) => s.setDrawer);
  const setScheme = useDesktopStore((s) => s.setScheme);
  const setMode = useDesktopStore((s) => s.setMode);
  const setVariant = useDesktopStore((s) => s.setVariant);
  const setWallpaper = useDesktopStore((s) => s.setWallpaper);
  const setAreaPickerOpen = useDesktopStore((s) => s.setAreaPickerOpen);
  const pushClipboard = useDesktopStore((s) => s.pushClipboard);
  const pushToast = useDesktopStore((s) => s.pushToast);

  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [presets, setPresets] = useState<SchemePresetEntry[]>([]);
  const [schemesLoading, setSchemesLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Array<HTMLElement | null>>([]);
  const openedByHoverRef = useRef(false);
  const hoverCloseTimerRef = useRef<number | null>(null);

  const mode = detectMode(query);

  useEffect(() => {
    return () => {
      if (hoverCloseTimerRef.current) window.clearTimeout(hoverCloseTimerRef.current);
    };
  }, []);

  // Sync query & focus when drawer opens
  useEffect(() => {
    if (isOpen) {
      setQuery(initialQuery || '');
      setSelectedIndex(0);
      const id = window.setTimeout(() => {
        inputRef.current?.focus();
      }, 30);
      return () => window.clearTimeout(id);
    }
    openedByHoverRef.current = false;
    setQuery('');
    setSelectedIndex(0);
  }, [isOpen, initialQuery]);

  // Load scheme presets lazily when entering scheme mode
  useEffect(() => {
    if (mode !== 'scheme' || presets.length > 0) return;
    let cancelled = false;
    setSchemesLoading(true);
    void listSchemePresets().then((list) => {
      if (!cancelled) {
        setPresets(list);
        setSchemesLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [mode, presets.length]);

  // Bottom-edge hover reveal when launcherShowOnHover is true (zero invisible blocking elements when closed)
  useEffect(() => {
    if (!launcherShowOnHover) return;

    const handleMouseMove = (ev: MouseEvent) => {
      if (lockOpen || areaPickerOpen || hasFullscreen) return;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const barWidth = vw >= 768 ? 60 : 0;
      const centerX = barWidth + (vw - barWidth) / 2;
      const inHorizontalZone = Math.abs(ev.clientX - centerX) <= 240;
      const atBottomEdge = ev.clientY >= vh - 6;

      if (!useDesktopStore.getState().drawers.launcher && atBottomEdge && inHorizontalZone && ev.buttons === 0) {
        openedByHoverRef.current = true;
        setDrawer('launcher', true, '');
      }
    };

    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    return () => window.removeEventListener('mousemove', handleMouseMove);
  }, [launcherShowOnHover, lockOpen, areaPickerOpen, hasFullscreen, setDrawer]);

  // Close on outside click when open (ignoring bar/dock toggle triggers to prevent close+reopen race)
  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (ev: PointerEvent) => {
      const targetEl = ev.target as Element | null;
      if (
        targetEl?.closest('[data-testid="left-bar"], [data-testid="mobile-capsule-dock"], [data-testid="mobile-switcher"]')
      ) {
        return;
      }
      if (cardRef.current && !cardRef.current.contains(ev.target as Node)) {
        openedByHoverRef.current = false;
        setDrawer('launcher', false);
      }
    };
    window.addEventListener('pointerdown', handlePointerDown);
    return () => window.removeEventListener('pointerdown', handlePointerDown);
  }, [isOpen, setDrawer]);

  const actions = useMemo<ActionOption[]>(
    () => [
      {
        id: 'act-calc',
        name: 'Calculator',
        description: 'Evaluate math expressions inline with >calc',
        icon: 'calculate',
        run: () => {
          setQuery('>calc ');
          inputRef.current?.focus();
        },
      },
      {
        id: 'act-scheme',
        name: 'Colour Scheme',
        description: 'Switch Caelestia preset colour schemes',
        icon: 'palette',
        run: () => {
          setQuery('>scheme ');
          inputRef.current?.focus();
        },
      },
      {
        id: 'act-variant',
        name: 'Material 3 Variant',
        description: 'Change Material You palette generation algorithm',
        icon: 'style',
        run: () => {
          setQuery('>variant ');
          inputRef.current?.focus();
        },
      },
      {
        id: 'act-wallpaper',
        name: 'Change Wallpaper',
        description: 'Browse wallpapers & extract dynamic Material palette',
        icon: 'wallpaper',
        run: () => {
          setQuery('>wallpaper ');
          inputRef.current?.focus();
        },
      },
      {
        id: 'act-mode',
        name: scheme.mode === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode',
        description: `Currently ${scheme.mode} mode · Click to toggle`,
        icon: scheme.mode === 'dark' ? 'light_mode' : 'dark_mode',
        run: () => {
          const nextMode: SchemeMode = scheme.mode === 'dark' ? 'light' : 'dark';
          void setMode(nextMode);
          setDrawer('launcher', false);
          pushToast({
            title: `${nextMode === 'dark' ? 'Dark' : 'Light'} Mode Enabled`,
            message: `Updated ${scheme.name} (${scheme.flavour}) palette`,
            icon: nextMode === 'dark' ? 'dark_mode' : 'light_mode',
            severity: 'info',
          });
        },
      },
      {
        id: 'act-lock',
        name: 'Lock Screen',
        description: 'Lock desktop session',
        icon: 'lock',
        run: () => {
          setDrawer('launcher', false);
          setDrawer('lock', true);
        },
      },
      {
        id: 'act-screenshot',
        name: 'Area Screenshot',
        description: 'Select region on screen and export PNG',
        icon: 'screenshot_region',
        run: () => {
          setDrawer('launcher', false);
          setAreaPickerOpen(true);
        },
      },
      {
        id: 'act-keybinds',
        name: 'Keybindings Reference',
        description: 'View Hyprland & fallback keyboard shortcuts',
        icon: 'keyboard',
        run: () => {
          setDrawer('launcher', false);
          launchAppById('shortcuts');
        },
      },
      {
        id: 'act-projects',
        name: 'Open Projects',
        description: 'Open portfolio projects showcase in Zen Browser',
        icon: 'web',
        run: () => {
          setDrawer('launcher', false);
          launchAppById('projects');
        },
      },
      {
        id: 'act-dashboard',
        name: 'Toggle Dashboard',
        description: 'Open top-center Caelestia dashboard',
        icon: 'dashboard',
        run: () => {
          setDrawer('launcher', false);
          setDrawer('dashboard', true);
        },
      },
      {
        id: 'act-sidebar',
        name: 'Notifications Sidebar',
        description: 'Open right notification dock & DND controls',
        icon: 'notifications',
        run: () => {
          setDrawer('launcher', false);
          setDrawer('sidebar', true);
        },
      },
      {
        id: 'act-utilities',
        name: 'Utilities & Quick Toggles',
        description: 'Open Keep Awake, Screen Capture, and quick toggles',
        icon: 'tune',
        run: () => {
          setDrawer('launcher', false);
          setDrawer('utilities', true);
        },
      },
      {
        id: 'act-session',
        name: 'Power / Session Menu',
        description: 'Logout, shutdown, sleep, or reboot',
        icon: 'power_settings_new',
        run: () => {
          setDrawer('launcher', false);
          setDrawer('session', true);
        },
      },
    ],
    [scheme.mode, scheme.name, scheme.flavour, setMode, setDrawer, setAreaPickerOpen, pushToast],
  );

  // Filtered items per mode
  const filteredApps = useMemo<DesktopAppManifest[]>(() => {
    if (mode !== 'apps') return [];
    const q = query.trim();
    if (!q) return APP_REGISTRY;
    const res = fuzzysort.go(q, APP_REGISTRY, {
      keys: ['name', 'genericName', 'id', (app) => app.keywords.join(' ')],
      threshold: -10000,
    });
    return res.map((r) => r.obj);
  }, [mode, query]);

  const filteredActions = useMemo<ActionOption[]>(() => {
    if (mode !== 'actions') return [];
    const q = query.slice(1).trim();
    if (!q) return actions;
    return fuzzysort
      .go(q, actions, { keys: ['name', 'description'], threshold: -10000 })
      .map((r) => r.obj);
  }, [mode, query, actions]);

  const filteredSchemes = useMemo<SchemePresetEntry[]>(() => {
    if (mode !== 'scheme') return [];
    const q = query.slice('>scheme '.length).trim();
    if (!q) return presets;
    return fuzzysort
      .go(q, presets, { keys: ['name', 'flavour'], threshold: -10000 })
      .map((r) => r.obj);
  }, [mode, query, presets]);

  const filteredVariants = useMemo<VariantOption[]>(() => {
    if (mode !== 'variant') return [];
    const q = query.slice('>variant '.length).trim();
    if (!q) return M3_VARIANTS;
    return fuzzysort
      .go(q, M3_VARIANTS, { keys: ['name', 'variant', 'description'], threshold: -10000 })
      .map((r) => r.obj);
  }, [mode, query]);

  const filteredWallpapers = useMemo<WallpaperEntry[]>(() => {
    if (mode !== 'wallpaper') return [];
    const q = query.slice('>wallpaper '.length).trim();
    if (!q) return wallpapers;
    return fuzzysort
      .go(q, wallpapers, { keys: ['name', 'id'], threshold: -10000 })
      .map((r) => r.obj);
  }, [mode, query, wallpapers]);

  const calcExpr = mode === 'calc' ? query.slice('>calc '.length) : '';
  const calcResult = useMemo(() => evaluateMathExpr(calcExpr), [calcExpr]);

  const itemCount =
    mode === 'apps'
      ? filteredApps.length
      : mode === 'actions'
        ? filteredActions.length
        : mode === 'scheme'
          ? filteredSchemes.length
          : mode === 'variant'
            ? filteredVariants.length
            : mode === 'wallpaper'
              ? filteredWallpapers.length
              : 1;

  // Reset selectedIndex when list changes
  useEffect(() => {
    if (mode === 'wallpaper') {
      const idx = filteredWallpapers.findIndex((w) => w.id === activeWallpaperId);
      setSelectedIndex(idx >= 0 ? idx : 0);
    } else {
      setSelectedIndex(0);
    }
  }, [query, mode, activeWallpaperId, filteredWallpapers]);

  // Keep highlighted row scrolled into view
  useEffect(() => {
    const el = itemRefs.current[selectedIndex];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'nearest', inline: 'center' });
    }
  }, [selectedIndex]);

  const activateSelection = (index = selectedIndex) => {
    if (mode === 'apps') {
      const app = filteredApps[index];
      if (!app) return;
      launchAppById(app.id);
      setDrawer('launcher', false);
      return;
    }
    if (mode === 'actions') {
      const act = filteredActions[index];
      act?.run();
      return;
    }
    if (mode === 'calc') {
      if (calcResult.ok) {
        pushClipboard(calcResult.raw);
        pushToast({
          title: 'Copied to Clipboard',
          message: `${calcExpr.trim()} = ${calcResult.formatted}`,
          icon: 'content_copy',
          severity: 'success',
        });
        setDrawer('launcher', false);
      }
      return;
    }
    if (mode === 'scheme') {
      const preset = filteredSchemes[index];
      if (!preset) return;
      const nextMode = preset.modes.includes(scheme.mode) ? scheme.mode : preset.modes[0];
      void setScheme(preset.name, preset.flavour, nextMode, scheme.variant);
      pushToast({
        title: 'Scheme Applied',
        message: `${preset.name} · ${preset.flavour} (${nextMode})`,
        icon: 'palette',
        severity: 'success',
      });
      setDrawer('launcher', false);
      return;
    }
    if (mode === 'variant') {
      const v = filteredVariants[index];
      if (!v) return;
      void setVariant(v.variant);
      pushToast({
        title: 'Material 3 Variant',
        message: `${v.name} palette generated`,
        icon: v.icon,
        severity: 'success',
      });
      setDrawer('launcher', false);
      return;
    }
    if (mode === 'wallpaper') {
      const wall = filteredWallpapers[index];
      if (!wall) return;
      void setWallpaper(wall.id);
      setDrawer('launcher', false);
    }
  };

  const stepSelection = (delta: number) => {
    if (itemCount <= 0) return;
    setSelectedIndex((prev) => (prev + delta + itemCount) % itemCount);
  };

  const handleKeyDown = (ev: React.KeyboardEvent<HTMLInputElement>) => {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      setDrawer('launcher', false);
      return;
    }
    if (ev.key === 'Enter') {
      ev.preventDefault();
      activateSelection();
      return;
    }
    if (ev.key === 'ArrowDown' || (ev.key === 'Tab' && !ev.shiftKey)) {
      ev.preventDefault();
      stepSelection(1);
      return;
    }
    if (ev.key === 'ArrowUp' || (ev.key === 'Tab' && ev.shiftKey)) {
      ev.preventDefault();
      stepSelection(-1);
      return;
    }
    if (ev.ctrlKey && (ev.key === 'j' || ev.key === 'J' || ev.key === 'n' || ev.key === 'N')) {
      ev.preventDefault();
      stepSelection(1);
      return;
    }
    if (ev.ctrlKey && (ev.key === 'k' || ev.key === 'K' || ev.key === 'p' || ev.key === 'P')) {
      ev.preventDefault();
      stepSelection(-1);
      return;
    }
    if (mode === 'wallpaper') {
      if (ev.key === 'ArrowRight') {
        ev.preventDefault();
        stepSelection(1);
      } else if (ev.key === 'ArrowLeft') {
        ev.preventDefault();
        stepSelection(-1);
      }
    }
  };

  const handleMouseLeave = () => {
    if (!openedByHoverRef.current || query.trim() !== '') return;
    if (hoverCloseTimerRef.current) window.clearTimeout(hoverCloseTimerRef.current);
    hoverCloseTimerRef.current = window.setTimeout(() => {
      if (openedByHoverRef.current && query.trim() === '') {
        setDrawer('launcher', false);
      }
    }, 320);
  };

  const handleMouseEnter = () => {
    if (hoverCloseTimerRef.current) {
      window.clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
  };

  return (
    <div
      className="cel-launcher-shell"
      data-open={isOpen ? 'true' : 'false'}
      data-testid="launcher-drawer"
      aria-hidden={!isOpen}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      <div
        ref={cardRef}
        className="cel-drawer-surface cel-launcher-card rounded-2xl"
        data-mode={mode}
        role="dialog"
        aria-label="Caelestia Launcher"
      >
        {/* Results area above search bar (matching Caelestia Content.qml) */}
        {mode === 'wallpaper' ? (
          <div className="cel-wallpaper-carousel" role="listbox" aria-label="Wallpapers">
            {filteredWallpapers.length === 0 ? (
              <div
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 12,
                  padding: '28px 16px',
                  color: 'var(--m3-on-surface-variant)',
                }}
              >
                <span className="material-icon" style={{ fontSize: 32 }}>
                  wallpaper_slideshow
                </span>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>No wallpapers found</div>
                  <div style={{ fontSize: 12, opacity: 0.75 }}>Try searching for something else</div>
                </div>
              </div>
            ) : (
              filteredWallpapers.map((wall, idx) => {
                const selected = idx === selectedIndex;
                const active = wall.id === activeWallpaperId;
                return (
                  <button
                    key={wall.id}
                    ref={(el) => {
                      itemRefs.current[idx] = el;
                    }}
                    type="button"
                    className="cel-wallpaper-card"
                    data-selected={selected ? 'true' : 'false'}
                    role="option"
                    aria-selected={selected}
                    onClick={() => activateSelection(idx)}
                  >
                    <div
                      style={{
                        position: 'relative',
                        width: '100%',
                        aspectRatio: '16 / 9',
                        borderRadius: 10,
                        overflow: 'hidden',
                        background: 'var(--m3-surface-container-high)',
                      }}
                    >
                      <img
                        src={wall.poster}
                        alt={wall.name}
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                      />
                      {active && (
                        <span
                          style={{
                            position: 'absolute',
                            top: 6,
                            right: 6,
                            background: 'var(--m3-primary)',
                            color: 'var(--m3-on-primary)',
                            fontSize: 10,
                            fontWeight: 700,
                            padding: '2px 7px',
                            borderRadius: 9999,
                          }}
                        >
                          ACTIVE
                        </span>
                      )}
                    </div>
                    <div
                      style={{
                        fontSize: 12,
                        fontWeight: 500,
                        color: 'var(--m3-on-surface)',
                        textAlign: 'center',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {wall.name}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        ) : (
          <div className="cel-launcher-results" role="listbox" aria-label="Launcher results">
            {mode === 'calc' && (
              <div
                className="cel-launcher-row"
                data-selected="true"
                onClick={() => activateSelection(0)}
                role="option"
                aria-selected="true"
              >
                <span className="cel-launcher-row-icon">
                  <span className="material-icon" style={{ fontSize: 22 }}>
                    function
                  </span>
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    data-testid="launcher-calc-result"
                    style={{
                      fontSize: 15,
                      fontWeight: 600,
                      color:
                        !calcExpr.trim()
                          ? 'var(--m3-on-surface-variant)'
                          : calcResult.ok
                            ? 'var(--m3-on-surface)'
                            : 'var(--m3-error)',
                      fontFamily: calcResult.ok ? 'var(--font-mono)' : 'var(--font-ui)',
                    }}
                  >
                    {!calcExpr.trim()
                      ? 'Type an expression to calculate'
                      : calcResult.ok
                        ? `= ${calcResult.formatted}`
                        : calcResult.error}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--m3-outline)' }}>
                    {calcResult.ok ? 'Click or press Enter to copy result' : 'Supports +, -, *, /, ^, sqrt(), sin(), cos(), pi'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(ev) => {
                    ev.stopPropagation();
                    launchAppById('qalculate', calcExpr.trim() ? { expr: calcExpr.trim() } : undefined);
                    setDrawer('launcher', false);
                  }}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '7px 12px',
                    borderRadius: 9999,
                    border: 'none',
                    background: 'var(--m3-tertiary)',
                    color: 'var(--m3-on-tertiary)',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                    flexShrink: 0,
                  }}
                >
                  <span>Open in calculator</span>
                  <span className="material-icon" style={{ fontSize: 16 }}>
                    open_in_new
                  </span>
                </button>
              </div>
            )}

            {mode === 'apps' &&
              (filteredApps.length === 0 ? (
                <EmptyState />
              ) : (
                filteredApps.map((app, idx) => (
                  <button
                    key={app.id}
                    ref={(el) => {
                      itemRefs.current[idx] = el;
                    }}
                    type="button"
                    className="cel-launcher-row"
                    data-selected={idx === selectedIndex ? 'true' : 'false'}
                    role="option"
                    aria-selected={idx === selectedIndex}
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={() => activateSelection(idx)}
                  >
                    <span className="cel-launcher-row-icon">
                      <span className="material-icon" style={{ fontSize: 22 }}>
                        {app.icon}
                      </span>
                    </span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 14, fontWeight: 500 }}>{app.name}</div>
                      <div
                        style={{
                          fontSize: 12,
                          color: 'var(--m3-outline)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {app.genericName}
                      </div>
                    </div>
                    {FAVOURITE_APP_IDS.has(app.id) && (
                      <span
                        className="material-icon filled"
                        style={{ fontSize: 18, color: 'var(--m3-primary)' }}
                        title="Pinned Favourite"
                      >
                        favorite
                      </span>
                    )}
                  </button>
                ))
              ))}

            {mode === 'actions' &&
              (filteredActions.length === 0 ? (
                <EmptyState />
              ) : (
                filteredActions.map((act, idx) => (
                  <button
                    key={act.id}
                    ref={(el) => {
                      itemRefs.current[idx] = el;
                    }}
                    type="button"
                    className="cel-launcher-row"
                    data-selected={idx === selectedIndex ? 'true' : 'false'}
                    role="option"
                    aria-selected={idx === selectedIndex}
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={() => activateSelection(idx)}
                  >
                    <span className="cel-launcher-row-icon">
                      <span className="material-icon" style={{ fontSize: 22 }}>
                        {act.icon}
                      </span>
                    </span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 14, fontWeight: 500 }}>{act.name}</div>
                      <div
                        style={{
                          fontSize: 12,
                          color: 'var(--m3-outline)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {act.description}
                      </div>
                    </div>
                  </button>
                ))
              ))}

            {mode === 'scheme' &&
              (schemesLoading ? (
                <div style={{ padding: '20px 14px', textAlign: 'center', fontSize: 13, color: 'var(--m3-on-surface-variant)' }}>
                  Loading schemes...
                </div>
              ) : filteredSchemes.length === 0 ? (
                <EmptyState />
              ) : (
                filteredSchemes.map((preset, idx) => {
                  const active = scheme.name === preset.name && scheme.flavour === preset.flavour;
                  return (
                    <button
                      key={`${preset.name}-${preset.flavour}`}
                      ref={(el) => {
                        itemRefs.current[idx] = el;
                      }}
                      type="button"
                      className="cel-launcher-row"
                      data-selected={idx === selectedIndex ? 'true' : 'false'}
                      role="option"
                      aria-selected={idx === selectedIndex}
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={() => activateSelection(idx)}
                    >
                      <span
                        aria-hidden="true"
                        style={{
                          width: 34,
                          height: 34,
                          borderRadius: 9999,
                          overflow: 'hidden',
                          border: '1px solid color-mix(in srgb, var(--m3-outline) 50%, transparent)',
                          display: 'grid',
                          gridTemplateColumns: '1fr 1fr',
                          flexShrink: 0,
                        }}
                      >
                        <span style={{ background: preset.previewSurface }} />
                        <span style={{ background: preset.previewPrimary }} />
                      </span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 14, fontWeight: 500, textTransform: 'capitalize' }}>
                          {preset.flavour}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--m3-outline)' }}>{preset.name}</div>
                      </div>
                      {active && (
                        <span className="material-icon" style={{ fontSize: 20, color: 'var(--m3-primary)' }}>
                          check
                        </span>
                      )}
                    </button>
                  );
                })
              ))}

            {mode === 'variant' &&
              (filteredVariants.length === 0 ? (
                <EmptyState />
              ) : (
                filteredVariants.map((variant, idx) => {
                  const active = scheme.variant === variant.variant;
                  return (
                    <button
                      key={variant.variant}
                      ref={(el) => {
                        itemRefs.current[idx] = el;
                      }}
                      type="button"
                      className="cel-launcher-row"
                      data-selected={idx === selectedIndex ? 'true' : 'false'}
                      role="option"
                      aria-selected={idx === selectedIndex}
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={() => activateSelection(idx)}
                    >
                      <span className="cel-launcher-row-icon">
                        <span className="material-icon" style={{ fontSize: 22 }}>
                          {variant.icon}
                        </span>
                      </span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 14, fontWeight: 500 }}>{variant.name}</div>
                        <div
                          style={{
                            fontSize: 12,
                            color: 'var(--m3-outline)',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {variant.description}
                        </div>
                      </div>
                      {active && (
                        <span className="material-icon" style={{ fontSize: 20, color: 'var(--m3-primary)' }}>
                          check
                        </span>
                      )}
                    </button>
                  );
                })
              ))}
          </div>
        )}

        {/* Bottom SearchBar (matching Caelestia SearchBar.qml) */}
        <div className="cel-launcher-search">
          <span className="material-icon" style={{ fontSize: 19, color: 'var(--m3-on-surface-variant)' }}>
            search
          </span>
          <input
            ref={inputRef}
            type="text"
            className="cel-launcher-input"
            value={query}
            placeholder='Type ">" for commands'
            aria-label="Search applications or commands"
            onChange={(ev) => setQuery(ev.target.value)}
            onKeyDown={handleKeyDown}
          />
          {query && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              style={{
                width: 26,
                height: 26,
                borderRadius: 9999,
                border: 'none',
                background: 'transparent',
                color: 'var(--m3-on-surface-variant)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              <span className="material-icon" style={{ fontSize: 18 }}>
                close
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

const EmptyState: React.FC = () => (
  <div
    style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 12,
      padding: '26px 16px',
      color: 'var(--m3-on-surface-variant)',
    }}
  >
    <span className="material-icon" style={{ fontSize: 30 }}>
      manage_search
    </span>
    <div>
      <div style={{ fontSize: 14, fontWeight: 500 }}>No results</div>
      <div style={{ fontSize: 12, opacity: 0.75 }}>Try searching for something else</div>
    </div>
  </div>
);

export default Launcher;
