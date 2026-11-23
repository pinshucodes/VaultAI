import { describe, expect, it } from 'vitest';
import {
  ConversationSchema,
  generateUuidV7,
  validateConversation,
} from '@/core/schema/conversation';

describe('Canonical Conversation AST & UUIDv7 (W1-02)', () => {
  it('generates valid time-ordered UUIDv7 identifiers', () => {
    const first = generateUuidV7(1_730_000_000_000);
    const second = generateUuidV7(1_730_000_005_000);

    const uuidV7Regex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
    expect(first).toMatch(uuidV7Regex);
    expect(second).toMatch(uuidV7Regex);
    expect(second > first).toBe(true);
  });

  it('validates a well-formed conversation payload', () => {
    const now = new Date().toISOString();
    const conv = validateConversation({
      id: `conv_${generateUuidV7()}`,
      platform: 'claude',
      externalId: 'chat_99482710',
      url: 'https://claude.ai/chat/chat_99482710',
      title: 'PostgreSQL Indexing Strategy',
      model: 'Claude 3.7 Sonnet',
      folderId: null,
      tags: ['postgres', 'system-design'],
      pinned: true,
      createdAt: now,
      updatedAt: now,
      hasCode: true,
      messages: [
        {
          id: 'msg_1',
          role: 'user',
          contentMarkdown: 'How should I index short_code?',
          timestamp: now,
          codeBlocks: [],
        },
      ],
    });

    expect(conv.platform).toBe('claude');
    expect(conv.tags).toEqual(['postgres', 'system-design']);
  });

  it('rejects conversations with zero messages or invalid URLs', () => {
    const result = ConversationSchema.safeParse({
      id: 'conv_1',
      platform: 'chatgpt',
      externalId: 'abc',
      url: 'not-a-url',
      title: 'Broken',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      messages: [],
    });

    expect(result.success).toBe(false);
  });
});
