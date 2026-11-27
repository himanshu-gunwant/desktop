import '@testing-library/jest-dom/vitest';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { LazyAppViewport } from '@/apps/common/LazyAppFallback';
import { safeEvaluateMath } from '@/core/calc/safeEval';
import { useDesktopStore } from '@/core/services/desktopStore';
import { initVfs, resetVfs, vfsExists, vfsMove, vfsReadText, vfsWriteText } from '@/core/vfs/vfs';
import type { AppWindowProps } from '@/core/contracts';

describe('safeEvaluateMath', () => {
  it('evaluates arithmetic, parentheses, functions, and constants safely', () => {
    expect(safeEvaluateMath('128 * 1024')).toEqual({ ok: true, formatted: '131072', raw: '131072' });
    expect(safeEvaluateMath('sqrt(144) + 2 ^ 5')).toEqual({ ok: true, formatted: '44', raw: '44' });
    expect(safeEvaluateMath('round(pi * 100) / 100')).toEqual({ ok: true, formatted: '3.14', raw: '3.14' });
    expect(safeEvaluateMath('max(3, 9, 4)')).toEqual({ ok: true, formatted: '9', raw: '9' });
  });

  it('rejects prototype access, arbitrary symbols, and division by zero', () => {
    expect(safeEvaluateMath('constructor')).toMatchObject({ ok: false });
    expect(safeEvaluateMath('__proto__')).toMatchObject({ ok: false });
    expect(safeEvaluateMath('process.exit(1)')).toMatchObject({ ok: false });
    expect(safeEvaluateMath('10 / 0')).toEqual({ ok: false, error: 'Division by zero' });
  });
});

describe('vfsMove safety', () => {
  beforeEach(async () => {
    await initVfs();
    await resetVfs();
  });

  it('keeps file intact when moving a path onto itself', () => {
    const path = '/home/himanshu/Documents/self-move.txt';
    vfsWriteText(path, 'keep-me');
    vfsMove(path, path);
    expect(vfsExists(path)).toBe(true);
    expect(vfsReadText(path)).toBe('keep-me');
  });

  it('throws when moving a directory into its own subdirectory', () => {
    expect(() =>
      vfsMove('/home/himanshu/Documents', '/home/himanshu/Documents/nested'),
    ).toThrow(/subdirectory/);
  });
});

describe('desktopStore preferences persistence', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('persists active scheme and wallpaper changes to localStorage', async () => {
    await useDesktopStore.getState().setScheme('catppuccin', 'mocha', 'dark', 'tonalspot');
    await useDesktopStore.getState().setWallpaper('forest-night');

    const raw = localStorage.getItem('cel-desktop-prefs-v1');
    expect(raw).not.toBeNull();
    const parsed = JSON.parse(raw!) as {
      scheme?: { name?: string };
      activeWallpaperId?: string;
    };
    expect(parsed.scheme?.name).toBe('catppuccin');
    expect(parsed.activeWallpaperId).toBe('forest-night');
  });
});

describe('LazyAppViewport retry recovery', () => {
  it('renders error fallback and recovers cleanly when Retry succeeds', async () => {
    let shouldFail = true;
    const loader = vi.fn(async (): Promise<{ default: React.ComponentType<AppWindowProps> }> => {
      if (shouldFail) {
        throw new Error('Failed to fetch dynamically imported module');
      }
      return {
        default: ({ windowId }) => React.createElement('div', { 'data-testid': 'recovered-app' }, windowId),
      };
    });

    const InitialLazy = React.lazy(loader);
    const consoleErr = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      render(
        React.createElement(LazyAppViewport, {
          appId: 'kitty',
          loader,
          initialComponent: InitialLazy,
          windowId: 'win-test-retry',
          fallbackName: 'Kitty',
          title: 'kitty',
        }),
      );

      await waitFor(() => {
        expect(screen.getByTestId('window-error-fallback')).toBeInTheDocument();
      });

      shouldFail = false;
      fireEvent.click(screen.getByTestId('window-retry-btn'));

      await waitFor(() => {
        expect(screen.getByTestId('recovered-app')).toHaveTextContent('win-test-retry');
      });
    } finally {
      consoleErr.mockRestore();
    }
  });
});
