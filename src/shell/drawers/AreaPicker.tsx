import React, { useEffect, useState } from 'react';
import { toPng } from 'html-to-image';
import { useDesktopStore } from '@/core/services/desktopStore';
import { useWmStore } from '@/core/wm/store';
import './drawers.css';

interface SelectionBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

async function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode screenshot buffer'));
    img.src = dataUrl;
  });
}

function triggerPngDownload(dataUrl: string, filename: string): void {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export const AreaPicker: React.FC = () => {
  const areaPickerOpen = useDesktopStore((s) => s.areaPickerOpen);
  const setAreaPickerOpen = useDesktopStore((s) => s.setAreaPickerOpen);
  const pushToast = useDesktopStore((s) => s.pushToast);
  const pushNotification = useDesktopStore((s) => s.pushNotification);

  const [dragging, setDragging] = useState(false);
  const [startPt, setStartPt] = useState<{ x: number; y: number } | null>(null);
  const [box, setBox] = useState<SelectionBox>({ x: 0, y: 0, width: 0, height: 0 });
  const [capturing, setCapturing] = useState(false);

  // Initialize centered preview rect & Escape handler when opened
  useEffect(() => {
    if (!areaPickerOpen) {
      setDragging(false);
      setStartPt(null);
      setCapturing(false);
      return;
    }

    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
    setBox({
      x: Math.round(vw / 2 - 140),
      y: Math.round(vh / 2 - 100),
      width: 280,
      height: 200,
    });

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        setAreaPickerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [areaPickerOpen, setAreaPickerOpen]);

  if (!areaPickerOpen) return null;

  const findHoveredWindowRect = (x: number, y: number): SelectionBox | null => {
    const wm = useWmStore.getState();
    const ws = wm.activeSpecial ?? wm.activeWorkspace;
    const candidates = Object.values(wm.windows).filter((w) => w.workspace === ws || w.pinned);
    // Prefer pinned / floating first
    const sorted = [...candidates].sort((a, b) => Number(b.pinned) - Number(a.pinned) || Number(b.floating) - Number(a.floating));
    for (const win of sorted) {
      const r = win.floating ? win.floatRect : win.tiledRect;
      if (x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height) {
        return { x: r.x, y: r.y, width: r.width, height: r.height };
      }
    }
    return null;
  };

  const captureRegion = async (rect: SelectionBox) => {
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    setCapturing(true);

    try {
      const rootEl =
        (document.querySelector('[data-testid="desktop-root"]') as HTMLElement | null) ??
        document.body;
      const rootRect = rootEl.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);

      const fullDataUrl = await toPng(rootEl, {
        pixelRatio: dpr,
        cacheBust: false,
        filter: (node) =>
          !(node instanceof HTMLElement && node.dataset.areapickerIgnore === 'true'),
      });

      const img = await loadImage(fullDataUrl);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('2D canvas unavailable');

      const sx = Math.max(0, Math.round((rect.x - rootRect.left) * dpr));
      const sy = Math.max(0, Math.round((rect.y - rootRect.top) * dpr));
      const sw = Math.min(img.width - sx, Math.round(w * dpr));
      const sh = Math.min(img.height - sy, Math.round(h * dpr));

      if (sw > 0 && sh > 0) {
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
      }

      const croppedUrl = canvas.toDataURL('image/png');
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const filename = `caelestia-screenshot-${timestamp}.png`;

      let copiedToClipboard = false;
      if (typeof navigator !== 'undefined' && navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
        try {
          const blob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob((b) => resolve(b), 'image/png'),
          );
          if (blob) {
            await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
            copiedToClipboard = true;
          }
        } catch {
          copiedToClipboard = false;
        }
      }

      try {
        triggerPngDownload(croppedUrl, filename);
      } catch {
        // Ignore download blocks in restricted environments
      }

      const detail = copiedToClipboard
        ? `Copied & saved ${w}×${h}px (${filename})`
        : `Saved ${w}×${h}px PNG (${filename})`;

      pushToast({
        title: 'Screenshot Captured',
        message: detail,
        icon: 'screenshot_region',
        severity: 'success',
      });
      pushNotification({
        appName: 'caelestia-picker',
        summary: 'Screenshot Taken',
        body: detail,
        icon: 'screenshot_region',
      });
    } catch (err) {
      pushToast({
        title: 'Screenshot Error',
        message: err instanceof Error ? err.message : 'Unable to capture region',
        icon: 'error',
        severity: 'error',
      });
    } finally {
      setCapturing(false);
      setAreaPickerOpen(false);
    }
  };

  return (
    <div
      className="cel-areapicker-overlay"
      data-testid="area-picker-overlay"
      data-areapicker-ignore="true"
      onPointerDown={(ev) => {
        if (capturing) return;
        if (ev.button !== 0) {
          setAreaPickerOpen(false);
          return;
        }
        ev.currentTarget.setPointerCapture(ev.pointerId);
        setDragging(true);
        setStartPt({ x: ev.clientX, y: ev.clientY });
        setBox({ x: ev.clientX, y: ev.clientY, width: 1, height: 1 });
      }}
      onPointerMove={(ev) => {
        if (capturing) return;
        if (dragging && startPt) {
          const x = Math.min(startPt.x, ev.clientX);
          const y = Math.min(startPt.y, ev.clientY);
          const width = Math.abs(ev.clientX - startPt.x);
          const height = Math.abs(ev.clientY - startPt.y);
          setBox({ x, y, width, height });
        } else {
          const hovered = findHoveredWindowRect(ev.clientX, ev.clientY);
          if (hovered) {
            setBox(hovered);
          }
        }
      }}
      onPointerUp={(ev) => {
        if (ev.currentTarget.hasPointerCapture(ev.pointerId)) {
          ev.currentTarget.releasePointerCapture(ev.pointerId);
        }
        if (!dragging) return;
        setDragging(false);

        const targetBox =
          box.width >= 8 && box.height >= 8
            ? box
            : findHoveredWindowRect(ev.clientX, ev.clientY);

        if (targetBox && targetBox.width >= 8 && targetBox.height >= 8) {
          void captureRegion(targetBox);
        } else {
          setAreaPickerOpen(false);
        }
      }}
      onContextMenu={(ev) => {
        ev.preventDefault();
        setAreaPickerOpen(false);
      }}
    >
      {/* Clear selection cutout hole + primary border */}
      <div
        className="cel-areapicker-hole"
        data-dragging={dragging ? 'true' : 'false'}
        style={{
          left: box.x,
          top: box.y,
          width: box.width,
          height: box.height,
        }}
      />

      {/* Dimension & Hint Pill */}
      <div
        data-areapicker-ignore="true"
        style={{
          position: 'fixed',
          top: 18,
          left: '50%',
          transform: 'translateX(-50%)',
          display: 'inline-flex',
          alignItems: 'center',
          gap: 10,
          padding: '7px 14px',
          borderRadius: 9999,
          background: 'var(--m3-surface-alpha)',
          color: 'var(--m3-on-surface)',
          border: '1px solid color-mix(in srgb, var(--m3-outline-variant) 55%, transparent)',
          fontSize: 12,
          fontFamily: 'var(--font-mono)',
          pointerEvents: 'none',
          boxShadow: '0 8px 24px rgba(0, 0, 0, 0.35)',
        }}
      >
        <span className="material-icon" style={{ fontSize: 16, color: 'var(--m3-primary)' }}>
          screenshot_region
        </span>
        <span>
          {capturing
            ? 'Capturing PNG...'
            : `${Math.round(box.width)} × ${Math.round(box.height)} px · Drag region or click window · Esc to cancel`}
        </span>
      </div>
    </div>
  );
};

export default AreaPicker;
