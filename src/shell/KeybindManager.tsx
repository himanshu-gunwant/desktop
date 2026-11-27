import React, { useEffect, useRef } from 'react';
import type { NormalWorkspaceId } from '@/core/contracts';
import { launchAppById } from '@/core/services/bootstrap';
import { useDesktopStore } from '@/core/services/desktopStore';
import { useWmStore } from '@/core/wm/store';

const KONAMI_SEQUENCE = [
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
] as const;

function isEditableElement(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    return true;
  }
  if (el instanceof HTMLElement && el.isContentEditable) {
    return true;
  }
  const attr = el.getAttribute('contenteditable');
  if (attr === 'true' || attr === '') {
    return true;
  }
  if (el.closest('.xterm, .cm-editor, [contenteditable="true"]')) {
    return true;
  }
  return false;
}

function digitFromEvent(e: KeyboardEvent): NormalWorkspaceId | null {
  const code = e.code ?? '';
  const key = e.key ?? '';
  if (/^Digit[1-9]$/.test(code)) {
    return Number(code.slice(5)) as NormalWorkspaceId;
  }
  if (code === 'Digit0') {
    return 10;
  }
  if (/^[1-9]$/.test(key)) {
    return Number(key) as NormalWorkspaceId;
  }
  if (key === '0') {
    return 10;
  }
  return null;
}

function isMetaKey(e: KeyboardEvent): boolean {
  return (
    e.key === 'Meta' ||
    e.key === 'OS' ||
    e.code === 'MetaLeft' ||
    e.code === 'MetaRight'
  );
}

function toggleAppOrSpecialWorkspace(
  appId: 'btop' | 'music',
  specialWs: 'special:sysmon' | 'special:music',
): void {
  const wm = useWmStore.getState();
  const desk = useDesktopStore.getState();
  desk.closeTransientDrawers();
  const exists = Object.values(wm.windows).some((w) => w.appId === appId);
  if (!exists) {
    launchAppById(appId);
  } else {
    wm.toggleSpecialWorkspace(specialWs);
  }
}

export function triggerKeybindById(id: string): void {
  const wm = useWmStore.getState();
  const desk = useDesktopStore.getState();

  switch (id) {
    case 'launcher':
      desk.toggleDrawer('launcher');
      break;
    case 'terminal':
      desk.closeTransientDrawers();
      launchAppById('kitty');
      break;
    case 'files':
      desk.closeTransientDrawers();
      launchAppById('thunar');
      break;
    case 'projects':
      desk.closeTransientDrawers();
      launchAppById('projects');
      break;
    case 'editor':
      desk.closeTransientDrawers();
      launchAppById('codium');
      break;
    case 'close':
      wm.closeWindow();
      break;
    case 'ws-switch': {
      const next = ((wm.activeWorkspace % 5) + 1) as NormalWorkspaceId;
      wm.setWorkspace(next);
      break;
    }
    case 'ws-move': {
      const next = ((wm.activeWorkspace % 5) + 1) as NormalWorkspaceId;
      wm.moveWindowToWorkspace(next);
      break;
    }
    case 'focus-dir':
      wm.cycleWindow(false);
      break;
    case 'swap-dir':
      wm.swapDirection('right');
      break;
    case 'float':
      wm.toggleFloating();
      break;
    case 'fullscreen':
      wm.toggleFullscreen('fullscreen');
      break;
    case 'pip':
      wm.togglePip();
      break;
    case 'group':
      wm.toggleGroup();
      break;
    case 'sysmon':
      toggleAppOrSpecialWorkspace('btop', 'special:sysmon');
      break;
    case 'music':
      toggleAppOrSpecialWorkspace('music', 'special:music');
      break;
    case 'special':
      desk.closeTransientDrawers();
      wm.toggleSpecialWorkspace('special:special');
      break;
    case 'dashboard':
      desk.toggleDrawer('dashboard');
      break;
    case 'sidebar':
      desk.toggleDrawer('sidebar');
      break;
    case 'screenshot':
      desk.closeTransientDrawers();
      desk.setAreaPickerOpen(true);
      break;
    case 'lock':
      desk.closeTransientDrawers();
      desk.setDrawer('lock', true);
      break;
    case 'session':
      desk.toggleDrawer('session');
      break;
    case 'cheatsheet': {
      desk.closeTransientDrawers();
      const existing = Object.values(wm.windows).find((w) => w.appId === 'shortcuts');
      if (existing) {
        if (typeof existing.workspace === 'number') {
          wm.setWorkspace(existing.workspace);
        } else if (wm.activeSpecial !== existing.workspace) {
          wm.toggleSpecialWorkspace(existing.workspace);
        }
        wm.focusWindow(existing.id);
      } else {
        launchAppById('shortcuts');
      }
      break;
    }
    default:
      break;
  }
}

export const KeybindManager: React.FC = () => {
  const leaderActive = useDesktopStore((s) => s.leaderActive);
  const metaPressedAloneRef = useRef(false);
  const konamiIdxRef = useRef(0);

  useEffect(() => {
    if (!leaderActive) return;
    const timer = window.setTimeout(() => {
      useDesktopStore.getState().setLeaderActive(false);
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [leaderActive]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isMetaKey(e)) {
        if (!e.repeat) {
          metaPressedAloneRef.current = true;
        }
        return;
      }

      if (metaPressedAloneRef.current) {
        metaPressedAloneRef.current = false;
      }

      const desk = useDesktopStore.getState();
      const wm = useWmStore.getState();

      if (desk.drawers.lock) {
        return;
      }

      if (desk.areaPickerOpen) {
        if (e.key === 'Escape') {
          e.preventDefault();
          desk.setAreaPickerOpen(false);
        }
        return;
      }

      // Leader chord resolution
      if (desk.leaderActive) {
        if (
          e.key === 'Shift' ||
          e.key === 'Control' ||
          e.key === 'Alt' ||
          e.key === 'CapsLock'
        ) {
          return;
        }

        e.preventDefault();
        e.stopPropagation();

        if (e.key === 'Escape') {
          desk.setLeaderActive(false);
          return;
        }

        const lower = e.key.toLowerCase();
        if (!e.ctrlKey && !e.altKey && !e.metaKey) {
          const digit = digitFromEvent(e);
          if (digit && digit >= 1 && digit <= 5) {
            desk.setLeaderActive(false);
            wm.setWorkspace(digit);
            return;
          }
          if (e.code === 'Space' || e.key === ' ') {
            desk.setLeaderActive(false);
            triggerKeybindById('launcher');
            return;
          }
          if (e.key === '?' || (e.code === 'Slash' && e.shiftKey)) {
            desk.setLeaderActive(false);
            triggerKeybindById('cheatsheet');
            return;
          }
          const leaderMap: Record<string, string> = {
            t: 'terminal',
            e: 'files',
            b: 'projects',
            c: 'editor',
            q: 'close',
            f: 'fullscreen',
            v: 'float',
            g: 'sysmon',
            m: 'music',
            s: 'special',
            d: 'dashboard',
            n: 'sidebar',
            p: 'screenshot',
            l: 'lock',
          };
          const actionId = leaderMap[lower];
          desk.setLeaderActive(false);
          if (actionId) {
            triggerKeybindById(actionId);
          }
          return;
        }

        desk.setLeaderActive(false);
        return;
      }

      const targetEl = e.target instanceof Element ? e.target : null;
      const inEditable = isEditableElement(document.activeElement) || isEditableElement(targetEl);

      // Konami code Easter egg (only outside editable fields and without modifiers)
      if (!e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey && !inEditable) {
        const keyNorm = e.key.length === 1 ? e.key.toLowerCase() : e.key;
        const expected = KONAMI_SEQUENCE[konamiIdxRef.current];
        if (keyNorm === expected) {
          konamiIdxRef.current += 1;
          if (konamiIdxRef.current === KONAMI_SEQUENCE.length) {
            konamiIdxRef.current = 0;
            const nextCrt = !desk.crtEasterEgg;
            desk.setCrtEasterEgg(nextCrt);
            desk.pushToast({
              title: nextCrt ? 'CRT Phosphor Mode Active' : 'CRT Phosphor Mode Disabled',
              message: nextCrt
                ? 'Konami Easter egg unlocked!'
                : 'Restored crisp Caelestia display',
              icon: 'tv',
              severity: 'info',
            });
          }
        } else {
          konamiIdxRef.current = keyNorm === KONAMI_SEQUENCE[0] ? 1 : 0;
        }
      }

      // Leader key activation: `Alt + ;` anywhere, or `\` when not in editable/xterm/CodeMirror
      const leaderChar = desk.shell.leaderKey || '\\';
      if (
        e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.shiftKey &&
        (e.key === ';' || e.code === 'Semicolon')
      ) {
        e.preventDefault();
        e.stopPropagation();
        desk.setLeaderActive(true);
        return;
      }

      if (
        !e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.shiftKey &&
        !inEditable &&
        (e.key === leaderChar || (leaderChar === '\\' && e.code === 'Backslash'))
      ) {
        e.preventDefault();
        e.stopPropagation();
        desk.setLeaderActive(true);
        return;
      }

      // PrintScreen native screenshot
      if (!e.ctrlKey && !e.altKey && !e.metaKey && e.key === 'PrintScreen') {
        e.preventDefault();
        e.stopPropagation();
        triggerKeybindById('screenshot');
        return;
      }

      // Ctrl + Space -> Launcher
      if (
        e.ctrlKey &&
        !e.altKey &&
        !e.metaKey &&
        !e.shiftKey &&
        (e.code === 'Space' || e.key === ' ')
      ) {
        e.preventDefault();
        e.stopPropagation();
        triggerKeybindById('launcher');
        return;
      }

      // Ctrl + Shift + Escape -> Sysmon (btop)
      if (e.ctrlKey && e.shiftKey && !e.altKey && !e.metaKey && e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        triggerKeybindById('sysmon');
        return;
      }

      // Ctrl + Alt + Delete -> Session Menu
      if (e.ctrlKey && e.altKey && !e.metaKey && e.key === 'Delete') {
        e.preventDefault();
        e.stopPropagation();
        triggerKeybindById('session');
        return;
      }

      // Alt fallback layer
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        const lower = e.key.toLowerCase();
        const digit = digitFromEvent(e);

        if (!e.shiftKey) {
          if (e.code === 'Space' || e.key === ' ') {
            e.preventDefault();
            e.stopPropagation();
            triggerKeybindById('launcher');
            return;
          }
          if (lower === 't' || e.key === 'Enter') {
            e.preventDefault();
            e.stopPropagation();
            triggerKeybindById('terminal');
            return;
          }
          if (lower === 'e') {
            e.preventDefault();
            e.stopPropagation();
            triggerKeybindById('files');
            return;
          }
          if (lower === 'b') {
            e.preventDefault();
            e.stopPropagation();
            triggerKeybindById('projects');
            return;
          }
          if (lower === 'c') {
            e.preventDefault();
            e.stopPropagation();
            triggerKeybindById('editor');
            return;
          }
          if (lower === 'q') {
            e.preventDefault();
            e.stopPropagation();
            triggerKeybindById('close');
            return;
          }
          if (digit !== null) {
            e.preventDefault();
            e.stopPropagation();
            wm.setWorkspace(digit);
            return;
          }
          if (lower === 'h' || e.key === 'ArrowLeft') {
            e.preventDefault();
            e.stopPropagation();
            wm.focusDirection('left');
            return;
          }
          if (lower === 'j' || e.key === 'ArrowDown') {
            e.preventDefault();
            e.stopPropagation();
            wm.focusDirection('down');
            return;
          }
          if (lower === 'k' || e.key === 'ArrowUp') {
            e.preventDefault();
            e.stopPropagation();
            wm.focusDirection('up');
            return;
          }
          if (lower === 'l' || e.key === 'ArrowRight') {
            e.preventDefault();
            e.stopPropagation();
            wm.focusDirection('right');
            return;
          }
          if (lower === 'f') {
            e.preventDefault();
            e.stopPropagation();
            triggerKeybindById('fullscreen');
            return;
          }
          if (lower === 'v') {
            e.preventDefault();
            e.stopPropagation();
            triggerKeybindById('float');
            return;
          }
          if (e.key === ',' || e.code === 'Comma') {
            e.preventDefault();
            e.stopPropagation();
            triggerKeybindById('group');
            return;
          }
          if (e.key === '.' || e.code === 'Period') {
            e.preventDefault();
            e.stopPropagation();
            wm.cycleGroupTab(false);
            return;
          }
          if (lower === 'g') {
            e.preventDefault();
            e.stopPropagation();
            triggerKeybindById('sysmon');
            return;
          }
          if (lower === 'm') {
            e.preventDefault();
            e.stopPropagation();
            triggerKeybindById('music');
            return;
          }
          if (lower === 's') {
            e.preventDefault();
            e.stopPropagation();
            triggerKeybindById('special');
            return;
          }
          if (lower === 'd') {
            e.preventDefault();
            e.stopPropagation();
            triggerKeybindById('dashboard');
            return;
          }
          if (lower === 'n') {
            e.preventDefault();
            e.stopPropagation();
            triggerKeybindById('sidebar');
            return;
          }
          if (e.key === '/' || e.key === '?' || e.code === 'Slash') {
            e.preventDefault();
            e.stopPropagation();
            triggerKeybindById('cheatsheet');
            return;
          }
          if (e.key === 'Tab') {
            e.preventDefault();
            e.stopPropagation();
            wm.cycleWindow(false);
            return;
          }
        } else {
          // Alt + Shift combos
          if (digit !== null) {
            e.preventDefault();
            e.stopPropagation();
            wm.moveWindowToWorkspace(digit);
            return;
          }
          if (lower === 'l') {
            e.preventDefault();
            e.stopPropagation();
            triggerKeybindById('lock');
            return;
          }
          if (lower === 'h' || e.key === 'ArrowLeft') {
            e.preventDefault();
            e.stopPropagation();
            wm.swapDirection('left');
            return;
          }
          if (lower === 'j' || e.key === 'ArrowDown') {
            e.preventDefault();
            e.stopPropagation();
            wm.swapDirection('down');
            return;
          }
          if (lower === 'k' || e.key === 'ArrowUp') {
            e.preventDefault();
            e.stopPropagation();
            wm.swapDirection('up');
            return;
          }
          if (e.key === 'ArrowRight') {
            e.preventDefault();
            e.stopPropagation();
            wm.swapDirection('right');
            return;
          }
          if (lower === 'p') {
            e.preventDefault();
            e.stopPropagation();
            triggerKeybindById('pip');
            return;
          }
          if (lower === 's') {
            e.preventDefault();
            e.stopPropagation();
            triggerKeybindById('screenshot');
            return;
          }
          if (lower === 'f') {
            e.preventDefault();
            e.stopPropagation();
            wm.toggleFullscreen('maximized');
            return;
          }
          if (e.key === 'Delete') {
            e.preventDefault();
            e.stopPropagation();
            triggerKeybindById('session');
            return;
          }
          if (e.code === 'Comma' || e.key === '<') {
            e.preventDefault();
            e.stopPropagation();
            wm.ungroupWindow();
            return;
          }
          if (e.key === 'Tab') {
            e.preventDefault();
            e.stopPropagation();
            wm.cycleWindow(true);
            return;
          }
          if (e.key === '?' || e.key === '/' || e.code === 'Slash') {
            e.preventDefault();
            e.stopPropagation();
            triggerKeybindById('cheatsheet');
            return;
          }
        }
      }

      // Native Hyprland Super (Meta) combos (where browser allows)
      if (e.metaKey && !e.ctrlKey) {
        const lower = e.key.toLowerCase();
        const digit = digitFromEvent(e);

        if (e.altKey) {
          if (e.code === 'Space' || e.key === ' ') {
            e.preventDefault();
            e.stopPropagation();
            triggerKeybindById('float');
            return;
          }
          if (e.code === 'Backslash' || e.key === '\\') {
            e.preventDefault();
            e.stopPropagation();
            triggerKeybindById('pip');
            return;
          }
          if (digit !== null) {
            e.preventDefault();
            e.stopPropagation();
            wm.moveWindowToWorkspace(digit);
            return;
          }
        } else if (!e.shiftKey) {
          if (lower === 't') {
            e.preventDefault();
            e.stopPropagation();
            triggerKeybindById('terminal');
            return;
          }
          if (lower === 'e') {
            e.preventDefault();
            e.stopPropagation();
            triggerKeybindById('files');
            return;
          }
          if (lower === 'w') {
            e.preventDefault();
            e.stopPropagation();
            triggerKeybindById('projects');
            return;
          }
          if (lower === 'a') {
            e.preventDefault();
            e.stopPropagation();
            triggerKeybindById('editor');
            return;
          }
          if (lower === 'q') {
            e.preventDefault();
            e.stopPropagation();
            triggerKeybindById('close');
            return;
          }
          if (digit !== null) {
            e.preventDefault();
            e.stopPropagation();
            wm.setWorkspace(digit);
            return;
          }
          if (e.key === 'ArrowLeft') {
            e.preventDefault();
            e.stopPropagation();
            wm.focusDirection('left');
            return;
          }
          if (e.key === 'ArrowRight') {
            e.preventDefault();
            e.stopPropagation();
            wm.focusDirection('right');
            return;
          }
          if (e.key === 'ArrowUp') {
            e.preventDefault();
            e.stopPropagation();
            wm.focusDirection('up');
            return;
          }
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            e.stopPropagation();
            wm.focusDirection('down');
            return;
          }
          if (lower === 'f') {
            e.preventDefault();
            e.stopPropagation();
            triggerKeybindById('fullscreen');
            return;
          }
          if (e.key === ',' || e.code === 'Comma') {
            e.preventDefault();
            e.stopPropagation();
            triggerKeybindById('group');
            return;
          }
          if (lower === 'm') {
            e.preventDefault();
            e.stopPropagation();
            triggerKeybindById('music');
            return;
          }
          if (lower === 's') {
            e.preventDefault();
            e.stopPropagation();
            triggerKeybindById('special');
            return;
          }
          if (lower === 'n') {
            e.preventDefault();
            e.stopPropagation();
            triggerKeybindById('sidebar');
            return;
          }
          if (lower === 'l') {
            e.preventDefault();
            e.stopPropagation();
            triggerKeybindById('lock');
            return;
          }
        } else {
          // Meta + Shift
          if (e.key === 'ArrowLeft') {
            e.preventDefault();
            e.stopPropagation();
            wm.swapDirection('left');
            return;
          }
          if (e.key === 'ArrowRight') {
            e.preventDefault();
            e.stopPropagation();
            wm.swapDirection('right');
            return;
          }
          if (e.key === 'ArrowUp') {
            e.preventDefault();
            e.stopPropagation();
            wm.swapDirection('up');
            return;
          }
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            e.stopPropagation();
            wm.swapDirection('down');
            return;
          }
          if (lower === 's') {
            e.preventDefault();
            e.stopPropagation();
            triggerKeybindById('screenshot');
            return;
          }
        }
      }

      // Escape closes open transient drawers or popouts
      if (!e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey && e.key === 'Escape') {
        const hasOpenDrawer =
          desk.activePopout !== null ||
          desk.drawers.launcher ||
          desk.drawers.dashboard ||
          desk.drawers.sidebar ||
          desk.drawers.utilities ||
          desk.drawers.session;
        if (hasOpenDrawer) {
          e.preventDefault();
          desk.closeTransientDrawers();
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (!isMetaKey(e)) return;
      if (metaPressedAloneRef.current) {
        metaPressedAloneRef.current = false;
        const desk = useDesktopStore.getState();
        if (!desk.drawers.lock && !desk.areaPickerOpen) {
          desk.toggleDrawer('launcher');
        }
      }
    };

    const handlePointerDown = () => {
      metaPressedAloneRef.current = false;
    };

    const handleBlur = () => {
      metaPressedAloneRef.current = false;
      konamiIdxRef.current = 0;
    };

    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('keyup', handleKeyUp, true);
    window.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('keyup', handleKeyUp, true);
      window.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('blur', handleBlur);
    };
  }, []);

  return null;
};

export default KeybindManager;
