import React, { useEffect, useRef } from 'react';
import { bootstrapDesktop } from '@/core/services/bootstrap';
import { useDesktopStore } from '@/core/services/desktopStore';
import { useWmStore } from '@/core/wm/store';
import { BarPopouts } from '@/shell/BarPopouts';
import { GooeyFrame } from '@/shell/GooeyFrame';
import { KeybindManager } from '@/shell/KeybindManager';
import { LeaderHud } from '@/shell/LeaderHud';
import { LeftBar } from '@/shell/LeftBar';
import { MobilePocketShell } from '@/shell/MobilePocketShell';
import { WallpaperLayer } from '@/shell/WallpaperLayer';
import { WindowLayer } from '@/shell/WindowLayer';
import { AreaPicker } from '@/shell/drawers/AreaPicker';
import { Dashboard } from '@/shell/drawers/Dashboard';
import { Launcher } from '@/shell/drawers/Launcher';
import { LockScreen } from '@/shell/drawers/LockScreen';
import { OsdPanel } from '@/shell/drawers/OsdPanel';
import { SessionMenu } from '@/shell/drawers/SessionMenu';
import { Sidebar } from '@/shell/drawers/Sidebar';
import { ToastsOverlay } from '@/shell/drawers/ToastsOverlay';
import { Utilities } from '@/shell/drawers/Utilities';

export const App: React.FC = () => {
  const viewportWidth = useWmStore((s) => s.viewport.width);
  const lockOpen = useDesktopStore((s) => s.drawers.lock);
  const shellLayerRef = useRef<HTMLDivElement | null>(null);
  const isMobile = viewportWidth < 768;

  useEffect(() => {
    const el = shellLayerRef.current as (HTMLDivElement & { inert?: boolean }) | null;
    if (el) {
      el.inert = lockOpen;
    }
  }, [lockOpen]);

  useEffect(() => {
    void bootstrapDesktop();
    const handleResize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const reserved: [number, number, number, number] =
        w < 768 ? [0, 0, 0, 56] : w < 1024 ? [48, 8, 8, 8] : [60, 10, 10, 10];
      useWmStore.getState().setViewport(w, h, reserved);
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    const handleVisibility = () => {
      useDesktopStore.getState().setTabVisible(document.visibilityState !== 'hidden');
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('resize', handleResize);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  return (
    <main
      data-testid="desktop-root"
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        backgroundColor: 'var(--m3-surface)',
        overflow: 'hidden',
      }}
    >
      <KeybindManager />

      <div
        ref={shellLayerRef}
        aria-hidden={lockOpen || undefined}
        style={{ position: 'fixed', inset: 0 }}
      >
        {isMobile ? (
          <>
            <WallpaperLayer />
            <MobilePocketShell />
          </>
        ) : (
          <>
            <GooeyFrame>
              <WallpaperLayer />
              <WindowLayer />
            </GooeyFrame>
            <LeftBar />
            <BarPopouts />
          </>
        )}

        <Launcher />
        <Dashboard />
        <Sidebar />
        <Utilities />
        <SessionMenu />
        <OsdPanel />
        <ToastsOverlay />
        <LeaderHud />
        <AreaPicker />
      </div>
      <LockScreen />
    </main>
  );
};

export default App;
