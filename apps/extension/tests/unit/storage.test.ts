import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  STORAGE_QUOTA_ERROR_MESSAGE,
  VaultDatabase,
  assignConversationFolder,
  createFolder,
  deleteConversation,
  deleteFolder,
  isDatabaseClosedError,
  isQuotaExceededError,
  listAllTags,
  listConversations,
  listFolders,
  renameFolder,
  updateConversationTags,
  upsertConversation,
} from '@/core/storage/db';

describe('Dexie Local Vault Repository (W1-03 & W3-02)', () => {
  let testDb: VaultDatabase;

  beforeEach(() => {
    testDb = new VaultDatabase(`vaultai_test_${Math.random().toString(36).slice(2)}`);
  });

  afterEach(async () => {
    await testDb.delete();
  });

  it('deduplicates by (platform, externalId) and preserves tags, folderId, and pinned state on re-capture', async () => {
    const now = new Date().toISOString();
    const first = await upsertConversation(
      {
        platform: 'chatgpt',
        externalId: 'thread-42',
        url: 'https://chatgpt.com/c/thread-42',
        title: 'Initial Title',
        model: 'GPT-4o',
        hasCode: false,
        messages: [
          {
            id: 'm1',
            role: 'user',
            contentMarkdown: 'Hello',
            timestamp: now,
            codeBlocks: [],
          },
        ],
      },
      testDb,
    );

    expect(first.isNew).toBe(true);

    const folder = await createFolder('Backend', null, testDb);
    await testDb.conversations.update(first.conversation.id, {
      folderId: folder.id,
      tags: ['postgres', 'indexing'],
      pinned: true,
    });

    const second = await upsertConversation(
      {
        platform: 'chatgpt',
        externalId: 'thread-42',
        url: 'https://chatgpt.com/c/thread-42',
        title: 'Updated Title',
        model: 'GPT-4o',
        hasCode: true,
        messages: [
          {
            id: 'm1',
            role: 'user',
            contentMarkdown: 'Hello',
            timestamp: now,
            codeBlocks: [],
          },
          {
            id: 'm2',
            role: 'assistant',
            contentMarkdown: '```sql\nSELECT 1;\n```',
            timestamp: now,
            codeBlocks: [{ language: 'sql', code: 'SELECT 1;' }],
          },
        ],
      },
      testDb,
    );

    expect(second.isNew).toBe(false);
    expect(second.conversation.id).toBe(first.conversation.id);
    expect(second.conversation.folderId).toBe(folder.id);
    expect(second.conversation.tags).toEqual(['postgres', 'indexing']);
    expect(second.conversation.pinned).toBe(true);
    expect(second.conversation.messages).toHaveLength(2);

    const all = await listConversations({ hasCodeOnly: true }, testDb);
    expect(all).toHaveLength(1);
  });

  it('supports folder rename/delete and enforces Free-tier folder and tag limits', async () => {
    const f1 = await createFolder('Work', null, testDb);
    await createFolder('Research', null, testDb);
    await createFolder('Personal', null, testDb);

    // 4th folder blocked on Free tier
    await expect(createFolder('Overflow', null, testDb)).rejects.toThrow(/up to 3 folders/i);

    // Pro bypasses limit
    const proFolder = await createFolder('Unlimited Pro', null, testDb, { isPro: true });
    expect(proFolder.name).toBe('Unlimited Pro');

    const renamed = await renameFolder(f1.id, 'Work / Backend', testDb);
    expect(renamed?.name).toBe('Work / Backend');

    const now = new Date().toISOString();
    const { conversation } = await upsertConversation(
      {
        platform: 'claude',
        externalId: 'c_tag',
        url: 'https://claude.ai/chat/c_tag',
        title: 'Tag Limit Test',
        model: null,
        hasCode: false,
        messages: [
          { id: 'm1', role: 'user', contentMarkdown: 'Hi', timestamp: now, codeBlocks: [] },
        ],
      },
      testDb,
    );

    await assignConversationFolder(conversation.id, f1.id, testDb);
    await deleteFolder(f1.id, testDb);

    const afterDelete = await testDb.conversations.get(conversation.id);
    expect(afterDelete?.folderId).toBeNull();
    expect((await listFolders(testDb)).some((f) => f.id === f1.id)).toBe(false);

    const elevenTags = Array.from({ length: 11 }, (_, i) => `tag${i}`);
    await expect(
      updateConversationTags(conversation.id, elevenTags, { isPro: false }, testDb),
    ).rejects.toThrow(/up to 10 unique tags/i);
  });

  it('retrieves unique tags using uniqueKeys() with case-insensitive deduplication and alphabetical sorting', async () => {
    const now = new Date().toISOString();
    const c1 = await upsertConversation(
      {
        platform: 'chatgpt',
        externalId: 'ext-tag-1',
        url: 'https://chatgpt.com/c/ext-tag-1',
        title: 'Thread 1',
        model: 'GPT-4o',
        hasCode: false,
        messages: [{ id: 'm1', role: 'user', contentMarkdown: 'Hello', timestamp: now, codeBlocks: [] }],
      },
      testDb,
    );
    const c2 = await upsertConversation(
      {
        platform: 'claude',
        externalId: 'ext-tag-2',
        url: 'https://claude.ai/chat/ext-tag-2',
        title: 'Thread 2',
        model: 'Claude 3.5 Sonnet',
        hasCode: false,
        messages: [{ id: 'm1', role: 'user', contentMarkdown: 'Hi', timestamp: now, codeBlocks: [] }],
      },
      testDb,
    );
    const c3 = await upsertConversation(
      {
        platform: 'gemini',
        externalId: 'ext-tag-3',
        url: 'https://gemini.google.com/app/ext-tag-3',
        title: 'Thread 3',
        model: 'Gemini 1.5 Pro',
        hasCode: false,
        messages: [{ id: 'm1', role: 'user', contentMarkdown: 'Hey', timestamp: now, codeBlocks: [] }],
      },
      testDb,
    );

    await updateConversationTags(c1.conversation.id, ['TypeScript', 'React'], { isPro: true }, testDb);
    await updateConversationTags(c2.conversation.id, ['typescript', 'NEXTJS', 'vitest'], { isPro: true }, testDb);
    await updateConversationTags(c3.conversation.id, ['react', 'node', 'Vitest'], { isPro: true }, testDb);

    const tags = await listAllTags(testDb);
    expect(tags).toEqual(['nextjs', 'node', 'react', 'typescript', 'vitest']);
  });

  it('detects QuotaExceededError and quota DOMExceptions in Dexie write operations, rejecting with clear actionable error text', async () => {
    const now = new Date().toISOString();

    // 1. Test upsertConversation with simulated QuotaExceededError
    const originalAdd = testDb.conversations.add.bind(testDb.conversations);
    (testDb.conversations as unknown as { add: unknown }).add = () => {
      const quotaErr = new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      return Promise.reject(quotaErr);
    };

    await expect(
      upsertConversation(
        {
          platform: 'chatgpt',
          externalId: 'quota-test',
          url: 'https://chatgpt.com/c/quota-test',
          title: 'Quota Thread',
          model: 'GPT-4o',
          hasCode: false,
          messages: [{ id: 'm1', role: 'user', contentMarkdown: 'Test', timestamp: now, codeBlocks: [] }],
        },
        testDb,
      ),
    ).rejects.toThrow(STORAGE_QUOTA_ERROR_MESSAGE);

    // Restore original add
    (testDb.conversations as unknown as { add: unknown }).add = originalAdd;

    // 2. Test createFolder with simulated quota exception
    const originalFolderAdd = testDb.folders.add.bind(testDb.folders);
    (testDb.folders as unknown as { add: unknown }).add = () => {
      const quotaErr = { name: 'QuotaExceededError', message: 'Quota exceeded' };
      return Promise.reject(quotaErr);
    };

    await expect(createFolder('Quota Folder', null, testDb)).rejects.toThrow(
      STORAGE_QUOTA_ERROR_MESSAGE,
    );

    (testDb.folders as unknown as { add: unknown }).add = originalFolderAdd;

    // 3. Test deleteConversation with simulated quota error
    const originalDelete = testDb.conversations.delete.bind(testDb.conversations);
    (testDb.conversations as unknown as { delete: unknown }).delete = () => {
      return Promise.reject({ name: 'NS_ERROR_DOM_QUOTA_REACHED' });
    };

    await expect(deleteConversation('conv_some_id', testDb)).rejects.toThrow(
      STORAGE_QUOTA_ERROR_MESSAGE,
    );

    (testDb.conversations as unknown as { delete: unknown }).delete = originalDelete;
  });

  it('accurately identifies quota errors across various error structures via isQuotaExceededError', () => {
    expect(isQuotaExceededError(null)).toBe(false);
    expect(isQuotaExceededError(undefined)).toBe(false);
    expect(isQuotaExceededError(new Error('Generic failure'))).toBe(false);

    // DOMException QuotaExceededError
    expect(isQuotaExceededError(new DOMException('Storage full', 'QuotaExceededError'))).toBe(true);

    // Firefox error name
    expect(isQuotaExceededError({ name: 'NS_ERROR_DOM_QUOTA_REACHED' })).toBe(true);

    // Legacy DOMException code 22
    expect(isQuotaExceededError({ code: 22 })).toBe(true);

    // Message containing quota
    expect(isQuotaExceededError(new Error('Disk quota exceeded for origin'))).toBe(true);

    // Wrapped DexieError with inner quota error
    expect(isQuotaExceededError({ inner: { name: 'QuotaExceededError' } })).toBe(true);
  });

  it('accurately identifies database closed errors across various error structures via isDatabaseClosedError', () => {
    expect(isDatabaseClosedError(null)).toBe(false);
    expect(isDatabaseClosedError(undefined)).toBe(false);
    expect(isDatabaseClosedError(new Error('Generic failure'))).toBe(false);

    // DexieError name
    expect(isDatabaseClosedError({ name: 'DatabaseClosedError' })).toBe(true);

    // Native Error with closed message
    expect(isDatabaseClosedError(new Error('Database has been closed'))).toBe(true);

    // Serialized object message
    expect(isDatabaseClosedError({ message: 'DatabaseClosedError Database has been closed' })).toBe(true);

    // String error
    expect(isDatabaseClosedError('Database has been closed')).toBe(true);

    // Wrapped DexieError with inner DatabaseClosedError
    expect(
      isDatabaseClosedError({
        inner: { name: 'DatabaseClosedError', message: 'Database has been closed' },
      }),
    ).toBe(true);
  });

  it('listAllTags fallback path cleans and deduplicates tags matching primary path when uniqueKeys fails', async () => {
    const now = new Date().toISOString();
    const c1 = await upsertConversation(
      {
        platform: 'chatgpt',
        externalId: 'ext-tag-fallback-1',
        url: 'https://chatgpt.com/c/ext-tag-fallback-1',
        title: 'Fallback Thread',
        model: 'GPT-4o',
        hasCode: false,
        messages: [{ id: 'm1', role: 'user', contentMarkdown: 'Test', timestamp: now, codeBlocks: [] }],
      },
      testDb,
    );

    // Inject dirty tags directly into the database record
    await testDb.conversations.update(c1.conversation.id, {
      tags: ['', '   ', '  Docker  ', 'Kubernetes', 'docker'],
    });

    // 1. Verify primary path cleans, trims, and deduplicates
    const primary = await listAllTags(testDb);
    expect(primary).toEqual(['docker', 'kubernetes']);

    // 2. Force fallback path by mocking orderBy to throw
    const originalOrderBy = testDb.conversations.orderBy.bind(testDb.conversations);
    (testDb.conversations as unknown as { orderBy: unknown }).orderBy = () => {
      throw new Error('Index error / fallback test');
    };

    try {
      const fallback = await listAllTags(testDb);
      // Fallback path MUST produce identical result to primary path
      expect(fallback).toEqual(['docker', 'kubernetes']);
    } finally {
      (testDb.conversations as unknown as { orderBy: unknown }).orderBy = originalOrderBy;
    }
  });

  it('listAllTags fallback path handles missing or non-array tags gracefully without throwing', async () => {
    const now = new Date().toISOString();
    const c2 = await upsertConversation(
      {
        platform: 'claude',
        externalId: 'ext-tag-fallback-2',
        url: 'https://claude.ai/chat/ext-tag-fallback-2',
        title: 'Fallback Missing Tags',
        model: 'Claude 3.5 Sonnet',
        hasCode: false,
        messages: [{ id: 'm1', role: 'user', contentMarkdown: 'Test', timestamp: now, codeBlocks: [] }],
      },
      testDb,
    );

    // Corrupt tags field to undefined
    await testDb.conversations.update(c2.conversation.id, {
      tags: undefined as unknown as string[],
    });

    const originalOrderBy = testDb.conversations.orderBy.bind(testDb.conversations);
    (testDb.conversations as unknown as { orderBy: unknown }).orderBy = () => {
      throw new Error('Index error');
    };

    try {
      await expect(listAllTags(testDb)).resolves.toBeInstanceOf(Array);
    } finally {
      (testDb.conversations as unknown as { orderBy: unknown }).orderBy = originalOrderBy;
    }
  });

  it('handles rapid concurrent upsertConversation calls for the same conversation without ConstraintError', async () => {
    const now = new Date().toISOString();
    const input = {
      platform: 'claude' as const,
      externalId: 'concurrent-race-1',
      url: 'https://claude.ai/chat/concurrent-race-1',
      title: 'Concurrent Race Test',
      model: 'Claude 3.7 Sonnet',
      hasCode: false,
      messages: [{ id: 'm1', role: 'user' as const, contentMarkdown: 'Race', timestamp: now, codeBlocks: [] }],
    };

    const results = await Promise.all([
      upsertConversation(input, testDb),
      upsertConversation({ ...input, title: 'Concurrent Race Update 1' }, testDb),
      upsertConversation({ ...input, title: 'Concurrent Race Update 2' }, testDb),
    ]);

    expect(results).toHaveLength(3);
    const count = await testDb.conversations
      .where('[platform+externalId]')
      .equals(['claude', 'concurrent-race-1'])
      .count();
    expect(count).toBe(1);
  });
});
