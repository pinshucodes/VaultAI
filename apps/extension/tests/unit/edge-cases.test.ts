import fs from 'node:fs';
import path from 'node:path';
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { chatgptAdapter } from '@/core/adapters/chatgpt';
import { exportToMarkdown, slugifyFilename } from '@/core/exporters/markdown';
import { VaultSearchEngine } from '@/core/search/indexer';
import { VaultDatabase, upsertConversation } from '@/core/storage/db';

describe('Week 5 Edge-Case Hardening Suite (W5-01)', () => {
  let testDb: VaultDatabase;

  beforeEach(() => {
    testDb = new VaultDatabase(`vaultai_edge_${Math.random().toString(36).slice(2)}`);
  });

  afterEach(async () => {
    await testDb.delete();
  });

  it('escapes nested triple-backtick fences with 4 backticks and skips empty mid-stream turns', () => {
    const html = fs.readFileSync(
      path.resolve(__dirname, '../fixtures/edge-cases-sample.html'),
      'utf-8',
    );
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const captured = chatgptAdapter.capture(
      doc,
      'https://chatgpt.com/c/edge-case-1',
    );

    // Empty 3rd mid-streaming turn must be skipped
    expect(captured.messages).toHaveLength(2);

    const assistantMd = captured.messages[1]?.contentMarkdown ?? '';
    expect(assistantMd).toContain('````markdown');
    expect(assistantMd).toContain('$E = mc^2$');
  });

  it('handles 120-turn long conversations in Dexie, MiniSearch, and Markdown export smoothly', async () => {
    const now = new Date().toISOString();
    const longMessages = Array.from({ length: 120 }, (_, i) => ({
      id: `turn_${i}`,
      role: (i % 2 === 0 ? 'user' : 'assistant') as 'user' | 'assistant',
      contentMarkdown:
        i === 119
          ? 'Final architecture decision: use WAL mode and atomic locks.'
          : `Turn ${i} technical discussion content.`,
      timestamp: now,
      codeBlocks:
        i % 10 === 0 ? [{ language: 'ts', code: `export const step = ${i};` }] : [],
    }));

    const { conversation } = await upsertConversation(
      {
        platform: 'claude',
        externalId: 'long_120',
        url: 'https://claude.ai/chat/long_120',
        title: 'Long Thread: "Quotes", Colons & Unicode 🚀',
        model: 'Claude 3.7 Sonnet',
        hasCode: true,
        messages: longMessages,
      },
      testDb,
    );

    const engine = new VaultSearchEngine(testDb);
    await engine.upsertDocument(conversation);
    const hits = await engine.search('atomic locks');
    expect(hits).toHaveLength(1);
    expect(hits[0]?.messages).toHaveLength(120);

    const md = exportToMarkdown(conversation, { includeFrontmatter: true });
    expect(md).toContain('turns: 120');
    expect(slugifyFilename(conversation.title, 'md')).toBe(
      'long-thread-quotes-colons-unicode.md',
    );
  });
});
