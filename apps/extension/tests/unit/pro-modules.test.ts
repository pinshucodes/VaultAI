import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  extractConversationArtifacts,
  inferExtension,
} from '@/core/exporters/code-extractor';
import { generateContextHandoff } from '@/core/exporters/context-handoff';
import {
  DEFAULT_LICENSE_STATE,
  DODO_CONFIG,
  isWithinOfflineGrace,
} from '@/core/licensing/dodo';
import { getEntitlements } from '@/core/licensing/entitlements';
import type { Conversation, LicenseState } from '@/core/schema/conversation';
import { SettingsModal } from '@/entrypoints/sidepanel/components/SettingsModal';

const SAMPLE_CONV: Conversation = {
  id: 'conv_w4',
  platform: 'claude',
  externalId: 'c_w4',
  url: 'https://claude.ai/chat/c_w4',
  title: 'JWT Refresh Token Architecture',
  model: 'Claude 3.7 Sonnet',
  folderId: null,
  tags: ['auth', 'redis'],
  pinned: false,
  createdAt: '2026-11-21T10:00:00.000Z',
  updatedAt: '2026-11-21T10:20:00.000Z',
  hasCode: true,
  messages: [
    {
      id: 'u1',
      role: 'user',
      contentMarkdown: 'Design a rotating JWT refresh token flow with Redis.',
      timestamp: '2026-11-21T10:00:00.000Z',
      codeBlocks: [],
    },
    {
      id: 'a1',
      role: 'assistant',
      contentMarkdown: 'Store hashed refresh tokens in Redis with a family ID.',
      timestamp: '2026-11-21T10:02:00.000Z',
      codeBlocks: [
        { language: 'typescript', code: 'export const rotateToken = () => true;' },
        { language: 'sql', code: 'CREATE INDEX idx_family ON sessions(family_id);' },
      ],
    },
  ],
};

describe('Week 4 Pro Modules & Licensing (W4-01, W4-02, W4-04, W4-05)', () => {
  it('extracts code artifacts with inferred extensions and sequential filenames', () => {
    expect(inferExtension('typescript')).toBe('ts');
    expect(inferExtension('python')).toBe('py');
    expect(inferExtension('mermaid')).toBe('mmd');

    const artifacts = extractConversationArtifacts(SAMPLE_CONV);
    expect(artifacts).toHaveLength(2);
    expect(artifacts[0]?.filename).toBe('01-snippet-typescript.ts');
    expect(artifacts[1]?.filename).toBe('02-snippet-sql.sql');
  });

  it('generates a structured CONTEXT.md handoff block with latest code', () => {
    const handoff = generateContextHandoff(SAMPLE_CONV, {
      targetModelHint: 'Gemini 2.5 Pro',
    });

    expect(handoff).toContain('# CONTEXT.md — JWT Refresh Token Architecture');
    expect(handoff).toContain('Design a rotating JWT refresh token flow with Redis.');
    expect(handoff).toContain('01-snippet-typescript.ts');
    expect(handoff).toContain('You are Gemini 2.5 Pro');
  });

  it('enforces Free vs Pro entitlements and 7-day offline grace window', () => {
    const now = Date.parse('2026-11-21T12:00:00.000Z');
    const activePro: LicenseState = {
      tier: 'lifetime',
      licenseKey: 'DODO-TEST-KEY',
      instanceId: 'inst_1',
      lastValidatedAt: '2026-11-21T10:00:00.000Z',
      graceExpiresAt: '2026-11-28T10:00:00.000Z',
    };
    const expiredPro: LicenseState = {
      ...activePro,
      graceExpiresAt: '2026-11-20T10:00:00.000Z',
    };

    expect(isWithinOfflineGrace(activePro, now)).toBe(true);
    expect(isWithinOfflineGrace(expiredPro, now)).toBe(false);

    const proEnt = getEntitlements(activePro, now);
    expect(proEnt.isPro).toBe(true);
    expect(proEnt.canExportStyledPdf).toBe(true);
    expect(proEnt.canUsePremiumPdfThemes).toBe(true);
    expect(proEnt.canUseCodeExtractorZip).toBe(true);
    expect(proEnt.canUseContextHandoff).toBe(true);
    expect(proEnt.canUseBulkExport).toBe(true);
    expect(proEnt.canUseDirectFolderSync).toBe(true);
    expect(proEnt.canPushToNotion).toBe(true);
    expect(proEnt.canUseByokAiTag).toBe(true);
    expect(proEnt.canUseCrossModelDiff).toBe(true);
    expect(proEnt.maxPrompts).toBe(Number.POSITIVE_INFINITY);

    const expiredEnt = getEntitlements(expiredPro, now);
    expect(expiredEnt.isPro).toBe(false);
    expect(expiredEnt.maxFolders).toBe(Number.POSITIVE_INFINITY);
    expect(expiredEnt.maxUniqueTags).toBe(Number.POSITIVE_INFINITY);
    expect(expiredEnt.maxPrompts).toBe(Number.POSITIVE_INFINITY);
    expect(expiredEnt.maxMcpSnapshotConversations).toBe(3);
    expect(expiredEnt.dailyPdfLimit).toBe(2);
    expect(expiredEnt.canUsePremiumPdfThemes).toBe(false);
    expect(expiredEnt.canExportStyledPdf).toBe(true);
    expect(expiredEnt.canExportDocx).toBe(false);
    expect(getEntitlements(expiredPro, now, 0).canExportStyledPdf).toBe(false);
    expect(expiredEnt.canUseBulkExport).toBe(false);
    expect(expiredEnt.canUseDirectFolderSync).toBe(false);
    expect(expiredEnt.canPushToNotion).toBe(false);
    expect(expiredEnt.canUseByokAiTag).toBe(true);
    expect(expiredEnt.canUseCrossModelDiff).toBe(false);
  });

  it('wires Dodo checkout URLs and renders $19/yr, $9/mo, and $39 lifetime pricing in SettingsModal', () => {
    expect(DODO_CONFIG.apiBase).toMatch(/^https:\/\/(test|live)\.dodopayments\.com$/);
    expect(DODO_CONFIG.checkoutLifetime).toMatch(/^https:\/\/.*dodopayments\.com\/buy\//);
    expect(DODO_CONFIG.checkoutMonthly).toMatch(/^https:\/\/.*dodopayments\.com\/buy\//);
    expect(DODO_CONFIG.checkoutAnnual).toMatch(/^https:\/\/.*dodopayments\.com\/buy\//);

    const html = renderToStaticMarkup(
      createElement(SettingsModal, {
        license: DEFAULT_LICENSE_STATE,
        entitlements: getEntitlements(DEFAULT_LICENSE_STATE),
        onLicenseChanged: () => {},
        onVaultImported: () => {},
        onClose: () => {},
      }),
    );

    const escapeAttr = (url: string) => url.replace(/&/g, '&amp;');
    expect(html).toContain('Lifetime Pro (Early Bird) — $39 once');
    expect(html).toContain('$9 / mo');
    expect(html).toContain('$19 / yr');
    expect(html).not.toContain('$69');
    expect(html).toContain(`href="${escapeAttr(DODO_CONFIG.checkoutLifetime)}"`);
    expect(html).toContain(`href="${escapeAttr(DODO_CONFIG.checkoutMonthly)}"`);
    expect(html).toContain(`href="${escapeAttr(DODO_CONFIG.checkoutAnnual)}"`);
  });
});
