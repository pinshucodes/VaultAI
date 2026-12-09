import 'fake-indexeddb/auto';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getByokConfig, embedText, GEMINI_EMBEDDING_MODEL, saveByokConfig, semanticSearchConversations } from '@/core/ai/byok';
import { getNotionConfig, saveNotionConfig } from '@/core/integrations/notion';
import { buildSplitDiffRows, diffMarkdownLines } from '@/core/diff/compare';
import { initContentEnhancements } from '@/core/content/quick-save';
import * as slashPaletteModule from '@/core/content/slash-palette';
import type { PlatformAdapter } from '@/core/adapters/types';
import { getEntitlements } from '@/core/licensing/entitlements';
import { isDodoTestMode } from '@/core/licensing/dodo';
import type { Conversation, LicenseState } from '@/core/schema/conversation';
import { VaultSearchEngine } from '@/core/search/indexer';
import { upsertConversation, VaultDatabase } from '@/core/storage/db';
import {
  DEFAULT_SETTINGS,
  getSettings,
  SETTINGS_KEY,
  updateSettings,
  type VaultSettings,
} from '@/core/storage/settings';
import { App } from '@/entrypoints/sidepanel/App';
import { ComparePanel } from '@/entrypoints/sidepanel/components/ComparePanel';
import { ConversationDetail } from '@/entrypoints/sidepanel/components/ConversationDetail';
import { SettingsModal } from '@/entrypoints/sidepanel/components/SettingsModal';

const PRO_LICENSE: LicenseState = {
  tier: 'lifetime',
  licenseKey: 'PRO-KEY',
  instanceId: 'inst_1',
  lastValidatedAt: '2026-12-07T00:00:00.000Z',
  graceExpiresAt: '2099-01-01T00:00:00.000Z',
};

function makeConv(
  id: string,
  title: string,
  body: string,
  platform: Conversation['platform'] = 'claude',
): Conversation {
  const now = '2026-12-07T10:00:00.000Z';
  return {
    id,
    platform,
    externalId: `ext_${id}`,
    url: `https://claude.ai/chat/ext_${id}`,
    title,
    model: 'Claude 3.7 Sonnet',
    folderId: null,
    tags: ['test'],
    pinned: false,
    createdAt: now,
    updatedAt: now,
    hasCode: false,
    messages: [
      {
        id: `${id}_m1`,
        role: 'assistant',
        contentMarkdown: body,
        timestamp: now,
        codeBlocks: [],
      },
    ],
  };
}

describe('Post-Audit Issues (3.2 Obsidian URI, 3.3 BYOK Semantic, 3.4 Bulk Scope, 3.5 Split Diff)', () => {
  let testDb: VaultDatabase;

  beforeEach(() => {
    testDb = new VaultDatabase(`vault_post_audit_${Math.random().toString(36).slice(2)}`);
  });

  afterEach(async () => {
    await testDb.delete();
  });

  it('3.2: persists obsidianVaultName/obsidianFolderPrefix and passes them to buildObsidianUri in ConversationDetail', async () => {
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

    const prevAct = (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean })
      .IS_REACT_ACT_ENVIRONMENT;
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);

    try {
      const saved = await updateSettings({
        obsidianVaultName: 'Second Brain',
        obsidianFolderPrefix: 'AI/VaultAI',
      });
      expect(saved.obsidianVaultName).toBe('Second Brain');
      expect(saved.obsidianFolderPrefix).toBe('AI/VaultAI');
      expect((await getSettings()).obsidianVaultName).toBe('Second Brain');

      // Concurrent partial updates must not clobber each other
      await Promise.all([
        updateSettings({ obsidianVaultName: 'Concurrent Vault' }),
        updateSettings({ obsidianFolderPrefix: 'Notes/AI' }),
      ]);
      const concurrentSaved = await getSettings();
      expect(concurrentSaved.obsidianVaultName).toBe('Concurrent Vault');
      expect(concurrentSaved.obsidianFolderPrefix).toBe('Notes/AI');
      await updateSettings({
        obsidianVaultName: 'Second Brain',
        obsidianFolderPrefix: 'AI/VaultAI',
      });

      const settingsMarkup = renderToStaticMarkup(
        createElement(SettingsModal, {
          license: PRO_LICENSE,
          entitlements: getEntitlements(PRO_LICENSE),
          settings: saved,
          onLicenseChanged: () => {},
          onVaultImported: () => {},
          onClose: () => {},
        }),
      );
      expect(settingsMarkup).toContain('Obsidian vault name');
      expect(settingsMarkup).toContain('Second Brain');
      expect(settingsMarkup).toContain('AI/VaultAI');

      const conv = makeConv('c_obs_ui', 'My Note', 'Hello Obsidian');
      await act(async () => {
        root.render(
          createElement(ConversationDetail, {
            conversation: conv,
            folders: [],
            entitlements: getEntitlements(PRO_LICENSE),
            defaultFrontmatter: true,
            obsidianVaultName: 'Second Brain',
            obsidianFolderPrefix: 'AI/VaultAI',
            onUpdated: () => {},
            onOpenUpgrade: () => {},
            onBack: () => {},
          }),
        );
      });

      const obsBtn = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Obsidian',
      );
      expect(obsBtn).toBeDefined();
      await act(async () => {
        obsBtn!.click();
      });

      expect(openSpy).toHaveBeenCalledTimes(1);
      const uriArg = String(openSpy.mock.calls[0]?.[0] ?? '');
      expect(uriArg).toContain('obsidian://new?');
      expect(uriArg).toContain('vault=Second%20Brain');
      expect(uriArg).toContain('file=AI%2FVaultAI%2Fmy-note');
    } finally {
      openSpy.mockRestore();
      await act(async () => {
        root.unmount();
      });
      container.remove();
      (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = prevAct;
      (globalThis as { chrome?: unknown }).chrome = origChrome;
    }
  });

  it('3.2 regression: rapid sequential Obsidian URI text edits in SettingsModal do not revert newer characters when earlier storage writes resolve first', async () => {
    const storageMap: Record<string, unknown> = {};
    const pendingWrites: Array<{ resolve: () => void }> = [];
    const origChrome = (globalThis as { chrome?: unknown }).chrome;
    (globalThis as { chrome: unknown }).chrome = {
      storage: {
        local: {
          get: async (k: string) => ({ [k]: storageMap[k] }),
          set: (obj: Record<string, unknown>) =>
            new Promise<void>((resolve) => {
              pendingWrites.push({
                resolve: () => {
                  Object.assign(storageMap, obj);
                  resolve();
                },
              });
            }),
        },
      },
    };

    const prevAct = (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean })
      .IS_REACT_ACT_ENVIRONMENT;
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    const emittedSettings: VaultSettings[] = [];
    const setInputValue = (input: HTMLInputElement, val: string) => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      )?.set;
      setter?.call(input, val);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    };

    try {
      await act(async () => {
        root.render(
          createElement(SettingsModal, {
            license: PRO_LICENSE,
            entitlements: getEntitlements(PRO_LICENSE),
            onSettingsChanged: (next) => emittedSettings.push(next),
            onLicenseChanged: () => {},
            onVaultImported: () => {},
            onClose: () => {},
          }),
        );
        await new Promise((r) => setTimeout(r, 10));
      });

      const vaultInput = container.querySelector(
        'input[aria-label="Obsidian vault name"]',
      ) as HTMLInputElement;
      const folderInput = container.querySelector(
        'input[aria-label="Obsidian folder prefix"]',
      ) as HTMLInputElement;
      expect(vaultInput).not.toBeNull();
      expect(folderInput).not.toBeNull();

      // Type rapidly before any chrome.storage.local.set write resolves
      await act(async () => {
        setInputValue(vaultInput, 'V');
        await Promise.resolve();
        setInputValue(vaultInput, 'Va');
        setInputValue(vaultInput, 'Vault');
        setInputValue(folderInput, 'AI/Chats');
        await Promise.resolve();
      });

      expect(vaultInput.value).toBe('Vault');
      expect(folderInput.value).toBe('AI/Chats');
      expect(pendingWrites.length).toBe(1);

      const emittedCountBeforeResolutions = emittedSettings.length;

      // Resolve earlier writes ('V', 'Va', 'Vault') while newer writes are still pending:
      // inputs and onSettingsChanged must never revert to older intermediate values.
      for (let i = 0; i < 3; i += 1) {
        await act(async () => {
          pendingWrites.shift()!.resolve();
          await new Promise((r) => setTimeout(r, 0));
        });
        expect(vaultInput.value).toBe('Vault');
        expect(folderInput.value).toBe('AI/Chats');
        expect(emittedSettings.length).toBe(emittedCountBeforeResolutions);
      }

      // Resolve final write ('AI/Chats'): state settles with both final fields
      expect(pendingWrites.length).toBe(1);
      await act(async () => {
        pendingWrites.shift()!.resolve();
        await new Promise((r) => setTimeout(r, 0));
      });

      expect(vaultInput.value).toBe('Vault');
      expect(folderInput.value).toBe('AI/Chats');
      expect(emittedSettings.at(-1)).toEqual({
        ...DEFAULT_SETTINGS,
        obsidianVaultName: 'Vault',
        obsidianFolderPrefix: 'AI/Chats',
      });
      expect(storageMap[SETTINGS_KEY]).toEqual({
        ...DEFAULT_SETTINGS,
        obsidianVaultName: 'Vault',
        obsidianFolderPrefix: 'AI/Chats',
      });
    } finally {
      await act(async () => {
        root.unmount();
      });
      container.remove();
      (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = prevAct;
      (globalThis as { chrome?: unknown }).chrome = origChrome;
    }
  });

  it('3.2 regression (controlled App + storage.onChanged): intermediate and delayed storage.onChanged echoes never revert Obsidian URI inputs or App settings', async () => {
    const storageMap: Record<string, unknown> = {};
    const pendingWrites: Array<{
      obj: Record<string, unknown>;
      resolve: () => void;
    }> = [];
    const storageListeners = new Set<
      (changes: Record<string, { oldValue?: unknown; newValue?: unknown }>, areaName: string) => void
    >();

    const origChrome = (globalThis as { chrome?: unknown }).chrome;
    const prevAct = (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean })
      .IS_REACT_ACT_ENVIRONMENT;
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

    (globalThis as { chrome: unknown }).chrome = {
      runtime: {
        id: 'test-ext',
        sendMessage: vi.fn().mockResolvedValue({ ok: true, supported: false, platform: null, url: null, title: null }),
        onMessage: { addListener: vi.fn(), removeListener: vi.fn() },
      },
      tabs: {
        onActivated: { addListener: vi.fn(), removeListener: vi.fn() },
        onUpdated: { addListener: vi.fn(), removeListener: vi.fn() },
      },
      storage: {
        local: {
          get: vi.fn(async (k: string) => ({ [k]: storageMap[k] })),
          set: vi.fn(
            (obj: Record<string, unknown>) =>
              new Promise<void>((resolve) => {
                pendingWrites.push({
                  obj,
                  resolve: () => {
                    Object.assign(storageMap, obj);
                    resolve();
                  },
                });
              }),
          ),
          remove: vi.fn(async (k: string) => {
            delete storageMap[k];
          }),
        },
        onChanged: {
          addListener: vi.fn((fn) => storageListeners.add(fn)),
          removeListener: vi.fn((fn) => storageListeners.delete(fn)),
        },
      },
    };

    const emitStorageChange = (key: string, newValue: unknown) => {
      for (const listener of storageListeners) {
        listener({ [key]: { newValue } }, 'local');
      }
    };

    const setInputValue = (input: HTMLInputElement, val: string) => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      )?.set;
      setter?.call(input, val);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    };

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    try {
      await act(async () => {
        root.render(createElement(App));
        await new Promise((r) => setTimeout(r, 30));
      });

      const settingsBtn = container.querySelector(
        'button[title="Settings, Import & License"]',
      ) as HTMLButtonElement | null;
      expect(settingsBtn).not.toBeNull();
      await act(async () => {
        settingsBtn!.click();
        await new Promise((r) => setTimeout(r, 20));
      });

      const vaultInput = container.querySelector(
        'input[aria-label="Obsidian vault name"]',
      ) as HTMLInputElement;
      const folderInput = container.querySelector(
        'input[aria-label="Obsidian folder prefix"]',
      ) as HTMLInputElement;
      expect(vaultInput).not.toBeNull();
      expect(folderInput).not.toBeNull();

      // Rapidly type across both Obsidian URI fields while storage writes are still pending
      await act(async () => {
        setInputValue(vaultInput, 'V');
        await Promise.resolve();
        setInputValue(vaultInput, 'Va');
        setInputValue(vaultInput, 'Vault');
        setInputValue(folderInput, 'AI/Chats');
        await Promise.resolve();
      });

      expect(vaultInput.value).toBe('Vault');
      expect(folderInput.value).toBe('AI/Chats');

      // Write #1 ('V') finishes and triggers an intermediate storage.onChanged echo
      const firstWrite = pendingWrites.shift()!;
      await act(async () => {
        firstWrite.resolve();
        emitStorageChange(SETTINGS_KEY, firstWrite.obj[SETTINGS_KEY]);
        await new Promise((r) => setTimeout(r, 0));
      });
      expect(vaultInput.value).toBe('Vault');
      expect(folderInput.value).toBe('AI/Chats');

      // Drain remaining writes ('Va', 'Vault', 'AI/Chats')
      while (pendingWrites.length > 0) {
        const w = pendingWrites.shift()!;
        await act(async () => {
          w.resolve();
          await new Promise((r) => setTimeout(r, 0));
        });
      }

      // Now simulate a delayed/stale IPC onChanged event carrying the first write ('V')
      // arriving AFTER all writes settled (pendingEditsRef === 0)
      await act(async () => {
        emitStorageChange(SETTINGS_KEY, firstWrite.obj[SETTINGS_KEY]);
        await new Promise((r) => setTimeout(r, 10));
      });

      expect(vaultInput.value).toBe('Vault');
      expect(folderInput.value).toBe('AI/Chats');

      // Genuine external storage change when idle should still sync to SettingsModal
      const externalUpdate = {
        ...DEFAULT_SETTINGS,
        obsidianVaultName: 'ExternalVault',
        obsidianFolderPrefix: 'External/Folder',
      };
      storageMap[SETTINGS_KEY] = externalUpdate;
      await act(async () => {
        emitStorageChange(SETTINGS_KEY, externalUpdate);
        await new Promise((r) => setTimeout(r, 10));
      });

      expect(vaultInput.value).toBe('ExternalVault');
      expect(folderInput.value).toBe('External/Folder');
    } finally {
      await act(async () => {
        root.unmount();
      });
      container.remove();
      (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = prevAct;
      (globalThis as { chrome?: unknown }).chrome = origChrome;
    }
  });

  it('3.3: embedText redacts secrets, semanticSearchConversations caches vectors in db.meta and ranks matches', async () => {
    const mockSecret = ['sk', 'proj', '1234567890abcdefghijklmnop'].join('-');
    const seenPayloads: string[] = [];

    const fetchSpy = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const urlStr = String(url);
      expect(urlStr).toContain(GEMINI_EMBEDDING_MODEL);
      expect(urlStr).not.toContain('text-embedding-004');
      expect(urlStr).not.toContain('key=');
      const headers = (init?.headers ?? {}) as Record<string, string>;
      expect(headers['x-goog-api-key']).toBe('gem_test_key');
      const bodyStr = String(init?.body ?? '');
      seenPayloads.push(bodyStr);
      const lower = bodyStr.toLowerCase();
      const vec = lower.includes('postgres') || lower.includes('sql')
        ? [1, 0]
        : [0, 1];
      return {
        ok: true,
        status: 200,
        json: async () => ({ embedding: { values: vec } }),
      };
    });
    const mockFetch = fetchSpy as unknown as typeof fetch;

    const queryVec = await embedText(
      `Find Postgres query with ${mockSecret}`,
      { provider: 'gemini', apiKey: 'gem_test_key' },
      mockFetch,
    );
    expect(queryVec).toEqual([1, 0]);
    expect(seenPayloads[0]).not.toContain(mockSecret);
    expect(seenPayloads[0]).toContain('[REDACTED_OPENAI_KEY]');

    const c1 = makeConv('c_sql', 'Postgres Indexing', 'Use GIN index on JSONB.');
    const c2 = makeConv('c_css', 'Tailwind Grid', 'Center cards with flex and grid.');
    const cEmpty = makeConv('c_empty', '   ', '   ');
    cEmpty.tags = [];

    const firstPass = await semanticSearchConversations(
      'postgres database index',
      [c2, cEmpty, c1],
      { provider: 'gemini', apiKey: 'gem_test_key' },
      { fetchImpl: mockFetch, database: testDb },
    );
    expect(firstPass[0]?.conversation.id).toBe('c_sql');
    expect(firstPass[0]?.score).toBeCloseTo(1);
    expect(firstPass).toHaveLength(1); // c2 orthogonal [0,1] has score 0; cEmpty skipped safely

    // Second pass should reuse cached embeddings for c1 & c2 (only 1 fetch call for query)
    const callsBefore = fetchSpy.mock.calls.length;
    await semanticSearchConversations(
      'sql indexing',
      [c2, c1],
      { provider: 'gemini', apiKey: 'gem_test_key' },
      { fetchImpl: mockFetch, database: testDb },
    );
    expect(fetchSpy.mock.calls.length - callsBefore).toBe(1);

    // Ensure >25 uncached threads (e.g., 30) are all scored in a single pass
    const thirty = Array.from({ length: 30 }, (_, i) =>
      makeConv(`c_batch_${i}`, i === 29 ? 'Postgres Final' : `Other ${i}`, i === 29 ? 'SQL' : 'CSS'),
    );
    const batchRes = await semanticSearchConversations(
      'postgres sql',
      thirty,
      { provider: 'gemini', apiKey: 'gem_test_key' },
      { fetchImpl: mockFetch, database: testDb },
    );
    expect(batchRes.some((r) => r.conversation.id === 'c_batch_29')).toBe(true);
  });

  it('3.4 & 3.3 UI: App exposes Unified All vs Filtered Bulk scope and BYOK AI Semantic search button', async () => {
    const storageMap: Record<string, unknown> = {};
    const origChrome = (globalThis as { chrome?: unknown }).chrome;
    const prevAct = (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean })
      .IS_REACT_ACT_ENVIRONMENT;
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

    (globalThis as { chrome: unknown }).chrome = {
      runtime: {
        id: 'test-ext',
        sendMessage: vi.fn().mockResolvedValue({ ok: true, supported: false, platform: null, url: null, title: null }),
        onMessage: { addListener: vi.fn(), removeListener: vi.fn() },
      },
      tabs: {
        onActivated: { addListener: vi.fn(), removeListener: vi.fn() },
        onUpdated: { addListener: vi.fn(), removeListener: vi.fn() },
      },
      storage: {
        local: {
          get: vi.fn(async (k: string) => ({ [k]: storageMap[k] })),
          set: vi.fn(async (obj: Record<string, unknown>) => Object.assign(storageMap, obj)),
          remove: vi.fn(async (k: string) => {
            delete storageMap[k];
          }),
        },
        onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
      },
    };

    const { db, vaultSearch: _unused } = await import('@/core/storage/db').then(async (d) => ({
      db: d.db,
      vaultSearch: (await import('@/core/search/indexer')).vaultSearch,
    }));
    const engine = new VaultSearchEngine(db);

    const added1 = await upsertConversation(
      {
        platform: 'claude',
        externalId: 'scope_1',
        url: 'https://claude.ai/chat/scope_1',
        title: 'Claude Rust Actor',
        model: 'Claude 3.7 Sonnet',
        hasCode: false,
        messages: [{ id: 'm1', role: 'user', contentMarkdown: 'Rust actors', timestamp: '2026-12-07T10:00:00.000Z', codeBlocks: [] }],
      },
      db,
    );
    const added2 = await upsertConversation(
      {
        platform: 'chatgpt',
        externalId: 'scope_2',
        url: 'https://chatgpt.com/c/scope_2',
        title: 'ChatGPT Docker',
        model: 'GPT-4o',
        hasCode: false,
        messages: [{ id: 'm2', role: 'user', contentMarkdown: 'Docker compose', timestamp: '2026-12-07T10:00:00.000Z', codeBlocks: [] }],
      },
      db,
    );
    await engine.rebuildIndex();
    await saveByokConfig({ provider: 'openai', apiKey: 'sk-test-byok-key' });

    const origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const bodyStr = String(init?.body ?? '').toLowerCase();
      const vec = bodyStr.includes('container') || bodyStr.includes('docker') ? [1, 0] : [0, 1];
      return {
        ok: true,
        status: 200,
        json: async () => ({ data: [{ embedding: vec }] }),
      } as Response;
    }) as typeof fetch;

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    try {
      await act(async () => {
        root.render(createElement(App));
        await new Promise((r) => setTimeout(r, 40));
      });

      // Filter to Claude only (1 of 2 conversations)
      const platformSelect = container.querySelector('select') as HTMLSelectElement;
      expect(platformSelect).not.toBeNull();
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(
          HTMLSelectElement.prototype,
          'value',
        )?.set;
        setter?.call(platformSelect, 'claude');
        platformSelect.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise((r) => setTimeout(r, 40));
      });

      // Open Bulk Export drawer and verify Bulk Export button count matches All Vault (2) vs Filtered (1)
      const bulkBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Bulk Export'),
      );
      expect(bulkBtn).toBeDefined();
      expect(bulkBtn!.textContent).toContain('Bulk Export (2)');
      await act(async () => {
        bulkBtn!.click();
      });

      expect(container.textContent).toContain('All Vault (2)');
      expect(container.textContent).toContain('Filtered (1)');
      expect(container.textContent).toContain('Obsidian Vault .zip (2 chats)');

      const filteredScopeBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Filtered (1)'),
      );
      await act(async () => {
        filteredScopeBtn!.click();
      });
      expect(bulkBtn!.textContent).toContain('Bulk Export (1)');
      expect(container.textContent).toContain('Obsidian Vault .zip (1 chats)');

      // Reset platform filter to All LLMs and run AI Semantic search for "containers"
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(
          HTMLSelectElement.prototype,
          'value',
        )?.set;
        setter?.call(platformSelect, '');
        platformSelect.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise((r) => setTimeout(r, 30));
      });

      const searchInput = container.querySelector('input[type="search"]') as HTMLInputElement;
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          'value',
        )?.set;
        setter?.call(searchInput, 'containers');
        searchInput.dispatchEvent(new Event('input', { bubbles: true }));
        searchInput.dispatchEvent(new Event('change', { bubbles: true }));
      });

      const aiBtn = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'AI',
      );
      expect(aiBtn).toBeDefined();
      await act(async () => {
        aiBtn!.click();
      });
      for (let attempt = 0; attempt < 30; attempt += 1) {
        if (!container.textContent?.includes('Ranking…') && container.textContent?.includes('100% match')) {
          break;
        }
        await act(async () => {
          await new Promise((r) => setTimeout(r, 25));
        });
      }

      expect(container.textContent).toContain('ChatGPT Docker');
      expect(container.textContent).toContain('100% match');

      // Typing while an AI semantic search request is in-flight must clear Ranking… without getting stuck
      let resolveSlowFetch!: (val: Response) => void;
      globalThis.fetch = vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            resolveSlowFetch = resolve;
          }),
      ) as typeof fetch;

      const aiBtn2 = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'AI',
      );
      expect(aiBtn2).toBeDefined();
      await act(async () => {
        aiBtn2!.click();
      });
      expect(container.textContent).toContain('Ranking…');

      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          'value',
        )?.set;
        setter?.call(searchInput, 'Rust');
        searchInput.dispatchEvent(new Event('input', { bubbles: true }));
        searchInput.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise((r) => setTimeout(r, 30));
      });
      expect(container.textContent).not.toContain('Ranking…');

      resolveSlowFetch({
        ok: true,
        status: 200,
        json: async () => ({ data: [{ embedding: [1, 0] }] }),
      } as Response);
      await act(async () => {
        await new Promise((r) => setTimeout(r, 20));
      });
      expect(container.textContent).not.toContain('Ranking…');
    } finally {
      globalThis.fetch = origFetch;
      await act(async () => {
        root.unmount();
      });
      container.remove();
      await db.conversations.delete(added1.conversation.id);
      await db.conversations.delete(added2.conversation.id);
      await db.meta.clear();
      (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = prevAct;
      (globalThis as { chrome?: unknown }).chrome = origChrome;
    }
  });

  it('3.5: buildSplitDiffRows pairs removed/added hunks and ComparePanel toggles Side-by-Side vs Unified', async () => {
    const lines = diffMarkdownLines('A\nOldLine\nC', 'A\nNewLine1\nNewLine2\nC');
    const rows = buildSplitDiffRows(lines);
    expect(rows).toEqual([
      { left: { kind: 'same', text: 'A' }, right: { kind: 'same', text: 'A' } },
      { left: { kind: 'removed', text: 'OldLine' }, right: { kind: 'added', text: 'NewLine1' } },
      { left: null, right: { kind: 'added', text: 'NewLine2' } },
      { left: { kind: 'same', text: 'C' }, right: { kind: 'same', text: 'C' } },
    ]);

    // Added-before-removed hunks also pair cleanly on one split row
    expect(
      buildSplitDiffRows([
        { kind: 'added', text: 'NewLine' },
        { kind: 'removed', text: 'OldLine' },
      ]),
    ).toEqual([
      { left: { kind: 'removed', text: 'OldLine' }, right: { kind: 'added', text: 'NewLine' } },
    ]);

    const prevAct = (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean })
      .IS_REACT_ACT_ENVIRONMENT;
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    try {
      const left = makeConv('cmp_l', 'Left', 'Line 1\nOld', 'claude');
      const right = makeConv('cmp_r', 'Right', 'Line 1\nNew', 'gemini');
      await act(async () => {
        root.render(
          createElement(ComparePanel, {
            conversations: [left, right],
            entitlements: getEntitlements(PRO_LICENSE),
            onClose: () => {},
          }),
        );
      });

      expect(container.textContent).toContain('CLAUDE (Base)');
      expect(container.textContent).toContain('GEMINI (Compare)');

      const unifiedBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Unified'),
      );
      expect(unifiedBtn).toBeDefined();
      await act(async () => {
        unifiedBtn!.click();
      });
      expect(container.textContent).not.toContain('CLAUDE (Base)');
      expect(container.textContent).toContain('- Old');
      expect(container.textContent).toContain('+ New');
    } finally {
      await act(async () => {
        root.unmount();
      });
      container.remove();
      (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = prevAct;
    }
  });

  it('quick-save rapid toggle resilience: chrome.storage.onChanged never leaves duplicate mounts, duplicate slash listeners, or stale timers', async () => {
    const storageMap: Record<string, unknown> = {
      [SETTINGS_KEY]: { ...DEFAULT_SETTINGS, showQuickSaveButton: true, slashCommandsEnabled: true },
    };
    const storageListeners = new Set<
      (changes: Record<string, { newValue?: unknown }>, areaName: string) => void
    >();
    let resolveInitialGet!: () => void;
    const initialGetGate = new Promise<void>((resolve) => {
      resolveInitialGet = resolve;
    });

    const origChrome = (globalThis as { chrome?: unknown }).chrome;
    (globalThis as { chrome: unknown }).chrome = {
      runtime: {
        id: 'test-ext',
        sendMessage: vi.fn().mockResolvedValue({ ok: true }),
        onMessage: { addListener: vi.fn(), removeListener: vi.fn() },
      },
      storage: {
        local: {
          get: vi.fn(async (k: string) => {
            await initialGetGate;
            return { [k]: storageMap[k] };
          }),
          set: vi.fn(async (obj: Record<string, unknown>) => Object.assign(storageMap, obj)),
        },
        onChanged: {
          addListener: vi.fn((fn) => storageListeners.add(fn)),
          removeListener: vi.fn((fn) => storageListeners.delete(fn)),
        },
      },
    };

    let activeSlashInstances = 0;
    const slashSpy = vi
      .spyOn(slashPaletteModule, 'initSlashCommandPalette')
      .mockImplementation(() => {
        activeSlashInstances += 1;
        let cleaned = false;
        return () => {
          if (!cleaned) {
            cleaned = true;
            activeSlashInstances -= 1;
          }
        };
      });

    const mockAdapter: PlatformAdapter = {
      platform: 'chatgpt',
      matchesUrl: () => true,
      detectConversation: () => false,
      getMetadata: () => ({ externalId: 't1', url: 'https://chatgpt.com/c/t1', title: 'Test', model: null }),
      extractMessages: () => [],
      capture: () => ({
        platform: 'chatgpt',
        externalId: 't1',
        url: 'https://chatgpt.com/c/t1',
        title: 'Test',
        model: null,
        hasCode: false,
        messages: [],
        capturedAt: new Date().toISOString(),
      }),
    };

    const emitSettings = (patch: Partial<VaultSettings>) => {
      const next = { ...DEFAULT_SETTINGS, ...patch };
      storageMap[SETTINGS_KEY] = next;
      for (const listener of storageListeners) {
        listener({ [SETTINGS_KEY]: { newValue: next } }, 'local');
      }
    };

    let cleanup: (() => void) | null = null;
    try {
      const initPromise = initContentEnhancements(mockAdapter);

      // Even BEFORE initial getSettings() finishes, a storage.onChanged toggle must be respected
      // and must not be overwritten when stale getSettings() resolves later.
      emitSettings({ showQuickSaveButton: false, slashCommandsEnabled: false });
      resolveInitialGet();
      cleanup = await initPromise;

      expect(document.querySelectorAll('#vaultai-quick-save-host')).toHaveLength(0);
      expect(activeSlashInstances).toBe(0);

      // Rapidly toggle on -> off -> on -> on -> off -> on
      emitSettings({ showQuickSaveButton: true, slashCommandsEnabled: true });
      emitSettings({ showQuickSaveButton: false, slashCommandsEnabled: false });
      emitSettings({ showQuickSaveButton: true, slashCommandsEnabled: true });
      emitSettings({ showQuickSaveButton: true, slashCommandsEnabled: true });
      emitSettings({ showQuickSaveButton: false, slashCommandsEnabled: false });
      emitSettings({ showQuickSaveButton: true, slashCommandsEnabled: true });

      expect(document.querySelectorAll('#vaultai-quick-save-host')).toHaveLength(1);
      expect(activeSlashInstances).toBe(1);

      // Toggle off cleans up cleanly
      emitSettings({ showQuickSaveButton: false, slashCommandsEnabled: false });
      expect(document.querySelectorAll('#vaultai-quick-save-host')).toHaveLength(0);
      expect(activeSlashInstances).toBe(0);
    } finally {
      cleanup?.();
      slashSpy.mockRestore();
      document.getElementById('vaultai-quick-save-host')?.remove();
      (globalThis as { chrome?: unknown }).chrome = origChrome;
    }
  });

  it('quick-save unmount mid-save never schedules a stale resetTimer or mutates detached button DOM', async () => {
    const storageMap: Record<string, unknown> = {
      [SETTINGS_KEY]: { ...DEFAULT_SETTINGS, showQuickSaveButton: true, slashCommandsEnabled: false },
    };
    const storageListeners = new Set<
      (changes: Record<string, { newValue?: unknown }>, areaName: string) => void
    >();
    let resolveSendMessage!: (val: { ok: boolean }) => void;
    const sendMessageMock = vi.fn(
      () =>
        new Promise<{ ok: boolean }>((resolve) => {
          resolveSendMessage = resolve;
        }),
    );

    const origChrome = (globalThis as { chrome?: unknown }).chrome;
    (globalThis as { chrome: unknown }).chrome = {
      runtime: {
        id: 'test-ext',
        sendMessage: sendMessageMock,
        onMessage: { addListener: vi.fn(), removeListener: vi.fn() },
      },
      storage: {
        local: {
          get: vi.fn(async (k: string) => ({ [k]: storageMap[k] })),
          set: vi.fn(async (obj: Record<string, unknown>) => Object.assign(storageMap, obj)),
        },
        onChanged: {
          addListener: vi.fn((fn) => storageListeners.add(fn)),
          removeListener: vi.fn((fn) => storageListeners.delete(fn)),
        },
      },
    };

    const mockAdapter: PlatformAdapter = {
      platform: 'claude',
      matchesUrl: () => true,
      detectConversation: () => true,
      getMetadata: () => ({ externalId: 't_mid', url: 'https://claude.ai/chat/t_mid', title: 'Test', model: null }),
      extractMessages: () => [
        { id: 'm1', role: 'user', contentMarkdown: 'Hi', timestamp: '2026-12-07T00:00:00.000Z', codeBlocks: [] },
      ],
      capture: () => ({
        platform: 'claude',
        externalId: 't_mid',
        url: 'https://claude.ai/chat/t_mid',
        title: 'Test',
        model: null,
        hasCode: false,
        messages: [
          { id: 'm1', role: 'user', contentMarkdown: 'Hi', timestamp: '2026-12-07T00:00:00.000Z', codeBlocks: [] },
        ],
        capturedAt: new Date().toISOString(),
      }),
    };

    const emitSettings = (patch: Partial<VaultSettings>) => {
      const next = { ...DEFAULT_SETTINGS, ...patch };
      storageMap[SETTINGS_KEY] = next;
      for (const listener of storageListeners) {
        listener({ [SETTINGS_KEY]: { newValue: next } }, 'local');
      }
    };

    let cleanup: (() => void) | null = null;
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');
    try {
      cleanup = await initContentEnhancements(mockAdapter);
      const host = document.getElementById('vaultai-quick-save-host');
      expect(host).not.toBeNull();
      const saveBtn = host!.shadowRoot?.querySelector('.save-btn') as HTMLButtonElement | null;
      expect(saveBtn).not.toBeNull();

      saveBtn!.click();
      for (let i = 0; i < 10 && sendMessageMock.mock.calls.length === 0; i += 1) {
        await new Promise((r) => setTimeout(r, 5));
      }
      expect(sendMessageMock).toHaveBeenCalledTimes(1);
      expect(saveBtn!.textContent).toBe('Saving…');

      const resetTimersBeforeUnmount = setTimeoutSpy.mock.calls.filter((c) => c[1] === 2200).length;
      emitSettings({ showQuickSaveButton: false, slashCommandsEnabled: false });
      expect(document.getElementById('vaultai-quick-save-host')).toBeNull();

      resolveSendMessage({ ok: true });
      await new Promise((r) => setTimeout(r, 10));

      const resetTimersAfterUnmount = setTimeoutSpy.mock.calls.filter((c) => c[1] === 2200).length;
      expect(resetTimersAfterUnmount).toBe(resetTimersBeforeUnmount);
      expect(saveBtn!.textContent).toBe('Saving…');
    } finally {
      setTimeoutSpy.mockRestore();
      cleanup?.();
      document.getElementById('vaultai-quick-save-host')?.remove();
      (globalThis as { chrome?: unknown }).chrome = origChrome;
    }
  });

  it('FIX-01 & FIX-03: requests optional host permissions on-demand for Notion & BYOK and handles decline cleanly', async () => {
    const storageMap: Record<string, unknown> = {};
    const grantedOrigins = new Set<string>();
    let allowNextRequest = false;
    const containsSpy = vi.fn(async ({ origins }: { origins?: string[] }) =>
      Boolean(origins?.every((o) => grantedOrigins.has(o))),
    );
    const requestSpy = vi.fn(async ({ origins }: { origins?: string[] }) => {
      if (allowNextRequest && origins) {
        origins.forEach((o) => grantedOrigins.add(o));
        return true;
      }
      return false;
    });

    const origChrome = (globalThis as { chrome?: unknown }).chrome;
    const prevAct = (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean })
      .IS_REACT_ACT_ENVIRONMENT;
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

    (globalThis as { chrome: unknown }).chrome = {
      storage: {
        local: {
          get: vi.fn(async (k: string) => ({ [k]: storageMap[k] })),
          set: vi.fn(async (obj: Record<string, unknown>) => Object.assign(storageMap, obj)),
          remove: vi.fn(async (k: string) => {
            delete storageMap[k];
          }),
        },
      },
      permissions: {
        contains: containsSpy,
        request: requestSpy,
      },
    };

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    const setInputValue = (input: HTMLInputElement, val: string) => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(input, val);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    };

    try {
      await act(async () => {
        root.render(
          createElement(SettingsModal, {
            license: PRO_LICENSE,
            entitlements: getEntitlements(PRO_LICENSE),
            onLicenseChanged: () => {},
            onVaultImported: () => {},
            onClose: () => {},
          }),
        );
        await new Promise((r) => setTimeout(r, 15));
      });

      const notionTokenInput = container.querySelector(
        'input[placeholder*="Notion Integration Token"]',
      ) as HTMLInputElement;
      const notionDbInput = container.querySelector(
        'input[placeholder="Notion Database ID"]',
      ) as HTMLInputElement;
      const saveNotionBtn = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Save Notion Config',
      ) as HTMLButtonElement;

      // 1. Declining Notion permission shows clean error and does NOT save config
      await act(async () => {
        setInputValue(notionTokenInput, 'ntn_test_token');
        setInputValue(notionDbInput, 'db_test_123');
      });
      await act(async () => {
        saveNotionBtn.click();
        await new Promise((r) => setTimeout(r, 10));
      });
      expect(containsSpy).not.toHaveBeenCalled();
      expect(requestSpy).toHaveBeenCalledWith({ origins: ['https://api.notion.com/*'] });
      expect(container.textContent).toContain('Host permission for https://api.notion.com/* was declined');
      expect(await getNotionConfig()).toBeNull();

      // 2. Granting Notion permission saves config cleanly
      allowNextRequest = true;
      await act(async () => {
        saveNotionBtn.click();
        await new Promise((r) => setTimeout(r, 10));
      });
      expect(await getNotionConfig()).toEqual({
        token: 'ntn_test_token',
        databaseId: 'db_test_123',
      });

      // 3. Clearing Notion config does NOT trigger chrome.permissions.request
      const reqCountAfterNotion = requestSpy.mock.calls.length;
      await act(async () => {
        setInputValue(notionTokenInput, '');
        setInputValue(notionDbInput, '');
      });
      await act(async () => {
        saveNotionBtn.click();
        await new Promise((r) => setTimeout(r, 10));
      });
      expect(requestSpy.mock.calls.length).toBe(reqCountAfterNotion);

      // 4. BYOK Gemini permission decline blocks save; grant saves key; OpenAI requests api.openai.com
      const byokInput = container.querySelector(
        'input[placeholder="BYOK API Key"]',
      ) as HTMLInputElement;
      const saveByokBtn = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Save BYOK Key',
      ) as HTMLButtonElement;

      allowNextRequest = false;
      await act(async () => {
        setInputValue(byokInput, 'AIza_test_key');
      });
      await act(async () => {
        saveByokBtn.click();
        await new Promise((r) => setTimeout(r, 10));
      });
      expect(requestSpy).toHaveBeenCalledWith({
        origins: ['https://generativelanguage.googleapis.com/*'],
      });
      expect(container.textContent).toContain(
        'Host permission for https://generativelanguage.googleapis.com/* was declined',
      );
      expect(await getByokConfig()).toBeNull();

      allowNextRequest = true;
      await act(async () => {
        saveByokBtn.click();
        await new Promise((r) => setTimeout(r, 10));
      });
      expect(await getByokConfig()).toEqual({ provider: 'gemini', apiKey: 'AIza_test_key' });

      // 4b. Switching BYOK provider to OpenAI requests https://api.openai.com/* on-demand
      const providerSelect = container.querySelector('select') as HTMLSelectElement;
      expect(providerSelect).toBeDefined();
      allowNextRequest = false;
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
        setter?.call(providerSelect, 'openai');
        providerSelect.dispatchEvent(new Event('change', { bubbles: true }));
        setInputValue(byokInput, 'sk-openai-test-key');
      });
      await act(async () => {
        saveByokBtn.click();
        await new Promise((r) => setTimeout(r, 10));
      });
      expect(requestSpy).toHaveBeenCalledWith({
        origins: ['https://api.openai.com/*'],
      });
      expect(container.textContent).toContain(
        'Host permission for https://api.openai.com/* was declined',
      );
      expect(await getByokConfig()).toEqual({ provider: 'gemini', apiKey: 'AIza_test_key' });

      allowNextRequest = true;
      await act(async () => {
        saveByokBtn.click();
        await new Promise((r) => setTimeout(r, 10));
      });
      expect(await getByokConfig()).toEqual({ provider: 'openai', apiKey: 'sk-openai-test-key' });

      // 5. ConversationDetail Notion push & AI Tag check permissions before fetch when revoked
      grantedOrigins.delete('https://api.notion.com/*');
      grantedOrigins.delete('https://api.openai.com/*');
      await saveNotionConfig({ token: 'ntn_live', databaseId: 'db_live' });
      allowNextRequest = false;
      const origFetch = globalThis.fetch;
      const fetchSpy = vi.fn() as unknown as typeof fetch;
      globalThis.fetch = fetchSpy;

      try {
        await act(async () => {
          root.render(
            createElement(ConversationDetail, {
              conversation: makeConv('c_not_perm', 'Notion Perm', 'Test'),
              folders: [],
              entitlements: getEntitlements(PRO_LICENSE),
              defaultFrontmatter: true,
              onUpdated: () => {},
              onOpenUpgrade: () => {},
              onBack: () => {},
            }),
          );
          await new Promise((r) => setTimeout(r, 10));
        });

        const notionPushBtn = Array.from(container.querySelectorAll('button')).find(
          (b) => b.textContent?.trim() === 'Notion',
        ) as HTMLButtonElement;
        expect(notionPushBtn).toBeDefined();
        await act(async () => {
          notionPushBtn.click();
          await new Promise((r) => setTimeout(r, 10));
        });
        expect(fetchSpy).not.toHaveBeenCalled();
        expect(container.textContent).toContain('Host permission for https://api.notion.com/* was declined');

        const aiTagBtn = Array.from(container.querySelectorAll('button')).find(
          (b) => b.textContent?.trim() === 'AI Tag',
        ) as HTMLButtonElement;
        expect(aiTagBtn).toBeDefined();
        await act(async () => {
          aiTagBtn.click();
          await new Promise((r) => setTimeout(r, 10));
        });
        expect(fetchSpy).not.toHaveBeenCalled();
        expect(container.textContent).toContain('Host permission for https://api.openai.com/* was declined');
      } finally {
        globalThis.fetch = origFetch;
      }
    } finally {
      await act(async () => {
        root.unmount();
      });
      container.remove();
      (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = prevAct;
      (globalThis as { chrome?: unknown }).chrome = origChrome;
    }
  });

  it('FIX-04: isDodoTestMode returns false in production live Dodo config', () => {
    expect(isDodoTestMode()).toBe(false);
  });
});
