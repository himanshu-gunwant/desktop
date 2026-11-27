import React, { useMemo } from 'react';
import { useWmStore, selectHasFullscreenOnActiveWorkspace } from '@/core/wm/store';
import { WindowFrame } from '@/shell/WindowFrame';

export const WindowLayer: React.FC = () => {
  const windows = useWmStore((s) => s.windows);
  const groups = useWmStore((s) => s.groups);
  const activeWorkspace = useWmStore((s) => s.activeWorkspace);
  const activeSpecial = useWmStore((s) => s.activeSpecial);
  const focusedWindowId = useWmStore((s) => s.focusedWindowId);
  const floatZOrder = useWmStore((s) => s.floatZOrder);
  const hasFullscreen = useWmStore(selectHasFullscreenOnActiveWorkspace);

  const effectiveWs = activeSpecial ?? activeWorkspace;

  const visibleWindows = useMemo(() => {
    return Object.values(windows)
      .filter((w) => !w.minimized && (w.workspace === effectiveWs || w.pinned))
      .sort((a, b) => a.createdAt - b.createdAt);
  }, [windows, effectiveWs]);

  return (
    <div
      data-testid="window-layer"
      data-effective-workspace={String(effectiveWs)}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: hasFullscreen ? 5500 : 15,
        pointerEvents: 'none',
        overflow: 'hidden',
      }}
    >
      {visibleWindows.map((win) => {
        const group = win.groupId ? (groups[win.groupId] ?? null) : null;
        const isGroupHidden = Boolean(group && group.activeWindowId !== win.id);
        const isFocused = focusedWindowId === win.id;
        const floatIdx = Math.max(0, floatZOrder.indexOf(win.id));

        let zIndex = isFocused ? 12 : 10;
        if (win.fullscreen === 'maximized') {
          zIndex = 16 + (isFocused ? 1 : 0);
        }
        if (win.floating) {
          zIndex = (win.pinned ? 30 : 20) + floatIdx;
        }
        if (win.fullscreen === 'fullscreen') {
          zIndex = 42 + (isFocused ? 1 : 0);
        }

        return (
          <WindowFrame
            key={win.id}
            win={win}
            isFocused={isFocused}
            group={group}
            isGroupHidden={isGroupHidden}
            zIndex={zIndex}
          />
        );
      })}
    </div>
  );
};

export default WindowLayer;
