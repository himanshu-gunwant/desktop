import { lazy, type ComponentType } from 'react';
import type { AppId, AppWindowProps, DesktopAppManifest } from '@/core/contracts';

type AppModuleLoader = () => Promise<{ default: ComponentType<AppWindowProps> }>;

function defineApp(
  loader: AppModuleLoader,
  manifest: Omit<DesktopAppManifest, 'component' | 'loader'>,
): DesktopAppManifest {
  return {
    ...manifest,
    loader,
    component: lazy(loader),
  };
}

export const APP_REGISTRY: DesktopAppManifest[] = [
  defineApp(() => import('@/apps/kitty/KittyApp'), {
    id: 'kitty',
    name: 'Kitty',
    genericName: 'Terminal Emulator',
    wmClass: 'kitty',
    icon: 'terminal',
    categories: ['System', 'TerminalEmulator'],
    keywords: ['terminal', 'fish', 'shell', 'bash', 'cli', 'fastfetch', 'kitty'],
    mobileLayout: 'fullscreen',
  }),
  defineApp(() => import('@/apps/thunar/ThunarApp'), {
    id: 'thunar',
    name: 'Thunar',
    genericName: 'File Manager',
    wmClass: 'thunar',
    icon: 'folder',
    categories: ['System', 'FileManager'],
    keywords: ['files', 'explorer', 'directory', 'thunar', 'folders'],
    mobileLayout: 'fullscreen',
  }),
  defineApp(() => import('@/apps/projects/ProjectsApp'), {
    id: 'projects',
    name: 'Projects · Zen',
    genericName: 'Portfolio & GitHub Browser',
    wmClass: 'zen-browser',
    icon: 'web',
    categories: ['Network', 'WebBrowser'],
    keywords: ['projects', 'portfolio', 'github', 'relay-x', 'paste', 'writing', 'himanshu', 'browser', 'zen', 'firefox'],
    mobileLayout: 'fullscreen',
  }),
  defineApp(() => import('@/apps/codium/CodiumApp'), {
    id: 'codium',
    name: 'Codium',
    genericName: 'Code & Dotfile Editor',
    wmClass: 'codium',
    icon: 'code',
    categories: ['Development', 'IDE', 'TextEditor'],
    keywords: ['editor', 'code', 'codemirror', 'dotfiles', 'lua', 'json', 'codium', 'vscode'],
    mobileLayout: 'fullscreen',
  }),
  defineApp(() => import('@/apps/btop/BtopApp'), {
    id: 'btop',
    name: 'btop',
    genericName: 'System Monitor',
    wmClass: 'btop',
    icon: 'monitor_heart',
    categories: ['System', 'Monitor'],
    keywords: ['btop', 'htop', 'processes', 'cpu', 'ram', 'sysmon', 'kill'],
    defaultRules: {
      workspace: 'special:sysmon',
      opaque: true,
      singleton: true,
    },
    mobileLayout: 'fullscreen',
  }),
  defineApp(() => import('@/apps/qalculate/QalculateApp'), {
    id: 'qalculate',
    name: 'Qalculate!',
    genericName: 'Scientific & Unit Calculator',
    wmClass: 'qalculate',
    icon: 'calculate',
    categories: ['Utility'],
    keywords: ['calc', 'calculator', 'math', 'units', 'qalc'],
    defaultRules: {
      floating: true,
      sizePercent: [34, 60],
    },
    mobileLayout: 'sheet',
  }),
  defineApp(() => import('@/apps/music/MusicApp'), {
    id: 'music',
    name: 'Music & Cava',
    genericName: 'Audio Player & Spectrum',
    wmClass: 'spotify',
    icon: 'queue_music',
    categories: ['AudioVideo', 'Music', 'Player'],
    keywords: ['music', 'cava', 'audio', 'visualizer', 'synth', 'spotify'],
    defaultRules: {
      workspace: 'special:music',
      singleton: true,
    },
    mobileLayout: 'fullscreen',
  }),
  defineApp(() => import('@/apps/nexus/NexusApp'), {
    id: 'nexus',
    name: 'Nexus Settings',
    genericName: 'Caelestia Shell & Hyprland Config',
    wmClass: 'org.quickshell',
    icon: 'settings',
    categories: ['Settings', 'DesktopSettings'],
    keywords: ['settings', 'wallpaper', 'theme', 'colors', 'scheme', 'hyprland', 'nexus', 'caelestia', 'performance'],
    defaultRules: {
      floating: true,
      sizePercent: [64, 76],
      singleton: true,
    },
    mobileLayout: 'fullscreen',
  }),
  defineApp(() => import('@/apps/shortcuts/ShortcutsApp'), {
    id: 'shortcuts',
    name: 'Keybindings',
    genericName: 'Hyprland & Fallback Shortcuts',
    wmClass: 'shortcuts',
    icon: 'keyboard',
    categories: ['Utility', 'Settings'],
    keywords: ['keys', 'shortcuts', 'keybinds', 'leader', 'help', 'cheatsheet'],
    defaultRules: {
      floating: true,
      sizePercent: [60, 72],
      singleton: true,
    },
    mobileLayout: 'sheet',
  }),
];

export const APP_MAP: Record<AppId, DesktopAppManifest> = Object.fromEntries(
  APP_REGISTRY.map((app) => [app.id, app]),
) as Record<AppId, DesktopAppManifest>;

export function getAppManifest(id: AppId): DesktopAppManifest {
  return APP_MAP[id];
}
