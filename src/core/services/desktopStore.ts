import { create } from 'zustand';
import type {
  ClipboardEntry,
  DrawerName,
  KeybindDescriptor,
  M3Variant,
  NotificationItem,
  PopoutName,
  SchemeDefinition,
  SchemeMode,
  ShellConfig,
  ToastItem,
  WallpaperEntry,
} from '@/core/contracts';
import { DEFAULT_SHELL_CONFIG } from '@/core/config/dotfileParser';
import { BUILTIN_WALLPAPERS, DEFAULT_SCHEME } from '@/core/theme/defaultScheme';
import {
  applySchemeToDocument,
  extractSchemeFromImageUrl,
  resolveScheme,
} from '@/core/theme/themeEngine';
import { useWmStore } from '@/core/wm/store';

export const KEYBIND_DESCRIPTORS: KeybindDescriptor[] = [
  {
    id: 'launcher',
    category: 'Shell & Drawers',
    description: 'Toggle Caelestia App Launcher',
    nativeBind: 'SUPER (tap)',
    altFallback: 'Alt + Space / Ctrl + Space',
    leaderChord: 'Space',
  },
  {
    id: 'terminal',
    category: 'Apps',
    description: 'Launch Kitty Terminal (Fish + Fastfetch)',
    nativeBind: 'SUPER + T',
    altFallback: 'Alt + T / Alt + Enter',
    leaderChord: 't',
  },
  {
    id: 'files',
    category: 'Apps',
    description: 'Launch Thunar File Manager',
    nativeBind: 'SUPER + E',
    altFallback: 'Alt + E',
    leaderChord: 'e',
  },
  {
    id: 'projects',
    category: 'Apps',
    description: 'Launch Projects Showcase (Zen)',
    nativeBind: 'SUPER + W',
    altFallback: 'Alt + B',
    leaderChord: 'b',
  },
  {
    id: 'editor',
    category: 'Apps',
    description: 'Launch Codium Editor (CodeMirror 6)',
    nativeBind: 'SUPER + A',
    altFallback: 'Alt + C',
    leaderChord: 'c',
  },
  {
    id: 'close',
    category: 'Windows',
    description: 'Close focused window',
    nativeBind: 'SUPER + Q',
    altFallback: 'Alt + Q',
    leaderChord: 'q',
  },
  {
    id: 'ws-switch',
    category: 'Workspaces',
    description: 'Switch workspace 1–5 (or 1–10)',
    nativeBind: 'SUPER + 1..0',
    altFallback: 'Alt + 1..5',
    leaderChord: '1..5',
  },
  {
    id: 'ws-move',
    category: 'Workspaces',
    description: 'Move active window to workspace',
    nativeBind: 'SUPER + ALT + 1..0',
    altFallback: 'Alt + Shift + 1..5',
  },
  {
    id: 'focus-dir',
    category: 'Windows',
    description: 'Move focus directionally',
    nativeBind: 'SUPER + Arrows',
    altFallback: 'Alt + H/J/K/L or Arrows',
  },
  {
    id: 'swap-dir',
    category: 'Windows',
    description: 'Swap tiled window directionally',
    nativeBind: 'SUPER + Shift + Arrows',
    altFallback: 'Alt + Shift + H/J/K/L or Arrows',
  },
  {
    id: 'float',
    category: 'Windows',
    description: 'Toggle floating / tiled mode',
    nativeBind: 'SUPER + Alt + Space',
    altFallback: 'Alt + V',
    leaderChord: 'v',
  },
  {
    id: 'fullscreen',
    category: 'Windows',
    description: 'Toggle fullscreen (hide frame)',
    nativeBind: 'SUPER + F',
    altFallback: 'Alt + F',
    leaderChord: 'f',
  },
  {
    id: 'pip',
    category: 'Windows',
    description: 'Toggle bottom-right Picture-in-Picture',
    nativeBind: 'SUPER + Alt + \\',
    altFallback: 'Alt + Shift + P',
  },
  {
    id: 'group',
    category: 'Windows',
    description: 'Toggle tabbed window group',
    nativeBind: 'SUPER + ,',
    altFallback: 'Alt + ,',
  },
  {
    id: 'sysmon',
    category: 'Workspaces',
    description: 'Toggle btop System Monitor (special:sysmon)',
    nativeBind: 'Ctrl + Shift + Esc',
    altFallback: 'Alt + G',
    leaderChord: 'g',
  },
  {
    id: 'music',
    category: 'Workspaces',
    description: 'Toggle Music + Cava (special:music)',
    nativeBind: 'SUPER + M',
    altFallback: 'Alt + M',
    leaderChord: 'm',
  },
  {
    id: 'special',
    category: 'Workspaces',
    description: 'Toggle Scratchpad (special:special)',
    nativeBind: 'SUPER + S',
    altFallback: 'Alt + S',
    leaderChord: 's',
  },
  {
    id: 'dashboard',
    category: 'Shell & Drawers',
    description: 'Toggle Top Dashboard',
    nativeBind: 'Dashboard hover / shortcut',
    altFallback: 'Alt + D',
    leaderChord: 'd',
  },
  {
    id: 'sidebar',
    category: 'Shell & Drawers',
    description: 'Toggle Notification Sidebar',
    nativeBind: 'SUPER + N',
    altFallback: 'Alt + N',
    leaderChord: 'n',
  },
  {
    id: 'screenshot',
    category: 'Utilities',
    description: 'Area Screenshot Picker (PNG export)',
    nativeBind: 'Print / SUPER + Shift + S',
    altFallback: 'Alt + Shift + S',
    leaderChord: 'p',
  },
  {
    id: 'lock',
    category: 'Shell & Drawers',
    description: 'Lock Desktop Screen',
    nativeBind: 'SUPER + L',
    altFallback: 'Alt + Shift + L',
    leaderChord: 'l',
  },
  {
    id: 'session',
    category: 'Shell & Drawers',
    description: 'Open Session Power Menu',
    nativeBind: 'Ctrl + Alt + Delete',
    altFallback: 'Alt + Shift + Delete',
  },
  {
    id: 'cheatsheet',
    category: 'Utilities',
    description: 'Open Keyboard Shortcuts Reference',
    nativeBind: '—',
    altFallback: 'Alt + /',
    leaderChord: '?',
  },
];

export interface DesktopState {
  shell: ShellConfig;
  scheme: SchemeDefinition;
  wallpapers: WallpaperEntry[];
  activeWallpaperId: string;
  drawers: Record<DrawerName, boolean>;
  dashboardTab: number;
  activePopout: PopoutName | null;
  popoutAnchorY: number;
  areaPickerOpen: boolean;
  leaderActive: boolean;
  crtEasterEgg: boolean;
  tabVisible: boolean;

  volume: number;
  muted: boolean;
  sourceVolume: number;
  sourceMuted: boolean;
  brightness: number;
  wifiEnabled: boolean;
  bluetoothEnabled: boolean;
  dnd: boolean;
  keepAwake: boolean;
  gameMode: boolean;
  vpnConnected: boolean;

  musicPlaying: boolean;
  musicTrackIndex: number;
  musicProgressSec: number;

  toasts: ToastItem[];
  notifications: NotificationItem[];
  clipboard: ClipboardEntry[];
  launcherInitialQuery: string;

  updateShellConfig: (partial: Partial<ShellConfig>) => void;
  setScheme: (name: string, flavour?: string, mode?: SchemeMode, variant?: M3Variant) => Promise<void>;
  setMode: (mode: SchemeMode) => Promise<void>;
  setVariant: (variant: M3Variant) => Promise<void>;
  setWallpaper: (id: string) => Promise<void>;
  addCustomWallpaper: (name: string, dataUrl: string) => Promise<void>;

  setDrawer: (name: DrawerName, open: boolean, initialQuery?: string) => void;
  toggleDrawer: (name: DrawerName) => void;
  closeTransientDrawers: () => void;
  setDashboardTab: (idx: number) => void;
  setPopout: (name: PopoutName | null, anchorY?: number) => void;
  setAreaPickerOpen: (open: boolean) => void;
  setLeaderActive: (active: boolean) => void;
  setCrtEasterEgg: (enabled: boolean) => void;
  setTabVisible: (visible: boolean) => void;

  adjustVolume: (delta: number) => void;
  setVolume: (val: number) => void;
  toggleMute: () => void;
  setSourceVolume: (val: number) => void;
  toggleSourceMute: () => void;
  adjustBrightness: (delta: number) => void;
  setBrightness: (val: number) => void;
  toggleQuickState: (key: 'wifiEnabled' | 'bluetoothEnabled' | 'dnd' | 'keepAwake' | 'gameMode' | 'vpnConnected') => void;

  setMusicPlaying: (playing: boolean) => void;
  setMusicTrack: (index: number) => void;
  setMusicProgress: (sec: number) => void;

  pushToast: (toast: Omit<ToastItem, 'id' | 'createdAt'>) => string;
  dismissToast: (id: string) => void;
  pushNotification: (notif: Omit<NotificationItem, 'id' | 'timestamp' | 'read'>) => void;
  clearNotifications: () => void;
  pushClipboard: (text: string) => void;
}

const DESKTOP_PREFS_STORAGE_KEY = 'cel-desktop-prefs-v1';
const MAX_PERSISTED_DATA_URL_LEN = 1_500_000;

interface PersistedDesktopPrefs {
  scheme?: SchemeDefinition;
  activeWallpaperId?: string;
  customWallpapers?: WallpaperEntry[];
  shell?: ShellConfig;
}

function readPersistedPrefs(): PersistedDesktopPrefs {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(DESKTOP_PREFS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as PersistedDesktopPrefs;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function hasPersistedShellPrefs(): boolean {
  return Boolean(readPersistedPrefs().shell);
}

function writePersistedPrefs(next: PersistedDesktopPrefs): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const prev = readPersistedPrefs();
    const merged: PersistedDesktopPrefs = { ...prev, ...next };
    if (merged.customWallpapers) {
      merged.customWallpapers = merged.customWallpapers
        .filter((w) => w.isCustom && typeof w.src === 'string' && w.src.startsWith('data:') && w.src.length <= MAX_PERSISTED_DATA_URL_LEN)
        .slice(0, 4);
    }
    localStorage.setItem(DESKTOP_PREFS_STORAGE_KEY, JSON.stringify(merged));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

const persistedPrefs = readPersistedPrefs();
const initialCustomWallpapers = Array.isArray(persistedPrefs.customWallpapers)
  ? persistedPrefs.customWallpapers.filter((w) => w && w.isCustom && typeof w.src === 'string' && w.src.startsWith('data:'))
  : [];
const initialWallpapers = [...initialCustomWallpapers, ...BUILTIN_WALLPAPERS];
const initialWallpaperId =
  persistedPrefs.activeWallpaperId && initialWallpapers.some((w) => w.id === persistedPrefs.activeWallpaperId)
    ? persistedPrefs.activeWallpaperId
    : BUILTIN_WALLPAPERS[0].id;

const initialReducedMotion =
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const useDesktopStore = create<DesktopState>((set, get) => ({
  shell: persistedPrefs.shell
    ? { ...DEFAULT_SHELL_CONFIG, ...persistedPrefs.shell }
    : {
        ...DEFAULT_SHELL_CONFIG,
        reducedMotion: initialReducedMotion,
      },
  scheme: persistedPrefs.scheme ?? DEFAULT_SCHEME,
  wallpapers: initialWallpapers,
  activeWallpaperId: initialWallpaperId,
  drawers: {
    launcher: false,
    dashboard: false,
    sidebar: false,
    utilities: false,
    session: false,
    osd: false,
    lock: false,
  },
  dashboardTab: 0,
  activePopout: null,
  popoutAnchorY: 500,
  areaPickerOpen: false,
  leaderActive: false,
  crtEasterEgg: false,
  tabVisible: true,

  volume: 0.65,
  muted: false,
  sourceVolume: 0.8,
  sourceMuted: false,
  brightness: 0.9,
  wifiEnabled: true,
  bluetoothEnabled: true,
  dnd: false,
  keepAwake: false,
  gameMode: false,
  vpnConnected: false,

  musicPlaying: false,
  musicTrackIndex: 0,
  musicProgressSec: 0,

  toasts: [],
  notifications: [
    {
      id: 'notif-init-1',
      appName: 'caelestia-shell',
      summary: 'CachyOS + Hyprland Session Ready',
      body: 'Dynamic TonalSpot theme active from pokemon.mp4. Edit ~/.config/hypr/variables.lua to live-tune the compositor.',
      icon: 'auto_awesome',
      timestamp: Date.now(),
      read: false,
    },
  ],
  clipboard: [
    { id: 'clip-1', text: 'https://himanshugunwant.com', timestamp: Date.now() - 120000 },
    { id: 'clip-2', text: 'https://github.com/himanshu-gunwant', timestamp: Date.now() - 60000 },
  ],
  launcherInitialQuery: '',

  updateShellConfig: (partial) =>
    set((state) => {
      const shell = { ...state.shell, ...partial };
      applySchemeToDocument(state.scheme, useWmStore.getState().hypr, shell);
      writePersistedPrefs({ shell });
      return { shell };
    }),

  setScheme: async (name, flavour, mode, variant) => {
    const cur = get().scheme;
    const wall = get().wallpapers.find((w) => w.id === get().activeWallpaperId);
    const resolved = await resolveScheme(
      name,
      flavour ?? cur.flavour,
      mode ?? cur.mode,
      variant ?? cur.variant,
      wall?.seedHex ?? '#4f8074',
    );
    applySchemeToDocument(resolved, useWmStore.getState().hypr, get().shell);
    set({ scheme: resolved });
    writePersistedPrefs({ scheme: resolved });
  },

  setMode: async (mode) => {
    const cur = get().scheme;
    await get().setScheme(cur.name, cur.flavour, mode, cur.variant);
  },

  setVariant: async (variant) => {
    const cur = get().scheme;
    await get().setScheme('dynamic', 'default', cur.mode, variant);
  },

  setWallpaper: async (id) => {
    const wall = get().wallpapers.find((w) => w.id === id);
    if (!wall) return;
    set({ activeWallpaperId: id });
    writePersistedPrefs({ activeWallpaperId: id });
    if (get().scheme.name === 'dynamic') {
      const resolved = await resolveScheme(
        'dynamic',
        'default',
        get().scheme.mode,
        get().scheme.variant,
        wall.seedHex,
      );
      applySchemeToDocument(resolved, useWmStore.getState().hypr, get().shell);
      set({ scheme: resolved });
      writePersistedPrefs({ scheme: resolved, activeWallpaperId: id });
    }
    get().pushToast({
      title: 'Wallpaper Changed',
      message: wall.name,
      icon: 'wallpaper',
      severity: 'info',
    });
  },

  addCustomWallpaper: async (name, dataUrl) => {
    const cur = get().scheme;
    const extracted = await extractSchemeFromImageUrl(dataUrl, cur.mode, cur.variant);
    const entry: WallpaperEntry = {
      id: `custom-${Date.now()}`,
      name,
      kind: 'image',
      src: dataUrl,
      poster: dataUrl,
      seedHex: extracted.seedHex,
      isCustom: true,
    };
    const nextScheme: SchemeDefinition = {
      name: 'dynamic',
      flavour: 'default',
      mode: cur.mode,
      variant: cur.variant,
      colours: extracted.colours,
    };
    applySchemeToDocument(nextScheme, useWmStore.getState().hypr, get().shell);
    set((state) => {
      const wallpapers = [entry, ...state.wallpapers];
      writePersistedPrefs({
        customWallpapers: wallpapers.filter((w) => w.isCustom),
        activeWallpaperId: entry.id,
        scheme: nextScheme,
      });
      return {
        wallpapers,
        activeWallpaperId: entry.id,
        scheme: nextScheme,
      };
    });
    get().pushToast({
      title: 'Material 3 Theme Extracted',
      message: `Generated ${cur.variant} palette (${extracted.seedHex}) from ${name}`,
      icon: 'palette',
      severity: 'success',
    });
  },

  setDrawer: (name, open, initialQuery) =>
    set((state) => ({
      drawers: { ...state.drawers, [name]: open },
      launcherInitialQuery:
        name === 'launcher' && open && initialQuery !== undefined
          ? initialQuery
          : state.launcherInitialQuery,
      activePopout: open ? null : state.activePopout,
    })),

  toggleDrawer: (name) => {
    const next = !get().drawers[name];
    get().setDrawer(name, next, name === 'launcher' && next ? '' : undefined);
  },

  closeTransientDrawers: () =>
    set((state) => ({
      drawers: {
        ...state.drawers,
        launcher: false,
        dashboard: false,
        sidebar: false,
        utilities: false,
        session: false,
      },
      activePopout: null,
      leaderActive: false,
    })),

  setDashboardTab: (idx) => set({ dashboardTab: Math.max(0, Math.min(3, idx)) }),

  setPopout: (name, anchorY) =>
    set((state) => ({
      activePopout: name,
      popoutAnchorY: anchorY ?? state.popoutAnchorY,
    })),

  setAreaPickerOpen: (open) => set({ areaPickerOpen: open }),
  setLeaderActive: (active) => set({ leaderActive: active }),
  setCrtEasterEgg: (enabled) => set({ crtEasterEgg: enabled }),
  setTabVisible: (visible) => set({ tabVisible: visible }),

  adjustVolume: (delta) =>
    set((state) => ({
      volume: Math.min(1, Math.max(0, Number((state.volume + delta).toFixed(2)))),
      muted: false,
      drawers: { ...state.drawers, osd: true },
    })),
  setVolume: (val) =>
    set((state) => ({
      volume: Math.min(1, Math.max(0, val)),
      muted: val <= 0,
      drawers: { ...state.drawers, osd: true },
    })),
  toggleMute: () =>
    set((state) => ({
      muted: !state.muted,
      drawers: { ...state.drawers, osd: true },
    })),
  setSourceVolume: (val) =>
    set((state) => ({
      sourceVolume: Math.min(1, Math.max(0, val)),
      drawers: { ...state.drawers, osd: true },
    })),
  toggleSourceMute: () =>
    set((state) => ({
      sourceMuted: !state.sourceMuted,
      drawers: { ...state.drawers, osd: true },
    })),
  adjustBrightness: (delta) =>
    set((state) => ({
      brightness: Math.min(1, Math.max(0.25, Number((state.brightness + delta).toFixed(2)))),
      drawers: { ...state.drawers, osd: true },
    })),
  setBrightness: (val) =>
    set((state) => ({
      brightness: Math.min(1, Math.max(0.25, val)),
      drawers: { ...state.drawers, osd: true },
    })),
  toggleQuickState: (key) => set((state) => ({ [key]: !state[key] })),

  setMusicPlaying: (playing) => set({ musicPlaying: playing }),
  setMusicTrack: (index) => set({ musicTrackIndex: index, musicProgressSec: 0 }),
  setMusicProgress: (sec) => set({ musicProgressSec: sec }),

  pushToast: (toast) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    if (get().dnd && toast.severity === 'info') return id;
    const item: ToastItem = { ...toast, id, createdAt: Date.now() };
    const maxToasts = get().shell.maxToasts;
    set((state) => ({
      toasts: [...state.toasts.slice(-(maxToasts - 1)), item],
    }));
    const dur = toast.durationMs ?? 5200;
    if (dur > 0 && typeof window !== 'undefined') {
      window.setTimeout(() => {
        get().dismissToast(id);
      }, dur);
    }
    return id;
  },

  dismissToast: (id) =>
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    })),

  pushNotification: (notif) => {
    const item: NotificationItem = {
      ...notif,
      id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      timestamp: Date.now(),
      read: false,
    };
    set((state) => ({
      notifications: [item, ...state.notifications].slice(0, 40),
    }));
  },

  clearNotifications: () => set({ notifications: [] }),

  pushClipboard: (text) => {
    if (!text.trim()) return;
    set((state) => ({
      clipboard: [
        { id: `clip-${Date.now()}`, text, timestamp: Date.now() },
        ...state.clipboard.filter((c) => c.text !== text),
      ].slice(0, 25),
    }));
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
  },
}));
