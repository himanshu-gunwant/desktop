import React from 'react';
import type { ToastItem } from '@/core/contracts';
import { useDesktopStore } from '@/core/services/desktopStore';
import './drawers.css';

function toastStyles(severity: ToastItem['severity']): {
  bg: string;
  border: string;
  iconBg: string;
  iconFg: string;
  fg: string;
} {
  switch (severity) {
    case 'success':
      return {
        bg: 'color-mix(in srgb, var(--m3-primary-container) 92%, var(--m3-surface))',
        border: 'color-mix(in srgb, var(--m3-primary) 45%, transparent)',
        iconBg: 'var(--m3-primary)',
        iconFg: 'var(--m3-on-primary)',
        fg: 'var(--m3-on-primary-container)',
      };
    case 'warning':
      return {
        bg: 'color-mix(in srgb, var(--m3-secondary) 92%, var(--m3-surface))',
        border: 'color-mix(in srgb, var(--m3-secondary-container) 45%, transparent)',
        iconBg: 'var(--m3-secondary-container)',
        iconFg: 'var(--m3-on-secondary-container)',
        fg: 'var(--m3-on-secondary)',
      };
    case 'error':
      return {
        bg: 'color-mix(in srgb, var(--m3-error-container) 92%, var(--m3-surface))',
        border: 'color-mix(in srgb, var(--m3-error) 45%, transparent)',
        iconBg: 'var(--m3-error)',
        iconFg: 'var(--m3-on-error)',
        fg: 'var(--m3-on-error-container)',
      };
    default:
      return {
        bg: 'var(--m3-surface-alpha)',
        border: 'color-mix(in srgb, var(--m3-outline-variant) 50%, transparent)',
        iconBg: 'var(--m3-surface-container-high)',
        iconFg: 'var(--m3-primary)',
        fg: 'var(--m3-on-surface)',
      };
  }
}

export const ToastsOverlay: React.FC = () => {
  const toasts = useDesktopStore((s) => s.toasts);
  const maxToasts = useDesktopStore((s) => s.shell.maxToasts);
  const sidebarOpen = useDesktopStore((s) => s.drawers.sidebar);
  const utilitiesOpen = useDesktopStore((s) => s.drawers.utilities);
  const dismissToast = useDesktopStore((s) => s.dismissToast);

  const visibleToasts = toasts.slice(-Math.max(1, maxToasts));
  if (visibleToasts.length === 0) return null;

  return (
    <div
      className="cel-toasts-stack"
      data-shift-left={sidebarOpen ? 'true' : 'false'}
      data-testid="toasts-overlay"
      style={{
        bottom: utilitiesOpen && !sidebarOpen ? 'calc(var(--border-thickness, 10px) + 300px)' : undefined,
      }}
      aria-live="polite"
    >
      {visibleToasts.map((toast) => {
        const pal = toastStyles(toast.severity);
        return (
          <div
            key={toast.id}
            role="status"
            data-testid={`toast-${toast.id}`}
            className="cel-toast-item"
            title="Click or middle-click to dismiss"
            style={{
              background: pal.bg,
              border: `1px solid ${pal.border}`,
              color: pal.fg,
            }}
            onClick={() => dismissToast(toast.id)}
            onAuxClick={(ev) => {
              if (ev.button === 1) {
                ev.preventDefault();
                dismissToast(toast.id);
              }
            }}
            onMouseDown={(ev) => {
              if (ev.button === 1) {
                ev.preventDefault();
                dismissToast(toast.id);
              }
            }}
            onContextMenu={(ev) => {
              ev.preventDefault();
              dismissToast(toast.id);
            }}
          >
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 12,
                background: pal.iconBg,
                color: pal.iconFg,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <span className="material-icon" style={{ fontSize: 20 }}>
                {toast.icon || 'notifications'}
              </span>
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  fontSize: 13,
                  fontWeight: 600,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {toast.title}
              </div>
              <div
                style={{
                  fontSize: 12,
                  opacity: 0.85,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {toast.message}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};

export default ToastsOverlay;
