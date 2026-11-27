import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onRequest } from '../../functions/api/hyperbeam';
import {
  clearHyperbeamFallbackCooldown,
  getHyperbeamActiveInfo,
  hyperbeamNavAction,
  isHyperbeamInCooldown,
  navigateHyperbeamSession,
  teardownHyperbeamSession,
} from '@/apps/projects/hyperbeamClient';

const mockTabsUpdate = vi.fn().mockResolvedValue(undefined);
const mockTabsGoBack = vi.fn().mockResolvedValue(undefined);
const mockTabsGoForward = vi.fn().mockResolvedValue(undefined);
const mockTabsReload = vi.fn().mockResolvedValue(undefined);
const mockResize = vi.fn().mockResolvedValue(undefined);
const mockDestroy = vi.fn();

const mockHyperbeamInit = vi.fn().mockResolvedValue({
  tabs: {
    update: mockTabsUpdate,
    goBack: mockTabsGoBack,
    goForward: mockTabsGoForward,
    reload: mockTabsReload,
  },
  resize: mockResize,
  destroy: mockDestroy,
});

vi.mock('@hyperbeam/web', () => ({
  default: (...args: unknown[]) => mockHyperbeamInit(...args),
}));

const ALLOWED_ORIGIN = 'https://desktop.himanshugunwant.com';

function makeApiRequest(
  method: string,
  body?: Record<string, unknown>,
  options: { origin?: string | null; ip?: string; url?: string } = {},
): Request {
  const headers = new Headers();
  if (options.origin !== null) {
    headers.set('Origin', options.origin ?? ALLOWED_ORIGIN);
  }
  if (options.ip) {
    headers.set('CF-Connecting-IP', options.ip);
  }
  if (body) {
    headers.set('Content-Type', 'application/json');
  }
  return new Request(options.url ?? `${ALLOWED_ORIGIN}/api/hyperbeam`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
}

describe('Cloudflare Pages Function /api/hyperbeam guardrails', () => {
  const originalCaches = (globalThis as { caches?: unknown }).caches;

  beforeEach(() => {
    vi.restoreAllMocks();
    delete (globalThis as { caches?: unknown }).caches;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalCaches !== undefined) {
      (globalThis as { caches?: unknown }).caches = originalCaches;
    } else {
      delete (globalThis as { caches?: unknown }).caches;
    }
  });

  it('enforces strict Origin allowlist on POST and OPTIONS', async () => {
    const blockedPost = await onRequest({
      request: makeApiRequest('POST', { start_url: 'https://example.com' }, { origin: 'https://evil.example' }),
      env: { HYPERBEAM_API_KEY: 'hb_test_key' },
    });
    expect(blockedPost.status).toBe(403);
    expect(await blockedPost.json()).toEqual({ available: false, reason: 'forbidden_origin' });

    const missingOrigin = await onRequest({
      request: makeApiRequest('POST', { start_url: 'https://example.com' }, { origin: null }),
      env: { HYPERBEAM_API_KEY: 'hb_test_key' },
    });
    expect(missingOrigin.status).toBe(403);

    const previewPreflight = await onRequest({
      request: makeApiRequest('OPTIONS', undefined, { origin: 'https://abc123.desktop-dic.pages.dev' }),
      env: { HYPERBEAM_API_KEY: 'hb_test_key' },
    });
    expect(previewPreflight.status).toBe(204);
    expect(previewPreflight.headers.get('Access-Control-Allow-Origin')).toBe(
      'https://abc123.desktop-dic.pages.dev',
    );
  });

  it('returns 200 hyperbeam_unconfigured cleanly when HYPERBEAM_API_KEY is unset', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const res = await onRequest({
      request: makeApiRequest('POST', { start_url: 'https://github.com/himanshu-gunwant' }),
      env: {},
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      available: false,
      reason: 'hyperbeam_unconfigured',
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('blocks SSRF, local IPs, non-http schemes, and self-recursion Inception URLs', async () => {
    const blockedUrls = [
      'https://desktop.himanshugunwant.com',
      'http://localhost:4173',
      'http://127.0.0.1:8080',
      'http://192.168.1.1',
      'http://10.0.0.5',
      'http://172.16.0.10',
      'http://metadata.internal',
      'javascript:alert(1)',
    ];

    for (const url of blockedUrls) {
      const res = await onRequest({
        request: makeApiRequest('POST', { start_url: url }),
        env: { HYPERBEAM_API_KEY: 'hb_test_key' },
      });
      expect(res.status, `expected 400 for ${url}`).toBe(400);
      expect(await res.json()).toMatchObject({ available: false, reason: 'invalid_url' });
    }
  });

  it('enforces per-IP cooldown via Cloudflare cache', async () => {
    const store = new Map<string, Response>();
    (globalThis as { caches?: unknown }).caches = {
      default: {
        match: async (req: Request) => store.get(req.url),
        put: async (req: Request, res: Response) => {
          store.set(req.url, res);
        },
      },
    };

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ results: [] }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            session_id: 'hb-session-1234',
            embed_url: 'https://embed.hyperbeam.com/hb-session-1234',
            admin_token: 'secret_admin_token',
          }),
          { status: 200 },
        ),
      );

    const first = await onRequest({
      request: makeApiRequest('POST', { start_url: 'https://github.com/himanshu-gunwant' }, { ip: '203.0.113.10' }),
      env: { HYPERBEAM_API_KEY: 'hb_test_key' },
    });
    expect(first.status).toBe(200);
    const firstJson = (await first.json()) as Record<string, unknown>;
    expect(firstJson).toEqual({
      available: true,
      session_id: 'hb-session-1234',
      embed_url: 'https://embed.hyperbeam.com/hb-session-1234',
      expires_in_sec: 300,
    });
    expect(firstJson.admin_token).toBeUndefined();

    const second = await onRequest({
      request: makeApiRequest('POST', { start_url: 'https://example.com' }, { ip: '203.0.113.10' }),
      env: { HYPERBEAM_API_KEY: 'hb_test_key' },
    });
    expect(second.status).toBe(200);
    expect(await second.json()).toMatchObject({
      available: false,
      reason: 'rate_limited',
      retryAfterSec: 12,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('caps global concurrent VMs via HYPERBEAM_MAX_VMS and sends hardened timeout config', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ results: [{ id: 'vm-1' }] }), { status: 200 }),
      );

    // Default HYPERBEAM_MAX_VMS is 1 to match free-tier single-VM concurrency safely
    const atDefaultCap = await onRequest({
      request: makeApiRequest('POST', { start_url: 'https://example.com' }),
      env: { HYPERBEAM_API_KEY: 'hb_test_key' },
    });
    expect(atDefaultCap.status).toBe(200);
    expect(await atDefaultCap.json()).toMatchObject({
      available: false,
      reason: 'capacity_reached',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ results: [{ id: 'vm-1' }, { id: 'vm-2' }] }), { status: 200 }),
      );

    const atCap = await onRequest({
      request: makeApiRequest('POST', { start_url: 'https://example.com' }),
      env: { HYPERBEAM_API_KEY: 'hb_test_key', HYPERBEAM_MAX_VMS: '2' },
    });
    expect(atCap.status).toBe(200);
    expect(await atCap.json()).toMatchObject({
      available: false,
      reason: 'capacity_reached',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({ results: [{ id: 'vm-1' }] }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            session_id: 'hb-session-9999',
            embed_url: 'https://embed.hyperbeam.com/hb-session-9999',
          }),
          { status: 200 },
        ),
      );

    const allowed = await onRequest({
      request: makeApiRequest('POST', { start_url: 'https://github.com/himanshu-gunwant' }),
      env: { HYPERBEAM_API_KEY: 'hb_test_key', HYPERBEAM_MAX_VMS: '2' },
    });
    expect(allowed.status).toBe(200);
    expect(await allowed.json()).toMatchObject({
      available: true,
      session_id: 'hb-session-9999',
    });

    const createCall = fetchMock.mock.calls[3];
    expect(createCall[0]).toBe('https://engine.hyperbeam.com/v0/vm');
    const createPayload = JSON.parse(String((createCall[1] as RequestInit).body));
    expect(createPayload).toEqual({
      start_url: 'https://github.com/himanshu-gunwant',
      kiosk: true,
      dark: true,
      ublock: true,
      timeout: { offline: 20, inactive: 120, absolute: 300 },
    });
  });

  it('terminates sessions via DELETE and POST close beacon while validating session_id', async () => {
    const invalidRes = await onRequest({
      request: makeApiRequest('POST', { action: 'close', session_id: '../bad' }),
      env: { HYPERBEAM_API_KEY: 'hb_test_key' },
    });
    expect(invalidRes.status).toBe(400);

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(null, { status: 204 }));

    const closeRes = await onRequest({
      request: makeApiRequest('POST', { action: 'close', session_id: 'hb-session-1234' }),
      env: { HYPERBEAM_API_KEY: 'hb_test_key' },
    });
    expect(closeRes.status).toBe(200);
    expect(await closeRes.json()).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledWith(
      'https://engine.hyperbeam.com/v0/vm/hb-session-1234',
      expect.objectContaining({ method: 'DELETE' }),
    );
  });
});

describe('hyperbeamClient session reuse, cooldown, and teardown', () => {
  beforeEach(async () => {
    clearHyperbeamFallbackCooldown();
    await teardownHyperbeamSession();
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  afterEach(async () => {
    clearHyperbeamFallbackCooldown();
    await teardownHyperbeamSession();
    vi.restoreAllMocks();
  });

  it('caches unavailability cooldown and allows explicit forceRetry bypass', async () => {
    const slot = document.createElement('div');
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            available: false,
            reason: 'rate_limited',
            retryAfterSec: 12,
            message: 'Wait 12s before opening another VM.',
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            available: true,
            session_id: 'hb-retry-1234',
            embed_url: 'https://embed.hyperbeam.com/hb-retry-1234',
            expires_in_sec: 300,
          }),
          { status: 200 },
        ),
      );

    const first = await navigateHyperbeamSession(slot, 'https://github.com/himanshu-gunwant');
    expect(first).toEqual({
      ok: false,
      reason: 'rate_limited',
      message: 'Wait 12s before opening another VM.',
    });
    expect(isHyperbeamInCooldown()).toBe(true);

    // During cooldown, second call must NOT hit fetch again
    const cached = await navigateHyperbeamSession(slot, 'https://example.com');
    expect(cached.ok).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // forceRetry clears cooldown and connects
    const retried = await navigateHyperbeamSession(slot, 'https://example.com', true);
    expect(retried.ok).toBe(true);
    expect(retried.sessionId).toBe('hb-retry-1234');
    expect(isHyperbeamInCooldown()).toBe(false);
    expect(getHyperbeamActiveInfo().connected).toBe(true);
  });

  it('reuses a single VM across URL navigations and cleans up on teardown', async () => {
    const slot = document.createElement('div');
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          available: true,
          session_id: 'hb-reuse-5678',
          embed_url: 'https://embed.hyperbeam.com/hb-reuse-5678',
          expires_in_sec: 300,
        }),
        { status: 200 },
      ),
    );

    const first = await navigateHyperbeamSession(slot, 'https://github.com/himanshu-gunwant');
    expect(first.ok).toBe(true);
    expect(mockHyperbeamInit).toHaveBeenCalledTimes(1);
    expect(slot.querySelector('[data-testid="zen-hyperbeam-host"]')).not.toBeNull();

    const second = await navigateHyperbeamSession(slot, 'https://news.ycombinator.com');
    expect(second.ok).toBe(true);
    expect(mockTabsUpdate).toHaveBeenCalledWith({ url: 'https://news.ycombinator.com' });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    expect(await hyperbeamNavAction('back')).toBe(true);
    expect(mockTabsGoBack).toHaveBeenCalledTimes(1);
    expect(await hyperbeamNavAction('forward')).toBe(true);
    expect(mockTabsGoForward).toHaveBeenCalledTimes(1);
    expect(await hyperbeamNavAction('reload')).toBe(true);
    expect(mockTabsReload).toHaveBeenCalledTimes(1);

    await teardownHyperbeamSession();
    expect(mockDestroy).toHaveBeenCalledTimes(1);
    expect(getHyperbeamActiveInfo().connected).toBe(false);
  });

  it('closes orphaned VM session and cleans up host element if SDK initialization throws', async () => {
    const slot = document.createElement('div');
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            available: true,
            session_id: 'hb-orphan-4321',
            embed_url: 'https://embed.hyperbeam.com/hb-orphan-4321',
            expires_in_sec: 300,
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }));

    mockHyperbeamInit.mockRejectedValueOnce(
      new TypeError('Failed to fetch dynamically imported module: blob:test'),
    );

    const originalBeacon = navigator.sendBeacon;
    const beaconSpy = vi.fn().mockReturnValue(false);
    Object.defineProperty(navigator, 'sendBeacon', { value: beaconSpy, configurable: true });

    try {
      const res = await navigateHyperbeamSession(slot, 'https://youtube.com');
      expect(res.ok).toBe(false);
      expect(res.message).toContain('Failed to fetch dynamically imported module');
      expect(slot.querySelector('[data-testid="zen-hyperbeam-host"]')).toBeNull();
      expect(beaconSpy).toHaveBeenCalledTimes(1);
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/hyperbeam',
        expect.objectContaining({ method: 'DELETE' }),
      );
    } finally {
      Object.defineProperty(navigator, 'sendBeacon', { value: originalBeacon, configurable: true });
    }
  });
});
