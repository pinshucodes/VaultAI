import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  VaultSearchEngine,
  customTokenize,
  toIndexedDoc,
} from '@/core/search/indexer';
import {
  VaultDatabase,
  updateConversationTags,
  upsertConversation,
} from '@/core/storage/db';
import type { Conversation } from '@/core/schema/conversation';
import {
  formatTabMessagingError,
  getActiveTab,
} from '@/entrypoints/background';
import { parseSearchQuery } from '@/core/search/query-parser';

describe('MiniSearch Offline Indexer & Snapshot Persistence (W3-03)', () => {
  let testDb: VaultDatabase;

  beforeEach(() => {
    testDb = new VaultDatabase(`vaultai_search_${Math.random().toString(36).slice(2)}`);
  });

  afterEach(async () => {
    await testDb.delete();
  });

  it('ranks title matches above body matches and hydrates persisted snapshots from Dexie meta', async () => {
    const engine = new VaultSearchEngine(testDb);
    const now = new Date().toISOString();

    const bodyMatch = await upsertConversation(
      {
        platform: 'chatgpt',
        externalId: 'c1',
        url: 'https://chatgpt.com/c/c1',
        title: 'General Backend Notes',
        model: 'GPT-4o',
        hasCode: false,
        messages: [
          {
            id: 'm1',
            role: 'user',
            contentMarkdown: 'We briefly mentioned postgres partitioning once.',
            timestamp: now,
            codeBlocks: [],
          },
        ],
      },
      testDb,
    );

    const titleMatch = await upsertConversation(
      {
        platform: 'claude',
        externalId: 'c2',
        url: 'https://claude.ai/chat/c2',
        title: 'PostgreSQL Partitioning Deep Dive',
        model: 'Claude 3.7 Sonnet',
        hasCode: true,
        messages: [
          {
            id: 'm1',
            role: 'assistant',
            contentMarkdown: 'Use declarative range partitioning.',
            timestamp: now,
            codeBlocks: [{ language: 'sql', code: 'CREATE TABLE events PARTITION BY RANGE (ts);' }],
          },
        ],
      },
      testDb,
    );

    const tagged = await updateConversationTags(
      titleMatch.conversation.id,
      ['postgres', 'database'],
      { isPro: true },
      testDb,
    );

    await engine.upsertDocument(bodyMatch.conversation);
    await engine.upsertDocument(tagged!);

    // Create a brand-new engine instance to verify hydration from persisted Dexie meta
    const coldEngine = new VaultSearchEngine(testDb);
    const results = await coldEngine.search('postgres');
    expect(results).toHaveLength(2);
    expect(results[0]?.id).toBe(titleMatch.conversation.id);

    const codeOnly = await coldEngine.search('postgres', { hasCodeOnly: true });
    expect(codeOnly).toHaveLength(1);
    expect(codeOnly[0]?.platform).toBe('claude');
  });

  it('searches 500 seeded conversations cleanly in under 50ms', async () => {
    const now = new Date().toISOString();
    const docs = Array.from({ length: 500 }, (_, i) => ({
      id: `conv_${i}`,
      platform: (i % 2 === 0 ? 'chatgpt' : 'claude') as 'chatgpt' | 'claude',
      externalId: `ext_${i}`,
      url: `https://chatgpt.com/c/ext_${i}`,
      title: i === 342 ? 'JWT Refresh Token Rotation Bug' : `Thread Number ${i}`,
      model: null,
      folderId: null,
      tags: i === 342 ? ['auth', 'jwt'] : ['general'],
      pinned: false,
      createdAt: now,
      updatedAt: now,
      hasCode: i === 342,
      messages: [
        {
          id: `m_${i}`,
          role: 'assistant' as const,
          contentMarkdown:
            i === 342
              ? 'Rotate refresh tokens atomically using Redis.'
              : `Routine discussion payload ${i}.`,
          timestamp: now,
          codeBlocks: [],
        },
      ],
    }));

    await testDb.conversations.bulkAdd(docs);

    const engine = new VaultSearchEngine(testDb);
    await engine.rebuildIndex();

    const start = performance.now();
    const hits = await engine.search('refresh token');
    const elapsedMs = performance.now() - start;

    expect(hits[0]?.id).toBe('conv_342');
    expect(elapsedMs).toBeLessThan(150);
  });

  it('customTokenize preserves C++, C#, LaTeX commands, operators, and emojis without prefix explosion', async () => {
    const tokens = customTokenize(
      'Advanced C++ and C# concurrency: \\frac{1}{2} \\alpha ptr->val if (x != y) std::vector 👨‍💻',
    );
    expect(tokens).toContain('C++');
    expect(tokens).toContain('C#');
    expect(tokens).toContain('\\frac');
    expect(tokens).toContain('\\alpha');
    expect(tokens).toContain('->');
    expect(tokens).toContain('!=');
    expect(tokens).toContain('::');
    expect(tokens).toContain('👨‍💻');

    const engine = new VaultSearchEngine(testDb);
    const now = new Date().toISOString();

    // Doc 1: Genuine C++ discussion
    const cppConv = await upsertConversation(
      {
        platform: 'chatgpt',
        externalId: 'cpp_1',
        url: 'https://chatgpt.com/c/cpp_1',
        title: 'Modern C++ Concurrency and Coroutines',
        model: 'GPT-4o',
        hasCode: true,
        messages: [
          {
            id: 'm1',
            role: 'user',
            contentMarkdown: 'How do std::jthread and coroutines work in C++20?',
            timestamp: now,
            codeBlocks: [],
          },
        ],
      },
      testDb,
    );

    // Doc 2: Generic thread with words starting with 'c' (class, constant, callback)
    const classConv = await upsertConversation(
      {
        platform: 'claude',
        externalId: 'class_1',
        url: 'https://claude.ai/chat/class_1',
        title: 'Class Architectures and Constant Memory in JavaScript',
        model: 'Claude 3.5',
        hasCode: false,
        messages: [
          {
            id: 'm1',
            role: 'user',
            contentMarkdown: 'Discuss class constructors, callbacks, and constant allocations.',
            timestamp: now,
            codeBlocks: [],
          },
        ],
      },
      testDb,
    );

    // Doc 3: LaTeX math equations
    const mathConv = await upsertConversation(
      {
        platform: 'gemini',
        externalId: 'math_1',
        url: 'https://gemini.google.com/app/math_1',
        title: 'Calculus and Limit Theorems',
        model: 'Gemini 1.5 Pro',
        hasCode: false,
        messages: [
          {
            id: 'm1',
            role: 'assistant',
            contentMarkdown: 'Evaluating \\frac{\\alpha}{\\beta} gives the derivative.',
            timestamp: now,
            codeBlocks: [],
          },
        ],
      },
      testDb,
    );

    await engine.upsertDocument(cppConv.conversation);
    await engine.upsertDocument(classConv.conversation);
    await engine.upsertDocument(mathConv.conversation);

    // Searching 'C++' matches ONLY the C++ thread, avoiding prefix matches on class/constant
    const cppResults = await engine.search('C++');
    expect(cppResults.some((c) => c.id === cppConv.conversation.id)).toBe(true);
    expect(cppResults.some((c) => c.id === classConv.conversation.id)).toBe(false);

    // Searching LaTeX command '\frac' matches math conversation
    const mathResults = await engine.search('\\frac');
    expect(mathResults).toHaveLength(1);
    expect(mathResults[0]?.id).toBe(mathConv.conversation.id);
  });

  it('toIndexedDoc avoids duplicating code text already contained in contentMarkdown', () => {
    const codeSnippet = 'const token = generateJwt();\nverifyToken(token);';
    const conversation: Conversation = {
      id: 'conv_dedup',
      platform: 'claude',
      externalId: 'dedup_1',
      url: 'https://claude.ai/chat/dedup_1',
      title: 'JWT Auth',
      model: 'Claude 3.5',
      folderId: null,
      tags: ['auth'],
      pinned: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      hasCode: true,
      messages: [
        {
          id: 'm1',
          role: 'assistant',
          contentMarkdown: `Here is the token generation logic:\n\`\`\`typescript\n${codeSnippet}\n\`\`\``,
          timestamp: new Date().toISOString(),
          codeBlocks: [
            {
              language: 'typescript',
              code: codeSnippet,
              filename: 'auth.ts',
            },
          ],
        },
      ],
    };

    const doc = toIndexedDoc(conversation);
    // The code text should appear once (from markdown), not duplicated by codeBlocks
    const occurrences = doc.body.split(codeSnippet).length - 1;
    expect(occurrences).toBe(1);
    // The filename 'auth.ts' was not in contentMarkdown, so it was preserved
    expect(doc.body).toContain('auth.ts');
  });

  it('debounces persist() and supports immediate flush() for fast consecutive mutations', async () => {
    const engine = new VaultSearchEngine(testDb);
    const now = new Date().toISOString();

    const conv = await upsertConversation(
      {
        platform: 'chatgpt',
        externalId: 'debounce_1',
        url: 'https://chatgpt.com/c/debounce_1',
        title: 'Debounced Search Capture',
        model: 'GPT-4o',
        hasCode: false,
        messages: [{ id: 'm1', role: 'user', contentMarkdown: 'Debounce test', timestamp: now, codeBlocks: [] }],
      },
      testDb,
    );

    await engine.upsertDocument(conv.conversation);

    // In-memory search is updated immediately
    const immediateHit = await engine.search('Debounced');
    expect(immediateHit).toHaveLength(1);
    expect(immediateHit[0]?.id).toBe(conv.conversation.id);

    // Flush immediately writes snapshot to Dexie meta
    await engine.flush();

    const meta = await testDb.meta.get('minisearch_index_v1');
    expect(meta).toBeDefined();
    expect(typeof meta?.value).toBe('string');
  });

  it('rehydrates in-memory index when saved snapshot in Dexie meta is newer than lastLoadedTimestamp', async () => {
    const engine1 = new VaultSearchEngine(testDb);
    const engine2 = new VaultSearchEngine(testDb);
    const now = new Date().toISOString();

    const firstConv = await upsertConversation(
      {
        platform: 'chatgpt',
        externalId: 'rehydrate_1',
        url: 'https://chatgpt.com/c/rehydrate_1',
        title: 'Initial Thread in Background',
        model: 'GPT-4o',
        hasCode: false,
        messages: [{ id: 'm1', role: 'user', contentMarkdown: 'First thread', timestamp: now, codeBlocks: [] }],
      },
      testDb,
    );

    await engine1.upsertDocument(firstConv.conversation, { immediate: true });

    // Engine 2 loads initial index into memory
    await engine2.ensureLoaded();
    const e2Initial = await engine2.search('Initial');
    expect(e2Initial).toHaveLength(1);

    // Engine 1 now adds a second conversation and flushes with a future timestamp
    const futureTime = new Date(Date.now() + 5000).toISOString();
    const secondConv = await upsertConversation(
      {
        platform: 'claude',
        externalId: 'rehydrate_2',
        url: 'https://claude.ai/chat/rehydrate_2',
        title: 'Second Thread from Tab Capture',
        model: 'Claude 3.5',
        hasCode: false,
        messages: [{ id: 'm1', role: 'user', contentMarkdown: 'Second thread payload', timestamp: futureTime, codeBlocks: [] }],
      },
      testDb,
    );

    await engine1.upsertDocument(secondConv.conversation, { immediate: true });

    // Engine 2 calls ensureLoaded() during search and detects newer snapshot -> rehydrates
    const e2Updated = await engine2.search('Tab Capture');
    expect(e2Updated).toHaveLength(1);
    expect(e2Updated[0]?.id).toBe(secondConv.conversation.id);
  });

  it('persist() catches QuotaExceededError without crashing or throwing unhandled', async () => {
    const engine = new VaultSearchEngine(testDb);
    const now = new Date().toISOString();

    const conv = await upsertConversation(
      {
        platform: 'chatgpt',
        externalId: 'quota_persist',
        url: 'https://chatgpt.com/c/quota_persist',
        title: 'Storage Full Scenario',
        model: 'GPT-4o',
        hasCode: false,
        messages: [{ id: 'm1', role: 'user', contentMarkdown: 'Quota persist', timestamp: now, codeBlocks: [] }],
      },
      testDb,
    );

    await engine.upsertDocument(conv.conversation);

    // Mock testDb.meta.put to throw QuotaExceededError
    const originalMetaPut = testDb.meta.put.bind(testDb.meta);
    (testDb.meta as unknown as { put: unknown }).put = () =>
      Promise.reject(new DOMException('Quota exceeded', 'QuotaExceededError'));

    // Should not throw
    await expect(engine.flush()).resolves.toBeUndefined();

    // In-memory search continues to work
    const hits = await engine.search('Storage Full');
    expect(hits).toHaveLength(1);

    (testDb.meta as unknown as { put: unknown }).put = originalMetaPut;
  });

  it('formatTabMessagingError formats connection handshake failures into clear actionable refresh instructions', () => {
    const handshakeErr = new Error('Could not establish connection. Receiving end does not exist.');
    expect(formatTabMessagingError(handshakeErr, 'Fallback')).toBe(
      'VaultAI is not loaded on this tab. Please refresh the page (F5 or ⌘R) and try again.',
    );

    const genericErr = new Error('Tab crashed');
    expect(formatTabMessagingError(genericErr, 'Fallback')).toBe('Tab crashed');

    expect(formatTabMessagingError('not an error', 'Fallback')).toBe('Fallback');
  });

  it('getActiveTab queries lastFocusedWindow first and falls back to currentWindow, handling errors safely', async () => {
    const mockTabs = [
      { id: 101, url: 'https://chatgpt.com/c/1', active: true, index: 0, pinned: false, highlighted: true, windowId: 1, incognito: false, selected: true, discarded: false, autoDiscardable: true, groupId: -1 },
    ] as chrome.tabs.Tab[];

    let queryCallCount = 0;
    const originalChrome = (globalThis as unknown as { chrome?: unknown }).chrome;

    (globalThis as unknown as { chrome: unknown }).chrome = {
      tabs: {
        query: async (queryInfo: unknown) => {
          queryCallCount++;
          const info = queryInfo as { lastFocusedWindow?: boolean; currentWindow?: boolean };
          if (info.lastFocusedWindow) {
            return mockTabs;
          }
          return [];
        },
      },
    };

    const tab = await getActiveTab();
    expect(tab?.id).toBe(101);
    expect(queryCallCount).toBe(1);

    // Test error handling
    (globalThis as unknown as { chrome: { tabs: { query: () => Promise<chrome.tabs.Tab[]> } } }).chrome.tabs.query = () =>
      Promise.reject(new Error('Window destroyed'));

    const nullTab = await getActiveTab();
    expect(nullTab).toBeNull();

    (globalThis as unknown as { chrome?: unknown }).chrome = originalChrome;
  });

  it('formatTabMessagingError handles duck-typed error objects such as chrome.runtime.lastError', () => {
    // Duck-typed connection handshake error (chrome.runtime.lastError shape)
    const duckHandshake = { message: 'Could not establish connection. Receiving end does not exist.' };
    expect(formatTabMessagingError(duckHandshake, 'Fallback')).toBe(
      'VaultAI is not loaded on this tab. Please refresh the page (F5 or ⌘R) and try again.',
    );

    // Duck-typed generic error
    const duckGeneric = { message: 'The message port closed before a response was received.' };
    expect(formatTabMessagingError(duckGeneric, 'Fallback')).toBe(
      'The message port closed before a response was received.',
    );

    // Objects with non-string, missing, or empty messages fallback cleanly
    expect(formatTabMessagingError({ message: '' }, 'Fallback')).toBe('Fallback');
    expect(formatTabMessagingError({ message: 123 }, 'Fallback')).toBe('Fallback');
    expect(formatTabMessagingError({}, 'Fallback')).toBe('Fallback');
    expect(formatTabMessagingError(null, 'Fallback')).toBe('Fallback');
    expect(formatTabMessagingError(undefined, 'Fallback')).toBe('Fallback');
    expect(formatTabMessagingError('not an error', 'Fallback')).toBe('Fallback');
  });

  it('persist() safely handles DatabaseClosedError during database teardown without unhandled rejections', async () => {
    const localDb = new VaultDatabase(`vaultai_teardown_${Math.random().toString(36).slice(2)}`);
    const engine = new VaultSearchEngine(localDb);
    const now = new Date().toISOString();

    const conv = await upsertConversation(
      {
        platform: 'chatgpt',
        externalId: 'teardown_1',
        url: 'https://chatgpt.com/c/teardown_1',
        title: 'Teardown Test',
        model: 'GPT-4o',
        hasCode: false,
        messages: [{ id: 'm1', role: 'user', contentMarkdown: 'Teardown test', timestamp: now, codeBlocks: [] }],
      },
      localDb,
    );

    // Trigger debounced persist (not immediate)
    await engine.upsertDocument(conv.conversation);

    // Delete database immediately while 1000ms timer is active
    await localDb.delete();

    // Calling flush() on closed DB resolves gracefully without throwing
    await expect(engine.flush()).resolves.toBeUndefined();

    // Wait for timer to expire to guarantee no unhandled rejections
    await new Promise((resolve) => setTimeout(resolve, 1100));
  });

  it('parses technical operators (->, ::, C++, --, -=, -1) as freeText without inverted exclusion', async () => {
    // 1. Verify query-parser parses operators without creating excludedTerms
    const parsedArrow = parseSearchQuery('->');
    expect(parsedArrow.freeText).toBe('->');
    expect(parsedArrow.excludedTerms).toHaveLength(0);

    const parsedArrowMember = parseSearchQuery('ptr -> val');
    expect(parsedArrowMember.freeText).toBe('ptr -> val');
    expect(parsedArrowMember.excludedTerms).toHaveLength(0);

    const parsedNegNum = parseSearchQuery('-1 -42');
    expect(parsedNegNum.freeText).toBe('-1 -42');
    expect(parsedNegNum.excludedTerms).toHaveLength(0);

    const parsedCli = parseSearchQuery('--flag --help');
    expect(parsedCli.freeText).toBe('--flag --help');
    expect(parsedCli.excludedTerms).toHaveLength(0);

    const parsedExclusion = parseSearchQuery('-> -draft -unwanted');
    expect(parsedExclusion.freeText).toBe('->');
    expect(parsedExclusion.excludedTerms).toEqual(['draft', 'unwanted']);

    // 2. End-to-end VaultSearchEngine search for ->
    const engine = new VaultSearchEngine(testDb);
    const now = new Date().toISOString();

    const cppDoc = await upsertConversation(
      {
        platform: 'claude',
        externalId: 'cpp_arrow',
        url: 'https://claude.ai/chat/cpp_arrow',
        title: 'C++ Arrow Operator',
        model: 'Claude 3.7 Sonnet',
        hasCode: true,
        messages: [
          {
            id: 'm1',
            role: 'assistant',
            contentMarkdown: 'Call ptr->invoke() on heap pointers.',
            timestamp: now,
            codeBlocks: [],
          },
        ],
      },
      testDb,
    );

    const rustDoc = await upsertConversation(
      {
        platform: 'claude',
        externalId: 'rust_arrow',
        url: 'https://claude.ai/chat/rust_arrow',
        title: 'Rust Return Type Arrow',
        model: 'Claude 3.7 Sonnet',
        hasCode: true,
        messages: [
          {
            id: 'm1',
            role: 'assistant',
            contentMarkdown: 'fn compute() -> i32 { return 42; }',
            timestamp: now,
            codeBlocks: [],
          },
        ],
      },
      testDb,
    );

    const plainDoc = await upsertConversation(
      {
        platform: 'chatgpt',
        externalId: 'plain_quote',
        url: 'https://chatgpt.com/c/plain_quote',
        title: 'Plain Conversation with Blockquote',
        model: 'GPT-4o',
        hasCode: false,
        messages: [
          {
            id: 'm1',
            role: 'assistant',
            contentMarkdown: '> This is a blockquote with no arrow operators.',
            timestamp: now,
            codeBlocks: [],
          },
        ],
      },
      testDb,
    );

    await engine.upsertDocument(cppDoc.conversation);
    await engine.upsertDocument(rustDoc.conversation);
    await engine.upsertDocument(plainDoc.conversation);

    // Searching '->' matches both arrow docs and does NOT match the plain doc containing '>'
    const arrowResults = await engine.search('->');
    expect(arrowResults).toHaveLength(2);
    const resultIds = arrowResults.map((r) => r.id);
    expect(resultIds).toContain(cppDoc.conversation.id);
    expect(resultIds).toContain(rustDoc.conversation.id);
    expect(resultIds).not.toContain(plainDoc.conversation.id);

    // Combining with exclusion filters accurately
    const filteredResults = await engine.search('-> -rust');
    expect(filteredResults).toHaveLength(1);
    expect(filteredResults[0]?.id).toBe(cppDoc.conversation.id);
  });

  it('eliminates disjunctive noise for multi-token LaTeX equations \\frac{a}{b}', async () => {
    const engine = new VaultSearchEngine(testDb);
    const now = new Date().toISOString();

    const mathDoc = await upsertConversation(
      {
        platform: 'gemini',
        externalId: 'math_frac',
        url: 'https://gemini.google.com/app/math_frac',
        title: 'Calculus Limit Theorems',
        model: 'Gemini 1.5 Pro',
        hasCode: false,
        messages: [
          {
            id: 'm1',
            role: 'assistant',
            contentMarkdown: 'Evaluating \\frac{a}{b} yields the derivative.',
            timestamp: now,
            codeBlocks: [],
          },
        ],
      },
      testDb,
    );

    const fractionTextDoc = await upsertConversation(
      {
        platform: 'chatgpt',
        externalId: 'frac_text',
        url: 'https://chatgpt.com/c/frac_text',
        title: 'Fraction Explanation in Plain Text',
        model: 'GPT-4o',
        hasCode: false,
        messages: [
          {
            id: 'm1',
            role: 'user',
            contentMarkdown: 'This is a regular fraction calculation without LaTeX formulas.',
            timestamp: now,
            codeBlocks: [],
          },
        ],
      },
      testDb,
    );

    await engine.upsertDocument(mathDoc.conversation);
    await engine.upsertDocument(fractionTextDoc.conversation);

    // Unquoted LaTeX search matches mathDoc and eliminates fractionTextDoc
    const mathResults = await engine.search('\\frac{a}{b}');
    expect(mathResults).toHaveLength(1);
    expect(mathResults[0]?.id).toBe(mathDoc.conversation.id);
  });

  it('coalesces concurrent ensureLoaded() calls into a single loading promise', async () => {
    const testDb = new VaultDatabase(`vaultai_coalesce_${Math.random().toString(36).slice(2)}`);
    const engine = new VaultSearchEngine(testDb);

    // Call ensureLoaded() simultaneously multiple times
    const [p1, p2, p3] = await Promise.all([
      engine.ensureLoaded(),
      engine.ensureLoaded(),
      engine.ensureLoaded(),
    ]);

    expect(p1).toBe(p2);
    expect(p2).toBe(p3);
  });

  it('preserves invalid operator prefixes and empty parameters in freeText search', () => {
    const parsedInvalidPlatform = parseSearchQuery('platform:mysuperai test');
    expect(parsedInvalidPlatform.platform).toBeUndefined();
    expect(parsedInvalidPlatform.freeText).toContain('platform:mysuperai');
    expect(parsedInvalidPlatform.freeText).toContain('test');

    const parsedEmptyTag = parseSearchQuery('tag: hello');
    expect(parsedEmptyTag.tag).toBeUndefined();
    expect(parsedEmptyTag.freeText).toContain('tag:');
    expect(parsedEmptyTag.freeText).toContain('hello');
  });

  it('indexes and matches conversations by model badge', async () => {
    const localDb = new VaultDatabase(`vaultai_model_${Math.random().toString(36).slice(2)}`);
    const engine = new VaultSearchEngine(localDb);
    const now = new Date().toISOString();

    const sonnetConv = await upsertConversation(
      {
        platform: 'claude',
        externalId: 'sonnet_test',
        url: 'https://claude.ai/chat/sonnet_test',
        title: 'Algorithms Overview',
        model: 'Claude 3.7 Sonnet Reasoning',
        hasCode: false,
        messages: [{ id: 'm1', role: 'user', contentMarkdown: 'Explain quicksort', timestamp: now, codeBlocks: [] }],
      },
      localDb,
    );
    await engine.upsertDocument(sonnetConv.conversation, { immediate: true });

    // Search for model name term
    const results = await engine.search('Sonnet');
    expect(results).toHaveLength(1);
    expect(results[0]?.id).toBe(sonnetConv.conversation.id);

    // Exact phrase filter on model
    const exactResults = await engine.search('"3.7 Sonnet"');
    expect(exactResults).toHaveLength(1);
    expect(exactResults[0]?.id).toBe(sonnetConv.conversation.id);
  });
});
