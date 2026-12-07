import Dexie, { type Table } from 'dexie';
import {
  CapturedConversationInputSchema,
  ConversationSchema,
  FolderSchema,
  generateUuidV7,
  type CapturedConversationInput,
  type Conversation,
  type Folder,
  type PlatformId,
} from '../schema/conversation';

export const FREE_TIER_LIMITS = {
  maxFolders: Number.POSITIVE_INFINITY,
  maxUniqueTags: Number.POSITIVE_INFINITY,
  maxPrompts: Number.POSITIVE_INFINITY,
  maxMcpSnapshotConversations: 3,
} as const;

export const STORAGE_QUOTA_ERROR_MESSAGE =
  'IndexedDB storage quota exceeded. Please export and remove old conversations or clear browser cache.';

export function isQuotaExceededError(err: unknown): boolean {
  if (!err) return false;
  if (typeof err === 'string') {
    return /quota/i.test(err);
  }
  if (typeof err === 'object') {
    const e = err as {
      name?: string;
      code?: number;
      inner?: unknown;
      message?: string;
    };
    if (
      e.name === 'QuotaExceededError' ||
      e.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
      e.code === 22 ||
      (typeof e.message === 'string' && /quota/i.test(e.message))
    ) {
      return true;
    }
    if (e.inner && isQuotaExceededError(e.inner)) {
      return true;
    }
  }
  return false;
}

export function isDatabaseClosedError(err: unknown): boolean {
  if (!err) return false;
  if (typeof err === 'string') {
    return /database has been closed|databaseclosederror/i.test(err);
  }
  if (typeof err === 'object') {
    const e = err as {
      name?: string;
      message?: string;
      inner?: unknown;
    };
    if (
      e.name === 'DatabaseClosedError' ||
      (typeof e.message === 'string' &&
        /database has been closed|databaseclosederror/i.test(e.message))
    ) {
      return true;
    }
    if (e.inner && isDatabaseClosedError(e.inner)) {
      return true;
    }
  }
  return false;
}

export function isConstraintError(err: unknown): boolean {
  if (!err) return false;
  if (typeof err === 'string') {
    return /constraint/i.test(err);
  }
  if (typeof err === 'object') {
    const e = err as {
      name?: string;
      inner?: unknown;
      message?: string;
    };
    if (
      e.name === 'ConstraintError' ||
      (typeof e.message === 'string' && /constraint/i.test(e.message))
    ) {
      return true;
    }
    if (e.inner && isConstraintError(e.inner)) {
      return true;
    }
  }
  return false;
}

export function handleStorageError(err: unknown): never {
  if (isQuotaExceededError(err)) {
    throw new Error(STORAGE_QUOTA_ERROR_MESSAGE);
  }
  throw err;
}

export interface MetaRecord {
  key: string;
  value: unknown;
  updatedAt: string;
}

export interface ConversationFilter {
  platform?: PlatformId;
  folderId?: string | null;
  tag?: string;
  pinnedOnly?: boolean;
  hasCodeOnly?: boolean;
  afterIso?: string;
  beforeIso?: string;
  limit?: number;
}

export class VaultDatabase extends Dexie {
  conversations!: Table<Conversation, string>;
  folders!: Table<Folder, string>;
  meta!: Table<MetaRecord, string>;

  constructor(name: string = 'vaultai_local_db') {
    super(name);
    this.version(1).stores({
      conversations:
        'id, &[platform+externalId], platform, folderId, *tags, updatedAt, pinned, hasCode',
      folders: 'id, parentId, name, updatedAt',
      meta: 'key, updatedAt',
    });
  }
}

export const db = new VaultDatabase();

function mergePreservedBookmarks(
  existingMessages: Conversation['messages'],
  incomingMessages: Conversation['messages'],
): Conversation['messages'] {
  const bookmarkedIds = new Set(
    existingMessages.filter((m) => m.bookmarked).map((m) => m.id),
  );
  const sigCounts = new Map<string, number>();
  for (const m of existingMessages) {
    if (m.bookmarked && !incomingMessages.some((inc) => inc.id === m.id)) {
      const sig = `${m.role}:${m.contentMarkdown.trim().slice(0, 160)}`;
      sigCounts.set(sig, (sigCounts.get(sig) ?? 0) + 1);
    }
  }

  if (bookmarkedIds.size === 0) return incomingMessages;

  return incomingMessages.map((msg) => {
    if (bookmarkedIds.has(msg.id)) {
      return { ...msg, bookmarked: true };
    }
    const sig = `${msg.role}:${msg.contentMarkdown.trim().slice(0, 160)}`;
    const remaining = sigCounts.get(sig) ?? 0;
    if (remaining > 0) {
      sigCounts.set(sig, remaining - 1);
      return { ...msg, bookmarked: true };
    }
    return msg;
  });
}

export async function upsertConversation(
  rawInput: CapturedConversationInput,
  database: VaultDatabase = db,
): Promise<{ conversation: Conversation; isNew: boolean }> {
  const parsed = CapturedConversationInputSchema.parse(rawInput);
  const now = parsed.capturedAt ?? new Date().toISOString();
  const hasCode =
    parsed.hasCode || parsed.messages.some((msg) => msg.codeBlocks.length > 0);

  try {
    return await database.transaction('rw', database.conversations, async () => {
      const existing = await database.conversations
        .where('[platform+externalId]')
        .equals([parsed.platform, parsed.externalId])
        .first();

      if (existing) {
        const mergedMessages = mergePreservedBookmarks(
          existing.messages,
          parsed.messages,
        );
        const updated = ConversationSchema.parse({
          ...existing,
          url: parsed.url,
          title: parsed.title || existing.title,
          model: parsed.model ?? existing.model,
          hasCode,
          messages: mergedMessages,
          updatedAt: now,
        });
        await database.conversations.put(updated);
        return { conversation: updated, isNew: false };
      }

      const created = ConversationSchema.parse({
        id: `conv_${generateUuidV7()}`,
        platform: parsed.platform,
        externalId: parsed.externalId,
        url: parsed.url,
        title: parsed.title,
        model: parsed.model,
        folderId: null,
        tags: [],
        pinned: false,
        createdAt: now,
        updatedAt: now,
        hasCode,
        messages: parsed.messages,
      });

      try {
        await database.conversations.add(created);
        return { conversation: created, isNew: true };
      } catch (addErr) {
        if (isConstraintError(addErr)) {
          const reloaded = await database.conversations
            .where('[platform+externalId]')
            .equals([parsed.platform, parsed.externalId])
            .first();
          if (reloaded) {
            const mergedMessages = mergePreservedBookmarks(
              reloaded.messages,
              parsed.messages,
            );
            const updated = ConversationSchema.parse({
              ...reloaded,
              url: parsed.url,
              title: parsed.title || reloaded.title,
              model: parsed.model ?? reloaded.model,
              hasCode,
              messages: mergedMessages,
              updatedAt: now,
            });
            await database.conversations.put(updated);
            return { conversation: updated, isNew: false };
          }
        }
        throw addErr;
      }
    });
  } catch (err) {
    handleStorageError(err);
  }
}

export function applyConversationFilters(
  items: Conversation[],
  filter: ConversationFilter = {},
): Conversation[] {
  let filtered = items;

  if (filter.platform) {
    filtered = filtered.filter((c) => c.platform === filter.platform);
  }
  if (filter.folderId !== undefined) {
    filtered = filtered.filter((c) => c.folderId === filter.folderId);
  }
  if (filter.tag) {
    const normalizedTag = filter.tag.toLowerCase();
    filtered = filtered.filter((c) =>
      c.tags.some((t) => t.toLowerCase() === normalizedTag),
    );
  }
  if (filter.pinnedOnly) {
    filtered = filtered.filter((c) => c.pinned);
  }
  if (filter.hasCodeOnly) {
    filtered = filtered.filter((c) => c.hasCode);
  }
  if (filter.afterIso) {
    filtered = filtered.filter((c) => c.updatedAt >= filter.afterIso!);
  }
  if (filter.beforeIso) {
    filtered = filtered.filter((c) => c.updatedAt <= filter.beforeIso!);
  }

  return filtered;
}

export async function listConversations(
  filter: ConversationFilter = {},
  database: VaultDatabase = db,
): Promise<Conversation[]> {
  const all = await database.conversations.orderBy('updatedAt').reverse().toArray();
  const items = applyConversationFilters(all, filter);

  items.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });

  if (filter.limit && filter.limit > 0) {
    return items.slice(0, filter.limit);
  }
  return items;
}

export async function getConversationById(
  id: string,
  database: VaultDatabase = db,
): Promise<Conversation | undefined> {
  return database.conversations.get(id);
}

export async function deleteConversation(
  id: string,
  database: VaultDatabase = db,
): Promise<void> {
  try {
    await database.conversations.delete(id);
  } catch (err) {
    handleStorageError(err);
  }
}

export async function toggleConversationPin(
  id: string,
  database: VaultDatabase = db,
): Promise<Conversation | null> {
  try {
    return await database.transaction('rw', database.conversations, async () => {
      const existing = await database.conversations.get(id);
      if (!existing) return null;
      const updated: Conversation = {
        ...existing,
        pinned: !existing.pinned,
        updatedAt: new Date().toISOString(),
      };
      await database.conversations.put(updated);
      return updated;
    });
  } catch (err) {
    handleStorageError(err);
  }
}

export async function assignConversationFolder(
  conversationId: string,
  folderId: string | null,
  database: VaultDatabase = db,
): Promise<Conversation | null> {
  try {
    return await database.transaction('rw', database.conversations, async () => {
      const existing = await database.conversations.get(conversationId);
      if (!existing) return null;
      const updated: Conversation = {
        ...existing,
        folderId,
        updatedAt: new Date().toISOString(),
      };
      await database.conversations.put(updated);
      return updated;
    });
  } catch (err) {
    handleStorageError(err);
  }
}

export async function listAllTags(database: VaultDatabase = db): Promise<string[]> {
  try {
    const rawKeys = await database.conversations.orderBy('tags').uniqueKeys();
    const tagSet = new Set<string>();
    for (const key of rawKeys) {
      if (typeof key === 'string') {
        const trimmed = key.trim().toLowerCase();
        if (trimmed.length > 0) {
          tagSet.add(trimmed);
        }
      }
    }
    return Array.from(tagSet).sort();
  } catch {
    const all = await database.conversations.toArray();
    const tagSet = new Set<string>();
    for (const conv of all) {
      if (!Array.isArray(conv.tags)) continue;
      for (const tag of conv.tags) {
        if (typeof tag === 'string') {
          const trimmed = tag.trim().toLowerCase();
          if (trimmed.length > 0) {
            tagSet.add(trimmed);
          }
        }
      }
    }
    return Array.from(tagSet).sort();
  }
}

export async function updateConversationTags(
  conversationId: string,
  rawTags: string[],
  _options: { isPro?: boolean } = {},
  database: VaultDatabase = db,
): Promise<Conversation | null> {
  try {
    return await database.transaction('rw', database.conversations, async () => {
      const existing = await database.conversations.get(conversationId);
      if (!existing) return null;

      const cleaned = Array.from(
        new Set(
          rawTags
            .map((t) => t.trim().toLowerCase().replace(/^#/, ''))
            .filter((t) => t.length > 0 && t.length <= 40),
        ),
      );

      const updated: Conversation = {
        ...existing,
        tags: cleaned,
        updatedAt: new Date().toISOString(),
      };
      await database.conversations.put(updated);
      return updated;
    });
  } catch (err) {
    handleStorageError(err);
  }
}

export async function createFolder(
  name: string,
  parentId: string | null = null,
  database: VaultDatabase = db,
  _options: { isPro?: boolean } = {},
): Promise<Folder> {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new Error('Folder name cannot be empty.');
  }

  try {
    return await database.transaction('rw', database.folders, async () => {
      const now = new Date().toISOString();
      const folder = FolderSchema.parse({
        id: `fld_${generateUuidV7()}`,
        name: trimmed,
        parentId,
        createdAt: now,
        updatedAt: now,
      });
      await database.folders.add(folder);
      return folder;
    });
  } catch (err) {
    handleStorageError(err);
  }
}

export async function renameFolder(
  folderId: string,
  newName: string,
  database: VaultDatabase = db,
): Promise<Folder | null> {
  const existing = await database.folders.get(folderId);
  if (!existing) return null;
  const trimmed = newName.trim();
  if (!trimmed) throw new Error('Folder name cannot be empty.');

  try {
    const updated: Folder = {
      ...existing,
      name: trimmed,
      updatedAt: new Date().toISOString(),
    };
    await database.folders.put(updated);
    return updated;
  } catch (err) {
    handleStorageError(err);
  }
}

export async function deleteFolder(
  folderId: string,
  database: VaultDatabase = db,
): Promise<void> {
  try {
    await database.transaction(
      'rw',
      [database.folders, database.conversations],
      async () => {
        // Unassign conversations in this folder
        await database.conversations
          .where('folderId')
          .equals(folderId)
          .modify({ folderId: null });

        // Promote child folders to root
        await database.folders
          .where('parentId')
          .equals(folderId)
          .modify({ parentId: null });

        await database.folders.delete(folderId);
      },
    );
  } catch (err) {
    handleStorageError(err);
  }
}

export async function listFolders(database: VaultDatabase = db): Promise<Folder[]> {
  return database.folders.orderBy('name').toArray();
}

export interface BookmarkedAnswer {
  conversationId: string;
  conversationTitle: string;
  platform: PlatformId;
  messageId: string;
  role: 'user' | 'assistant' | 'system';
  contentMarkdown: string;
  timestamp: string;
}

export async function toggleMessageBookmark(
  conversationId: string,
  messageId: string,
  database: VaultDatabase = db,
): Promise<Conversation | null> {
  try {
    return await database.transaction('rw', database.conversations, async () => {
      const existing = await database.conversations.get(conversationId);
      if (!existing) return null;

      const updated: Conversation = {
        ...existing,
        messages: existing.messages.map((m) =>
          m.id === messageId ? { ...m, bookmarked: !m.bookmarked } : m,
        ),
        updatedAt: new Date().toISOString(),
      };
      await database.conversations.put(updated);
      return updated;
    });
  } catch (err) {
    handleStorageError(err);
  }
}

export async function listBookmarkedMessages(
  database: VaultDatabase = db,
): Promise<BookmarkedAnswer[]> {
  const all = await database.conversations.orderBy('updatedAt').reverse().toArray();
  const bookmarks: BookmarkedAnswer[] = [];
  for (const conv of all) {
    for (const msg of conv.messages) {
      if (msg.bookmarked) {
        bookmarks.push({
          conversationId: conv.id,
          conversationTitle: conv.title,
          platform: conv.platform,
          messageId: msg.id,
          role: msg.role,
          contentMarkdown: msg.contentMarkdown,
          timestamp: msg.timestamp,
        });
      }
    }
  }
  return bookmarks;
}
