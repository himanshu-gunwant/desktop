import React, { useMemo, useRef, useState } from 'react';
import { APP_MAP } from '@/apps/registry';
import { LazyAppViewport } from '@/apps/common/LazyAppFallback';
import type { NormalWorkspaceId, WindowState } from '@/core/contracts';
import { launchAppById } from '@/core/services/bootstrap';
import { useDesktopStore } from '@/core/services/desktopStore';
import { useWmStore } from '@/core/wm/store';

const WORKSPACES_GROUP_1: NormalWorkspaceId[] = [1, 2, 3, 4, 5];
const WORKSPACES_GROUP_2: NormalWorkspaceId[] = [6, 7, 8, 9, 10];
const WORKSPACES_ALL: NormalWorkspaceId[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

function isSwipeIgnoredTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(target.closest('input, textarea, select, [contenteditable="true"], .xterm, .cm-editor'));
}

export const MobilePocketShell: React.FC = () => {
  const windows = useWmStore((s) => s.windows);
  const activeWorkspace = useWmStore((s) => s.activeWorkspace);
  const activeSpecial = useWmStore((s) => s.activeSpecial);
  const focusedWindowId = useWmStore((s) => s.focusedWindowId);
  const setWorkspace = useWmStore((s) => s.setWorkspace);
  const stepWorkspace = useWmStore((s) => s.stepWorkspace);
  const focusWindow = useWmStore((s) => s.focusWindow);
  const closeWindow = useWmStore((s) => s.closeWindow);
  const cycleWindow = useWmStore((s) => s.cycleWindow);
  const toggleSpecialWorkspace = useWmStore((s) => s.toggleSpecialWorkspace);

  const toggleDrawer = useDesktopStore((s) => s.toggleDrawer);
  const drawers = useDesktopStore((s) => s.drawers);

  const [wsSheetOpen, setWsSheetOpen] = useState(false);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);

  const effectiveWs = activeSpecial ?? activeWorkspace;

  const deckWindows = useMemo<WindowState[]>(() => {
    return Object.values(windows)
      .filter((w) => !w.minimized && (w.workspace === effectiveWs || w.pinned))
      .sort((a, b) => a.createdAt - b.createdAt);
  }, [windows, effectiveWs]);

  const activeWin = useMemo<WindowState | null>(() => {
    if (deckWindows.length === 0) return null;
    return deckWindows.find((w) => w.id === focusedWindowId) ?? deckWindows[deckWindows.length - 1];
  }, [deckWindows, focusedWindowId]);

  const activeIndex = activeWin ? deckWindows.findIndex((w) => w.id === activeWin.id) : -1;

  const occupiedWorkspaces = useMemo(() => {
    const counts = new Map<string, number>();
    for (const w of Object.values(windows)) {
      const key = String(w.workspace);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  }, [windows]);

  const openProjectsSmart = () => {
    const existing = Object.values(windows).find((w) => w.appId === 'projects');
    if (existing) {
      if (typeof existing.workspace === 'number') {
        setWorkspace(existing.workspace);
      } else if (activeSpecial !== existing.workspace) {
        toggleSpecialWorkspace(existing.workspace);
      }
      focusWindow(existing.id);
    } else {
      launchAppById('projects');
    }
    setWsSheetOpen(false);
  };

  const handleSwipeStart = (x: number, y: number, target: EventTarget | null) => {
    if (isSwipeIgnoredTarget(target)) {
      swipeStartRef.current = null;
      return;
    }
    swipeStartRef.current = { x, y };
  };

  const handleSwipeEnd = (x: number, y: number) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start) return;
    const dx = x - start.x;
    const dy = y - start.y;
    if (Math.abs(dx) < 56 || Math.abs(dx) < Math.abs(dy) * 1.35) return;

    if (deckWindows.length > 1) {
      cycleWindow(dx > 0);
    } else if (!activeSpecial) {
      stepWorkspace(dx < 0 ? 1 : -1);
    }
  };

  const renderActiveWindow = () => {
    if (!activeWin) {
      return (
        <div
          style={{
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'flex-end',
            alignItems: 'center',
            padding: '16px 12px 12px',
            pointerEvents: 'none',
          }}
        >
          <div
            data-testid="mobile-quick-open-pill"
            style={{
              pointerEvents: 'auto',
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '8px 10px 8px 14px',
              borderRadius: 9999,
              backgroundColor: 'var(--m3-surface-container-alpha)',
              backdropFilter: 'blur(16px)',
              WebkitBackdropFilter: 'blur(16px)',
              border: '1px solid var(--m3-outline-variant)',
              boxShadow: '0 10px 28px rgba(0, 0, 0, 0.35)',
              maxWidth: '100%',
            }}
          >
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  color: 'var(--m3-on-surface)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                Himanshu Gunwant
              </div>
              <div
                style={{
                  fontSize: 11,
                  color: 'var(--m3-on-surface-variant)',
                  whiteSpace: 'nowrap',
                }}
              >
                Workspace {activeWorkspace} · Empty
              </div>
            </div>

            <button
              type="button"
              data-testid="mobile-quick-open-projects"
              onClick={openProjectsSmart}
              style={{
                border: 'none',
                borderRadius: 9999,
                padding: '6px 12px',
                backgroundColor: 'var(--m3-primary)',
                color: 'var(--m3-on-primary)',
                fontSize: 12,
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                cursor: 'pointer',
                flexShrink: 0,
              }}
            >
              <span className="material-icon" style={{ fontSize: 15 }}>
                web
              </span>
              Projects
            </button>

            <button
              type="button"
              aria-label="Open Kitty Terminal"
              onClick={() => launchAppById('kitty')}
              style={{
                border: '1px solid var(--m3-outline-variant)',
                borderRadius: 9999,
                width: 32,
                height: 32,
                backgroundColor: 'var(--m3-surface-container-high)',
                color: 'var(--m3-secondary)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                flexShrink: 0,
              }}
            >
              <span className="material-icon" style={{ fontSize: 16 }}>
                terminal
              </span>
            </button>
          </div>
        </div>
      );
    }

    const manifest = APP_MAP[activeWin.appId];
    const isSheet = manifest.mobileLayout === 'sheet';

    return (
      <div
        style={{
          height: '100%',
          width: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: isSheet ? 'flex-end' : 'stretch',
          position: 'relative',
          pointerEvents: 'auto',
        }}
      >
        {isSheet && (
          <div
            aria-hidden="true"
            onClick={() => closeWindow(activeWin.id)}
            style={{
              position: 'absolute',
              inset: 0,
              backgroundColor: 'rgba(0, 0, 0, 0.35)',
              borderRadius: 16,
            }}
          />
        )}

        <section
          data-testid={`mobile-window-${activeWin.id}`}
          data-window-id={activeWin.id}
          aria-label={activeWin.title}
          style={{
            position: 'relative',
            zIndex: 2,
            width: '100%',
            height: isSheet ? '84%' : '100%',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            borderRadius: isSheet ? '20px 20px 14px 14px' : 'var(--hypr-rounding)',
            border: '1px solid var(--hypr-active-border)',
            backgroundColor: activeWin.opaque ? 'var(--m3-surface)' : 'var(--m3-surface-alpha)',
            backdropFilter: !activeWin.opaque ? 'blur(var(--hypr-blur-size))' : 'none',
            WebkitBackdropFilter: !activeWin.opaque ? 'blur(var(--hypr-blur-size))' : 'none',
            boxShadow: '0 12px 32px var(--hypr-shadow-color)',
            transition: 'height 220ms var(--curve-emphasized-decel)',
          }}
        >
          <div
            style={{
              height: 34,
              padding: '0 10px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              borderBottom: '1px solid var(--m3-outline-variant)',
              backgroundColor: 'var(--m3-surface-container-low-alpha)',
              flexShrink: 0,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
              <span className="material-icon" style={{ fontSize: 16, color: 'var(--m3-primary)' }}>
                {manifest.icon}
              </span>
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  color: 'var(--m3-on-surface)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {activeWin.title}
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
              {deckWindows.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="Previous window"
                    onClick={() => cycleWindow(true)}
                    style={mobileHeaderBtnStyle}
                  >
                    <span className="material-icon" style={{ fontSize: 16 }}>
                      chevron_left
                    </span>
                  </button>
                  <span
                    style={{
                      fontSize: 11,
                      fontFamily: 'var(--font-mono)',
                      color: 'var(--m3-on-surface-variant)',
                    }}
                  >
                    {activeIndex + 1}/{deckWindows.length}
                  </span>
                  <button
                    type="button"
                    aria-label="Next window"
                    onClick={() => cycleWindow(false)}
                    style={mobileHeaderBtnStyle}
                  >
                    <span className="material-icon" style={{ fontSize: 16 }}>
                      chevron_right
                    </span>
                  </button>
                </>
              )}
              <button
                type="button"
                aria-label="Close active window"
                data-testid={`mobile-close-${activeWin.id}`}
                onClick={() => closeWindow(activeWin.id)}
                style={{ ...mobileHeaderBtnStyle, color: 'var(--m3-error)' }}
              >
                <span className="material-icon" style={{ fontSize: 16 }}>
                  close
                </span>
              </button>
            </div>
          </div>

          <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', userSelect: 'text' }}>
            <LazyAppViewport
              key={activeWin.id}
              appId={activeWin.appId}
              loader={manifest.loader}
              initialComponent={manifest.component}
              windowId={activeWin.id}
              launchArgs={activeWin.launchArgs}
              fallbackName={manifest.name}
              title={activeWin.title}
            />
          </div>
        </section>
      </div>
    );
  };

  return (
    <div
      data-testid="mobile-pocket-shell"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 20,
        display: 'flex',
        flexDirection: 'column',
        pointerEvents: 'none',
        padding: '8px 8px 6px',
        gap: 6,
      }}
    >
      {/* Top horizontal workspace & window switcher */}
      <header
        data-testid="mobile-switcher"
        style={{
          pointerEvents: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
          flexShrink: 0,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            overflowX: 'auto',
            padding: '4px 6px',
            borderRadius: 9999,
            backgroundColor: 'var(--m3-surface-container-alpha)',
            backdropFilter: 'blur(14px)',
            WebkitBackdropFilter: 'blur(14px)',
            border: '1px solid var(--m3-outline-variant)',
          }}
        >
          {(activeWorkspace > 5 ? WORKSPACES_GROUP_2 : WORKSPACES_GROUP_1).map((ws) => {
            const isActive = !activeSpecial && activeWorkspace === ws;
            const count = occupiedWorkspaces.get(String(ws)) ?? 0;
            return (
              <button
                key={ws}
                type="button"
                data-testid={`mobile-ws-${ws}`}
                onClick={() => {
                  setWorkspace(ws);
                  setWsSheetOpen(false);
                }}
                style={{
                  border: 'none',
                  borderRadius: 9999,
                  height: 26,
                  padding: '0 10px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  cursor: 'pointer',
                  fontFamily: 'var(--font-mono)',
                  fontSize: 12,
                  fontWeight: isActive ? 700 : 500,
                  backgroundColor: isActive ? 'var(--m3-primary)' : 'transparent',
                  color: isActive ? 'var(--m3-on-primary)' : 'var(--m3-on-surface-variant)',
                  flexShrink: 0,
                }}
              >
                <span>{ws}</span>
                {count > 0 && (
                  <span
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: 9999,
                      backgroundColor: isActive ? 'var(--m3-on-primary)' : 'var(--m3-primary)',
                    }}
                  />
                )}
              </button>
            );
          })}

          {activeSpecial && (
            <button
              type="button"
              onClick={() => toggleSpecialWorkspace(activeSpecial)}
              style={{
                border: '1px solid var(--m3-primary)',
                borderRadius: 9999,
                height: 26,
                padding: '0 10px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                backgroundColor: 'var(--m3-primary-container)',
                color: 'var(--m3-on-primary-container)',
                fontFamily: 'var(--font-mono)',
                fontSize: 11,
                fontWeight: 600,
                cursor: 'pointer',
                flexShrink: 0,
              }}
            >
              <span>{activeSpecial.replace('special:', '')}</span>
              <span className="material-icon" style={{ fontSize: 13 }}>
                close
              </span>
            </button>
          )}
        </div>

        {deckWindows.length > 0 && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              overflowX: 'auto',
              paddingBottom: 2,
            }}
          >
            {deckWindows.map((win) => {
              const selected = activeWin?.id === win.id;
              const manifest = APP_MAP[win.appId];
              return (
                <button
                  key={win.id}
                  type="button"
                  onClick={() => focusWindow(win.id)}
                  style={{
                    border: `1px solid ${selected ? 'var(--m3-primary)' : 'var(--m3-outline-variant)'}`,
                    borderRadius: 9999,
                    padding: '4px 10px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    backgroundColor: selected
                      ? 'var(--m3-primary-container)'
                      : 'var(--m3-surface-container-alpha)',
                    color: selected
                      ? 'var(--m3-on-primary-container)'
                      : 'var(--m3-on-surface-variant)',
                    fontSize: 11,
                    fontWeight: selected ? 600 : 400,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                  }}
                >
                  <span className="material-icon" style={{ fontSize: 14 }}>
                    {manifest.icon}
                  </span>
                  <span style={{ maxWidth: 120, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {win.title}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </header>

      {/* Full-viewport swipeable active window deck */}
      <div
        data-testid="mobile-window-deck"
        onTouchStart={(e) => {
          const t = e.touches[0];
          if (t) handleSwipeStart(t.clientX, t.clientY, e.target);
        }}
        onTouchEnd={(e) => {
          const t = e.changedTouches[0];
          if (t) handleSwipeEnd(t.clientX, t.clientY);
        }}
        onPointerDown={(e) => {
          if (e.pointerType === 'touch') return;
          handleSwipeStart(e.clientX, e.clientY, e.target);
        }}
        onPointerUp={(e) => {
          if (e.pointerType === 'touch') return;
          handleSwipeEnd(e.clientX, e.clientY);
        }}
        style={{
          flex: 1,
          minHeight: 0,
          position: 'relative',
          overflow: 'hidden',
          pointerEvents: 'auto',
          touchAction: 'pan-y',
        }}
      >
        {renderActiveWindow()}
      </div>

      {activeWin?.appId === 'kitty' && (
        <div
          data-testid="mobile-kitty-quick-keys"
          role="toolbar"
          aria-label="Mobile terminal quick keys"
          style={{
            pointerEvents: 'auto',
            alignSelf: 'center',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '4px 8px',
            borderRadius: 9999,
            backgroundColor: 'var(--m3-surface-container-alpha)',
            backdropFilter: 'blur(14px)',
            WebkitBackdropFilter: 'blur(14px)',
            border: '1px solid var(--m3-outline-variant)',
          }}
        >
          {[
            { label: 'Tab', seq: '\t' },
            { label: 'Esc', seq: '\x1b' },
            { label: 'Ctrl+C', seq: '\x03' },
            { label: '↑', seq: '\x1b[A' },
            { label: '↓', seq: '\x1b[B' },
          ].map((k) => (
            <button
              key={k.label}
              type="button"
              onClick={() => {
                window.dispatchEvent(
                  new CustomEvent('cel-kitty-input', {
                    detail: { windowId: activeWin.id, data: k.seq },
                  }),
                );
              }}
              style={{
                border: '1px solid var(--m3-outline-variant)',
                borderRadius: 9999,
                padding: '3px 10px',
                backgroundColor: 'var(--m3-surface-container-high)',
                color: 'var(--m3-on-surface)',
                fontFamily: 'var(--font-mono)',
                fontSize: 11,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {k.label}
            </button>
          ))}
        </div>
      )}

      {/* Workspaces quick sheet popover */}
      {wsSheetOpen && (
        <div
          data-testid="mobile-workspaces-popover"
          style={{
            pointerEvents: 'auto',
            alignSelf: 'center',
            width: 'min(360px, 100%)',
            padding: 12,
            borderRadius: 20,
            backgroundColor: 'var(--m3-surface-container-alpha)',
            backdropFilter: 'blur(18px)',
            WebkitBackdropFilter: 'blur(18px)',
            border: '1px solid var(--m3-outline-variant)',
            boxShadow: '0 12px 32px rgba(0, 0, 0, 0.45)',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: 12,
              fontWeight: 600,
              color: 'var(--m3-on-surface)',
            }}
          >
            <span>Workspaces</span>
            <button
              type="button"
              onClick={() => setWsSheetOpen(false)}
              style={mobileHeaderBtnStyle}
              aria-label="Close workspace picker"
            >
              <span className="material-icon" style={{ fontSize: 16 }}>
                close
              </span>
            </button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 6 }}>
            {WORKSPACES_ALL.map((ws) => {
              const active = !activeSpecial && activeWorkspace === ws;
              const count = occupiedWorkspaces.get(String(ws)) ?? 0;
              return (
                <button
                  key={ws}
                  type="button"
                  onClick={() => {
                    setWorkspace(ws);
                    setWsSheetOpen(false);
                  }}
                  style={{
                    border: `1px solid ${active ? 'var(--m3-primary)' : 'var(--m3-outline-variant)'}`,
                    borderRadius: 12,
                    padding: '6px 0',
                    backgroundColor: active ? 'var(--m3-primary)' : 'var(--m3-surface-container-high)',
                    color: active ? 'var(--m3-on-primary)' : 'var(--m3-on-surface)',
                    fontFamily: 'var(--font-mono)',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 2,
                  }}
                >
                  <span>{ws}</span>
                  <span style={{ fontSize: 10, opacity: 0.75 }}>{count > 0 ? `${count}w` : '·'}</span>
                </button>
              );
            })}
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => {
                toggleSpecialWorkspace('special:special');
                setWsSheetOpen(false);
              }}
              style={specialChipStyle}
            >
              Scratchpad
            </button>
            <button
              type="button"
              onClick={() => {
                const hasBtop = Object.values(windows).some((w) => w.appId === 'btop');
                if (!hasBtop) launchAppById('btop');
                else toggleSpecialWorkspace('special:sysmon');
                setWsSheetOpen(false);
              }}
              style={specialChipStyle}
            >
              btop
            </button>
            <button
              type="button"
              onClick={() => {
                const hasMusic = Object.values(windows).some((w) => w.appId === 'music');
                if (!hasMusic) launchAppById('music');
                else toggleSpecialWorkspace('special:music');
                setWsSheetOpen(false);
              }}
              style={specialChipStyle}
            >
              Music
            </button>
          </div>
        </div>
      )}

      {/* Compact bottom Caelestia capsule dock */}
      <nav
        data-testid="mobile-capsule-dock"
        aria-label="Mobile Caelestia dock"
        style={{
          pointerEvents: 'auto',
          alignSelf: 'center',
          height: 48,
          padding: '0 8px',
          borderRadius: 9999,
          backgroundColor: 'var(--m3-surface-container-alpha)',
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
          border: '1px solid var(--m3-outline-variant)',
          boxShadow: '0 10px 30px rgba(0, 0, 0, 0.42)',
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          flexShrink: 0,
        }}
      >
        <button
          type="button"
          aria-label="Launcher"
          data-testid="mobile-dock-launcher"
          onClick={() => {
            setWsSheetOpen(false);
            toggleDrawer('launcher');
          }}
          style={{
            ...dockBtnStyle,
            backgroundColor: drawers.launcher ? 'var(--m3-primary-container)' : 'transparent',
          }}
        >
          <span
            aria-hidden="true"
            style={{
              width: 20,
              height: 20,
              display: 'inline-block',
              backgroundColor: 'var(--m3-tertiary)',
              WebkitMaskImage: 'url(/assets/logo.svg)',
              maskImage: 'url(/assets/logo.svg)',
              WebkitMaskSize: 'contain',
              maskSize: 'contain',
              WebkitMaskRepeat: 'no-repeat',
              maskRepeat: 'no-repeat',
              WebkitMaskPosition: 'center',
              maskPosition: 'center',
            }}
          />
        </button>

        <button
          type="button"
          aria-label="Workspaces"
          data-testid="mobile-dock-workspaces"
          onClick={() => setWsSheetOpen((v) => !v)}
          style={{
            ...dockBtnStyle,
            backgroundColor: wsSheetOpen ? 'var(--m3-primary-container)' : 'transparent',
            color: wsSheetOpen ? 'var(--m3-on-primary-container)' : 'var(--m3-on-surface)',
          }}
        >
          <span className="material-icon" style={{ fontSize: 20 }}>
            grid_view
          </span>
        </button>

        <button
          type="button"
          aria-label="Kitty Terminal"
          data-testid="mobile-dock-kitty"
          onClick={() => {
            setWsSheetOpen(false);
            launchAppById('kitty');
          }}
          style={{
            ...dockBtnStyle,
            color: activeWin?.appId === 'kitty' ? 'var(--m3-primary)' : 'var(--m3-on-surface)',
          }}
        >
          <span className="material-icon" style={{ fontSize: 20 }}>
            terminal
          </span>
        </button>

        <button
          type="button"
          aria-label="Projects"
          data-testid="mobile-dock-projects"
          onClick={openProjectsSmart}
          style={{
            ...dockBtnStyle,
            color: activeWin?.appId === 'projects' ? 'var(--m3-primary)' : 'var(--m3-on-surface)',
          }}
        >
          <span className="material-icon" style={{ fontSize: 20 }}>
            web
          </span>
        </button>

        <button
          type="button"
          aria-label="Utilities and Settings"
          data-testid="mobile-dock-utilities"
          onClick={() => {
            setWsSheetOpen(false);
            toggleDrawer('utilities');
          }}
          style={{
            ...dockBtnStyle,
            backgroundColor: drawers.utilities ? 'var(--m3-primary-container)' : 'transparent',
            color: drawers.utilities ? 'var(--m3-on-primary-container)' : 'var(--m3-on-surface)',
          }}
        >
          <span className="material-icon" style={{ fontSize: 20 }}>
            tune
          </span>
        </button>
      </nav>
    </div>
  );
};

const dockBtnStyle: React.CSSProperties = {
  border: 'none',
  width: 40,
  height: 36,
  borderRadius: 9999,
  backgroundColor: 'transparent',
  color: 'var(--m3-on-surface)',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  cursor: 'pointer',
};

const mobileHeaderBtnStyle: React.CSSProperties = {
  border: 'none',
  background: 'transparent',
  color: 'var(--m3-on-surface-variant)',
  width: 24,
  height: 24,
  padding: 0,
  borderRadius: 9999,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  cursor: 'pointer',
};

const specialChipStyle: React.CSSProperties = {
  border: '1px solid var(--m3-outline-variant)',
  borderRadius: 9999,
  padding: '4px 10px',
  backgroundColor: 'var(--m3-surface-container-high)',
  color: 'var(--m3-on-surface)',
  fontSize: 11,
  cursor: 'pointer',
};

export default MobilePocketShell;
