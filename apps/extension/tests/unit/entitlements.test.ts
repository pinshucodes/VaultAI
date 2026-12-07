import 'fake-indexeddb/auto';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DEFAULT_LICENSE_STATE, saveLicenseState } from '@/core/licensing/dodo';
import { getEntitlements } from '@/core/licensing/entitlements';
import {
  DAILY_FREE_PDF_LIMIT,
  consumeDailyPdfQuota,
  getDailyPdfUsage,
  getRemainingDailyPdfQuota,
  getUtcDateKey,
} from '@/core/licensing/usage-quota';
import { savePrintJob } from '@/core/exporters/print-job';
import { listPrompts, savePrompt } from '@/core/prompts/library';
import type { Conversation, LicenseState } from '@/core/schema/conversation';
import { PrintView } from '@/entrypoints/print/PrintView';
import { ComparePanel } from '@/entrypoints/sidepanel/components/ComparePanel';
import { ConversationDetail } from '@/entrypoints/sidepanel/components/ConversationDetail';
import { SettingsModal } from '@/entrypoints/sidepanel/components/SettingsModal';

function createChromeStorageMock() {
  const store: Record<string, unknown> = {};
  const origChrome = (globalThis as { chrome?: unknown }).chrome;
  (globalThis as { chrome: unknown }).chrome = {
    storage: {
      local: {
        get: async (key: string) => ({ [key]: store[key] }),
        set: async (obj: Record<string, unknown>) => {
          Object.assign(store, obj);
        },
        remove: async (key: string) => {
          delete store[key];
        },
      },
    },
  };
  return {
    store,
    restore: () => {
      (globalThis as { chrome?: unknown }).chrome = origChrome;
    },
  };
}

const SAMPLE_CONV: Conversation = {
  id: 'conv_ent_1',
  platform: 'claude',
  externalId: 'ent_1',
  url: 'https://claude.ai/chat/ent_1',
  title: 'Entitlements Test Thread',
  model: 'Claude 3.7 Sonnet',
  folderId: null,
  tags: ['arch'],
  pinned: false,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:10:00.000Z',
  hasCode: true,
  messages: [
    {
      id: 'm1',
      role: 'user',
      contentMarkdown: 'Explain token bucket.',
      timestamp: '2026-12-01T10:00:00.000Z',
      codeBlocks: [],
    },
    {
      id: 'm2',
      role: 'assistant',
      contentMarkdown: '```ts\nexport const ok = true;\n```',
      timestamp: '2026-12-01T10:01:00.000Z',
      codeBlocks: [{ language: 'ts', code: 'export const ok = true;' }],
    },
  ],
};

describe('Entitlements, Daily PDF Quota & Prompt Cap', () => {
  it('verifies complete Free vs Pro capability matrix', () => {
    const now = Date.parse('2026-12-01T12:00:00.000Z');
    const freeEnt = getEntitlements(DEFAULT_LICENSE_STATE, now, 2);

    expect(freeEnt.isPro).toBe(false);
    expect(freeEnt.maxFolders).toBe(Number.POSITIVE_INFINITY);
    expect(freeEnt.maxUniqueTags).toBe(Number.POSITIVE_INFINITY);
    expect(freeEnt.maxPrompts).toBe(Number.POSITIVE_INFINITY);
    expect(freeEnt.maxMcpSnapshotConversations).toBe(3);
    expect(freeEnt.dailyPdfLimit).toBe(2);
    expect(freeEnt.canExportStyledPdf).toBe(true);
    expect(freeEnt.canUsePremiumPdfThemes).toBe(false);
    expect(freeEnt.canExportDocx).toBe(false);
    expect(freeEnt.canUseBulkExport).toBe(false);
    expect(freeEnt.canUseDirectFolderSync).toBe(false);
    expect(freeEnt.canPushToNotion).toBe(false);
    expect(freeEnt.canUseByokAiTag).toBe(true);
    expect(freeEnt.canUseCrossModelDiff).toBe(false);
    expect(freeEnt.canUseCodeExtractorZip).toBe(false);
    expect(freeEnt.canUseContextHandoff).toBe(false);
    expect(freeEnt.canRemoveWatermark).toBe(false);

    const exhaustedFreeEnt = getEntitlements(DEFAULT_LICENSE_STATE, now, 0);
    expect(exhaustedFreeEnt.canExportStyledPdf).toBe(false);

    const proState: LicenseState = {
      tier: 'pro',
      licenseKey: 'PRO-KEY',
      instanceId: 'inst_1',
      lastValidatedAt: '2026-12-01T10:00:00.000Z',
      graceExpiresAt: '2026-12-08T10:00:00.000Z',
    };
    const proEnt = getEntitlements(proState, now, 0);
    expect(proEnt.isPro).toBe(true);
    expect(proEnt.maxFolders).toBe(Number.POSITIVE_INFINITY);
    expect(proEnt.maxUniqueTags).toBe(Number.POSITIVE_INFINITY);
    expect(proEnt.maxPrompts).toBe(Number.POSITIVE_INFINITY);
    expect(proEnt.maxMcpSnapshotConversations).toBe(Number.POSITIVE_INFINITY);
    expect(proEnt.dailyPdfLimit).toBe(Number.POSITIVE_INFINITY);
    expect(proEnt.canExportStyledPdf).toBe(true);
    expect(proEnt.canUsePremiumPdfThemes).toBe(true);
    expect(proEnt.canExportDocx).toBe(true);
    expect(proEnt.canUseBulkExport).toBe(true);
    expect(proEnt.canUseDirectFolderSync).toBe(true);
    expect(proEnt.canPushToNotion).toBe(true);
    expect(proEnt.canUseByokAiTag).toBe(true);
    expect(proEnt.canUseCrossModelDiff).toBe(true);
    expect(proEnt.canUseCodeExtractorZip).toBe(true);
    expect(proEnt.canUseContextHandoff).toBe(true);
    expect(proEnt.canRemoveWatermark).toBe(true);
  });

  it('tracks 2/day free PDF quota and resets cleanly on UTC date rollover', async () => {
    const mock = createChromeStorageMock();
    try {
      const day1 = Date.parse('2026-12-01T23:50:00.000Z');
      expect(getUtcDateKey(day1)).toBe('2026-12-01');
      expect(await getRemainingDailyPdfQuota(day1)).toBe(DAILY_FREE_PDF_LIMIT);

      const first = await consumeDailyPdfQuota(day1);
      expect(first.allowed).toBe(true);
      expect(first.count).toBe(1);
      expect(first.remaining).toBe(1);

      const second = await consumeDailyPdfQuota(day1);
      expect(second.allowed).toBe(true);
      expect(second.count).toBe(2);
      expect(second.remaining).toBe(0);

      const third = await consumeDailyPdfQuota(day1);
      expect(third.allowed).toBe(false);
      expect(third.count).toBe(2);
      expect(third.remaining).toBe(0);

      // Roll over to next UTC day (20 minutes later)
      const day2 = Date.parse('2026-12-02T00:10:00.000Z');
      const day2Usage = await getDailyPdfUsage(day2);
      expect(day2Usage.date).toBe('2026-12-02');
      expect(day2Usage.count).toBe(0);
      expect(day2Usage.remaining).toBe(2);

      const day2First = await consumeDailyPdfQuota(day2);
      expect(day2First.allowed).toBe(true);
      expect(day2First.remaining).toBe(1);
    } finally {
      mock.restore();
    }
  });

  it('allows unlimited saved prompts on Free tier while keeping updates idempotent', async () => {
    const mock = createChromeStorageMock();
    try {
      for (let i = 1; i <= 7; i += 1) {
        await savePrompt(
          { title: `Prompt ${i}`, shortcut: `p${i}`, body: `Body ${i}` },
          { isPro: false },
        );
      }
      expect(await listPrompts()).toHaveLength(7);

      // Updating existing shortcut still deduplicates cleanly
      await savePrompt(
        { title: 'Prompt 1 Updated', shortcut: 'p1', body: 'Body 1 updated' },
        { isPro: false },
      );
      expect(await listPrompts()).toHaveLength(7);
    } finally {
      mock.restore();
    }
  });

  it('renders Pro gates consistently in ComparePanel, ConversationDetail, and SettingsModal MCP export', () => {
    const freeEnt = getEntitlements(DEFAULT_LICENSE_STATE, Date.now(), 2);

    const compareFreeHtml = renderToStaticMarkup(
      createElement(ComparePanel, {
        conversations: [SAMPLE_CONV, { ...SAMPLE_CONV, id: 'conv_ent_2', platform: 'chatgpt' }],
        entitlements: freeEnt,
        onOpenUpgrade: () => {},
        onClose: () => {},
      }),
    );
    expect(compareFreeHtml).toContain('Cross-Model Diff (Pro)');
    expect(compareFreeHtml).toContain('Unlock Pro / Paste License Key');

    const detailFreeHtml = renderToStaticMarkup(
      createElement(ConversationDetail, {
        conversation: SAMPLE_CONV,
        folders: [],
        entitlements: freeEnt,
        dailyPdfRemaining: 2,
        defaultFrontmatter: true,
        onUpdated: () => {},
        onOpenUpgrade: () => {},
        onBack: () => {},
      }),
    );
    expect(detailFreeHtml).toContain('2 / 2');
    expect(detailFreeHtml).toContain('PDF: Academic (Pro)');
    expect(detailFreeHtml).toContain('PDF: Dark Dev (Pro)');
    expect(detailFreeHtml).toContain('Notion (Pro)');
    expect(detailFreeHtml).toContain('Folder (Pro)');
    expect(detailFreeHtml).toContain('AI Tag');
    expect(detailFreeHtml).toContain('.docx');

    const settingsHtml = renderToStaticMarkup(
      createElement(SettingsModal, {
        license: DEFAULT_LICENSE_STATE,
        entitlements: freeEnt,
        onLicenseChanged: () => {},
        onVaultImported: () => {},
        onClose: () => {},
      }),
    );
    expect(settingsHtml).toContain('Export MCP Snapshot (Free: up to 3 threads · Pro: Full Vault)');
    expect(settingsHtml).toContain('Notion (Pro)');
    expect(settingsHtml).toContain('npx');
    expect(settingsHtml).toContain('vaultai-mcp');
  });

  it('enforces Minimal theme & watermark in PrintView for Free tier even if job requests Academic', async () => {
    const mock = createChromeStorageMock();
    const prevActEnv = (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const { db } = await import('@/core/storage/db');
    await db.conversations.put(SAMPLE_CONV);
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    try {
      await saveLicenseState(DEFAULT_LICENSE_STATE);
      await savePrintJob({
        conversationId: SAMPLE_CONV.id,
        selectedMessageIds: SAMPLE_CONV.messages.map((m) => m.id),
        theme: 'academic',
        pageSize: 'A4',
        includeToc: true,
        pageBreakPerPrompt: false,
        includeWatermark: false,
        redactSecrets: true,
        createdAt: new Date().toISOString(),
      });

      await act(async () => {
        root.render(createElement(PrintView));
        await new Promise((r) => setTimeout(r, 40));
      });

      const themeRoot = container.querySelector('.theme-minimal');
      expect(themeRoot).not.toBeNull();
      expect(container.querySelector('.theme-academic')).toBeNull();

      const academicOpt = container.querySelector('option[value="academic"]') as HTMLOptionElement | null;
      const darkDevOpt = container.querySelector('option[value="dark-dev"]') as HTMLOptionElement | null;
      expect(academicOpt?.disabled).toBe(true);
      expect(darkDevOpt?.disabled).toBe(true);
      expect(container.querySelector('.doc-footer')?.textContent).toContain('Exported with VaultAI');
    } finally {
      await act(async () => {
        root.unmount();
      });
      container.remove();
      await db.conversations.delete(SAMPLE_CONV.id);
      (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = prevActEnv;
      mock.restore();
    }
  });
});
