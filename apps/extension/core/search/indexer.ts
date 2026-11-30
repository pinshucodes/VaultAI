import MiniSearch, { type Options } from 'minisearch';
import type { Conversation } from '../schema/conversation';
import {
  applyConversationFilters,
  db,
  isDatabaseClosedError,
  isQuotaExceededError,
  type ConversationFilter,
  type MetaRecord,
  type VaultDatabase,
} from '../storage/db';
import { matchesParsedOperators, parseSearchQuery } from './query-parser';

const INDEX_META_KEY = 'minisearch_index_v1';

export interface IndexedDocument {
  id: string;
  title: string;
  tagsText: string;
  body: string;
  platform: string;
}

export function customTokenize(text: string): string[] {
  if (!text) return [];
  const matches = text.match(
    /\\[a-zA-Z]+|[a-zA-Z0-9]+(?:[+#]+)|::|->|!==|===|!=|==|<=|>=|&&|\|\||=>|\p{Extended_Pictographic}(?:[\uFE0E\uFE0F\p{Emoji_Modifier}]|\u200D\p{Extended_Pictographic})*|[\p{L}\p{N}_]+(?:[.-][\p{L}\p{N}_]+)*|[\p{L}\p{N}]+/gu,
  );
  return matches ? Array.from(matches) : [];
}

export const MINISEARCH_OPTIONS: Options<IndexedDocument> = {
  fields: ['title', 'tagsText', 'body', 'platform'],
  storeFields: ['id'],
  tokenize: customTokenize,
  searchOptions: {
    boost: { title: 4, tagsText: 2.5, body: 1, platform: 1.5 },
    fuzzy: (term: string) => (term.length > 3 ? 0.2 : false),
    prefix: (term: string) => term.length > 1,
    combineWith: 'AND',
  },
};

export function toIndexedDoc(conversation: Conversation): IndexedDocument {
  const extraCodeParts: string[] = [];
  if (conversation.model) {
    extraCodeParts.push(conversation.model);
  }
  for (const m of conversation.messages) {
    for (const b of m.codeBlocks) {
      if (b.filename && !m.contentMarkdown.includes(b.filename)) {
        extraCodeParts.push(b.filename);
      }
      if (b.code && !m.contentMarkdown.includes(b.code)) {
        extraCodeParts.push(b.code);
      }
    }
  }

  return {
    id: conversation.id,
    title: conversation.title,
    tagsText: conversation.tags.join(' '),
    body: [
      ...conversation.messages.map((m) => m.contentMarkdown),
      ...extraCodeParts,
    ].join('\n'),
    platform: conversation.platform,
  };
}

export class VaultSearchEngine {
  private index: MiniSearch<IndexedDocument> | null = null;
  private database: VaultDatabase;
  private lastLoadedTimestamp: string | null = null;
  private persistTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingPersistResolvers: Array<() => void> = [];
  private loadingPromise: Promise<MiniSearch<IndexedDocument>> | null = null;

  constructor(database: VaultDatabase = db) {
    this.database = database;
  }

  async ensureLoaded(): Promise<MiniSearch<IndexedDocument>> {
    // If index is already loaded in memory and DB is closed, return existing index
    if (this.index && typeof this.database.isOpen === 'function' && !this.database.isOpen()) {
      return this.index;
    }

    if (this.loadingPromise) {
      return this.loadingPromise;
    }

    this.loadingPromise = (async () => {
      try {
        let saved: MetaRecord | undefined;
        try {
          saved = (await this.database.meta.get(INDEX_META_KEY)) as MetaRecord | undefined;
        } catch (err) {
          if (isDatabaseClosedError(err) && this.index) {
            return this.index;
          }
          throw err;
        }

        if (this.index && this.lastLoadedTimestamp) {
          if (!saved || !saved.updatedAt || saved.updatedAt <= this.lastLoadedTimestamp) {
            return this.index;
          }
        }

        if (saved && typeof saved.value === 'string') {
          try {
            const loaded = MiniSearch.loadJSON<IndexedDocument>(
              saved.value,
              MINISEARCH_OPTIONS,
            );
            const actualCount = await this.database.conversations.count();
            if (loaded.documentCount === actualCount) {
              this.index = loaded;
              this.lastLoadedTimestamp = saved.updatedAt ?? new Date().toISOString();
              return this.index;
            }
          } catch {
            // Fall through to clean rebuild if serialized format changed or count mismatch
          }
        }

        return await this.rebuildIndex();
      } finally {
        this.loadingPromise = null;
      }
    })();

    return this.loadingPromise;
  }

  async rebuildIndex(): Promise<MiniSearch<IndexedDocument>> {
    const engine = new MiniSearch<IndexedDocument>(MINISEARCH_OPTIONS);
    const all = await this.database.conversations.toArray();
    if (all.length > 0) {
      engine.addAll(all.map(toIndexedDoc));
    }
    this.index = engine;
    await this.persist({ immediate: true });
    return engine;
  }

  async upsertDocument(
    conversation: Conversation,
    options?: { immediate?: boolean },
  ): Promise<void> {
    const engine = await this.ensureLoaded();
    const doc = toIndexedDoc(conversation);
    if (engine.has(doc.id)) {
      engine.replace(doc);
    } else {
      engine.add(doc);
    }
    if (options?.immediate) {
      await this.persist({ immediate: true });
    } else {
      void this.persist();
    }
  }

  async removeDocument(
    conversationId: string,
    options?: { immediate?: boolean },
  ): Promise<void> {
    const engine = await this.ensureLoaded();
    if (engine.has(conversationId)) {
      engine.discard(conversationId);
      if (options?.immediate) {
        await this.persist({ immediate: true });
      } else {
        void this.persist();
      }
    }
  }

  async search(
    query: string,
    filter: ConversationFilter = {},
  ): Promise<Conversation[]> {
    const parsed = parseSearchQuery(query);
    const mergedFilter: ConversationFilter = {
      ...filter,
      platform: parsed.platform ?? filter.platform,
      tag: parsed.tag ?? filter.tag,
      hasCodeOnly: parsed.hasCode || filter.hasCodeOnly || undefined,
    };

    let candidates: Conversation[];

    if (!parsed.freeText) {
      candidates = await this.database.conversations
        .orderBy('updatedAt')
        .reverse()
        .toArray();
      candidates.sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
    } else {
      const engine = await this.ensureLoaded();
      let hits: Array<{ id: string | number }> = [];
      try {
        hits = engine.search(parsed.freeText);
        if (hits.length === 0 && parsed.freeText.includes(' ')) {
          hits = engine.search(parsed.freeText, { combineWith: 'OR' });
        }
      } catch {
        hits = [];
      }
      if (hits.length === 0) return [];
      const hitIds = hits.map((h) => String(h.id));
      const records = await this.database.conversations.bulkGet(hitIds);
      candidates = records.filter((r): r is Conversation => Boolean(r));
    }

    const filtered = applyConversationFilters(candidates, mergedFilter).filter(
      (conv) => matchesParsedOperators(conv, parsed),
    );

    return filter.limit ? filtered.slice(0, filter.limit) : filtered;
  }

  public clearPersistTimer(): void {
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    const resolvers = [...this.pendingPersistResolvers];
    this.pendingPersistResolvers = [];
    resolvers.forEach((res) => res());
  }

  public async persist(options?: { immediate?: boolean }): Promise<void> {
    if (!this.index) return;

    if (options?.immediate) {
      this.clearPersistTimer();
      try {
        await this.saveSnapshot();
      } catch (err) {
        if (!isDatabaseClosedError(err) && !isQuotaExceededError(err)) {
          console.warn('[VaultAI] Immediate search persistence encountered error:', err);
        }
      }
      return;
    }

    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }

    return new Promise<void>((resolve) => {
      this.pendingPersistResolvers.push(resolve);
      this.persistTimer = setTimeout(async () => {
        this.persistTimer = null;
        try {
          await this.saveSnapshot();
        } catch (err) {
          if (!isDatabaseClosedError(err) && !isQuotaExceededError(err)) {
            console.warn('[VaultAI] Debounced search persistence encountered error:', err);
          }
        } finally {
          const resolvers = [...this.pendingPersistResolvers];
          this.pendingPersistResolvers = [];
          resolvers.forEach((res) => res());
        }
      }, 1000);

      // In Node.js testing environments, unref the timer so it does not keep the process active
      if (
        typeof (this.persistTimer as unknown as { unref?: () => void })?.unref === 'function'
      ) {
        (this.persistTimer as unknown as { unref: () => void }).unref();
      }
    });
  }

  public async flush(): Promise<void> {
    await this.persist({ immediate: true });
  }

  private async saveSnapshot(): Promise<void> {
    if (!this.index) return;

    // Guard: skip writing if the database connection has already been closed
    if (typeof this.database.isOpen === 'function' && !this.database.isOpen()) {
      return;
    }

    try {
      const now = new Date().toISOString();
      const serialized = JSON.stringify(this.index.toJSON());
      await this.database.meta.put({
        key: INDEX_META_KEY,
        value: serialized,
        updatedAt: now,
      });
      this.lastLoadedTimestamp = now;
    } catch (err) {
      if (isQuotaExceededError(err)) {
        console.warn(
          '[VaultAI] Search index persistence skipped: storage quota exceeded.',
          err,
        );
        return;
      }
      if (isDatabaseClosedError(err)) {
        console.warn(
          '[VaultAI] Search index persistence skipped: database has been closed.',
          err,
        );
        return;
      }
      console.error('[VaultAI] Failed to persist search index:', err);
      throw err;
    }
  }
}

export const vaultSearch = new VaultSearchEngine(db);
