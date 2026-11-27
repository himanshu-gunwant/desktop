import React, { useEffect, useRef, useState } from 'react';
import { useDesktopStore } from '@/core/services/desktopStore';
import './drawers.css';

function getVolumeIcon(val: number, muted: boolean): string {
  if (muted) return 'no_sound';
  if (val >= 0.5) return 'volume_up';
  if (val > 0) return 'volume_down';
  return 'volume_mute';
}

function getBrightnessIcon(val: number): string {
  const level = Math.min(7, Math.max(1, Math.round(val * 6) + 1));
  return `brightness_${level}`;
}

interface PillSliderProps {
  label: string;
  value: number;
  min?: number;
  max?: number;
  icon: string;
  onChange: (val: number) => void;
  onWheelStep: (dir: 1 | -1) => void;
  onDoubleClick?: () => void;
  onInteractStart: () => void;
  onInteractEnd: () => void;
}

const PillSlider: React.FC<PillSliderProps> = ({
  label,
  value,
  min = 0,
  max = 1,
  icon,
  onChange,
  onWheelStep,
  onDoubleClick,
  onInteractStart,
  onInteractEnd,
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const clampedRatio = Math.min(1, Math.max(0, (value - min) / (max - min)));
  const percentText = Math.round(value * 100);

  const updateFromClientY = (clientY: number) => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.height <= 0) return;
    const thumbSize = rect.width;
    const usable = Math.max(1, rect.height - thumbSize);
    const relFromBottom = rect.bottom - thumbSize / 2 - clientY;
    const ratio = Math.min(1, Math.max(0, relFromBottom / usable));
    onChange(Number((min + ratio * (max - min)).toFixed(2)));
  };

  return (
    <div
      ref={trackRef}
      role="slider"
      aria-label={label}
      aria-valuemin={Math.round(min * 100)}
      aria-valuemax={Math.round(max * 100)}
      aria-valuenow={percentText}
      tabIndex={0}
      data-dragging={dragging ? 'true' : 'false'}
      className="cel-osd-slider"
      onPointerDown={(ev) => {
        ev.currentTarget.setPointerCapture(ev.pointerId);
        setDragging(true);
        onInteractStart();
        updateFromClientY(ev.clientY);
      }}
      onPointerMove={(ev) => {
        if (!dragging) return;
        updateFromClientY(ev.clientY);
      }}
      onPointerUp={(ev) => {
        if (ev.currentTarget.hasPointerCapture(ev.pointerId)) {
          ev.currentTarget.releasePointerCapture(ev.pointerId);
        }
        setDragging(false);
        onInteractEnd();
      }}
      onPointerCancel={() => {
        setDragging(false);
        onInteractEnd();
      }}
      onWheel={(ev) => {
        ev.preventDefault();
        onInteractStart();
        onWheelStep(ev.deltaY < 0 ? 1 : -1);
        onInteractEnd();
      }}
      onDoubleClick={onDoubleClick}
    >
      <div
        className="cel-osd-slider-fill"
        style={{ height: `calc(${(clampedRatio * 100).toFixed(1)}% + ${Math.round((1 - clampedRatio) * 44)}px)` }}
      />
      <div
        className="cel-osd-slider-thumb"
        style={{ bottom: `calc(${clampedRatio} * (100% - 44px))` }}
      >
        {dragging ? (
          <span>{percentText}</span>
        ) : (
          <span className="material-icon" style={{ fontSize: 20 }}>
            {icon}
          </span>
        )}
      </div>
    </div>
  );
};

export const OsdPanel: React.FC = () => {
  const isOpen = useDesktopStore((s) => s.drawers.osd);
  const utilitiesOpen = useDesktopStore((s) => s.drawers.utilities);
  const volume = useDesktopStore((s) => s.volume);
  const muted = useDesktopStore((s) => s.muted);
  const sourceVolume = useDesktopStore((s) => s.sourceVolume);
  const sourceMuted = useDesktopStore((s) => s.sourceMuted);
  const brightness = useDesktopStore((s) => s.brightness);

  const setDrawer = useDesktopStore((s) => s.setDrawer);
  const setVolume = useDesktopStore((s) => s.setVolume);
  const adjustVolume = useDesktopStore((s) => s.adjustVolume);
  const toggleMute = useDesktopStore((s) => s.toggleMute);
  const setSourceVolume = useDesktopStore((s) => s.setSourceVolume);
  const toggleSourceMute = useDesktopStore((s) => s.toggleSourceMute);
  const setBrightness = useDesktopStore((s) => s.setBrightness);
  const adjustBrightness = useDesktopStore((s) => s.adjustBrightness);

  const [hovered, setHovered] = useState(false);
  const [draggingAny, setDraggingAny] = useState(false);
  const hideTimerRef = useRef<number | null>(null);

  const visible = isOpen && !utilitiesOpen;

  // Auto-hide after 2.2s idle whenever OSD opens or telemetry values change
  useEffect(() => {
    if (hideTimerRef.current) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    if (!visible || hovered || draggingAny) return;

    hideTimerRef.current = window.setTimeout(() => {
      setDrawer('osd', false);
    }, 2200);

    return () => {
      if (hideTimerRef.current) {
        window.clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
    };
  }, [visible, hovered, draggingAny, volume, muted, sourceVolume, sourceMuted, brightness, setDrawer]);

  return (
    <div
      className="cel-drawer-surface cel-osd-shell"
      data-open={visible ? 'true' : 'false'}
      data-testid="osd-panel"
      aria-hidden={!visible}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <PillSlider
        label="Speaker Volume"
        value={muted ? 0 : volume}
        icon={getVolumeIcon(volume, muted)}
        onChange={setVolume}
        onWheelStep={(dir) => adjustVolume(dir * 0.05)}
        onDoubleClick={toggleMute}
        onInteractStart={() => setDraggingAny(true)}
        onInteractEnd={() => setDraggingAny(false)}
      />
      <PillSlider
        label="Microphone Volume"
        value={sourceMuted ? 0 : sourceVolume}
        icon={!sourceMuted && sourceVolume > 0 ? 'mic' : 'mic_off'}
        onChange={setSourceVolume}
        onWheelStep={(dir) => setSourceVolume(Number((sourceVolume + dir * 0.05).toFixed(2)))}
        onDoubleClick={toggleSourceMute}
        onInteractStart={() => setDraggingAny(true)}
        onInteractEnd={() => setDraggingAny(false)}
      />
      <PillSlider
        label="Screen Brightness"
        value={brightness}
        min={0.25}
        max={1}
        icon={getBrightnessIcon(brightness)}
        onChange={setBrightness}
        onWheelStep={(dir) => adjustBrightness(dir * 0.05)}
        onInteractStart={() => setDraggingAny(true)}
        onInteractEnd={() => setDraggingAny(false)}
      />
    </div>
  );
};

export default OsdPanel;
