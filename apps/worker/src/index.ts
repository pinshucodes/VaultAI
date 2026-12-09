interface Env {
  ENVIRONMENT?: string;
  ALLOWED_ORIGINS?: string;
  SELECTOR_KV?: KVNamespace;
  REPORT_RATE_LIMITER?: RateLimit;
}

const ALLOWED_PLATFORMS = new Set([
  'chatgpt',
  'claude',
  'gemini',
  'deepseek',
  'perplexity',
  'grok',
  'notebooklm',
  'other',
]);

const ALLOWED_REPORT_CATEGORIES = new Set(['broken-platform', 'license-support']);

const MAX_REPORT_BODY_BYTES = 2048;
const MAX_ISOLATE_REPORTS_PER_HOUR = 10;
const ISOLATE_RATE_MAP_MAX_ENTRIES = 1024;
const isolateHourlyRateMap = new Map<string, { count: number; bucket: number }>();

const PRODUCTION_REPORT_ORIGINS = new Set(['https://vaultai.itsstoic.online']);

const DEFAULT_SELECTOR_PAYLOAD = {
  version: '2026.12.07-3',
  selectors: {
    chatgpt: {
      turnContainer: [
        '[data-virtualized-turn]',
        '[data-turn-key]',
        '[data-content-search-turn-key]',
        'article[data-testid^="conversation-turn"]',
        '[data-message-author-role]',
      ],
      userTurn: [
        '[data-chatgpt-search-unit-key$=":user"]',
        '[data-content-search-unit-key$=":user"]',
        '[data-user-message-bubble="true"]',
        '.group\\/user-message',
        '[data-message-author-role="user"]',
      ],
      assistantTurn: [
        '[data-chatgpt-assistant-response]',
        '[data-final-response]',
        '[data-chatgpt-search-unit-key$=":assistant"]',
        '[data-response-body]',
        '[data-markdown-text-style="assistant-message"]',
        '[data-message-author-role="assistant"]',
      ],
      messageBody: [
        '[data-response-body]',
        '[data-markdown-text-style="assistant-message"]',
        '[data-user-message-bubble="true"] .text-size-chat.whitespace-pre-wrap',
        '[data-user-message-bubble="true"]',
        '.markdown',
      ],
      title: [
        'header div.text-conversation-title.truncate',
        'div.text-conversation-title.truncate',
        'nav a[aria-current="page"]',
      ],
    },
    claude: {
      turnContainer: [
        'article[role="article"][data-transcript-row="true"]',
        '[data-transcript-row="true"]',
        '[data-cds="UserMessage"]',
        '[data-cds="AssistantMessage"]',
        'article[data-perf-row="human"]',
        'article[data-perf-row="assistant"]',
        '[data-perf-row="human"]',
        '[data-perf-row="assistant"]',
        '[data-test-render-count]',
      ],
      userTurn: [
        '[data-cds="UserMessage"]',
        'article[data-perf-row="human"]',
        '[data-perf-row="human"]',
        '[data-testid="user-message"]',
      ],
      assistantTurn: [
        '[data-cds="AssistantMessage"]',
        'article[data-perf-row="assistant"]',
        '[data-perf-row="assistant"]',
        '[data-testid="assistant-message"]',
        '[data-cds="Prose"].prose',
        'div.standard-markdown[data-alluvium="true"]',
        '.font-claude-message',
        '[data-testid="chat-message-content"]',
      ],
      messageBody: [
        'div.standard-markdown[data-alluvium="true"]',
        '[data-cds="Prose"].prose',
        '[data-cds="AssistantMessage"]',
        '[data-cds="UserMessage"]',
        '.standard-markdown',
      ],
      title: [
        '[role="toolbar"][aria-label="Page tools"] button[data-cds="Button"][data-action="name"][aria-label$=", rename session"] > span[dir="auto"]',
        '[data-testid="chat-title-button"]',
      ],
    },
    gemini: {
      userTurn: ['user-query', '[data-test-id="user-query"]'],
      assistantTurn: ['model-response', '[data-test-id="model-response"]'],
    },
    deepseek: {
      userTurn: ['[data-message-role="user"]', '.ds-message--user'],
      assistantTurn: ['[data-message-role="assistant"]', '.ds-message--assistant'],
    },
    perplexity: {
      userTurn: ['[data-testid="user-query"]', 'h1[data-testid="query-title"]'],
      assistantTurn: ['[data-testid="answer-content"]', '.prose'],
    },
    grok: {
      userTurn: ['[data-testid="user-message"]'],
      assistantTurn: ['[data-testid="grok-response"]'],
    },
    notebooklm: {
      userTurn: ['[data-message-author="user"]', '.user-message'],
      assistantTurn: ['[data-message-author="model"]', '[data-message-author="assistant"]', '.model-message'],
    },
  },
};

const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};

const SELECTORS_CORS_HEADERS = {
  ...SECURITY_HEADERS,
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept',
};

function isAllowedReportOrigin(origin: string, env: Env): boolean {
  if (PRODUCTION_REPORT_ORIGINS.has(origin)) return true;

  if (env.ALLOWED_ORIGINS) {
    const extra = env.ALLOWED_ORIGINS.split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (extra.includes(origin)) return true;
  }

  // Allow localhost / 127.0.0.1 in non-production environments only
  if (env.ENVIRONMENT !== 'production') {
    if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/i.test(origin)) {
      return true;
    }
  }

  return false;
}

function buildReportCorsHeaders(request: Request, env: Env): {
  allowed: boolean;
  headers: Record<string, string>;
} {
  const origin = request.headers.get('Origin');
  if (origin) {
    if (!isAllowedReportOrigin(origin, env)) {
      return {
        allowed: false,
        headers: {
          ...SECURITY_HEADERS,
          Vary: 'Origin',
        },
      };
    }
    return {
      allowed: true,
      headers: {
        ...SECURITY_HEADERS,
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Accept',
        Vary: 'Origin',
      },
    };
  }

  return {
    allowed: true,
    headers: {
      ...SECURITY_HEADERS,
      'Access-Control-Allow-Origin': 'https://vaultai.itsstoic.online',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Accept',
      Vary: 'Origin',
    },
  };
}

function checkIsolateRateLimit(clientIp: string): boolean {
  const bucket = Math.floor(Date.now() / 3_600_000);
  if (isolateHourlyRateMap.size >= ISOLATE_RATE_MAP_MAX_ENTRIES) {
    for (const [key, entry] of isolateHourlyRateMap) {
      if (entry.bucket !== bucket) {
        isolateHourlyRateMap.delete(key);
      }
      if (isolateHourlyRateMap.size < ISOLATE_RATE_MAP_MAX_ENTRIES) break;
    }
    if (isolateHourlyRateMap.size >= ISOLATE_RATE_MAP_MAX_ENTRIES) {
      isolateHourlyRateMap.clear();
    }
  }

  const current = isolateHourlyRateMap.get(clientIp);
  if (!current || current.bucket !== bucket) {
    isolateHourlyRateMap.set(clientIp, { count: 1, bucket });
    return true;
  }
  if (current.count >= MAX_ISOLATE_REPORTS_PER_HOUR) {
    return false;
  }
  current.count += 1;
  return true;
}

async function readUtf8BodyBounded(
  request: Request,
  maxBytes: number,
): Promise<{ ok: true; text: string } | { ok: false; error: string }> {
  const contentLengthHeader = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(contentLengthHeader) && contentLengthHeader > maxBytes) {
    return { ok: false, error: 'Payload too large' };
  }

  if (!request.body) {
    return { ok: true, text: '' };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return { ok: false, error: 'Payload too large' };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, error: 'Failed to read request body' };
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, text: new TextDecoder().decode(merged) };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      if (url.pathname === '/v1/report-broken') {
        const cors = buildReportCorsHeaders(request, env);
        return new Response(null, {
          status: cors.allowed ? 204 : 403,
          headers: cors.headers,
        });
      }
      return new Response(null, { status: 204, headers: SELECTORS_CORS_HEADERS });
    }

    if (url.pathname === '/v1/selectors') {
      if (request.method !== 'GET') {
        return new Response(JSON.stringify({ ok: false, error: 'Method Not Allowed' }), {
          status: 405,
          headers: { ...SELECTORS_CORS_HEADERS, 'Content-Type': 'application/json', Allow: 'GET, OPTIONS' },
        });
      }

      let fromKv: string | null = null;
      try {
        const candidate = (await env.SELECTOR_KV?.get('selector-map-v1', 'text')) ?? null;
        if (candidate) {
          const parsed = JSON.parse(candidate) as { version?: unknown; selectors?: unknown };
          if (parsed && typeof parsed.version === 'string' && parsed.selectors && typeof parsed.selectors === 'object') {
            fromKv = candidate;
          }
        }
      } catch {
        fromKv = null;
      }
      const body = fromKv ?? JSON.stringify(DEFAULT_SELECTOR_PAYLOAD);
      return new Response(body, {
        status: 200,
        headers: {
          ...SELECTORS_CORS_HEADERS,
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=3600',
        },
      });
    }

    if (url.pathname === '/v1/report-broken') {
      const cors = buildReportCorsHeaders(request, env);
      if (!cors.allowed) {
        return new Response(JSON.stringify({ ok: false, error: 'Origin not allowed' }), {
          status: 403,
          headers: { ...cors.headers, 'Content-Type': 'application/json' },
        });
      }

      if (request.method !== 'POST') {
        return new Response(JSON.stringify({ ok: false, error: 'Method Not Allowed' }), {
          status: 405,
          headers: { ...cors.headers, 'Content-Type': 'application/json', Allow: 'POST, OPTIONS' },
        });
      }

      const bodyResult = await readUtf8BodyBounded(request, MAX_REPORT_BODY_BYTES);
      if (!bodyResult.ok) {
        return new Response(JSON.stringify({ ok: false, error: bodyResult.error }), {
          status: bodyResult.error === 'Payload too large' ? 413 : 400,
          headers: { ...cors.headers, 'Content-Type': 'application/json' },
        });
      }

      let report: {
        category?: string;
        platform?: string;
        details?: string;
        email?: string;
        orderId?: string;
      } | null = null;
      try {
        report = JSON.parse(bodyResult.text) as {
          category?: string;
          platform?: string;
          details?: string;
          email?: string;
          orderId?: string;
        };
      } catch {
        return new Response(JSON.stringify({ ok: false, error: 'Invalid JSON' }), {
          status: 400,
          headers: { ...cors.headers, 'Content-Type': 'application/json' },
        });
      }

      if (
        report?.category !== undefined &&
        (typeof report.category !== 'string' || !ALLOWED_REPORT_CATEGORIES.has(report.category))
      ) {
        return new Response(JSON.stringify({ ok: false, error: 'Invalid report category' }), {
          status: 400,
          headers: { ...cors.headers, 'Content-Type': 'application/json' },
        });
      }

      const category =
        typeof report?.category === 'string' && ALLOWED_REPORT_CATEGORIES.has(report.category)
          ? report.category
          : 'broken-platform';

      const platform = String(report?.platform ?? (category === 'license-support' ? 'other' : '')).toLowerCase();
      if (!ALLOWED_PLATFORMS.has(platform)) {
        return new Response(JSON.stringify({ ok: false, error: 'Invalid platform' }), {
          status: 400,
          headers: { ...cors.headers, 'Content-Type': 'application/json' },
        });
      }

      const email = typeof report?.email === 'string' ? report.email.trim().slice(0, 160) : '';
      if (category === 'license-support' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return new Response(
          JSON.stringify({ ok: false, error: 'A valid reply email address is required for support inquiries' }),
          {
            status: 400,
            headers: { ...cors.headers, 'Content-Type': 'application/json' },
          },
        );
      }

      const orderId = typeof report?.orderId === 'string' ? report.orderId.trim().slice(0, 80) : '';
      const details = typeof report?.details === 'string' ? report.details.trim().slice(0, 1500) : '';
      if (!details) {
        return new Response(JSON.stringify({ ok: false, error: 'Report details are required' }), {
          status: 400,
          headers: { ...cors.headers, 'Content-Type': 'application/json' },
        });
      }

      const rawIp =
        request.headers.get('CF-Connecting-IP') ??
        request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
        request.headers.get('x-real-ip')?.trim() ??
        'unknown';
      const clientIp = rawIp.replace(/[^a-zA-Z0-9_.:-]/g, '').slice(0, 64) || 'unknown';

      // Rate limit via Cloudflare Workers Rate Limiting API first (zero KV writes)
      if (env.REPORT_RATE_LIMITER) {
        try {
          const outcome = await env.REPORT_RATE_LIMITER.limit({ key: clientIp });
          if (!outcome.success) {
            return new Response(JSON.stringify({ ok: false, error: 'Rate limit exceeded' }), {
              status: 429,
              headers: { ...cors.headers, 'Content-Type': 'application/json', 'Retry-After': '60' },
            });
          }
        } catch (err) {
          console.warn(
            JSON.stringify({
              level: 'warn',
              event: 'rate_limiter_error',
              message: err instanceof Error ? err.message : String(err),
            }),
          );
        }
      }

      // Secondary per-isolate cap to protect KV daily write quota even when edge limiter is absent
      if (!checkIsolateRateLimit(clientIp)) {
        return new Response(JSON.stringify({ ok: false, error: 'Rate limit exceeded' }), {
          status: 429,
          headers: { ...cors.headers, 'Content-Type': 'application/json', 'Retry-After': '3600' },
        });
      }

      if (!env.SELECTOR_KV) {
        console.error(
          JSON.stringify({
            level: 'error',
            event: 'report_storage_unbound',
            category,
            platform,
          }),
        );
        return new Response(
          JSON.stringify({
            ok: false,
            error: 'Report storage is temporarily unavailable. Please email support directly.',
          }),
          {
            status: 503,
            headers: { ...cors.headers, 'Content-Type': 'application/json' },
          },
        );
      }

      try {
        const uniqueSuffix = crypto.randomUUID().slice(0, 8);
        const keyPrefix = category === 'license-support' ? 'support' : `broken:${platform}`;
        const key = `${keyPrefix}:${Date.now()}:${uniqueSuffix}`;
        await env.SELECTOR_KV.put(
          key,
          JSON.stringify({
            category,
            platform,
            ...(email ? { email } : {}),
            ...(orderId ? { orderId } : {}),
            details,
            reportedAt: new Date().toISOString(),
          }),
          { expirationTtl: 60 * 60 * 24 * 30 },
        );
      } catch (err) {
        console.error(
          JSON.stringify({
            level: 'error',
            event: 'report_kv_write_failed',
            message: err instanceof Error ? err.message : String(err),
          }),
        );
        return new Response(JSON.stringify({ ok: false, error: 'Storage quota temporarily unavailable' }), {
          status: 503,
          headers: { ...cors.headers, 'Content-Type': 'application/json' },
        });
      }

      return new Response(JSON.stringify({ ok: true }), {
        status: 202,
        headers: { ...cors.headers, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ error: 'Not Found' }), {
      status: 404,
      headers: { ...SELECTORS_CORS_HEADERS, 'Content-Type': 'application/json' },
    });
  },
};
