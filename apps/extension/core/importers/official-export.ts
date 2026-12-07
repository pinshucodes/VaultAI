import JSZip from 'jszip';
import {
  CodeBlockSchema,
  PlatformIdSchema,
  type CapturedConversationInput,
  type CodeBlock,
  type Message,
} from '../schema/conversation';
import { VaultDatabase, db, upsertConversation } from '../storage/db';
import { VaultSearchEngine, vaultSearch } from '../search/indexer';

function extractCodeBlocksFromMarkdown(md: string): CodeBlock[] {
  const blocks: CodeBlock[] = [];
  const normalized = md.replace(/\r\n/g, '\n');
  const regex = /^(`{3,})([a-z0-9_+#.-]*)[^\n`]*\n([\s\S]*?)^\1[ \t]*$/gim;
  for (const match of normalized.matchAll(regex)) {
    const code = (match[3] ?? '').trim();
    if (!code) continue;
    blocks.push({
      language: (match[2] || 'text').toLowerCase(),
      code,
    });
  }
  return blocks;
}

function extractOpenAiContentText(content: {
  parts?: Array<string | Record<string, unknown>>;
  text?: string;
} | null | undefined): string {
  if (!content) return '';
  const partStrings = (content.parts ?? [])
    .map((p) => {
      if (typeof p === 'string') return p;
      if (p && typeof p === 'object' && typeof p.text === 'string') return p.text;
      return '';
    })
    .filter(Boolean);
  if (partStrings.length > 0) return partStrings.join('\n').trim();
  if (typeof content.text === 'string') return content.text.trim();
  return '';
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

    // Walk active branch backwards from current_node (fallback to latest leaf node if omitted)
    let startCursor: string | null | undefined = item.current_node;
    if (!startCursor || !item.mapping[startCursor]) {
      const parentIds = new Set(
        Object.values(item.mapping)
          .map((n) => n?.parent)
          .filter((p): p is string => typeof p === 'string'),
      );
      const leafCandidates = Object.entries(item.mapping)
        .filter(([id, n]) => Boolean(n) && !parentIds.has(id))
        .sort(
          (a, b) =>
            (b[1]?.message?.create_time ?? 0) - (a[1]?.message?.create_time ?? 0),
        );
      startCursor = leafCandidates[0]?.[0] ?? null;
    }

    const orderedNodes: OpenAiMappingNode[] = [];
    const visited = new Set<string>();
    let cursor: string | null | undefined = startCursor;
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

      const textParts = extractOpenAiContentText(msg?.content);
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
    content?: Array<{ type?: string; text?: string }>;
    created_at?: string;
  }>;
}

function extractClaudeMessageText(msg: {
  text?: string;
  content?: Array<{ type?: string; text?: string }>;
}): string {
  if (typeof msg.text === 'string' && msg.text.trim()) {
    return msg.text.trim();
  }
  if (Array.isArray(msg.content)) {
    return msg.content
      .map((part) => (part && typeof part.text === 'string' ? part.text : ''))
      .filter(Boolean)
      .join('\n')
      .trim();
  }
  return '';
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
      const content = extractClaudeMessageText(msg);
      if (!role || !content) continue;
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

function parseVaultAiJson(raw: unknown): CapturedConversationInput[] {
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as { conversations?: unknown }).conversations)
      ? (raw as { conversations: unknown[] }).conversations
      : raw && typeof raw === 'object'
        ? [raw]
        : [];

  const results: CapturedConversationInput[] = [];
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Record<string, unknown>;
    const platformCheck = PlatformIdSchema.safeParse(item.platform);
    if (!platformCheck.success || !Array.isArray(item.messages) || item.messages.length === 0) {
      continue;
    }
    const messages: Message[] = [];
    for (const rawMsg of item.messages) {
      if (!rawMsg || typeof rawMsg !== 'object') continue;
      const m = rawMsg as Record<string, unknown>;
      const role = m.role === 'user' || m.role === 'assistant' || m.role === 'system' ? m.role : null;
      const content = typeof m.contentMarkdown === 'string' ? m.contentMarkdown : '';
      if (!role || !content.trim()) continue;
      const parsedCodeBlocks = Array.isArray(m.codeBlocks)
        ? m.codeBlocks
            .map((b) => CodeBlockSchema.safeParse(b))
            .filter((r): r is { success: true; data: CodeBlock } => r.success)
            .map((r) => r.data)
        : extractCodeBlocksFromMarkdown(content);
      messages.push({
        id: typeof m.id === 'string' && m.id ? m.id : `imp_${messages.length + 1}`,
        role,
        contentMarkdown: content,
        timestamp: typeof m.timestamp === 'string' && m.timestamp ? m.timestamp : new Date().toISOString(),
        codeBlocks: parsedCodeBlocks,
        ...(m.bookmarked === true ? { bookmarked: true } : {}),
      });
    }
    if (messages.length === 0) continue;
    const externalId =
      typeof item.externalId === 'string' && item.externalId
        ? item.externalId
        : typeof item.id === 'string' && item.id
          ? item.id
          : `vault_${results.length + 1}`;
    const url =
      typeof item.url === 'string' && /^https?:\/\//i.test(item.url)
        ? item.url
        : 'https://chatgpt.com/';
    results.push({
      platform: platformCheck.data,
      externalId,
      url,
      title: typeof item.title === 'string' && item.title.trim() ? item.title.trim() : 'Imported Thread',
      model: typeof item.model === 'string' ? item.model : null,
      hasCode: messages.some((m) => m.codeBlocks.length > 0),
      messages,
      capturedAt:
        typeof item.updatedAt === 'string' && item.updatedAt
          ? item.updatedAt
          : new Date().toISOString(),
    });
  }
  return results;
}

export function detectAndParseOfficialJson(raw: unknown): CapturedConversationInput[] {
  if (Array.isArray(raw)) {
    if (raw.length === 0) return [];
    const hasMapping = raw.some((el) => el && typeof el === 'object' && 'mapping' in el);
    if (hasMapping) return parseOpenAiConversationsJson(raw);
    const hasClaude = raw.some((el) => el && typeof el === 'object' && 'chat_messages' in el);
    if (hasClaude) return parseClaudeConversationsJson(raw);
    const hasVaultAi = raw.some(
      (el) => el && typeof el === 'object' && 'platform' in el && 'messages' in el,
    );
    if (hasVaultAi) return parseVaultAiJson(raw);
    return [];
  }
  if (raw && typeof raw === 'object') {
    return parseVaultAiJson(raw);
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
    if (source.byteLength > MAX_DECOMPRESSION_BYTES) {
      throw new Error('ZIP archive exceeds maximum allowed size (250MB).');
    }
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
  if (
    parsedJson &&
    typeof parsedJson === 'object' &&
    !Array.isArray(parsedJson) &&
    (parsedJson as { format?: unknown }).format === 'vaultai-encrypted-backup-v1'
  ) {
    throw new Error(
      'This file is an encrypted VaultAI backup (.enc.json). Use "Restore from .enc.json" below with your passphrase.',
    );
  }
  const items = detectAndParseOfficialJson(parsedJson);
  if (items.length === 0) {
    throw new Error(
      'No valid ChatGPT, Claude, or VaultAI conversations found in this file.',
    );
  }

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
