interface Env {
  ENVIRONMENT?: string;
  SELECTOR_KV?: KVNamespace;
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

const MAX_REPORT_BODY_BYTES = 2048;
const MAX_REPORTS_PER_HOUR = 5;

const DEFAULT_SELECTOR_PAYLOAD = {
  version: '2026.11.21-2',
  selectors: {
    chatgpt: {
      turnContainer: [
        'article[data-testid^="conversation-turn"]',
        '[data-message-author-role]',
      ],
      userTurn: ['[data-message-author-role="user"]'],
      assistantTurn: ['[data-message-author-role="assistant"]'],
    },
    claude: {
      userTurn: ['[data-testid="user-message"]'],
      assistantTurn: [
        '.font-claude-message',
        '[data-testid="chat-message-content"]',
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
      userTurn: ['[data-testid="user-query"]', 'h1'],
      assistantTurn: ['[data-testid="answer-content"]', '.prose'],
    },
    grok: {
      userTurn: ['[data-testid="user-message"]'],
      assistantTurn: ['[data-testid="grok-response"]', '.message-bubble'],
    },
  },
};

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Content-Security-Policy': "default-src 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);

    if (url.pathname === '/v1/selectors') {
      if (request.method !== 'GET') {
        return new Response(JSON.stringify({ ok: false, error: 'Method Not Allowed' }), {
          status: 405,
          headers: { ...CORS_HEADERS, 'Content-Type': 'application/json', Allow: 'GET, OPTIONS' },
        });
      }

      let fromKv: string | null = null;
      try {
        fromKv = (await env.SELECTOR_KV?.get('selector-map-v1', 'text')) ?? null;
      } catch {
        fromKv = null;
      }
      const body = fromKv ?? JSON.stringify(DEFAULT_SELECTOR_PAYLOAD);
      return new Response(body, {
        status: 200,
        headers: {
          ...CORS_HEADERS,
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=3600',
        },
      });
    }

    if (url.pathname === '/v1/report-broken') {
      if (request.method !== 'POST') {
        return new Response(JSON.stringify({ ok: false, error: 'Method Not Allowed' }), {
          status: 405,
          headers: { ...CORS_HEADERS, 'Content-Type': 'application/json', Allow: 'POST, OPTIONS' },
        });
      }

      const rawBody = await request.text();
      if (rawBody.length > MAX_REPORT_BODY_BYTES) {
        return new Response(JSON.stringify({ ok: false, error: 'Payload too large' }), {
          status: 413,
          headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
        });
      }

      let report: { platform?: string; details?: string } | null = null;
      try {
        report = JSON.parse(rawBody) as { platform?: string; details?: string };
      } catch {
        return new Response(JSON.stringify({ ok: false, error: 'Invalid JSON' }), {
          status: 400,
          headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
        });
      }

      const platform = String(report?.platform ?? '').toLowerCase();
      if (!ALLOWED_PLATFORMS.has(platform)) {
        return new Response(JSON.stringify({ ok: false, error: 'Invalid platform' }), {
          status: 400,
          headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
        });
      }

      // Per-IP KV rate limiting to prevent KV write abuse
      if (env.SELECTOR_KV) {
        const rawIp =
          request.headers.get('CF-Connecting-IP') ??
          request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
          'unknown';
        const clientIp = rawIp.replace(/[^a-zA-Z0-9_.:-]/g, '').slice(0, 64) || 'unknown';
        const rateKey = `rl:${clientIp}:${Math.floor(Date.now() / 3_600_000)}`;
        const count = Number((await env.SELECTOR_KV.get(rateKey)) ?? '0');
        if (count >= MAX_REPORTS_PER_HOUR) {
          return new Response(JSON.stringify({ ok: false, error: 'Rate limit exceeded' }), {
            status: 429,
            headers: { ...CORS_HEADERS, 'Content-Type': 'application/json', 'Retry-After': '3600' },
          });
        }
        await env.SELECTOR_KV.put(rateKey, String(count + 1), {
          expirationTtl: 3600,
        });

        const key = `broken:${platform}:${Date.now()}`;
        await env.SELECTOR_KV.put(
          key,
          JSON.stringify({
            platform,
            details: String(report?.details ?? '').trim().slice(0, 500),
            reportedAt: new Date().toISOString(),
          }),
          { expirationTtl: 60 * 60 * 24 * 30 },
        );
      }

      return new Response(JSON.stringify({ ok: true }), {
        status: 202,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ error: 'Not Found' }), {
      status: 404,
      headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
    });
  },
};
