import React, { useEffect, useState } from 'react';
import { DEFAULT_HYPR_CONFIG } from '@/core/config/dotfileParser';
import type { AppWindowProps, HyprConfig, M3Variant } from '@/core/contracts';
import { launchAppById, syncDesktopFromDotfiles } from '@/core/services/bootstrap';
import { useDesktopStore } from '@/core/services/desktopStore';
import { applySchemeToDocument, listSchemePresets } from '@/core/theme/themeEngine';
import { getVfsBackend, resetVfs, vfsExists, vfsReadText, vfsWriteText } from '@/core/vfs/vfs';
import { useWmStore } from '@/core/wm/store';
import './nexus.css';

type NexusPage = 'appearance' | 'hyprland' | 'shell' | 'system';

const CATEGORIES: Array<{ id: NexusPage; label: string; icon: string }> = [
  { id: 'appearance', label: 'Appearance & Wallpapers', icon: 'palette' },
  { id: 'hyprland', label: 'Hyprland WM', icon: 'dashboard_customize' },
  { id: 'shell', label: 'Shell & Performance', icon: 'tune' },
  { id: 'system', label: 'Shortcuts & System', icon: 'memory' },
];

const M3_VARIANTS: M3Variant[] = [
  'tonalspot',
  'vibrant',
  'expressive',
  'fidelity',
  'content',
  'fruitsalad',
  'rainbow',
  'neutral',
  'monochrome',
];

function resolvePage(raw?: string): NexusPage {
  const val = raw?.toLowerCase() ?? '';
  if (val === 'hyprland' || val === 'wm') return 'hyprland';
  if (val === 'shell' || val === 'performance') return 'shell';
  if (val === 'system' || val === 'shortcuts') return 'system';
  return 'appearance';
}

function buildHyprVariablesLua(hypr: HyprConfig): string {
  const existing = vfsExists('/home/himanshu/.config/hypr/variables.lua')
    ? vfsReadText('/home/himanshu/.config/hypr/variables.lua')
    : '';

  const pairs: Array<[keyof HyprConfig, string | number | boolean]> = [
    ['blurEnabled', hypr.blurEnabled],
    ['blurSize', hypr.blurSize],
    ['workspaceGaps', hypr.workspaceGaps],
    ['windowGapsIn', hypr.windowGapsIn],
    ['windowGapsOut', hypr.windowGapsOut],
    ['singleWindowGapsOut', hypr.singleWindowGapsOut],
    ['windowOpacity', Number(hypr.windowOpacity.toFixed(2))],
    ['windowRounding', hypr.windowRounding],
    ['windowBorderSize', hypr.windowBorderSize],
    ['preserveSplit', hypr.preserveSplit],
    ['smartResizing', hypr.smartResizing],
  ];

  if (existing && existing.includes('return {')) {
    let updated = existing;
    for (const [key, value] of pairs) {
      const regex = new RegExp(`(\\b${key}\\s*=\\s*)([^,\\n]+)`, 'm');
      if (regex.test(updated)) {
        updated = updated.replace(regex, `$1${value}`);
      } else {
        updated = updated.replace(/\}\s*$/, `    ${key.padEnd(26)} = ${value},\n}\n`);
      }
    }
    return updated;
  }

  return `local scheme = require("scheme.current")

return {
    terminal                   = "kitty",
    browser                    = "zen-browser",
    editor                     = "codium",
    fileExplorer               = "thunar",

    blurEnabled                = ${hypr.blurEnabled},
    blurSize                   = ${hypr.blurSize},
    workspaceGaps              = ${hypr.workspaceGaps},
    windowGapsIn               = ${hypr.windowGapsIn},
    windowGapsOut              = ${hypr.windowGapsOut},
    singleWindowGapsOut        = ${hypr.singleWindowGapsOut},
    windowOpacity              = ${Number(hypr.windowOpacity.toFixed(2))},
    windowRounding             = ${hypr.windowRounding},
    windowBorderSize           = ${hypr.windowBorderSize},
    preserveSplit              = ${hypr.preserveSplit},
    smartResizing              = ${hypr.smartResizing},
    activeWindowBorderColour   = "rgba(" .. scheme.primary .. "e6)",
    inactiveWindowBorderColour = "rgba(" .. scheme.onSurfaceVariant .. "11)",
}
`;
}

interface ToggleRowProps {
  label: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  testId?: string;
}

const ToggleRow: React.FC<ToggleRowProps> = ({ label, description, checked, onChange, testId }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    data-testid={testId}
    className="nexus-toggle-row"
    onClick={() => onChange(!checked)}
  >
    <div style={{ textAlign: 'left', minWidth: 0 }}>
      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--m3-on-surface)' }}>{label}</div>
      <div style={{ fontSize: 11.5, color: 'var(--m3-on-surface-variant)' }}>{description}</div>
    </div>
    <span className="nexus-switch" data-checked={checked ? 'true' : 'false'}>
      <span className="nexus-switch-knob" />
    </span>
  </button>
);

export function readImageAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to decode image file'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('FileReader error'));
    reader.readAsDataURL(file);
  });
}

const NexusApp: React.FC<AppWindowProps> = ({ windowId, launchArgs }) => {
  const setWindowTitle = useWmStore((s) => s.setWindowTitle);
  const hypr = useWmStore((s) => s.hypr);
  const rawUpdateHyprConfig = useWmStore((s) => s.updateHyprConfig);
  const updateHyprConfig = (partial: Partial<HyprConfig>) => {
    rawUpdateHyprConfig(partial);
    const nextHypr = useWmStore.getState().hypr;
    const deskState = useDesktopStore.getState();
    applySchemeToDocument(deskState.scheme, nextHypr, deskState.shell);
  };

  const scheme = useDesktopStore((s) => s.scheme);
  const wallpapers = useDesktopStore((s) => s.wallpapers);
  const activeWallpaperId = useDesktopStore((s) => s.activeWallpaperId);
  const shell = useDesktopStore((s) => s.shell);
  const crtEasterEgg = useDesktopStore((s) => s.crtEasterEgg);

  const setWallpaper = useDesktopStore((s) => s.setWallpaper);
  const addCustomWallpaper = useDesktopStore((s) => s.addCustomWallpaper);
  const setScheme = useDesktopStore((s) => s.setScheme);
  const setMode = useDesktopStore((s) => s.setMode);
  const setVariant = useDesktopStore((s) => s.setVariant);
  const updateShellConfig = useDesktopStore((s) => s.updateShellConfig);
  const setCrtEasterEgg = useDesktopStore((s) => s.setCrtEasterEgg);
  const pushToast = useDesktopStore((s) => s.pushToast);

  const [activePage, setActivePage] = useState<NexusPage>(() => resolvePage(launchArgs?.page));
  const [presets, setPresets] = useState<
    Array<{
      name: string;
      flavour: string;
      modes: Array<'dark' | 'light'>;
      previewPrimary: string;
      previewSurface: string;
    }>
  >([]);
  const [uploadingWall, setUploadingWall] = useState(false);
  const [savingLua, setSavingLua] = useState(false);
  const [resettingVfs, setResettingVfs] = useState(false);

  useEffect(() => {
    if (launchArgs?.page) {
      setActivePage(resolvePage(launchArgs.page));
    }
  }, [launchArgs?.page]);

  useEffect(() => {
    const label = CATEGORIES.find((c) => c.id === activePage)?.label ?? 'Nexus Settings';
    setWindowTitle(windowId, `Caelestia Nexus — ${label}`);
  }, [activePage, setWindowTitle, windowId]);

  useEffect(() => {
    let active = true;
    listSchemePresets()
      .then((list) => {
        if (active) setPresets(list);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleUploadWallpaper = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    setUploadingWall(true);
    try {
      const dataUrl = await readImageAsDataUrl(file);
      await addCustomWallpaper(file.name, dataUrl);
    } catch {
      pushToast({
        title: 'Wallpaper Import Failed',
        message: 'Could not decode image or extract Material 3 seed.',
        icon: 'error',
        severity: 'error',
      });
    } finally {
      setUploadingWall(false);
      ev.target.value = '';
    }
  };

  const handleSaveHyprLua = () => {
    setSavingLua(true);
    try {
      const lua = buildHyprVariablesLua(hypr);
      vfsWriteText('/home/himanshu/.config/hypr/variables.lua', lua);
    } finally {
      window.setTimeout(() => setSavingLua(false), 450);
    }
  };

  const handleResetVfs = async () => {
    setResettingVfs(true);
    try {
      await resetVfs();
      syncDesktopFromDotfiles();
      pushToast({
        title: 'Virtual Filesystem Reset',
        message: 'Restored default ~/.config dotfiles and home directories.',
        icon: 'restart_alt',
        severity: 'info',
      });
    } finally {
      setResettingVfs(false);
    }
  };

  const paletteSwatches = [
    { name: 'primary', hex: `#${scheme.colours.primary}` },
    { name: 'secondary', hex: `#${scheme.colours.secondary}` },
    { name: 'tertiary', hex: `#${scheme.colours.tertiary}` },
    { name: 'surface', hex: `#${scheme.colours.surface}` },
    { name: 'container', hex: `#${scheme.colours.surfaceContainer}` },
    { name: 'onSurface', hex: `#${scheme.colours.onSurface}` },
    { name: 'error', hex: `#${scheme.colours.error}` },
    { name: 'term2', hex: `#${scheme.colours.term2}` },
  ];

  return (
    <div className="nexus-app" data-testid="nexus-app">
      <aside className="nexus-sidebar" aria-label="Nexus Categories">
        <div className="nexus-brand">
          <span className="nexus-brand-icon">
            <span className="material-icon filled" style={{ fontSize: 19 }}>
              auto_awesome
            </span>
          </span>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 14, fontWeight: 700 }}>Caelestia Nexus</div>
            <div style={{ fontSize: 11, color: 'var(--m3-on-surface-variant)' }}>M3 Control Center</div>
          </div>
        </div>

        <nav className="nexus-nav">
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              className="nexus-nav-pill"
              data-active={activePage === cat.id ? 'true' : 'false'}
              data-testid={`nexus-nav-${cat.id}`}
              onClick={() => setActivePage(cat.id)}
            >
              <span className="material-icon" style={{ fontSize: 18 }}>
                {cat.icon}
              </span>
              <span>{cat.label}</span>
            </button>
          ))}
        </nav>

        <div className="nexus-sidebar-info">
          <span style={{ fontWeight: 700, color: 'var(--m3-on-surface)' }}>
            {scheme.name} · {scheme.variant}
          </span>
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5 }}>
            mode: {scheme.mode} · gaps: {hypr.windowGapsIn}/{hypr.windowGapsOut}px
          </span>
        </div>
      </aside>

      <main className="nexus-content">
        {activePage === 'appearance' && (
          <div className="nexus-page" data-testid="nexus-page-appearance">
            <div className="nexus-page-header">
              <div>
                <h1 className="nexus-page-title">Appearance &amp; Wallpapers</h1>
                <p className="nexus-page-sub">
                  Dynamic Material 3 color extraction, wallpapers, scheme presets, and tonal variants.
                </p>
              </div>
              <div className="nexus-segmented" role="group" aria-label="Theme mode">
                <button
                  type="button"
                  className="nexus-seg-btn"
                  data-active={scheme.mode === 'dark' ? 'true' : 'false'}
                  onClick={() => void setMode('dark')}
                >
                  <span className="material-icon" style={{ fontSize: 15 }}>
                    dark_mode
                  </span>
                  Dark
                </button>
                <button
                  type="button"
                  className="nexus-seg-btn"
                  data-active={scheme.mode === 'light' ? 'true' : 'false'}
                  onClick={() => void setMode('light')}
                >
                  <span className="material-icon" style={{ fontSize: 15 }}>
                    light_mode
                  </span>
                  Light
                </button>
              </div>
            </div>

            <section className="nexus-card">
              <div className="nexus-page-header">
                <h2 className="nexus-card-title">Wallpapers</h2>
                <label className="nexus-upload-label" data-testid="nexus-upload-wallpaper">
                  <span className="material-icon" style={{ fontSize: 16 }}>
                    upload
                  </span>
                  <span>{uploadingWall ? 'Extracting M3 Seed...' : 'Upload Custom Wallpaper'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={handleUploadWallpaper}
                  />
                </label>
              </div>

              <div className="nexus-wallpaper-grid">
                {wallpapers.map((wall) => {
                  const active = wall.id === activeWallpaperId;
                  return (
                    <button
                      key={wall.id}
                      type="button"
                      className="nexus-wall-card"
                      data-active={active ? 'true' : 'false'}
                      data-testid={`wallpaper-card-${wall.id}`}
                      onClick={() => void setWallpaper(wall.id)}
                    >
                      <img src={wall.poster} alt={wall.name} className="nexus-wall-thumb" />
                      <div style={{ fontSize: 12, fontWeight: 600, lineHeight: 1.3 }}>{wall.name}</div>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          fontFamily: 'var(--font-mono)',
                          fontSize: 10.5,
                          color: 'var(--m3-on-surface-variant)',
                        }}
                      >
                        <span>{wall.seedHex}</span>
                        {active && <span style={{ color: 'var(--m3-primary)', fontWeight: 700 }}>Active</span>}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="nexus-card">
              <h2 className="nexus-card-title">Material 3 Variant ({scheme.variant})</h2>
              <div className="nexus-chip-grid">
                {M3_VARIANTS.map((variant) => (
                  <button
                    key={variant}
                    type="button"
                    className="nexus-chip-btn"
                    data-active={scheme.variant === variant ? 'true' : 'false'}
                    data-testid={`variant-${variant}`}
                    onClick={() => void setVariant(variant)}
                  >
                    {variant}
                  </button>
                ))}
              </div>
            </section>

            <section className="nexus-card">
              <h2 className="nexus-card-title">Scheme Presets</h2>
              <div className="nexus-chip-grid">
                {presets.map((preset) => {
                  const active = scheme.name === preset.name && scheme.flavour === preset.flavour;
                  return (
                    <button
                      key={`${preset.name}-${preset.flavour}`}
                      type="button"
                      className="nexus-chip-btn"
                      data-active={active ? 'true' : 'false'}
                      onClick={() => void setScheme(preset.name, preset.flavour)}
                    >
                      <span
                        style={{
                          width: 12,
                          height: 12,
                          borderRadius: '50%',
                          background: `linear-gradient(135deg, ${preset.previewPrimary} 50%, ${preset.previewSurface} 50%)`,
                          border: '1px solid var(--m3-outline)',
                        }}
                      />
                      <span>
                        {preset.name}
                        {preset.flavour !== 'default' ? ` · ${preset.flavour}` : ''}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="nexus-card">
              <h2 className="nexus-card-title">Live M3 Palette Swatches</h2>
              <div className="nexus-swatch-grid">
                {paletteSwatches.map((sw) => (
                  <div key={sw.name} className="nexus-swatch-tile">
                    <span className="nexus-swatch-dot" style={{ background: sw.hex }} />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 11.5, fontWeight: 600 }}>{sw.name}</div>
                      <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, color: 'var(--m3-on-surface-variant)' }}>
                        {sw.hex}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {activePage === 'hyprland' && (
          <div className="nexus-page" data-testid="nexus-page-hyprland">
            <div className="nexus-page-header">
              <div>
                <h1 className="nexus-page-title">Hyprland WM</h1>
                <p className="nexus-page-sub">
                  Live BSP tiling geometry, gaps, rounding, opacity, and blur synced with ZenFS dotfiles.
                </p>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <button
                  type="button"
                  className="nexus-btn-secondary"
                  onClick={() => updateHyprConfig({ ...DEFAULT_HYPR_CONFIG })}
                >
                  Restore Defaults
                </button>
                <button
                  type="button"
                  className="nexus-btn-primary"
                  data-testid="nexus-save-hypr-lua"
                  onClick={handleSaveHyprLua}
                >
                  <span className="material-icon" style={{ fontSize: 16 }}>
                    save
                  </span>
                  {savingLua ? 'Saved to variables.lua!' : 'Save to ~/.config/hypr/variables.lua'}
                </button>
              </div>
            </div>

            <section className="nexus-card">
              <h2 className="nexus-card-title">Gaps &amp; Window Geometry</h2>
              <div className="nexus-slider-list">
                <label className="nexus-slider-item">
                  <div className="nexus-slider-head">
                    <span>windowGapsIn</span>
                    <span className="nexus-slider-val">{hypr.windowGapsIn}px</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={48}
                    value={hypr.windowGapsIn}
                    onChange={(ev) => updateHyprConfig({ windowGapsIn: Number(ev.target.value) })}
                  />
                </label>

                <label className="nexus-slider-item">
                  <div className="nexus-slider-head">
                    <span>windowGapsOut</span>
                    <span className="nexus-slider-val">{hypr.windowGapsOut}px</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={64}
                    value={hypr.windowGapsOut}
                    onChange={(ev) => updateHyprConfig({ windowGapsOut: Number(ev.target.value) })}
                  />
                </label>

                <label className="nexus-slider-item">
                  <div className="nexus-slider-head">
                    <span>singleWindowGapsOut</span>
                    <span className="nexus-slider-val">{hypr.singleWindowGapsOut}px</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={64}
                    value={hypr.singleWindowGapsOut}
                    onChange={(ev) => updateHyprConfig({ singleWindowGapsOut: Number(ev.target.value) })}
                  />
                </label>

                <label className="nexus-slider-item">
                  <div className="nexus-slider-head">
                    <span>windowRounding</span>
                    <span className="nexus-slider-val">{hypr.windowRounding}px</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={36}
                    value={hypr.windowRounding}
                    onChange={(ev) => updateHyprConfig({ windowRounding: Number(ev.target.value) })}
                  />
                </label>

                <label className="nexus-slider-item">
                  <div className="nexus-slider-head">
                    <span>windowBorderSize</span>
                    <span className="nexus-slider-val">{hypr.windowBorderSize}px</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={8}
                    value={hypr.windowBorderSize}
                    onChange={(ev) => updateHyprConfig({ windowBorderSize: Number(ev.target.value) })}
                  />
                </label>

                <label className="nexus-slider-item">
                  <div className="nexus-slider-head">
                    <span>windowOpacity</span>
                    <span className="nexus-slider-val">{hypr.windowOpacity.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={0.4}
                    max={1}
                    step={0.01}
                    value={hypr.windowOpacity}
                    onChange={(ev) => updateHyprConfig({ windowOpacity: Number(ev.target.value) })}
                  />
                </label>

                <label className="nexus-slider-item">
                  <div className="nexus-slider-head">
                    <span>blurSize</span>
                    <span className="nexus-slider-val">{hypr.blurSize}px</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={24}
                    value={hypr.blurSize}
                    onChange={(ev) => updateHyprConfig({ blurSize: Number(ev.target.value) })}
                  />
                </label>
              </div>
            </section>

            <section className="nexus-card">
              <h2 className="nexus-card-title">Compositor &amp; Dwindle Flags</h2>
              <div className="nexus-toggle-list">
                <ToggleRow
                  label="blurEnabled"
                  description="Enable frosted glass backdrop blur on windows & drawers"
                  checked={hypr.blurEnabled}
                  onChange={(val) => updateHyprConfig({ blurEnabled: val })}
                />
                <ToggleRow
                  label="preserveSplit"
                  description="Keep dwindle split orientation across window swaps"
                  checked={hypr.preserveSplit}
                  onChange={(val) => updateHyprConfig({ preserveSplit: val })}
                />
                <ToggleRow
                  label="smartResizing"
                  description="Scale split ratios proportionally during directional resize"
                  checked={hypr.smartResizing}
                  onChange={(val) => updateHyprConfig({ smartResizing: val })}
                />
              </div>
            </section>
          </div>
        )}

        {activePage === 'shell' && (
          <div className="nexus-page" data-testid="nexus-page-shell">
            <div className="nexus-page-header">
              <div>
                <h1 className="nexus-page-title">Shell &amp; Performance</h1>
                <p className="nexus-page-sub">
                  Caelestia Quickshell drawers, hover triggers, motion preferences, and ZenFS storage.
                </p>
              </div>
            </div>

            <section className="nexus-card">
              <h2 className="nexus-card-title">Shell Behavior &amp; Rendering</h2>
              <div className="nexus-toggle-list">
                <ToggleRow
                  label="Transparency"
                  description="Translucent M3 surfaces over wallpaper"
                  checked={shell.transparencyEnabled}
                  onChange={(val) => updateShellConfig({ transparencyEnabled: val })}
                />
                <ToggleRow
                  label="Reduced Motion"
                  description="Minimize compositor & canvas animations"
                  checked={shell.reducedMotion}
                  onChange={(val) => updateShellConfig({ reducedMotion: val })}
                />
                <ToggleRow
                  label="Low Performance Mode"
                  description="Disable blur & throttle Cava frame rate"
                  checked={shell.lowPerformanceMode}
                  onChange={(val) => updateShellConfig({ lowPerformanceMode: val })}
                />
                <ToggleRow
                  label="Launcher Hover Reveal"
                  description="Open launcher on bottom screen edge hover"
                  checked={shell.launcherShowOnHover}
                  onChange={(val) => updateShellConfig({ launcherShowOnHover: val })}
                />
                <ToggleRow
                  label="Dashboard Hover Reveal"
                  description="Open top dashboard drawer on top-edge hover"
                  checked={shell.dashboardShowOnHover}
                  onChange={(val) => updateShellConfig({ dashboardShowOnHover: val })}
                />
                <ToggleRow
                  label="Notification Sidebar"
                  description="Allow right-edge notification & quick-settings drawer"
                  checked={shell.sidebarEnabled}
                  onChange={(val) => updateShellConfig({ sidebarEnabled: val })}
                />
                <ToggleRow
                  label="CRT Scanlines"
                  description="Retro phosphor scanline overlay across the shell"
                  checked={crtEasterEgg}
                  onChange={(val) => setCrtEasterEgg(val)}
                />
              </div>
            </section>

            <section className="nexus-card">
              <div className="nexus-page-header">
                <div>
                  <h2 className="nexus-card-title">Leader Key</h2>
                  <p className="nexus-page-sub">Chord prefix for keyboard-first desktop navigation.</p>
                </div>
                <div className="nexus-segmented" role="group" aria-label="Leader key">
                  <button
                    type="button"
                    className="nexus-seg-btn"
                    data-active={shell.leaderKey === '\\' ? 'true' : 'false'}
                    onClick={() => updateShellConfig({ leaderKey: '\\' })}
                  >
                    \ (Backslash)
                  </button>
                  <button
                    type="button"
                    className="nexus-seg-btn"
                    data-active={shell.leaderKey === 'Alt+;' ? 'true' : 'false'}
                    onClick={() => updateShellConfig({ leaderKey: 'Alt+;' })}
                  >
                    Alt + ;
                  </button>
                </div>
              </div>
            </section>

            <section className="nexus-card">
              <div className="nexus-page-header">
                <div>
                  <h2 className="nexus-card-title">Virtual Filesystem (ZenFS)</h2>
                  <p className="nexus-page-sub">
                    Active backend: {getVfsBackend()} · Re-seeds ~/.config dotfiles and home markdown files.
                  </p>
                </div>
                <button
                  type="button"
                  className="nexus-btn-danger"
                  data-testid="nexus-reset-vfs"
                  disabled={resettingVfs}
                  onClick={() => void handleResetVfs()}
                >
                  <span className="material-icon" style={{ fontSize: 16 }}>
                    restart_alt
                  </span>
                  {resettingVfs ? 'Resetting...' : 'Reset Virtual Filesystem'}
                </button>
              </div>
            </section>
          </div>
        )}

        {activePage === 'system' && (
          <div className="nexus-page" data-testid="nexus-page-system">
            <div className="nexus-page-header">
              <div>
                <h1 className="nexus-page-title">Shortcuts &amp; System</h1>
                <p className="nexus-page-sub">
                  CachyOS workstation telemetry, keybindings reference, and static build runtime.
                </p>
              </div>
              <button
                type="button"
                className="nexus-btn-primary"
                data-testid="nexus-open-shortcuts"
                onClick={() => launchAppById('shortcuts')}
              >
                <span className="material-icon" style={{ fontSize: 17 }}>
                  keyboard
                </span>
                Open Keybindings Reference
              </button>
            </div>

            <section className="nexus-card">
              <h2 className="nexus-card-title">himanshu@OMEN — Hardware &amp; OS</h2>
              <div className="nexus-spec-grid">
                <div className="nexus-spec-item">
                  <span style={{ fontSize: 11, color: 'var(--m3-on-surface-variant)' }}>OS / Distro</span>
                  <span style={{ fontSize: 13, fontWeight: 700 }}>CachyOS Linux x86_64</span>
                </div>
                <div className="nexus-spec-item">
                  <span style={{ fontSize: 11, color: 'var(--m3-on-surface-variant)' }}>Kernel</span>
                  <span style={{ fontSize: 13, fontWeight: 700, fontFamily: 'var(--font-mono)' }}>
                    7.3.5-2-cachyos
                  </span>
                </div>
                <div className="nexus-spec-item">
                  <span style={{ fontSize: 11, color: 'var(--m3-on-surface-variant)' }}>CPU</span>
                  <span style={{ fontSize: 13, fontWeight: 700 }}>AMD Ryzen 7 7840HS</span>
                </div>
                <div className="nexus-spec-item">
                  <span style={{ fontSize: 11, color: 'var(--m3-on-surface-variant)' }}>GPU</span>
                  <span style={{ fontSize: 13, fontWeight: 700 }}>AMD Radeon 780M</span>
                </div>
                <div className="nexus-spec-item">
                  <span style={{ fontSize: 11, color: 'var(--m3-on-surface-variant)' }}>Compositor</span>
                  <span style={{ fontSize: 13, fontWeight: 700 }}>Hyprland (BSP Dwindle)</span>
                </div>
                <div className="nexus-spec-item">
                  <span style={{ fontSize: 11, color: 'var(--m3-on-surface-variant)' }}>Shell</span>
                  <span style={{ fontSize: 13, fontWeight: 700 }}>Caelestia Quickshell M3</span>
                </div>
              </div>
            </section>

            <section className="nexus-card">
              <h2 className="nexus-card-title">Static Cloudflare Edge Deployment</h2>
              <p className="nexus-page-sub" style={{ lineHeight: 1.55 }}>
                Bundled as a zero-backend static web application for Cloudflare edge delivery. Portfolio,
                GitHub snapshots, Material 3 schemes, and ZenFS dotfiles are served offline from the
                build bundle and persisted locally via IndexedDB.
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <button
                  type="button"
                  className="nexus-btn-secondary"
                  onClick={() => launchAppById('codium', { filePath: '/home/himanshu/.config/hypr/variables.lua' })}
                >
                  <span className="material-icon" style={{ fontSize: 16 }}>
                    code
                  </span>
                  Edit variables.lua in Codium
                </button>
                <button
                  type="button"
                  className="nexus-btn-secondary"
                  onClick={() => launchAppById('kitty', { cmd: 'fastfetch' })}
                >
                  <span className="material-icon" style={{ fontSize: 16 }}>
                    terminal
                  </span>
                  Run fastfetch in Kitty
                </button>
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
};

export default NexusApp;
