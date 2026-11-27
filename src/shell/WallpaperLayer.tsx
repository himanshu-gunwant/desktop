import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useDesktopStore } from '@/core/services/desktopStore';
import { selectHasVisibleWindowsOnActiveWorkspace, useWmStore } from '@/core/wm/store';
import './shell.css';

const IMAGE_FILE_EXT_RE = /\.(png|jpe?g|webp|gif|avif|bmp|svg)$/i;
const handledDropEvents = new WeakSet<Event>();

function isImageFile(file: File): boolean {
  return file.type.startsWith('image/') || IMAGE_FILE_EXT_RE.test(file.name);
}

function hasImageDragPayload(dt: DataTransfer | null): boolean {
  if (!dt) return false;
  if (dt.files && dt.files.length > 0) {
    return Array.from(dt.files).some(isImageFile);
  }
  if (dt.items && dt.items.length > 0) {
    return Array.from(dt.items).some(
      (item) => item.kind === 'file' && (!item.type || item.type.startsWith('image/')),
    );
  }
  return Array.from(dt.types ?? []).includes('Files');
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (typeof FileReader !== 'undefined') {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          resolve(reader.result);
        } else {
          reject(new Error('Failed to read dropped wallpaper file as data URL'));
        }
      };
      reader.onerror = () => reject(reader.error ?? new Error('FileReader error'));
      reader.readAsDataURL(file);
    } else if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      resolve(URL.createObjectURL(file));
    } else {
      reject(new Error('No file reader API available'));
    }
  });
}

export const WallpaperLayer: React.FC = () => {
  const activeWallpaperId = useDesktopStore((s) => s.activeWallpaperId);
  const wallpapers = useDesktopStore((s) => s.wallpapers);
  const tabVisible = useDesktopStore((s) => s.tabVisible);
  const reducedMotion = useDesktopStore((s) => s.shell.reducedMotion);
  const lowPerformanceMode = useDesktopStore((s) => s.shell.lowPerformanceMode);
  const addCustomWallpaper = useDesktopStore((s) => s.addCustomWallpaper);
  const hasVisibleWindows = useWmStore(selectHasVisibleWindowsOnActiveWorkspace);

  const activeWallpaper =
    wallpapers.find((w) => w.id === activeWallpaperId) ?? wallpapers[0];

  const shouldPause =
    hasVisibleWindows || !tabVisible || reducedMotion || lowPerformanceMode;

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const dragDepthRef = useRef(0);
  const [isDraggingImage, setIsDraggingImage] = useState(false);

  // Authentic mpvpaper-autopause: pause video whenever workspace has visible windows,
  // tab is hidden, or reducedMotion/lowPerformanceMode is active; resume when clear.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || activeWallpaper?.kind !== 'video') return;

    if (shouldPause) {
      try {
        video.pause?.();
      } catch {
        // Ignore in headless/non-media test environments
      }
    } else {
      try {
        const playResult = video.play?.();
        if (playResult && typeof playResult.catch === 'function') {
          playResult.catch(() => {});
        }
      } catch {
        // Ignore autoplay rejection
      }
    }
  }, [shouldPause, activeWallpaper?.id, activeWallpaper?.kind]);

  const handleDroppedFiles = useCallback(
    async (files: FileList | null | undefined) => {
      if (!files || files.length === 0) return;
      const imageFile = Array.from(files).find(isImageFile);
      if (!imageFile) return;

      try {
        const dataUrl = await readFileAsDataUrl(imageFile);
        await addCustomWallpaper(imageFile.name, dataUrl);
      } catch {
        // Ignore unreadable dropped file
      }
    },
    [addCustomWallpaper],
  );

  // Listen at window level too so dragging onto an empty desktop (even over transparent
  // overlay layers) cleanly drops the wallpaper image without duplicating the direct handler.
  useEffect(() => {
    const onWinDragEnter = (e: DragEvent) => {
      if (!hasImageDragPayload(e.dataTransfer)) return;
      e.preventDefault();
      dragDepthRef.current += 1;
      setIsDraggingImage(true);
    };

    const onWinDragOver = (e: DragEvent) => {
      if (!hasImageDragPayload(e.dataTransfer)) return;
      e.preventDefault();
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = 'copy';
      }
    };

    const onWinDragLeave = () => {
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) {
        setIsDraggingImage(false);
      }
    };

    const onWinDrop = (e: DragEvent) => {
      dragDepthRef.current = 0;
      setIsDraggingImage(false);
      if (handledDropEvents.has(e)) return;
      const files = e.dataTransfer?.files;
      if (!files || !Array.from(files).some(isImageFile)) return;
      handledDropEvents.add(e);
      e.preventDefault();
      void handleDroppedFiles(files);
    };

    window.addEventListener('dragenter', onWinDragEnter);
    window.addEventListener('dragover', onWinDragOver);
    window.addEventListener('dragleave', onWinDragLeave);
    window.addEventListener('drop', onWinDrop);
    return () => {
      window.removeEventListener('dragenter', onWinDragEnter);
      window.removeEventListener('dragover', onWinDragOver);
      window.removeEventListener('dragleave', onWinDragLeave);
      window.removeEventListener('drop', onWinDrop);
    };
  }, [handleDroppedFiles]);

  const handleElementDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!hasImageDragPayload(e.dataTransfer)) return;
    e.preventDefault();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = 'copy';
    }
    setIsDraggingImage(true);
  };

  const handleElementDrop = (e: React.DragEvent<HTMLDivElement>) => {
    setIsDraggingImage(false);
    dragDepthRef.current = 0;
    const native = e.nativeEvent;
    if (handledDropEvents.has(native)) return;
    const files = e.dataTransfer?.files;
    if (!files || !Array.from(files).some(isImageFile)) return;
    handledDropEvents.add(native);
    e.preventDefault();
    void handleDroppedFiles(files);
  };

  if (!activeWallpaper) return null;

  const isVideo = activeWallpaper.kind === 'video';
  const showSeparateImage = !isVideo && activeWallpaper.src !== activeWallpaper.poster;

  return (
    <div
      className="wallpaper-layer"
      data-testid="wallpaper-layer"
      data-wallpaper-id={activeWallpaper.id}
      data-paused={String(isVideo ? shouldPause : false)}
      onDragOver={handleElementDragOver}
      onDrop={handleElementDrop}
    >
      <img
        src={activeWallpaper.poster}
        alt={activeWallpaper.name}
        className="wallpaper-media wallpaper-poster"
        draggable={false}
      />

      {showSeparateImage && (
        <img
          key={activeWallpaper.id}
          src={activeWallpaper.src}
          alt={activeWallpaper.name}
          className="wallpaper-media wallpaper-image"
          draggable={false}
        />
      )}

      {isVideo && (
        <video
          key={activeWallpaper.id}
          ref={videoRef}
          className="wallpaper-media wallpaper-video"
          data-testid="wallpaper-video"
          data-paused={String(shouldPause)}
          poster={activeWallpaper.poster}
          muted
          loop
          playsInline
          autoPlay={!shouldPause}
          preload={shouldPause ? 'none' : 'metadata'}
        >
          <source src={activeWallpaper.src} type="video/webm" />
          {activeWallpaper.fallbackSrc && (
            <source src={activeWallpaper.fallbackSrc} type="video/mp4" />
          )}
        </video>
      )}

      {isDraggingImage && (
        <div className="wallpaper-drop-overlay" data-testid="wallpaper-drop-overlay">
          <div className="wallpaper-drop-pill">
            <span className="material-icon">wallpaper</span>
            <span>Drop image to set wallpaper &amp; extract Material 3 theme</span>
          </div>
        </div>
      )}
    </div>
  );
};

export default WallpaperLayer;
