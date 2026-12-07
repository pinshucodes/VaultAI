import 'fake-indexeddb/auto';
import JSZip from 'jszip';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { chatgptAdapter, resolveEffectiveChatGptUrl } from '@/core/adapters/chatgpt';
import {
  extractCanonicalExternalId,
  extractCodeBlocks,
  scrollAndStabilizeContainer,
} from '@/core/adapters/dom-utils';
import { mergeGrokSelectors } from '@/core/adapters/grok';
import { mergePerplexitySelectors } from '@/core/adapters/perplexity';
import {
  DEFAULT_SELECTOR_MAP,
  mergeRemoteSelectorMap,
  resolveSelectors,
} from '@/core/adapters/selectors';
import { extractManualExternalId } from '@/core/content/manual-picker';
import { initSlashCommandPalette } from '@/core/content/slash-palette';
import { exportVaultMcpSnapshot } from '@/core/exporters/bulk-export';
import {
  buildArtifactsZipBlob,
  extractConversationArtifacts,
} from '@/core/exporters/code-extractor';
import { buildConversationDocxBlob } from '@/core/exporters/docx';
import {
  clearPersistedSyncDirectory,
  getOrPickSyncDirectory,
  getPersistedSyncDirectory,
  savePersistedSyncDirectory,
  type FileSystemDirectoryHandleLike,
} from '@/core/exporters/obsidian-fs';
import { pushConversationToNotion } from '@/core/integrations/notion';
import { DEFAULT_LICENSE_STATE } from '@/core/licensing/dodo';
import { getEntitlements } from '@/core/licensing/entitlements';
import { savePrompt } from '@/core/prompts/library';
import type { Conversation, Message } from '@/core/schema/conversation';
import { redactSecretsAndPii } from '@/core/security/redactor';
import { ConversationDetail } from '@/entrypoints/sidepanel/components/ConversationDetail';

describe('Phase 1 Hardening & Parity Verification Suite', () => {
  it('prepends remote KV selector overrides while retaining ALL local fallback selectors', () => {
    const resolved = resolveSelectors('chatgpt', {
      turnContainer: ['[data-testid="new-turn"]'],
      userTurn: ['[data-testid="new-user"]'],
    });
    expect(resolved.turnContainer[0]).toBe('[data-testid="new-turn"]');
    expect(resolved.turnContainer.length).toBe(
      DEFAULT_SELECTOR_MAP.chatgpt.turnContainer.length + 1,
    );
    for (const fallbackSel of DEFAULT_SELECTOR_MAP.chatgpt.turnContainer) {
      expect(resolved.turnContainer).toContain(fallbackSel);
    }
    expect(resolved.userTurn[0]).toBe('[data-testid="new-user"]');
    expect(resolved.userTurn.length).toBe(DEFAULT_SELECTOR_MAP.chatgpt.userTurn.length + 1);

    const mergedMap = mergeRemoteSelectorMap(DEFAULT_SELECTOR_MAP, {
      claude: {
        assistantTurn: ['.new-claude-msg', '.font-claude-message'],
      },
    });
    expect(mergedMap.claude?.assistantTurn?.[0]).toBe('.new-claude-msg');
    expect(mergedMap.claude?.assistantTurn?.length).toBe(
      DEFAULT_SELECTOR_MAP.claude.assistantTurn.length + 1,
    );
    expect(
      mergedMap.claude?.assistantTurn?.filter((s) => s === '.font-claude-message'),
    ).toHaveLength(1);

    const pplx = mergePerplexitySelectors({ userTurn: ['.new-pplx-q'] });
    expect(pplx.userTurn[0]).toBe('.new-pplx-q');
    expect(pplx.userTurn).toContain('[data-testid="user-query"]');

    const grok = mergeGrokSelectors({ assistantTurn: ['.new-grok-a'] });
    expect(grok.assistantTurn[0]).toBe('.new-grok-a');
    expect(grok.assistantTurn).toContain('[data-testid="grok-response"]');
  });

  it('accumulates all turns across bidirectional virtualized DOM scroll windows without losing top or bottom', async () => {
    const doc = new DOMParser().parseFromString(
      '<html><body><main><div class="overflow-y-auto" id="scroller"></div></main></body></html>',
      'text/html',
    );
    const scroller = doc.getElementById('scroller') as HTMLElement;
    Object.defineProperty(scroller, 'clientHeight', { value: 500, configurable: true });
    Object.defineProperty(scroller, 'scrollHeight', { value: 2500, configurable: true });
    scroller.scrollTop = 2000;

    // Simulate 10 turns where only a 4-turn window is mounted at any scrollTop
    const allTurns: Message[] = Array.from({ length: 10 }, (_, idx) => ({
      id: `claude_msg_${(idx % 4) + 1}`, // synthetic IDs that reset per window!
      role: idx % 2 === 0 ? 'user' : 'assistant',
      contentMarkdown: `Turn ${idx + 1} content`,
      timestamp: '2026-12-01T10:00:00.000Z',
      codeBlocks: [],
    }));

    const collectMessages = (): Message[] => {
      // Window shifts smoothly from top (0..3) to bottom (6..9)
      const start = Math.min(6, Math.max(0, Math.floor((scroller.scrollTop / 2000) * 6)));
      return allTurns.slice(start, start + 4);
    };

    const res = await scrollAndStabilizeContainer(doc, {
      maxSteps: 30,
      stepWaitMs: 0,
      maxDurationMs: 2000,
      collectMessages,
    });

    expect(res.reachedTop).toBe(true);
    expect(res.scrolled).toBe(true);
    expect(res.accumulatedMessages).toHaveLength(10);
    expect(res.accumulatedMessages?.map((m) => m.contentMarkdown)).toEqual(
      allTurns.map((m) => m.contentMarkdown),
    );
    expect(new Set(res.accumulatedMessages?.map((m) => m.id)).size).toBe(10);

    res.restore();
    expect(scroller.scrollTop).toBe(2000);
  });

  it('unifies externalId across primary, fallback, and manual paths and resolves pending ChatGPT SPA route', () => {
    const url = 'https://chatgpt.com/c/6750aabb-1122-3344-5566-778899aabbcc?model=4o';
    expect(extractCanonicalExternalId('chatgpt', url)).toBe(
      '6750aabb-1122-3344-5566-778899aabbcc',
    );
    expect(extractManualExternalId('chatgpt', url)).toBe(
      '6750aabb-1122-3344-5566-778899aabbcc',
    );

    const doc = new DOMParser().parseFromString(
      '<html><body><nav><a aria-current="page" href="/c/spa-resolved-id">My Chat</a></nav><article data-message-author-role="user"><p>Hi</p></article></body></html>',
      'text/html',
    );
    expect(resolveEffectiveChatGptUrl(doc, 'https://chatgpt.com/')).toBe(
      'https://chatgpt.com/c/spa-resolved-id',
    );
    expect(chatgptAdapter.getMetadata(doc, 'https://chatgpt.com/').externalId).toBe(
      'spa-resolved-id',
    );
    expect(extractCanonicalExternalId('chatgpt', 'https://chatgpt.com/', 'chatgpt', doc)).toBe(
      'spa-resolved-id',
    );
    expect(extractManualExternalId('chatgpt', 'https://chatgpt.com/', doc)).toBe(
      'spa-resolved-id',
    );

    // Non-canonical fallback routes must also unify across primary, fallback, and manual pick
    const tempUrl = 'https://chatgpt.com/?temporary-chat=true';
    expect(extractManualExternalId('chatgpt', tempUrl)).toBe(
      extractCanonicalExternalId('chatgpt', tempUrl),
    );
    expect(extractManualExternalId('grok', 'https://grok.com/')).toBe(
      extractCanonicalExternalId('grok', 'https://grok.com/'),
    );

    // Remote KV turnContainer override must take precedence even when <article> exists
    const overrideDoc = new DOMParser().parseFromString(
      '<html><body><main><article class="outer-wrapper"><div class="v2-turn" data-role="user">Override Turn</div></article></main></body></html>',
      'text/html',
    );
    const overMsgs = chatgptAdapter.extractMessages(overrideDoc, {
      turnContainer: ['.v2-turn'],
      userTurn: ['.v2-turn[data-role="user"]'],
    });
    expect(overMsgs).toHaveLength(1);
    expect(overMsgs[0]?.contentMarkdown).toContain('Override Turn');
  });

  it('infers structured CodeBlock filenames from headers, fence info strings, and leading comments', async () => {
    const doc = new DOMParser().parseFromString(
      `
      <div>
        <div class="code-block-header"><span>Dockerfile</span></div>
        <pre><code class="language-dockerfile">FROM node:20-alpine\nRUN corepack enable</code></pre>
        <pre><code class="language-ts">// src/auth.ts\nexport const auth = true;</code></pre>
        <pre><code class="language-python"># app/main.py\nprint("hello")</code></pre>
        <pre><code class="language-sql">-- schema.sql\nSELECT 1;</code></pre>
      </div>
      `,
      'text/html',
    );
    const blocks = extractCodeBlocks(doc.body);
    expect(blocks.map((b) => b.filename)).toEqual([
      'Dockerfile',
      'auth.ts',
      'main.py',
      'schema.sql',
    ]);

    const conv: Conversation = {
      id: 'conv_fn',
      platform: 'claude',
      externalId: 'fn_1',
      url: 'https://claude.ai/chat/fn_1',
      title: 'Filename Inference',
      model: null,
      folderId: null,
      tags: [],
      pinned: false,
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
      hasCode: true,
      messages: [
        {
          id: 'm1',
          role: 'assistant',
          contentMarkdown: '```ts title="src/routes/login.ts"\nexport const login = 1;\n```',
          timestamp: '2026-12-01T10:00:00.000Z',
          codeBlocks: [{ language: 'ts', code: 'export const login = 1;' }],
        },
      ],
    };
    const artifacts = extractConversationArtifacts(conv);
    expect(artifacts[0]?.filename).toBe('login.ts');

    const { blob } = await buildArtifactsZipBlob(conv);
    const zip = await JSZip.loadAsync(blob);
    const names = Object.keys(zip.files);
    expect(names.some((n) => n.endsWith('/login.ts'))).toBe(true);
  });

  it('filters ConversationDetail Code artifacts and Notion push strictly by selectedList', async () => {
    const conv: Conversation = {
      id: 'conv_sel',
      platform: 'chatgpt',
      externalId: 'sel_1',
      url: 'https://chatgpt.com/c/sel_1',
      title: 'Selective Filter Test',
      model: 'GPT-4o',
      folderId: null,
      tags: [],
      pinned: false,
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
      hasCode: true,
      messages: [
        {
          id: 'turn_1',
          role: 'assistant',
          contentMarkdown: '```ts\n// first.ts\nexport const one = 1;\n```',
          timestamp: '2026-12-01T10:00:00.000Z',
          codeBlocks: [{ language: 'ts', filename: 'first.ts', code: 'export const one = 1;' }],
        },
        {
          id: 'turn_2',
          role: 'assistant',
          contentMarkdown: '```py\n# second.py\nprint(2)\n```',
          timestamp: '2026-12-01T10:01:00.000Z',
          codeBlocks: [{ language: 'py', filename: 'second.py', code: 'print(2)' }],
        },
      ],
    };

    const prevAct = (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean })
      .IS_REACT_ACT_ENVIRONMENT;
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    try {
      const proEnt = getEntitlements({
        tier: 'pro',
        licenseKey: 'PRO',
        instanceId: 'inst',
        lastValidatedAt: '2026-12-01T10:00:00.000Z',
        graceExpiresAt: '2026-12-20T10:00:00.000Z',
      });

      await act(async () => {
        root.render(
          createElement(ConversationDetail, {
            conversation: conv,
            folders: [],
            entitlements: proEnt,
            defaultFrontmatter: true,
            onUpdated: () => {},
            onOpenUpgrade: () => {},
            onBack: () => {},
          }),
        );
      });

      expect(container.textContent).toContain('Code (2)');
      const checkboxes = Array.from(
        container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'),
      );
      // Uncheck the first turn checkbox
      expect(checkboxes.length).toBeGreaterThanOrEqual(2);
      await act(async () => {
        checkboxes[0]!.click();
      });

      expect(container.textContent).toContain('Code (1)');
      const codeTabBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Code (1)'),
      );
      await act(async () => {
        codeTabBtn!.click();
      });
      expect(container.textContent).toContain('second.py');
      expect(container.textContent).not.toContain('first.ts');
    } finally {
      await act(async () => {
        root.unmount();
      });
      container.remove();
      (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
        prevAct;
    }
  });

  it('paginates Notion blocks >100 via PATCH /v1/blocks/{page_id}/children in 100-block batches', async () => {
    const bigConv: Conversation = {
      id: 'conv_notion_big',
      platform: 'claude',
      externalId: 'nb_1',
      url: 'https://claude.ai/chat/nb_1',
      title: '235+ Block Thread',
      model: null,
      folderId: null,
      tags: [],
      pinned: false,
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
      hasCode: false,
      // 120 turns => 120 headings + 120 paragraphs = 240 blocks
      messages: Array.from({ length: 120 }, (_, i) => ({
        id: `m_${i}`,
        role: i % 2 === 0 ? 'user' : 'assistant',
        contentMarkdown: `Turn body ${i}`,
        timestamp: '2026-12-01T10:00:00.000Z',
        codeBlocks: [],
      })),
    };

    const calls: Array<{ url: string; method: string; childCount: number }> = [];
    const mockFetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as { children?: unknown[] };
      calls.push({
        url: String(url),
        method: init?.method ?? 'GET',
        childCount: body.children?.length ?? 0,
      });
      return {
        ok: true,
        status: 200,
        json: async () => ({ id: 'pg_240', url: 'https://notion.so/pg_240' }),
      };
    }) as unknown as typeof fetch;

    const result = await pushConversationToNotion(
      bigConv,
      { token: 'ntn_test_token_12345678901234', databaseId: 'db_1' },
      mockFetch,
    );

    expect(result.pageId).toBe('pg_240');
    expect(calls).toHaveLength(3);
    expect(calls[0]).toEqual({
      url: 'https://api.notion.com/v1/pages',
      method: 'POST',
      childCount: 100,
    });
    expect(calls[1]).toEqual({
      url: 'https://api.notion.com/v1/blocks/pg_240/children',
      method: 'PATCH',
      childCount: 100,
    });
    expect(calls[2]).toEqual({
      url: 'https://api.notion.com/v1/blocks/pg_240/children',
      method: 'PATCH',
      childCount: 40,
    });
  });

  it('persists FileSystemDirectoryHandle in IndexedDB and checks permissions before reuse', async () => {
    const key = `test_dir_${Math.random().toString(36).slice(2)}`;
    const mockHandle: FileSystemDirectoryHandleLike = {
      kind: 'directory',
      name: 'MyObsidianVault',
      queryPermission: async () => 'granted',
      getDirectoryHandle: async () => mockHandle,
      getFileHandle: async () => ({
        name: 'note.md',
        createWritable: async () => ({ write: async () => {}, close: async () => {} }),
      }),
    };

    // Note: structured clone in fake-indexeddb cannot clone functions; store plain metadata object in IDB test
    const cloneableHandle = { kind: 'directory', name: 'MyObsidianVault' } as unknown as FileSystemDirectoryHandleLike;
    await savePersistedSyncDirectory(cloneableHandle, key);
    const loaded = await getPersistedSyncDirectory({ promptIfNeeded: false, key });
    expect(loaded?.name).toBe('MyObsidianVault');

    await clearPersistedSyncDirectory(key);
    const afterClear = await getPersistedSyncDirectory({ promptIfNeeded: false, key });
    expect(afterClear).toBeNull();

    // Verify permission request path on pick
    let requested = false;
    const permHandle: FileSystemDirectoryHandleLike = {
      ...mockHandle,
      queryPermission: async () => 'prompt',
      requestPermission: async () => {
        requested = true;
        return 'granted';
      },
    };
    const origWindow = globalThis.window;
    (globalThis as unknown as { window: { showDirectoryPicker?: unknown } }).window.showDirectoryPicker =
      async () => permHandle;
    try {
      const picked = await getOrPickSyncDirectory({ forceRepick: true, key });
      expect(picked.name).toBe('MyObsidianVault');
      expect(requested).toBe(false); // freshly picked handle doesn't need extra prompt
    } finally {
      delete (origWindow as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker;
      await clearPersistedSyncDirectory(key);
    }
  });

  it('renders inline {{variable}} mini-form in slash-palette and inserts rendered template', async () => {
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
      await savePrompt({
        title: 'Security Audit',
        shortcut: 'secaudit',
        body: 'Audit {{file}} written in {{language}} for XSS.',
      });

      const cleanup = initSlashCommandPalette();
      const ta = document.createElement('textarea');
      document.body.appendChild(ta);
      ta.value = '/sec';
      ta.selectionStart = ta.value.length;
      ta.selectionEnd = ta.value.length;
      ta.dispatchEvent(new Event('input', { bubbles: true }));

      await new Promise((r) => setTimeout(r, 25));
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

      const host = document.getElementById('vaultai-slash-palette-host');
      const shadow = host?.shadowRoot;
      const fileInput = shadow?.querySelector<HTMLInputElement>('input[data-var="file"]');
      const langInput = shadow?.querySelector<HTMLInputElement>('input[data-var="language"]');
      expect(fileInput).not.toBeNull();
      expect(langInput).not.toBeNull();

      fileInput!.value = 'auth.ts';
      langInput!.value = 'TypeScript';
      const form = shadow?.querySelector('form');
      form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));

      expect(ta.value).toBe('Audit auth.ts written in TypeScript for XSS.');
      cleanup();
      ta.remove();
    } finally {
      (globalThis as { chrome?: unknown }).chrome = origChrome;
    }
  });

  it('redacts xai-..., ntn_..., and generic .env SECRET=/API_KEY= values and caps Free MCP snapshot at 3 threads', async () => {
    const xaiKey = ['xai', '1234567890abcdefghijklmnop'].join('-');
    const notionTok = ['ntn', '1234567890abcdefghijklmnop'].join('_');
    const envBlock = [
      'DATABASE_SECRET=supersecretvalue123',
      'STRIPE_API_KEY="rk_custom_998877665544"',
      'SECRET=baresecretvalue999',
      'API_KEY="bareapikey_11223344"',
    ].join('\n');
    const result = redactSecretsAndPii(`${xaiKey}\n${notionTok}\n${envBlock}`);
    expect(result.text).not.toContain(xaiKey);
    expect(result.text).not.toContain(notionTok);
    expect(result.text).not.toContain('supersecretvalue123');
    expect(result.text).not.toContain('rk_custom_998877665544');
    expect(result.text).not.toContain('baresecretvalue999');
    expect(result.text).not.toContain('bareapikey_11223344');
    expect(result.text).toContain('[REDACTED_XAI_KEY]');
    expect(result.text).toContain('[REDACTED_NOTION_TOKEN]');
    expect(result.text).toContain('DATABASE_SECRET=[REDACTED_ENV_SECRET]');
    expect(result.text).toContain('SECRET=[REDACTED_ENV_SECRET]');
    expect(result.text).toContain('API_KEY=[REDACTED_ENV_SECRET]');

    const freeEnt = getEntitlements(DEFAULT_LICENSE_STATE);
    const fiveConvs: Conversation[] = Array.from({ length: 5 }, (_, i) => ({
      id: `c_${i}`,
      platform: 'chatgpt',
      externalId: `e_${i}`,
      url: `https://chatgpt.com/c/e_${i}`,
      title: `Thread ${i}`,
      model: null,
      folderId: null,
      tags: [],
      pinned: false,
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
      hasCode: false,
      messages: [
        { id: 'm1', role: 'user', contentMarkdown: 'Hi', timestamp: '2026-12-01T10:00:00.000Z', codeBlocks: [] },
      ],
    }));
    const freeSnap = JSON.parse(
      exportVaultMcpSnapshot(fiveConvs, { maxConversations: freeEnt.maxMcpSnapshotConversations }),
    ) as { count: number; totalInVault: number; truncated: boolean };
    expect(freeSnap.count).toBe(3);
    expect(freeSnap.totalInVault).toBe(5);
    expect(freeSnap.truncated).toBe(true);
  });

  it('builds a valid client-side OOXML .docx Word archive honoring redactSecrets, selectedMessageIds, and sanitizeHttpUrl', async () => {
    const secret = ['xai', 'secretkey998877665544332211'].join('-');
    const conv: Conversation = {
      id: 'conv_docx',
      platform: 'grok',
      externalId: 'dx_1',
      url: 'javascript:alert(1)',
      title: 'Word Export Test & <Safety>',
      model: 'Grok 3',
      folderId: null,
      tags: ['word', 'ooxml'],
      pinned: false,
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
      hasCode: true,
      messages: [
        {
          id: 'u1',
          role: 'user',
          contentMarkdown: 'Skip me when unselected',
          timestamp: '2026-12-01T10:00:00.000Z',
          codeBlocks: [],
        },
        {
          id: 'a1',
          role: 'assistant',
          contentMarkdown: `## Architecture\nUse key ${secret}\n\`\`\`ts\nconst ok = true;\n\`\`\``,
          timestamp: '2026-12-01T10:01:00.000Z',
          codeBlocks: [{ language: 'ts', code: 'const ok = true;' }],
        },
      ],
    };

    const { blob, filename } = await buildConversationDocxBlob(conv, {
      selectedMessageIds: ['a1'],
      redactSecrets: true,
      includeWatermark: false,
    });
    expect(filename).toMatch(/\.docx$/);

    const zip = await JSZip.loadAsync(blob);
    expect(zip.file('[Content_Types].xml')).not.toBeNull();
    expect(zip.file('word/document.xml')).not.toBeNull();
    const docXml = await zip.file('word/document.xml')!.async('string');
    expect(docXml).toContain('Word Export Test &amp; &lt;Safety&gt;');
    expect(docXml).toContain('[REDACTED_XAI_KEY]');
    expect(docXml).not.toContain(secret);
    expect(docXml).not.toContain('Skip me when unselected');
    expect(docXml).not.toContain('Exported locally with VaultAI');
    const relsXml = await zip.file('word/_rels/document.xml.rels')!.async('string');
    expect(relsXml).not.toContain('javascript:');
  });
});
