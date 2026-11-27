import { create } from 'zustand';
import type {
  AppId,
  BspNode,
  FullscreenMode,
  HyprConfig,
  NormalWorkspaceId,
  Rect,
  SpecialWorkspaceId,
  WindowGroup,
  WindowState,
  WorkspaceId,
} from '@/core/contracts';
import { DEFAULT_HYPR_CONFIG } from '@/core/config/dotfileParser';
import {
  collectLeafIds,
  computeUsableArea,
  findDirectionalNeighbor,
  insertIntoBsp,
  removeFromBsp,
  resizeBspBranch,
  solveBspLayout,
  swapInBsp,
} from '@/core/wm/bsp';
import { computeCenteredFloatRect, computePipRect, getWindowRulesForApp } from '@/core/wm/rules';

export interface WmState {
  viewport: { width: number; height: number };
  reserved: [number, number, number, number];
  hypr: HyprConfig;
  activeWorkspace: NormalWorkspaceId;
  activeSpecial: SpecialWorkspaceId | null;
  focusedWindowId: string | null;
  windows: Record<string, WindowState>;
  bspTrees: Partial<Record<WorkspaceId, BspNode | null>>;
  groups: Record<string, WindowGroup>;
  floatZOrder: string[];
  nextPid: number;
  nextWinSeq: number;

  setViewport: (width: number, height: number, reserved?: [number, number, number, number]) => void;
  updateHyprConfig: (partial: Partial<HyprConfig>) => void;
  recomputeLayouts: () => void;

  spawnWindow: (opts: {
    appId: AppId;
    title: string;
    wmClass: string;
    workspace?: WorkspaceId;
    floating?: boolean;
    opaque?: boolean;
    sizePercent?: [number, number];
    launchArgs?: Record<string, string>;
    singleton?: boolean;
    focusOnSpawn?: boolean;
  }) => string;
  closeWindow: (windowId?: string) => void;
  closeWindowByPid: (pid: number) => boolean;
  focusWindow: (windowId: string | null) => void;
  focusDirection: (dir: 'left' | 'right' | 'up' | 'down') => void;
  swapDirection: (dir: 'left' | 'right' | 'up' | 'down') => void;
  cycleWindow: (reverse?: boolean) => void;

  setWorkspace: (ws: NormalWorkspaceId) => void;
  stepWorkspace: (delta: number) => void;
  toggleSpecialWorkspace: (name: SpecialWorkspaceId) => void;
  moveWindowToWorkspace: (ws: WorkspaceId, windowId?: string, follow?: boolean) => void;

  toggleFloating: (windowId?: string) => void;
  toggleFullscreen: (mode: Exclude<FullscreenMode, 'none'>, windowId?: string) => void;
  togglePin: (windowId?: string) => void;
  togglePip: (windowId?: string) => void;
  centerWindow: (windowId?: string) => void;
  normalizeWindow: (windowId?: string) => void;
  resizeActiveByPercent: (dx: number, dy: number) => void;
  setFloatingRect: (windowId: string, rect: Rect) => void;
  setWindowTitle: (windowId: string, title: string) => void;

  toggleGroup: (windowId?: string) => void;
  ungroupWindow: (windowId?: string) => void;
  cycleGroupTab: (reverse?: boolean, windowId?: string) => void;
  selectGroupTab: (groupId: string, windowId: string) => void;
  toggleGroupLock: (windowId?: string) => void;
}

function getEffectiveWorkspace(state: Pick<WmState, 'activeWorkspace' | 'activeSpecial'>): WorkspaceId {
  return state.activeSpecial ?? state.activeWorkspace;
}

function getWindowsOnWorkspace(windows: Record<string, WindowState>, ws: WorkspaceId): WindowState[] {
  return Object.values(windows).filter((w) => w.workspace === ws);
}

function computeAllRects(
  windows: Record<string, WindowState>,
  bspTrees: Partial<Record<WorkspaceId, BspNode | null>>,
  groups: Record<string, WindowGroup>,
  viewport: { width: number; height: number },
  reserved: [number, number, number, number],
  hypr: HyprConfig,
): Record<string, WindowState> {
  const usable = computeUsableArea(viewport.width, viewport.height, reserved);
  const next: Record<string, WindowState> = { ...windows };

  const workspaceIds = new Set<WorkspaceId>();
  for (const wsKey of Object.keys(bspTrees)) {
    workspaceIds.add((Number(wsKey) || wsKey) as WorkspaceId);
  }
  for (const w of Object.values(windows)) {
    workspaceIds.add(w.workspace);
  }

  for (const ws of workspaceIds) {
    const isSpecial = typeof ws === 'string' && ws.startsWith('special:');
    const solved = solveBspLayout(
      bspTrees[ws] ?? null,
      usable,
      hypr.windowGapsIn,
      hypr.windowGapsOut,
      hypr.singleWindowGapsOut,
      isSpecial,
    );

    for (const [winId, rect] of Object.entries(solved)) {
      const w = next[winId];
      if (!w) continue;
      if (w.groupId && groups[w.groupId]) {
        const grp = groups[w.groupId];
        for (const memberId of grp.windowIds) {
          if (next[memberId]) {
            next[memberId] = { ...next[memberId], tiledRect: rect };
          }
        }
      } else {
        next[winId] = { ...w, tiledRect: rect };
      }
    }
  }

  return next;
}

export const useWmStore = create<WmState>((set, get) => ({
  viewport: { width: typeof window !== 'undefined' ? window.innerWidth : 1920, height: typeof window !== 'undefined' ? window.innerHeight : 1080 },
  reserved: [60, 10, 10, 10],
  hypr: { ...DEFAULT_HYPR_CONFIG },
  activeWorkspace: 1,
  activeSpecial: null,
  focusedWindowId: null,
  windows: {},
  bspTrees: {},
  groups: {},
  floatZOrder: [],
  nextPid: 2400,
  nextWinSeq: 1,

  setViewport: (width, height, reserved) =>
    set((state) => {
      const nextReserved = reserved ?? state.reserved;
      const windows = computeAllRects(
        state.windows,
        state.bspTrees,
        state.groups,
        { width, height },
        nextReserved,
        state.hypr,
      );
      return { viewport: { width, height }, reserved: nextReserved, windows };
    }),

  updateHyprConfig: (partial) =>
    set((state) => {
      const hypr = { ...state.hypr, ...partial };
      const windows = computeAllRects(
        state.windows,
        state.bspTrees,
        state.groups,
        state.viewport,
        state.reserved,
        hypr,
      );
      return { hypr, windows };
    }),

  recomputeLayouts: () =>
    set((state) => ({
      windows: computeAllRects(
        state.windows,
        state.bspTrees,
        state.groups,
        state.viewport,
        state.reserved,
        state.hypr,
      ),
    })),

  spawnWindow: (opts) => {
    const state = get();
    const rules = getWindowRulesForApp(opts.appId, {
      floating: opts.floating,
      opaque: opts.opaque,
      sizePercent: opts.sizePercent,
      workspace: opts.workspace,
      singleton: opts.singleton,
    });

    if (rules.singleton) {
      const existing = Object.values(state.windows).find((w) => w.appId === opts.appId);
      if (existing) {
        set({
          activeWorkspace:
            typeof existing.workspace === 'number' ? existing.workspace : state.activeWorkspace,
          activeSpecial:
            typeof existing.workspace === 'string' ? existing.workspace : null,
          focusedWindowId: existing.id,
        });
        return existing.id;
      }
    }

    const fallbackWs =
      state.activeSpecial === 'special:special' ? 'special:special' : state.activeWorkspace;
    const targetWs = opts.workspace ?? rules.workspace ?? fallbackWs;
    const id = `win-${state.nextWinSeq}`;
    const pid = state.nextPid;
    const isFloating = rules.floating ?? false;
    const floatRect = computeCenteredFloatRect(
      state.viewport.width,
      state.viewport.height,
      state.reserved,
      rules.sizePercent ?? [55, 70],
    );

    const newWin: WindowState = {
      id,
      pid,
      appId: opts.appId,
      wmClass: opts.wmClass,
      title: opts.title,
      workspace: targetWs,
      floating: isFloating,
      pinned: rules.pinned ?? false,
      opaque: rules.opaque ?? false,
      fullscreen: 'none',
      groupId: null,
      floatRect,
      tiledRect: floatRect,
      minimized: false,
      createdAt: Date.now(),
      launchArgs: opts.launchArgs,
    };

    const nextWindows = { ...state.windows, [id]: newWin };
    const nextTrees = { ...state.bspTrees };
    let nextFloatZ = state.floatZOrder;

    if (!isFloating) {
      const currentFocus = state.focusedWindowId ? state.windows[state.focusedWindowId] : null;
      const anchor =
        currentFocus && currentFocus.workspace === targetWs && !currentFocus.floating
          ? currentFocus
          : null;
      nextTrees[targetWs] = insertIntoBsp(
        nextTrees[targetWs] ?? null,
        id,
        anchor?.id ?? null,
        anchor?.tiledRect,
      );
    } else {
      nextFloatZ = [...nextFloatZ, id];
    }

    const solvedWindows = computeAllRects(
      nextWindows,
      nextTrees,
      state.groups,
      state.viewport,
      state.reserved,
      state.hypr,
    );

    const focusOnSpawn = opts.focusOnSpawn ?? true;

    set({
      windows: solvedWindows,
      bspTrees: nextTrees,
      floatZOrder: nextFloatZ,
      nextPid: pid + 3,
      nextWinSeq: state.nextWinSeq + 1,
      focusedWindowId: focusOnSpawn ? id : state.focusedWindowId,
      activeWorkspace:
        focusOnSpawn && typeof targetWs === 'number' ? targetWs : state.activeWorkspace,
      activeSpecial: focusOnSpawn
        ? typeof targetWs === 'string'
          ? targetWs
          : null
        : state.activeSpecial,
    });

    return id;
  },

  closeWindow: (targetId) =>
    set((state) => {
      const id = targetId ?? state.focusedWindowId;
      if (!id || !state.windows[id]) return state;
      const win = state.windows[id];
      const nextWindows = { ...state.windows };
      delete nextWindows[id];

      const nextTrees = { ...state.bspTrees };
      const nextGroups = { ...state.groups };

      if (win.groupId && nextGroups[win.groupId]) {
        const grp = nextGroups[win.groupId];
        const remaining = grp.windowIds.filter((wid) => wid !== id);
        if (remaining.length <= 1) {
          if (remaining.length === 1) {
            const survivorId = remaining[0];
            if (nextWindows[survivorId]) {
              nextWindows[survivorId] = { ...nextWindows[survivorId], groupId: null };
            }
            nextTrees[win.workspace] = swapInBsp(
              nextTrees[win.workspace] ?? null,
              grp.activeWindowId,
              survivorId,
            );
          } else {
            nextTrees[win.workspace] = removeFromBsp(nextTrees[win.workspace] ?? null, id);
          }
          delete nextGroups[win.groupId];
        } else {
          const nextActive = grp.activeWindowId === id ? remaining[0] : grp.activeWindowId;
          if (grp.activeWindowId === id) {
            nextTrees[win.workspace] = swapInBsp(
              nextTrees[win.workspace] ?? null,
              id,
              nextActive,
            );
          }
          nextGroups[win.groupId] = {
            ...grp,
            windowIds: remaining,
            activeWindowId: nextActive,
          };
        }
      } else {
        nextTrees[win.workspace] = removeFromBsp(nextTrees[win.workspace] ?? null, id);
      }

      const nextFloatZ = state.floatZOrder.filter((fid) => fid !== id);
      const solved = computeAllRects(
        nextWindows,
        nextTrees,
        nextGroups,
        state.viewport,
        state.reserved,
        state.hypr,
      );

      let nextFocus: string | null = state.focusedWindowId === id ? null : state.focusedWindowId;
      if (!nextFocus) {
        const curWs = getEffectiveWorkspace(state);
        const candidates = getWindowsOnWorkspace(solved, curWs);
        nextFocus = candidates.at(-1)?.id ?? null;
      }

      return {
        windows: solved,
        bspTrees: nextTrees,
        groups: nextGroups,
        floatZOrder: nextFloatZ,
        focusedWindowId: nextFocus,
      };
    }),

  closeWindowByPid: (pid) => {
    const win = Object.values(get().windows).find((w) => w.pid === pid);
    if (!win) return false;
    get().closeWindow(win.id);
    return true;
  },

  focusWindow: (windowId) =>
    set((state) => {
      if (!windowId || !state.windows[windowId]) {
        return { focusedWindowId: null };
      }
      const win = state.windows[windowId];
      const nextFloatZ = win.floating
        ? [...state.floatZOrder.filter((id) => id !== windowId), windowId]
        : state.floatZOrder;
      return { focusedWindowId: windowId, floatZOrder: nextFloatZ };
    }),

  focusDirection: (dir) =>
    set((state) => {
      const curId = state.focusedWindowId;
      if (!curId || !state.windows[curId]) return state;
      const ws = getEffectiveWorkspace(state);
      const rects: Record<string, Rect> = {};
      for (const w of getWindowsOnWorkspace(state.windows, ws)) {
        if (w.groupId && state.groups[w.groupId]?.activeWindowId !== w.id) continue;
        rects[w.id] = w.floating ? w.floatRect : w.tiledRect;
      }
      const neighbor = findDirectionalNeighbor(rects, curId, dir);
      return neighbor ? { focusedWindowId: neighbor } : state;
    }),

  swapDirection: (dir) =>
    set((state) => {
      const curId = state.focusedWindowId;
      if (!curId || !state.windows[curId] || state.windows[curId].floating) return state;
      const ws = getEffectiveWorkspace(state);
      const rects: Record<string, Rect> = {};
      for (const w of getWindowsOnWorkspace(state.windows, ws)) {
        if (w.floating) continue;
        if (w.groupId && state.groups[w.groupId]?.activeWindowId !== w.id) continue;
        rects[w.id] = w.tiledRect;
      }
      const neighbor = findDirectionalNeighbor(rects, curId, dir);
      if (!neighbor) return state;
      const nextTrees = {
        ...state.bspTrees,
        [ws]: swapInBsp(state.bspTrees[ws] ?? null, curId, neighbor),
      };
      const windows = computeAllRects(
        state.windows,
        nextTrees,
        state.groups,
        state.viewport,
        state.reserved,
        state.hypr,
      );
      return { bspTrees: nextTrees, windows };
    }),

  cycleWindow: (reverse = false) =>
    set((state) => {
      const ws = getEffectiveWorkspace(state);
      const list = getWindowsOnWorkspace(state.windows, ws);
      if (list.length === 0) return state;
      const idx = list.findIndex((w) => w.id === state.focusedWindowId);
      const nextIdx =
        idx === -1 ? 0 : (idx + (reverse ? -1 : 1) + list.length) % list.length;
      const target = list[nextIdx];
      return {
        focusedWindowId: target.id,
        floatZOrder: target.floating
          ? [...state.floatZOrder.filter((id) => id !== target.id), target.id]
          : state.floatZOrder,
      };
    }),

  setWorkspace: (ws) =>
    set((state) => {
      const wsWindows = getWindowsOnWorkspace(state.windows, ws);
      const pinned = Object.values(state.windows).find((w) => w.pinned);
      const nextFocused = wsWindows.at(-1)?.id ?? pinned?.id ?? null;
      return {
        activeWorkspace: ws,
        activeSpecial: null,
        focusedWindowId: nextFocused,
      };
    }),

  stepWorkspace: (delta) => {
    const cur = get().activeWorkspace;
    const next = Math.min(10, Math.max(1, cur + delta)) as NormalWorkspaceId;
    get().setWorkspace(next);
  },

  toggleSpecialWorkspace: (specialWs) =>
    set((state) => {
      if (state.activeSpecial === specialWs) {
        const normalWins = getWindowsOnWorkspace(state.windows, state.activeWorkspace);
        return {
          activeSpecial: null,
          focusedWindowId: normalWins.at(-1)?.id ?? null,
        };
      }
      const specWins = getWindowsOnWorkspace(state.windows, specialWs);
      return {
        activeSpecial: specialWs,
        focusedWindowId: specWins.at(-1)?.id ?? null,
      };
    }),

  moveWindowToWorkspace: (targetWs, targetId, follow = true) =>
    set((state) => {
      const id = targetId ?? state.focusedWindowId;
      if (!id || !state.windows[id]) return state;
      const win = state.windows[id];
      if (win.workspace === targetWs) return state;

      const nextTrees = { ...state.bspTrees };
      if (!win.floating) {
        nextTrees[win.workspace] = removeFromBsp(nextTrees[win.workspace] ?? null, id);
        nextTrees[targetWs] = insertIntoBsp(nextTrees[targetWs] ?? null, id, null);
      }

      const nextWindows = {
        ...state.windows,
        [id]: { ...win, workspace: targetWs, groupId: null, pinned: false },
      };

      const solved = computeAllRects(
        nextWindows,
        nextTrees,
        state.groups,
        state.viewport,
        state.reserved,
        state.hypr,
      );

      return {
        windows: solved,
        bspTrees: nextTrees,
        activeWorkspace:
          follow && typeof targetWs === 'number' ? targetWs : state.activeWorkspace,
        activeSpecial:
          follow && typeof targetWs === 'string' ? targetWs : follow ? null : state.activeSpecial,
        focusedWindowId: follow ? id : getWindowsOnWorkspace(solved, getEffectiveWorkspace(state)).at(-1)?.id ?? null,
      };
    }),

  toggleFloating: (targetId) =>
    set((state) => {
      const id = targetId ?? state.focusedWindowId;
      if (!id || !state.windows[id]) return state;
      const win = state.windows[id];
      const nextFloating = !win.floating;
      const nextTrees = { ...state.bspTrees };

      let floatRect = win.floatRect;
      let nextFloatZ = state.floatZOrder;

      if (nextFloating) {
        nextTrees[win.workspace] = removeFromBsp(nextTrees[win.workspace] ?? null, id);
        floatRect = computeCenteredFloatRect(
          state.viewport.width,
          state.viewport.height,
          state.reserved,
          [55, 70],
        );
        nextFloatZ = [...nextFloatZ.filter((fid) => fid !== id), id];
      } else {
        nextTrees[win.workspace] = insertIntoBsp(nextTrees[win.workspace] ?? null, id, null);
        nextFloatZ = nextFloatZ.filter((fid) => fid !== id);
      }

      const nextWindows = {
        ...state.windows,
        [id]: {
          ...win,
          floating: nextFloating,
          pinned: nextFloating ? win.pinned : false,
          fullscreen: 'none' as FullscreenMode,
          floatRect,
        },
      };

      return {
        windows: computeAllRects(
          nextWindows,
          nextTrees,
          state.groups,
          state.viewport,
          state.reserved,
          state.hypr,
        ),
        bspTrees: nextTrees,
        floatZOrder: nextFloatZ,
      };
    }),

  toggleFullscreen: (mode, targetId) =>
    set((state) => {
      const id = targetId ?? state.focusedWindowId;
      if (!id || !state.windows[id]) return state;
      const win = state.windows[id];
      const nextMode: FullscreenMode = win.fullscreen === mode ? 'none' : mode;
      return {
        windows: {
          ...state.windows,
          [id]: { ...win, fullscreen: nextMode },
        },
      };
    }),

  togglePin: (targetId) =>
    set((state) => {
      const id = targetId ?? state.focusedWindowId;
      if (!id || !state.windows[id]) return state;
      const win = state.windows[id];
      if (!win.floating) return state;
      return {
        windows: {
          ...state.windows,
          [id]: { ...win, pinned: !win.pinned },
        },
      };
    }),

  togglePip: (targetId) => {
    const state = get();
    const id = targetId ?? state.focusedWindowId;
    if (!id || !state.windows[id]) return;
    const win = state.windows[id];
    if (!win.floating) {
      get().toggleFloating(id);
    }
    const latest = get().windows[id];
    if (!latest) return;
    const pipRect = computePipRect(
      get().viewport.width,
      get().viewport.height,
      latest.floating ? latest.floatRect : latest.tiledRect,
    );
    set((s) => ({
      windows: {
        ...s.windows,
        [id]: {
          ...s.windows[id],
          floating: true,
          pinned: true,
          fullscreen: 'none',
          floatRect: pipRect,
        },
      },
    }));
  },

  centerWindow: (targetId) =>
    set((state) => {
      const id = targetId ?? state.focusedWindowId;
      if (!id || !state.windows[id] || !state.windows[id].floating) return state;
      const win = state.windows[id];
      const usable = computeUsableArea(
        state.viewport.width,
        state.viewport.height,
        state.reserved,
      );
      const floatRect: Rect = {
        ...win.floatRect,
        x: Math.round(usable.x + (usable.width - win.floatRect.width) / 2),
        y: Math.round(usable.y + (usable.height - win.floatRect.height) / 2),
      };
      return {
        windows: { ...state.windows, [id]: { ...win, floatRect } },
      };
    }),

  normalizeWindow: (targetId) =>
    set((state) => {
      const id = targetId ?? state.focusedWindowId;
      if (!id || !state.windows[id] || !state.windows[id].floating) return state;
      const floatRect = computeCenteredFloatRect(
        state.viewport.width,
        state.viewport.height,
        state.reserved,
        [55, 70],
      );
      return {
        windows: {
          ...state.windows,
          [id]: { ...state.windows[id], floatRect },
        },
      };
    }),

  resizeActiveByPercent: (dx, dy) =>
    set((state) => {
      const id = state.focusedWindowId;
      if (!id || !state.windows[id]) return state;
      const win = state.windows[id];
      if (win.floating) {
        const w = Math.max(260, Math.round(win.floatRect.width * (1 + dx / 100)));
        const h = Math.max(180, Math.round(win.floatRect.height * (1 + dy / 100)));
        return {
          windows: {
            ...state.windows,
            [id]: { ...win, floatRect: { ...win.floatRect, width: w, height: h } },
          },
        };
      }
      const nextTrees = {
        ...state.bspTrees,
        [win.workspace]: resizeBspBranch(state.bspTrees[win.workspace] ?? null, id, dx, dy),
      };
      return {
        bspTrees: nextTrees,
        windows: computeAllRects(
          state.windows,
          nextTrees,
          state.groups,
          state.viewport,
          state.reserved,
          state.hypr,
        ),
      };
    }),

  setFloatingRect: (windowId, rect) =>
    set((state) => {
      const win = state.windows[windowId];
      if (!win) return state;
      return {
        windows: {
          ...state.windows,
          [windowId]: { ...win, floatRect: rect },
        },
      };
    }),

  setWindowTitle: (windowId, title) =>
    set((state) => {
      const win = state.windows[windowId];
      if (!win) return state;
      return {
        windows: { ...state.windows, [windowId]: { ...win, title } },
      };
    }),

  toggleGroup: (targetId) =>
    set((state) => {
      const id = targetId ?? state.focusedWindowId;
      if (!id || !state.windows[id] || state.windows[id].floating) return state;
      const win = state.windows[id];
      if (win.groupId) {
        return state;
      }
      const ws = win.workspace;
      const tiledSiblings = getWindowsOnWorkspace(state.windows, ws).filter(
        (w) => !w.floating && w.id !== id,
      );
      if (tiledSiblings.length === 0) {
        const grpId = `grp-${Date.now()}`;
        return {
          groups: {
            ...state.groups,
            [grpId]: { id: grpId, workspace: ws, windowIds: [id], activeWindowId: id, locked: false },
          },
          windows: {
            ...state.windows,
            [id]: { ...win, groupId: grpId },
          },
        };
      }

      // Merge current window into an existing group or form a tabbed pair with nearest tiled sibling
      const existingGrp = Object.values(state.groups).find((g) => g.workspace === ws && !g.locked);
      if (existingGrp) {
        const nextTrees = {
          ...state.bspTrees,
          [ws]: removeFromBsp(state.bspTrees[ws] ?? null, id),
        };
        const nextGroups = {
          ...state.groups,
          [existingGrp.id]: {
            ...existingGrp,
            windowIds: [...existingGrp.windowIds, id],
            activeWindowId: id,
          },
        };
        const nextWindows = {
          ...state.windows,
          [id]: { ...win, groupId: existingGrp.id },
        };
        // Swap BSP leaf to newly activated tab
        nextTrees[ws] = swapInBsp(nextTrees[ws] ?? null, existingGrp.activeWindowId, id);
        return {
          groups: nextGroups,
          bspTrees: nextTrees,
          windows: computeAllRects(
            nextWindows,
            nextTrees,
            nextGroups,
            state.viewport,
            state.reserved,
            state.hypr,
          ),
        };
      }

      const partner = tiledSiblings[0];
      const grpId = `grp-${Date.now()}`;
      const nextTrees = {
        ...state.bspTrees,
        [ws]: removeFromBsp(state.bspTrees[ws] ?? null, id),
      };
      const nextGroups = {
        ...state.groups,
        [grpId]: {
          id: grpId,
          workspace: ws,
          windowIds: [partner.id, id],
          activeWindowId: partner.id,
          locked: false,
        },
      };
      const nextWindows = {
        ...state.windows,
        [partner.id]: { ...partner, groupId: grpId },
        [id]: { ...win, groupId: grpId },
      };
      return {
        groups: nextGroups,
        bspTrees: nextTrees,
        focusedWindowId: partner.id,
        windows: computeAllRects(
          nextWindows,
          nextTrees,
          nextGroups,
          state.viewport,
          state.reserved,
          state.hypr,
        ),
      };
    }),

  ungroupWindow: (targetId) =>
    set((state) => {
      const id = targetId ?? state.focusedWindowId;
      if (!id || !state.windows[id]) return state;
      const win = state.windows[id];
      if (!win.groupId || !state.groups[win.groupId]) return state;
      const grp = state.groups[win.groupId];
      const remaining = grp.windowIds.filter((wid) => wid !== id);
      const nextGroups = { ...state.groups };
      const nextWindows = { ...state.windows, [id]: { ...win, groupId: null } };
      const nextTrees = { ...state.bspTrees };

      if (remaining.length <= 1) {
        if (remaining.length === 1 && nextWindows[remaining[0]]) {
          nextWindows[remaining[0]] = { ...nextWindows[remaining[0]], groupId: null };
        }
        delete nextGroups[grp.id];
        if (grp.activeWindowId === id && remaining[0]) {
          nextTrees[win.workspace] = swapInBsp(nextTrees[win.workspace] ?? null, id, remaining[0]);
          nextTrees[win.workspace] = insertIntoBsp(nextTrees[win.workspace] ?? null, id, remaining[0]);
        } else {
          nextTrees[win.workspace] = insertIntoBsp(nextTrees[win.workspace] ?? null, id, remaining[0] ?? null);
        }
      } else {
        const nextActive = grp.activeWindowId === id ? remaining[0] : grp.activeWindowId;
        if (grp.activeWindowId === id) {
          nextTrees[win.workspace] = swapInBsp(nextTrees[win.workspace] ?? null, id, nextActive);
        }
        nextTrees[win.workspace] = insertIntoBsp(nextTrees[win.workspace] ?? null, id, nextActive);
        nextGroups[grp.id] = { ...grp, windowIds: remaining, activeWindowId: nextActive };
      }

      return {
        groups: nextGroups,
        bspTrees: nextTrees,
        windows: computeAllRects(
          nextWindows,
          nextTrees,
          nextGroups,
          state.viewport,
          state.reserved,
          state.hypr,
        ),
      };
    }),

  cycleGroupTab: (reverse = false, targetId) => {
    const state = get();
    const id = targetId ?? state.focusedWindowId;
    if (!id || !state.windows[id]) return;
    const grpId = state.windows[id].groupId;
    if (!grpId || !state.groups[grpId]) return;
    const grp = state.groups[grpId];
    const idx = grp.windowIds.indexOf(grp.activeWindowId);
    const nextIdx = (idx + (reverse ? -1 : 1) + grp.windowIds.length) % grp.windowIds.length;
    get().selectGroupTab(grpId, grp.windowIds[nextIdx]);
  },

  selectGroupTab: (groupId, windowId) =>
    set((state) => {
      const grp = state.groups[groupId];
      if (!grp || !grp.windowIds.includes(windowId) || grp.activeWindowId === windowId) return state;
      const prevActive = grp.activeWindowId;
      const nextTrees = {
        ...state.bspTrees,
        [grp.workspace]: swapInBsp(state.bspTrees[grp.workspace] ?? null, prevActive, windowId),
      };
      const nextGroups = {
        ...state.groups,
        [groupId]: { ...grp, activeWindowId: windowId },
      };
      return {
        groups: nextGroups,
        bspTrees: nextTrees,
        focusedWindowId: windowId,
        windows: computeAllRects(
          state.windows,
          nextTrees,
          nextGroups,
          state.viewport,
          state.reserved,
          state.hypr,
        ),
      };
    }),

  toggleGroupLock: (targetId) =>
    set((state) => {
      const id = targetId ?? state.focusedWindowId;
      if (!id || !state.windows[id]?.groupId) return state;
      const grpId = state.windows[id].groupId!;
      const grp = state.groups[grpId];
      if (!grp) return state;
      return {
        groups: { ...state.groups, [grpId]: { ...grp, locked: !grp.locked } },
      };
    }),
}));

export function selectHasVisibleWindowsOnActiveWorkspace(state: WmState): boolean {
  const ws = getEffectiveWorkspace(state);
  return Object.values(state.windows).some((w) => w.workspace === ws || w.pinned);
}

export function selectHasFullscreenOnActiveWorkspace(state: WmState): boolean {
  const ws = getEffectiveWorkspace(state);
  return Object.values(state.windows).some(
    (w) => (w.workspace === ws || w.pinned) && w.fullscreen === 'fullscreen',
  );
}

export function getBspLeafIdsForWorkspace(state: WmState, ws: WorkspaceId): string[] {
  return collectLeafIds(state.bspTrees[ws] ?? null);
}
