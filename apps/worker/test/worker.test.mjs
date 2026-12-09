import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../src/index.ts';

function mockKv() {
  const store = new Map();
  const puts = [];
  const gets = [];
  return {
    store,
    puts,
    gets,
    binding: {
      async get(key) {
        gets.push(key);
        return store.get(key) ?? null;
      },
      async put(key, value) {
        puts.push({ key, value });
        store.set(key, value);
      },
    },
  };
}

test('GET /v1/selectors returns 200 JSON with wildcard CORS for extension consumption', async () => {
  const res = await worker.fetch(
    new Request('https://vaultai.itsstoic.online/v1/selectors'),
    { ENVIRONMENT: 'production' },
  );
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), '*');
  const data = await res.json();
  assert.equal(typeof data.version, 'string');
  assert.ok(data.selectors && data.selectors.chatgpt);
});

test('POST & OPTIONS /v1/report-broken restrict CORS to allowed origin and reject unknown Origin with 403', async () => {
  const badPreflight = await worker.fetch(
    new Request('https://vaultai.itsstoic.online/v1/report-broken', {
      method: 'OPTIONS',
      headers: { Origin: 'https://evil.example' },
    }),
    { ENVIRONMENT: 'production' },
  );
  assert.equal(badPreflight.status, 403);
  assert.equal(badPreflight.headers.get('Access-Control-Allow-Origin'), null);

  const badPost = await worker.fetch(
    new Request('https://vaultai.itsstoic.online/v1/report-broken', {
      method: 'POST',
      headers: {
        Origin: 'https://evil.example',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ platform: 'chatgpt', details: 'broken' }),
    }),
    { ENVIRONMENT: 'production' },
  );
  assert.equal(badPost.status, 403);

  // Localhost is rejected in production, allowed in non-production
  const prodLocalhost = await worker.fetch(
    new Request('https://vaultai.itsstoic.online/v1/report-broken', {
      method: 'OPTIONS',
      headers: { Origin: 'http://localhost:3000' },
    }),
    { ENVIRONMENT: 'production' },
  );
  assert.equal(prodLocalhost.status, 403);

  const devLocalhost = await worker.fetch(
    new Request('https://vaultai.itsstoic.online/v1/report-broken', {
      method: 'OPTIONS',
      headers: { Origin: 'http://localhost:3000' },
    }),
    { ENVIRONMENT: 'staging' },
  );
  assert.equal(devLocalhost.status, 204);
  assert.equal(devLocalhost.headers.get('Access-Control-Allow-Origin'), 'http://localhost:3000');
});

test('POST /v1/report-broken returns 503 (never 202) when SELECTOR_KV is unbound', async () => {
  const res = await worker.fetch(
    new Request('https://vaultai.itsstoic.online/v1/report-broken', {
      method: 'POST',
      headers: {
        Origin: 'https://vaultai.itsstoic.online',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ platform: 'claude', details: 'Capture selector failing' }),
    }),
    { ENVIRONMENT: 'production' },
  );
  assert.equal(res.status, 503);
  assert.equal(
    res.headers.get('Access-Control-Allow-Origin'),
    'https://vaultai.itsstoic.online',
  );
  const body = await res.json();
  assert.equal(body.ok, false);
});

test('POST /v1/report-broken enforces REPORT_RATE_LIMITER before touching KV and handles license-support inquiries', async () => {
  const kv = mockKv();

  const throttled = await worker.fetch(
    new Request('https://vaultai.itsstoic.online/v1/report-broken', {
      method: 'POST',
      headers: {
        Origin: 'https://vaultai.itsstoic.online',
        'Content-Type': 'application/json',
        'CF-Connecting-IP': '203.0.113.10',
      },
      body: JSON.stringify({
        category: 'license-support',
        email: 'customer@example.com',
        orderId: 'ord_123',
        details: 'Reset slot request',
      }),
    }),
    {
      ENVIRONMENT: 'production',
      SELECTOR_KV: kv.binding,
      REPORT_RATE_LIMITER: {
        async limit() {
          return { success: false };
        },
      },
    },
  );
  assert.equal(throttled.status, 429);
  assert.equal(kv.puts.length, 0);
  assert.equal(kv.gets.length, 0);

  // Invalid email in license-support mode returns 400 without KV write
  const missingEmail = await worker.fetch(
    new Request('https://vaultai.itsstoic.online/v1/report-broken', {
      method: 'POST',
      headers: {
        Origin: 'https://vaultai.itsstoic.online',
        'Content-Type': 'application/json',
        'CF-Connecting-IP': '203.0.113.11',
      },
      body: JSON.stringify({
        category: 'license-support',
        email: 'not-an-email',
        details: 'Help with license',
      }),
    }),
    {
      ENVIRONMENT: 'production',
      SELECTOR_KV: kv.binding,
      REPORT_RATE_LIMITER: {
        async limit() {
          return { success: true };
        },
      },
    },
  );
  assert.equal(missingEmail.status, 400);
  assert.equal(kv.puts.length, 0);

  // Valid support inquiry stores 1 KV entry (`support:...`) cleanly with zero rate-limit KV writes
  const accepted = await worker.fetch(
    new Request('https://vaultai.itsstoic.online/v1/report-broken', {
      method: 'POST',
      headers: {
        Origin: 'https://vaultai.itsstoic.online',
        'Content-Type': 'application/json',
        'CF-Connecting-IP': '203.0.113.12',
      },
      body: JSON.stringify({
        category: 'license-support',
        email: 'buyer@example.com',
        orderId: 'ord_999',
        details: 'Need browser slot reset',
      }),
    }),
    {
      ENVIRONMENT: 'production',
      SELECTOR_KV: kv.binding,
      REPORT_RATE_LIMITER: {
        async limit() {
          return { success: true };
        },
      },
    },
  );
  assert.equal(accepted.status, 202);
  assert.equal(kv.puts.length, 1);
  assert.match(kv.puts[0].key, /^support:/);
  const stored = JSON.parse(kv.puts[0].value);
  assert.equal(stored.email, 'buyer@example.com');
  assert.equal(stored.orderId, 'ord_999');

  const badCategory = await worker.fetch(
    new Request('https://vaultai.itsstoic.online/v1/report-broken', {
      method: 'POST',
      headers: {
        Origin: 'https://vaultai.itsstoic.online',
        'Content-Type': 'application/json',
        'CF-Connecting-IP': '203.0.113.13',
      },
      body: JSON.stringify({
        category: 'bogus-category',
        platform: 'chatgpt',
        details: 'Should be rejected',
      }),
    }),
    {
      ENVIRONMENT: 'production',
      SELECTOR_KV: kv.binding,
    },
  );
  assert.equal(badCategory.status, 400);
});

test('Vercel rewrite proxied requests preserve CORS and rate-limiting compatibility', async () => {
  const kv = mockKv();
  let seenKey = '';

  // Extension GET /v1/selectors via Vercel rewrite to workers.dev origin
  const selectorsRes = await worker.fetch(
    new Request('https://vaultai-worker-prod.contact-priyanshushekhar.workers.dev/v1/selectors', {
      method: 'GET',
      headers: {
        Origin: 'chrome-extension://abcdefghijklmnop',
        'X-Forwarded-Host': 'vaultai.itsstoic.online',
        Accept: 'application/json',
      },
    }),
    { ENVIRONMENT: 'production', SELECTOR_KV: kv.binding },
  );
  assert.equal(selectorsRes.status, 200);
  assert.equal(selectorsRes.headers.get('Access-Control-Allow-Origin'), '*');

  // Same-origin OPTIONS + POST /v1/report-broken proxied from https://vaultai.itsstoic.online
  const proxiedPreflight = await worker.fetch(
    new Request('https://vaultai-worker-prod.contact-priyanshushekhar.workers.dev/v1/report-broken', {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://vaultai.itsstoic.online',
        'X-Forwarded-Host': 'vaultai.itsstoic.online',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'Content-Type, Accept',
      },
    }),
    { ENVIRONMENT: 'production' },
  );
  assert.equal(proxiedPreflight.status, 204);
  assert.equal(
    proxiedPreflight.headers.get('Access-Control-Allow-Origin'),
    'https://vaultai.itsstoic.online',
  );
  assert.match(proxiedPreflight.headers.get('Access-Control-Allow-Headers') ?? '', /Accept/i);

  // Same-origin POST /v1/report-broken proxied from https://vaultai.itsstoic.online
  const proxiedPost = await worker.fetch(
    new Request('https://vaultai-worker-prod.contact-priyanshushekhar.workers.dev/v1/report-broken', {
      method: 'POST',
      headers: {
        Origin: 'https://vaultai.itsstoic.online',
        'X-Forwarded-Host': 'vaultai.itsstoic.online',
        'X-Forwarded-For': '198.51.100.42, 76.76.21.21',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        platform: 'chatgpt',
        details: 'Proxied report through Vercel rewrite',
      }),
    }),
    {
      ENVIRONMENT: 'production',
      SELECTOR_KV: kv.binding,
      REPORT_RATE_LIMITER: {
        async limit({ key }) {
          seenKey = key;
          return { success: true };
        },
      },
    },
  );
  assert.equal(proxiedPost.status, 202);
  assert.equal(
    proxiedPost.headers.get('Access-Control-Allow-Origin'),
    'https://vaultai.itsstoic.online',
  );
  assert.equal(seenKey, '198.51.100.42');
  assert.equal(kv.puts.length, 1);
  assert.match(kv.puts[0].key, /^broken:chatgpt:/);
});
