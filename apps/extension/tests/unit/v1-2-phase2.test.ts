import { describe, expect, it, vi } from 'vitest';
import {
  computeCosineSimilarity,
  rankBySemanticSimilarity,
  suggestTitleAndTags,
} from '@/core/ai/byok';
import {
  buildNotionBlocks,
  chunkText,
  normalizeNotionLanguage,
  pushConversationToNotion,
} from '@/core/integrations/notion';
import type { Conversation } from '@/core/schema/conversation';
import {
  downloadEncryptedVaultFromDrive,
  uploadEncryptedVaultToDrive,
} from '@/core/sync/drive-appdata';

const CONV: Conversation = {
  id: 'conv_p2',
  platform: 'claude',
  externalId: 'p2_1',
  url: 'https://claude.ai/chat/p2_1',
  title: 'Distributed Rate Limiter',
  model: 'Claude 3.7 Sonnet',
  folderId: null,
  tags: ['redis', 'backend'],
  pinned: false,
  createdAt: '2026-11-21T10:00:00.000Z',
  updatedAt: '2026-11-21T10:10:00.000Z',
  hasCode: true,
  messages: [
    {
      id: 'm1',
      role: 'user',
      contentMarkdown: 'Explain token bucket in Redis.',
      timestamp: '2026-11-21T10:00:00.000Z',
      codeBlocks: [],
    },
    {
      id: 'm2',
      role: 'assistant',
      contentMarkdown: 'Use Lua:\n\n```lua\nreturn 1\n```',
      timestamp: '2026-11-21T10:01:00.000Z',
      codeBlocks: [{ language: 'lua', code: 'return 1' }],
    },
  ],
};

describe('VaultAI v1.2 Phase 2 Modules (Notion, BYOK Semantic/Auto-Tag, Encrypted Drive Sync)', () => {
  it('chunks long text for Notion, normalizes languages, and pushes page via mocked API', async () => {
    expect(chunkText('a'.repeat(4000), 1900)).toHaveLength(3);
    expect(normalizeNotionLanguage('ts')).toBe('typescript');
    expect(normalizeNotionLanguage('unknownlang')).toBe('plain text');

    const blocks = buildNotionBlocks(CONV);
    expect(blocks.length).toBeGreaterThanOrEqual(4);

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ id: 'page_123', url: 'https://notion.so/page_123' }),
    }) as unknown as typeof fetch;

    const result = await pushConversationToNotion(
      CONV,
      { token: 'secret_test', databaseId: 'db_1' },
      mockFetch,
    );
    expect(result.pageId).toBe('page_123');
    expect(result.pageUrl).toBe('https://notion.so/page_123');
  });

  it('ranks semantic vectors by cosine similarity and parses Gemini BYOK auto-tags', async () => {
    expect(computeCosineSimilarity([1, 0], [1, 0])).toBeCloseTo(1);
    expect(computeCosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0);

    const ranked = rankBySemanticSimilarity([1, 0], [
      { conversationId: 'c_far', vector: [0, 1] },
      { conversationId: 'c_near', vector: [0.95, 0.05] },
    ]);
    expect(ranked[0]?.conversationId).toBe('c_near');

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    suggestedTitle: 'Redis Lua Token Bucket',
                    suggestedTags: ['redis', 'rate-limiting', 'lua'],
                  }),
                },
              ],
            },
          },
        ],
      }),
    }) as unknown as typeof fetch;

    const suggestion = await suggestTitleAndTags(
      CONV,
      { provider: 'gemini', apiKey: 'test_key' },
      mockFetch,
    );
    expect(suggestion.suggestedTitle).toBe('Redis Lua Token Bucket');
    expect(suggestion.suggestedTags).toContain('rate-limiting');
  });

  it('uploads and downloads an AES-256-GCM encrypted vault via mocked Drive appDataFolder API', async () => {
    let storedMultipart = '';
    const mockFetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const urlStr = String(url);
      if (urlStr.includes('spaces=appDataFolder') && !storedMultipart) {
        return { ok: true, json: async () => ({ files: [] }) };
      }
      if (urlStr.includes('uploadType=multipart')) {
        storedMultipart = String(init?.body ?? '');
        return { ok: true, json: async () => ({ id: 'drive_file_1' }) };
      }
      if (urlStr.includes('spaces=appDataFolder') && storedMultipart) {
        return { ok: true, json: async () => ({ files: [{ id: 'drive_file_1' }] }) };
      }
      if (urlStr.includes('alt=media')) {
        // Extract encrypted JSON envelope from multipart payload
        const parts = storedMultipart.split('\r\n\r\n');
        const envelopeJson = parts[2]?.split('\r\n--')[0] ?? '{}';
        return { ok: true, json: async () => JSON.parse(envelopeJson) };
      }
      return { ok: false, status: 404 };
    }) as unknown as typeof fetch;

    const uploaded = await uploadEncryptedVaultToDrive(
      { conversations: [CONV], folders: [] },
      'my-strong-sync-passphrase',
      'ya29.fake_token',
      mockFetch,
    );
    expect(uploaded.fileId).toBe('drive_file_1');
    // Verify plaintext title never appeared in the uploaded multipart body
    expect(storedMultipart).not.toContain('Distributed Rate Limiter');

    const restored = await downloadEncryptedVaultFromDrive(
      'my-strong-sync-passphrase',
      'ya29.fake_token',
      mockFetch,
    );
    expect(restored?.conversations[0]?.title).toBe('Distributed Rate Limiter');
  });
});
