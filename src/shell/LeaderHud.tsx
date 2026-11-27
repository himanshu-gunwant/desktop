import React from 'react';
import { useDesktopStore } from '@/core/services/desktopStore';
import { useWmStore } from '@/core/wm/store';
import { triggerKeybindById } from '@/shell/KeybindManager';

interface LeaderHint {
  key: string;
  label: string;
  action: () => void;
}

export const LeaderHud: React.FC = () => {
  const leaderActive = useDesktopStore((s) => s.leaderActive);
  const setLeaderActive = useDesktopStore((s) => s.setLeaderActive);
  const viewportWidth = useWmStore((s) => s.viewport.width);

  if (!leaderActive) return null;

  const isMobile = viewportWidth < 768;

  const hints: LeaderHint[] = [
    { key: 't', label: 'Kitty', action: () => triggerKeybindById('terminal') },
    { key: 'e', label: 'Files', action: () => triggerKeybindById('files') },
    { key: 'b', label: 'Projects', action: () => triggerKeybindById('projects') },
    { key: 'c', label: 'Codium', action: () => triggerKeybindById('editor') },
    { key: 'q', label: 'Close', action: () => triggerKeybindById('close') },
    { key: '1-5', label: 'WS', action: () => useWmStore.getState().stepWorkspace(1) },
    { key: 'f', label: 'Fullscreen', action: () => triggerKeybindById('fullscreen') },
    { key: 'v', label: 'Float', action: () => triggerKeybindById('float') },
    { key: 'g', label: 'btop', action: () => triggerKeybindById('sysmon') },
    { key: 'm', label: 'Music', action: () => triggerKeybindById('music') },
    { key: 'd', label: 'Dashboard', action: () => triggerKeybindById('dashboard') },
    { key: 'p', label: 'Screenshot', action: () => triggerKeybindById('screenshot') },
    { key: 'l', label: 'Lock', action: () => triggerKeybindById('lock') },
    { key: '?', label: 'Shortcuts', action: () => triggerKeybindById('cheatsheet') },
  ];

  return (
    <div
      data-testid="leader-hud"
      role="status"
      aria-live="polite"
      aria-label="Leader key chord hints"
      style={{
        position: 'fixed',
        bottom: isMobile ? 68 : 24,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 6350,
        maxWidth: isMobile ? 'calc(100vw - 24px)' : 'min(780px, calc(100vw - 88px))',
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        justifyContent: 'center',
        gap: 6,
        padding: '8px 14px',
        borderRadius: 22,
        backgroundColor: 'var(--m3-surface-container-alpha)',
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
        border: '1px solid var(--m3-primary)',
        boxShadow: '0 12px 32px rgba(0, 0, 0, 0.42), 0 0 0 1px var(--hypr-shadow-color)',
        transition: 'opacity 160ms var(--curve-emphasized-decel), transform 180ms var(--curve-emphasized-decel)',
      }}
    >
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 4,
          padding: '3px 9px',
          borderRadius: 9999,
          backgroundColor: 'var(--m3-primary)',
          color: 'var(--m3-on-primary)',
          fontFamily: 'var(--font-mono)',
          fontSize: 11,
          fontWeight: 700,
          letterSpacing: '0.04em',
          marginRight: 2,
        }}
      >
        <span className="material-icon" style={{ fontSize: 13 }}>
          keyboard_command_key
        </span>
        LEADER
      </span>

      {hints.map((hint) => (
        <button
          key={hint.key}
          type="button"
          onClick={() => {
            setLeaderActive(false);
            hint.action();
          }}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            padding: '3px 8px',
            borderRadius: 9999,
            border: '1px solid var(--m3-outline-variant)',
            backgroundColor: 'var(--m3-surface-container-high)',
            color: 'var(--m3-on-surface)',
            fontSize: 12,
            cursor: 'pointer',
          }}
        >
          <kbd
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 11,
              fontWeight: 700,
              color: 'var(--m3-primary)',
            }}
          >
            {hint.key}
          </kbd>
          <span style={{ color: 'var(--m3-on-surface-variant)' }}>{hint.label}</span>
        </button>
      ))}

      <button
        type="button"
        aria-label="Cancel leader mode"
        title="Esc to cancel"
        onClick={() => setLeaderActive(false)}
        style={{
          border: 'none',
          background: 'transparent',
          color: 'var(--m3-on-surface-variant)',
          padding: '2px 4px',
          display: 'inline-flex',
          alignItems: 'center',
          cursor: 'pointer',
          fontSize: 11,
          fontFamily: 'var(--font-mono)',
        }}
      >
        Esc
      </button>
    </div>
  );
};

export default LeaderHud;
