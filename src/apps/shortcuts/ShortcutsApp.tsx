import React, { useMemo, useState } from 'react';
import type { AppWindowProps, KeybindDescriptor } from '@/core/contracts';
import { KEYBIND_DESCRIPTORS, useDesktopStore } from '@/core/services/desktopStore';
import { triggerKeybindById } from '@/shell/KeybindManager';

type CategoryFilter = 'All' | KeybindDescriptor['category'];

const CATEGORIES: CategoryFilter[] = [
  'All',
  'Shell & Drawers',
  'Apps',
  'Workspaces',
  'Windows',
  'Utilities',
];

export const ShortcutsApp: React.FC<AppWindowProps> = () => {
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<CategoryFilter>('All');
  const setLeaderActive = useDesktopStore((s) => s.setLeaderActive);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return KEYBIND_DESCRIPTORS.filter((item) => {
      if (selectedCategory !== 'All' && item.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        item.description.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.nativeBind.toLowerCase().includes(q) ||
        item.altFallback.toLowerCase().includes(q) ||
        (item.leaderChord?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [query, selectedCategory]);

  const grouped = useMemo(() => {
    const order: KeybindDescriptor['category'][] = [
      'Shell & Drawers',
      'Apps',
      'Workspaces',
      'Windows',
      'Utilities',
    ];
    const map = new Map<KeybindDescriptor['category'], KeybindDescriptor[]>();
    for (const cat of order) {
      const items = filtered.filter((d) => d.category === cat);
      if (items.length > 0) {
        map.set(cat, items);
      }
    }
    return Array.from(map.entries());
  }, [filtered]);

  return (
    <div
      data-testid="shortcuts-app"
      style={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        backgroundColor: 'var(--m3-surface-container-low)',
        color: 'var(--m3-on-surface)',
        fontFamily: 'var(--font-ui)',
        overflow: 'hidden',
      }}
    >
      {/* Header */}
      <div
        style={{
          padding: '14px 16px 12px',
          borderBottom: '1px solid var(--m3-outline-variant)',
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          backgroundColor: 'var(--m3-surface-container)',
          flexShrink: 0,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: 10,
                backgroundColor: 'var(--m3-primary-container)',
                color: 'var(--m3-on-primary-container)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <span className="material-icon" style={{ fontSize: 20 }}>
                keyboard
              </span>
            </div>
            <div>
              <div style={{ fontSize: 15, fontWeight: 700 }}>
                Hyprland &amp; Caelestia Keybindings
              </div>
              <div style={{ fontSize: 12, color: 'var(--m3-on-surface-variant)' }}>
                {filtered.length} shortcuts · Native Super, Alt Fallback &amp; Leader Chords
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setLeaderActive(true)}
            style={{
              border: '1px solid var(--m3-outline-variant)',
              borderRadius: 9999,
              padding: '5px 12px',
              backgroundColor: 'var(--m3-surface-container-high)',
              color: 'var(--m3-on-surface)',
              fontSize: 12,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              cursor: 'pointer',
            }}
          >
            <span className="material-icon" style={{ fontSize: 15, color: 'var(--m3-primary)' }}>
              keyboard_command_key
            </span>
            <span>Leader:</span>
            <kbd style={kbdStyle}>\</kbd>
            <span style={{ color: 'var(--m3-on-surface-variant)' }}>or</span>
            <kbd style={kbdStyle}>Alt + ;</kbd>
          </button>
        </div>

        {/* Search & Category Pills */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            flexWrap: 'wrap',
          }}
        >
          <div
            style={{
              flex: '1 1 220px',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '6px 12px',
              borderRadius: 9999,
              backgroundColor: 'var(--m3-surface-container-lowest)',
              border: '1px solid var(--m3-outline-variant)',
            }}
          >
            <span
              className="material-icon"
              style={{ fontSize: 17, color: 'var(--m3-on-surface-variant)' }}
            >
              search
            </span>
            <input
              type="text"
              data-testid="shortcuts-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search keybinds, apps, or chords..."
              style={{
                flex: 1,
                border: 'none',
                outline: 'none',
                background: 'transparent',
                color: 'var(--m3-on-surface)',
                fontSize: 13,
                fontFamily: 'var(--font-ui)',
              }}
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setQuery('')}
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--m3-on-surface-variant)',
                  cursor: 'pointer',
                  padding: 0,
                  display: 'inline-flex',
                }}
              >
                <span className="material-icon" style={{ fontSize: 16 }}>
                  close
                </span>
              </button>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {CATEGORIES.map((cat) => {
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  style={{
                    border: `1px solid ${active ? 'var(--m3-primary)' : 'var(--m3-outline-variant)'}`,
                    borderRadius: 9999,
                    padding: '4px 11px',
                    fontSize: 12,
                    fontWeight: active ? 600 : 400,
                    backgroundColor: active
                      ? 'var(--m3-primary-container)'
                      : 'var(--m3-surface-container-high)',
                    color: active
                      ? 'var(--m3-on-primary-container)'
                      : 'var(--m3-on-surface-variant)',
                    cursor: 'pointer',
                  }}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Categorized list */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          padding: 16,
          display: 'flex',
          flexDirection: 'column',
          gap: 18,
        }}
      >
        {grouped.length === 0 ? (
          <div
            style={{
              padding: 36,
              textAlign: 'center',
              color: 'var(--m3-on-surface-variant)',
              fontSize: 13,
            }}
          >
            No shortcuts matching &ldquo;{query}&rdquo;
          </div>
        ) : (
          grouped.map(([category, items]) => (
            <section key={category} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.08em',
                  color: 'var(--m3-primary)',
                  fontFamily: 'var(--font-mono)',
                  paddingLeft: 4,
                }}
              >
                {category}
              </div>

              <div
                style={{
                  borderRadius: 14,
                  border: '1px solid var(--m3-outline-variant)',
                  backgroundColor: 'var(--m3-surface-container)',
                  overflowX: 'auto',
                }}
              >
                <div style={{ minWidth: 560 }}>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns:
                        'minmax(160px, 1.4fr) minmax(110px, 1fr) minmax(130px, 1fr) 90px 84px',
                      gap: 8,
                      padding: '8px 12px',
                      borderBottom: '1px solid var(--m3-outline-variant)',
                      fontSize: 11,
                      fontWeight: 600,
                      color: 'var(--m3-on-surface-variant)',
                      backgroundColor: 'var(--m3-surface-container-high)',
                    }}
                  >
                    <span>Action</span>
                    <span>Native Hyprland</span>
                    <span>Alt Fallback</span>
                    <span>Leader Chord</span>
                    <span style={{ textAlign: 'right' }}>Trigger</span>
                  </div>

                  {items.map((item, idx) => (
                    <div
                      key={item.id}
                      data-testid={`shortcut-row-${item.id}`}
                      style={{
                        display: 'grid',
                        gridTemplateColumns:
                          'minmax(160px, 1.4fr) minmax(110px, 1fr) minmax(130px, 1fr) 90px 84px',
                        gap: 8,
                        alignItems: 'center',
                        padding: '9px 12px',
                        borderTop: idx > 0 ? '1px solid var(--m3-outline-variant)' : 'none',
                        fontSize: 13,
                      }}
                    >
                      <span style={{ color: 'var(--m3-on-surface)', fontWeight: 500 }}>
                        {item.description}
                      </span>

                      <span>
                        <kbd style={kbdStyle}>{item.nativeBind}</kbd>
                      </span>

                      <span>
                        <kbd style={kbdStyle}>{item.altFallback}</kbd>
                      </span>

                      <span>
                        {item.leaderChord ? (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <kbd style={kbdStyle}>\</kbd>
                            <kbd style={{ ...kbdStyle, color: 'var(--m3-primary)' }}>
                              {item.leaderChord}
                            </kbd>
                          </span>
                        ) : (
                          <span style={{ color: 'var(--m3-outline)', fontSize: 12 }}>—</span>
                        )}
                      </span>

                      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                        <button
                          type="button"
                          data-testid={`shortcut-trigger-${item.id}`}
                          onClick={() => triggerKeybindById(item.id)}
                          style={{
                            border: '1px solid var(--m3-outline-variant)',
                            borderRadius: 9999,
                            padding: '4px 10px',
                            backgroundColor: 'var(--m3-surface-container-high)',
                            color: 'var(--m3-primary)',
                            fontSize: 11,
                            fontWeight: 600,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 3,
                            cursor: 'pointer',
                          }}
                        >
                          <span className="material-icon" style={{ fontSize: 14 }}>
                            play_arrow
                          </span>
                          Run
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          ))
        )}
      </div>
    </div>
  );
};

const kbdStyle: React.CSSProperties = {
  display: 'inline-block',
  padding: '2px 7px',
  borderRadius: 6,
  backgroundColor: 'var(--m3-surface-container-highest)',
  border: '1px solid var(--m3-outline-variant)',
  fontFamily: 'var(--font-mono)',
  fontSize: 11,
  color: 'var(--m3-on-surface)',
  whiteSpace: 'nowrap',
};

export default ShortcutsApp;
