import React from 'react';
import { useDesktopStore } from '@/core/services/desktopStore';
import { selectHasFullscreenOnActiveWorkspace, useWmStore } from '@/core/wm/store';
import './shell.css';

export interface GooeyFrameProps {
  children?: React.ReactNode;
  className?: string;
}

export const GooeyFrame: React.FC<GooeyFrameProps> = ({ children, className }) => {
  const hasFullscreen = useWmStore(selectHasFullscreenOnActiveWorkspace);
  const crtEasterEgg = useDesktopStore((s) => s.crtEasterEgg);
  const brightness = useDesktopStore((s) => s.brightness);
  const shell = useDesktopStore((s) => s.shell);

  const frameLeft = hasFullscreen ? 0 : shell.barWidth;
  const frameBorder = hasFullscreen ? 0 : shell.borderThickness;
  const frameRounding = hasFullscreen ? 0 : shell.borderRounding;

  const frameVars = {
    '--frame-left': `${frameLeft}px`,
    '--frame-top': `${frameBorder}px`,
    '--frame-right': `${frameBorder}px`,
    '--frame-bottom': `${frameBorder}px`,
    '--frame-rounding': `${frameRounding}px`,
  } as React.CSSProperties;

  const hasChildren = children !== undefined && children !== null;

  return (
    <div
      className={className ? `gooey-frame-root ${className}` : 'gooey-frame-root'}
      data-testid="gooey-frame"
      data-fullscreen={String(hasFullscreen)}
      data-crt={String(crtEasterEgg)}
      data-brightness={String(brightness)}
      style={frameVars}
    >
      {hasChildren ? (
        <div
          className="gooey-frame-content"
          data-testid="gooey-frame-content"
          style={{ filter: `brightness(${brightness})` }}
        >
          {children}
        </div>
      ) : (
        brightness < 0.999 && (
          <div
            className="gooey-brightness-overlay"
            aria-hidden="true"
            style={{ backdropFilter: `brightness(${brightness})` }}
          />
        )
      )}

      <div
        className={`gooey-frame-cutout${hasFullscreen ? ' is-fullscreen' : ''}`}
        data-testid="gooey-frame-border"
        aria-hidden="true"
      />

      {crtEasterEgg && (
        <div
          className="gooey-crt-overlay"
          data-testid="crt-overlay"
          aria-hidden="true"
        />
      )}
    </div>
  );
};

export default GooeyFrame;
