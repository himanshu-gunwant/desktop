import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { NotificationItem } from '@/core/contracts';
import { useDesktopStore } from '@/core/services/desktopStore';
import './drawers.css';

interface NotificationGroup {
  appName: string;
  items: NotificationItem[];
  latest: NotificationItem;
}

function formatNotifTime(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export const Sidebar: React.FC = () => {
  const isOpen = useDesktopStore((s) => s.drawers.sidebar);
  const notifications = useDesktopStore((s) => s.notifications);
  const dnd = useDesktopStore((s) => s.dnd);
  const setDrawer = useDesktopStore((s) => s.setDrawer);
  const clearNotifications = useDesktopStore((s) => s.clearNotifications);
  const toggleQuickState = useDesktopStore((s) => s.toggleQuickState);

  const [expandedApps, setExpandedApps] = useState<Record<string, boolean>>({});
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onPointerDown = (ev: PointerEvent) => {
      const targetEl = ev.target as Element | null;
      if (
        targetEl?.closest('[data-testid="left-bar"], [data-testid="mobile-capsule-dock"], [data-testid="mobile-switcher"]')
      ) {
        return;
      }
      if (panelRef.current && !panelRef.current.contains(ev.target as Node)) {
        setDrawer('sidebar', false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setDrawer('sidebar', false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, setDrawer]);

  const groups = useMemo<NotificationGroup[]>(() => {
    const map = new Map<string, NotificationItem[]>();
    for (const item of notifications) {
      const existing = map.get(item.appName);
      if (existing) existing.push(item);
      else map.set(item.appName, [item]);
    }
    return Array.from(map.entries()).map(([appName, items]) => ({
      appName,
      items,
      latest: items[0],
    }));
  }, [notifications]);

  const toggleGroup = (appName: string) => {
    setExpandedApps((prev) => ({ ...prev, [appName]: !prev[appName] }));
  };

  return (
    <aside
      ref={panelRef}
      className="cel-drawer-surface cel-sidebar-shell"
      data-open={isOpen ? 'true' : 'false'}
      data-testid="sidebar-drawer"
      aria-hidden={!isOpen}
      aria-label="Notification Sidebar"
    >
      {/* Header Row */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
          {notifications.length > 0 && (
            <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--m3-primary)' }}>
              {notifications.length}
            </span>
          )}
          <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--m3-outline)' }}>
            {notifications.length > 0
              ? `notification${notifications.length === 1 ? '' : 's'}`
              : 'Notifications'}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            onClick={() => toggleQuickState('dnd')}
            aria-pressed={dnd}
            data-testid="sidebar-dnd-toggle"
            title={dnd ? 'Disable Do Not Disturb' : 'Enable Do Not Disturb'}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              padding: '5px 10px',
              borderRadius: 9999,
              border: 'none',
              background: dnd ? 'var(--m3-primary)' : 'var(--m3-surface-container-high)',
              color: dnd ? 'var(--m3-on-primary)' : 'var(--m3-on-surface-variant)',
              fontSize: 11,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <span className="material-icon" style={{ fontSize: 15 }}>
              {dnd ? 'notifications_off' : 'notifications'}
            </span>
            <span>DND</span>
          </button>

          <button
            type="button"
            aria-label="Close notifications"
            onClick={() => setDrawer('sidebar', false)}
            style={{
              width: 28,
              height: 28,
              borderRadius: 9999,
              border: 'none',
              background: 'var(--m3-surface-container-high)',
              color: 'var(--m3-on-surface-variant)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <span className="material-icon" style={{ fontSize: 17 }}>
              close
            </span>
          </button>
        </div>
      </div>

      {/* Grouped Notification List Container */}
      <div
        className="cel-card"
        style={{
          flex: 1,
          minHeight: 0,
          borderRadius: 20,
          padding: 12,
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {groups.length === 0 ? (
          <div
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 10,
              color: 'var(--m3-outline)',
              textAlign: 'center',
            }}
          >
            <span className="material-icon" style={{ fontSize: 48, opacity: 0.55 }}>
              notifications_paused
            </span>
            <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--m3-on-surface-variant)' }}>
              All up to date!
            </div>
            <div style={{ fontSize: 12, opacity: 0.7 }}>
              {dnd ? 'Do Not Disturb is silencing info toasts' : 'No unread desktop alerts'}
            </div>
          </div>
        ) : (
          <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10, paddingBottom: 46 }}>
            {groups.map((group) => {
              const expanded = expandedApps[group.appName] ?? group.items.length === 1;
              return (
                <div
                  key={group.appName}
                  className="cel-card-elevated"
                  style={{ padding: 12, borderRadius: 16, display: 'flex', flexDirection: 'column', gap: 8 }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: 9999,
                        background: 'var(--m3-secondary-container)',
                        color: 'var(--m3-on-secondary-container)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <span className="material-icon" style={{ fontSize: 18 }}>
                        {group.latest.icon || 'notifications'}
                      </span>
                    </div>

                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                        <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--m3-on-surface-variant)' }}>
                          {group.appName}
                        </span>
                        <span style={{ fontSize: 11, color: 'var(--m3-outline)', fontFamily: 'var(--font-mono)' }}>
                          {formatNotifTime(group.latest.timestamp)}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleGroup(group.appName)}
                      aria-expanded={expanded}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 2,
                        padding: '3px 8px',
                        borderRadius: 9999,
                        border: 'none',
                        background: 'var(--m3-surface-container-highest)',
                        color: 'var(--m3-on-surface-variant)',
                        fontSize: 11,
                        cursor: 'pointer',
                      }}
                    >
                      <span>{group.items.length}</span>
                      <span
                        className="material-icon"
                        style={{
                          fontSize: 15,
                          transform: expanded ? 'rotate(180deg)' : 'rotate(0deg)',
                          transition: 'transform 180ms var(--curve-standard)',
                        }}
                      >
                        expand_more
                      </span>
                    </button>
                  </div>

                  {expanded ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingLeft: 4 }}>
                      {group.items.map((item) => (
                        <div
                          key={item.id}
                          style={{
                            paddingTop: 6,
                            borderTop: '1px solid color-mix(in srgb, var(--m3-outline-variant) 35%, transparent)',
                          }}
                        >
                          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--m3-on-surface)' }}>
                            {item.summary}
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--m3-on-surface-variant)', marginTop: 2, lineHeight: 1.4 }}>
                            {item.body}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div style={{ paddingLeft: 4 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--m3-on-surface)' }}>
                        {group.latest.summary}
                      </div>
                      <div
                        style={{
                          fontSize: 12,
                          color: 'var(--m3-on-surface-variant)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {group.latest.body}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Clear All floating FAB inside dock */}
        {notifications.length > 0 && (
          <button
            type="button"
            onClick={clearNotifications}
            data-testid="sidebar-clear-all"
            title="Clear all notifications"
            style={{
              position: 'absolute',
              right: 12,
              bottom: 12,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '8px 14px',
              borderRadius: 9999,
              border: 'none',
              background: 'var(--m3-primary)',
              color: 'var(--m3-on-primary)',
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
              boxShadow: '0 6px 18px color-mix(in srgb, var(--m3-shadow) 38%, transparent)',
            }}
          >
            <span className="material-icon" style={{ fontSize: 18 }}>
              clear_all
            </span>
            <span>Clear all</span>
          </button>
        )}
      </div>
    </aside>
  );
};

export default Sidebar;
