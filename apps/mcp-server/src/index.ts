#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import {
  DEFAULT_MAX_THREAD_CHARS,
  extractCodeBlocksFromMarkdown,
  formatThreadResponse,
  loadLocalThreads,
  resolveExportSources,
  threadHasCode,
  type VaultThread,
} from './loader.js';

const EXPORT_SOURCES = resolveExportSources(process.env.VAULTAI_EXPORT_DIR);
const ENV_MAX_THREAD_CHARS = (() => {
  const parsed = Number(process.env.VAULTAI_MAX_THREAD_CHARS);
  return Number.isFinite(parsed) && parsed >= 500
    ? Math.floor(parsed)
    : DEFAULT_MAX_THREAD_CHARS;
})();

function readVaultThreads(): VaultThread[] {
  return loadLocalThreads(EXPORT_SOURCES);
}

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

const server = new McpServer({
  name: 'vaultai-mcp',
  version: '1.0.0',
});

server.tool(
  'list_threads',
  'List recently exported VaultAI conversations stored in VAULTAI_EXPORT_DIR, ~/vaultai-exports, or ~/Downloads/vaultai-mcp-export*.json.',
  {
    platform: z.string().max(100).optional(),
    limit: z.number().int().min(1).max(50).optional(),
  },
  async ({ platform, limit }) => {
    const items = readVaultThreads()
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
    const matches = readVaultThreads()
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
  'Retrieve the Markdown transcript of a saved VaultAI conversation by ID (truncates very large threads cleanly unless maxChars is increased).',
  {
    conversationId: z.string().min(1).max(200).regex(/^[a-zA-Z0-9_\-.:]+$/, 'Invalid conversation ID format'),
    maxChars: z.number().int().min(500).max(500_000).optional(),
  },
  async ({ conversationId, maxChars }) => {
    const thread = readVaultThreads().find((t) => t.id === conversationId);
    if (!thread) {
      return {
        content: [{ type: 'text', text: `Thread not found: ${conversationId}` }],
        isError: true,
      };
    }
    const formatted = formatThreadResponse(thread, maxChars ?? ENV_MAX_THREAD_CHARS);
    return { content: [{ type: 'text', text: formatted.text }] };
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
    const thread = readVaultThreads().find((t) => t.id === conversationId);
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
