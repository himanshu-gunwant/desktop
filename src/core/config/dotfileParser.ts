import type { HyprConfig, ShellConfig } from '@/core/contracts';

export const DEFAULT_HYPR_CONFIG: HyprConfig = {
  workspaceGaps: 20,
  windowGapsIn: 5,
  windowGapsOut: 10,
  singleWindowGapsOut: 20,
  windowRounding: 15,
  windowBorderSize: 1,
  windowOpacity: 0.95,
  blurEnabled: true,
  blurSize: 8,
  preserveSplit: true,
  smartResizing: true,
  activeBorderAlpha: 0.9,
  inactiveBorderAlpha: 0.08,
};

export const DEFAULT_SHELL_CONFIG: ShellConfig = {
  barWidth: 60,
  borderThickness: 10,
  borderRounding: 22,
  transparencyEnabled: true,
  launcherShowOnHover: true,
  dashboardShowOnHover: true,
  sidebarEnabled: true,
  visualiserBars: 60,
  maxToasts: 3,
  reducedMotion: false,
  lowPerformanceMode: false,
  leaderKey: '\\',
  wallpaperFps: 15,
};

const clampNum = (val: number, min: number, max: number) =>
  Number.isFinite(val) ? Math.min(max, Math.max(min, val)) : min;

export function parseHyprVariablesLua(
  source: string,
  base: HyprConfig = DEFAULT_HYPR_CONFIG,
): Partial<HyprConfig> {
  const next: Partial<HyprConfig> = {};

  const numField = (key: keyof HyprConfig, min: number, max: number) => {
    const match = source.match(new RegExp(`\\b${key}\\s*=\\s*(-?\\d+(?:\\.\\d+)?)`));
    if (match) {
      next[key] = clampNum(Number.parseFloat(match[1]), min, max) as never;
    }
  };

  const boolField = (key: keyof HyprConfig) => {
    const match = source.match(new RegExp(`\\b${key}\\s*=\\s*(true|false)`));
    if (match) {
      next[key] = (match[1] === 'true') as never;
    }
  };

  numField('workspaceGaps', 0, 64);
  numField('windowGapsIn', 0, 48);
  numField('windowGapsOut', 0, 64);
  numField('singleWindowGapsOut', 0, 64);
  numField('windowRounding', 0, 36);
  numField('windowBorderSize', 0, 8);
  numField('windowOpacity', 0.4, 1);
  numField('blurSize', 0, 24);
  boolField('blurEnabled');
  boolField('preserveSplit');
  boolField('smartResizing');

  return { ...base, ...next };
}

export function parseCaelestiaShellJson(
  source: string,
  base: ShellConfig = DEFAULT_SHELL_CONFIG,
): Partial<ShellConfig> {
  try {
    const data = JSON.parse(source) as {
      appearance?: { transparency?: { enabled?: boolean } };
      launcher?: { showOnHover?: boolean };
      dashboard?: { showOnHover?: boolean };
      sidebar?: { enabled?: boolean };
      services?: { visualiserBars?: number };
      utilities?: { maxToasts?: number };
    };
    return {
      ...base,
      transparencyEnabled:
        typeof data.appearance?.transparency?.enabled === 'boolean'
          ? data.appearance.transparency.enabled
          : base.transparencyEnabled,
      launcherShowOnHover:
        typeof data.launcher?.showOnHover === 'boolean'
          ? data.launcher.showOnHover
          : base.launcherShowOnHover,
      dashboardShowOnHover:
        typeof data.dashboard?.showOnHover === 'boolean'
          ? data.dashboard.showOnHover
          : base.dashboardShowOnHover,
      sidebarEnabled:
        typeof data.sidebar?.enabled === 'boolean' ? data.sidebar.enabled : base.sidebarEnabled,
      visualiserBars:
        typeof data.services?.visualiserBars === 'number'
          ? clampNum(data.services.visualiserBars, 16, 120)
          : base.visualiserBars,
      maxToasts:
        typeof data.utilities?.maxToasts === 'number'
          ? clampNum(data.utilities.maxToasts, 1, 8)
          : base.maxToasts,
    };
  } catch {
    return {};
  }
}
