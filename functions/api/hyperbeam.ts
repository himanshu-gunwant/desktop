interface Env {
  HYPERBEAM_API_KEY?: string;
  HYPERBEAM_MAX_VMS?: string;
  ALLOWED_ORIGIN?: string;
}

interface CfRequestContext {
  request: Request;
  env: Env;
  waitUntil?: (promise: Promise<unknown>) => void;
}

const DEFAULT_START_URL = 'https://himanshugunwant.com';
const SESSION_TIMEOUTS = {
  offline: 20,
  inactive: 120,
  absolute: 300,
};
const IP_COOLDOWN_SEC = 12;
const DEFAULT_MAX_VMS = 1;

function isAllowedOrigin(origin: string | null, env: Env): boolean {
  if (!origin) return false;
  if (env.ALLOWED_ORIGIN && origin === env.ALLOWED_ORIGIN) return true;
  if (origin === 'https://desktop.himanshugunwant.com') return true;
  if (/^https:\/\/([a-z0-9-]+\.)?desktop(-[a-z0-9]+)?\.pages\.dev$/i.test(origin)) {
    return true;
  }
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) {
    return true;
  }
  return false;
}

function buildCorsHeaders(origin: string | null, env: Env): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  };
  if (origin && isAllowedOrigin(origin, env)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Methods'] = 'POST, DELETE, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type';
    headers['Access-Control-Max-Age'] = '600';
  }
  return headers;
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  origin: string | null,
  env: Env,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: buildCorsHeaders(origin, env),
  });
}

function isPrivateOrBlockedHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (
    h === 'desktop.himanshugunwant.com' ||
    h === 'localhost' ||
    h === '0.0.0.0' ||
    h === '[::1]' ||
    h === '::1' ||
    h.endsWith('.local') ||
    h.endsWith('.internal')
  ) {
    return true;
  }
  if (/^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h)) {
    return true;
  }
  const m172 = h.match(/^172\.(\d+)\./);
  if (m172) {
    const second = Number(m172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

function validateStartUrl(raw: unknown): { ok: true; url: string } | { ok: false; error: string } {
  const value = typeof raw === 'string' && raw.trim() ? raw.trim() : DEFAULT_START_URL;
  if (value.length > 2048) {
    return { ok: false, error: 'URL too long' };
  }
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return { ok: false, error: 'Invalid target URL' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'Unsupported URL scheme' };
  }
  if (isPrivateOrBlockedHost(parsed.hostname)) {
    return { ok: false, error: 'Blocked target host' };
  }
  return { ok: true, url: parsed.toString() };
}

function isValidSessionId(raw: unknown): raw is string {
  return typeof raw === 'string' && /^[a-z0-9-]{8,64}$/i.test(raw);
}

async function enforceIpCooldown(request: Request): Promise<boolean> {
  try {
    const cfCaches = caches as unknown as { default?: Cache };
    const cache = cfCaches?.default;
    if (!cache) return true;

    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    const key = new Request(`https://rate-limit.internal/hyperbeam/${encodeURIComponent(ip)}`);
    const existing = await cache.match(key);
    if (existing) {
      return false;
    }
    await cache.put(
      key,
      new Response('1', {
        headers: { 'Cache-Control': `public, max-age=${IP_COOLDOWN_SEC}` },
      }),
    );
    return true;
  } catch {
    return true;
  }
}

async function closeHyperbeamSession(apiKey: string, sessionId: string): Promise<void> {
  await fetch(`https://engine.hyperbeam.com/v0/vm/${encodeURIComponent(sessionId)}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
  });
}

export async function onRequest(context: CfRequestContext): Promise<Response> {
  const { request, env } = context;
  const origin = request.headers.get('Origin');

  if (request.method === 'OPTIONS') {
    if (!isAllowedOrigin(origin, env)) {
      return new Response(null, { status: 403 });
    }
    return new Response(null, {
      status: 204,
      headers: buildCorsHeaders(origin, env),
    });
  }

  if (!isAllowedOrigin(origin, env)) {
    return jsonResponse({ available: false, reason: 'forbidden_origin' }, 403, origin, env);
  }

  const apiKey = env.HYPERBEAM_API_KEY?.trim();
  if (!apiKey) {
    return jsonResponse(
      {
        available: false,
        reason: 'hyperbeam_unconfigured',
        message: 'HYPERBEAM_API_KEY is not configured in Cloudflare Pages environment variables.',
      },
      200,
      origin,
      env,
    );
  }

  if (request.method === 'DELETE') {
    const reqUrl = new URL(request.url);
    let sessionId: unknown = reqUrl.searchParams.get('session_id');
    if (!sessionId) {
      try {
        const body = (await request.json()) as { session_id?: unknown };
        sessionId = body?.session_id;
      } catch {
        // ignore missing body
      }
    }
    if (!isValidSessionId(sessionId)) {
      return jsonResponse({ ok: false, error: 'Invalid session_id' }, 400, origin, env);
    }
    await closeHyperbeamSession(apiKey, sessionId).catch(() => {});
    return jsonResponse({ ok: true }, 200, origin, env);
  }

  if (request.method !== 'POST') {
    return jsonResponse({ available: false, reason: 'method_not_allowed' }, 405, origin, env);
  }

  let body: { action?: unknown; start_url?: unknown; session_id?: unknown } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    body = {};
  }

  // Allow sendBeacon teardown via POST action: 'close'
  if (body.action === 'close') {
    if (!isValidSessionId(body.session_id)) {
      return jsonResponse({ ok: false, error: 'Invalid session_id' }, 400, origin, env);
    }
    const closeTask = closeHyperbeamSession(apiKey, body.session_id).catch(() => {});
    if (context.waitUntil) {
      context.waitUntil(closeTask);
    } else {
      await closeTask;
    }
    return jsonResponse({ ok: true }, 200, origin, env);
  }

  const targetCheck = validateStartUrl(body.start_url);
  if (!targetCheck.ok) {
    return jsonResponse(
      { available: false, reason: 'invalid_url', message: targetCheck.error },
      400,
      origin,
      env,
    );
  }

  // Guardrail 1: per-IP spawn cooldown
  const cooldownOk = await enforceIpCooldown(request);
  if (!cooldownOk) {
    return jsonResponse(
      {
        available: false,
        reason: 'rate_limited',
        retryAfterSec: IP_COOLDOWN_SEC,
        message: 'Please wait a few seconds before starting another cloud browser session.',
      },
      200,
      origin,
      env,
    );
  }

  // Guardrail 2: global active VM concurrency cap to preserve free tier minutes
  const maxVmsRaw = Number.parseInt(env.HYPERBEAM_MAX_VMS || '', 10);
  const maxVms = Number.isFinite(maxVmsRaw) ? Math.min(10, Math.max(1, maxVmsRaw)) : DEFAULT_MAX_VMS;
  try {
    const listRes = await fetch('https://engine.hyperbeam.com/v0/vm', {
      method: 'GET',
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (listRes.ok) {
      const listJson = (await listRes.json()) as { results?: Array<{ id?: string }> };
      if (Array.isArray(listJson.results) && listJson.results.length >= maxVms) {
        return jsonResponse(
          {
            available: false,
            reason: 'capacity_reached',
            message: `Max concurrent cloud sessions (${maxVms}) active; using local fallback.`,
          },
          200,
          origin,
          env,
        );
      }
    }
  } catch {
    // Proceed to VM spawn if list check temporarily fails
  }

  // Guardrail 3: tight session timeouts & uBlock Origin + kiosk mode
  try {
    const createRes = await fetch('https://engine.hyperbeam.com/v0/vm', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        start_url: targetCheck.url,
        kiosk: true,
        dark: true,
        ublock: true,
        timeout: SESSION_TIMEOUTS,
      }),
    });

    if (!createRes.ok) {
      const errText = await createRes.text().catch(() => '');
      const isLimit = createRes.status === 429 || /quota|limit|payment|concurrent/i.test(errText);
      const reason = isLimit ? 'capacity_reached' : 'upstream_error';
      return jsonResponse(
        {
          available: false,
          reason,
          message: isLimit
            ? 'Hyperbeam concurrency or rate limit reached right now; falling back locally.'
            : `Hyperbeam returned HTTP ${createRes.status}; falling back locally.`,
        },
        200,
        origin,
        env,
      );
    }

    const created = (await createRes.json()) as {
      session_id?: string;
      embed_url?: string;
    };

    if (!created.session_id || !created.embed_url) {
      return jsonResponse(
        { available: false, reason: 'invalid_upstream_response' },
        200,
        origin,
        env,
      );
    }

    return jsonResponse(
      {
        available: true,
        session_id: created.session_id,
        embed_url: created.embed_url,
        expires_in_sec: SESSION_TIMEOUTS.absolute,
      },
      200,
      origin,
      env,
    );
  } catch {
    return jsonResponse(
      { available: false, reason: 'network_error', message: 'Could not reach Hyperbeam API.' },
      200,
      origin,
      env,
    );
  }
}
