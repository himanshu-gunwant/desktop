import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ShortcutsApp } from '@/apps/shortcuts/ShortcutsApp';
import { DEFAULT_HYPR_CONFIG, DEFAULT_SHELL_CONFIG } from '@/core/config/dotfileParser';
import { KEYBIND_DESCRIPTORS, useDesktopStore } from '@/core/services/desktopStore';
import { useWmStore } from '@/core/wm/store';
import { KeybindManager } from '@/shell/KeybindManager';
import { LeaderHud } from '@/shell/LeaderHud';
import { MobilePocketShell } from '@/shell/MobilePocketShell';
import { WindowLayer } from '@/shell/WindowLayer';
import { launchAppById } from '@/core/services/bootstrap';

function resetStores() {
  useWmStore.setState({
    viewport: { width: 1920, height: 1080 },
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
  });

  useDesktopStore.setState({
    shell: { ...DEFAULT_SHELL_CONFIG, reducedMotion: true },
    drawers: {
      launcher: false,
      dashboard: false,
      sidebar: false,
      utilities: false,
      session: false,
      osd: false,
      lock: false,
    },
    activePopout: null,
    areaPickerOpen: false,
    leaderActive: false,
    crtEasterEgg: false,
    tabVisible: true,
    toasts: [],
  });
}

function dispatchPointer(
  target: EventTarget,
  type: 'pointerdown' | 'pointermove' | 'pointerup',
  init: MouseEventInit & { pointerId?: number; pointerType?: string } = {},
) {
  const Ctor = typeof window.PointerEvent === 'function' ? window.PointerEvent : MouseEvent;
  const event = new Ctor(type, {
    bubbles: true,
    cancelable: true,
    ...init,
  });
  target.dispatchEvent(event);
}

describe('WM Shell, KeybindManager, GroupBar, MobilePocketShell & ShortcutsApp', () => {
  beforeEach(() => {
    resetStores();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  describe('WindowLayer & WindowFrame', () => {
    it('renders windows on effective workspace plus pinned windows and applies Hyprland tokens', () => {
      const wm = useWmStore.getState();
      const id1 = wm.spawnWindow({
        appId: 'kitty',
        title: 'kitty',
        wmClass: 'kitty',
        workspace: 1,
      });
      const id2 = wm.spawnWindow({
        appId: 'thunar',
        title: 'thunar',
        wmClass: 'thunar',
        workspace: 1,
      });
      const idWs2 = wm.spawnWindow({
        appId: 'codium',
        title: 'codium',
        wmClass: 'codium',
        workspace: 2,
        focusOnSpawn: false,
      });

      const pinnedId = wm.spawnWindow({
        appId: 'qalculate',
        title: 'Qalculate!',
        wmClass: 'qalculate',
        workspace: 2,
        floating: true,
        focusOnSpawn: false,
      });
      useWmStore.getState().togglePin(pinnedId);

      render(<WindowLayer />);

      const layer = screen.getByTestId('window-layer');
      expect(layer.getAttribute('data-effective-workspace')).toBe('1');
      expect(screen.getByTestId(`window-frame-${id1}`)).toBeTruthy();
      expect(screen.getByTestId(`window-frame-${id2}`)).toBeTruthy();
      expect(screen.getByTestId(`window-frame-${pinnedId}`)).toBeTruthy();
      expect(screen.queryByTestId(`window-frame-${idWs2}`)).toBeNull();

      const focusedFrame = screen.getByTestId(`window-frame-${id2}`);
      const inactiveFrame = screen.getByTestId(`window-frame-${id1}`);
      expect(focusedFrame.style.borderRadius).toBe('var(--hypr-rounding)');
      expect(focusedFrame.style.border).toContain('var(--hypr-active-border)');
      expect(inactiveFrame.style.border).toContain('var(--hypr-inactive-border)');
      expect(focusedFrame.style.opacity).toBe('var(--hypr-opacity)');
      expect(focusedFrame.style.backdropFilter).toBe('blur(var(--hypr-blur-size))');
      expect(focusedFrame.style.boxShadow).toContain('var(--hypr-shadow-color)');
    });

    it('supports hover controls on tiled windows and always-visible titlebar drag/resize on floating windows', () => {
      const wm = useWmStore.getState();
      const tiledId = wm.spawnWindow({
        appId: 'kitty',
        title: 'kitty',
        wmClass: 'kitty',
      });
      const floatId = wm.spawnWindow({
        appId: 'qalculate',
        title: 'Qalculate!',
        wmClass: 'qalculate',
        floating: true,
      });

      const initialRect = { ...useWmStore.getState().windows[floatId].floatRect };
      render(<WindowLayer />);

      // Tiled controls stay hidden on body hover and reveal only on top-center strip hover
      const tiledFrame = screen.getByTestId(`window-frame-${tiledId}`);
      const tiledControls = screen.getByTestId(`window-controls-${tiledId}`);
      const tiledTopStrip = screen.getByTestId(`window-top-strip-${tiledId}`);
      expect(tiledControls.style.opacity).toBe('0');
      fireEvent.mouseEnter(tiledFrame);
      expect(tiledControls.style.opacity).toBe('0');
      fireEvent.mouseEnter(tiledTopStrip);
      expect(tiledControls.style.opacity).toBe('1');
      fireEvent.mouseLeave(tiledFrame);
      expect(tiledControls.style.opacity).toBe('0');

      const controls = screen.getByTestId(`window-controls-${floatId}`);
      expect(controls.style.opacity).toBe('1');

      // Drag floating window via its titlebar container
      const titlebar = screen.getByTestId(`window-titlebar-${floatId}`);
      act(() => {
        dispatchPointer(titlebar, 'pointerdown', { button: 0, clientX: 400, clientY: 200 });
        dispatchPointer(window, 'pointermove', { button: 0, clientX: 480, clientY: 260 });
        dispatchPointer(window, 'pointerup', { button: 0, clientX: 480, clientY: 260 });
      });

      const movedRect = useWmStore.getState().windows[floatId].floatRect;
      expect(movedRect.x).toBe(initialRect.x + 80);
      expect(movedRect.y).toBe(initialRect.y + 60);

      // Resize via SE handle and verify top reserved clamping via NW handle
      const seHandle = screen.getByTestId(`resize-handle-se-${floatId}`);
      act(() => {
        dispatchPointer(seHandle, 'pointerdown', { button: 0, clientX: 500, clientY: 500 });
        dispatchPointer(window, 'pointermove', { button: 0, clientX: 550, clientY: 540 });
        dispatchPointer(window, 'pointerup', { button: 0, clientX: 550, clientY: 540 });
      });
      const resizedRect = useWmStore.getState().windows[floatId].floatRect;
      expect(resizedRect.width).toBe(movedRect.width + 50);
      expect(resizedRect.height).toBe(movedRect.height + 40);

      const nwHandle = screen.getByTestId(`resize-handle-nw-${floatId}`);
      act(() => {
        dispatchPointer(nwHandle, 'pointerdown', { button: 0, clientX: 300, clientY: 200 });
        dispatchPointer(window, 'pointermove', { button: 0, clientX: 300, clientY: -500 });
        dispatchPointer(window, 'pointerup', { button: 0, clientX: 300, clientY: -500 });
      });
      expect(useWmStore.getState().windows[floatId].floatRect.y).toBe(10);
    });

    it('supports PiP, fullscreen, maximized, and proper z-index stacking across focused/pinned/fullscreen windows', () => {
      const wm = useWmStore.getState();
      const w1 = wm.spawnWindow({ appId: 'kitty', title: 'kitty', wmClass: 'kitty' });
      const w2 = wm.spawnWindow({ appId: 'thunar', title: 'thunar', wmClass: 'thunar' });

      useWmStore.getState().toggleFullscreen('maximized', w1);
      useWmStore.getState().togglePip(w2);

      render(<WindowLayer />);

      const pipFrame = screen.getByTestId(`window-frame-${w2}`);
      const maxFrame = screen.getByTestId(`window-frame-${w1}`);
      expect(pipFrame.getAttribute('data-pinned')).toBe('true');
      expect(pipFrame.getAttribute('data-floating')).toBe('true');
      expect(screen.getByText('PIN')).toBeTruthy();
      expect(Number(pipFrame.style.zIndex)).toBeGreaterThan(Number(maxFrame.style.zIndex));

      act(() => {
        useWmStore.getState().toggleFullscreen('fullscreen', w1);
      });
      expect(screen.getByTestId('window-layer').style.zIndex).toBe('5500');
      expect(maxFrame.style.borderRadius).toBe('0px');
      expect(maxFrame.style.width).toBe('1920px');
      expect(maxFrame.style.height).toBe('1080px');
      expect(Number(maxFrame.style.zIndex)).toBeGreaterThan(Number(pipFrame.style.zIndex));

      // Focusing an earlier fullscreen window should raise it above another fullscreen window
      act(() => {
        useWmStore.getState().toggleFullscreen('fullscreen', w2);
        useWmStore.getState().focusWindow(w1);
      });
      expect(Number(maxFrame.style.zIndex)).toBeGreaterThan(Number(pipFrame.style.zIndex));
    });
  });

  describe('GroupBar', () => {
    it('renders tabs with group.lua styling, switches tabs on click, locks, and ungroups', () => {
      const wm = useWmStore.getState();
      const w1 = wm.spawnWindow({ appId: 'kitty', title: 'kitty-1', wmClass: 'kitty' });
      const w2 = wm.spawnWindow({ appId: 'codium', title: 'codium-2', wmClass: 'codium' });
      useWmStore.getState().toggleGroup(w2);

      render(<WindowLayer />);

      const grpId = useWmStore.getState().windows[w1].groupId!;
      const frame1 = screen.getByTestId(`window-frame-${w1}`);
      const frame2 = screen.getByTestId(`window-frame-${w2}`);
      const bar = within(frame1).getByTestId(`group-bar-${grpId}`);
      expect(bar.style.height).toBe('25px');
      expect(bar.style.fontFamily).toBe('var(--font-mono)');

      const tab1 = within(frame1).getByTestId(`group-tab-${w1}`);
      const tab2 = within(frame1).getByTestId(`group-tab-${w2}`);
      expect(tab1.getAttribute('aria-selected')).toBe('true');
      expect(tab2.getAttribute('aria-selected')).toBe('false');
      expect(tab1.style.backgroundColor).toBe('var(--m3-primary)');
      expect(tab2.style.backgroundColor).toBe('var(--m3-outline)');

      expect(frame2.style.display).toBe('none');
      fireEvent.click(tab2);
      expect(useWmStore.getState().groups[grpId].activeWindowId).toBe(w2);
      expect(frame2.style.display).toBe('flex');
      expect(frame1.style.display).toBe('none');

      fireEvent.click(within(frame2).getByLabelText('Lock group'));
      expect(useWmStore.getState().groups[grpId].locked).toBe(true);

      fireEvent.click(within(frame2).getByLabelText('Ungroup active window'));
      expect(Object.keys(useWmStore.getState().groups)).toHaveLength(0);
      expect(frame1.style.display).toBe('flex');
      expect(frame2.style.display).toBe('flex');
    });
  });

  describe('KeybindManager & LeaderHud', () => {
    it('handles Alt fallback layer, Meta tap-release, and does not open launcher after Super+Pointer drag', () => {
      const floatId = useWmStore.getState().spawnWindow({
        appId: 'qalculate',
        title: 'Qalculate!',
        wmClass: 'qalculate',
        floating: true,
      });

      render(
        <>
          <KeybindManager />
          <WindowLayer />
          <LeaderHud />
        </>,
      );

      fireEvent.keyDown(window, { key: ' ', code: 'Space', altKey: true });
      expect(useDesktopStore.getState().drawers.launcher).toBe(true);

      fireEvent.keyDown(window, { key: 'Escape' });
      expect(useDesktopStore.getState().drawers.launcher).toBe(false);

      fireEvent.keyDown(window, { key: '2', code: 'Digit2', altKey: true });
      expect(useWmStore.getState().activeWorkspace).toBe(2);
      fireEvent.keyDown(window, { key: '1', code: 'Digit1', altKey: true });
      expect(useWmStore.getState().activeWorkspace).toBe(1);

      fireEvent.keyDown(window, { key: 'Meta', code: 'MetaLeft', metaKey: true });
      fireEvent.keyUp(window, { key: 'Meta', code: 'MetaLeft' });
      expect(useDesktopStore.getState().drawers.launcher).toBe(true);
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(useDesktopStore.getState().drawers.launcher).toBe(false);

      const frame = screen.getByTestId(`window-frame-${floatId}`);
      act(() => {
        fireEvent.keyDown(window, { key: 'Meta', code: 'MetaLeft', metaKey: true });
        dispatchPointer(frame, 'pointerdown', {
          button: 0,
          metaKey: true,
          clientX: 400,
          clientY: 300,
        });
        dispatchPointer(window, 'pointermove', {
          button: 0,
          metaKey: true,
          clientX: 450,
          clientY: 340,
        });
        dispatchPointer(window, 'pointerup', {
          button: 0,
          metaKey: true,
          clientX: 450,
          clientY: 340,
        });
        fireEvent.keyUp(window, { key: 'Meta', code: 'MetaLeft' });
      });
      expect(useDesktopStore.getState().drawers.launcher).toBe(false);
    });

    it('guards backslash Leader key inside inputs/xterm/CodeMirror while allowing Alt+; everywhere', () => {
      vi.useFakeTimers();

      render(
        <div>
          <KeybindManager />
          <LeaderHud />
          <input data-testid="plain-input" />
          <div className="xterm">
            <textarea data-testid="xterm-input" />
          </div>
          <div className="cm-editor">
            <div className="cm-content" contentEditable="true" data-testid="cm-input" />
          </div>
        </div>,
      );

      for (const testId of ['plain-input', 'xterm-input', 'cm-input']) {
        const el = screen.getByTestId(testId);
        el.focus();
        fireEvent.keyDown(el, { key: '\\', code: 'Backslash' });
        expect(useDesktopStore.getState().leaderActive).toBe(false);
        expect(screen.queryByTestId('leader-hud')).toBeNull();
      }

      const inputEl = screen.getByTestId('plain-input');
      inputEl.focus();
      fireEvent.keyDown(inputEl, { key: ';', code: 'Semicolon', altKey: true });
      expect(useDesktopStore.getState().leaderActive).toBe(true);
      expect(screen.getByTestId('leader-hud')).toBeTruthy();

      act(() => {
        vi.advanceTimersByTime(2050);
      });
      expect(useDesktopStore.getState().leaderActive).toBe(false);
      expect(screen.queryByTestId('leader-hud')).toBeNull();

      (document.activeElement as HTMLElement | null)?.blur?.();
      fireEvent.keyDown(window, { key: '\\', code: 'Backslash' });
      expect(useDesktopStore.getState().leaderActive).toBe(true);
      fireEvent.keyDown(window, { key: 't', code: 'KeyT' });
      expect(useDesktopStore.getState().leaderActive).toBe(false);
      expect(Object.values(useWmStore.getState().windows).some((w) => w.appId === 'kitty')).toBe(
        true,
      );
    });

    it('unlocks CRT Easter egg via Konami sequence outside inputs', () => {
      render(<KeybindManager />);
      const seq = [
        'ArrowUp',
        'ArrowUp',
        'ArrowDown',
        'ArrowDown',
        'ArrowLeft',
        'ArrowRight',
        'ArrowLeft',
        'ArrowRight',
        'b',
        'a',
      ];
      for (const key of seq) {
        fireEvent.keyDown(window, { key });
      }
      expect(useDesktopStore.getState().crtEasterEgg).toBe(true);
    });
  });

  describe('MobilePocketShell & ShortcutsApp', () => {
    it('renders Pocket Shell empty pill, sheet apps, workspace switcher, and supports swipe cycling', () => {
      useWmStore.getState().setViewport(390, 844, [0, 0, 0, 56]);

      render(<MobilePocketShell />);
      expect(screen.getByTestId('mobile-quick-open-pill')).toBeTruthy();

      let qalcId = '';
      act(() => {
        qalcId = useWmStore.getState().spawnWindow({
          appId: 'qalculate',
          title: 'Qalculate!',
          wmClass: 'qalculate',
        });
      });
      expect(screen.getByTestId(`mobile-window-${qalcId}`).style.height).toBe('84%');

      let kittyId = '';
      act(() => {
        kittyId = useWmStore.getState().spawnWindow({
          appId: 'kitty',
          title: 'kitty',
          wmClass: 'kitty',
        });
      });
      expect(screen.getByTestId(`mobile-window-${kittyId}`).style.height).toBe('100%');

      const deck = screen.getByTestId('mobile-window-deck');
      act(() => {
        dispatchPointer(deck, 'pointerdown', { pointerType: 'mouse', clientX: 40, clientY: 300 });
        dispatchPointer(deck, 'pointerup', { pointerType: 'mouse', clientX: 160, clientY: 300 });
      });
      expect(useWmStore.getState().focusedWindowId).toBe(qalcId);

      fireEvent.click(screen.getByTestId('mobile-dock-workspaces'));
      expect(screen.getByTestId('mobile-workspaces-popover')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: /^7/ }));
      expect(useWmStore.getState().activeWorkspace).toBe(7);
      expect(screen.getByTestId('mobile-ws-7')).toBeTruthy();
    });

    it('renders ShortcutsApp descriptors, filters by search and category, and triggers actions', () => {
      render(<ShortcutsApp windowId="win-shortcuts" />);

      expect(screen.getByTestId('shortcuts-app')).toBeTruthy();
      expect(screen.getByTestId(`shortcut-row-${KEYBIND_DESCRIPTORS[0].id}`)).toBeTruthy();

      const search = screen.getByTestId('shortcuts-search');
      fireEvent.change(search, { target: { value: 'Picture-in-Picture' } });
      expect(screen.getByTestId('shortcut-row-pip')).toBeTruthy();
      expect(screen.queryByTestId('shortcut-row-terminal')).toBeNull();

      fireEvent.change(search, { target: { value: '' } });
      fireEvent.click(screen.getByRole('button', { name: 'Shell & Drawers' }));
      expect(screen.getByTestId('shortcut-row-launcher')).toBeTruthy();
      expect(screen.queryByTestId('shortcut-row-pip')).toBeNull();

      fireEvent.click(screen.getByTestId('shortcut-trigger-launcher'));
      expect(useDesktopStore.getState().drawers.launcher).toBe(true);
    });

    it('preserves APP_RULES floating/special defaults and exits activeSpecial when spawning a normal window', () => {
      const qalcId = launchAppById('qalculate');
      const nexusId = launchAppById('nexus');
      const shortcutsId = launchAppById('shortcuts');
      const wmState = useWmStore.getState();

      expect(wmState.windows[qalcId].floating).toBe(true);
      expect(wmState.windows[nexusId].floating).toBe(true);
      expect(wmState.windows[shortcutsId].floating).toBe(true);

      const btopId = launchAppById('btop');
      expect(useWmStore.getState().windows[btopId].workspace).toBe('special:sysmon');
      expect(useWmStore.getState().activeSpecial).toBe('special:sysmon');

      const musicId = launchAppById('music');
      expect(useWmStore.getState().windows[musicId].workspace).toBe('special:music');
      expect(useWmStore.getState().activeSpecial).toBe('special:music');

      // Spawning a normal workspace app clears activeSpecial cleanly
      const kittyId = launchAppById('kitty');
      expect(useWmStore.getState().windows[kittyId].workspace).toBe(1);
      expect(useWmStore.getState().activeSpecial).toBeNull();
    });
  });
});
