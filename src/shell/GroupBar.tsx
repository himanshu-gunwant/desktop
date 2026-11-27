import React from 'react';
import type { WindowGroup } from '@/core/contracts';
import { useWmStore } from '@/core/wm/store';

export interface GroupBarProps {
  group: WindowGroup;
  isFocusedWindow?: boolean;
}

export const GroupBar: React.FC<GroupBarProps> = ({ group, isFocusedWindow = false }) => {
  const windows = useWmStore((s) => s.windows);
  const selectGroupTab = useWmStore((s) => s.selectGroupTab);
  const cycleGroupTab = useWmStore((s) => s.cycleGroupTab);
  const ungroupWindow = useWmStore((s) => s.ungroupWindow);
  const toggleGroupLock = useWmStore((s) => s.toggleGroupLock);

  return (
    <div
      data-testid={`group-bar-${group.id}`}
      data-group-id={group.id}
      onWheel={(e) => {
        if (Math.abs(e.deltaY) > 0 || Math.abs(e.deltaX) > 0) {
          e.stopPropagation();
          const reverse = (e.deltaY || e.deltaX) < 0;
          cycleGroupTab(reverse, group.activeWindowId);
        }
      }}
      style={{
        height: 25,
        minHeight: 25,
        display: 'flex',
        alignItems: 'center',
        gap: 4,
        padding: '0 6px',
        backgroundColor: 'var(--m3-surface-container-low-alpha)',
        borderBottom: '1px solid var(--m3-outline-variant)',
        fontFamily: 'var(--font-mono)',
        fontSize: 15,
        lineHeight: '25px',
        flexShrink: 0,
        overflow: 'hidden',
      }}
    >
      <div
        role="tablist"
        aria-label="Window group tabs"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 4,
          flex: 1,
          minWidth: 0,
          height: '100%',
          padding: '2px 0',
        }}
      >
        {group.windowIds.map((winId) => {
          const win = windows[winId];
          if (!win) return null;
          const isActive = group.activeWindowId === winId;
          return (
            <div
              key={winId}
              role="tab"
              aria-selected={isActive}
              data-testid={`group-tab-${winId}`}
              onClick={(e) => {
                e.stopPropagation();
                selectGroupTab(group.id, winId);
              }}
              onAuxClick={(e) => {
                if (e.button === 1) {
                  e.stopPropagation();
                  ungroupWindow(winId);
                }
              }}
              title={`${win.title} (click to focus, middle-click to ungroup)`}
              style={{
                flex: 1,
                minWidth: 0,
                height: 20,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 6,
                padding: '0 8px',
                borderRadius: 5,
                cursor: 'pointer',
                backgroundColor: isActive ? 'var(--m3-primary)' : 'var(--m3-outline)',
                color: isActive ? 'var(--m3-on-primary)' : 'var(--m3-surface)',
                opacity: isActive ? (isFocusedWindow ? 1 : 0.92) : 0.72,
                fontWeight: isActive ? 700 : 400,
                fontSize: 15,
                fontFamily: 'var(--font-mono)',
                transition:
                  'background-color 160ms var(--curve-standard), color 160ms var(--curve-standard), opacity 160ms var(--curve-standard)',
                overflow: 'hidden',
              }}
            >
              <span
                style={{
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  flex: 1,
                  lineHeight: '20px',
                }}
              >
                {win.title}
              </span>
              <button
                type="button"
                aria-label={`Ungroup ${win.title}`}
                title="Ungroup tab"
                onClick={(e) => {
                  e.stopPropagation();
                  ungroupWindow(winId);
                }}
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: 'inherit',
                  padding: 0,
                  width: 16,
                  height: 16,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: 4,
                  cursor: 'pointer',
                  flexShrink: 0,
                  opacity: 0.85,
                }}
              >
                <span className="material-icon" style={{ fontSize: 14 }}>
                  close
                </span>
              </button>
            </div>
          );
        })}
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 2,
          flexShrink: 0,
        }}
      >
        <button
          type="button"
          aria-label="Previous group tab"
          title="Previous tab"
          onClick={(e) => {
            e.stopPropagation();
            cycleGroupTab(true, group.activeWindowId);
          }}
          style={iconBtnStyle}
        >
          <span className="material-icon" style={{ fontSize: 16 }}>
            chevron_left
          </span>
        </button>
        <button
          type="button"
          aria-label="Next group tab"
          title="Next tab"
          onClick={(e) => {
            e.stopPropagation();
            cycleGroupTab(false, group.activeWindowId);
          }}
          style={iconBtnStyle}
        >
          <span className="material-icon" style={{ fontSize: 16 }}>
            chevron_right
          </span>
        </button>
        <button
          type="button"
          aria-label={group.locked ? 'Unlock group' : 'Lock group'}
          title={group.locked ? 'Group locked' : 'Lock group'}
          onClick={(e) => {
            e.stopPropagation();
            toggleGroupLock(group.activeWindowId);
          }}
          style={{
            ...iconBtnStyle,
            color: group.locked ? 'var(--m3-primary)' : 'var(--m3-on-surface-variant)',
          }}
        >
          <span className="material-icon" style={{ fontSize: 14 }}>
            {group.locked ? 'lock' : 'lock_open'}
          </span>
        </button>
        <button
          type="button"
          aria-label="Ungroup active window"
          title="Ungroup active window"
          onClick={(e) => {
            e.stopPropagation();
            ungroupWindow(group.activeWindowId);
          }}
          style={iconBtnStyle}
        >
          <span className="material-icon" style={{ fontSize: 15 }}>
            tab_unselected
          </span>
        </button>
      </div>
    </div>
  );
};

const iconBtnStyle: React.CSSProperties = {
  border: 'none',
  background: 'transparent',
  color: 'var(--m3-on-surface-variant)',
  width: 20,
  height: 20,
  padding: 0,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  borderRadius: 5,
  cursor: 'pointer',
};

export default GroupBar;
