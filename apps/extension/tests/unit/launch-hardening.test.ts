import 'fake-indexeddb/auto';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import JSZip from 'jszip';
import { db } from '@/core/storage/db';
import { vaultSearch } from '@/core/search/indexer';
import { getEntitlements } from '@/core/licensing/entitlements';
import { DEFAULT_SETTINGS, SETTINGS_KEY, getSettings } from '@/core/storage/settings';
import {
  DEFAULT_LICENSE_STATE,
  DODO_CONFIG,
  activateLicenseKey,
  deactivateLicenseKey,
  forceClearLocalLicenseState,
  validateCachedLicense,
} from '@/core/licensing/dodo';
import {
  DODO_HOST_ORIGIN,
  hasOptionalHostPermission,
  requestOptionalHostPermission,
} from '@/core/security/permissions';
import {
  clearPersistedSyncDirectory,
  getOrPickSyncDirectory,
} from '@/core/exporters/obsidian-fs';
import {
  BYOK_STORAGE_KEY,
  GEMINI_EMBEDDING_MODEL,
  MAX_SEMANTIC_CANDIDATES,
  embedText,
  getByokConfig,
  semanticSearchConversations,
  suggestTitleAndTags,
} from '@/core/ai/byok';
import { getNotionConfig } from '@/core/integrations/notion';
import { decryptVaultBackup } from '@/core/crypto/encrypted-backup';
import { isActivelyStreaming } from '@/core/adapters/dom-utils';
import { redactConversation, redactSecretsAndPii } from '@/core/security/redactor';
import {
  loadPrintJob,
  openPdfPrintTab,
  savePrintJob,
} from '@/core/exporters/print-job';
import { buildConversationDocxBlob } from '@/core/exporters/docx';
import { PROMPTS_STORAGE_KEY } from '@/core/prompts/template';
import { syncRemoteSelectorConfig } from '@/core/adapters/remote-config';
import { formatTocLabel, splitMarkdownTableRow } from '@/entrypoints/print/PrintView';
import { SettingsModal } from '@/entrypoints/sidepanel/components/SettingsModal';
import { ConversationDetail } from '@/entrypoints/sidepanel/components/ConversationDetail';
import { PromptsPanel } from '@/entrypoints/sidepanel/components/PromptsPanel';
import { App as SidepanelApp } from '@/entrypoints/sidepanel/App';
import type { Conversation, LicenseState } from '@/core/schema/conversation';

const LICENSE_STORAGE_KEY = 'vaultai_license_state_v1';
const NOTION_CONFIG_KEY = 'vaultai_notion_config_v1';

function makeConv(
  id: string,
  title: string,
  content: string,
  opts: Partial<Conversation> = {},
): Conversation {
  const now = '2026-12-08T10:00:00.000Z';
  return {
    id,
    platform: opts.platform ?? 'chatgpt',
    externalId: opts.externalId ?? `ext_${id}`,
    url: opts.url ?? `https://chatgpt.com/c/${id}`,
    title,
    model: opts.model ?? null,
    folderId: opts.folderId ?? null,
    tags: opts.tags ?? ['test'],
    pinned: opts.pinned ?? false,
    createdAt: opts.createdAt ?? now,
    updatedAt: opts.updatedAt ?? now,
    hasCode: opts.hasCode ?? false,
    messages: opts.messages ?? [
      {
        id: `${id}-m1`,
        role: 'user',
        contentMarkdown: 'Prompt question',
        codeBlocks: [],
        timestamp: now,
      },
      {
        id: `${id}-m2`,
        role: 'assistant',
        contentMarkdown: content,
        codeBlocks: [],
        timestamp: now,
      },
    ],
  };
}

function setupMockChrome(initialStorage: Record<string, unknown> = {}) {
  const storageMap: Record<string, unknown> = { ...initialStorage };
  const containsSpy = vi.fn(async () => false);
  const requestSpy = vi.fn(async () => true);

  const mockChrome = {
    runtime: {
      id: 'test-ext-id',
      getURL: (p: string) => `chrome-extension://test-ext-id/${p.replace(/^\//, '')}`,
      sendMessage: vi.fn(async () => ({
        ok: true,
        supported: false,
        platform: null,
        url: null,
        title: null,
      })),
      onMessage: {
        addListener: vi.fn(),
        removeListener: vi.fn(),
      },
    },
    storage: {
      local: {
        get: vi.fn(async (key?: string | string[] | Record<string, unknown> | null) => {
          if (!key) return { ...storageMap };
          if (typeof key === 'string') {
            return key in storageMap ? { [key]: storageMap[key] } : {};
          }
          if (Array.isArray(key)) {
            const out: Record<string, unknown> = {};
            for (const k of key) {
              if (k in storageMap) out[k] = storageMap[k];
            }
            return out;
          }
          return { ...storageMap };
        }),
        set: vi.fn(async (items: Record<string, unknown>) => {
          Object.assign(storageMap, items);
        }),
        remove: vi.fn(async (keys: string | string[]) => {
          for (const k of Array.isArray(keys) ? keys : [keys]) {
            delete storageMap[k];
          }
        }),
      },
      onChanged: {
        addListener: vi.fn(),
        removeListener: vi.fn(),
      },
    },
    permissions: {
      contains: containsSpy,
      request: requestSpy,
    },
    tabs: {
      query: vi.fn(async () => []),
      create: vi.fn(async () => ({})),
      onActivated: {
        addListener: vi.fn(),
        removeListener: vi.fn(),
      },
      onUpdated: {
        addListener: vi.fn(),
        removeListener: vi.fn(),
      },
    },
  };

  (globalThis as { chrome?: unknown }).chrome = mockChrome;
  return { mockChrome, storageMap, containsSpy, requestSpy };
}

describe('Pre-Launch Hardening & Regression Suite (Phases 1-3)', () => {
  const origChrome = (globalThis as { chrome?: unknown }).chrome;
  const origFetch = globalThis.fetch;

  beforeEach(async () => {
    await db.conversations.clear();
    await db.folders.clear();
    await db.meta.clear();
    await clearPersistedSyncDirectory();
  });

  afterEach(() => {
    (globalThis as { chrome?: unknown }).chrome = origChrome;
    globalThis.fetch = origFetch;
    vi.restoreAllMocks();
  });

  it('P0-1: checkout redirect URLs properly encode redirect_url without mixed literal slashes', () => {
    for (const url of [
      DODO_CONFIG.checkoutMonthly,
      DODO_CONFIG.checkoutAnnual,
      DODO_CONFIG.checkoutLifetime,
    ]) {
      expect(url).toContain('redirect_url=https%3A%2F%2Fvaultai.itsstoic.online%2Fwelcome');
      expect(url).not.toContain('redirect_url=https://');
    }
  });

  it('P0-1: validateCachedLicense fails closed on malformed 200 OK payloads and never extends grace window', async () => {
    const threeDaysAgoIso = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
    const fourDaysFutureIso = new Date(Date.now() + 4 * 24 * 60 * 60 * 1000).toISOString();
    const initialState: LicenseState = {
      tier: 'pro',
      licenseKey: 'VLT-1234-5678',
      instanceId: 'inst_123',
      lastValidatedAt: threeDaysAgoIso,
      graceExpiresAt: fourDaysFutureIso,
    };

    const { storageMap } = setupMockChrome({
      [LICENSE_STORAGE_KEY]: initialState,
    });

    // Malformed 200 OK payload (missing boolean `valid`)
    const malformedFetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ status: 'active' }),
    })) as unknown as typeof fetch;

    const malformedRes = await validateCachedLicense(malformedFetch);
    expect(malformedRes.tier).toBe('pro'); // Still inside existing 7-day grace
    expect(malformedRes.lastValidatedAt).toBe(threeDaysAgoIso); // Did NOT extend grace!
    expect(malformedRes.graceExpiresAt).toBe(fourDaysFutureIso);

    // Explicit { valid: true } refreshes lastValidatedAt and graceExpiresAt
    const validFetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ valid: true }),
    })) as unknown as typeof fetch;

    const validRes = await validateCachedLicense(validFetch);
    expect(validRes.tier).toBe('pro');
    expect(Date.parse(validRes.lastValidatedAt ?? '')).toBeGreaterThan(Date.parse(threeDaysAgoIso));
    expect(
      Date.parse((storageMap[LICENSE_STORAGE_KEY] as LicenseState).graceExpiresAt ?? ''),
    ).toBeGreaterThan(Date.parse(fourDaysFutureIso));

    // Explicit { valid: false } revokes Pro access cleanly
    const revokedFetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ valid: false }),
    })) as unknown as typeof fetch;

    const revokedRes = await validateCachedLicense(revokedFetch);
    expect(revokedRes.tier).toBe('free');
    expect((storageMap[LICENSE_STORAGE_KEY] as LicenseState).tier).toBe('free');
  });

  it('P0-1: activateLicenseKey rejects malformed 200 OK payloads without persisting invalid Pro state', async () => {
    setupMockChrome();
    const badFetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ unexpected: true }),
    })) as unknown as typeof fetch;

    await expect(activateLicenseKey('VLT-BAD-RESP', badFetch)).rejects.toThrow(
      /invalid activation payload/i,
    );
  });

  it('P0-1: deactivateLicenseKey preserves local state on server error and exposes forceClearLocalLicenseState + SettingsModal fallback', async () => {
    const initialState: LicenseState = {
      tier: 'lifetime',
      licenseKey: 'VLT-LIVE-9999',
      instanceId: 'inst_live',
      lastValidatedAt: new Date().toISOString(),
      graceExpiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
    };

    const { storageMap } = setupMockChrome({
      [LICENSE_STORAGE_KEY]: initialState,
    });

    const failingFetch = vi.fn(async () => ({
      ok: false,
      status: 502,
      text: async () => 'Bad Gateway',
    })) as unknown as typeof fetch;

    await expect(deactivateLicenseKey(failingFetch)).rejects.toThrow(
      /Bad Gateway/,
    );
    expect((storageMap[LICENSE_STORAGE_KEY] as LicenseState).tier).toBe('lifetime');

    // SettingsModal UI shows Force clear local state anyway fallback when deactivate fails
    globalThis.fetch = failingFetch;
    const prevAct = (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const onLicenseChanged = vi.fn();

    try {
      await act(async () => {
        root.render(
          React.createElement(SettingsModal, {
            license: initialState,
            entitlements: getEntitlements(initialState),
            onLicenseChanged,
            onVaultImported: () => {},
            onClose: () => {},
          }),
        );
        await new Promise((r) => setTimeout(r, 15));
      });

      const deactBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Deactivate This Browser'),
      ) as HTMLButtonElement;
      expect(deactBtn).toBeDefined();

      await act(async () => {
        deactBtn.click();
        await new Promise((r) => setTimeout(r, 15));
      });

      expect(container.textContent).toContain('Force clear local state anyway');
      expect((storageMap[LICENSE_STORAGE_KEY] as LicenseState).tier).toBe('lifetime');

      const forceBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Force clear local state anyway'),
      ) as HTMLButtonElement;
      await act(async () => {
        forceBtn.click();
        await new Promise((r) => setTimeout(r, 15));
      });
      expect((storageMap[LICENSE_STORAGE_KEY] as LicenseState).tier).toBe('free');
      expect(onLicenseChanged).toHaveBeenCalled();

      // Re-render as free user to verify fixed pricing copy
      await act(async () => {
        root.render(
          React.createElement(SettingsModal, {
            license: DEFAULT_LICENSE_STATE,
            entitlements: getEntitlements(DEFAULT_LICENSE_STATE),
            onLicenseChanged,
            onVaultImported: () => {},
            onClose: () => {},
          }),
        );
        await new Promise((r) => setTimeout(r, 15));
      });
      expect(container.textContent).not.toContain('raise Pro to $19/yr');
    } finally {
      await act(async () => {
        root.unmount();
      });
      container.remove();
      (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = prevAct;
    }

    // Also verify standalone helper
    storageMap[LICENSE_STORAGE_KEY] = initialState;
    const cleared = await forceClearLocalLicenseState();
    expect(cleared.tier).toBe('free');
    expect((storageMap[LICENSE_STORAGE_KEY] as LicenseState).tier).toBe('free');
  });

  it('P0-2: requestOptionalHostPermission, Push to Notion, and Obsidian picker preserve user gesture cleanly', async () => {
    const callOrder: string[] = [];
    const { mockChrome } = setupMockChrome({
      [NOTION_CONFIG_KEY]: { token: 'ntn_abc', databaseId: 'db_xyz' },
    });

    mockChrome.permissions.contains = vi.fn(async () => {
      callOrder.push('contains');
      return true;
    });
    mockChrome.permissions.request = vi.fn(async () => {
      callOrder.push('request');
      return false;
    });
    mockChrome.storage.local.get = vi.fn(async () => {
      callOrder.push('storage.get');
      return { [NOTION_CONFIG_KEY]: { token: 'ntn_abc', databaseId: 'db_xyz' } };
    });

    await expect(
      requestOptionalHostPermission(DODO_HOST_ORIGIN, 'Dodo Payments licensing'),
    ).rejects.toThrow(/declined/);
    expect(callOrder).toEqual(['request']); // Never awaited contains() before request()!
    expect(await hasOptionalHostPermission(DODO_HOST_ORIGIN)).toBe(true);

    // Push to Notion in ConversationDetail calls permissions.request() BEFORE storage.get()
    callOrder.length = 0;
    const proState: LicenseState = {
      tier: 'pro',
      licenseKey: 'PRO-KEY',
      instanceId: 'inst_1',
      lastValidatedAt: new Date().toISOString(),
      graceExpiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
    };
    const prevAct = (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    try {
      await act(async () => {
        root.render(
          React.createElement(ConversationDetail, {
            conversation: makeConv('notion_1', 'Notion Test', 'Body'),
            folders: [],
            entitlements: getEntitlements(proState),
            defaultFrontmatter: true,
            onOpenUpgrade: () => {},
            onBack: () => {},
            onUpdated: () => {},
            onDelete: async () => {},
          }),
        );
        await new Promise((r) => setTimeout(r, 15));
      });

      const notionBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.trim().startsWith('Notion'),
      ) as HTMLButtonElement;
      expect(notionBtn).toBeDefined();
      callOrder.length = 0;
      await act(async () => {
        notionBtn.click();
        await new Promise((r) => setTimeout(r, 15));
      });

      expect(callOrder[0]).toBe('request');
      // P0-5: Dead `(Pro)` label removed from BYOK AI Tag
      expect(container.textContent).not.toContain('AI Tag (Pro)');
    } finally {
      await act(async () => {
        root.unmount();
      });
      container.remove();
      (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = prevAct;
    }

    // Obsidian picker calls showDirectoryPicker synchronously with zero IndexedDB await, and caches handle
    const pickCalls: string[] = [];
    const origIdb = (globalThis as { indexedDB?: unknown }).indexedDB;
    const fakeHandle = {
      name: 'ObsidianVault',
      kind: 'directory',
      queryPermission: vi.fn(async () => 'granted'),
      requestPermission: vi.fn(async () => 'granted'),
    };
    (globalThis as { showDirectoryPicker?: unknown }).showDirectoryPicker = vi.fn(async () => {
      pickCalls.push('showDirectoryPicker');
      return fakeHandle;
    });
    (globalThis as { indexedDB?: unknown }).indexedDB = {
      open: vi.fn(() => {
        pickCalls.push('indexedDB.open');
        const req: Record<string, unknown> = {};
        queueMicrotask(() => {
          (req.onerror as (() => void) | undefined)?.();
        });
        return req;
      }),
    };

    try {
      const h1 = await getOrPickSyncDirectory({ forceRepick: false });
      expect(h1).toBe(fakeHandle);
      expect(pickCalls[0]).toBe('showDirectoryPicker');

      // Second call reuses in-memory cached verified handle without re-opening picker
      const h2 = await getOrPickSyncDirectory({ forceRepick: false });
      expect(h2).toBe(fakeHandle);
      expect(pickCalls.filter((x) => x === 'showDirectoryPicker').length).toBe(1);
    } finally {
      (globalThis as { indexedDB?: unknown }).indexedDB = origIdb;
      delete (globalThis as { showDirectoryPicker?: unknown }).showDirectoryPicker;
    }
  });

  it('P0-7 & P1-1: Gemini uses gemini-embedding-001 + x-goog-api-key header, validates Zod storage, and caps PBKDF2 iterations', async () => {
    expect(GEMINI_EMBEDDING_MODEL).toBe('gemini-embedding-001');

    const mockFetch = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => ({
      ok: true,
      status: 200,
      json: async () => ({
        embedding: { values: [1, 0] },
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    suggestedTitle: 'Clean Title',
                    suggestedTags: ['ts', 'api'],
                  }),
                },
              ],
            },
          },
        ],
      }),
    }));

    await embedText('hello', { provider: 'gemini', apiKey: 'AIzaTestSecretHeader' }, mockFetch as never);
    const [embUrl, embInit] = mockFetch.mock.calls[0]!;
    expect(String(embUrl)).toContain('gemini-embedding-001:embedContent');
    expect(String(embUrl)).not.toContain('key=');
    expect((embInit?.headers as Record<string, string>)['x-goog-api-key']).toBe(
      'AIzaTestSecretHeader',
    );

    const suggested = await suggestTitleAndTags(
      makeConv('s1', 'Old', 'Discussing TS APIs'),
      { provider: 'gemini', apiKey: 'AIzaTestSecretHeader' },
      mockFetch as never,
    );
    expect(suggested.suggestedTitle).toBe('Clean Title');
    const [genUrl, genInit] = mockFetch.mock.calls[1]!;
    expect(String(genUrl)).not.toContain('key=');
    expect((genInit?.headers as Record<string, string>)['x-goog-api-key']).toBe(
      'AIzaTestSecretHeader',
    );

    // onTruncated callback fires when vault exceeds MAX_SEMANTIC_CANDIDATES
    const many = Array.from({ length: MAX_SEMANTIC_CANDIDATES + 5 }, (_, i) =>
      makeConv(`c-${i}`, `Title ${i}`, `Body content ${i}`),
    );
    let truncatedInfo: { scanned: number; total: number } | null = null;
    await semanticSearchConversations('body content', many, {
      provider: 'gemini',
      apiKey: 'AIzaTestSecretHeader',
    }, {
      fetchImpl: mockFetch as never,
      onTruncated: (info) => {
        truncatedInfo = info;
      },
    });
    expect(truncatedInfo).toEqual({
      scanned: MAX_SEMANTIC_CANDIDATES,
      total: MAX_SEMANTIC_CANDIDATES + 5,
    });

    // Corrupted storage falls back cleanly to null via Zod schemas
    setupMockChrome({
      [BYOK_STORAGE_KEY]: { provider: 'invalid-provider', apiKey: 123 },
      [NOTION_CONFIG_KEY]: { token: 'only-token' },
      vaultai_active_print_job: 'not-a-print-job',
    });
    expect(await getByokConfig()).toBeNull();
    expect(await getNotionConfig()).toBeNull();
    expect(await loadPrintJob()).toBeNull();

    // PBKDF2 DoS cap rejects > 2,000,000 iterations
    const dosEnvelope = {
      format: 'vaultai-encrypted-backup-v1',
      kdf: 'PBKDF2-SHA256',
      iterations: 50_000_000,
      cipher: 'AES-256-GCM',
      saltBase64: 'AAAAAAAAAAAAAAAAAAAA',
      ivBase64: 'AAAAAAAAAAAAAAAA',
      ciphertextBase64: 'AAAAAAAAAAAAAAAAAAAA',
      createdAt: new Date().toISOString(),
    };
    await expect(decryptVaultBackup(dosEnvelope, 'passphrase123')).rejects.toThrow(
      /2000000|too_big|less than or equal/i,
    );
  });

  it('P1-2: isActivelyStreaming detects streaming DOM, Turn Picker prunes stale IDs, and Redactor fixes FP/FN & double-counting', async () => {
    document.body.innerHTML = '';
    const stopBtn = document.createElement('button');
    stopBtn.setAttribute('aria-label', 'Stop generating');
    document.body.appendChild(stopBtn);
    expect(isActivelyStreaming(document)).toBe(true);
    stopBtn.remove();
    expect(isActivelyStreaming(document)).toBe(false);

    // Redactor FP/FN fixes
    const gitText =
      'Clone git@github.com:org/repo.git or ssh://git@gitlab.com/team/app.git and email alice@company.com';
    const gitRes = redactSecretsAndPii(gitText);
    expect(gitRes.text).toContain('git@github.com:org/repo.git');
    expect(gitRes.text).toContain('ssh://git@gitlab.com/team/app.git');
    expect(gitRes.text).toContain('[REDACTED_EMAIL]');

    const phoneText =
      'Epoch 1733664000 and ID 1733664000123 stay; call +44 20 7946 0958 or (415) 555-0192';
    const phoneRes = redactSecretsAndPii(phoneText, { redactPhones: true });
    expect(phoneRes.text).toContain('1733664000');
    expect(phoneRes.text).toContain('1733664000123');
    expect(phoneRes.text).not.toContain('7946 0958');
    expect(phoneRes.text).not.toContain('555-0192');

    const envToken = ['sbp', '1234567890abcdefghijklmnop'].join('_');
    const envJson = `{"api_secret": "super_hidden_value_12345", "supabase": "${envToken}"}`;
    const envRes = redactSecretsAndPii(envJson);
    expect(envRes.text).not.toContain('super_hidden_value_12345');
    expect(envRes.text).not.toContain(envToken);

    // Avoid double-counting identical secrets present in both contentMarkdown and codeBlocks
    const openAiSecret = ['sk', 'proj', '9999999999abcdefghijklmnop'].join('-');
    const convDup = makeConv('dup', 'Dup', `\`\`\`ts\nconst k = "${openAiSecret}";\n\`\`\``);
    convDup.messages[1]!.codeBlocks = [{ language: 'ts', code: `const k = "${openAiSecret}";` }];
    const convRedacted = redactConversation(convDup);
    expect(convRedacted.redactionCount).toBe(1);

    // Selective Turn Picker prunes stale IDs when turns shrink
    setupMockChrome();
    const prevAct = (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const threeTurns = makeConv('prune', 'Prune Test', 'Turn 2', {
      messages: [
        { id: 't1', role: 'user', contentMarkdown: '1', codeBlocks: [], timestamp: '2026-12-08T10:00:00Z' },
        { id: 't2', role: 'assistant', contentMarkdown: '2', codeBlocks: [], timestamp: '2026-12-08T10:00:01Z' },
        { id: 't3', role: 'user', contentMarkdown: '3', codeBlocks: [], timestamp: '2026-12-08T10:00:02Z' },
      ],
    });
    const twoTurns = { ...threeTurns, messages: threeTurns.messages.slice(0, 2) };

    try {
      await act(async () => {
        root.render(
          React.createElement(ConversationDetail, {
            conversation: threeTurns,
            folders: [],
            entitlements: getEntitlements(DEFAULT_LICENSE_STATE),
            defaultFrontmatter: true,
            onOpenUpgrade: () => {},
            onBack: () => {},
            onUpdated: () => {},
            onDelete: async () => {},
          }),
        );
        await new Promise((r) => setTimeout(r, 15));
      });
      expect(container.textContent).toContain('3 / 3 turns');

      await act(async () => {
        root.render(
          React.createElement(ConversationDetail, {
            conversation: twoTurns,
            folders: [],
            entitlements: getEntitlements(DEFAULT_LICENSE_STATE),
            defaultFrontmatter: true,
            onOpenUpgrade: () => {},
            onBack: () => {},
            onUpdated: () => {},
            onDelete: async () => {},
          }),
        );
        await new Promise((r) => setTimeout(r, 15));
      });
      expect(container.textContent).toContain('2 / 2 turns');
    } finally {
      await act(async () => {
        root.unmount();
      });
      container.remove();
      (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = prevAct;
    }
  });

  it('P1-3: Print jobId isolation, escaped pipes/TOC sanitization, and PromptsPanel per-prompt variable isolation', async () => {
    const { storageMap } = setupMockChrome({
      [PROMPTS_STORAGE_KEY]: [
        {
          id: 'p1',
          title: 'Prompt One',
          shortcut: 'promptone',
          body: 'Explain {{topic}} cleanly',
          tags: [],
          createdAt: '2026-12-08T10:00:00.000Z',
          updatedAt: '2026-12-08T10:00:00.000Z',
        },
        {
          id: 'p2',
          title: 'Prompt Two',
          shortcut: 'prompttwo',
          body: 'Summarize {{topic}} briefly',
          tags: [],
          createdAt: '2026-12-08T10:00:00.000Z',
          updatedAt: '2026-12-08T10:00:00.000Z',
        },
      ],
    });

    const jobA = {
      conversationId: 'conv-a',
      selectedMessageIds: [],
      theme: 'minimal' as const,
      pageSize: 'A4' as const,
      includeToc: false,
      pageBreakPerPrompt: false,
      includeWatermark: false,
      redactSecrets: true,
      createdAt: '2026-12-08T10:00:00.000Z',
    };
    const jobB = { ...jobA, conversationId: 'conv-b' };

    const idA = await openPdfPrintTab(jobA);
    const idB = await openPdfPrintTab(jobB);
    expect(idA).not.toBe(idB);
    expect(storageMap[`vaultai_print_job_${idA}`]).toBeDefined();
    expect(storageMap[`vaultai_print_job_${idB}`]).toBeDefined();
    expect((await loadPrintJob(idA))?.conversationId).toBe('conv-a');
    expect((await loadPrintJob(idB))?.conversationId).toBe('conv-b');

    // Bounded cleanup caps stored jobs at 10
    for (let i = 0; i < 12; i += 1) {
      await savePrintJob({ ...jobA, conversationId: `bound-${i}` }, `bound-job-${i}`);
    }
    const storedPrintKeys = Object.keys(storageMap).filter(
      (k) => k.startsWith('vaultai_print_job_') && k !== 'vaultai_print_job_index',
    );
    expect(storedPrintKeys.length).toBeLessThanOrEqual(10);

    // Escaped/code/math pipe handling & TOC Markdown stripping
    expect(splitMarkdownTableRow('| `a | b` | c \\| d | $x | y$ |')).toEqual([
      '`a | b`',
      'c | d',
      '$x | y$',
    ]);
    expect(formatTocLabel('**API** with `inline` and [Link](https://x.com)')).toBe(
      'API with inline and Link',
    );

    // PromptsPanel isolates variable inputs per prompt.id
    const prevAct = (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    try {
      await act(async () => {
        root.render(
          React.createElement(PromptsPanel, {
            entitlements: getEntitlements(DEFAULT_LICENSE_STATE),
            onClose: () => {},
          }),
        );
        await new Promise((r) => setTimeout(r, 20));
      });

      const inputs = Array.from(
        container.querySelectorAll('input[placeholder*="topic"]'),
      ) as HTMLInputElement[];
      expect(inputs.length).toBe(2);
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      await act(async () => {
        setter?.call(inputs[0], 'Rust');
        inputs[0]!.dispatchEvent(new Event('input', { bubbles: true }));
        inputs[0]!.dispatchEvent(new Event('change', { bubbles: true }));
      });
      expect(inputs[0]!.value).toBe('Rust');
      expect(inputs[1]!.value).toBe(''); // Prompt Two stays isolated!
    } finally {
      await act(async () => {
        root.unmount();
      });
      container.remove();
      (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = prevAct;
    }
  });

  it('Phase 3: DOCX supports italic, safe links, H5/H6, numbered lists, and GFM tables, while rejecting javascript: links', async () => {
    const conv = makeConv(
      'docx_rich',
      'Rich DOCX',
      [
        '##### Heading Five',
        '###### Heading Six',
        '',
        'Text with *italic*, **bold**, [Safe Link](https://vaultai.itsstoic.online), and [Bad](javascript:alert(1)).',
        '',
        '1. First item',
        '2. Second item',
        '',
        '| Col A | Col B |',
        '| --- | --- |',
        '| val \\| 1 | `code | pipe` |',
      ].join('\n'),
    );

    const { blob } = await buildConversationDocxBlob(conv, { redactSecrets: false });
    const zip = await JSZip.loadAsync(blob);
    const docXml = (await zip.file('word/document.xml')?.async('string')) ?? '';
    const relsXml = (await zip.file('word/_rels/document.xml.rels')?.async('string')) ?? '';

    expect(docXml).toContain('<w:i/>');
    expect(docXml).toContain('<w:tbl>');
    expect(docXml).toContain('val | 1');
    expect(docXml).toContain('code | pipe');
    expect(docXml).toContain('1.  ');
    expect(docXml).toContain('Heading Five');
    expect(docXml).toContain('Heading Six');
    expect(relsXml).toContain('https://vaultai.itsstoic.online');
    expect(relsXml).not.toContain('javascript:');
  });

  it('Phase 3: Sidepanel App virtualizes 1,200 conversations and confirms/undoes thread deletion', async () => {
    setupMockChrome();
    const bulk = Array.from({ length: 1200 }, (_, i) =>
      makeConv(`bulk-${i}`, `Bulk Chat ${String(i).padStart(4, '0')}`, `Content ${i}`, {
        updatedAt: new Date(Date.UTC(2026, 11, 8, 0, 0, i)).toISOString(),
      }),
    );
    await db.conversations.bulkPut(bulk);
    await vaultSearch.rebuildIndex();

    const prevAct = (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    try {
      await act(async () => {
        root.render(React.createElement(SidepanelApp));
        await new Promise((r) => setTimeout(r, 120));
      });

      const renderedCards = container.querySelectorAll('button[title="Delete"]');
      // Windowed virtualization mounts only a small visible slice (< 80) instead of 1,200 DOM nodes
      expect(renderedCards.length).toBeGreaterThan(0);
      expect(renderedCards.length).toBeLessThan(80);

      // Clicking Delete asks for confirmation first instead of immediately erasing
      const firstDelete = renderedCards[0] as HTMLButtonElement;
      await act(async () => {
        firstDelete.click();
      });
      const confirmBtn = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Delete',
      ) as HTMLButtonElement;
      expect(confirmBtn).toBeDefined();
      expect(await db.conversations.count()).toBe(1200);

      await act(async () => {
        confirmBtn.click();
        await new Promise((r) => setTimeout(r, 150));
      });
      expect(await db.conversations.count()).toBe(1199);
      expect(container.textContent).toContain('Undo');

      // Clicking Undo restores the deleted conversation cleanly
      const undoBtn = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Undo',
      ) as HTMLButtonElement;
      await act(async () => {
        undoBtn.click();
        await new Promise((r) => setTimeout(r, 150));
      });
      expect(await db.conversations.count()).toBe(1200);
    } finally {
      await act(async () => {
        root.unmount();
      });
      container.remove();
      (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = prevAct;
    }
  }, 15_000);

  it('Round 2 Hardening: Dodo nullable/deactivate validation, table currency $ pipes, TOC snake_case, YAML/phone redactor, and Zod storage caches', async () => {
    // 1. Dodo activate accepts explicit JSON nulls on optional fields
    setupMockChrome();
    const nullableActivateFetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        id: 'lki_nullable_1',
        product_id: null,
        product: null,
        metadata: null,
      }),
    })) as unknown as typeof fetch;
    const activated = await activateLicenseKey('VLT-NULL-TEST', nullableActivateFetch);
    expect(activated.instanceId).toBe('lki_nullable_1');
    expect(activated.tier).toBe('pro');

    // Dodo deactivate rejects unexpected/error JSON bodies even on 200 OK
    const bogusDeactivateFetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ unexpected: true }),
    })) as unknown as typeof fetch;
    await expect(deactivateLicenseKey(bogusDeactivateFetch)).rejects.toThrow(
      /did not confirm deactivation/i,
    );

    const errFieldDeactivateFetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ error: 'slot locked' }),
    })) as unknown as typeof fetch;
    await expect(deactivateLicenseKey(errFieldDeactivateFetch)).rejects.toThrow(
      /did not confirm deactivation/i,
    );

    // 2. Table currency $ cells do not swallow pipes in PrintView & DOCX; foo \\| strips trailing delimiter
    expect(splitMarkdownTableRow('| $9 | $19 |')).toEqual(['$9', '$19']);
    expect(splitMarkdownTableRow('| ``a | b`` | foo \\\\|')).toEqual(['``a | b``', 'foo \\\\']);
    expect(formatTocLabel('Fix `snake_case_fn` in my_module_name')).toBe(
      'Fix snake_case_fn in my_module_name',
    );

    const docxCurrencyConv = makeConv(
      'docx_currency',
      'Currency Table',
      '| Plan | Price | Escape |\n| --- | --- | --- |\n| Pro | $9 | path \\\\|',
    );
    const { blob: docxBlob } = await buildConversationDocxBlob(docxCurrencyConv, {
      redactSecrets: false,
    });
    const docxZip = await JSZip.loadAsync(docxBlob);
    const docxXml = (await docxZip.file('word/document.xml')?.async('string')) ?? '';
    expect(docxXml).toContain('>$9<');
    expect(docxXml).toContain('>Pro<');
    expect(docxXml).toContain('>path \\\\<');

    // 3. Redactor catches unquoted YAML/JS quoted secrets and international +CC phones without losing timestamps
    const yamlAndJs = [
      'api_key: "super_secret_yaml_12345"',
      "const cfg = { apiKey: 'js_object_secret_98765' };",
      'Call +91-9876543210 or +14155550192; keep epoch 1733664000.',
    ].join('\n');
    const redacted = redactSecretsAndPii(yamlAndJs, { redactPhones: true });
    expect(redacted.text).not.toContain('super_secret_yaml_12345');
    expect(redacted.text).not.toContain('js_object_secret_98765');
    expect(redacted.text).not.toContain('9876543210');
    expect(redacted.text).not.toContain('4155550192');
    expect(redacted.text).toContain('1733664000');

    // 4. Corrupted settings & corrupted db.meta embedding record fall back cleanly via Zod
    setupMockChrome({
      [SETTINGS_KEY]: {
        showQuickSaveButton: 'not-a-bool',
        obsidianVaultName: 12345,
        defaultIncludeFrontmatter: false,
      },
    });
    const safeSettings = await getSettings();
    expect(safeSettings.showQuickSaveButton).toBe(DEFAULT_SETTINGS.showQuickSaveButton);
    expect(safeSettings.obsidianVaultName).toBe('');
    expect(safeSettings.defaultIncludeFrontmatter).toBe(false);

    const cEmb = makeConv('emb_corrupt', 'Corrupt Cache Test', 'Postgres vector test');
    await db.meta.put({
      key: `byok_emb_v1:gemini:${GEMINI_EMBEDDING_MODEL}:emb_corrupt`,
      value: { updatedAt: cEmb.updatedAt, vector: ['not', 'numbers'] },
      updatedAt: cEmb.updatedAt,
    });
    const reembedFetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ embedding: { values: [1, 0] } }),
    })) as unknown as typeof fetch;
    const semRes = await semanticSearchConversations(
      'postgres',
      [cEmb],
      { provider: 'gemini', apiKey: 'AIzaTestKey' },
      { fetchImpl: reembedFetch, database: db },
    );
    expect(semRes).toHaveLength(1);
    expect(reembedFetch).toHaveBeenCalledTimes(2); // Re-fetched because corrupted cache was rejected
  });

  it('A1 & A2: remote selector config defaults to https://vaultai.itsstoic.online/v1/selectors (never NXDOMAIN api subdomain)', async () => {
    setupMockChrome();
    const fetchSpy = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        version: '2026.12.08-1',
        selectors: { chatgpt: { userTurn: ['[data-user]'] } },
      }),
    }));
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const cached = await syncRemoteSelectorConfig();
    expect(cached?.version).toBe('2026.12.08-1');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(String((fetchSpy.mock.calls[0] as unknown[] | undefined)?.[0])).toBe(
      'https://vaultai.itsstoic.online/v1/selectors',
    );
  });
});
