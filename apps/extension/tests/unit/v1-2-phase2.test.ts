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

describe('VaultAI v1.2 Phase 2 Modules (Notion, BYOK Semantic/Auto-Tag)', () => {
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
});
