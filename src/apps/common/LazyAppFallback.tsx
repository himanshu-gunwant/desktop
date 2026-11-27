import React from 'react';
import type { AppId, AppWindowProps } from '@/core/contracts';

interface PlaceholderProps extends AppWindowProps {
  name: string;
}

export const LazyAppPlaceholder: React.FC<PlaceholderProps> = ({ name }) => {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        height: '100%',
        padding: 24,
        color: 'var(--m3-on-surface-variant)',
        fontFamily: 'var(--font-mono)',
        fontSize: 13,
      }}
    >
      <span className="material-icon" style={{ fontSize: 36, color: 'var(--m3-primary)', marginBottom: 12 }}>
        hourglass_empty
      </span>
      <div>Loading {name}...</div>
    </div>
  );
};

export function createPlaceholderComponent(name: string): React.ComponentType<AppWindowProps> {
  const Comp: React.FC<AppWindowProps> = (props) => <LazyAppPlaceholder {...props} name={name} />;
  Comp.displayName = `${name}Placeholder`;
  return Comp;
}

class AppErrorBoundary extends React.Component<
  { title: string; onRetry?: () => void; children: React.ReactNode },
  { error: Error | null }
> {
  constructor(props: { title: string; onRetry?: () => void; children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error): { error: Error } {
    return { error };
  }

  render() {
    if (this.state.error) {
      const offline =
        (typeof navigator !== 'undefined' && navigator.onLine === false) ||
        /fetch|network|dynamically imported module|chunk/i.test(this.state.error.message);
      return (
        <div
          data-testid="window-error-fallback"
          style={{
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
            gap: 10,
            color: 'var(--m3-error)',
            fontFamily: 'var(--font-mono)',
            fontSize: 13,
            textAlign: 'center',
          }}
        >
          <span className="material-icon" style={{ fontSize: 32 }}>
            {offline ? 'wifi_off' : 'error_outline'}
          </span>
          <div>
            {offline ? `${this.props.title} could not load while offline` : `Failed to render ${this.props.title}`}
          </div>
          <div style={{ color: 'var(--m3-on-surface-variant)', fontSize: 12, maxWidth: 360 }}>
            {offline
              ? 'Reconnect to fetch this application module, then press Retry.'
              : this.state.error.message}
          </div>
          {this.props.onRetry && (
            <button
              type="button"
              data-testid="window-retry-btn"
              onClick={() => {
                this.setState({ error: null });
                this.props.onRetry?.();
              }}
              style={{
                marginTop: 4,
                padding: '7px 16px',
                borderRadius: 9999,
                border: '1px solid var(--m3-outline-variant)',
                backgroundColor: 'var(--m3-primary-container)',
                color: 'var(--m3-on-primary-container)',
                fontFamily: 'var(--font-ui)',
                fontSize: 12.5,
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                cursor: 'pointer',
              }}
            >
              <span className="material-icon" style={{ fontSize: 16 }}>
                refresh
              </span>
              Retry
            </button>
          )}
        </div>
      );
    }
    return this.props.children;
  }
}

export interface LazyAppViewportProps {
  appId: AppId;
  loader?: () => Promise<{ default: React.ComponentType<AppWindowProps> }>;
  initialComponent: React.ComponentType<AppWindowProps>;
  windowId: string;
  launchArgs?: Record<string, string>;
  fallbackName: string;
  title: string;
}

export const LazyAppViewport: React.FC<LazyAppViewportProps> = ({
  appId,
  loader,
  initialComponent,
  windowId,
  launchArgs,
  fallbackName,
  title,
}) => {
  const [attempt, setAttempt] = React.useState(0);
  const [override, setOverride] = React.useState<{
    base: React.ComponentType<AppWindowProps>;
    comp: React.ComponentType<AppWindowProps>;
  } | null>(null);

  const ActiveComponent =
    override && override.base === initialComponent ? override.comp : initialComponent;

  const handleRetry = React.useCallback(() => {
    if (loader) {
      const nextComp = React.lazy(loader);
      setOverride({ base: initialComponent, comp: nextComp });
    }
    setAttempt((n) => n + 1);
  }, [initialComponent, loader]);

  return (
    <AppErrorBoundary
      key={`${windowId}-${appId}-${attempt}`}
      title={title}
      onRetry={loader ? handleRetry : undefined}
    >
      <React.Suspense
        fallback={
          <LazyAppPlaceholder windowId={windowId} launchArgs={launchArgs} name={fallbackName} />
        }
      >
        <ActiveComponent windowId={windowId} launchArgs={launchArgs} />
      </React.Suspense>
    </AppErrorBoundary>
  );
};

export const APP_NAMES: Record<AppId, string> = {
  kitty: 'Kitty',
  thunar: 'Thunar',
  codium: 'Codium',
  btop: 'btop',
  qalculate: 'Qalculate',
  nexus: 'Nexus Settings',
  projects: 'Projects',
  music: 'Music & Cava',
  shortcuts: 'Keybindings',
};
