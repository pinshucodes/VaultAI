import JSZip from 'jszip';
import type {
  CapturedConversationInput,
  CodeBlock,
  Message,
} from '../schema/conversation';
import { VaultDatabase, db, upsertConversation } from '../storage/db';
import { VaultSearchEngine, vaultSearch } from '../search/indexer';

function extractCodeBlocksFromMarkdown(md: string): CodeBlock[] {
  const blocks: CodeBlock[] = [];
  const regex = /```([a-z0-9_+#.-]*)\n([\s\S]*?)```/gi;
  for (const match of md.matchAll(regex)) {
    const code = (match[2] ?? '').trim();
    if (!code) continue;
    blocks.push({
      language: (match[1] || 'text').toLowerCase(),
      code,
    });
  }
  return blocks;
}

interface OpenAiMappingNode {
  id?: string;
  parent?: string | null;
  message?: {
    id?: string;
    author?: { role?: string };
    create_time?: number | null;
    content?: {
      parts?: Array<string | Record<string, unknown>>;
    };
    metadata?: { model_slug?: string };
  } | null;
}

interface OpenAiExportItem {
  id?: string;
  conversation_id?: string;
  title?: string;
  create_time?: number;
  update_time?: number;
  current_node?: string;
  mapping?: Record<string, OpenAiMappingNode>;
}

/**
 * Parses official OpenAI ChatGPT `conversations.json` by walking the active
 * branch from `current_node` back to root via parent pointers.
 */
export function parseOpenAiConversationsJson(
  raw: unknown,
): CapturedConversationInput[] {
  if (!Array.isArray(raw)) return [];
  const results: CapturedConversationInput[] = [];

  for (const item of raw as OpenAiExportItem[]) {
    if (!item?.mapping || typeof item.mapping !== 'object') continue;
    const externalId = item.conversation_id ?? item.id;
    if (!externalId) continue;

    // Walk active branch backwards from current_node
    const orderedNodes: OpenAiMappingNode[] = [];
    const visited = new Set<string>();
    let cursor: string | null | undefined = item.current_node;
    while (cursor && !visited.has(cursor)) {
      visited.add(cursor);
      const node: OpenAiMappingNode | undefined = item.mapping[cursor];
      if (!node) break;
      orderedNodes.push(node);
      cursor = node.parent;
    }
    orderedNodes.reverse();

    const messages: Message[] = [];
    let detectedModel: string | null = null;

    for (const node of orderedNodes) {
      const msg = node.message;
      const role = msg?.author?.role;
      if (role !== 'user' && role !== 'assistant') continue;

      if (!detectedModel && msg?.metadata?.model_slug) {
        detectedModel = msg.metadata.model_slug;
      }

      const textParts = (msg?.content?.parts ?? [])
        .filter((p): p is string => typeof p === 'string')
        .join('\n')
        .trim();
      if (!textParts) continue;

      const ts = msg?.create_time
        ? new Date(msg.create_time * 1000).toISOString()
        : new Date().toISOString();

      messages.push({
        id: msg?.id ?? `oai_${messages.length + 1}`,
        role,
        contentMarkdown: textParts,
        timestamp: ts,
        codeBlocks: extractCodeBlocksFromMarkdown(textParts),
      });
    }

    if (messages.length === 0) continue;

    const updatedAt = item.update_time
      ? new Date(item.update_time * 1000).toISOString()
      : new Date().toISOString();

    results.push({
      platform: 'chatgpt',
      externalId,
      url: `https://chatgpt.com/c/${encodeURIComponent(externalId)}`,
      title: item.title?.trim() || 'Imported ChatGPT Thread',
      model: detectedModel,
      hasCode: messages.some((m) => m.codeBlocks.length > 0),
      messages,
      capturedAt: updatedAt,
    });
  }

  return results;
}

interface ClaudeExportItem {
  uuid?: string;
  name?: string;
  created_at?: string;
  updated_at?: string;
  chat_messages?: Array<{
    uuid?: string;
    sender?: string;
    text?: string;
    created_at?: string;
  }>;
}

/**
 * Parses official Anthropic Claude `conversations.json` exports.
 */
export function parseClaudeConversationsJson(
  raw: unknown,
): CapturedConversationInput[] {
  if (!Array.isArray(raw)) return [];
  const results: CapturedConversationInput[] = [];

  for (const item of raw as ClaudeExportItem[]) {
    if (!item?.uuid || !Array.isArray(item.chat_messages)) continue;

    const messages: Message[] = [];
    for (const msg of item.chat_messages) {
      const role =
        msg.sender === 'human'
          ? 'user'
          : msg.sender === 'assistant'
            ? 'assistant'
            : null;
      if (!role || !msg.text?.trim()) continue;

      const content = msg.text.trim();
      messages.push({
        id: msg.uuid ?? `claude_imp_${messages.length + 1}`,
        role,
        contentMarkdown: content,
        timestamp: msg.created_at ?? new Date().toISOString(),
        codeBlocks: extractCodeBlocksFromMarkdown(content),
      });
    }

    if (messages.length === 0) continue;

    results.push({
      platform: 'claude',
      externalId: item.uuid,
      url: `https://claude.ai/chat/${encodeURIComponent(item.uuid)}`,
      title: item.name?.trim() || 'Imported Claude Thread',
      model: null,
      hasCode: messages.some((m) => m.codeBlocks.length > 0),
      messages,
      capturedAt: item.updated_at ?? item.created_at ?? new Date().toISOString(),
    });
  }

  return results;
}

export function detectAndParseOfficialJson(raw: unknown): CapturedConversationInput[] {
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const first = raw[0] as Record<string, unknown>;
  if ('mapping' in first) {
    return parseOpenAiConversationsJson(raw);
  }
  if ('chat_messages' in first) {
    return parseClaudeConversationsJson(raw);
  }
  return [];
}

/**
 * Imports either a raw `conversations.json` text string or an official OpenAI/Claude
 * data export `.zip` binary directly into the local Dexie vault and MiniSearch index.
 */
const MAX_DECOMPRESSION_BYTES = 250 * 1024 * 1024; // 250 MB

export async function importOfficialExport(
  source: string | ArrayBuffer | Uint8Array,
  database: VaultDatabase = db,
  searchEngine: VaultSearchEngine = vaultSearch,
): Promise<{ imported: number; updated: number; skipped: number }> {
  let jsonText: string;

  if (typeof source === 'string') {
    if (source.length > MAX_DECOMPRESSION_BYTES) {
      throw new Error('Import data exceeds maximum size limit (250MB).');
    }
    jsonText = source;
  } else {
    const zip = await JSZip.loadAsync(source);

    let totalEstimatedSize = 0;
    zip.forEach((_, file) => {
      const entrySize =
        (file as unknown as { _data?: { uncompressedSize?: number } })._data
          ?.uncompressedSize ?? 0;
      totalEstimatedSize += entrySize;
    });

    if (totalEstimatedSize > MAX_DECOMPRESSION_BYTES) {
      throw new Error(
        'ZIP archive exceeds maximum uncompressed size safety threshold (250MB). Potential decompression bomb detected.',
      );
    }

    const convFile = zip.file(/(^|\/)conversations\.json$/i)[0];
    if (!convFile) {
      throw new Error('Could not find conversations.json inside the ZIP archive.');
    }
    jsonText = await convFile.async('string');
    if (jsonText.length > MAX_DECOMPRESSION_BYTES) {
      throw new Error('conversations.json exceeds maximum allowed size (250MB).');
    }
  }

  const parsedJson: unknown = JSON.parse(jsonText);
  const items = detectAndParseOfficialJson(parsedJson);

  let imported = 0;
  let updated = 0;
  let skipped = 0;

  for (const item of items) {
    try {
      const res = await upsertConversation(item, database);
      await searchEngine.upsertDocument(res.conversation);
      if (res.isNew) imported += 1;
      else updated += 1;
    } catch {
      skipped += 1;
    }
  }

  await searchEngine.flush();

  return { imported, updated, skipped };
}
