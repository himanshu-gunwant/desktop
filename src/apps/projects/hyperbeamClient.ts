import type { HyperbeamEmbed } from '@hyperbeam/web';

export type HyperbeamStatus = 'idle' | 'connecting' | 'connected' | 'fallback';

export interface HyperbeamSessionResult {
  ok: boolean;
  reason?: string;
  message?: string;
  sessionId?: string;
  expiresAtMs?: number;
}

interface ActiveHyperbeamState {
  hb: HyperbeamEmbed;
  sessionId: string;
  embedUrl: string;
  hostEl: HTMLDivElement;
  currentUrl: string;
  expiresAtMs: number;
}

let activeState: ActiveHyperbeamState | null = null;
let unavailableUntilMs = 0;
let lastFallbackReason = '';
let lastFallbackMessage = '';
let inflightConnect: Promise<HyperbeamSessionResult> | null = null;
let unloadBound = false;
let disconnectListener: ((reason: string) => void) | null = null;

function sendCloseBeacon(sessionId: string): void {
  const payload = JSON.stringify({ action: 'close', session_id: sessionId });
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([payload], { type: 'application/json' });
      if (navigator.sendBeacon('/api/hyperbeam', blob)) {
        return;
      }
    }
    void fetch('/api/hyperbeam', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Ignore teardown network errors on page close
  }
}

function bindUnloadTeardown(): void {
  if (unloadBound || typeof window === 'undefined') return;
  unloadBound = true;
  window.addEventListener('pagehide', () => {
    if (activeState) {
      sendCloseBeacon(activeState.sessionId);
    }
  });
}

export function setHyperbeamDisconnectHandler(cb: ((reason: string) => void) | null): void {
  disconnectListener = cb;
}

export function getHyperbeamActiveInfo(): {
  connected: boolean;
  sessionId?: string;
  expiresAtMs?: number;
  currentUrl?: string;
} {
  if (!activeState) return { connected: false };
  return {
    connected: true,
    sessionId: activeState.sessionId,
    expiresAtMs: activeState.expiresAtMs,
    currentUrl: activeState.currentUrl,
  };
}

export function isHyperbeamInCooldown(): boolean {
  return !activeState && Date.now() < unavailableUntilMs;
}

export function clearHyperbeamFallbackCooldown(): void {
  unavailableUntilMs = 0;
  lastFallbackReason = '';
  lastFallbackMessage = '';
}

export async function teardownHyperbeamSession(): Promise<void> {
  const prev = activeState;
  activeState = null;
  if (!prev) return;
  try {
    prev.hb.destroy();
  } catch {
    // Ignore SDK teardown error
  }
  prev.hostEl.remove();
  sendCloseBeacon(prev.sessionId);
}

function safeResizeHyperbeam(hb: HyperbeamEmbed, slotEl: HTMLElement | null): void {
  if (!slotEl) return;
  const rawW = Math.floor(slotEl.clientWidth);
  const rawH = Math.floor(slotEl.clientHeight);
  if (rawW < 256 || rawH < 256) return;
  let w = Math.min(3840, rawW);
  let h = Math.min(3840, rawH);
  const maxArea = typeof hb.maxArea === 'number' && hb.maxArea > 0 ? hb.maxArea : 1920 * 1080;
  if (w * h > maxArea) {
    const scale = Math.sqrt(maxArea / (w * h));
    w = Math.max(256, Math.floor(w * scale));
    h = Math.max(256, Math.floor(h * scale));
  }
  try {
    void Promise.resolve(hb.resize(w, h)).catch(() => {});
  } catch {
    // Ignore SDK resize validation errors
  }
}

export async function navigateHyperbeamSession(
  slotEl: HTMLElement | null,
  targetUrl: string,
  forceRetry = false,
): Promise<HyperbeamSessionResult> {
  if (forceRetry) {
    clearHyperbeamFallbackCooldown();
  }

  if (!activeState && Date.now() < unavailableUntilMs) {
    return {
      ok: false,
      reason: lastFallbackReason || 'cooldown',
      message: lastFallbackMessage || 'Cloud browser temporarily in local fallback mode.',
    };
  }

  if (activeState) {
    if (slotEl && activeState.hostEl.parentElement !== slotEl) {
      slotEl.replaceChildren(activeState.hostEl);
    }
    if (activeState.currentUrl !== targetUrl) {
      try {
        await activeState.hb.tabs.update({ url: targetUrl });
        activeState.currentUrl = targetUrl;
      } catch {
        await teardownHyperbeamSession();
        return navigateHyperbeamSession(slotEl, targetUrl, false);
      }
    }
    safeResizeHyperbeam(activeState.hb, slotEl);
    return {
      ok: true,
      sessionId: activeState.sessionId,
      expiresAtMs: activeState.expiresAtMs,
    };
  }

  if (inflightConnect) {
    const res = await inflightConnect;
    if (res.ok) {
      return navigateHyperbeamSession(slotEl, targetUrl, false);
    }
    return res;
  }

  inflightConnect = (async (): Promise<HyperbeamSessionResult> => {
    let createdSessionId: string | null = null;
    let hostEl: HTMLDivElement | null = null;
    try {
      const res = await fetch('/api/hyperbeam', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ start_url: targetUrl }),
      });

      if (!res.ok) {
        lastFallbackReason = `http_${res.status}`;
        lastFallbackMessage = `Cloud browser endpoint returned HTTP ${res.status}.`;
        unavailableUntilMs = Date.now() + 30_000;
        return { ok: false, reason: lastFallbackReason, message: lastFallbackMessage };
      }

      const data = (await res.json()) as {
        available?: boolean;
        reason?: string;
        message?: string;
        retryAfterSec?: number;
        session_id?: string;
        embed_url?: string;
        expires_in_sec?: number;
      };

      if (!data.available || !data.embed_url || !data.session_id) {
        const reason = data.reason || 'unavailable';
        const cooldownSec =
          typeof data.retryAfterSec === 'number'
            ? data.retryAfterSec
            : reason === 'hyperbeam_unconfigured'
              ? 120
              : 45;
        unavailableUntilMs = Date.now() + cooldownSec * 1000;
        lastFallbackReason = reason;
        lastFallbackMessage =
          data.message || 'Cloud browser unavailable right now; using local mode.';
        return { ok: false, reason, message: lastFallbackMessage };
      }

      createdSessionId = data.session_id;
      hostEl = document.createElement('div');
      hostEl.setAttribute('data-testid', 'zen-hyperbeam-host');
      hostEl.style.width = '100%';
      hostEl.style.height = '100%';
      hostEl.style.background = '#0a0f0e';
      if (slotEl) {
        slotEl.replaceChildren(hostEl);
      }

      const { default: Hyperbeam } = await import('@hyperbeam/web');
      const hb = await Hyperbeam(hostEl, data.embed_url, {
        delegateKeyboard: true,
        volume: 0.7,
        timeout: 20_000,
        onDisconnect: (ev) => {
          const closedId = activeState?.sessionId;
          if (closedId === data.session_id) {
            try {
              activeState?.hb.destroy();
            } catch {
              // ignore
            }
            activeState?.hostEl.remove();
            activeState = null;
          }
          disconnectListener?.(ev.type);
        },
        onConnectionStateChange: (ev) => {
          if (ev.state === 'failed') {
            disconnectListener?.('failed');
          }
        },
      });

      bindUnloadTeardown();
      const expiresAtMs = Date.now() + (data.expires_in_sec ?? 300) * 1000;
      activeState = {
        hb,
        sessionId: data.session_id,
        embedUrl: data.embed_url,
        hostEl,
        currentUrl: targetUrl,
        expiresAtMs,
      };
      createdSessionId = null;

      safeResizeHyperbeam(hb, slotEl);

      return {
        ok: true,
        sessionId: data.session_id,
        expiresAtMs,
      };
    } catch (err) {
      if (hostEl) {
        hostEl.remove();
      }
      if (createdSessionId) {
        sendCloseBeacon(createdSessionId);
      }
      const detail = err instanceof Error ? err.message : '';
      const errName = err instanceof Error ? err.name : '';
      lastFallbackReason =
        errName === 'TimedOutError' ? 'sdk_timeout' : errName === 'OfflineError' ? 'offline' : 'network_error';
      lastFallbackMessage = detail
        ? `Cloud browser connection failed (${detail}).`
        : 'Network error connecting to cloud browser endpoint.';
      unavailableUntilMs = Date.now() + 20_000;
      return { ok: false, reason: lastFallbackReason, message: lastFallbackMessage };
    } finally {
      inflightConnect = null;
    }
  })();

  return inflightConnect;
}

export async function hyperbeamNavAction(action: 'back' | 'forward' | 'reload'): Promise<boolean> {
  if (!activeState) return false;
  try {
    if (action === 'back') await activeState.hb.tabs.goBack();
    else if (action === 'forward') await activeState.hb.tabs.goForward();
    else await activeState.hb.tabs.reload();
    return true;
  } catch {
    return false;
  }
}

export function resizeHyperbeamToSlot(slotEl: HTMLElement | null): void {
  if (!activeState || !slotEl) return;
  if (activeState.hostEl.parentElement !== slotEl) {
    slotEl.replaceChildren(activeState.hostEl);
  }
  safeResizeHyperbeam(activeState.hb, slotEl);
}
