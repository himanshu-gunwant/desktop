import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AppWindowProps } from '@/core/contracts';
import { launchAppById } from '@/core/services/bootstrap';
import { useWmStore } from '@/core/wm/store';
import githubData from '@/data/github.json';
import portfolioData from '@/data/portfolio.json';
import {
  getHyperbeamActiveInfo,
  hyperbeamNavAction,
  isHyperbeamInCooldown,
  navigateHyperbeamSession,
  resizeHyperbeamToSlot,
  setHyperbeamDisconnectHandler,
  teardownHyperbeamSession,
  type HyperbeamStatus,
} from './hyperbeamClient';
import './projects.css';

type SnapshotSection = 'home' | 'projects' | 'github' | 'writing';

type TabRoute =
  | { kind: 'newtab' }
  | { kind: 'snapshot'; section: SnapshotSection; projectId?: string; writingSlug?: string }
  | { kind: 'web'; url: string; mode: 'live' | 'snapshot'; searchQuery?: string };

interface BrowserTab {
  id: string;
  pinned: boolean;
  history: TabRoute[];
  historyIdx: number;
}

interface ZenBookmark {
  id: string;
  title: string;
  url: string;
  icon: string;
  builtin?: boolean;
  snapshotSection?: SnapshotSection;
  preferLive?: boolean;
}

const BOOKMARKS_STORAGE_KEY = 'cel-zen-bookmarks';

const DEFAULT_BOOKMARKS: ZenBookmark[] = [
  {
    id: 'bm-home',
    title: 'himanshugunwant.com',
    url: 'https://himanshugunwant.com',
    icon: 'public',
    builtin: true,
    preferLive: true,
  },
  {
    id: 'bm-links',
    title: 'links.himanshugunwant.com',
    url: 'https://links.himanshugunwant.com',
    icon: 'link',
    builtin: true,
    preferLive: true,
  },
  {
    id: 'bm-paste',
    title: 'paste.himanshugunwant.com',
    url: 'https://paste.himanshugunwant.com',
    icon: 'deployed_code',
    builtin: true,
    preferLive: true,
  },
  {
    id: 'bm-github',
    title: 'GitHub',
    url: 'https://github.com/himanshu-gunwant',
    icon: 'code_blocks',
    builtin: true,
    preferLive: true,
  },
  {
    id: 'bm-projects',
    title: 'Projects',
    url: 'https://himanshugunwant.com/projects',
    icon: 'deployed_code',
    builtin: true,
    snapshotSection: 'projects',
  },
  {
    id: 'bm-writing',
    title: 'Writing',
    url: 'https://himanshugunwant.com/writing',
    icon: 'article',
    builtin: true,
    snapshotSection: 'writing',
  },
];

const SECTION_META: Array<{
  id: SnapshotSection;
  label: string;
  icon: string;
  hostLabel: string;
}> = [
  { id: 'home', label: 'Home', icon: 'home', hostLabel: 'himanshugunwant.com' },
  { id: 'projects', label: 'Projects', icon: 'deployed_code', hostLabel: '/projects' },
  { id: 'github', label: 'GitHub', icon: 'code_blocks', hostLabel: 'github.com' },
  { id: 'writing', label: 'Writing', icon: 'article', hostLabel: '/writing' },
];

const LANG_COLOURS: Record<string, string> = {
  TypeScript: '#3178c6',
  Dart: '#00b4ab',
  JavaScript: '#f1e05a',
  Lua: '#000080',
};

const EMBEDDABLE_HIMANSHU_HOSTS = new Set([
  'himanshugunwant.com',
  'www.himanshugunwant.com',
  'links.himanshugunwant.com',
  'paste.himanshugunwant.com',
]);

const FRAME_BLOCKED_HOSTS = [
  'github.com',
  'x.com',
  'twitter.com',
  'linkedin.com',
  'youtube.com',
  'youtu.be',
  'google.com',
];

function safeParseHost(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.toLowerCase();
  } catch {
    return '';
  }
}

function isInceptionHost(host: string): boolean {
  return host === 'desktop.himanshugunwant.com';
}

function isEmbeddableHimanshuHost(host: string): boolean {
  return EMBEDDABLE_HIMANSHU_HOSTS.has(host);
}

function isFrameBlockedHost(host: string): boolean {
  return FRAME_BLOCKED_HOSTS.some((blocked) => host === blocked || host.endsWith(`.${blocked}`));
}

function normalizeInputUrl(rawInput: string): { kind: 'about-home' } | { kind: 'url'; url: string } | { kind: 'search'; query: string } {
  const trimmed = rawInput.trim();
  if (!trimmed || trimmed.toLowerCase() === 'about:home' || trimmed.toLowerCase() === 'about:blank') {
    return { kind: 'about-home' };
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return { kind: 'url', url: trimmed };
  }
  // Looks like a domain/host (no spaces, contains a dot or localhost)
  if (!/\s/.test(trimmed) && (trimmed.includes('.') || trimmed.startsWith('localhost'))) {
    const scheme = trimmed.startsWith('localhost') || trimmed.startsWith('127.0.0.1') ? 'http://' : 'https://';
    return { kind: 'url', url: `${scheme}${trimmed}` };
  }
  return { kind: 'search', query: trimmed };
}

function getRouteUrl(route: TabRoute): string {
  if (route.kind === 'newtab') return 'about:home';
  if (route.kind === 'web') return route.url;
  switch (route.section) {
    case 'home':
      return 'https://himanshugunwant.com';
    case 'projects':
      return route.projectId
        ? `https://himanshugunwant.com/projects/${route.projectId}`
        : 'https://himanshugunwant.com/projects';
    case 'github':
      return 'https://github.com/himanshu-gunwant';
    case 'writing':
      return route.writingSlug
        ? `https://himanshugunwant.com/writing/${route.writingSlug}`
        : 'https://himanshugunwant.com/writing';
  }
}

function getRouteTabTitle(route: TabRoute): string {
  if (route.kind === 'newtab') return 'New Tab';
  if (route.kind === 'web') {
    if (route.searchQuery) return `Search: ${route.searchQuery}`;
    const host = safeParseHost(route.url);
    return host || route.url;
  }
  if (route.section === 'projects' && route.projectId) {
    const found = portfolioData.projects.find((p) => p.id === route.projectId);
    if (found) return `${found.name} · Projects`;
  }
  if (route.section === 'writing' && route.writingSlug) {
    const post = portfolioData.writing.find((w) => w.slug === route.writingSlug);
    if (post) return `${post.title} · Writing`;
  }
  switch (route.section) {
    case 'home':
      return 'himanshugunwant.com';
    case 'projects':
      return 'himanshugunwant.com/projects';
    case 'github':
      return 'github.com/himanshu-gunwant';
    case 'writing':
      return 'himanshugunwant.com/writing';
  }
}

function getRouteWindowTitle(route: TabRoute): string {
  const base = getRouteTabTitle(route);
  if (route.kind === 'snapshot' && route.section === 'projects' && route.projectId) {
    return `${base} · Projects — Zen Browser`;
  }
  if (route.kind === 'snapshot' && route.section === 'github') {
    return 'himanshu-gunwant · GitHub — Zen Browser';
  }
  return `${base} — Zen Browser`;
}

function resolveInitialRoute(launchArgs?: Record<string, string>): TabRoute {
  const projectArg = launchArgs?.projectId;
  const sectionArg = launchArgs?.section?.toLowerCase();
  if (projectArg) {
    return { kind: 'snapshot', section: 'projects', projectId: projectArg };
  }
  if (sectionArg === 'projects' || sectionArg === 'github' || sectionArg === 'writing' || sectionArg === 'home') {
    return {
      kind: 'snapshot',
      section: sectionArg,
      writingSlug: sectionArg === 'writing' ? portfolioData.writing[0]?.slug : undefined,
    };
  }
  return { kind: 'snapshot', section: 'home' };
}

function getRepoForProject(githubUrl: string) {
  const norm = githubUrl.toLowerCase();
  return githubData.repos.find((r) => r.htmlUrl.toLowerCase() === norm) ?? null;
}

function getProjectReadmePath(projectName: string): string {
  return `/home/himanshu/Projects/${projectName.replace(/\s+/g, '-')}/README.md`;
}

function loadSavedBookmarks(): ZenBookmark[] {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(BOOKMARKS_STORAGE_KEY) : null;
    if (!raw) return DEFAULT_BOOKMARKS;
    const parsed = JSON.parse(raw) as ZenBookmark[];
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
  } catch {
    // Ignore storage failures
  }
  return DEFAULT_BOOKMARKS;
}

function saveBookmarks(list: ZenBookmark[]): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(BOOKMARKS_STORAGE_KEY, JSON.stringify(list));
    }
  } catch {
    // Ignore storage failures
  }
}

export const ProjectsApp: React.FC<AppWindowProps> = ({ windowId, launchArgs }) => {
  const setWindowTitle = useWmStore((s) => s.setWindowTitle);

  const tabSeqRef = useRef(2);
  const [tabs, setTabs] = useState<BrowserTab[]>(() => [
    {
      id: 'tab-1',
      pinned: false,
      history: [resolveInitialRoute(launchArgs)],
      historyIdx: 0,
    },
  ]);
  const [activeTabId, setActiveTabId] = useState('tab-1');
  const [bookmarks, setBookmarks] = useState<ZenBookmark[]>(loadSavedBookmarks);

  const [selectedTag, setSelectedTag] = useState<string>('All');
  const [repoQuery, setRepoQuery] = useState('');
  const [repoLangFilter, setRepoLangFilter] = useState<string>('All');
  const [newTabQuery, setNewTabQuery] = useState('');

  const [iframeLoading, setIframeLoading] = useState(false);
  const [iframeFailed, setIframeFailed] = useState(false);
  const [iframeNonce, setIframeNonce] = useState(0);
  const [hyperbeamStatus, setHyperbeamStatus] = useState<HyperbeamStatus>(() =>
    getHyperbeamActiveInfo().connected ? 'connected' : 'idle',
  );
  const [hyperbeamNote, setHyperbeamNote] = useState<string>('');
  const [hyperbeamExpiresAt, setHyperbeamExpiresAt] = useState<number | null>(
    () => getHyperbeamActiveInfo().expiresAtMs ?? null,
  );
  const [cloudRemainingSec, setCloudRemainingSec] = useState<number | null>(null);
  const hyperbeamSlotRef = useRef<HTMLDivElement | null>(null);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine !== false : true,
  );
  const [copiedUrl, setCopiedUrl] = useState(false);

  const activeTab = tabs.find((t) => t.id === activeTabId) ?? tabs[0];
  const currentRoute = useMemo<TabRoute>(
    () => activeTab.history[activeTab.historyIdx] ?? { kind: 'snapshot', section: 'home' },
    [activeTab.history, activeTab.historyIdx],
  );
  const currentUrl = getRouteUrl(currentRoute);
  const currentHost = currentRoute.kind === 'web' ? safeParseHost(currentRoute.url) : safeParseHost(currentUrl);
  const [omniboxValue, setOmniboxValue] = useState(currentUrl);
  const cloudLiveWanted =
    currentRoute.kind === 'web' &&
    currentRoute.mode === 'live' &&
    !currentRoute.searchQuery &&
    !isInceptionHost(currentHost) &&
    isOnline;

  useEffect(() => {
    setHyperbeamDisconnectHandler((reason) => {
      setHyperbeamStatus('fallback');
      setHyperbeamExpiresAt(null);
      setHyperbeamNote(`Cloud VM ended (${reason}); using local fallback.`);
    });
    return () => {
      setHyperbeamDisconnectHandler(null);
      queueMicrotask(() => {
        if (!useWmStore.getState().windows[windowId]) {
          void teardownHyperbeamSession();
        }
      });
    };
  }, [windowId]);

  useEffect(() => {
    if (!hyperbeamExpiresAt || hyperbeamStatus !== 'connected') {
      setCloudRemainingSec(null);
      return;
    }
    const updateTick = () => {
      setCloudRemainingSec(Math.max(0, Math.ceil((hyperbeamExpiresAt - Date.now()) / 1000)));
    };
    updateTick();
    const id = window.setInterval(updateTick, 1000);
    return () => window.clearInterval(id);
  }, [hyperbeamExpiresAt, hyperbeamStatus]);

  useEffect(() => {
    if (!cloudLiveWanted) {
      setIframeLoading(false);
      return;
    }

    let cancelled = false;
    setHyperbeamStatus(isHyperbeamInCooldown() && !getHyperbeamActiveInfo().connected ? 'fallback' : 'connecting');
    setIframeLoading(true);

    void navigateHyperbeamSession(hyperbeamSlotRef.current, currentRoute.url).then((res) => {
      if (cancelled) return;
      if (res.ok) {
        setHyperbeamStatus('connected');
        setHyperbeamNote('');
        setHyperbeamExpiresAt(res.expiresAtMs ?? null);
        setIframeLoading(false);
        setIframeFailed(false);
      } else {
        setHyperbeamStatus('fallback');
        setHyperbeamNote(res.message || '');
        setHyperbeamExpiresAt(null);
        if (isFrameBlockedHost(currentHost)) {
          setIframeLoading(false);
        }
      }
    });

    return () => {
      cancelled = true;
    };
  }, [cloudLiveWanted, currentHost, currentRoute]);

  useEffect(() => {
    const slot = hyperbeamSlotRef.current;
    if (!slot || hyperbeamStatus !== 'connected' || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => resizeHyperbeamToSlot(slot));
    ro.observe(slot);
    return () => ro.disconnect();
  }, [hyperbeamStatus, cloudLiveWanted]);

  // Persist bookmarks
  useEffect(() => {
    saveBookmarks(bookmarks);
  }, [bookmarks]);

  // Monitor online/offline state
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const navigateActiveTab = useCallback(
    (nextRoute: TabRoute) => {
      const resolved: TabRoute =
        nextRoute.kind === 'snapshot' && nextRoute.section === 'writing' && !nextRoute.writingSlug
          ? { ...nextRoute, writingSlug: portfolioData.writing[0]?.slug }
          : nextRoute;

      setIframeFailed(false);
      if (resolved.kind === 'web' && resolved.mode === 'live' && !isInceptionHost(safeParseHost(resolved.url)) && !isFrameBlockedHost(safeParseHost(resolved.url))) {
        setIframeLoading(true);
      } else {
        setIframeLoading(false);
      }

      setTabs((prev) =>
        prev.map((tab) => {
          if (tab.id !== activeTab.id) return tab;
          const sliced = tab.history.slice(0, tab.historyIdx + 1);
          const top = sliced[sliced.length - 1];
          if (JSON.stringify(top) === JSON.stringify(resolved)) {
            return tab;
          }
          return {
            ...tab,
            history: [...sliced, resolved],
            historyIdx: sliced.length,
          };
        }),
      );
    },
    [activeTab.id],
  );

  const openNewTab = useCallback((initialRoute: TabRoute = { kind: 'newtab' }) => {
    const newId = `tab-${tabSeqRef.current++}`;
    setIframeFailed(false);
    setIframeLoading(
      initialRoute.kind === 'web' &&
        initialRoute.mode === 'live' &&
        !isInceptionHost(safeParseHost(initialRoute.url)) &&
        !isFrameBlockedHost(safeParseHost(initialRoute.url)),
    );
    setTabs((prev) => [
      ...prev,
      {
        id: newId,
        pinned: false,
        history: [initialRoute],
        historyIdx: 0,
      },
    ]);
    setActiveTabId(newId);
  }, []);

  const closeTab = useCallback(
    (tabId: string) => {
      setTabs((prev) => {
        if (prev.length <= 1) {
          return [{ id: prev[0].id, pinned: false, history: [{ kind: 'newtab' }], historyIdx: 0 }];
        }
        const idx = prev.findIndex((t) => t.id === tabId);
        const remaining = prev.filter((t) => t.id !== tabId);
        if (tabId === activeTab.id) {
          const nextTab = remaining[Math.max(0, idx - 1)] ?? remaining[0];
          setActiveTabId(nextTab.id);
        }
        return remaining;
      });
    },
    [activeTab.id],
  );

  const togglePinTab = (tabId: string) => {
    setTabs((prev) => {
      const updated = prev.map((t) => (t.id === tabId ? { ...t, pinned: !t.pinned } : t));
      return [...updated.filter((t) => t.pinned), ...updated.filter((t) => !t.pinned)];
    });
  };

  // Sync launchArgs updates if re-targeted
  useEffect(() => {
    if (!launchArgs?.section && !launchArgs?.projectId) return;
    navigateActiveTab(resolveInitialRoute(launchArgs));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [launchArgs?.section, launchArgs?.projectId]);

  useEffect(() => {
    setOmniboxValue(currentUrl);
    setWindowTitle(windowId, getRouteWindowTitle(currentRoute));
  }, [currentRoute, currentUrl, setWindowTitle, windowId]);

  // Clear loading spinner if iframe hangs or finishes
  useEffect(() => {
    if (!iframeLoading) return;
    const timer = window.setTimeout(() => setIframeLoading(false), 6000);
    return () => window.clearTimeout(timer);
  }, [iframeLoading]);

  const canGoBack = activeTab.historyIdx > 0;
  const canGoForward = activeTab.historyIdx < activeTab.history.length - 1;

  const stepHistory = (delta: number) => {
    setTabs((prev) =>
      prev.map((tab) => {
        if (tab.id !== activeTab.id) return tab;
        const nextIdx = tab.historyIdx + delta;
        if (nextIdx < 0 || nextIdx >= tab.history.length) return tab;
        return { ...tab, historyIdx: nextIdx };
      }),
    );
  };

  const stackTags = useMemo(() => {
    const set = new Set<string>();
    for (const p of portfolioData.projects) {
      for (const tag of p.stack) {
        set.add(tag);
      }
    }
    return ['All', ...Array.from(set)];
  }, []);

  const filteredProjects = useMemo(() => {
    if (selectedTag === 'All') return portfolioData.projects;
    return portfolioData.projects.filter((p) => p.stack.includes(selectedTag));
  }, [selectedTag]);

  const repoLanguages = useMemo(() => {
    const langs = new Set<string>();
    for (const r of githubData.repos) {
      if (r.language) langs.add(r.language);
    }
    return ['All', ...Array.from(langs)];
  }, []);

  const filteredRepos = useMemo(() => {
    const q = repoQuery.trim().toLowerCase();
    return githubData.repos.filter((repo) => {
      if (repoLangFilter !== 'All' && repo.language !== repoLangFilter) return false;
      if (!q) return true;
      return (
        repo.name.toLowerCase().includes(q) ||
        repo.description.toLowerCase().includes(q) ||
        (repo.language?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [repoLangFilter, repoQuery]);

  const activePost = useMemo(() => {
    const slug =
      currentRoute.kind === 'snapshot' && currentRoute.writingSlug
        ? currentRoute.writingSlug
        : portfolioData.writing[0]?.slug;
    return portfolioData.writing.find((w) => w.slug === slug) ?? portfolioData.writing[0];
  }, [currentRoute]);

  const navigateFromQueryOrUrl = (rawInput: string) => {
    const lower = rawInput.trim().toLowerCase();
    if (lower === 'home') {
      navigateActiveTab({ kind: 'snapshot', section: 'home' });
      return;
    }
    if (lower === 'projects') {
      navigateActiveTab({ kind: 'snapshot', section: 'projects' });
      return;
    }
    if (lower === 'writing') {
      navigateActiveTab({ kind: 'snapshot', section: 'writing', writingSlug: portfolioData.writing[0]?.slug });
      return;
    }
    if (lower === 'github') {
      navigateActiveTab({ kind: 'snapshot', section: 'github' });
      return;
    }

    const parsed = normalizeInputUrl(rawInput);
    if (parsed.kind === 'about-home') {
      navigateActiveTab({ kind: 'newtab' });
      return;
    }
    if (parsed.kind === 'search') {
      navigateActiveTab({
        kind: 'web',
        url: `https://duckduckgo.com/?q=${encodeURIComponent(parsed.query)}`,
        mode: 'snapshot',
        searchQuery: parsed.query,
      });
      return;
    }

    const url = parsed.url;
    const host = safeParseHost(url);
    if (isInceptionHost(host)) {
      navigateActiveTab({ kind: 'web', url, mode: 'live' });
      return;
    }
    navigateActiveTab({ kind: 'web', url, mode: 'live' });
  };

  const handleOmniboxSubmit = (ev: React.FormEvent) => {
    ev.preventDefault();
    navigateFromQueryOrUrl(omniboxValue);
  };

  const handleBookmarkClick = (bm: ZenBookmark) => {
    if (bm.snapshotSection) {
      navigateActiveTab({ kind: 'snapshot', section: bm.snapshotSection });
      return;
    }
    navigateActiveTab({ kind: 'web', url: bm.url, mode: bm.preferLive ? 'live' : 'snapshot' });
  };

  const isCurrentBookmarked = useMemo(
    () => bookmarks.some((b) => b.url.toLowerCase() === currentUrl.toLowerCase()),
    [bookmarks, currentUrl],
  );

  const handleToggleBookmark = () => {
    if (currentRoute.kind === 'newtab') return;
    if (isCurrentBookmarked) {
      setBookmarks((prev) => prev.filter((b) => b.url.toLowerCase() !== currentUrl.toLowerCase()));
    } else {
      const next: ZenBookmark = {
        id: `bm-custom-${Date.now()}`,
        title: getRouteTabTitle(currentRoute),
        url: currentUrl,
        icon: 'star',
        builtin: false,
        preferLive: currentRoute.kind === 'web',
      };
      setBookmarks((prev) => [...prev, next]);
    }
  };

  const isHimanshuToggleableSite =
    (currentRoute.kind === 'snapshot' && currentRoute.section !== 'github') ||
    (currentRoute.kind === 'web' && isEmbeddableHimanshuHost(currentHost));

  const isCloudActive = cloudLiveWanted && hyperbeamStatus === 'connected';

  const isCurrentlyLive =
    currentRoute.kind === 'web' &&
    currentRoute.mode === 'live' &&
    !isInceptionHost(currentHost) &&
    (isCloudActive || !isFrameBlockedHost(currentHost));

  const handleToggleLiveSnapshot = () => {
    if (!isHimanshuToggleableSite) return;
    if (currentRoute.kind === 'snapshot') {
      navigateActiveTab({ kind: 'web', url: currentUrl, mode: 'live' });
      return;
    }
    // Switching from live web view back to instant cached snapshot
    if (currentHost === 'himanshugunwant.com' || currentHost === 'www.himanshugunwant.com') {
      const path = new URL(currentUrl).pathname.toLowerCase();
      if (path.startsWith('/writing')) {
        const slug = portfolioData.writing.find((w) => path.includes(w.slug))?.slug;
        navigateActiveTab({ kind: 'snapshot', section: 'writing', writingSlug: slug });
        return;
      }
      if (path.startsWith('/projects')) {
        const proj = portfolioData.projects.find((p) => path.includes(p.id))?.id;
        navigateActiveTab({ kind: 'snapshot', section: 'projects', projectId: proj });
        return;
      }
      navigateActiveTab({ kind: 'snapshot', section: 'home' });
      return;
    }
    navigateActiveTab({
      kind: 'web',
      url: currentUrl,
      mode: currentRoute.mode === 'live' ? 'snapshot' : 'live',
    });
  };

  const handleCopyUrl = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(currentUrl).catch(() => {});
    }
    setCopiedUrl(true);
    window.setTimeout(() => setCopiedUrl(false), 1500);
  };

  const handleRefresh = () => {
    if (isCloudActive) {
      void hyperbeamNavAction('reload');
      return;
    }
    if (isCurrentlyLive) {
      setIframeFailed(false);
      setIframeLoading(true);
      setIframeNonce((n) => n + 1);
    }
  };

  const handleEndCloudSession = async () => {
    await teardownHyperbeamSession();
    setHyperbeamStatus('fallback');
    setHyperbeamExpiresAt(null);
    setHyperbeamNote('Cloud VM stopped.');
  };

  const handleRetryCloud = async () => {
    if (!cloudLiveWanted) return;
    setHyperbeamStatus('connecting');
    setIframeLoading(true);
    const res = await navigateHyperbeamSession(hyperbeamSlotRef.current, currentRoute.url, true);
    if (res.ok) {
      setHyperbeamStatus('connected');
      setHyperbeamNote('');
      setHyperbeamExpiresAt(res.expiresAtMs ?? null);
      setIframeLoading(false);
    } else {
      setHyperbeamStatus('fallback');
      setHyperbeamNote(res.message || '');
      setHyperbeamExpiresAt(null);
      if (isFrameBlockedHost(currentHost)) {
        setIframeLoading(false);
      }
    }
  };

  const handleKeyDown = (ev: React.KeyboardEvent<HTMLDivElement>) => {
    if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && ev.key.toLowerCase() === 't') {
      ev.preventDefault();
      ev.stopPropagation();
      openNewTab({ kind: 'newtab' });
    }
  };

  // Determine active snapshot section for sidebar highlight
  const activeSidebarSection: SnapshotSection | null =
    currentRoute.kind === 'snapshot'
      ? currentRoute.section
      : currentRoute.kind === 'web' && currentHost.includes('github.com')
        ? 'github'
        : null;

  const renderHomeSnapshot = () => (
    <div className="zen-content" data-testid="zen-view-home">
      <section className="zen-hero">
        <span className="zen-hero-eyebrow">
          <span className="material-icon" style={{ fontSize: 14 }}>
            school
          </span>
          Himanshu Gunwant · IIIT Tiruchirappalli
        </span>
        <h1 className="zen-hero-title">{portfolioData.owner.name}</h1>
        <p className="zen-hero-tagline">{portfolioData.owner.tagline}</p>
        <p className="zen-hero-about">{portfolioData.owner.about}</p>

        <div className="zen-pill-row">
          <a
            href={portfolioData.owner.links}
            target="_blank"
            rel="noopener noreferrer"
            className="zen-link-pill"
          >
            <span className="material-icon" style={{ fontSize: 15, color: 'var(--m3-primary)' }}>
              link
            </span>
            links.himanshugunwant.com
          </a>
          <a
            href={portfolioData.owner.github}
            target="_blank"
            rel="noopener noreferrer"
            className="zen-link-pill"
          >
            <span className="material-icon" style={{ fontSize: 15, color: 'var(--m3-primary)' }}>
              code
            </span>
            github.com/himanshu-gunwant
          </a>
          <a href={`mailto:${portfolioData.owner.email}`} className="zen-link-pill">
            <span className="material-icon" style={{ fontSize: 15, color: 'var(--m3-tertiary)' }}>
              mail
            </span>
            {portfolioData.owner.email}
          </a>
          {portfolioData.owner.socials
            .filter((s) => s.label !== 'GitHub' && s.label !== 'Links')
            .map((social) => (
              <a
                key={social.label}
                href={social.url}
                target="_blank"
                rel="noopener noreferrer"
                className="zen-link-pill"
              >
                <span className="material-icon" style={{ fontSize: 15 }}>
                  open_in_new
                </span>
                {social.label}
              </a>
            ))}
        </div>

        <div className="zen-pill-row" style={{ marginTop: 4 }}>
          <button
            type="button"
            className="zen-primary-btn"
            onClick={() => launchAppById('kitty', { cmd: 'projects' })}
          >
            <span className="material-icon" style={{ fontSize: 16 }}>
              terminal
            </span>
            Inspect in Kitty
          </button>
          <button
            type="button"
            className="zen-secondary-btn"
            onClick={() => launchAppById('codium', { filePath: '/home/himanshu/README.md' })}
          >
            <span className="material-icon" style={{ fontSize: 16 }}>
              edit_document
            </span>
            Edit README in Codium
          </button>
          <button
            type="button"
            className="zen-secondary-btn"
            onClick={() => navigateActiveTab({ kind: 'snapshot', section: 'projects' })}
          >
            <span className="material-icon" style={{ fontSize: 16 }}>
              deployed_code
            </span>
            Browse All Projects
          </button>
        </div>
      </section>

      <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="zen-section-head">
          <h2 className="zen-section-title">Featured Projects</h2>
          <button
            type="button"
            className="zen-secondary-btn"
            onClick={() => navigateActiveTab({ kind: 'snapshot', section: 'projects' })}
          >
            View all {portfolioData.projects.length}
          </button>
        </div>

        <div className="zen-grid">
          {portfolioData.projects.map((project) => {
            const repo = getRepoForProject(project.githubUrl);
            return (
              <article key={project.id} className="zen-card">
                <div className="zen-card-head">
                  <h3 className="zen-card-title">{project.name}</h3>
                  <span className="zen-status-badge">{project.status}</span>
                </div>
                <p className="zen-card-summary">{project.summary}</p>
                <div className="zen-pill-row">
                  {project.stack.slice(0, 4).map((tech) => (
                    <span
                      key={tech}
                      className="zen-tag"
                      onClick={() => {
                        setSelectedTag(tech);
                        navigateActiveTab({ kind: 'snapshot', section: 'projects', projectId: project.id });
                      }}
                    >
                      {tech}
                    </span>
                  ))}
                </div>
                {repo && (
                  <div className="zen-meta-row">
                    {repo.language && (
                      <span className="zen-meta-chip">
                        <span
                          className="zen-lang-dot"
                          style={{ background: LANG_COLOURS[repo.language] ?? 'var(--m3-primary)' }}
                        />
                        {repo.language}
                      </span>
                    )}
                    <span className="zen-meta-chip">★ {repo.stars}</span>
                  </div>
                )}
                <div className="zen-pill-row" style={{ marginTop: 'auto' }}>
                  <button
                    type="button"
                    className="zen-secondary-btn"
                    onClick={() =>
                      navigateActiveTab({ kind: 'snapshot', section: 'projects', projectId: project.id })
                    }
                  >
                    Architecture
                  </button>
                  {project.liveUrl && (
                    <button
                      type="button"
                      className="zen-secondary-btn"
                      onClick={() => navigateActiveTab({ kind: 'web', url: project.liveUrl!, mode: 'live' })}
                    >
                      Open Live
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );

  const renderGithubSnapshot = () => (
    <div className="zen-content" data-testid="zen-view-github">
      <section className="zen-hero">
        <div className="zen-card-head">
          <div>
            <h1 className="zen-hero-title" style={{ fontSize: 24 }}>
              {githubData.user.name} (@{githubData.user.login})
            </h1>
            <p className="zen-hero-tagline" style={{ marginTop: 4 }}>
              {githubData.user.bio}
            </p>
          </div>
          <a
            href={githubData.user.htmlUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="zen-primary-btn"
          >
            <span className="material-icon" style={{ fontSize: 16 }}>
              open_in_new
            </span>
            View on GitHub
          </a>
        </div>

        <div className="zen-meta-row">
          <span className="zen-meta-chip">
            <span className="material-icon" style={{ fontSize: 15 }}>
              location_on
            </span>
            {githubData.user.location}
          </span>
          <span className="zen-meta-chip">
            <span className="material-icon" style={{ fontSize: 15 }}>
              folder_code
            </span>
            {githubData.user.publicRepos} public repos
          </span>
          <span className="zen-meta-chip">
            {githubData.user.followers} follower · {githubData.user.following} following
          </span>
          <span className="zen-meta-chip">Cached {githubData.generatedAt}</span>
        </div>
      </section>

      <div className="zen-section-head">
        <input
          type="search"
          className="zen-search-input"
          placeholder="Filter repositories..."
          aria-label="Filter GitHub repositories"
          value={repoQuery}
          onChange={(ev) => setRepoQuery(ev.target.value)}
        />
        <div className="zen-filter-bar">
          {repoLanguages.map((lang) => (
            <button
              key={lang}
              type="button"
              className="zen-tag"
              data-selected={repoLangFilter === lang ? 'true' : 'false'}
              onClick={() => setRepoLangFilter(lang)}
            >
              {lang}
            </button>
          ))}
        </div>
      </div>

      <div className="zen-grid">
        {filteredRepos.map((repo) => {
          const linkedProject = portfolioData.projects.find(
            (p) => p.githubUrl.toLowerCase() === repo.htmlUrl.toLowerCase(),
          );
          return (
            <article key={repo.name} className="zen-card">
              <div className="zen-card-head">
                <h2 className="zen-card-title" style={{ fontFamily: 'var(--font-mono)', fontSize: 15 }}>
                  {repo.name}
                </h2>
                <span className="zen-meta-chip" style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>
                  ★ {repo.stars}
                </span>
              </div>
              <p className="zen-card-summary">{repo.description}</p>
              <div className="zen-meta-row">
                {repo.language && (
                  <span className="zen-meta-chip">
                    <span
                      className="zen-lang-dot"
                      style={{ background: LANG_COLOURS[repo.language] ?? 'var(--m3-primary)' }}
                    />
                    {repo.language}
                  </span>
                )}
                <span>Updated {repo.updatedAt.slice(0, 10)}</span>
              </div>
              <div className="zen-pill-row" style={{ marginTop: 'auto' }}>
                <a
                  href={repo.htmlUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="zen-secondary-btn"
                >
                  Repository
                </a>
                {repo.homepage && (
                  <a
                    href={repo.homepage}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="zen-secondary-btn"
                  >
                    Homepage
                  </a>
                )}
                {linkedProject && (
                  <button
                    type="button"
                    className="zen-primary-btn"
                    onClick={() =>
                      navigateActiveTab({
                        kind: 'snapshot',
                        section: 'projects',
                        projectId: linkedProject.id,
                      })
                    }
                  >
                    Details
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );

  const renderNewTabPage = () => {
    const speedDials = [
      {
        title: 'himanshugunwant.com',
        subtitle: 'Live portfolio site',
        icon: 'public',
        onOpen: () => navigateActiveTab({ kind: 'web', url: 'https://himanshugunwant.com', mode: 'live' }),
      },
      {
        title: 'links.himanshugunwant.com',
        subtitle: 'Unified social hub',
        icon: 'link',
        onOpen: () => navigateActiveTab({ kind: 'web', url: 'https://links.himanshugunwant.com', mode: 'live' }),
      },
      {
        title: 'paste.himanshugunwant.com',
        subtitle: 'Production pastebin app',
        icon: 'deployed_code',
        onOpen: () => navigateActiveTab({ kind: 'web', url: 'https://paste.himanshugunwant.com', mode: 'live' }),
      },
      {
        title: 'github.com/himanshu-gunwant',
        subtitle: 'Cached profile & repos',
        icon: 'code_blocks',
        onOpen: () => navigateActiveTab({ kind: 'snapshot', section: 'github' }),
      },
      {
        title: 'Projects',
        subtitle: 'Offline architecture cards',
        icon: 'folder_code',
        onOpen: () => navigateActiveTab({ kind: 'snapshot', section: 'projects' }),
      },
      {
        title: 'Writing',
        subtitle: 'MDX notes & essays',
        icon: 'article',
        onOpen: () => navigateActiveTab({ kind: 'snapshot', section: 'writing' }),
      },
    ];

    return (
      <div className="zen-content" data-testid="zen-view-newtab">
        <section className="zen-hero">
          <span className="zen-hero-eyebrow">
            <span className="material-icon" style={{ fontSize: 14 }}>
              explore
            </span>
            Zen Browser · about:home
          </span>
          <h1 className="zen-hero-title">Search or jump to a destination</h1>
          <form
            style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}
            onSubmit={(ev) => {
              ev.preventDefault();
              if (!newTabQuery.trim()) return;
              navigateFromQueryOrUrl(newTabQuery);
              setNewTabQuery('');
            }}
          >
            <input
              type="text"
              className="zen-search-input"
              style={{ maxWidth: '100%', flex: '1 1 240px', height: 40, padding: '0 16px' }}
              placeholder="Enter URL (e.g. links.himanshugunwant.com) or search..."
              aria-label="New tab search or URL"
              value={newTabQuery}
              onChange={(ev) => setNewTabQuery(ev.target.value)}
            />
            <button type="submit" className="zen-primary-btn" style={{ padding: '0 18px', height: 40 }}>
              <span className="material-icon" style={{ fontSize: 16 }}>
                search
              </span>
              Go
            </button>
          </form>
        </section>

        <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h2 className="zen-section-title">Speed Dial</h2>
          <div className="zen-dial-grid">
            {speedDials.map((dial) => (
              <button key={dial.title} type="button" className="zen-dial-tile" onClick={dial.onOpen}>
                <span className="zen-dial-icon">
                  <span className="material-icon" style={{ fontSize: 18 }}>
                    {dial.icon}
                  </span>
                </span>
                <div className="zen-dial-title">{dial.title}</div>
                <div style={{ fontSize: 11.5, color: 'var(--m3-on-surface-variant)' }}>{dial.subtitle}</div>
              </button>
            ))}
          </div>
        </section>
      </div>
    );
  };

  const renderWebRoute = (route: Extract<TabRoute, { kind: 'web' }>) => {
    const host = safeParseHost(route.url);

    // 1. Self-recursion guard
    if (isInceptionHost(host)) {
      return (
        <main className="zen-viewport">
          <div className="zen-content" data-testid="zen-inception-guard">
            <section className="zen-hero">
              <span className="zen-security-pill">
                <span className="material-icon" style={{ fontSize: 15 }}>
                  shield
                </span>
                Inception Guard
              </span>
              <h1 className="zen-hero-title">Inception Guard — CachyOS Desktop already running</h1>
              <p className="zen-hero-about">
                Embedding <code>desktop.himanshugunwant.com</code> inside itself would spawn an infinite
                recursive compositor loop. You are already inside the live CachyOS + Hyprland desktop!
              </p>
              <div className="zen-pill-row">
                <button
                  type="button"
                  className="zen-primary-btn"
                  onClick={() => navigateActiveTab({ kind: 'snapshot', section: 'home' })}
                >
                  Return Home
                </button>
                <a
                  href={route.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="zen-secondary-btn"
                >
                  Open in External Tab
                </a>
              </div>
            </section>
          </div>
        </main>
      );
    }

    // 2. Search query view (zero forced external framing)
    if (route.searchQuery) {
      const q = route.searchQuery.toLowerCase();
      const matchedProjects = portfolioData.projects.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.summary.toLowerCase().includes(q) ||
          p.stack.some((s) => s.toLowerCase().includes(q)),
      );
      const matchedRepos = githubData.repos.filter(
        (r) => r.name.toLowerCase().includes(q) || r.description.toLowerCase().includes(q),
      );
      return (
        <main className="zen-viewport">
          <div className="zen-content" data-testid="zen-view-search">
            <section className="zen-security-banner">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span className="zen-security-pill">
                  <span className="material-icon" style={{ fontSize: 14 }}>
                    search
                  </span>
                  Search: {route.searchQuery}
                </span>
                <span style={{ fontSize: 12.5, color: 'var(--m3-on-surface-variant)' }}>
                  Showing local portfolio &amp; GitHub matches. Search engines block iframe embedding.
                </span>
              </div>
              <a
                href={route.url}
                target="_blank"
                rel="noopener noreferrer"
                className="zen-primary-btn"
              >
                <span className="material-icon" style={{ fontSize: 15 }}>
                  open_in_new
                </span>
                Search on DuckDuckGo
              </a>
            </section>

            {matchedProjects.length > 0 && (
              <div className="zen-grid">
                {matchedProjects.map((p) => (
                  <article key={p.id} className="zen-card">
                    <div className="zen-card-head">
                      <h2 className="zen-card-title">{p.name}</h2>
                      <span className="zen-status-badge">{p.status}</span>
                    </div>
                    <p className="zen-card-summary">{p.summary}</p>
                    <button
                      type="button"
                      className="zen-secondary-btn"
                      onClick={() => navigateActiveTab({ kind: 'snapshot', section: 'projects', projectId: p.id })}
                    >
                      Inspect Project
                    </button>
                  </article>
                ))}
              </div>
            )}

            {matchedRepos.length > 0 && (
              <div className="zen-grid">
                {matchedRepos.map((r) => (
                  <article key={r.name} className="zen-card">
                    <h2 className="zen-card-title">{r.name}</h2>
                    <p className="zen-card-summary">{r.description}</p>
                    <a
                      href={r.htmlUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="zen-secondary-btn"
                    >
                      Open on GitHub
                    </a>
                  </article>
                ))}
              </div>
            )}
          </div>
        </main>
      );
    }

    // 3. Frame-blocked origins (GitHub, X, LinkedIn, YouTube, Google)
    if (isFrameBlockedHost(host)) {
      const isGithubProfile = host.includes('github.com') && route.url.toLowerCase().includes('himanshu-gunwant');
      return (
        <main className="zen-viewport">
          <div className="zen-content" style={{ gap: 16 }}>
            <section className="zen-security-banner" data-testid="zen-frame-blocked-notice">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5, minWidth: 0 }}>
                <span className="zen-security-pill">
                  <span className="material-icon" style={{ fontSize: 14 }}>
                    shield
                  </span>
                  X-Frame-Options / CSP: frame-ancestors
                </span>
                <span style={{ fontSize: 12.5, color: 'var(--m3-on-surface-variant)' }}>
                  <code>{host}</code> blocks client-side iframe framing for security.
                  {isGithubProfile ? ' Rendering offline cached GitHub snapshot below.' : ''}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {hyperbeamNote && (
                  <button
                    type="button"
                    className="zen-secondary-btn"
                    data-testid="zen-retry-cloud-btn"
                    onClick={() => void handleRetryCloud()}
                  >
                    Retry Cloud VM
                  </button>
                )}
                <a
                  href={route.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="zen-primary-btn"
                >
                  <span className="material-icon" style={{ fontSize: 15 }}>
                    open_in_new
                  </span>
                  Open in New Tab
                </a>
              </div>
            </section>

            {hyperbeamNote && (
              <div style={{ fontSize: 11.5, color: 'var(--m3-on-surface-variant)' }}>
                Cloud status: {hyperbeamNote}
              </div>
            )}

            {isGithubProfile && renderGithubSnapshot()}
          </div>
        </main>
      );
    }

    // 4. Snapshot view for links.himanshugunwant.com or paste.himanshugunwant.com
    if (route.mode === 'snapshot') {
      const matchedProject = portfolioData.projects.find(
        (p) => p.liveUrl && safeParseHost(p.liveUrl) === host,
      );
      return (
        <main className="zen-viewport">
          <div className="zen-content">
            <section className="zen-hero">
              <span className="zen-hero-eyebrow">
                <span className="material-icon" style={{ fontSize: 14 }}>
                  info
                </span>
                Cached Snapshot · {host}
              </span>
              <h1 className="zen-hero-title">{matchedProject ? matchedProject.name : host}</h1>
              <p className="zen-hero-about">
                {matchedProject
                  ? matchedProject.summary
                  : 'Offline snapshot preview for this endpoint. Switch to Live mode in the toolbar to load the deployed web app.'}
              </p>
              {matchedProject && (
                <ul className="zen-highlights">
                  {matchedProject.highlights.map((h) => (
                    <li key={h}>{h}</li>
                  ))}
                </ul>
              )}
              <div className="zen-pill-row">
                <button
                  type="button"
                  className="zen-primary-btn"
                  onClick={() => navigateActiveTab({ kind: 'web', url: route.url, mode: 'live' })}
                >
                  <span className="material-icon" style={{ fontSize: 15 }}>
                    public
                  </span>
                  Load Live Embed
                </button>
                {matchedProject && (
                  <button
                    type="button"
                    className="zen-secondary-btn"
                    onClick={() =>
                      launchAppById('codium', { filePath: getProjectReadmePath(matchedProject.name) })
                    }
                  >
                    <span className="material-icon" style={{ fontSize: 15 }}>
                      description
                    </span>
                    Open Project README
                  </button>
                )}
              </div>
            </section>
          </div>
        </main>
      );
    }

    // 5. Live <iframe> view
    if (!isOnline || iframeFailed) {
      return (
        <main className="zen-viewport">
          <div className="zen-content" data-testid="zen-offline-notice">
            <section className="zen-hero">
              <span className="zen-security-pill">
                <span className="material-icon" style={{ fontSize: 15 }}>
                  wifi_off
                </span>
                {!isOnline ? 'Offline Mode' : 'Frame Load Interrupted'}
              </span>
              <h1 className="zen-hero-title">Unable to reach {host || route.url}</h1>
              <p className="zen-hero-about">
                {!isOnline
                  ? 'Your browser reports an offline connection. You can switch to the instant cached snapshot or retry when online.'
                  : 'The remote site either refused framing or timed out. You can open it directly in an external browser tab or switch to the cached snapshot.'}
              </p>
              <div className="zen-pill-row">
                {isEmbeddableHimanshuHost(host) && (
                  <button
                    type="button"
                    className="zen-primary-btn"
                    onClick={handleToggleLiveSnapshot}
                  >
                    Switch to Cached Snapshot
                  </button>
                )}
                <button type="button" className="zen-secondary-btn" onClick={handleRefresh}>
                  Retry Live Load
                </button>
                <a
                  href={route.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="zen-secondary-btn"
                >
                  Open in New Tab
                </a>
              </div>
            </section>
          </div>
        </main>
      );
    }

    return (
      <div className="zen-live-viewport">
        <div className="zen-live-banner">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span className="material-icon" style={{ fontSize: 15, color: 'var(--m3-primary)' }}>
              public
            </span>
            <span>
              Live Embed: <strong>{host}</strong>
            </span>
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {isHimanshuToggleableSite && (
              <button
                type="button"
                className="zen-secondary-btn"
                style={{ padding: '4px 10px', fontSize: 11 }}
                onClick={handleToggleLiveSnapshot}
              >
                Switch to Snapshot
              </button>
            )}
            <a
              href={route.url}
              target="_blank"
              rel="noopener noreferrer"
              className="zen-secondary-btn"
              style={{ padding: '4px 10px', fontSize: 11 }}
            >
              Open External
            </a>
          </div>
        </div>
        <iframe
          key={`${route.url}-${iframeNonce}`}
          data-testid="zen-live-iframe"
          title={route.url}
          src={route.url}
          className="zen-live-iframe"
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
          onLoad={() => setIframeLoading(false)}
          onError={() => {
            setIframeLoading(false);
            setIframeFailed(true);
          }}
        />
      </div>
    );
  };

  return (
    <div className="zen-app" data-testid="projects-app" onKeyDown={handleKeyDown}>
      {/* Sleek Dark Zen Browser Sidebar / Tab Rail */}
      <aside className="zen-sidebar" aria-label="Zen Browser Tabs">
        <div className="zen-brand">
          <div className="zen-brand-left">
            <span className="zen-logo-badge">
              <span className="material-icon" style={{ fontSize: 16 }}>
                explore
              </span>
            </span>
            <span className="zen-brand-title">Zen Browser</span>
          </div>
          <span className="zen-ws-pill">WS 2</span>
        </div>

        <nav className="zen-tab-list" aria-label="Portfolio Routes">
          {SECTION_META.map((tab) => {
            const active = activeSidebarSection === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                className="zen-tab-btn"
                data-active={active ? 'true' : 'false'}
                data-testid={`zen-tab-${tab.id}`}
                onClick={() => navigateActiveTab({ kind: 'snapshot', section: tab.id })}
              >
                <span className="material-icon" style={{ fontSize: 17 }}>
                  {tab.icon}
                </span>
                <span className="zen-tab-label">{tab.label}</span>
                <span className="zen-tab-host">{tab.hostLabel}</span>
              </button>
            );
          })}
        </nav>

        <div className="zen-sidebar-divider" />
        <div className="zen-sidebar-section-title">Desktop Actions</div>

        <div className="zen-sidebar-actions">
          <button
            type="button"
            className="zen-action-chip"
            data-testid="projects-inspect-kitty"
            onClick={() => launchAppById('kitty', { cmd: 'projects' })}
          >
            <span className="material-icon" style={{ fontSize: 16, color: 'var(--m3-primary)' }}>
              terminal
            </span>
            <span>Inspect in Kitty</span>
          </button>
          <button
            type="button"
            className="zen-action-chip"
            data-testid="projects-edit-readme"
            onClick={() => launchAppById('codium', { filePath: '/home/himanshu/README.md' })}
          >
            <span className="material-icon" style={{ fontSize: 16, color: 'var(--m3-tertiary)' }}>
              edit_document
            </span>
            <span>Edit README in Codium</span>
          </button>
        </div>

        <div className="zen-sidebar-footer">
          <span style={{ fontWeight: 600, color: 'var(--m3-on-surface)' }}>
            {isCurrentlyLive ? 'Live Frame Active' : 'Offline Snapshot'}
          </span>
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10 }}>
            build {portfolioData.generatedAt} · Ctrl+T tab
          </span>
        </div>
      </aside>

      {/* Main Browser Chrome & Viewport */}
      <div className="zen-main">
        {/* Multi-Tab Strip */}
        <div className="zen-tabstrip" role="tablist" aria-label="Browser tabs">
          {tabs.map((tab) => {
            const route = tab.history[tab.historyIdx] ?? { kind: 'newtab' };
            const isActive = tab.id === activeTab.id;
            const title = getRouteTabTitle(route);
            return (
              <div
                key={tab.id}
                role="tab"
                aria-selected={isActive}
                className="zen-browser-tab"
                data-active={isActive ? 'true' : 'false'}
                data-pinned={tab.pinned ? 'true' : 'false'}
                onClick={() => setActiveTabId(tab.id)}
              >
                <span className="material-icon" style={{ fontSize: 14, flexShrink: 0 }}>
                  {route.kind === 'newtab'
                    ? 'home'
                    : route.kind === 'web' && route.mode === 'live'
                      ? 'public'
                      : 'web'}
                </span>
                <span className="zen-browser-tab-title" title={title}>
                  {title}
                </span>
                <button
                  type="button"
                  className="zen-tab-mini-btn"
                  title={tab.pinned ? 'Unpin tab' : 'Pin tab'}
                  aria-label={tab.pinned ? `Unpin ${title}` : `Pin ${title}`}
                  onClick={(ev) => {
                    ev.stopPropagation();
                    togglePinTab(tab.id);
                  }}
                >
                  <span
                    className="material-icon"
                    style={{ fontSize: 13, color: tab.pinned ? 'var(--m3-primary)' : undefined }}
                  >
                    push_pin
                  </span>
                </button>
                {!tab.pinned && (
                  <button
                    type="button"
                    className="zen-tab-mini-btn"
                    title="Close tab"
                    aria-label={`Close ${title}`}
                    onClick={(ev) => {
                      ev.stopPropagation();
                      closeTab(tab.id);
                    }}
                  >
                    <span className="material-icon" style={{ fontSize: 13 }}>
                      close
                    </span>
                  </button>
                )}
              </div>
            );
          })}
          <button
            type="button"
            className="zen-new-tab-btn"
            data-testid="zen-new-tab"
            title="New Tab (Ctrl+T)"
            aria-label="New Tab"
            onClick={() => openNewTab({ kind: 'newtab' })}
          >
            <span className="material-icon" style={{ fontSize: 17 }}>
              add
            </span>
          </button>
        </div>

        {/* Navigation + Omnibox */}
        <header className="zen-topbar">
          <div className="zen-nav-btns">
            <button
              type="button"
              className="zen-icon-btn"
              aria-label="Back"
              disabled={!canGoBack}
              onClick={() => stepHistory(-1)}
            >
              <span className="material-icon" style={{ fontSize: 17 }}>
                arrow_back
              </span>
            </button>
            <button
              type="button"
              className="zen-icon-btn"
              aria-label="Forward"
              disabled={!canGoForward}
              onClick={() => stepHistory(1)}
            >
              <span className="material-icon" style={{ fontSize: 17 }}>
                arrow_forward
              </span>
            </button>
            <button
              type="button"
              className="zen-icon-btn"
              aria-label="Refresh"
              title="Refresh"
              onClick={handleRefresh}
            >
              <span className="material-icon" style={{ fontSize: 17 }}>
                refresh
              </span>
            </button>
          </div>

          <form className="zen-omnibox" onSubmit={handleOmniboxSubmit}>
            <span className="zen-tls-badge" title="HTTPS / Local Verified">
              <span className="material-icon" style={{ fontSize: 15 }}>
                {currentUrl.startsWith('about:') ? 'home' : 'lock'}
              </span>
            </span>
            <input
              type="text"
              className="zen-omnibox-input"
              aria-label="Browser address bar"
              value={omniboxValue}
              onChange={(ev) => setOmniboxValue(ev.target.value)}
            />
            {currentRoute.kind !== 'newtab' && (
              <button
                type="button"
                className="zen-icon-btn"
                style={{ width: 24, height: 24 }}
                data-testid="zen-bookmark-toggle"
                data-active={isCurrentBookmarked ? 'true' : 'false'}
                title={isCurrentBookmarked ? 'Remove bookmark' : 'Bookmark this page'}
                aria-label={isCurrentBookmarked ? 'Remove bookmark' : 'Bookmark this page'}
                onClick={handleToggleBookmark}
              >
                <span
                  className={`material-icon ${isCurrentBookmarked ? 'filled' : ''}`}
                  style={{ fontSize: 16 }}
                >
                  {isCurrentBookmarked ? 'star' : 'bookmark'}
                </span>
              </button>
            )}
            <span className="zen-offline-pill">{isCurrentlyLive ? 'live' : 'cached'}</span>
          </form>

          {isHimanshuToggleableSite && (
            <button
              type="button"
              className="zen-mode-toggle"
              data-testid="zen-mode-toggle"
              data-live={isCurrentlyLive ? 'true' : 'false'}
              title="Toggle between Live iframe and instant Offline Snapshot"
              onClick={handleToggleLiveSnapshot}
            >
              <span className="material-icon" style={{ fontSize: 14 }}>
                {isCurrentlyLive ? 'public' : 'visibility'}
              </span>
              <span>{isCurrentlyLive ? 'Live' : 'Snapshot'}</span>
            </button>
          )}

          <button
            type="button"
            className="zen-icon-btn"
            title="Copy URL"
            aria-label="Copy current URL"
            onClick={handleCopyUrl}
          >
            <span className="material-icon" style={{ fontSize: 16 }}>
              {copiedUrl ? 'check' : 'content_copy'}
            </span>
          </button>

          {!currentUrl.startsWith('about:') && (
            <a
              href={currentUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="zen-icon-btn"
              title={`Open ${currentUrl} in external tab`}
              aria-label="Open external link"
            >
              <span className="material-icon" style={{ fontSize: 16 }}>
                open_in_new
              </span>
            </a>
          )}
        </header>

        {/* Persistent Bookmarks Bar */}
        <div className="zen-bookmarks-bar" data-testid="zen-bookmarks-bar" aria-label="Bookmarks bar">
          {bookmarks.map((bm) => {
            const isBmActive =
              bm.url.toLowerCase() === currentUrl.toLowerCase() &&
              (!bm.snapshotSection ||
                (currentRoute.kind === 'snapshot' && currentRoute.section === bm.snapshotSection));
            return (
              <div
                key={bm.id}
                className="zen-bookmark-item"
                data-active={isBmActive ? 'true' : 'false'}
              >
                <button
                  type="button"
                  className="zen-bookmark-btn"
                  data-testid={`zen-bookmark-${bm.id}`}
                  onClick={() => handleBookmarkClick(bm)}
                >
                  <span className="material-icon" style={{ fontSize: 13 }}>
                    {bm.icon}
                  </span>
                  <span>{bm.title}</span>
                </button>
                {!bm.builtin && (
                  <button
                    type="button"
                    className="zen-bookmark-remove"
                    aria-label={`Remove bookmark ${bm.title}`}
                    onClick={() => setBookmarks((prev) => prev.filter((item) => item.id !== bm.id))}
                  >
                    <span className="material-icon" style={{ fontSize: 12 }}>
                      close
                    </span>
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Loading indicator */}
        <div className="zen-loading-track" aria-hidden="true">
          {iframeLoading && <div className="zen-loading-bar" />}
        </div>

        {/* Active Viewport */}
        {cloudLiveWanted && hyperbeamStatus === 'connecting' && (
          <main className="zen-viewport" data-testid="zen-cloud-connecting">
            <div className="zen-content">
              <section className="zen-hero">
                <span className="zen-hero-eyebrow">
                  <span className="material-icon" style={{ fontSize: 14 }}>
                    cloud
                  </span>
                  Hyperbeam Cloud Browser
                </span>
                <h1 className="zen-hero-title">Connecting to {currentHost}...</h1>
                <p className="zen-hero-about">
                  Starting sandboxed cloud Chromium session (5m max lifetime, auto-closes when idle).
                </p>
              </section>
            </div>
          </main>
        )}

        <div
          className="zen-live-viewport"
          style={{ display: isCloudActive ? 'flex' : 'none' }}
          aria-hidden={!isCloudActive}
        >
          <div className="zen-live-banner" data-testid="zen-cloud-banner">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span className="material-icon" style={{ fontSize: 15, color: 'var(--m3-primary)' }}>
                cloud
              </span>
              <span>
                Hyperbeam Cloud VM: <strong>{currentHost}</strong>
                {cloudRemainingSec !== null ? ` · ${Math.floor(cloudRemainingSec / 60)}m ${String(cloudRemainingSec % 60).padStart(2, '0')}s` : ''}
              </span>
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                type="button"
                className="zen-secondary-btn"
                style={{ padding: '4px 10px', fontSize: 11 }}
                onClick={() => void hyperbeamNavAction('back')}
              >
                VM Back
              </button>
              <button
                type="button"
                className="zen-secondary-btn"
                style={{ padding: '4px 10px', fontSize: 11 }}
                onClick={() => void hyperbeamNavAction('forward')}
              >
                VM Fwd
              </button>
              {isHimanshuToggleableSite && (
                <button
                  type="button"
                  className="zen-secondary-btn"
                  style={{ padding: '4px 10px', fontSize: 11 }}
                  onClick={handleToggleLiveSnapshot}
                >
                  Switch to Snapshot
                </button>
              )}
              <button
                type="button"
                className="zen-secondary-btn"
                data-testid="zen-end-cloud-btn"
                style={{ padding: '4px 10px', fontSize: 11 }}
                onClick={() => void handleEndCloudSession()}
              >
                End Cloud VM
              </button>
            </div>
          </div>
          <div
            ref={hyperbeamSlotRef}
            data-testid="zen-hyperbeam-stage"
            className="zen-live-iframe"
          />
        </div>

        {currentRoute.kind === 'newtab' && <main className="zen-viewport">{renderNewTabPage()}</main>}

        {!isCloudActive &&
          !(cloudLiveWanted && hyperbeamStatus === 'connecting') &&
          currentRoute.kind === 'web' &&
          renderWebRoute(currentRoute)}

        {currentRoute.kind === 'snapshot' && (
          <main className="zen-viewport">
            {currentRoute.section === 'home' && renderHomeSnapshot()}

            {currentRoute.section === 'projects' && (
              <div className="zen-content" data-testid="zen-view-projects">
                <div className="zen-section-head">
                  <div>
                    <h1 className="zen-hero-title" style={{ fontSize: 24 }}>
                      Projects
                    </h1>
                    <p className="zen-card-summary">
                      Filter by stack tag or inspect project READMEs directly in Codium.
                    </p>
                  </div>
                  {currentRoute.projectId && (
                    <button
                      type="button"
                      className="zen-secondary-btn"
                      onClick={() => navigateActiveTab({ kind: 'snapshot', section: 'projects' })}
                    >
                      Clear Selection
                    </button>
                  )}
                </div>

                <div className="zen-filter-bar" role="group" aria-label="Filter projects by stack">
                  {stackTags.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      className="zen-tag"
                      data-selected={selectedTag === tag ? 'true' : 'false'}
                      onClick={() => setSelectedTag(tag)}
                    >
                      {tag}
                    </button>
                  ))}
                </div>

                <div className="zen-grid">
                  {filteredProjects.map((project) => {
                    const repo = getRepoForProject(project.githubUrl);
                    const highlighted = currentRoute.projectId === project.id;
                    const readmePath = getProjectReadmePath(project.name);

                    return (
                      <article
                        key={project.id}
                        className="zen-card"
                        data-highlighted={highlighted ? 'true' : 'false'}
                        data-testid={`project-card-${project.id}`}
                      >
                        <div className="zen-card-head">
                          <h2 className="zen-card-title">{project.name}</h2>
                          <span className="zen-status-badge">{project.status}</span>
                        </div>

                        <p className="zen-card-summary">{project.summary}</p>

                        {repo && (
                          <div className="zen-meta-row">
                            {repo.language && (
                              <span className="zen-meta-chip">
                                <span
                                  className="zen-lang-dot"
                                  style={{
                                    background: LANG_COLOURS[repo.language] ?? 'var(--m3-primary)',
                                  }}
                                />
                                {repo.language}
                              </span>
                            )}
                            <span className="zen-meta-chip">★ {repo.stars}</span>
                            <span className="zen-meta-chip">⑂ {repo.forks}</span>
                          </div>
                        )}

                        <div className="zen-pill-row">
                          {project.stack.map((tech) => (
                            <button
                              key={tech}
                              type="button"
                              className="zen-tag"
                              data-selected={selectedTag === tech ? 'true' : 'false'}
                              onClick={() => setSelectedTag(selectedTag === tech ? 'All' : tech)}
                            >
                              {tech}
                            </button>
                          ))}
                        </div>

                        <ul className="zen-highlights">
                          {project.highlights.map((item) => (
                            <li key={item}>{item}</li>
                          ))}
                        </ul>

                        <div className="zen-pill-row" style={{ marginTop: 'auto', paddingTop: 4 }}>
                          <button
                            type="button"
                            className="zen-primary-btn"
                            onClick={() => launchAppById('codium', { filePath: readmePath })}
                          >
                            <span className="material-icon" style={{ fontSize: 15 }}>
                              description
                            </span>
                            Open Project README
                          </button>
                          {project.liveUrl && (
                            <button
                              type="button"
                              className="zen-secondary-btn"
                              onClick={() =>
                                navigateActiveTab({ kind: 'web', url: project.liveUrl!, mode: 'live' })
                              }
                            >
                              <span className="material-icon" style={{ fontSize: 15 }}>
                                public
                              </span>
                              Live
                            </button>
                          )}
                          <a
                            href={project.githubUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="zen-secondary-btn"
                          >
                            <span className="material-icon" style={{ fontSize: 15 }}>
                              code
                            </span>
                            GitHub
                          </a>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>
            )}

            {currentRoute.section === 'github' && renderGithubSnapshot()}

            {currentRoute.section === 'writing' && activePost && (
              <div className="zen-content" data-testid="zen-view-writing">
                <div className="zen-section-head">
                  <div>
                    <h1 className="zen-hero-title" style={{ fontSize: 24 }}>
                      Writing
                    </h1>
                    <p className="zen-card-summary">
                      MDX notes &amp; engineering reflections from /home/himanshu/Writing.
                    </p>
                  </div>
                </div>

                <div className="zen-writing-layout">
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {portfolioData.writing.map((post) => {
                      const isSelected = post.slug === activePost.slug;
                      return (
                        <button
                          key={post.slug}
                          type="button"
                          className="zen-card"
                          data-highlighted={isSelected ? 'true' : 'false'}
                          style={{ textAlign: 'left', cursor: 'pointer', padding: 14 }}
                          onClick={() =>
                            navigateActiveTab({
                              kind: 'snapshot',
                              section: 'writing',
                              writingSlug: post.slug,
                            })
                          }
                        >
                          <span
                            style={{
                              fontFamily: 'var(--font-mono)',
                              fontSize: 11,
                              color: 'var(--m3-primary)',
                            }}
                          >
                            {post.date}
                          </span>
                          <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--m3-on-surface)' }}>
                            {post.title}
                          </span>
                          <span style={{ fontSize: 12, color: 'var(--m3-on-surface-variant)' }}>
                            {post.summary}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <article className="zen-mdx-article">
                    <div className="zen-meta-row">
                      <span className="zen-status-badge">MDX</span>
                      <span>{activePost.date}</span>
                      <span>/home/himanshu/Writing/{activePost.slug}.md</span>
                    </div>
                    <h2 className="zen-hero-title" style={{ fontSize: 22 }}>
                      {activePost.title}
                    </h2>
                    <p className="zen-hero-about">{activePost.summary}</p>
                    <blockquote className="zen-mdx-quote">{activePost.excerpt}</blockquote>
                    <div className="zen-pill-row">
                      <button
                        type="button"
                        className="zen-primary-btn"
                        onClick={() =>
                          launchAppById('codium', {
                            filePath: `/home/himanshu/Writing/${activePost.slug}.md`,
                          })
                        }
                      >
                        <span className="material-icon" style={{ fontSize: 16 }}>
                          edit_document
                        </span>
                        Open in Codium
                      </button>
                      <button
                        type="button"
                        className="zen-secondary-btn"
                        onClick={() =>
                          navigateActiveTab({ kind: 'web', url: activePost.url, mode: 'live' })
                        }
                      >
                        <span className="material-icon" style={{ fontSize: 16 }}>
                          public
                        </span>
                        Open Live Post
                      </button>
                      <a
                        href={activePost.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="zen-secondary-btn"
                      >
                        <span className="material-icon" style={{ fontSize: 16 }}>
                          open_in_new
                        </span>
                        External Tab
                      </a>
                    </div>
                  </article>
                </div>
              </div>
            )}
          </main>
        )}
      </div>
    </div>
  );
};

export default ProjectsApp;
