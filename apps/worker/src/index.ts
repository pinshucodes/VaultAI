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

      const contentLengthHeader = Number(request.headers.get('content-length') ?? '0');
      if (Number.isFinite(contentLengthHeader) && contentLengthHeader > MAX_REPORT_BODY_BYTES) {
        return new Response(JSON.stringify({ ok: false, error: 'Payload too large' }), {
          status: 413,
          headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
        });
      }

      const rawBody = await request.text();
      const bodyBytes = new TextEncoder().encode(rawBody).byteLength;
      if (bodyBytes > MAX_REPORT_BODY_BYTES) {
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

      const details = typeof report?.details === 'string' ? report.details.trim().slice(0, 1800) : '';
      if (!details) {
        return new Response(JSON.stringify({ ok: false, error: 'Report details are required' }), {
          status: 400,
          headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
        });
      }

      // Per-IP KV rate limiting to prevent KV write abuse
      if (env.SELECTOR_KV) {
        try {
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

          const uniqueSuffix =
            typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
              ? crypto.randomUUID().slice(0, 8)
              : Math.random().toString(36).slice(2, 10);
          const key = `broken:${platform}:${Date.now()}:${uniqueSuffix}`;
          await env.SELECTOR_KV.put(
            key,
            JSON.stringify({
              platform,
              details,
              reportedAt: new Date().toISOString(),
            }),
            { expirationTtl: 60 * 60 * 24 * 30 },
          );
        } catch {
          return new Response(JSON.stringify({ ok: false, error: 'Storage quota temporarily unavailable' }), {
            status: 503,
            headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
          });
        }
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
