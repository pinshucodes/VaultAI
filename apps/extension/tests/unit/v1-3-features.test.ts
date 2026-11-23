import 'fake-indexeddb/auto';
import JSZip from 'jszip';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { compareConversations, diffMarkdownLines } from '@/core/diff/compare';
import { exportToMarkdown } from '@/core/exporters/markdown';
import {
  importOfficialExport,
  parseClaudeConversationsJson,
  parseOpenAiConversationsJson,
} from '@/core/importers/official-export';
import type { Conversation } from '@/core/schema/conversation';
import { VaultSearchEngine } from '@/core/search/indexer';
import { parseSearchQuery } from '@/core/search/query-parser';
import { redactSecretsAndPii } from '@/core/security/redactor';
import {
  VaultDatabase,
  listBookmarkedMessages,
  toggleMessageBookmark,
  upsertConversation,
} from '@/core/storage/db';

describe('VaultAI v1.3 High-Impact Features (All 6 Modules)', () => {
  let testDb: VaultDatabase;

  beforeEach(() => {
    testDb = new VaultDatabase(`vaultai_v13_${Math.random().toString(36).slice(2)}`);
  });

  afterEach(async () => {
    await testDb.delete();
  });

  it('Feature 1: imports official OpenAI ChatGPT ZIP and Claude conversations.json', async () => {
    const openAiSample = [
      {
        conversation_id: 'oai-conv-1',
        title: 'Custom GPT Migration',
        update_time: 1763700000,
        current_node: 'n2',
        mapping: {
          n1: {
            id: 'n1',
            parent: null,
            message: {
              id: 'm1',
              author: { role: 'user' },
              create_time: 1763699900,
              content: { parts: ['Save my SQL schema before sunset.'] },
            },
          },
          n2: {
            id: 'n2',
            parent: 'n1',
            message: {
              id: 'm2',
              author: { role: 'assistant' },
              create_time: 1763700000,
              metadata: { model_slug: 'gpt-4o' },
              content: { parts: ['```sql\nCREATE TABLE users (id INT);\n```'] },
            },
          },
        },
      },
    ];

    expect(parseOpenAiConversationsJson(openAiSample)).toHaveLength(1);

    const zip = new JSZip();
    zip.file('conversations.json', JSON.stringify(openAiSample));
    const zipBytes = await zip.generateAsync({ type: 'uint8array' });

    const engine = new VaultSearchEngine(testDb);
    const res = await importOfficialExport(zipBytes, testDb, engine);
    expect(res.imported).toBe(1);

    const claudeSample = [
      {
        uuid: 'cl-uuid-99',
        name: 'Claude Architecture Review',
        updated_at: '2026-11-21T10:00:00.000Z',
        chat_messages: [
          { uuid: 'cm1', sender: 'human', text: 'Check this TS snippet' },
          { uuid: 'cm2', sender: 'assistant', text: 'Looks solid!' },
        ],
      },
    ];
    expect(parseClaudeConversationsJson(claudeSample)).toHaveLength(1);
    const clRes = await importOfficialExport(
      JSON.stringify(claudeSample),
      testDb,
      engine,
    );
    expect(clRes.imported).toBe(1);
  });

  it('Feature 2: redacts API keys, AWS keys, GitHub tokens, JWTs, and emails cleanly', () => {
    const mockOpenAi = ['sk', 'proj', 'abcdefghijklmnopqrstuvwxyz123456'].join('-');
    const mockAws = ['AKIA', 'IOSFODNN7EXAMPLE'].join('');
    const mockGh = ['ghp', '1234567890abcdefghij1234567890abcdef'].join('_');
    const mockJwt = [
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9',
      'eyJzdWIiOiIxMjM0NTY3ODkwIn0',
      'dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U',
    ].join('.');

    const leaky = [
      `OPENAI=${mockOpenAi}`,
      `AWS=${mockAws}`,
      `GH=${mockGh}`,
      `JWT=${mockJwt}`,
      'Contact: dev@example.com',
    ].join('\n');

    const res = redactSecretsAndPii(leaky);
    expect(res.redactionCount).toBe(5);
    expect(res.text).toContain('[REDACTED_OPENAI_KEY]');
    expect(res.text).toContain('[REDACTED_AWS_KEY]');
    expect(res.text).toContain('[REDACTED_GITHUB_TOKEN]');
    expect(res.text).toContain('[REDACTED_JWT]');
    expect(res.text).toContain('[REDACTED_EMAIL]');

    const conv: Conversation = {
      id: 'conv_sec',
      platform: 'chatgpt',
      externalId: 's1',
      url: 'https://chatgpt.com/c/s1',
      title: 'Debug env',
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
          role: 'user',
          contentMarkdown: leaky,
          timestamp: '2026-11-21T10:00:00.000Z',
          codeBlocks: [],
        },
      ],
    };

    const redactedMd = exportToMarkdown(conv, { redactSecrets: true });
    expect(redactedMd).not.toContain(mockAws);
    expect(redactedMd).not.toContain('dev@example.com');
  });

  it('Features 3 & 4: supports message-level Golden Answer bookmarks and boolean search operators', async () => {
    const now = new Date().toISOString();
    const { conversation } = await upsertConversation(
      {
        platform: 'claude',
        externalId: 'bm_1',
        url: 'https://claude.ai/chat/bm_1',
        title: 'Postgres Indexing Deep Dive',
        model: 'Claude 3.7 Sonnet',
        hasCode: true,
        messages: [
          {
            id: 'u1',
            role: 'user',
            contentMarkdown: 'How do I index JSONB?',
            timestamp: now,
            codeBlocks: [],
          },
          {
            id: 'a1',
            role: 'assistant',
            contentMarkdown: 'Use a GIN index for JSONB containment queries.',
            timestamp: now,
            codeBlocks: [
              { language: 'sql', code: 'CREATE INDEX idx_gin ON docs USING GIN(data);' },
            ],
          },
        ],
      },
      testDb,
    );

    const updated = await toggleMessageBookmark(conversation.id, 'a1', testDb);
    expect(updated?.messages[1]?.bookmarked).toBe(true);

    const bookmarks = await listBookmarkedMessages(testDb);
    expect(bookmarks).toHaveLength(1);
    expect(bookmarks[0]?.messageId).toBe('a1');

    const parsed = parseSearchQuery(
      'platform:claude lang:sql has:bookmark "GIN index" -draft',
    );
    expect(parsed.platform).toBe('claude');
    expect(parsed.language).toBe('sql');
    expect(parsed.hasBookmark).toBe(true);
    expect(parsed.exactPhrases).toEqual(['GIN index']);
    expect(parsed.excludedTerms).toEqual(['draft']);

    const engine = new VaultSearchEngine(testDb);
    await engine.upsertDocument(updated!);

    const hits = await engine.search(
      'platform:claude lang:sql has:bookmark "GIN index" -mongodb',
    );
    expect(hits).toHaveLength(1);

    const excluded = await engine.search('platform:claude -containment');
    expect(excluded).toHaveLength(0);
  });

  it('Feature 6: compares two cross-LLM responses side-by-side with LCS diff', () => {
    const lines = diffMarkdownLines('Line A\nLine B\nLine C', 'Line A\nLine X\nLine C');
    expect(lines.some((l) => l.kind === 'removed' && l.text === 'Line B')).toBe(true);
    expect(lines.some((l) => l.kind === 'added' && l.text === 'Line X')).toBe(true);

    const now = '2026-11-21T10:00:00.000Z';
    const left: Conversation = {
      id: 'c_left',
      platform: 'claude',
      externalId: 'l1',
      url: 'https://claude.ai/chat/l1',
      title: 'SQL vs NoSQL',
      model: null,
      folderId: null,
      tags: [],
      pinned: false,
      createdAt: now,
      updatedAt: now,
      hasCode: true,
      messages: [
        {
          id: 'a1',
          role: 'assistant',
          contentMarkdown: 'Use PostgreSQL for relational data.\nAdd B-Tree indexes.',
          timestamp: now,
          codeBlocks: [{ language: 'sql', code: 'SELECT 1;' }],
        },
      ],
    };
    const right: Conversation = {
      ...left,
      id: 'c_right',
      platform: 'gemini',
      externalId: 'r1',
      url: 'https://gemini.google.com/app/r1',
      messages: [
        {
          id: 'a2',
          role: 'assistant',
          contentMarkdown: 'Use PostgreSQL for relational data.\nUse GIN for JSONB.',
          timestamp: now,
          codeBlocks: [{ language: 'sql', code: 'SELECT 2;' }],
        },
      ],
    };

    const diff = compareConversations(left, right);
    expect(diff.leftPlatform).toBe('claude');
    expect(diff.rightPlatform).toBe('gemini');
    expect(diff.similarityRatio).toBeGreaterThan(0);
    expect(diff.similarityRatio).toBeLessThan(1);
  });
});
