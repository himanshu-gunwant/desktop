import { parseCaelestiaShellJson, parseHyprVariablesLua } from '@/core/config/dotfileParser';
import { hasPersistedShellPrefs, useDesktopStore } from '@/core/services/desktopStore';
import { applySchemeToDocument } from '@/core/theme/themeEngine';
import { initVfs, subscribeVfsWrites, vfsExists, vfsReadText } from '@/core/vfs/vfs';
import { useWmStore } from '@/core/wm/store';

let bootstrapped = false;

export function syncDesktopFromDotfiles(options: { forceShell?: boolean } = {}): void {
  const wm = useWmStore.getState();
  const desk = useDesktopStore.getState();

  try {
    if (vfsExists('/home/himanshu/.config/hypr/variables.lua')) {
      const lua = vfsReadText('/home/himanshu/.config/hypr/variables.lua');
      wm.updateHyprConfig(parseHyprVariablesLua(lua, wm.hypr));
    }
    if (
      (options.forceShell || !hasPersistedShellPrefs()) &&
      vfsExists('/home/himanshu/.config/caelestia/shell.json')
    ) {
      const json = vfsReadText('/home/himanshu/.config/caelestia/shell.json');
      desk.updateShellConfig(parseCaelestiaShellJson(json, desk.shell));
    }
  } catch {
    // Ignore parse errors during transient edits
  }

  applySchemeToDocument(
    useDesktopStore.getState().scheme,
    useWmStore.getState().hypr,
    useDesktopStore.getState().shell,
  );
}

export function launchAppById(
  appId: Parameters<typeof useWmStore.getState> extends never
    ? never
    : import('@/core/contracts').AppId,
  launchArgs?: Record<string, string>,
  overrideWorkspace?: import('@/core/contracts').WorkspaceId,
): string {
  const manifestTitles: Record<import('@/core/contracts').AppId, [string, string]> = {
    kitty: ['kitty', 'kitty'],
    thunar: ['himanshu - Thunar', 'thunar'],
    codium: ['Codium — ~/.config', 'codium'],
    btop: ['btop', 'btop'],
    qalculate: ['Qalculate!', 'qalculate'],
    nexus: ['Caelestia Nexus', 'org.quickshell'],
    projects: ['Projects — Zen Browser', 'zen-browser'],
    music: ['Music & Cava', 'spotify'],
    shortcuts: ['Keybindings Reference', 'shortcuts'],
  };
  const [title, wmClass] = manifestTitles[appId];
  return useWmStore.getState().spawnWindow({
    appId,
    title,
    wmClass,
    workspace: overrideWorkspace,
    launchArgs,
  });
}

export async function bootstrapDesktop(): Promise<void> {
  if (bootstrapped) return;
  bootstrapped = true;

  const wm = useWmStore.getState();
  const desk = useDesktopStore.getState();

  applySchemeToDocument(desk.scheme, wm.hypr, desk.shell);

  await initVfs();
  syncDesktopFromDotfiles();

  useWmStore.subscribe((state, prev) => {
    if (state.hypr !== prev.hypr) {
      const deskState = useDesktopStore.getState();
      applySchemeToDocument(deskState.scheme, state.hypr, deskState.shell);
    }
  });

  subscribeVfsWrites((path, content) => {
    if (path === '/home/himanshu/.config/hypr/variables.lua') {
      const next = parseHyprVariablesLua(content, useWmStore.getState().hypr);
      useWmStore.getState().updateHyprConfig(next);
      applySchemeToDocument(
        useDesktopStore.getState().scheme,
        useWmStore.getState().hypr,
        useDesktopStore.getState().shell,
      );
      useDesktopStore.getState().pushToast({
        title: 'Hyprland Reloaded',
        message: 'Applied changes from ~/.config/hypr/variables.lua',
        icon: 'auto_awesome',
        severity: 'success',
      });
    } else if (path === '/home/himanshu/.config/caelestia/shell.json') {
      const next = parseCaelestiaShellJson(content, useDesktopStore.getState().shell);
      useDesktopStore.getState().updateShellConfig(next);
      useDesktopStore.getState().pushToast({
        title: 'Caelestia Reloaded',
        message: 'Applied changes from ~/.config/caelestia/shell.json',
        icon: 'tune',
        severity: 'success',
      });
    }
  });

  // Pre-stage Projects on Workspace 2 while keeping Workspace 1 completely empty & authentic
  const existingWindows = Object.values(useWmStore.getState().windows);
  if (!existingWindows.some((w) => w.workspace === 2 || w.appId === 'projects')) {
    useWmStore.getState().spawnWindow({
      appId: 'projects',
      title: 'Projects — Zen Browser',
      wmClass: 'zen-browser',
      workspace: 2,
      focusOnSpawn: false,
    });
  }

  // Subtle dismissible Caelestia welcome toast
  useDesktopStore.getState().pushToast({
    title: 'CachyOS · Hyprland Desktop',
    message: 'Press Alt+Space or click ✦ to launch · Workspace 2 holds Projects',
    icon: 'auto_awesome',
    severity: 'info',
    durationMs: 7500,
  });
}
