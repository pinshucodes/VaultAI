#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

interface VaultCodeBlock {
  language: string;
  code: string;
  filename?: string;
}

interface VaultMessage {
  id: string;
  role: string;
  contentMarkdown: string;
  codeBlocks?: VaultCodeBlock[];
}

interface VaultThread {
  id: string;
  platform: string;
  title: string;
  url: string;
  tags?: string[];
  updatedAt?: string;
  hasCode?: boolean;
  messages: VaultMessage[];
}

function resolveExportDir(rawDir?: string): string {
  const trimmed = rawDir?.trim();
  if (!trimmed) {
    return path.join(os.homedir(), 'vaultai-exports');
  }
  if (trimmed === '~') {
    return os.homedir();
  }
  if (trimmed.startsWith('~/') || trimmed.startsWith('~\\')) {
    return path.join(os.homedir(), trimmed.slice(2));
  }
  return path.resolve(trimmed);
}

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB per export file cap
const EXPORT_DIR = resolveExportDir(process.env.VAULTAI_EXPORT_DIR);

function safeJsonStringify(data: unknown, space = 2): string {
  try {
    const seen = new WeakSet();
    return JSON.stringify(
      data,
      (_key, value) => {
        if (typeof value === 'object' && value !== null) {
          if (seen.has(value)) return '[Circular]';
          seen.add(value);
        }
        if (typeof value === 'bigint') return value.toString();
        return value;
      },
      space,
    );
  } catch (err) {
    return JSON.stringify({ error: 'Serialization failed', message: String(err) });
  }
}

function extractThreadsFromParsed(parsed: unknown): VaultThread[] {
  const candidates = Array.isArray(parsed)
    ? parsed
    : parsed &&
        typeof parsed === 'object' &&
        Array.isArray((parsed as { conversations?: unknown }).conversations)
      ? (parsed as { conversations: unknown[] }).conversations
      : [parsed];

  const valid: VaultThread[] = [];
  for (const item of candidates) {
    if (!item || typeof item !== 'object') continue;
    const t = item as Partial<VaultThread>;
    if (typeof t.id === 'string' && t.id && typeof t.title === 'string' && t.title && Array.isArray(t.messages)) {
      valid.push(t as VaultThread);
    }
  }
  return valid;
}

function toTimestampMs(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

function loadLocalThreads(): VaultThread[] {
  try {
    if (!fs.existsSync(EXPORT_DIR)) return [];
    const realBaseDir = fs.realpathSync(EXPORT_DIR);
    const dirStat = fs.statSync(realBaseDir);
    if (!dirStat.isDirectory()) return [];

    const threadsById = new Map<string, VaultThread>();

    for (const entry of fs.readdirSync(realBaseDir)) {
      if (!entry.endsWith('.json') || entry.endsWith('.enc.json')) continue;
      const fullPath = path.resolve(realBaseDir, entry);
      // Path traversal prevention: verify strictly contained within realBaseDir
      if (!fullPath.startsWith(realBaseDir + path.sep)) continue;

      try {
        const stat = fs.lstatSync(fullPath);
        if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_FILE_BYTES) {
          continue;
        }
        const parsed: unknown = JSON.parse(fs.readFileSync(fullPath, 'utf-8'));
        for (const t of extractThreadsFromParsed(parsed)) {
          const existing = threadsById.get(t.id);
          if (!existing || toTimestampMs(t.updatedAt) >= toTimestampMs(existing.updatedAt)) {
            threadsById.set(t.id, t);
          }
        }
      } catch {
        // Ignore non-VaultAI or malformed JSON files
      }
    }
    return Array.from(threadsById.values()).sort(
      (a, b) => toTimestampMs(b.updatedAt) - toTimestampMs(a.updatedAt),
    );
  } catch {
    return [];
  }
}

const server = new McpServer({
  name: 'vaultai-mcp',
  version: '1.0.0',
});

server.tool(
  'list_threads',
  'List recently exported VaultAI conversations stored in VAULTAI_EXPORT_DIR.',
  {
    platform: z.string().max(100).optional(),
    limit: z.number().int().min(1).max(50).optional(),
  },
  async ({ platform, limit }) => {
    const items = loadLocalThreads()
      .filter((t) => (!platform ? true : (t.platform || '').toLowerCase() === platform.toLowerCase()))
      .slice(0, limit ?? 20)
      .map((t) => ({
        id: t.id,
        title: t.title || 'Untitled',
        platform: t.platform || 'unknown',
        tags: Array.isArray(t.tags) ? t.tags : [],
        turns: Array.isArray(t.messages) ? t.messages.length : 0,
        updatedAt: t.updatedAt ?? null,
      }));
    return {
      content: [{ type: 'text', text: safeJsonStringify(items) }],
    };
  },
);

function extractCodeBlocksFromMarkdown(md: string): VaultCodeBlock[] {
  const blocks: VaultCodeBlock[] = [];
  const normalized = md.replace(/\r\n/g, '\n');
  const regex = /^(`{3,})([a-z0-9_+#.-]*)[^\n`]*\n([\s\S]*?)^\1[ \t]*$/gim;
  for (const match of normalized.matchAll(regex)) {
    const code = (match[3] ?? '').trimEnd();
    if (!code) continue;
    blocks.push({
      language: (match[2] || 'text').toLowerCase(),
      code,
    });
  }
  return blocks;
}

function threadHasCode(t: VaultThread): boolean {
  if (t.hasCode) return true;
  if (!Array.isArray(t.messages)) return false;
  return t.messages.some(
    (m) =>
      (Array.isArray(m?.codeBlocks) && m.codeBlocks.length > 0) ||
      (typeof m?.contentMarkdown === 'string' && extractCodeBlocksFromMarkdown(m.contentMarkdown).length > 0),
  );
}

server.tool(
  'search_vault',
  'Search locally exported VaultAI conversations from ChatGPT, Claude, Gemini, DeepSeek, Perplexity, Grok, and NotebookLM.',
  {
    query: z.string().trim().min(1).max(1000),
    platform: z.string().max(100).optional(),
    hasCode: z.boolean().optional(),
  },
  async ({ query, platform, hasCode }) => {
    const tokens = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const matches = loadLocalThreads()
      .filter((t) => (!platform ? true : (t.platform || '').toLowerCase() === platform.toLowerCase()))
      .filter((t) => (hasCode ? threadHasCode(t) : true))
      .filter((t) => {
        const hay = [
          t.title || '',
          Array.isArray(t.tags) ? t.tags.join(' ') : '',
          ...(Array.isArray(t.messages) ? t.messages.map((m) => m?.contentMarkdown || '') : []),
        ]
          .join('\n')
          .toLowerCase();
        return tokens.every((tok) => hay.includes(tok));
      })
      .slice(0, 15)
      .map((t) => ({
        id: t.id,
        title: t.title || 'Untitled',
        platform: t.platform || 'unknown',
        tags: Array.isArray(t.tags) ? t.tags : [],
        turns: Array.isArray(t.messages) ? t.messages.length : 0,
        url: t.url || '',
      }));

    return {
      content: [{ type: 'text', text: safeJsonStringify(matches) }],
    };
  },
);

server.tool(
  'get_thread',
  'Retrieve the full Markdown transcript of a saved VaultAI conversation by ID.',
  { conversationId: z.string().min(1).max(200).regex(/^[a-zA-Z0-9_\-.:]+$/, 'Invalid conversation ID format') },
  async ({ conversationId }) => {
    const thread = loadLocalThreads().find((t) => t.id === conversationId);
    if (!thread) {
      return {
        content: [{ type: 'text', text: `Thread not found: ${conversationId}` }],
        isError: true,
      };
    }
    const markdown = [
      `# ${thread.title || 'Untitled'} (${String(thread.platform || 'unknown').toUpperCase()})`,
      `Source: ${thread.url || 'N/A'}`,
      '',
      ...(Array.isArray(thread.messages) ? thread.messages : []).map(
        (m) => `## ${String(m?.role || 'unknown').toUpperCase()}\n\n${m?.contentMarkdown || ''}`,
      ),
    ].join('\n\n');

    return { content: [{ type: 'text', text: markdown }] };
  },
);

server.tool(
  'get_code_artifacts',
  'Extract all fenced code blocks from a saved VaultAI conversation by ID.',
  {
    conversationId: z.string().min(1).max(200).regex(/^[a-zA-Z0-9_\-.:]+$/, 'Invalid conversation ID format'),
    language: z.string().max(100).optional(),
  },
  async ({ conversationId, language }) => {
    const thread = loadLocalThreads().find((t) => t.id === conversationId);
    if (!thread) {
      return {
        content: [{ type: 'text', text: `Thread not found: ${conversationId}` }],
        isError: true,
      };
    }

    const blocks = (Array.isArray(thread.messages) ? thread.messages : [])
      .flatMap((m) => {
        if (Array.isArray(m?.codeBlocks) && m.codeBlocks.length > 0) {
          return m.codeBlocks;
        }
        return typeof m?.contentMarkdown === 'string'
          ? extractCodeBlocksFromMarkdown(m.contentMarkdown)
          : [];
      })
      .filter((b) =>
        language ? (b?.language || '').toLowerCase() === language.toLowerCase() : true,
      );

    return {
      content: [{ type: 'text', text: safeJsonStringify(blocks) }],
    };
  },
);

const transport = new StdioServerTransport();
await server.connect(transport);
