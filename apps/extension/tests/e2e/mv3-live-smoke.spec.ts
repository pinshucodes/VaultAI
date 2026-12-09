import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect, test } from '@playwright/test';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXT_BUILD_PATH = path.resolve(__dirname, '../../.output/chrome-mv3');

const PLATFORM_FIXTURES: Array<{
  platform: string;
  url: string;
  title: string;
  html: string;
}> = [
  {
    platform: 'chatgpt',
    url: 'https://chatgpt.com/c/test-chatgpt-1',
    title: 'ChatGPT Long Thread - ChatGPT',
    html: `<!doctype html><html><head><title>ChatGPT Long Thread - ChatGPT</title></head><body>
      <main>
        <div id="scroller" class="overflow-y-auto" style="height: 360px; overflow-y: auto;">
          <article data-message-author-role="user">
            <div class="whitespace-pre-wrap">How do we sign JWTs safely?</div>
          </article>
          <article data-message-author-role="assistant">
            <div class="markdown">
              <p>Use asymmetric EdDSA keys and inspect entropy:</p>
              <math display="block"><semantics><mrow><mi>E</mi><mo>=</mo><mi>m</mi><msup><mi>c</mi><mn>2</mn></msup></mrow><annotation encoding="application/x-tex">E = mc^2</annotation></semantics></math>
              <table><thead><tr><th>Algo</th><th>Key</th></tr></thead><tbody><tr><td>EdDSA</td><td>256-bit</td></tr></tbody></table>
              <pre><code class="language-ts">// src/auth.ts\nexport const signJwt = () => 'ok';</code></pre>
            </div>
          </article>
          <article data-message-author-role="user">
            <div class="whitespace-pre-wrap">Show a Python helper too.</div>
          </article>
          <article data-message-author-role="assistant">
            <div class="markdown">
              <p>Here is the Python verifier:</p>
              <pre><code class="language-python"># app/verify.py\ndef verify():\n    return True</code></pre>
              <div style="height: 900px;">Spacer for scrollable thread testing</div>
            </div>
          </article>
        </div>
      </main>
    </body></html>`,
  },
  {
    platform: 'claude',
    url: 'https://claude.ai/chat/test-claude-1',
    title: 'Claude Auth Review - Claude',
    html: `<!doctype html><html><head><title>Claude Auth Review - Claude</title></head><body>
      <main>
        <div data-testid="user-message">Review our Redis token blacklist.</div>
        <div class="font-claude-message">
          <div class="standard-markdown">
            <p>Track token families in Redis sets with TTL.</p>
            <pre><code class="language-ts">// redis-blacklist.ts\nexport const ttl = 604800;</code></pre>
          </div>
        </div>
        <textarea id="composer" placeholder="Reply to Claude..."></textarea>
      </main>
    </body></html>`,
  },
  {
    platform: 'gemini',
    url: 'https://gemini.google.com/app/test-gemini-1',
    title: 'Gemini Vector Search - Gemini',
    html: `<!doctype html><html><head><title>Gemini Vector Search - Gemini</title></head><body>
      <main>
        <user-query><div class="query-text">Tune pgvector HNSW parameters.</div></user-query>
        <model-response><message-content class="markdown"><p>Set m=16 and ef_construction=128.</p></message-content></model-response>
      </main>
    </body></html>`,
  },
  {
    platform: 'deepseek',
    url: 'https://chat.deepseek.com/chat/test-deepseek-1',
    title: 'DeepSeek Cauchy Proof - DeepSeek',
    html: `<!doctype html><html><head><title>DeepSeek Cauchy Proof - DeepSeek</title></head><body>
      <main>
        <div data-message-role="user"><div class="ds-message__content">Prove contour integral of 1/z is 2*pi*i.</div></div>
        <div data-message-role="assistant">
          <div class="ds-think-content">Parameterize unit circle z = e^(i*theta).</div>
          <div class="ds-message__content"><p>Therefore the integral equals 2*pi*i.</p></div>
        </div>
      </main>
    </body></html>`,
  },
  {
    platform: 'perplexity',
    url: 'https://www.perplexity.ai/search/test-perplexity-1',
    title: 'Perplexity KV Caching - Perplexity',
    html: `<!doctype html><html><head><title>Perplexity KV Caching - Perplexity</title></head><body>
      <main>
        <div data-testid="user-query">How does Cloudflare KV eventual consistency work?</div>
        <div data-testid="answer-content" class="prose"><p>KV writes propagate globally within 60 seconds.</p></div>
      </main>
    </body></html>`,
  },
  {
    platform: 'grok',
    url: 'https://grok.com/chat/test-grok-1',
    title: 'Grok Rust Concurrency - Grok',
    html: `<!doctype html><html><head><title>Grok Rust Concurrency - Grok</title></head><body>
      <main>
        <div data-testid="user-message"><div class="message-bubble">Compare Mutex vs RwLock in Tokio.</div></div>
        <div data-testid="grok-response"><div class="message-bubble"><p>Use std::sync::Mutex when critical sections do not await.</p></div></div>
      </main>
    </body></html>`,
  },
  {
    platform: 'notebooklm',
    url: 'https://notebooklm.google.com/notebook/test-notebook-1',
    title: 'NotebookLM Paper Notes - NotebookLM',
    html: `<!doctype html><html><head><title>NotebookLM Paper Notes - NotebookLM</title></head><body>
      <main>
        <div data-message-author="user"><div class="message-content">Summarize the key findings.</div></div>
        <div data-message-author="model"><div class="message-content"><p>Local-first storage removes cloud latency.</p></div></div>
      </main>
    </body></html>`,
  },
];

test('MV3 full extension E2E: 7-platform capture, slash {{vars}}, truncation scroll, Side Panel, selective filter, .docx/.zip/PDF & Settings', async () => {
  test.setTimeout(120_000);
  expect(
    fs.existsSync(path.join(EXT_BUILD_PATH, 'manifest.json')),
    `Built extension not found at ${EXT_BUILD_PATH}. Run pnpm build:ext first.`,
  ).toBe(true);

  const userDataDir = fs.mkdtempSync(path.join(EXT_BUILD_PATH, '..', 'pw-profile-'));
  const context = await chromium.launchPersistentContext(userDataDir, {
    channel: 'chromium',
    headless: true,
    acceptDownloads: true,
    args: [
      `--disable-extensions-except=${EXT_BUILD_PATH}`,
      `--load-extension=${EXT_BUILD_PATH}`,
    ],
  });

  const errors: string[] = [];
  const attachErrorListeners = (p: import('@playwright/test').Page) => {
    p.on('pageerror', (err) => errors.push(`pageerror(${p.url()}): ${err.message}`));
    p.on('console', (msg) => {
      if (msg.type() === 'error') {
        errors.push(`console.error(${p.url()}): ${msg.text()}`);
      }
    });
  };

  try {
    let [sw] = context.serviceWorkers();
    if (!sw) {
      sw = await context.waitForEvent('serviceworker', { timeout: 15_000 });
    }
    const extensionId = new URL(sw.url()).host;
    expect(extensionId).toBeTruthy();

    // Route all 7 AI platform URLs + mock Dodo activation + mock Worker selectors
    await context.route('https://**/*', async (route) => {
      const reqUrl = route.request().url();
      const fixture = PLATFORM_FIXTURES.find((f) => reqUrl.startsWith(f.url));
      if (fixture) {
        await route.fulfill({
          status: 200,
          contentType: 'text/html; charset=utf-8',
          body: fixture.html,
        });
        return;
      }
      if (reqUrl.includes('dodopayments.com/licenses/activate')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            id: 'lki_e2e_1',
            product: { product_id: 'pdt_lifetime_e2e', name: 'VaultAI Lifetime Pro' },
            metadata: { tier: 'lifetime' },
          }),
        });
        return;
      }
      if (reqUrl.includes('/v1/selectors')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ version: '2026.12.01-test', selectors: {} }),
        });
        return;
      }
      await route.abort();
    });

    // 1. Open Side Panel first and create a slash prompt with {{variables}}
    const sidepanel = await context.newPage();
    attachErrorListeners(sidepanel);
    await sidepanel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
    await expect(sidepanel.getByText('VaultAI')).toBeVisible();
    // On non-AI active tab, Capture button is disabled with clear copy and Pick ⌖ is hidden
    await expect(
      sidepanel.getByRole('button', { name: 'Open an AI Chat Tab to Capture' }),
    ).toBeDisabled();
    await expect(sidepanel.locator('button[title="Manual container fallback picker"]')).toHaveCount(0);

    await sidepanel.locator('button[title="Prompt Library"]').click();
    await sidepanel.getByPlaceholder('Title (e.g. Code Review)').fill('E2E Audit');
    await sidepanel.getByPlaceholder('shortcut (for /review)').fill('secaudit');
    await sidepanel
      .getByPlaceholder(/Prompt body with/)
      .fill('Audit {{file}} in {{language}} carefully.');
    await sidepanel.getByRole('button', { name: 'Save Prompt' }).click();
    await expect(sidepanel.getByText('/secaudit')).toBeVisible();
    await sidepanel.getByRole('button', { name: '← Back to vault' }).click();

    // 2. Capture all 7 platforms via Quick-Save Shadow DOM pill
    const page = await context.newPage();
    attachErrorListeners(page);

    for (const fixture of PLATFORM_FIXTURES) {
      await page.goto(fixture.url, { waitUntil: 'domcontentloaded' });
      const host = page.locator('#vaultai-quick-save-host');
      await expect(host).toBeAttached({ timeout: 10_000 });

      if (fixture.platform === 'chatgpt') {
        // Scroll down to trigger truncation warning on click
        await page.evaluate(() => {
          const scroller = document.getElementById('scroller');
          if (scroller) scroller.scrollTop = 300;
        });
        await page.evaluate(() => {
          const hostEl = document.getElementById('vaultai-quick-save-host');
          const btn = hostEl?.shadowRoot?.querySelector('button.save-btn') as HTMLButtonElement | null;
          btn?.click();
        });
        // Truncation banner with Full Scroll Capture must appear
        await page.waitForFunction(() => {
          const hostEl = document.getElementById('vaultai-quick-save-host');
          const warn = hostEl?.shadowRoot?.querySelector('.warn') as HTMLElement | null;
          return warn && warn.style.display !== 'none';
        });
        await page.evaluate(() => {
          const hostEl = document.getElementById('vaultai-quick-save-host');
          const fullBtn = hostEl?.shadowRoot?.querySelector('.warn button') as HTMLButtonElement | null;
          fullBtn?.click();
        });
        await page.waitForFunction(() => {
          const hostEl = document.getElementById('vaultai-quick-save-host');
          const btn = hostEl?.shadowRoot?.querySelector('button.save-btn');
          return btn?.textContent?.includes('Saved');
        });
      } else {
        await page.evaluate(() => {
          const hostEl = document.getElementById('vaultai-quick-save-host');
          const btn = hostEl?.shadowRoot?.querySelector('button.save-btn') as HTMLButtonElement | null;
          btn?.click();
        });
        await page.waitForFunction(() => {
          const hostEl = document.getElementById('vaultai-quick-save-host');
          const btn = hostEl?.shadowRoot?.querySelector('button.save-btn');
          return btn?.textContent?.includes('Saved');
        });
      }

      if (fixture.platform === 'claude') {
        // Test slash-palette {{variables}} inline mini-form insertion
        const composer = page.locator('#composer');
        await composer.click();
        await composer.fill('/sec');
        await page.waitForSelector('#vaultai-slash-palette-host', { timeout: 5_000 });
        await page.keyboard.press('Enter');
        await page.evaluate(() => {
          const paletteHost = document.getElementById('vaultai-slash-palette-host');
          const shadow = paletteHost?.shadowRoot;
          const fileInp = shadow?.querySelector('input[data-var="file"]') as HTMLInputElement | null;
          const langInp = shadow?.querySelector('input[data-var="language"]') as HTMLInputElement | null;
          if (fileInp) fileInp.value = 'auth.ts';
          if (langInp) langInp.value = 'TypeScript';
          const submit = shadow?.querySelector('button.var-submit') as HTMLButtonElement | null;
          submit?.click();
        });
        await expect(composer).toHaveValue('Audit auth.ts in TypeScript carefully.');
      }
    }

    // Verify dismiss/hide button removes Quick-Save pill cleanly
    await page.evaluate(() => {
      const hostEl = document.getElementById('vaultai-quick-save-host');
      const hideBtn = hostEl?.shadowRoot?.querySelector('button.hide-btn') as HTMLButtonElement | null;
      hideBtn?.click();
    });
    await expect(page.locator('#vaultai-quick-save-host')).toHaveCount(0);

    // 3. Verify Side Panel shows all 7 platforms, MiniSearch works, and selective filtering works
    await sidepanel.bringToFront();
    await sidepanel.reload();
    await expect(sidepanel.getByText('7 shown')).toBeVisible({ timeout: 10_000 });

    // Search MiniSearch for "DeepSeek" / "contour"
    const searchInput = sidepanel.getByPlaceholder(/Search or use platform:claude/);
    await searchInput.fill('contour');
    await expect(sidepanel.getByText('DeepSeek Cauchy Proof')).toBeVisible();
    await searchInput.fill('');
    await expect(sidepanel.getByText('7 shown')).toBeVisible();

    // Activate Pro License in SettingsModal & verify MCP export
    await sidepanel.locator('button[title="Settings, Import & License"]').click();
    await sidepanel
      .getByPlaceholder('Paste your Dodo Payments license key…')
      .fill('DODO-E2E-PRO-KEY');
    await sidepanel.getByRole('button', { name: 'Activate License' }).click();
    await expect(sidepanel.getByText('lifetime active')).toBeVisible();

    const mcpDownloadPromise = sidepanel.waitForEvent('download');
    await sidepanel
      .getByRole('button', { name: /Export All Vault for MCP/ })
      .click();
    const mcpDownload = await mcpDownloadPromise;
    expect(mcpDownload.suggestedFilename()).toBe('vaultai-mcp-export.json');

    await sidepanel.getByRole('button', { name: '← Back to vault' }).click();

    // Open ChatGPT Long Thread -> verify selective turn filtering across Export + Code tabs + .docx + .zip + KaTeX PrintView
    await sidepanel.getByText('ChatGPT Long Thread').click();
    await expect(sidepanel.getByText('Code (2)')).toBeVisible();

    // Uncheck the last assistant turn (which holds verify.py)
    const turnCheckboxes = sidepanel.locator('input[type="checkbox"]');
    const checkboxCount = await turnCheckboxes.count();
    await turnCheckboxes.nth(checkboxCount - 1).uncheck();
    await expect(sidepanel.getByText('Code (1)')).toBeVisible();

    // Verify .docx download works
    const docxDownloadPromise = sidepanel.waitForEvent('download');
    await sidepanel.getByRole('button', { name: '.docx' }).click();
    const docxDownload = await docxDownloadPromise;
    expect(docxDownload.suggestedFilename()).toMatch(/\.docx$/);

    // Verify Code tab shows auth.ts (inferred filename) and NOT verify.py, and ZIP downloads
    await sidepanel.getByRole('button', { name: /Code \(1\)/ }).click();
    await expect(sidepanel.getByText('auth.ts', { exact: true })).toBeVisible();
    await expect(sidepanel.getByText('verify.py')).toHaveCount(0);

    const zipDownloadPromise = sidepanel.waitForEvent('download');
    await sidepanel.getByRole('button', { name: /Download All 1 Files as ZIP/ }).click();
    const zipDownload = await zipDownloadPromise;
    expect(zipDownload.suggestedFilename()).toMatch(/\.zip$/);

    // Verify Styled KaTeX PDF tab opens and renders KaTeX math + table with zero errors
    await sidepanel.getByRole('button', { name: 'Export' }).click();
    const printPagePromise = context.waitForEvent('page');
    await sidepanel.getByRole('button', { name: 'Styled PDF' }).click();
    const printPage = await printPagePromise;
    attachErrorListeners(printPage);
    await printPage.waitForLoadState('domcontentloaded');
    await expect(printPage.locator('.katex').first()).toBeVisible({ timeout: 10_000 });
    await expect(printPage.locator('table').first()).toBeVisible();

    expect(errors).toEqual([]);
  } finally {
    await context.close();
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
});

test('MV3 live Dec 2026 ChatGPT (<pre>-less code blocks) & Claude ([data-transcript-row]) E2E', async () => {
  test.setTimeout(90_000);
  expect(
    fs.existsSync(path.join(EXT_BUILD_PATH, 'manifest.json')),
    `Built extension not found at ${EXT_BUILD_PATH}. Run pnpm build:ext first.`,
  ).toBe(true);

  const selectorPayload = JSON.parse(
    fs.readFileSync(path.resolve(__dirname, '../../../worker/selector-map-v1.json'), 'utf-8'),
  ) as unknown;

  const userDataDir = fs.mkdtempSync(path.join(EXT_BUILD_PATH, '..', 'pw-profile-dec2026-'));
  const context = await chromium.launchPersistentContext(userDataDir, {
    channel: 'chromium',
    headless: true,
    acceptDownloads: true,
    args: [
      `--disable-extensions-except=${EXT_BUILD_PATH}`,
      `--load-extension=${EXT_BUILD_PATH}`,
    ],
  });

  const errors: string[] = [];
  const attachErrorListeners = (p: import('@playwright/test').Page) => {
    p.on('pageerror', (err) => errors.push(`pageerror(${p.url()}): ${err.message}`));
    p.on('console', (msg) => {
      if (msg.type() === 'error') {
        errors.push(`console.error(${p.url()}): ${msg.text()}`);
      }
    });
  };

  try {
    let [sw] = context.serviceWorkers();
    if (!sw) {
      sw = await context.waitForEvent('serviceworker', { timeout: 15_000 });
    }
    const extensionId = new URL(sw.url()).host;

    const dec2026ChatGptHtml = `<!doctype html><html><head><title>ChatGPT</title></head><body>
      <header><div class="text-conversation-title truncate">Dec 2026 Pre-less ChatGPT</div></header>
      <main>
        <div id="chatgpt-scroller" data-rail-chat-transcript="true" style="height: 360px; overflow-y: auto;">
          <div data-virtualized-turn="true" data-turn-key="dec-u1" data-content-search-turn-key="cs-u1">
            <div class="group/user-message" data-chatgpt-search-unit-key="u1:user" data-user-message-bubble="true">
              <div class="text-size-chat whitespace-pre-wrap">Review <span data-markdown-copy="inline-code"><code>token.ts</code></span> please.</div>
            </div>
          </div>
          <div data-virtualized-turn="true" data-turn-key="dec-a1" data-content-search-turn-key="cs-a1">
            <div data-chatgpt-assistant-response="true" data-final-response="true" data-chatgpt-search-unit-key="a1:assistant">
              <div data-response-body="true">
                <div data-markdown-text-style="assistant-message">
                  <h1>Do Not Hijack Title</h1>
                  <p>Updated <span data-markdown-copy="inline-code">verifyToken</span>:</p>
                  <div data-code-block="true" data-markdown-copy="code-block">
                    <div data-markdown-copy="exclude">
                      <div class="min-w-0 truncate flex-1">typescript</div>
                      <div data-code-block-controls="true"><button>Copy</button></div>
                    </div>
                    <div data-code-block-source="true">
                      <code data-language="typescript">// src/token.ts\nexport const verifyToken = () => true;</code>
                    </div>
                  </div>
                  <div style="height: 900px;">Spacer for scrollable transcript</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </body></html>`;

    const dec2026ClaudeHtml = `<!doctype html><html><head><title>Claude</title></head><body>
      <header>
        <div role="toolbar" aria-label="Page tools">
          <button data-cds="Button" data-action="name" aria-label="Dec 2026 Claude Session, rename session">
            <span dir="auto">Dec 2026 Claude Session</span>
          </button>
        </div>
      </header>
      <main>
        <div role="feed" aria-label="Chat messages">
          <article role="article" data-transcript-row="true" data-perf-row="human" data-turn-key="cl-u1">
            <div data-cds="UserMessage"><p>Show Go healthcheck handler.</p></div>
          </article>
          <article role="article" data-transcript-row="true" data-perf-row="assistant" data-turn-key="cl-a1">
            <div data-cds="AssistantMessage" data-testid="assistant-message">
              <div data-cds="Prose" class="prose">
                <div class="standard-markdown" data-alluvium="true">
                  <p>Here is the Go handler:</p>
                  <div role="group" aria-label="go code">
                    <div data-chrome=""><span>go</span><button>Copy</button></div>
                    <pre class="code-block__code"><span data-copy-unwrap=""><code class="language-go" data-highlight="final">// cmd/health.go\nfunc Health() string { return "ok" }</code></span></pre>
                  </div>
                  <div role="group" aria-label="python code">
                    <div data-chrome=""><span>helper.py</span><button>Copy</button></div>
                    <div class="code-block__code"><code>def ping(): return "pong"</code></div>
                  </div>
                </div>
              </div>
            </div>
          </article>
        </div>
      </main>
    </body></html>`;

    await context.route('https://**/*', async (route) => {
      const reqUrl = route.request().url();
      if (reqUrl.startsWith('https://chatgpt.com/c/dec-2026-test')) {
        await route.fulfill({
          status: 200,
          contentType: 'text/html; charset=utf-8',
          body: dec2026ChatGptHtml,
        });
        return;
      }
      if (reqUrl.startsWith('https://claude.ai/chat/dec-2026-test')) {
        await route.fulfill({
          status: 200,
          contentType: 'text/html; charset=utf-8',
          body: dec2026ClaudeHtml,
        });
        return;
      }
      if (reqUrl.includes('/v1/selectors')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(selectorPayload),
        });
        return;
      }
      await route.abort();
    });

    const page = await context.newPage();
    attachErrorListeners(page);

    // 1. ChatGPT Dec 2026 capture (with scroll truncation check)
    await page.goto('https://chatgpt.com/c/dec-2026-test', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#vaultai-quick-save-host')).toBeAttached({ timeout: 10_000 });
    await page.evaluate(() => {
      const scroller = document.getElementById('chatgpt-scroller');
      if (scroller) scroller.scrollTop = 250;
    });
    await page.evaluate(() => {
      const btn = document
        .getElementById('vaultai-quick-save-host')
        ?.shadowRoot?.querySelector('button.save-btn') as HTMLButtonElement | null;
      btn?.click();
    });
    await page.waitForFunction(() => {
      const warn = document
        .getElementById('vaultai-quick-save-host')
        ?.shadowRoot?.querySelector('.warn') as HTMLElement | null;
      return warn && warn.style.display !== 'none';
    });
    await page.evaluate(() => {
      const fullBtn = document
        .getElementById('vaultai-quick-save-host')
        ?.shadowRoot?.querySelector('.warn button') as HTMLButtonElement | null;
      fullBtn?.click();
    });
    await page.waitForFunction(() => {
      const btn = document
        .getElementById('vaultai-quick-save-host')
        ?.shadowRoot?.querySelector('button.save-btn');
      return btn?.textContent?.includes('Saved');
    });

    // 2. Claude Dec 2026 capture
    await page.goto('https://claude.ai/chat/dec-2026-test', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#vaultai-quick-save-host')).toBeAttached({ timeout: 10_000 });
    await page.evaluate(() => {
      const btn = document
        .getElementById('vaultai-quick-save-host')
        ?.shadowRoot?.querySelector('button.save-btn') as HTMLButtonElement | null;
      btn?.click();
    });
    await page.waitForFunction(() => {
      const btn = document
        .getElementById('vaultai-quick-save-host')
        ?.shadowRoot?.querySelector('button.save-btn');
      return btn?.textContent?.includes('Saved');
    });

    // 3. Verify both threads in Side Panel + inferred filenames in Code tabs
    const sidepanel = await context.newPage();
    attachErrorListeners(sidepanel);
    await sidepanel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
    await expect(sidepanel.getByText('Dec 2026 Pre-less ChatGPT')).toBeVisible({ timeout: 10_000 });
    await expect(sidepanel.getByText('Dec 2026 Claude Session')).toBeVisible({ timeout: 10_000 });

    await sidepanel.getByText('Dec 2026 Pre-less ChatGPT').click();
    await expect(sidepanel.getByText('Code (1)')).toBeVisible();
    await expect(sidepanel.getByText('verifyToken', { exact: false }).first()).toBeVisible();
    await sidepanel.getByRole('button', { name: /Code \(1\)/ }).click();
    await expect(sidepanel.getByText('token.ts', { exact: true })).toBeVisible();

    await sidepanel.getByRole('button', { name: '← Back' }).click();
    await sidepanel.getByText('Dec 2026 Claude Session').click();
    await expect(sidepanel.getByText('Code (2)')).toBeVisible();
    await sidepanel.getByRole('button', { name: /Code \(2\)/ }).click();
    await expect(sidepanel.getByText('health.go', { exact: true })).toBeVisible();
    await expect(sidepanel.getByText('helper.py', { exact: true })).toBeVisible();

    expect(errors).toEqual([]);
  } finally {
    await context.close();
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
});

test('MV3 Side Panel virtualization scrolls cleanly through 1,200 conversations (0%, 50%, 100%) and back from detail', async () => {
  test.setTimeout(90_000);
  expect(
    fs.existsSync(path.join(EXT_BUILD_PATH, 'manifest.json')),
    `Built extension not found at ${EXT_BUILD_PATH}. Run pnpm build:ext first.`,
  ).toBe(true);

  const userDataDir = fs.mkdtempSync(path.join(EXT_BUILD_PATH, '..', 'pw-profile-virt-'));
  const context = await chromium.launchPersistentContext(userDataDir, {
    channel: 'chromium',
    headless: true,
    args: [
      `--disable-extensions-except=${EXT_BUILD_PATH}`,
      `--load-extension=${EXT_BUILD_PATH}`,
    ],
  });

  const errors: string[] = [];
  try {
    let [sw] = context.serviceWorkers();
    if (!sw) {
      sw = await context.waitForEvent('serviceworker', { timeout: 15_000 });
    }
    const extensionId = new URL(sw.url()).host;

    const sidepanel = await context.newPage();
    sidepanel.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    sidepanel.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
    });
    await sidepanel.setViewportSize({ width: 400, height: 700 });
    await sidepanel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
    await expect(sidepanel.getByText('VaultAI')).toBeVisible();

    await sidepanel.evaluate(async () => {
      const req = indexedDB.open('vaultai_local_db');
      const idb = await new Promise<IDBDatabase>((resolve, reject) => {
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const tx = idb.transaction('conversations', 'readwrite');
      const store = tx.objectStore('conversations');
      for (let i = 0; i < 1200; i += 1) {
        const iso = new Date(Date.UTC(2026, 11, 8, 0, 0, i)).toISOString();
        store.put({
          id: `virt-${i}`,
          platform: 'chatgpt',
          externalId: `virt-ext-${i}`,
          url: `https://chatgpt.com/c/virt-${i}`,
          title: `Virt Chat ${String(i).padStart(4, '0')}`,
          model: null,
          folderId: null,
          tags: ['alpha', 'beta'],
          pinned: false,
          createdAt: iso,
          updatedAt: iso,
          hasCode: false,
          messages: [
            {
              id: `virt-m-${i}`,
              role: 'user',
              contentMarkdown: `Message ${i}`,
              codeBlocks: [],
              timestamp: iso,
            },
          ],
        });
      }
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      idb.close();
    });

    await sidepanel.reload();
    await expect(sidepanel.getByText('1200 shown')).toBeVisible({ timeout: 10_000 });
    await expect(sidepanel.getByText('Virt Chat 1199')).toBeVisible();

    // Verify <main> is the scroll container and window does not scroll
    const checkViewportItems = async (fraction: number) => {
      await sidepanel.evaluate((frac) => {
        const main = document.querySelector('main')!;
        main.scrollTop = Math.floor((main.scrollHeight - main.clientHeight) * frac);
        main.dispatchEvent(new Event('scroll'));
      }, fraction);
      await sidepanel.waitForTimeout(100);
      return sidepanel.evaluate(() => {
        const main = document.querySelector('main')!;
        const mainRect = main.getBoundingClientRect();
        const lis = Array.from(document.querySelectorAll('ul li'));
        const visible = lis.filter((el) => {
          const r = el.getBoundingClientRect();
          return r.bottom > mainRect.top && r.top < mainRect.bottom;
        });
        return {
          mainScrollable: main.scrollHeight > main.clientHeight,
          mainScrollTop: main.scrollTop,
          mountedCount: lis.length,
          visibleCount: visible.length,
          titles: visible.map((el) => el.textContent?.slice(0, 14) ?? ''),
        };
      });
    };

    const mid = await checkViewportItems(0.5);
    expect(mid.mainScrollable).toBe(true);
    expect(mid.mainScrollTop).toBeGreaterThan(10_000);
    expect(mid.mountedCount).toBeLessThan(80);
    expect(mid.visibleCount).toBeGreaterThan(3);

    const bottom = await checkViewportItems(1.0);
    expect(bottom.visibleCount).toBeGreaterThan(3);
    await expect(sidepanel.getByText('Virt Chat 0000')).toBeVisible();

    // Open item near bottom and click Back -> scroll resets cleanly so top items are visible
    await sidepanel.getByText('Virt Chat 0000').click();
    await expect(sidepanel.getByRole('button', { name: '← Back to vault' })).toBeVisible();
    await sidepanel.getByRole('button', { name: '← Back to vault' }).click();
    await expect(sidepanel.getByText('Virt Chat 1199')).toBeVisible();

    expect(errors).toEqual([]);
  } finally {
    await context.close();
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
});
