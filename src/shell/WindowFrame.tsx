import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { APP_MAP } from '@/apps/registry';
import { LazyAppViewport } from '@/apps/common/LazyAppFallback';
import type { Rect, WindowGroup, WindowState } from '@/core/contracts';
import { useDesktopStore } from '@/core/services/desktopStore';
import { useWmStore } from '@/core/wm/store';
import { GroupBar } from '@/shell/GroupBar';

type ResizeDir = 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'sw' | 'se';

export interface WindowFrameProps {
  win: WindowState;
  isFocused: boolean;
  group?: WindowGroup | null;
  isGroupHidden?: boolean;
  zIndex: number;
}

const MIN_FLOAT_WIDTH = 240;
const MIN_FLOAT_HEIGHT = 160;

export const WindowFrame: React.FC<WindowFrameProps> = ({
  win,
  isFocused,
  group = null,
  isGroupHidden = false,
  zIndex,
}) => {
  const viewport = useWmStore((s) => s.viewport);
  const reserved = useWmStore((s) => s.reserved);
  const hypr = useWmStore((s) => s.hypr);
  const focusWindow = useWmStore((s) => s.focusWindow);
  const closeWindow = useWmStore((s) => s.closeWindow);
  const toggleFloating = useWmStore((s) => s.toggleFloating);
  const togglePin = useWmStore((s) => s.togglePin);
  const toggleFullscreen = useWmStore((s) => s.toggleFullscreen);
  const setFloatingRect = useWmStore((s) => s.setFloatingRect);

  const reducedMotion = useDesktopStore((s) => s.shell.reducedMotion);

  const [topStripHovered, setTopStripHovered] = useState(false);
  const [isInteracting, setIsInteracting] = useState(false);
  const [entered, setEntered] = useState(reducedMotion);
  const cleanupDragRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (reducedMotion) {
      setEntered(true);
      return;
    }
    const raf = window.requestAnimationFrame(() => {
      setEntered(true);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [reducedMotion]);

  useEffect(() => {
    return () => {
      cleanupDragRef.current?.();
      cleanupDragRef.current = null;
    };
  }, []);

  const rect: Rect = useMemo(() => {
    if (win.fullscreen === 'fullscreen') {
      return { x: 0, y: 0, width: viewport.width, height: viewport.height };
    }
    if (win.fullscreen === 'maximized') {
      const [left, top, right, bottom] = reserved;
      const gap = hypr.windowGapsOut;
      return {
        x: left + gap,
        y: top + gap,
        width: Math.max(MIN_FLOAT_WIDTH, viewport.width - left - right - gap * 2),
        height: Math.max(MIN_FLOAT_HEIGHT, viewport.height - top - bottom - gap * 2),
      };
    }
    return win.floating ? win.floatRect : win.tiledRect;
  }, [win.fullscreen, win.floating, win.floatRect, win.tiledRect, viewport, reserved, hypr.windowGapsOut]);

  const startMoveDrag = useCallback(
    (e: React.PointerEvent) => {
      if (!win.floating || win.fullscreen !== 'none' || e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      focusWindow(win.id);
      setIsInteracting(true);

      const startX = e.clientX;
      const startY = e.clientY;
      const startRect = { ...win.floatRect };

      const onMove = (ev: PointerEvent) => {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        const minX = reserved[0] - startRect.width + 120;
        const maxX = Math.max(reserved[0], viewport.width - 120);
        const minY = reserved[1];
        const maxY = Math.max(reserved[1], viewport.height - 48);

        const nextX = Math.round(Math.max(minX, Math.min(maxX, startRect.x + dx)));
        const nextY = Math.round(Math.max(minY, Math.min(maxY, startRect.y + dy)));
        setFloatingRect(win.id, { ...startRect, x: nextX, y: nextY });
      };

      const stop = () => {
        setIsInteracting(false);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', stop);
        window.removeEventListener('pointercancel', stop);
        cleanupDragRef.current = null;
      };

      cleanupDragRef.current?.();
      cleanupDragRef.current = stop;
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', stop);
      window.addEventListener('pointercancel', stop);
    },
    [win.floating, win.fullscreen, win.id, win.floatRect, focusWindow, reserved, viewport, setFloatingRect],
  );

  const startResizeDrag = useCallback(
    (dir: ResizeDir, e: React.PointerEvent) => {
      if (!win.floating || win.fullscreen !== 'none') return;
      e.preventDefault();
      e.stopPropagation();
      focusWindow(win.id);
      setIsInteracting(true);

      const startX = e.clientX;
      const startY = e.clientY;
      const startRect = { ...win.floatRect };

      const onMove = (ev: PointerEvent) => {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;

        let { x, y, width, height } = startRect;

        if (dir.includes('e')) {
          width = Math.max(MIN_FLOAT_WIDTH, startRect.width + dx);
        }
        if (dir.includes('s')) {
          height = Math.max(MIN_FLOAT_HEIGHT, startRect.height + dy);
        }
        if (dir.includes('w')) {
          const nextW = Math.max(MIN_FLOAT_WIDTH, startRect.width - dx);
          x = startRect.x + (startRect.width - nextW);
          width = nextW;
        }
        if (dir.includes('n')) {
          const nextH = Math.max(MIN_FLOAT_HEIGHT, startRect.height - dy);
          const candidateY = startRect.y + (startRect.height - nextH);
          if (candidateY < reserved[1]) {
            y = reserved[1];
            height = Math.max(MIN_FLOAT_HEIGHT, startRect.y + startRect.height - reserved[1]);
          } else {
            y = candidateY;
            height = nextH;
          }
        }

        setFloatingRect(win.id, {
          x: Math.round(x),
          y: Math.round(y),
          width: Math.round(width),
          height: Math.round(height),
        });
      };

      const stop = () => {
        setIsInteracting(false);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', stop);
        window.removeEventListener('pointercancel', stop);
        cleanupDragRef.current = null;
      };

      cleanupDragRef.current?.();
      cleanupDragRef.current = stop;
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', stop);
      window.addEventListener('pointercancel', stop);
    },
    [win.floating, win.fullscreen, win.id, win.floatRect, focusWindow, reserved, setFloatingRect],
  );

  const handleFramePointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (!isFocused) {
        focusWindow(win.id);
      }
      if (e.metaKey && win.floating && win.fullscreen === 'none') {
        if (e.button === 0) {
          startMoveDrag(e);
        } else if (e.button === 2) {
          startResizeDrag('se', e);
        }
      }
    },
    [isFocused, focusWindow, win.id, win.floating, win.fullscreen, startMoveDrag, startResizeDrag],
  );

  const handlePinClick = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      if (!win.floating) {
        toggleFloating(win.id);
        togglePin(win.id);
      } else {
        togglePin(win.id);
      }
    },
    [win.floating, win.id, toggleFloating, togglePin],
  );

  const manifest = APP_MAP[win.appId];
  const isFullscreen = win.fullscreen === 'fullscreen';
  const showAlwaysControls = !isFullscreen && (win.floating || win.pinned);
  const showControls = showAlwaysControls || topStripHovered;
  const hasGroupBar = Boolean(group && group.windowIds.length > 0 && !isFullscreen);

  const transitionCss =
    isInteracting || reducedMotion
      ? 'none'
      : [
          'left 260ms var(--curve-emphasized-decel)',
          'top 260ms var(--curve-emphasized-decel)',
          'width 260ms var(--curve-emphasized-decel)',
          'height 260ms var(--curve-emphasized-decel)',
          'transform 220ms var(--curve-emphasized-decel)',
          'opacity 200ms var(--curve-standard)',
          'border-color 180ms var(--curve-standard)',
          'border-radius 180ms var(--curve-standard)',
        ].join(', ');

  const controlsPill = (
    <div
      data-testid={`window-controls-${win.id}`}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        padding: win.floating && !isFullscreen ? '3px 8px' : '4px 8px',
        borderRadius: 9999,
        backgroundColor: 'var(--m3-surface-container-alpha)',
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
        border: '1px solid var(--m3-outline-variant)',
        boxShadow: '0 4px 16px rgba(0, 0, 0, 0.28)',
        maxWidth: '100%',
        width: win.floating && !isFullscreen ? '100%' : 'auto',
        justifyContent: win.floating && !isFullscreen ? 'space-between' : 'flex-end',
        opacity: showControls ? 1 : 0,
        pointerEvents: showControls ? 'auto' : 'none',
        transition: 'opacity 160ms var(--curve-standard)',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          minWidth: 0,
          flex: win.floating && !isFullscreen ? 1 : undefined,
          cursor: win.floating && !isFullscreen ? 'grab' : 'default',
        }}
      >
        <span
          className="material-icon"
          style={{
            fontSize: 14,
            color: isFocused ? 'var(--m3-primary)' : 'var(--m3-on-surface-variant)',
            flexShrink: 0,
          }}
        >
          {manifest.icon}
        </span>
        <span
          style={{
            fontSize: 12,
            fontWeight: 500,
            color: 'var(--m3-on-surface)',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            maxWidth: win.floating ? undefined : 180,
          }}
        >
          {win.title}
        </span>
        {win.pinned && (
          <span
            style={{
              fontSize: 10,
              fontFamily: 'var(--font-mono)',
              padding: '1px 5px',
              borderRadius: 9999,
              backgroundColor: 'var(--m3-primary-container)',
              color: 'var(--m3-on-primary-container)',
              flexShrink: 0,
            }}
          >
            PIN
          </span>
        )}
      </div>

      <div
        style={{ display: 'flex', alignItems: 'center', gap: 2, flexShrink: 0 }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          aria-label={win.floating ? 'Tile window' : 'Float window'}
          title={win.floating ? 'Tile window (Alt+V)' : 'Float window (Alt+V)'}
          data-testid={`window-float-${win.id}`}
          onClick={(e) => {
            e.stopPropagation();
            toggleFloating(win.id);
          }}
          style={{
            ...pillBtnBase,
            color: win.floating ? 'var(--m3-primary)' : 'var(--m3-on-surface-variant)',
          }}
        >
          <span className="material-icon" style={{ fontSize: 15 }}>
            {win.floating ? 'grid_view' : 'layers'}
          </span>
        </button>

        <button
          type="button"
          aria-label={win.pinned ? 'Unpin window' : 'Pin window'}
          title={win.pinned ? 'Unpin window' : 'Pin across workspaces'}
          data-testid={`window-pin-${win.id}`}
          onClick={handlePinClick}
          style={{
            ...pillBtnBase,
            color: win.pinned ? 'var(--m3-primary)' : 'var(--m3-on-surface-variant)',
          }}
        >
          <span className={`material-icon ${win.pinned ? 'filled' : ''}`} style={{ fontSize: 15 }}>
            keep
          </span>
        </button>

        <button
          type="button"
          aria-label={isFullscreen ? 'Exit fullscreen' : 'Toggle fullscreen'}
          title={isFullscreen ? 'Exit fullscreen (Alt+F)' : 'Fullscreen (Alt+F)'}
          data-testid={`window-fullscreen-${win.id}`}
          onClick={(e) => {
            e.stopPropagation();
            toggleFullscreen('fullscreen', win.id);
          }}
          style={{
            ...pillBtnBase,
            color: isFullscreen ? 'var(--m3-primary)' : 'var(--m3-on-surface-variant)',
          }}
        >
          <span className="material-icon" style={{ fontSize: 15 }}>
            {isFullscreen ? 'fullscreen_exit' : 'fullscreen'}
          </span>
        </button>

        <button
          type="button"
          aria-label="Close window"
          title="Close window (Alt+Q)"
          data-testid={`window-close-${win.id}`}
          onClick={(e) => {
            e.stopPropagation();
            closeWindow(win.id);
          }}
          style={{
            ...pillBtnBase,
            color: 'var(--m3-error)',
          }}
        >
          <span className="material-icon" style={{ fontSize: 15 }}>
            close
          </span>
        </button>
      </div>
    </div>
  );

  return (
    <section
      data-testid={`window-frame-${win.id}`}
      data-window-id={win.id}
      data-app-id={win.appId}
      data-wm-class={win.wmClass}
      data-workspace={String(win.workspace)}
      data-focused={String(isFocused)}
      data-floating={String(win.floating)}
      data-pinned={String(win.pinned)}
      data-fullscreen={win.fullscreen}
      data-dragging={String(isInteracting)}
      role="region"
      aria-label={win.title}
      aria-hidden={isGroupHidden || undefined}
      onMouseLeave={() => setTopStripHovered(false)}
      onMouseMove={(e) => {
        if (!showAlwaysControls && topStripHovered) {
          const bounds = e.currentTarget.getBoundingClientRect();
          const maxY = hasGroupBar ? 64 : 40;
          const distFromCenterX = Math.abs(e.clientX - (bounds.left + bounds.width / 2));
          if (e.clientY - bounds.top > maxY || distFromCenterX > 180) {
            setTopStripHovered(false);
          }
        }
      }}
      onPointerDown={handleFramePointerDown}
      onContextMenu={(e) => {
        if (e.metaKey && win.floating) {
          e.preventDefault();
        }
      }}
      style={{
        position: 'absolute',
        left: rect.x,
        top: rect.y,
        width: rect.width,
        height: rect.height,
        zIndex,
        display: isGroupHidden ? 'none' : 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        pointerEvents: 'auto',
        backgroundColor: win.opaque ? 'var(--m3-surface)' : 'var(--m3-surface-alpha)',
        borderRadius: isFullscreen ? 0 : 'var(--hypr-rounding)',
        border: isFullscreen
          ? 'none'
          : `var(--hypr-border-size) solid ${isFocused ? 'var(--hypr-active-border)' : 'var(--hypr-inactive-border)'}`,
        opacity: win.opaque || win.fullscreen !== 'none' ? 1 : 'var(--hypr-opacity)',
        backdropFilter:
          !win.opaque && win.fullscreen === 'none' ? 'blur(var(--hypr-blur-size))' : 'none',
        WebkitBackdropFilter:
          !win.opaque && win.fullscreen === 'none' ? 'blur(var(--hypr-blur-size))' : 'none',
        boxShadow: isFullscreen ? 'none' : '0 12px 32px var(--hypr-shadow-color)',
        transform: entered ? 'scale(1)' : 'scale(0.965)',
        transition: transitionCss,
        willChange: isInteracting ? 'left, top, width, height' : undefined,
      }}
    >
      {hasGroupBar && group && <GroupBar group={group} isFocusedWindow={isFocused} />}

      {win.floating && !isFullscreen ? (
        <div
          data-testid={`window-titlebar-${win.id}`}
          onPointerDown={startMoveDrag}
          style={{
            padding: '6px 8px 4px',
            flexShrink: 0,
            backgroundColor: 'transparent',
            cursor: 'grab',
          }}
        >
          {controlsPill}
        </div>
      ) : (
        <>
          <div
            aria-hidden="true"
            data-testid={`window-top-strip-${win.id}`}
            onMouseEnter={() => setTopStripHovered(true)}
            style={{
              position: 'absolute',
              top: hasGroupBar ? 25 : 0,
              left: '50%',
              transform: 'translateX(-50%)',
              width: 220,
              height: 8,
              zIndex: 19,
              pointerEvents: 'auto',
            }}
          />
          <div
            onMouseLeave={() => setTopStripHovered(false)}
            style={{
              position: 'absolute',
              top: hasGroupBar ? 28 : 4,
              left: '50%',
              transform: 'translateX(-50%)',
              zIndex: 20,
              pointerEvents: 'none',
              maxWidth: 'calc(100% - 24px)',
            }}
          >
            {controlsPill}
          </div>
        </>
      )}

      <div
        style={{
          flex: 1,
          minHeight: 0,
          width: '100%',
          position: 'relative',
          overflow: 'hidden',
          userSelect: 'text',
        }}
      >
        <LazyAppViewport
          appId={win.appId}
          loader={manifest.loader}
          initialComponent={manifest.component}
          windowId={win.id}
          launchArgs={win.launchArgs}
          fallbackName={manifest.name}
          title={win.title}
        />
      </div>

      {win.floating && win.fullscreen === 'none' && (
        <>
          {RESIZE_HANDLES.map((handle) => (
            <div
              key={handle.dir}
              data-testid={`resize-handle-${handle.dir}-${win.id}`}
              aria-hidden="true"
              onPointerDown={(e) => startResizeDrag(handle.dir, e)}
              style={{
                position: 'absolute',
                zIndex: 30,
                cursor: handle.cursor,
                ...handle.style,
              }}
            />
          ))}
        </>
      )}
    </section>
  );
};

const pillBtnBase: React.CSSProperties = {
  border: 'none',
  background: 'transparent',
  width: 22,
  height: 22,
  padding: 0,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  borderRadius: 9999,
  cursor: 'pointer',
};

const RESIZE_HANDLES: Array<{
  dir: ResizeDir;
  cursor: string;
  style: React.CSSProperties;
}> = [
  { dir: 'n', cursor: 'ns-resize', style: { top: 0, left: 10, right: 10, height: 6 } },
  { dir: 's', cursor: 'ns-resize', style: { bottom: 0, left: 10, right: 10, height: 6 } },
  { dir: 'w', cursor: 'ew-resize', style: { left: 0, top: 10, bottom: 10, width: 6 } },
  { dir: 'e', cursor: 'ew-resize', style: { right: 0, top: 10, bottom: 10, width: 6 } },
  { dir: 'nw', cursor: 'nwse-resize', style: { top: 0, left: 0, width: 12, height: 12 } },
  { dir: 'ne', cursor: 'nesw-resize', style: { top: 0, right: 0, width: 12, height: 12 } },
  { dir: 'sw', cursor: 'nesw-resize', style: { bottom: 0, left: 0, width: 12, height: 12 } },
  { dir: 'se', cursor: 'nwse-resize', style: { bottom: 0, right: 0, width: 12, height: 12 } },
];

export default WindowFrame;
