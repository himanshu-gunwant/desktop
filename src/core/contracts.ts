import type { ComponentType, LazyExoticComponent } from 'react';

export type NormalWorkspaceId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;
export type SpecialWorkspaceName = 'special' | 'sysmon' | 'music' | 'communication' | 'todo';
export type SpecialWorkspaceId = `special:${SpecialWorkspaceName}`;
export type WorkspaceId = NormalWorkspaceId | SpecialWorkspaceId;

export type M3Variant =
  | 'tonalspot'
  | 'vibrant'
  | 'expressive'
  | 'fidelity'
  | 'content'
  | 'fruitsalad'
  | 'rainbow'
  | 'neutral'
  | 'monochrome';

export type SchemeMode = 'dark' | 'light';

export interface M3SchemeColours {
  background: string;
  onBackground: string;
  surface: string;
  surfaceDim: string;
  surfaceBright: string;
  surfaceContainerLowest: string;
  surfaceContainerLow: string;
  surfaceContainer: string;
  surfaceContainerHigh: string;
  surfaceContainerHighest: string;
  onSurface: string;
  surfaceVariant: string;
  onSurfaceVariant: string;
  outline: string;
  outlineVariant: string;
  inverseSurface: string;
  inverseOnSurface: string;
  shadow: string;
  scrim: string;
  surfaceTint: string;
  primary: string;
  primaryDim?: string;
  onPrimary: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  inversePrimary: string;
  secondary: string;
  secondaryDim?: string;
  onSecondary: string;
  secondaryContainer: string;
  onSecondaryContainer: string;
  tertiary: string;
  tertiaryDim?: string;
  onTertiary: string;
  tertiaryContainer: string;
  onTertiaryContainer: string;
  error: string;
  errorDim?: string;
  onError: string;
  errorContainer: string;
  onErrorContainer: string;
  success?: string;
  onSuccess?: string;
  successContainer?: string;
  onSuccessContainer?: string;
  term0: string;
  term1: string;
  term2: string;
  term3: string;
  term4: string;
  term5: string;
  term6: string;
  term7: string;
  term8: string;
  term9: string;
  term10: string;
  term11: string;
  term12: string;
  term13: string;
  term14: string;
  term15: string;
  [key: string]: string | undefined;
}

export interface SchemeDefinition {
  name: string;
  flavour: string;
  mode: SchemeMode;
  variant: M3Variant;
  colours: M3SchemeColours;
}

export interface WallpaperEntry {
  id: string;
  name: string;
  kind: 'video' | 'image';
  src: string;
  fallbackSrc?: string;
  poster: string;
  seedHex: string;
  isCustom?: boolean;
}

export interface HyprConfig {
  workspaceGaps: number;
  windowGapsIn: number;
  windowGapsOut: number;
  singleWindowGapsOut: number;
  windowRounding: number;
  windowBorderSize: number;
  windowOpacity: number;
  blurEnabled: boolean;
  blurSize: number;
  preserveSplit: boolean;
  smartResizing: boolean;
  activeBorderAlpha: number;
  inactiveBorderAlpha: number;
}

export interface ShellConfig {
  barWidth: number;
  borderThickness: number;
  borderRounding: number;
  transparencyEnabled: boolean;
  launcherShowOnHover: boolean;
  dashboardShowOnHover: boolean;
  sidebarEnabled: boolean;
  visualiserBars: number;
  maxToasts: number;
  reducedMotion: boolean;
  lowPerformanceMode: boolean;
  leaderKey: string;
  wallpaperFps: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type FullscreenMode = 'none' | 'maximized' | 'fullscreen';

export interface WindowRuleSpec {
  floating?: boolean;
  opaque?: boolean;
  sizePercent?: [number, number];
  pinned?: boolean;
  workspace?: WorkspaceId;
  singleton?: boolean;
}

export interface WindowState {
  id: string;
  pid: number;
  appId: AppId;
  wmClass: string;
  title: string;
  workspace: WorkspaceId;
  floating: boolean;
  pinned: boolean;
  opaque: boolean;
  fullscreen: FullscreenMode;
  groupId: string | null;
  floatRect: Rect;
  tiledRect: Rect;
  minimized: boolean;
  createdAt: number;
  launchArgs?: Record<string, string>;
}

export interface WindowGroup {
  id: string;
  workspace: WorkspaceId;
  windowIds: string[];
  activeWindowId: string;
  locked: boolean;
}

export type SplitAxis = 'x' | 'y';

export type BspNode =
  | { type: 'leaf'; windowId: string }
  | {
      type: 'split';
      id: string;
      axis: SplitAxis;
      ratio: number;
      first: BspNode;
      second: BspNode;
    };

export type AppId =
  | 'kitty'
  | 'thunar'
  | 'codium'
  | 'btop'
  | 'qalculate'
  | 'nexus'
  | 'projects'
  | 'music'
  | 'shortcuts';

export interface AppWindowProps {
  windowId: string;
  launchArgs?: Record<string, string>;
}

export interface DesktopAppManifest {
  id: AppId;
  name: string;
  genericName: string;
  wmClass: string;
  icon: string;
  categories: string[];
  keywords: string[];
  runInTerminal?: boolean;
  defaultRules?: WindowRuleSpec;
  mobileLayout?: 'fullscreen' | 'sheet';
  loader?: () => Promise<{ default: ComponentType<AppWindowProps> }>;
  component: LazyExoticComponent<ComponentType<AppWindowProps>>;
}

export type DrawerName =
  | 'launcher'
  | 'dashboard'
  | 'sidebar'
  | 'utilities'
  | 'session'
  | 'osd'
  | 'lock';

export type PopoutName =
  | 'activewindow'
  | 'network'
  | 'bluetooth'
  | 'battery'
  | 'audio'
  | 'kblayout'
  | 'lockstatus';

export interface ToastItem {
  id: string;
  title: string;
  message: string;
  icon: string;
  severity: 'info' | 'success' | 'warning' | 'error';
  createdAt: number;
  durationMs?: number;
}

export interface NotificationItem {
  id: string;
  appName: string;
  summary: string;
  body: string;
  icon: string;
  timestamp: number;
  read: boolean;
}

export interface ClipboardEntry {
  id: string;
  text: string;
  timestamp: number;
}

export interface KeybindDescriptor {
  id: string;
  category: 'Workspaces' | 'Windows' | 'Shell & Drawers' | 'Apps' | 'Utilities';
  description: string;
  nativeBind: string;
  altFallback: string;
  leaderChord?: string;
}
