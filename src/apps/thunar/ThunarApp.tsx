import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AppWindowProps } from '@/core/contracts';
import { launchAppById } from '@/core/services/bootstrap';
import { useDesktopStore } from '@/core/services/desktopStore';
import {
  baseName,
  normalizePath,
  parentDir,
  subscribeVfsWrites,
  vfsExists,
  vfsIsDir,
  vfsListDir,
  vfsMkdir,
  vfsMove,
  vfsRemove,
  vfsWriteText,
  type VfsEntry,
} from '@/core/vfs/vfs';
import { useWmStore } from '@/core/wm/store';
import './thunar.css';

interface PlaceItem {
  label: string;
  path: string;
  icon: string;
  accent?: boolean;
}

const PLACES: PlaceItem[] = [
  { label: 'himanshu', path: '/home/himanshu', icon: 'home' },
  { label: 'Desktop', path: '/home/himanshu/Desktop', icon: 'folder', accent: true },
  { label: 'Documents', path: '/home/himanshu/Documents', icon: 'description' },
  { label: 'Projects', path: '/home/himanshu/Projects', icon: 'folder_special' },
  { label: 'Writing', path: '/home/himanshu/Writing', icon: 'edit_note' },
  { label: 'Downloads', path: '/home/himanshu/Downloads', icon: 'download' },
  { label: '.config', path: '/home/himanshu/.config', icon: 'settings' },
  { label: 'Wallpapers', path: '/home/himanshu/Wallpapers', icon: 'wallpaper' },
];

const DEVICES: PlaceItem[] = [{ label: 'File System', path: '/', icon: 'hard_drive' }];

const MEDIA_ASSET_MAP: Record<string, { kind: 'image' | 'video'; src: string; poster?: string }> = {
  '/home/himanshu/Wallpapers/pokemon.mp4': {
    kind: 'video',
    src: '/assets/wallpaper/pokemon-15fps.webm',
    poster: '/assets/wallpaper/pokemon-poster.webp',
  },
  '/home/himanshu/Wallpapers/forest-night.webp': {
    kind: 'image',
    src: '/assets/wallpaper/forest-night.webp',
  },
  '/home/himanshu/Wallpapers/caelestia-default.webp': {
    kind: 'image',
    src: '/assets/wallpaper/caelestia-default.webp',
  },
  '/home/himanshu/Customisations/Kitty/gifs/tentacruel.webp': {
    kind: 'image',
    src: '/assets/sprites/tentacruel.webp',
  },
  '/home/himanshu/Customisations/Kitty/gifs/charizard.webp': {
    kind: 'image',
    src: '/assets/sprites/charizard.webp',
  },
  '/home/himanshu/Customisations/Kitty/gifs/mega-greninja.webp': {
    kind: 'image',
    src: '/assets/sprites/mega-greninja.webp',
  },
  '/home/himanshu/Customisations/Kitty/gifs/iron-crown.webp': {
    kind: 'image',
    src: '/assets/sprites/iron-crown.webp',
  },
};

const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'bmp', 'mp4', 'webm']);

function getExtension(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}

function isMediaEntry(entry: VfsEntry): boolean {
  if (entry.isDirectory) return false;
  if (MEDIA_ASSET_MAP[entry.path]) return true;
  return IMAGE_EXTS.has(getExtension(entry.name));
}

function getEntryIcon(entry: VfsEntry): { icon: string; color: string } {
  if (entry.isDirectory) {
    return { icon: 'folder', color: 'var(--m3-primary, #9dd1c2)' };
  }
  const ext = getExtension(entry.name);
  if (IMAGE_EXTS.has(ext) || MEDIA_ASSET_MAP[entry.path]) {
    return { icon: 'image', color: 'var(--m3-tertiary, #b6ebfc)' };
  }
  if (['lua', 'json', 'conf', 'toml', 'fish', 'ts', 'tsx', 'js', 'css', 'html'].includes(ext)) {
    return { icon: 'code', color: 'var(--term-2, #69e1ae)' };
  }
  if (ext === 'md' || ext === 'txt') {
    return { icon: 'article', color: 'var(--m3-secondary, #b1ccc4)' };
  }
  return { icon: 'draft', color: 'var(--m3-on-surface-variant, #a2aea9)' };
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
}

function formatDate(ms: number): string {
  if (!ms) return '—';
  const d = new Date(ms);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

type InlinePromptState =
  | { kind: 'mkdir'; value: string }
  | { kind: 'mkfile'; value: string }
  | { kind: 'rename'; entry: VfsEntry; value: string }
  | null;

type ContextMenuState = {
  x: number;
  y: number;
  entry: VfsEntry | null;
} | null;

type MenuName = 'File' | 'Edit' | 'View' | 'Go' | 'Bookmarks' | 'Help' | null;

const ThunarApp: React.FC<AppWindowProps> = ({ windowId, launchArgs }) => {
  const initialPath = useMemo(() => {
    const requested = launchArgs?.path ? normalizePath(launchArgs.path) : '/home/himanshu';
    return vfsExists(requested) && vfsIsDir(requested) ? requested : '/home/himanshu';
  }, [launchArgs?.path]);

  const [history, setHistory] = useState<string[]>([initialPath]);
  const [histIndex, setHistIndex] = useState(0);
  const currentPath = history[histIndex] ?? '/home/himanshu';

  const [pathInput, setPathInput] = useState(currentPath);
  const [showHidden, setShowHidden] = useState(false);
  const [viewMode, setViewMode] = useState<'icon' | 'list'>('icon');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [entries, setEntries] = useState<VfsEntry[]>([]);
  const [openMenu, setOpenMenu] = useState<MenuName>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState>(null);
  const [inlinePrompt, setInlinePrompt] = useState<InlinePromptState>(null);
  const [previewEntry, setPreviewEntry] = useState<VfsEntry | null>(null);
  const [bookmarks, setBookmarks] = useState<PlaceItem[]>(PLACES);
  const [aboutOpen, setAboutOpen] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const promptInputRef = useRef<HTMLInputElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const refreshDir = useCallback(() => {
    try {
      if (vfsExists(currentPath) && vfsIsDir(currentPath)) {
        setEntries(vfsListDir(currentPath));
      } else {
        setEntries([]);
      }
    } catch {
      setEntries([]);
    }
  }, [currentPath]);

  useEffect(() => {
    setPathInput(currentPath);
    refreshDir();
    const label = currentPath === '/' ? 'File System' : baseName(currentPath);
    useWmStore.getState().setWindowTitle(windowId, `${label} - Thunar`);
  }, [currentPath, refreshDir, windowId]);

  useEffect(() => {
    return subscribeVfsWrites(() => {
      refreshDir();
    });
  }, [refreshDir]);

  useEffect(() => {
    if (inlinePrompt) {
      window.requestAnimationFrame(() => {
        promptInputRef.current?.focus();
        promptInputRef.current?.select();
      });
    }
  }, [inlinePrompt]);

  useEffect(() => {
    if (searchOpen) {
      window.requestAnimationFrame(() => searchInputRef.current?.focus());
    }
  }, [searchOpen]);

  const navigateTo = useCallback(
    (rawTarget: string) => {
      const target = normalizePath(rawTarget, currentPath);
      if (!vfsExists(target) || !vfsIsDir(target)) {
        useDesktopStore.getState().pushToast({
          title: 'Directory Not Found',
          message: `${target} does not exist`,
          icon: 'folder_off',
          severity: 'warning',
        });
        setPathInput(currentPath);
        return;
      }
      if (target === currentPath) {
        refreshDir();
        return;
      }
      setHistory((prev) => [...prev.slice(0, histIndex + 1), target]);
      setHistIndex((i) => i + 1);
      setSelectedPath(null);
      setContextMenu(null);
      setOpenMenu(null);
    },
    [currentPath, histIndex, refreshDir],
  );

  // Sync if launchArgs.path updates on an existing window
  useEffect(() => {
    if (launchArgs?.path) {
      const target = normalizePath(launchArgs.path);
      if (target !== currentPath && vfsExists(target) && vfsIsDir(target)) {
        navigateTo(target);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [launchArgs?.path]);

  const goBack = useCallback(() => {
    if (histIndex > 0) {
      setHistIndex((i) => i - 1);
      setSelectedPath(null);
    }
  }, [histIndex]);

  const goForward = useCallback(() => {
    if (histIndex < history.length - 1) {
      setHistIndex((i) => i + 1);
      setSelectedPath(null);
    }
  }, [histIndex, history.length]);

  const goUp = useCallback(() => {
    if (currentPath !== '/') {
      navigateTo(parentDir(currentPath));
    }
  }, [currentPath, navigateTo]);

  const visibleEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((entry) => {
      if (!showHidden && entry.name.startsWith('.')) return false;
      if (q && !entry.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [entries, showHidden, searchQuery]);

  const openEntry = useCallback(
    (entry: VfsEntry) => {
      if (entry.isDirectory) {
        navigateTo(entry.path);
        return;
      }
      if (isMediaEntry(entry)) {
        setPreviewEntry(entry);
        return;
      }
      launchAppById('codium', { filePath: entry.path });
    },
    [navigateTo],
  );

  const openTerminalHere = useCallback(
    (dirPath = currentPath) => {
      launchAppById('kitty', { cwd: dirPath });
      setContextMenu(null);
      setOpenMenu(null);
    },
    [currentPath],
  );

  const handleDelete = useCallback(
    (entry: VfsEntry) => {
      try {
        vfsRemove(entry.path, true);
        if (selectedPath === entry.path) setSelectedPath(null);
        refreshDir();
      } catch (err) {
        useDesktopStore.getState().pushToast({
          title: 'Delete Failed',
          message: err instanceof Error ? err.message : 'Unable to delete item',
          icon: 'error',
          severity: 'error',
        });
      }
      setContextMenu(null);
    },
    [refreshDir, selectedPath],
  );

  const commitInlinePrompt = useCallback(() => {
    if (!inlinePrompt) return;
    const trimmed = inlinePrompt.value.trim();
    if (!trimmed) {
      setInlinePrompt(null);
      return;
    }
    try {
      if (inlinePrompt.kind === 'mkdir') {
        const dest = normalizePath(trimmed, currentPath);
        vfsMkdir(dest);
        refreshDir();
        setSelectedPath(dest);
      } else if (inlinePrompt.kind === 'mkfile') {
        const dest = normalizePath(trimmed, currentPath);
        if (!vfsExists(dest)) {
          vfsWriteText(dest, '');
        }
        refreshDir();
        setSelectedPath(dest);
      } else if (inlinePrompt.kind === 'rename') {
        const dest = normalizePath(trimmed, parentDir(inlinePrompt.entry.path));
        if (dest !== inlinePrompt.entry.path) {
          vfsMove(inlinePrompt.entry.path, dest);
          refreshDir();
          setSelectedPath(dest);
        }
      }
    } catch (err) {
      useDesktopStore.getState().pushToast({
        title: 'Filesystem Action Failed',
        message: err instanceof Error ? err.message : 'Operation failed',
        icon: 'error',
        severity: 'error',
      });
    }
    setInlinePrompt(null);
  }, [currentPath, inlinePrompt, refreshDir]);

  // Global close dropdown/context menu on outside click + Ctrl+H shortcut
  useEffect(() => {
    const closePopups = () => {
      setOpenMenu(null);
      setContextMenu(null);
    };
    window.addEventListener('click', closePopups);
    return () => window.removeEventListener('click', closePopups);
  }, []);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'h') {
        e.preventDefault();
        e.stopPropagation();
        setShowHidden((prev) => !prev);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        e.stopPropagation();
        setSearchOpen((prev) => !prev);
      } else if (e.key === 'Backspace' && document.activeElement?.tagName !== 'INPUT') {
        e.preventDefault();
        goUp();
      } else if (e.key === 'Delete' && selectedPath && document.activeElement?.tagName !== 'INPUT') {
        const target = visibleEntries.find((entry) => entry.path === selectedPath);
        if (target) handleDelete(target);
      } else if (e.key === 'Escape') {
        setContextMenu(null);
        setOpenMenu(null);
        setPreviewEntry(null);
        setAboutOpen(false);
        if (inlinePrompt) setInlinePrompt(null);
      }
    },
    [goUp, handleDelete, inlinePrompt, selectedPath, visibleEntries],
  );

  const selectedEntry = useMemo(
    () => visibleEntries.find((e) => e.path === selectedPath) ?? null,
    [selectedPath, visibleEntries],
  );

  const previewMedia = useMemo(() => {
    if (!previewEntry) return null;
    const mapped = MEDIA_ASSET_MAP[previewEntry.path];
    if (mapped) return mapped;
    return { kind: 'image' as const, src: '/assets/wallpaper/forest-night.webp' };
  }, [previewEntry]);

  return (
    <div
      ref={rootRef}
      className="thunar-root"
      data-testid="thunar-app"
      data-cwd={currentPath}
      tabIndex={0}
      onKeyDown={handleKeyDown}
    >
      {/* Top Menubar */}
      <div className="thunar-menubar" onClick={(e) => e.stopPropagation()}>
        {(['File', 'Edit', 'View', 'Go', 'Bookmarks', 'Help'] as const).map((name) => (
          <div key={name} className="thunar-menu-trigger">
            <button
              type="button"
              className={`thunar-menu-btn ${openMenu === name ? 'active' : ''}`}
              onClick={() => setOpenMenu((cur) => (cur === name ? null : name))}
            >
              {name}
            </button>

            {openMenu === name && (
              <div className="thunar-dropdown">
                {name === 'File' && (
                  <>
                    <button
                      type="button"
                      className="thunar-dropdown-item"
                      onClick={() => {
                        setInlinePrompt({ kind: 'mkdir', value: 'New Folder' });
                        setOpenMenu(null);
                      }}
                    >
                      <span>Create Folder...</span>
                      <span className="thunar-shortcut">Ctrl+Shift+N</span>
                    </button>
                    <button
                      type="button"
                      className="thunar-dropdown-item"
                      onClick={() => {
                        setInlinePrompt({ kind: 'mkfile', value: 'untitled.txt' });
                        setOpenMenu(null);
                      }}
                    >
                      <span>Create Document...</span>
                    </button>
                    <button
                      type="button"
                      className="thunar-dropdown-item"
                      onClick={() => openTerminalHere(currentPath)}
                    >
                      <span>Open Terminal Here</span>
                    </button>
                    <div className="thunar-dropdown-sep" />
                    <button
                      type="button"
                      className="thunar-dropdown-item"
                      onClick={() => useWmStore.getState().closeWindow(windowId)}
                    >
                      <span>Close Window</span>
                      <span className="thunar-shortcut">Super+Q</span>
                    </button>
                  </>
                )}

                {name === 'Edit' && (
                  <>
                    <button
                      type="button"
                      className="thunar-dropdown-item"
                      disabled={!selectedEntry}
                      onClick={() => {
                        if (selectedEntry) {
                          setInlinePrompt({ kind: 'rename', entry: selectedEntry, value: selectedEntry.name });
                        }
                        setOpenMenu(null);
                      }}
                    >
                      <span>Rename...</span>
                      <span className="thunar-shortcut">F2</span>
                    </button>
                    <button
                      type="button"
                      className="thunar-dropdown-item"
                      disabled={!selectedEntry}
                      onClick={() => {
                        if (selectedEntry) handleDelete(selectedEntry);
                        setOpenMenu(null);
                      }}
                    >
                      <span>Delete</span>
                      <span className="thunar-shortcut">Del</span>
                    </button>
                  </>
                )}

                {name === 'View' && (
                  <>
                    <button
                      type="button"
                      className="thunar-dropdown-item"
                      onClick={() => {
                        setShowHidden((v) => !v);
                        setOpenMenu(null);
                      }}
                    >
                      <span>{showHidden ? '✓ ' : ''}Show Hidden Files</span>
                      <span className="thunar-shortcut">Ctrl+H</span>
                    </button>
                    <div className="thunar-dropdown-sep" />
                    <button
                      type="button"
                      className="thunar-dropdown-item"
                      onClick={() => {
                        setViewMode('icon');
                        setOpenMenu(null);
                      }}
                    >
                      <span>{viewMode === 'icon' ? '✓ ' : ''}View as Icons</span>
                    </button>
                    <button
                      type="button"
                      className="thunar-dropdown-item"
                      onClick={() => {
                        setViewMode('list');
                        setOpenMenu(null);
                      }}
                    >
                      <span>{viewMode === 'list' ? '✓ ' : ''}View as Detailed List</span>
                    </button>
                  </>
                )}

                {name === 'Go' && (
                  <>
                    <button type="button" className="thunar-dropdown-item" disabled={histIndex === 0} onClick={goBack}>
                      <span>Back</span>
                    </button>
                    <button
                      type="button"
                      className="thunar-dropdown-item"
                      disabled={histIndex >= history.length - 1}
                      onClick={goForward}
                    >
                      <span>Forward</span>
                    </button>
                    <button type="button" className="thunar-dropdown-item" disabled={currentPath === '/'} onClick={goUp}>
                      <span>Open Parent</span>
                      <span className="thunar-shortcut">Bksp</span>
                    </button>
                    <div className="thunar-dropdown-sep" />
                    <button
                      type="button"
                      className="thunar-dropdown-item"
                      onClick={() => navigateTo('/home/himanshu')}
                    >
                      <span>Home</span>
                    </button>
                    <button
                      type="button"
                      className="thunar-dropdown-item"
                      onClick={() => navigateTo('/home/himanshu/.config')}
                    >
                      <span>~/.config</span>
                    </button>
                  </>
                )}

                {name === 'Bookmarks' && (
                  <>
                    <button
                      type="button"
                      className="thunar-dropdown-item"
                      onClick={() => {
                        const label = currentPath === '/' ? 'File System' : baseName(currentPath);
                        if (!bookmarks.some((b) => b.path === currentPath)) {
                          setBookmarks((prev) => [...prev, { label, path: currentPath, icon: 'bookmark' }]);
                        }
                        setOpenMenu(null);
                      }}
                    >
                      <span>Add Current Folder</span>
                    </button>
                  </>
                )}

                {name === 'Help' && (
                  <button
                    type="button"
                    className="thunar-dropdown-item"
                    onClick={() => {
                      setAboutOpen(true);
                      setOpenMenu(null);
                    }}
                  >
                    <span>About Thunar</span>
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Navigation Toolbar */}
      <div className="thunar-toolbar">
        <div className="thunar-nav-group">
          <button
            type="button"
            className="thunar-icon-btn"
            title="Back"
            aria-label="Back"
            disabled={histIndex === 0}
            onClick={goBack}
          >
            <span className="material-icon">arrow_back</span>
          </button>
          <button
            type="button"
            className="thunar-icon-btn"
            title="Forward"
            aria-label="Forward"
            disabled={histIndex >= history.length - 1}
            onClick={goForward}
          >
            <span className="material-icon">arrow_forward</span>
          </button>
          <button
            type="button"
            className="thunar-icon-btn"
            title="Up"
            aria-label="Parent folder"
            disabled={currentPath === '/'}
            onClick={goUp}
          >
            <span className="material-icon">arrow_upward</span>
          </button>
          <button
            type="button"
            className="thunar-icon-btn"
            title="Home"
            aria-label="Home"
            onClick={() => navigateTo('/home/himanshu')}
          >
            <span className="material-icon">home</span>
          </button>
        </div>

        <form
          className="thunar-path-pill"
          onSubmit={(e) => {
            e.preventDefault();
            navigateTo(pathInput);
          }}
        >
          <span className="material-icon filled">folder</span>
          <input
            type="text"
            className="thunar-path-input"
            data-testid="thunar-path-input"
            aria-label="Location path"
            value={pathInput}
            onChange={(e) => setPathInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setPathInput(currentPath);
                (e.target as HTMLInputElement).blur();
              }
            }}
          />
        </form>

        <div className="thunar-nav-group">
          <button
            type="button"
            className={`thunar-icon-btn ${searchOpen ? 'active' : ''}`}
            title="Filter files (Ctrl+F)"
            aria-label="Filter files"
            onClick={() => {
              setSearchOpen((prev) => {
                if (prev) setSearchQuery('');
                return !prev;
              });
            }}
          >
            <span className="material-icon">search</span>
          </button>
          <button
            type="button"
            className={`thunar-icon-btn ${viewMode === 'list' ? 'active' : ''}`}
            title={viewMode === 'icon' ? 'Switch to list view' : 'Switch to icon view'}
            aria-label="Toggle view mode"
            onClick={() => setViewMode((v) => (v === 'icon' ? 'list' : 'icon'))}
          >
            <span className="material-icon">{viewMode === 'icon' ? 'view_list' : 'grid_view'}</span>
          </button>
          <button
            type="button"
            className={`thunar-icon-btn ${showHidden ? 'active' : ''}`}
            title="Toggle hidden files (Ctrl+H)"
            aria-label="Toggle hidden files"
            onClick={() => setShowHidden((v) => !v)}
          >
            <span className="material-icon">{showHidden ? 'visibility' : 'visibility_off'}</span>
          </button>
          <button
            type="button"
            className="thunar-icon-btn"
            title="New Folder"
            aria-label="New Folder"
            data-testid="thunar-new-folder"
            onClick={() => setInlinePrompt({ kind: 'mkdir', value: 'New Folder' })}
          >
            <span className="material-icon">create_new_folder</span>
          </button>
          <button
            type="button"
            className="thunar-icon-btn"
            title="New File"
            aria-label="New File"
            data-testid="thunar-new-file"
            onClick={() => setInlinePrompt({ kind: 'mkfile', value: 'notes.txt' })}
          >
            <span className="material-icon">note_add</span>
          </button>
        </div>

        <button
          type="button"
          className="thunar-terminal-btn"
          data-testid="thunar-open-terminal"
          onClick={() => openTerminalHere(currentPath)}
        >
          <span className="material-icon">terminal</span>
          <span className="thunar-terminal-label">Open Terminal Here</span>
        </button>
      </div>

      {searchOpen && (
        <div className="thunar-filter-bar">
          <span className="material-icon" style={{ fontSize: 16, color: 'var(--m3-on-surface-variant)' }}>
            filter_alt
          </span>
          <input
            ref={searchInputRef}
            type="text"
            className="thunar-filter-input"
            placeholder="Filter current directory..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          {searchQuery && (
            <button
              type="button"
              className="thunar-icon-btn"
              style={{ width: 22, height: 22 }}
              onClick={() => setSearchQuery('')}
            >
              <span className="material-icon" style={{ fontSize: 14 }}>
                close
              </span>
            </button>
          )}
        </div>
      )}

      {/* Main Split */}
      <div className="thunar-body">
        <aside className="thunar-sidebar" aria-label="Places and Devices">
          <div className="thunar-sidebar-section">
            <div className="thunar-sidebar-heading">Places</div>
            {bookmarks.map((place) => (
              <button
                key={place.path}
                type="button"
                className={`thunar-place-btn ${currentPath === place.path ? 'active' : ''} ${place.accent ? 'is-folder-accent' : ''}`}
                data-testid={`thunar-place-${place.label}`}
                onClick={() => navigateTo(place.path)}
              >
                <span className={`material-icon ${place.accent ? 'filled' : ''}`}>{place.icon}</span>
                <span>{place.label}</span>
              </button>
            ))}
          </div>

          <div className="thunar-sidebar-section">
            <div className="thunar-sidebar-heading">Devices</div>
            {DEVICES.map((dev) => (
              <button
                key={dev.path}
                type="button"
                className={`thunar-place-btn ${currentPath === dev.path ? 'active' : ''}`}
                data-testid={`thunar-device-${dev.label}`}
                onClick={() => navigateTo(dev.path)}
              >
                <span className="material-icon">{dev.icon}</span>
                <span>{dev.label}</span>
              </button>
            ))}
          </div>
        </aside>

        <div className="thunar-main-col">
          <div
            className="thunar-card"
            onClick={() => setSelectedPath(null)}
            onContextMenu={(e) => {
              e.preventDefault();
              setContextMenu({ x: e.clientX, y: e.clientY, entry: null });
            }}
          >
            {inlinePrompt && (
              <form
                className="thunar-inline-prompt"
                onClick={(e) => e.stopPropagation()}
                onSubmit={(e) => {
                  e.preventDefault();
                  commitInlinePrompt();
                }}
              >
                <span className="material-icon" style={{ fontSize: 18, color: 'var(--m3-primary)' }}>
                  {inlinePrompt.kind === 'mkdir'
                    ? 'create_new_folder'
                    : inlinePrompt.kind === 'mkfile'
                      ? 'note_add'
                      : 'drive_file_rename_outline'}
                </span>
                <input
                  ref={promptInputRef}
                  type="text"
                  data-testid="thunar-inline-input"
                  value={inlinePrompt.value}
                  onChange={(e) => setInlinePrompt({ ...inlinePrompt, value: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setInlinePrompt(null);
                  }}
                />
                <button type="submit" className="thunar-inline-btn">
                  {inlinePrompt.kind === 'rename' ? 'Rename' : 'Create'}
                </button>
                <button
                  type="button"
                  className="thunar-inline-btn ghost"
                  onClick={() => setInlinePrompt(null)}
                >
                  Cancel
                </button>
              </form>
            )}

            {visibleEntries.length === 0 ? (
              <div className="thunar-empty" data-testid="thunar-empty-state">
                <span className="material-icon" style={{ fontSize: 36, opacity: 0.4 }}>
                  folder_open
                </span>
                <span>{searchQuery ? 'No matching items' : 'Folder is empty'}</span>
              </div>
            ) : viewMode === 'icon' ? (
              <div className="thunar-grid">
                {visibleEntries.map((entry) => {
                  const { icon, color } = getEntryIcon(entry);
                  const selected = selectedPath === entry.path;
                  return (
                    <button
                      key={entry.path}
                      type="button"
                      className={`thunar-grid-item ${selected ? 'selected' : ''}`}
                      data-testid={`thunar-item-${entry.name}`}
                      data-path={entry.path}
                      data-dir={String(entry.isDirectory)}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedPath(entry.path);
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        openEntry(entry);
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setSelectedPath(entry.path);
                        setContextMenu({ x: e.clientX, y: e.clientY, entry });
                      }}
                    >
                      <span
                        className={`material-icon thunar-grid-icon ${entry.isDirectory ? 'filled' : ''}`}
                        style={{ color }}
                      >
                        {icon}
                      </span>
                      <span className="thunar-item-name">{entry.name}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="thunar-list">
                <div className="thunar-list-header">
                  <span>Name</span>
                  <span>Size</span>
                  <span className="thunar-list-date">Date Modified</span>
                </div>
                {visibleEntries.map((entry) => {
                  const { icon, color } = getEntryIcon(entry);
                  const selected = selectedPath === entry.path;
                  return (
                    <button
                      key={entry.path}
                      type="button"
                      className={`thunar-list-row ${selected ? 'selected' : ''}`}
                      data-testid={`thunar-item-${entry.name}`}
                      data-path={entry.path}
                      data-dir={String(entry.isDirectory)}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedPath(entry.path);
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        openEntry(entry);
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setSelectedPath(entry.path);
                        setContextMenu({ x: e.clientX, y: e.clientY, entry });
                      }}
                    >
                      <span className="thunar-list-name-cell">
                        <span
                          className={`material-icon ${entry.isDirectory ? 'filled' : ''}`}
                          style={{ fontSize: 18, color }}
                        >
                          {icon}
                        </span>
                        <span>{entry.name}</span>
                      </span>
                      <span className="thunar-list-meta">
                        {entry.isDirectory ? 'Folder' : formatBytes(entry.size)}
                      </span>
                      <span className="thunar-list-meta thunar-list-date">{formatDate(entry.mtimeMs)}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="thunar-statusbar" data-testid="thunar-statusbar">
            <span>
              {visibleEntries.length} {visibleEntries.length === 1 ? 'item' : 'items'} | Free space: 54.8 GiB
            </span>
            {selectedEntry && (
              <span style={{ color: 'var(--m3-on-surface-variant)', fontSize: 11.5 }}>
                Selected: {selectedEntry.name}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Context Menu */}
      {contextMenu && (
        <div
          className="thunar-ctx-menu"
          style={{ left: Math.min(contextMenu.x, window.innerWidth - 200), top: Math.min(contextMenu.y, window.innerHeight - 220) }}
          onClick={(e) => e.stopPropagation()}
        >
          {contextMenu.entry ? (
            <>
              <button
                type="button"
                className="thunar-ctx-item"
                onClick={() => {
                  if (contextMenu.entry) openEntry(contextMenu.entry);
                  setContextMenu(null);
                }}
              >
                <span className="material-icon">open_in_new</span>
                <span>Open</span>
              </button>
              {!contextMenu.entry.isDirectory && (
                <button
                  type="button"
                  className="thunar-ctx-item"
                  onClick={() => {
                    if (contextMenu.entry) {
                      launchAppById('codium', { filePath: contextMenu.entry.path });
                    }
                    setContextMenu(null);
                  }}
                >
                  <span className="material-icon">code</span>
                  <span>Open in Codium</span>
                </button>
              )}
              <button
                type="button"
                className="thunar-ctx-item"
                onClick={() =>
                  openTerminalHere(
                    contextMenu.entry?.isDirectory ? contextMenu.entry.path : currentPath,
                  )
                }
              >
                <span className="material-icon">terminal</span>
                <span>Open Terminal Here</span>
              </button>
              <div className="thunar-dropdown-sep" />
              <button
                type="button"
                className="thunar-ctx-item"
                onClick={() => {
                  if (contextMenu.entry) {
                    setInlinePrompt({
                      kind: 'rename',
                      entry: contextMenu.entry,
                      value: contextMenu.entry.name,
                    });
                  }
                  setContextMenu(null);
                }}
              >
                <span className="material-icon">drive_file_rename_outline</span>
                <span>Rename</span>
              </button>
              <button
                type="button"
                className="thunar-ctx-item danger"
                onClick={() => {
                  if (contextMenu.entry) handleDelete(contextMenu.entry);
                }}
              >
                <span className="material-icon">delete</span>
                <span>Delete</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="thunar-ctx-item"
                onClick={() => {
                  setInlinePrompt({ kind: 'mkdir', value: 'New Folder' });
                  setContextMenu(null);
                }}
              >
                <span className="material-icon">create_new_folder</span>
                <span>Create Folder...</span>
              </button>
              <button
                type="button"
                className="thunar-ctx-item"
                onClick={() => {
                  setInlinePrompt({ kind: 'mkfile', value: 'untitled.txt' });
                  setContextMenu(null);
                }}
              >
                <span className="material-icon">note_add</span>
                <span>Create Document...</span>
              </button>
              <button
                type="button"
                className="thunar-ctx-item"
                onClick={() => openTerminalHere(currentPath)}
              >
                <span className="material-icon">terminal</span>
                <span>Open Terminal Here</span>
              </button>
              <div className="thunar-dropdown-sep" />
              <button
                type="button"
                className="thunar-ctx-item"
                onClick={() => {
                  setShowHidden((v) => !v);
                  setContextMenu(null);
                }}
              >
                <span className="material-icon">visibility</span>
                <span>{showHidden ? 'Hide Hidden Files' : 'Show Hidden Files'}</span>
              </button>
            </>
          )}
        </div>
      )}

      {/* Image / Wallpaper Preview Modal */}
      {previewEntry && previewMedia && (
        <div
          className="thunar-preview-overlay"
          data-testid="thunar-preview-modal"
          onClick={() => setPreviewEntry(null)}
        >
          <div className="thunar-preview-card" onClick={(e) => e.stopPropagation()}>
            <div className="thunar-preview-header">
              <span>{previewEntry.name}</span>
              <button
                type="button"
                className="thunar-icon-btn"
                aria-label="Close preview"
                onClick={() => setPreviewEntry(null)}
              >
                <span className="material-icon">close</span>
              </button>
            </div>
            <div className="thunar-preview-body">
              {previewMedia.kind === 'video' ? (
                <video src={previewMedia.src} poster={previewMedia.poster} controls autoPlay loop muted />
              ) : (
                <img src={previewMedia.src} alt={previewEntry.name} />
              )}
            </div>
          </div>
        </div>
      )}

      {/* About Dialog */}
      {aboutOpen && (
        <div className="thunar-preview-overlay" onClick={() => setAboutOpen(false)}>
          <div className="thunar-preview-card" style={{ maxWidth: 360 }} onClick={(e) => e.stopPropagation()}>
            <div className="thunar-preview-header">
              <span>About Thunar</span>
              <button type="button" className="thunar-icon-btn" onClick={() => setAboutOpen(false)}>
                <span className="material-icon">close</span>
              </button>
            </div>
            <div style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12.5 }}>
              <strong style={{ fontSize: 15, color: 'var(--m3-primary)' }}>Thunar File Manager</strong>
              <span style={{ color: 'var(--m3-on-surface-variant)' }}>
                CachyOS + Caelestia M3 Dark · Backed by live ZenFS virtual filesystem.
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ThunarApp;
