import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chatgptAdapter } from '@/core/adapters/chatgpt';
import { claudeAdapter } from '@/core/adapters/claude';
import { deepseekAdapter } from '@/core/adapters/deepseek';
import { detectCodeLanguage } from '@/core/adapters/dom-utils';
import { geminiAdapter } from '@/core/adapters/gemini';
import { grokAdapter } from '@/core/adapters/grok';
import { suggestTitleAndTags } from '@/core/ai/byok';
import { diffMarkdownLines } from '@/core/diff/compare';
import { buildArtifactsZipBlob } from '@/core/exporters/code-extractor';
import { exportToRichHtml } from '@/core/exporters/formats';
import { buildObsidianUri } from '@/core/exporters/obsidian';
import { importOfficialExport } from '@/core/importers/official-export';
import { buildNotionBlocks, pushConversationToNotion } from '@/core/integrations/notion';
import {
  DEFAULT_LICENSE_STATE,
  activateLicenseKey,
  getCachedLicenseState,
  saveLicenseState,
  validateCachedLicense,
} from '@/core/licensing/dodo';
import { getEntitlements } from '@/core/licensing/entitlements';
import { detectSupportedPlatform } from '@/core/messaging/protocol';
import { deletePrompt, listPrompts, savePrompt } from '@/core/prompts/library';
import { ConversationSchema, type Conversation } from '@/core/schema/conversation';
import { VaultSearchEngine } from '@/core/search/indexer';
import { redactSecretsAndPii } from '@/core/security/redactor';
import {
  VaultDatabase,
  toggleMessageBookmark,
  upsertConversation,
} from '@/core/storage/db';
import { extractManualExternalId } from '@/core/content/manual-picker';
import { initSlashCommandPalette } from '@/core/content/slash-palette';
import { renderMarkdownWithKatex } from '@/entrypoints/print/PrintView';
import JSZip from 'jszip';

describe('Pre-Launch Adversarial Audit Regression Tests', () => {
  let testDb: VaultDatabase;

  beforeEach(() => {
    testDb = new VaultDatabase(`vaultai_audit_${Math.random().toString(36).slice(2)}`);
  });

  afterEach(async () => {
    await testDb.delete();
  });

  it('rejects lookalike/spoofed domains and non-HTTPS URLs in detectSupportedPlatform', () => {
    expect(detectSupportedPlatform('https://chatgpt.com/c/123')).toBe('chatgpt');
    expect(detectSupportedPlatform('https://chatgpt.com.evil.example/c/123')).toBeNull();
    expect(detectSupportedPlatform('https://evilclaude.ai/chat/123')).toBeNull();
    expect(detectSupportedPlatform('http://chatgpt.com/c/123')).toBeNull();
    expect(detectSupportedPlatform('not-a-url')).toBeNull();
  });

  it('preserves Golden Answer bookmarked message flags across thread re-capture', async () => {
    const now = new Date().toISOString();
    const first = await upsertConversation(
      {
        platform: 'gemini',
        externalId: 'bm_preserve_1',
        url: 'https://gemini.google.com/app/bm_preserve_1',
        title: 'Bookmark Preservation',
        model: 'Gemini 2.5 Pro',
        hasCode: false,
        messages: [
          { id: 'gemini_msg_1', role: 'user', contentMarkdown: 'Q1', timestamp: now, codeBlocks: [] },
          { id: 'gemini_msg_2', role: 'assistant', contentMarkdown: 'Golden answer text', timestamp: now, codeBlocks: [] },
        ],
      },
      testDb,
    );

    await toggleMessageBookmark(first.conversation.id, 'gemini_msg_2', testDb);

    const second = await upsertConversation(
      {
        platform: 'gemini',
        externalId: 'bm_preserve_1',
        url: 'https://gemini.google.com/app/bm_preserve_1',
        title: 'Bookmark Preservation',
        model: 'Gemini 2.5 Pro',
        hasCode: false,
        messages: [
          { id: 'gemini_msg_1', role: 'user', contentMarkdown: 'Q1', timestamp: now, codeBlocks: [] },
          { id: 'new_id_2', role: 'assistant', contentMarkdown: 'Golden answer text', timestamp: now, codeBlocks: [] },
          { id: 'gemini_msg_3', role: 'user', contentMarkdown: 'Q2', timestamp: now, codeBlocks: [] },
        ],
      },
      testDb,
    );

    expect(second.conversation.messages[1]?.bookmarked).toBe(true);
    expect(second.conversation.messages[2]?.bookmarked).toBeUndefined();
  });

  it('handles Dodo real /licenses/activate schema, clean errors, and immediate 4xx revocation', async () => {
    const storageMap: Record<string, unknown> = {};
    const origChrome = (globalThis as { chrome?: unknown }).chrome;
    (globalThis as { chrome: unknown }).chrome = {
      storage: {
        local: {
          get: async (k: string) => ({ [k]: storageMap[k] }),
          set: async (obj: Record<string, unknown>) => Object.assign(storageMap, obj),
        },
      },
    };

    try {
      const lifetimeFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 201,
        json: async () => ({
          id: 'lki_real_123',
          license_key_id: 'lic_123',
          product: {
            product_id: 'pdt_0NtRIkadCwei859m8PC0X',
            name: 'VaultAI Lifetime Pro (Early Bird)',
          },
        }),
      }) as unknown as typeof fetch;

      const activated = await activateLicenseKey('DODO-LIVE-KEY', lifetimeFetch);
      expect(activated.tier).toBe('lifetime');
      expect(activated.instanceId).toBe('lki_real_123');

      // 404 returns human-friendly message, not raw JSON
      const notFoundFetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        text: async () => JSON.stringify({ code: 'NOT_FOUND', message: 'Not found' }),
      }) as unknown as typeof fetch;
      await expect(activateLicenseKey('BAD-KEY', notFoundFetch)).rejects.toThrow(
        /License key not found/i,
      );

      // 403/401 on validate revokes immediately (does NOT stay pro for 7 days)
      await saveLicenseState(activated);
      const revokedFetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 403,
        json: async () => ({ valid: false }),
      }) as unknown as typeof fetch;
      const afterRevoke = await validateCachedLicense(revokedFetch);
      expect(afterRevoke).toEqual(DEFAULT_LICENSE_STATE);
      expect((await getCachedLicenseState()).tier).toBe('free');

      // Network failure preserves 7-day offline grace
      await saveLicenseState(activated);
      const offlineFetch = vi.fn().mockRejectedValue(new Error('Network down')) as unknown as typeof fetch;
      const offlineState = await validateCachedLicense(offlineFetch);
      expect(offlineState.tier).toBe('lifetime');
    } finally {
      (globalThis as { chrome?: unknown }).chrome = origChrome;
    }
  });

  it('encodes spaces as %20 (not +) in Obsidian URIs', () => {
    const conv: Conversation = {
      id: 'c_obs',
      platform: 'claude',
      externalId: 'obs1',
      url: 'https://claude.ai/chat/obs1',
      title: 'Hello World Note',
      model: null,
      folderId: null,
      tags: [],
      pinned: false,
      createdAt: '2026-11-21T10:00:00.000Z',
      updatedAt: '2026-11-21T10:00:00.000Z',
      hasCode: false,
      messages: [
        {
          id: 'm1',
          role: 'assistant',
          contentMarkdown: 'Two words here',
          timestamp: '2026-11-21T10:00:00.000Z',
          codeBlocks: [],
        },
      ],
    };

    const { uri } = buildObsidianUri(conv, { vaultName: 'My Vault' });
    expect(uri).toContain('vault=My%20Vault');
    expect(uri).toContain('Two%20words%20here');
    expect(uri).not.toContain('My+Vault');
  });

  it('PrintView renders lists, single-newline headings/lists, Reasoning bold quotes, safe links, and avoids currency math false positives', () => {
    const md = [
      '### Checklist',
      '- First **bold** item',
      '- Second `code` item',
      'Steps:',
      '1. Step one',
      '2. Step two',
      '',
      '> **Reasoning**',
      '> Analyze constraints',
      '',
      'Price is $9/mo or $19/yr and math is $x^2 + 1$.',
      '',
      '[Safe](https://vaultai.itsstoic.online) and [Bad](javascript:alert(1))',
    ].join('\n');

    const html = renderMarkdownWithKatex(md);
    expect(html).toContain('<h3>Checklist</h3>');
    expect(html).toContain('<ul><li>First <strong>bold</strong> item</li><li>Second <code>code</code> item</li></ul>');
    expect(html).toContain('<p>Steps:</p>');
    expect(html).toContain('<ol><li>Step one</li><li>Step two</li></ol>');
    expect(html).toContain('<blockquote><strong>Reasoning</strong><br/>Analyze constraints</blockquote>');
    expect(html).toContain('$9/mo or $19/yr');
    expect(html).toContain('class="katex"');
    expect(html).toContain('<a href="https://vaultai.itsstoic.online/"');
    expect(html).not.toContain('href="javascript:');
  });

  it('imports VaultAI native JSON exports and throws on unrecognized JSON payloads', async () => {
    const engine = new VaultSearchEngine(testDb);
    const vaultJson = JSON.stringify({
      id: 'conv_exported_1',
      platform: 'deepseek',
      externalId: 'ds_native_1',
      url: 'https://chat.deepseek.com/chat/ds_native_1',
      title: 'Exported Native Thread',
      model: 'DeepSeek-R1',
      messages: [
        {
          id: 'm1',
          role: 'user',
          contentMarkdown: 'Test native import',
          timestamp: '2026-11-21T10:00:00.000Z',
          codeBlocks: [],
        },
      ],
    });

    const res = await importOfficialExport(vaultJson, testDb, engine);
    expect(res.imported).toBe(1);

    await expect(
      importOfficialExport(JSON.stringify({ unrelated: true }), testDb, engine),
    ).rejects.toThrow(/No valid ChatGPT, Claude, or VaultAI conversations/i);
  });

  it('Notion push falls back to minimal title schema when user DB lacks custom columns', async () => {
    const conv: Conversation = {
      id: 'c_not',
      platform: 'chatgpt',
      externalId: 'n1',
      url: 'https://chatgpt.com/c/n1',
      title: 'Minimal DB Fallback',
      model: null,
      folderId: null,
      tags: ['dev'],
      pinned: false,
      createdAt: '2026-11-21T10:00:00.000Z',
      updatedAt: '2026-11-21T10:00:00.000Z',
      hasCode: false,
      messages: [
        {
          id: 'm1',
          role: 'user',
          contentMarkdown: 'Hello Notion',
          timestamp: '2026-11-21T10:00:00.000Z',
          codeBlocks: [],
        },
      ],
    };

    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 400,
        text: async () => JSON.stringify({ message: 'Platform is not a property that exists.' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ id: 'pg_fallback', url: 'https://notion.so/pg_fallback' }),
      }) as unknown as typeof fetch;

    const result = await pushConversationToNotion(
      conv,
      { token: 'secret_abc', databaseId: 'db_123' },
      mockFetch,
    );
    expect(result.pageId).toBe('pg_fallback');
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('ChatGPT adapter ignores H1 inside messages, skips nav/sidebar chrome, and deduplicates turn IDs', () => {
    const html = `
      <html>
        <head><title>Real Chat Title - ChatGPT</title></head>
        <body>
          <nav><article data-message-author-role="assistant"><p>Sidebar noise</p></article></nav>
          <main>
            <article data-message-author-role="user"><svg id="clip0"></svg><div class="whitespace-pre-wrap">First prompt</div></article>
            <article data-message-author-role="assistant"><div class="markdown"><h1>Assistant H1 Heading</h1><svg id="clip0"></svg><p>Answer text</p></div></article>
          </main>
        </body>
      </html>
    `;
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const captured = chatgptAdapter.capture(doc, 'https://chatgpt.com/c/real-title-test');
    expect(captured.title).toBe('Real Chat Title');
    expect(captured.messages).toHaveLength(2);
    expect(new Set(captured.messages.map((m) => m.id)).size).toBe(2);

    const grokDoc = new DOMParser().parseFromString(
      '<html><head><title>Grok Route - Grok</title></head><body><div data-testid="user-message">Hi</div><div data-testid="grok-response"><div class="message-bubble">Hello</div></div></body></html>',
      'text/html',
    );
    const grokCaptured = grokAdapter.capture(grokDoc, 'https://grok.com/c/grok-c-route-1');
    expect(grokCaptured.externalId).toBe('grok-c-route-1');
  });

  it('Prompt library deduplicates shortcuts and supports deletePrompt', async () => {
    const storageMap: Record<string, unknown> = {};
    const origChrome = (globalThis as { chrome?: unknown }).chrome;
    (globalThis as { chrome: unknown }).chrome = {
      storage: {
        local: {
          get: async (k: string) => ({ [k]: storageMap[k] }),
          set: async (obj: Record<string, unknown>) => Object.assign(storageMap, obj),
        },
      },
    };
    try {
      const p1 = await savePrompt({ title: 'Review v1', shortcut: '/review', body: 'Check code v1' });
      const p2 = await savePrompt({ title: 'Review v2', shortcut: 'review', body: 'Check code v2' });
      const list1 = await listPrompts();
      expect(list1).toHaveLength(1);
      expect(list1[0]?.id).toBe(p2.id);
      expect(list1[0]?.shortcut).toBe('review');
      expect(p1.id).not.toBe(p2.id);

      await deletePrompt(p2.id);
      expect(await listPrompts()).toHaveLength(0);
    } finally {
      (globalThis as { chrome?: unknown }).chrome = origChrome;
    }
  });

  it('rejects javascript:/data: URLs in ConversationSchema and redacts DB connection passwords cleanly', () => {
    const bad = ConversationSchema.safeParse({
      id: 'conv_bad_url',
      platform: 'chatgpt',
      externalId: 'bad1',
      url: 'javascript:alert(1)',
      title: 'XSS',
      createdAt: '2026-11-21T10:00:00.000Z',
      updatedAt: '2026-11-21T10:00:00.000Z',
      messages: [
        {
          id: 'm1',
          role: 'user',
          contentMarkdown: 'hi',
          timestamp: '2026-11-21T10:00:00.000Z',
          codeBlocks: [],
        },
      ],
    });
    expect(bad.success).toBe(false);

    const dbText = 'Connect to postgres://superuser:P@ssword123@prod-db.internal:5432/primary right now.';
    const redacted = redactSecretsAndPii(dbText);
    expect(redacted.text).toContain('postgres://superuser:[REDACTED_PASSWORD]@prod-db.internal:5432/primary');
    expect(redacted.text).not.toContain('P@ssword123');
    expect(redacted.text).not.toContain('[REDACTED_EMAIL]');
  });

  it('matches duplicate-content bookmarks 1-to-1 on re-capture and keeps Free entitlements consistent', async () => {
    const now = new Date().toISOString();
    const first = await upsertConversation(
      {
        platform: 'chatgpt',
        externalId: 'dup_bm_1',
        url: 'https://chatgpt.com/c/dup_bm_1',
        title: 'Duplicate Turn Test',
        model: 'GPT-4o',
        hasCode: false,
        messages: [
          { id: 'm1', role: 'user', contentMarkdown: 'Continue', timestamp: now, codeBlocks: [] },
          { id: 'm2', role: 'assistant', contentMarkdown: 'Part 1', timestamp: now, codeBlocks: [] },
          { id: 'm3', role: 'user', contentMarkdown: 'Continue', timestamp: now, codeBlocks: [] },
        ],
      },
      testDb,
    );
    await toggleMessageBookmark(first.conversation.id, 'm1', testDb);

    const second = await upsertConversation(
      {
        platform: 'chatgpt',
        externalId: 'dup_bm_1',
        url: 'https://chatgpt.com/c/dup_bm_1',
        title: 'Duplicate Turn Test',
        model: 'GPT-4o',
        hasCode: false,
        messages: [
          { id: 'new_1', role: 'user', contentMarkdown: 'Continue', timestamp: now, codeBlocks: [] },
          { id: 'new_2', role: 'assistant', contentMarkdown: 'Part 1', timestamp: now, codeBlocks: [] },
          { id: 'new_3', role: 'user', contentMarkdown: 'Continue', timestamp: now, codeBlocks: [] },
        ],
      },
      testDb,
    );
    expect(second.conversation.messages[0]?.bookmarked).toBe(true);
    expect(second.conversation.messages[2]?.bookmarked).toBeUndefined();

    const freeEnt = getEntitlements(DEFAULT_LICENSE_STATE);
    expect(freeEnt.maxActivePlatforms).toBe(Number.POSITIVE_INFINITY);
    expect(freeEnt.canUseSelectivePicker).toBe(true);
  });

  it('adapters honor remote overrides in detectConversation/getMetadata, survive invalid CSS selectors, and strip <pre> Copy chrome', () => {
    const html = `
      <html>
        <head><title>Override Title - ChatGPT</title></head>
        <body>
          <div class="custom-turn" data-custom-role="assistant">
            <pre><div class="copy-button">Copy code</div><code>echo hi</code></pre>
          </div>
        </body>
      </html>
    `;
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const overrides = {
      turnContainer: ['[invalid((selector', '.custom-turn'],
      assistantTurn: ['[invalid((selector', '.custom-turn'],
      messageBody: ['.custom-turn'],
    };
    expect(chatgptAdapter.detectConversation(doc, 'https://chatgpt.com/c/ovr1', overrides)).toBe(true);
    const cap = chatgptAdapter.capture(doc, 'https://chatgpt.com/c/ovr1', overrides);
    expect(cap.messages[0]?.contentMarkdown).toContain('echo hi');
    expect(cap.messages[0]?.contentMarkdown).not.toContain('Copy code');

    // Claude H1 inside .font-claude-message must not hijack document title
    const claudeDoc = new DOMParser().parseFromString(
      '<html><head><title>Real Claude Thread - Claude</title></head><body><div class="font-claude-message"><h1>Inside Answer</h1><p>Body</p></div></body></html>',
      'text/html',
    );
    expect(claudeAdapter.getMetadata(claudeDoc, 'https://claude.ai/chat/c1').title).toBe('Real Claude Thread');

    // DeepSeek nested reasoning nodes must not duplicate > **Reasoning**
    const dsDoc = new DOMParser().parseFromString(
      '<html><head><title>DS - DeepSeek</title></head><body><div data-message-role="assistant"><div class="reasoning-block"><div class="ds-think-content">Think once</div></div><div class="ds-message__content">Final answer</div></div></body></html>',
      'text/html',
    );
    const dsCap = deepseekAdapter.capture(dsDoc, 'https://chat.deepseek.com/chat/d1');
    const reasoningHits = dsCap.messages[0]?.contentMarkdown.match(/> \*\*Reasoning\*\*/g) ?? [];
    expect(reasoningHits).toHaveLength(1);
  });

  it('PrintView preserves $VAR inside inline code, renders 4-backtick fences & H4 headings, and Rich HTML handles 4-backtick fences', () => {
    const md = [
      '#### Deep Subheading',
      'Run `echo $HOME and $PATH` before `$x^2$` math.',
      '',
      '````markdown',
      '```js',
      'console.log("$HOME");',
      '```',
      '````',
    ].join('\n');

    const printHtml = renderMarkdownWithKatex(md);
    expect(printHtml).toContain('<h4>Deep Subheading</h4>');
    expect(printHtml).toContain('<code>echo $HOME and $PATH</code>');
    expect(printHtml).not.toContain('<code>echo <span class="katex">');
    expect(printHtml).toContain('<pre><code data-lang="markdown">');
    expect(printHtml).toContain('console.log(&quot;$HOME&quot;);');

    const richHtml = exportToRichHtml({
      id: 'c_rich',
      platform: 'chatgpt',
      externalId: 'r1',
      url: 'https://chatgpt.com/c/r1',
      title: 'Nested Fence',
      model: null,
      folderId: null,
      tags: [],
      pinned: false,
      createdAt: '2026-11-21T10:00:00.000Z',
      updatedAt: '2026-11-21T10:00:00.000Z',
      hasCode: true,
      messages: [
        {
          id: 'm1',
          role: 'assistant',
          contentMarkdown: '````md\n```ts\nconst x = 1;\n```\n````',
          timestamp: '2026-11-21T10:00:00.000Z',
          codeBlocks: [],
        },
      ],
    });
    expect(richHtml).toContain('<pre><code data-lang="md">```ts');
  });

  it('deduplicates colliding ZIP artifact filenames, guards Notion invalid URLs/commas, and imports Claude content[] / OpenAI without current_node', async () => {
    const conv: Conversation = {
      id: 'c_zip_dup',
      platform: 'claude',
      externalId: 'zdup',
      url: 'javascript:alert(1)',
      title: 'Duplicate Files',
      model: null,
      folderId: null,
      tags: ['dev,ops', 'infra'],
      pinned: false,
      createdAt: '2026-11-21T10:00:00.000Z',
      updatedAt: '2026-11-21T10:00:00.000Z',
      hasCode: true,
      messages: [
        {
          id: 'm1',
          role: 'assistant',
          contentMarkdown: '````md\n```ts\nconst a = 1;\n```\n````',
          timestamp: '2026-11-21T10:00:00.000Z',
          codeBlocks: [
            { language: 'ts', filename: 'index.ts', code: 'export const a = 1;' },
            { language: 'ts', filename: 'index.ts', code: 'export const b = 2;' },
          ],
        },
      ],
    };
    const { blob } = await buildArtifactsZipBlob(conv);
    const zip = await JSZip.loadAsync(blob);
    const tsFiles = Object.keys(zip.files).filter((f) => f.endsWith('.ts'));
    expect(tsFiles).toHaveLength(2);

    let capturedBody: Record<string, unknown> | null = null;
    const notionFetch = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      capturedBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      return { ok: true, json: async () => ({ id: 'pg_1', url: 'https://notion.so/pg_1' }) };
    }) as unknown as typeof fetch;
    await pushConversationToNotion(conv, { token: 'secret', databaseId: 'db' }, notionFetch);
    const props = (capturedBody as { properties?: Record<string, unknown> } | null)?.properties;
    expect(props?.['Source URL']).toBeUndefined();
    const tagsProp = props?.['Tags'] as { multi_select?: Array<{ name: string }> } | undefined;
    expect(tagsProp?.multi_select?.[0]?.name).toBe('devops');

    const engine = new VaultSearchEngine(testDb);
    const claudeContentOnly = JSON.stringify([
      {
        uuid: 'cl_content_1',
        name: 'Claude Content Blocks',
        chat_messages: [
          { uuid: 'cm1', sender: 'human', text: '', content: [{ type: 'text', text: 'From content block' }] },
        ],
      },
    ]);
    expect((await importOfficialExport(claudeContentOnly, testDb, engine)).imported).toBe(1);

    const openAiNoCurrentNode = JSON.stringify([
      {
        conversation_id: 'oai_no_cur',
        title: 'No Current Node',
        mapping: {
          root: { id: 'root', parent: null, message: null },
          u1: { id: 'u1', parent: 'root', message: { id: 'm1', author: { role: 'user' }, create_time: 100, content: { parts: ['Hi'] } } },
          a1: { id: 'a1', parent: 'u1', message: { id: 'm2', author: { role: 'assistant' }, create_time: 200, content: { parts: ['Hello'] } } },
        },
      },
    ]);
    expect((await importOfficialExport(openAiNoCurrentNode, testDb, engine)).imported).toBe(1);

    await expect(
      importOfficialExport(JSON.stringify({ format: 'vaultai-encrypted-backup-v1' }), testDb, engine),
    ).rejects.toThrow(/encrypted VaultAI backup/i);
  });

  it('BYOK redacts secrets before external API calls, handles fenced JSON + clamping, and diffMarkdownLines bounds large inputs', async () => {
    const secret = ['AKIA', 'IOSFODNN7EXAMPLE'].join('');
    let sentPrompt = '';
    const mockFetch = vi.fn(async (_u: string | URL | Request, init?: RequestInit) => {
      sentPrompt = String(init?.body ?? '');
      return {
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
                content: '```json\n{"suggestedTitle":"' + 'A'.repeat(150) + '","suggestedTags":["t1","t2","t3","t4","t5","t6","t7"]}\n```',
              },
            },
          ],
        }),
      };
    }) as unknown as typeof fetch;

    const conv: Conversation = {
      id: 'c_byok',
      platform: 'chatgpt',
      externalId: 'by1',
      url: 'https://chatgpt.com/c/by1',
      title: 'Test',
      model: null,
      folderId: null,
      tags: [],
      pinned: false,
      createdAt: '2026-11-21T10:00:00.000Z',
      updatedAt: '2026-11-21T10:00:00.000Z',
      hasCode: false,
      messages: [
        { id: 'm1', role: 'user', contentMarkdown: `My AWS key is ${secret}`, timestamp: '2026-11-21T10:00:00.000Z', codeBlocks: [] },
      ],
    };
    const res = await suggestTitleAndTags(conv, { provider: 'openai', apiKey: 'sk-test' }, mockFetch);
    expect(sentPrompt).not.toContain(secret);
    expect(sentPrompt).toContain('[REDACTED_AWS_KEY]');
    expect(res.suggestedTitle).toHaveLength(120);
    expect(res.suggestedTags).toHaveLength(6);

    const bigA = Array.from({ length: 600 }, (_, i) => `Line ${i}`).join('\n');
    const bigB = Array.from({ length: 600 }, (_, i) => `Line ${i + 1}`).join('\n');
    const bounded = diffMarkdownLines(bigA, bigB);
    expect(bounded.length).toBeGreaterThan(0);
    expect(bounded.length).toBeLessThan(2000);
  });

  it('Slash palette matches /shortcut on multi-line textarea and supports ArrowDown/Enter keyboard insertion', async () => {
    const storageMap: Record<string, unknown> = {};
    const origChrome = (globalThis as { chrome?: unknown }).chrome;
    (globalThis as { chrome: unknown }).chrome = {
      runtime: { id: 'test-ext-id' },
      storage: {
        local: {
          get: async (k: string) => ({ [k]: storageMap[k] }),
          set: async (obj: Record<string, unknown>) => Object.assign(storageMap, obj),
        },
      },
    };
    try {
      await savePrompt({ title: 'First', shortcut: 'alpha', body: 'ALPHA_BODY' });
      await savePrompt({ title: 'Second', shortcut: 'apricot', body: 'APRICOT_BODY' });
      const cleanup = initSlashCommandPalette();
      const ta = document.createElement('textarea');
      document.body.appendChild(ta);
      ta.value = 'Line 1\n/a';
      ta.selectionStart = ta.value.length;
      ta.selectionEnd = ta.value.length;
      ta.dispatchEvent(new Event('input', { bubbles: true }));

      await new Promise((r) => setTimeout(r, 20));
      const host = document.getElementById('vaultai-slash-palette-host');
      expect(host).not.toBeNull();

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      expect(ta.value).toContain('Line 1\n');
      expect(ta.value).not.toContain('/a');
      cleanup();
      ta.remove();
    } finally {
      (globalThis as { chrome?: unknown }).chrome = origChrome;
    }

    expect(extractManualExternalId('grok', 'https://grok.com/c/grok-c-123')).toBe('grok-c-123');
    expect(extractManualExternalId('perplexity', 'https://www.perplexity.ai/share/abc.123')).toBe('abc.123');
    expect(extractManualExternalId('notebooklm', 'https://notebooklm.google.com/notebook/nb-42')).toBe('nb-42');
  });

  it('handles code fences with trailing whitespace/info strings across PrintView, RichHTML, Notion, and Importer, plus DOM/Gemini fallbacks', async () => {
    const fencedMd = '```ts title="auth.ts"   \nconst cost = "$5 + $6";\n```';

    const printHtml = renderMarkdownWithKatex(fencedMd);
    expect(printHtml).toContain('<pre><code data-lang="ts">');
    expect(printHtml).not.toContain('class="katex"');

    const conv: Conversation = {
      id: 'c_info_fence',
      platform: 'gemini',
      externalId: 'if1',
      url: 'https://gemini.google.com/app/if1',
      title: 'Info Fence',
      model: null,
      folderId: null,
      tags: [],
      pinned: false,
      createdAt: '2026-11-21T10:00:00.000Z',
      updatedAt: '2026-11-21T10:00:00.000Z',
      hasCode: true,
      messages: [
        {
          id: 'm1',
          role: 'assistant',
          contentMarkdown: fencedMd,
          timestamp: '2026-11-21T10:00:00.000Z',
          codeBlocks: [],
        },
      ],
    };

    const richHtml = exportToRichHtml(conv);
    expect(richHtml).toContain('<pre><code data-lang="ts">const cost = &quot;$5 + $6&quot;;</code></pre>');

    const notionBlocks = buildNotionBlocks(conv);
    const codeBlock = notionBlocks.find((b) => b.type === 'code') as
      | { code?: { language?: string } }
      | undefined;
    expect(codeBlock?.code?.language).toBe('typescript');

    const engine = new VaultSearchEngine(testDb);
    const oaiImport = JSON.stringify([
      {
        conversation_id: 'oai_info_fence',
        title: 'Info Fence Import',
        mapping: {
          root: { id: 'root', parent: null, message: null },
          a1: {
            id: 'a1',
            parent: 'root',
            message: {
              id: 'm_a1',
              author: { role: 'assistant' },
              create_time: 100,
              content: { parts: [fencedMd] },
            },
          },
        },
      },
    ]);
    await importOfficialExport(oaiImport, testDb, engine);
    const stored = await testDb.conversations.where('[platform+externalId]').equals(['chatgpt', 'oai_info_fence']).first();
    expect(stored?.hasCode).toBe(true);
    expect(stored?.messages[0]?.codeBlocks[0]?.language).toBe('ts');

    // detectCodeLanguage must not treat token spans inside <pre> (without <code>) as language
    const noCodeDoc = new DOMParser().parseFromString(
      '<pre><span class="tok">import</span> os</pre>',
      'text/html',
    );
    expect(detectCodeLanguage(noCodeDoc.querySelector('pre')!)).toBe('text');

    // Gemini adapter must fall back to full node when .response-content wrapper is empty
    const geminiDoc = new DOMParser().parseFromString(
      '<html><body><model-response><div class="response-content"></div><div class="alt-body"><p>Fallback Gemini Answer</p></div></model-response></body></html>',
      'text/html',
    );
    const gemCap = geminiAdapter.capture(geminiDoc, 'https://gemini.google.com/app/g_empty_wrap');
    expect(gemCap.messages).toHaveLength(1);
    expect(gemCap.messages[0]?.contentMarkdown).toContain('Fallback Gemini Answer');
  });
});
