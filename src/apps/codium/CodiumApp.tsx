import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EditorState, Compartment, type Extension } from '@codemirror/state';
import {
  EditorView,
  drawSelection,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { searchKeymap } from '@codemirror/search';
import { autocompletion, closeBrackets } from '@codemirror/autocomplete';
import {
  HighlightStyle,
  StreamLanguage,
  bracketMatching,
  defaultHighlightStyle,
  indentOnInput,
  syntaxHighlighting,
} from '@codemirror/language';
import { javascript } from '@codemirror/lang-javascript';
import { json } from '@codemirror/lang-json';
import { css } from '@codemirror/lang-css';
import { html } from '@codemirror/lang-html';
import { markdown } from '@codemirror/lang-markdown';
import type { AppWindowProps } from '@/core/contracts';
import { useDesktopStore } from '@/core/services/desktopStore';
import {
  baseName,
  normalizePath,
  subscribeVfsWrites,
  vfsExists,
  vfsIsDir,
  vfsListDir,
  vfsReadText,
  vfsWriteText,
  type VfsEntry,
} from '@/core/vfs/vfs';
import { useWmStore } from '@/core/wm/store';
import './codium.css';

interface EditorTab {
  path: string;
  content: string;
  savedContent: string;
}

const PINNED_DOTFILES = [
  { label: 'variables.lua', path: '/home/himanshu/.config/hypr/variables.lua', icon: 'tune' },
  { label: 'shell.json', path: '/home/himanshu/.config/caelestia/shell.json', icon: 'data_object' },
  { label: 'kitty.conf', path: '/home/himanshu/.config/kitty/kitty.conf', icon: 'terminal' },
  { label: 'config.fish', path: '/home/himanshu/.config/fish/config.fish', icon: 'code' },
  { label: 'btop.conf', path: '/home/himanshu/.config/btop/btop.conf', icon: 'monitor_heart' },
  { label: 'README.md', path: '/home/himanshu/README.md', icon: 'article' },
];

const EXPLORER_ROOTS = ['/home/himanshu/Projects', '/home/himanshu/Writing', '/home/himanshu/.config'];

const DEFAULT_FILE = '/home/himanshu/.config/hypr/variables.lua';

const luaStreamLang = StreamLanguage.define({
  token(stream) {
    if (stream.match('--')) {
      stream.skipToEnd();
      return 'comment';
    }
    if (stream.match(/"([^"\\]|\\.)*"/) || stream.match(/'([^'\\]|\\.)*'/)) {
      return 'string';
    }
    if (stream.match(/\b(local|return|function|end|if|then|else|elseif|for|in|do|while|require|and|or|not)\b/)) {
      return 'keyword';
    }
    if (stream.match(/\b(true|false|nil)\b/)) {
      return 'atom';
    }
    if (stream.match(/-?\d+(\.\d+)?/)) {
      return 'number';
    }
    if (stream.match(/[A-Za-z_][\w]*/)) {
      return 'variableName';
    }
    stream.next();
    return null;
  },
});

const confStreamLang = StreamLanguage.define({
  token(stream) {
    if (stream.match(/^\s*[#;].*$/)) {
      return 'comment';
    }
    if (stream.match(/\[[^\]]+\]/)) {
      return 'heading';
    }
    if (stream.match(/"([^"\\]|\\.)*"/) || stream.match(/'([^'\\]|\\.)*'/)) {
      return 'string';
    }
    if (stream.match(/\b(if|else|end|and|set|alias|abbr|function|status|command|true|false|yes|no|on|off)\b/)) {
      return 'keyword';
    }
    if (stream.match(/-?\d+(\.\d+)?/)) {
      return 'number';
    }
    if (stream.match(/[A-Za-z_][\w-]*/)) {
      return 'propertyName';
    }
    stream.next();
    return null;
  },
});

// Remap defaultHighlightStyle tags to Caelestia M3 Dark palette without extra external deps
const caelestiaHighlightStyle = HighlightStyle.define(
  defaultHighlightStyle.specs.map((spec) => {
    switch (spec.color) {
      case '#708':
        return { tag: spec.tag, color: '#b6ebfc' }; // keyword -> tertiary
      case '#219':
        return { tag: spec.tag, color: '#cec06b' }; // atom / bool -> term13
      case '#164':
        return { tag: spec.tag, color: '#92fbbc' }; // number -> term3
      case '#a11':
        return { tag: spec.tag, color: '#69e1ae' }; // string -> term2
      case '#e40':
        return { tag: spec.tag, color: '#fa746f' }; // regexp / escape -> error
      case '#00f':
        return { tag: spec.tag, color: '#9dd1c2' }; // definition -> primary
      case '#30a':
        return { tag: spec.tag, color: '#dde8e3' }; // variable -> onSurface
      case '#085':
        return { tag: spec.tag, color: '#7aaee9' }; // type / class -> term5
      case '#167':
        return { tag: spec.tag, color: '#a5c8bd' }; // property -> term12
      case '#256':
      case '#940':
        return { tag: spec.tag, color: '#6d7874', fontStyle: 'italic' }; // comment -> outline
      case '#f00':
        return { tag: spec.tag, color: '#fa746f', textDecoration: 'underline' };
      default:
        return {
          tag: spec.tag,
          color: spec.color === '#404740' ? '#6d7874' : undefined,
          fontWeight: spec.fontWeight,
          fontStyle: spec.fontStyle,
          textDecoration: spec.textDecoration,
        };
    }
  }),
);

const caelestiaEditorTheme = EditorView.theme(
  {
    '&': {
      backgroundColor: 'var(--m3-surface, #0a0f0e)',
      color: 'var(--m3-on-surface, #dde8e3)',
      height: '100%',
    },
    '.cm-gutters': {
      backgroundColor: 'var(--m3-surface-container-low, #0e1513)',
      color: 'var(--m3-outline, #6d7874)',
      borderRight: '1px solid color-mix(in srgb, var(--m3-outline-variant, #404a47) 35%, transparent)',
      minWidth: '42px',
    },
    '.cm-activeLineGutter': {
      backgroundColor: 'var(--m3-surface-container, #131b19)',
      color: 'var(--m3-primary, #9dd1c2)',
    },
    '.cm-activeLine': {
      backgroundColor: 'color-mix(in srgb, var(--m3-surface-container-high, #19211f) 55%, transparent)',
    },
    '.cm-cursor, .cm-dropCursor': {
      borderLeftColor: 'var(--m3-primary, #9dd1c2)',
      borderLeftWidth: '2px',
    },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': {
      backgroundColor: 'color-mix(in srgb, var(--m3-primary-container, #295b50) 75%, transparent)',
    },
    '.cm-matchingBracket': {
      backgroundColor: 'color-mix(in srgb, var(--m3-primary, #9dd1c2) 25%, transparent)',
      outline: '1px solid var(--m3-primary, #9dd1c2)',
    },
  },
  { dark: true },
);

function getLanguageForPath(filePath: string): { label: string; ext: Extension } {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.ts') || lower.endsWith('.tsx')) {
    return { label: 'TypeScript', ext: javascript({ typescript: true, jsx: lower.endsWith('.tsx') }) };
  }
  if (lower.endsWith('.js') || lower.endsWith('.jsx')) {
    return { label: 'JavaScript', ext: javascript({ jsx: lower.endsWith('.jsx') }) };
  }
  if (lower.endsWith('.json')) {
    return { label: 'JSON', ext: json() };
  }
  if (lower.endsWith('.css')) {
    return { label: 'CSS', ext: css() };
  }
  if (lower.endsWith('.html')) {
    return { label: 'HTML', ext: html() };
  }
  if (lower.endsWith('.md')) {
    return { label: 'Markdown', ext: markdown() };
  }
  if (lower.endsWith('.lua')) {
    return { label: 'Lua', ext: luaStreamLang };
  }
  if (lower.endsWith('.fish') || lower.endsWith('.conf') || lower.endsWith('.toml') || lower.endsWith('.txt')) {
    return { label: lower.split('.').pop()?.toUpperCase() ?? 'Config', ext: confStreamLang };
  }
  return { label: 'Plain Text', ext: [] };
}

function renderInlineMd(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const regex = /(\[([^\]]+)\]\((https?:\/\/[^)]+)\)|`([^`]+)`|\*\*([^*]+)\*\*|\*([^*]+)\*)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      parts.push(text.slice(lastIdx, match.index));
    }
    if (match[2] && match[3]) {
      parts.push(
        <a key={key++} href={match[3]} target="_blank" rel="noreferrer">
          {match[2]}
        </a>,
      );
    } else if (match[4]) {
      parts.push(<code key={key++}>{match[4]}</code>);
    } else if (match[5]) {
      parts.push(<strong key={key++}>{match[5]}</strong>);
    } else if (match[6]) {
      parts.push(<em key={key++}>{match[6]}</em>);
    }
    lastIdx = regex.lastIndex;
  }
  if (lastIdx < text.length) {
    parts.push(text.slice(lastIdx));
  }
  return parts;
}

const MarkdownPreview: React.FC<{ source: string }> = ({ source }) => {
  const blocks = useMemo(() => {
    const lines = source.split('\n');
    const nodes: React.ReactNode[] = [];
    let i = 0;
    let key = 0;
    while (i < lines.length) {
      const line = lines[i];
      if (line.startsWith('```')) {
        const codeLines: string[] = [];
        i++;
        while (i < lines.length && !lines[i].startsWith('```')) {
          codeLines.push(lines[i]);
          i++;
        }
        i++;
        nodes.push(
          <pre key={key++}>
            <code>{codeLines.join('\n')}</code>
          </pre>,
        );
        continue;
      }
      if (line.startsWith('### ')) {
        nodes.push(<h3 key={key++}>{renderInlineMd(line.slice(4))}</h3>);
      } else if (line.startsWith('## ')) {
        nodes.push(<h2 key={key++}>{renderInlineMd(line.slice(3))}</h2>);
      } else if (line.startsWith('# ')) {
        nodes.push(<h1 key={key++}>{renderInlineMd(line.slice(2))}</h1>);
      } else if (line.startsWith('> ')) {
        nodes.push(<blockquote key={key++}>{renderInlineMd(line.slice(2))}</blockquote>);
      } else if (line.startsWith('- ') || line.startsWith('* ')) {
        const items: string[] = [];
        while (i < lines.length && (lines[i].startsWith('- ') || lines[i].startsWith('* '))) {
          items.push(lines[i].slice(2));
          i++;
        }
        nodes.push(
          <ul key={key++}>
            {items.map((item, idx) => (
              <li key={idx}>{renderInlineMd(item)}</li>
            ))}
          </ul>,
        );
        continue;
      } else if (line.trim()) {
        nodes.push(<p key={key++}>{renderInlineMd(line)}</p>);
      }
      i++;
    }
    return nodes;
  }, [source]);

  return (
    <div className="codium-md-preview" data-testid="codium-md-preview">
      {blocks}
    </div>
  );
};

interface ExplorerNode {
  entry: VfsEntry;
  depth: number;
}

function collectExplorerNodes(
  dirPath: string,
  expanded: Record<string, boolean>,
  depth = 0,
): ExplorerNode[] {
  if (!vfsExists(dirPath) || !vfsIsDir(dirPath)) return [];
  const out: ExplorerNode[] = [];
  for (const entry of vfsListDir(dirPath)) {
    out.push({ entry, depth });
    if (entry.isDirectory && expanded[entry.path]) {
      out.push(...collectExplorerNodes(entry.path, expanded, depth + 1));
    }
  }
  return out;
}

const CodiumApp: React.FC<AppWindowProps> = ({ windowId, launchArgs }) => {
  const initialFile = useMemo(() => {
    const requested = launchArgs?.filePath ? normalizePath(launchArgs.filePath) : DEFAULT_FILE;
    return vfsExists(requested) && !vfsIsDir(requested) ? requested : DEFAULT_FILE;
  }, [launchArgs?.filePath]);

  const readSafe = useCallback((filePath: string): string => {
    try {
      return vfsExists(filePath) && !vfsIsDir(filePath) ? vfsReadText(filePath) : '';
    } catch {
      return '';
    }
  }, []);

  const [tabs, setTabs] = useState<EditorTab[]>(() => [
    { path: initialFile, content: readSafe(initialFile), savedContent: readSafe(initialFile) },
  ]);
  const [activePath, setActivePath] = useState<string>(initialFile);
  const [cursorPos, setCursorPos] = useState({ line: 1, col: 1 });
  const [showMdPreview, setShowMdPreview] = useState(false);
  const [expandedDirs, setExpandedDirs] = useState<Record<string, boolean>>({
    '/home/himanshu/Projects': true,
    '/home/himanshu/Writing': true,
    '/home/himanshu/.config': false,
    '/home/himanshu/.config/hypr': true,
    '/home/himanshu/.config/caelestia': true,
  });
  const [vfsTick, setVfsTick] = useState(0);

  const cmHostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const langCompartmentRef = useRef(new Compartment());
  const activePathRef = useRef(activePath);
  const tabsRef = useRef(tabs);
  const syncingFromStateRef = useRef(false);

  activePathRef.current = activePath;
  tabsRef.current = tabs;

  const activeTab = useMemo(
    () => tabs.find((t) => t.path === activePath) ?? tabs[0] ?? null,
    [activePath, tabs],
  );

  const openFile = useCallback(
    (rawPath: string) => {
      const target = normalizePath(rawPath);
      if (!vfsExists(target) || vfsIsDir(target)) return;
      setTabs((prev) => {
        if (prev.some((t) => t.path === target)) return prev;
        const text = readSafe(target);
        return [...prev, { path: target, content: text, savedContent: text }];
      });
      setActivePath(target);
    },
    [readSafe],
  );

  useEffect(() => {
    if (launchArgs?.filePath) {
      openFile(launchArgs.filePath);
    }
  }, [launchArgs?.filePath, openFile]);

  useEffect(() => {
    return subscribeVfsWrites((writtenPath, writtenContent) => {
      setVfsTick((t) => t + 1);
      setTabs((prev) =>
        prev.map((t) => {
          if (t.path !== writtenPath) return t;
          const isClean = t.content === t.savedContent;
          if (!isClean && writtenContent !== t.content) return t;
          return { ...t, content: writtenContent, savedContent: writtenContent };
        }),
      );
      if (writtenPath === activePathRef.current && viewRef.current) {
        const currentDoc = viewRef.current.state.doc.toString();
        const curTab = tabsRef.current.find((t) => t.path === writtenPath);
        const isClean = curTab ? curTab.content === curTab.savedContent : true;
        if (isClean && currentDoc !== writtenContent) {
          syncingFromStateRef.current = true;
          viewRef.current.dispatch({
            changes: { from: 0, to: currentDoc.length, insert: writtenContent },
          });
          syncingFromStateRef.current = false;
        }
      }
    });
  }, []);

  useEffect(() => {
    if (activeTab) {
      useWmStore.getState().setWindowTitle(windowId, `${baseName(activeTab.path)} — Codium`);
    }
  }, [activeTab?.path, windowId]);

  const saveActiveFile = useCallback(() => {
    const curPath = activePathRef.current;
    const view = viewRef.current;
    const content = view ? view.state.doc.toString() : tabsRef.current.find((t) => t.path === curPath)?.content ?? '';
    if (!curPath) return;

    vfsWriteText(curPath, content);
    setTabs((prev) =>
      prev.map((t) => (t.path === curPath ? { ...t, content, savedContent: content } : t)),
    );

    // Note: variables.lua and shell.json trigger live hot-reload toasts via bootstrap.ts
    if (
      curPath !== '/home/himanshu/.config/hypr/variables.lua' &&
      curPath !== '/home/himanshu/.config/caelestia/shell.json'
    ) {
      useDesktopStore.getState().pushToast({
        title: 'File Saved',
        message: curPath.replace('/home/himanshu', '~'),
        icon: 'save',
        severity: 'success',
        durationMs: 2500,
      });
    }
  }, []);

  const saveActiveFileRef = useRef(saveActiveFile);
  saveActiveFileRef.current = saveActiveFile;

  // Mount CodeMirror 6 once
  useEffect(() => {
    const host = cmHostRef.current;
    if (!host) return;

    const initialTab = tabsRef.current.find((t) => t.path === activePathRef.current) ?? tabsRef.current[0];
    const langInfo = getLanguageForPath(initialTab?.path ?? DEFAULT_FILE);

    const state = EditorState.create({
      doc: initialTab?.content ?? '',
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightActiveLine(),
        history(),
        drawSelection(),
        indentOnInput(),
        bracketMatching(),
        closeBrackets(),
        autocompletion(),
        caelestiaEditorTheme,
        syntaxHighlighting(caelestiaHighlightStyle, { fallback: true }),
        langCompartmentRef.current.of(langInfo.ext),
        keymap.of([
          {
            key: 'Mod-s',
            run: () => {
              saveActiveFileRef.current();
              return true;
            },
          },
          indentWithTab,
          ...defaultKeymap,
          ...historyKeymap,
          ...searchKeymap,
        ]),
        EditorView.updateListener.of((update) => {
          if (update.selectionSet || update.docChanged) {
            const head = update.state.selection.main.head;
            const lineObj = update.state.doc.lineAt(head);
            setCursorPos({ line: lineObj.number, col: head - lineObj.from + 1 });
          }
          if (update.docChanged && !syncingFromStateRef.current) {
            const nextText = update.state.doc.toString();
            const curPath = activePathRef.current;
            setTabs((prev) =>
              prev.map((t) => (t.path === curPath ? { ...t, content: nextText } : t)),
            );
          }
        }),
      ],
    });

    const view = new EditorView({ state, parent: host });
    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, []);

  // Sync EditorView when active tab switches
  useEffect(() => {
    const view = viewRef.current;
    if (!view || !activeTab) return;
    const currentDoc = view.state.doc.toString();
    const langInfo = getLanguageForPath(activeTab.path);

    syncingFromStateRef.current = true;
    view.dispatch({
      changes: currentDoc === activeTab.content ? undefined : { from: 0, to: currentDoc.length, insert: activeTab.content },
      effects: langCompartmentRef.current.reconfigure(langInfo.ext),
    });
    syncingFromStateRef.current = false;
  }, [activeTab?.path]);

  const closeTab = useCallback(
    (targetPath: string, e?: React.MouseEvent) => {
      e?.stopPropagation();
      setTabs((prev) => {
        if (prev.length <= 1) return prev;
        const idx = prev.findIndex((t) => t.path === targetPath);
        const next = prev.filter((t) => t.path !== targetPath);
        if (activePath === targetPath && next.length > 0) {
          const fallback = next[Math.max(0, idx - 1)] ?? next[0];
          setActivePath(fallback.path);
        }
        return next;
      });
    },
    [activePath],
  );

  const explorerSections = useMemo(() => {
    return EXPLORER_ROOTS.map((root) => ({
      root,
      label: root.replace('/home/himanshu/', '~/'),
      nodes: collectExplorerNodes(root, expandedDirs),
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expandedDirs, vfsTick]);

  const isMarkdown = Boolean(activeTab?.path.toLowerCase().endsWith('.md'));
  const langLabel = activeTab ? getLanguageForPath(activeTab.path).label : 'Plain Text';
  const isDirty = Boolean(activeTab && activeTab.content !== activeTab.savedContent);

  return (
    <div
      className="codium-root"
      data-testid="codium-app"
      data-active-file={activeTab?.path ?? ''}
      onKeyDown={(e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
          e.preventDefault();
          e.stopPropagation();
          saveActiveFile();
        }
      }}
    >
      {/* Top Tab Bar + Actions */}
      <div className="codium-topbar">
        <div className="codium-tabs" role="tablist">
          {tabs.map((tab) => {
            const name = baseName(tab.path);
            const dirty = tab.content !== tab.savedContent;
            const active = tab.path === activeTab?.path;
            return (
              <div
                key={tab.path}
                role="tab"
                aria-selected={active}
                className={`codium-tab ${active ? 'active' : ''}`}
                data-testid={`codium-tab-${name}`}
                data-path={tab.path}
                onClick={() => setActivePath(tab.path)}
              >
                <span className="material-icon" style={{ fontSize: 14, color: 'var(--m3-primary)' }}>
                  {name.endsWith('.md') ? 'article' : 'code'}
                </span>
                <span>{name}</span>
                {dirty && (
                  <span className="codium-dirty-dot" data-testid={`codium-dirty-${name}`} title="Unsaved changes">
                    ●
                  </span>
                )}
                {tabs.length > 1 && (
                  <button
                    type="button"
                    className="codium-tab-close"
                    aria-label={`Close ${name}`}
                    onClick={(e) => closeTab(tab.path, e)}
                  >
                    <span className="material-icon" style={{ fontSize: 13 }}>
                      close
                    </span>
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <div className="codium-actions">
          {isMarkdown && (
            <button
              type="button"
              className={`codium-btn ${showMdPreview ? 'active' : ''}`}
              data-testid="codium-preview-toggle"
              onClick={() => setShowMdPreview((v) => !v)}
            >
              <span className="material-icon">preview</span>
              <span>Preview</span>
            </button>
          )}
          <button
            type="button"
            className="codium-btn primary"
            data-testid="codium-save-btn"
            onClick={saveActiveFile}
          >
            <span className="material-icon">save</span>
            <span>Save{isDirty ? ' *' : ''}</span>
          </button>
        </div>
      </div>

      {/* Main Split: Explorer + CodeMirror 6 + Optional MD Preview */}
      <div className="codium-body">
        <aside className="codium-explorer" aria-label="File Explorer">
          <div>
            <div className="codium-section-title">Dotfiles &amp; Home</div>
            <div className="codium-tree-list">
              {PINNED_DOTFILES.map((item) => (
                <button
                  key={item.path}
                  type="button"
                  className={`codium-tree-item ${activeTab?.path === item.path ? 'active' : ''}`}
                  data-testid={`codium-explorer-${item.label}`}
                  onClick={() => openFile(item.path)}
                >
                  <span className="material-icon" style={{ color: 'var(--m3-primary)' }}>
                    {item.icon}
                  </span>
                  <span className="codium-tree-label">{item.label}</span>
                </button>
              ))}
            </div>
          </div>

          {explorerSections.map((sec) => (
            <div key={sec.root}>
              <div className="codium-section-title">{sec.label}</div>
              <div className="codium-tree-list">
                {sec.nodes.map(({ entry, depth }) => {
                  const isExp = Boolean(expandedDirs[entry.path]);
                  return (
                    <button
                      key={entry.path}
                      type="button"
                      className={`codium-tree-item ${activeTab?.path === entry.path ? 'active' : ''}`}
                      style={{ paddingLeft: 8 + depth * 12 }}
                      onClick={() => {
                        if (entry.isDirectory) {
                          setExpandedDirs((prev) => ({ ...prev, [entry.path]: !prev[entry.path] }));
                        } else {
                          openFile(entry.path);
                        }
                      }}
                    >
                      <span
                        className="material-icon"
                        style={{
                          color: entry.isDirectory
                            ? 'var(--m3-secondary)'
                            : 'var(--m3-on-surface-variant)',
                        }}
                      >
                        {entry.isDirectory
                          ? isExp
                            ? 'keyboard_arrow_down'
                            : 'chevron_right'
                          : 'description'}
                      </span>
                      <span className="codium-tree-label">{entry.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </aside>

        <div className="codium-editor-pane">
          <div ref={cmHostRef} className="codium-cm-host" data-testid="codium-editor" />
          {isMarkdown && showMdPreview && activeTab && (
            <MarkdownPreview source={activeTab.content} />
          )}
        </div>
      </div>

      {/* Statusbar */}
      <div className="codium-statusbar" data-testid="codium-statusbar">
        <div className="codium-status-group">
          <span>{activeTab?.path.replace('/home/himanshu', '~') ?? '—'}</span>
          {isDirty && <span style={{ color: 'var(--m3-primary)' }}>Modified</span>}
        </div>
        <div className="codium-status-group">
          <span data-testid="codium-cursor-pos">
            Ln {cursorPos.line}, Col {cursorPos.col}
          </span>
          <span>UTF-8</span>
          <span>{langLabel}</span>
        </div>
      </div>
    </div>
  );
};

export default CodiumApp;
