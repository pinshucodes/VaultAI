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

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB per export file cap
const EXPORT_DIR = path.resolve(
  process.env.VAULTAI_EXPORT_DIR ?? path.join(os.homedir(), 'vaultai-exports'),
);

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

function loadLocalThreads(): VaultThread[] {
  try {
    if (!fs.existsSync(EXPORT_DIR)) return [];
    const dirStat = fs.statSync(EXPORT_DIR);
    if (!dirStat.isDirectory()) return [];

    const threads: VaultThread[] = [];

    for (const entry of fs.readdirSync(EXPORT_DIR)) {
      if (!entry.endsWith('.json') || entry.endsWith('.enc.json')) continue;
      const fullPath = path.resolve(EXPORT_DIR, entry);
      // Path traversal prevention: verify strictly contained within EXPORT_DIR
      if (!fullPath.startsWith(EXPORT_DIR + path.sep)) continue;

      try {
        const stat = fs.lstatSync(fullPath);
        if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_FILE_BYTES) {
          continue;
        }
        const parsed = JSON.parse(
          fs.readFileSync(fullPath, 'utf-8'),
        ) as Partial<VaultThread>;
        if (parsed?.id && parsed?.title && Array.isArray(parsed.messages)) {
          threads.push(parsed as VaultThread);
        }
      } catch {
        // Ignore non-VaultAI or malformed JSON files
      }
    }
    return threads;
  } catch {
    return [];
  }
}

const server = new McpServer({
  name: 'vaultai-mcp',
  version: '1.0.0',
});

server.tool(
  'search_vault',
  'Search locally exported VaultAI conversations from ChatGPT, Claude, Gemini, DeepSeek, Perplexity, and Grok.',
  {
    query: z.string().min(1).max(1000),
    platform: z.string().max(100).optional(),
    hasCode: z.boolean().optional(),
  },
  async ({ query, platform, hasCode }) => {
    const needle = query.toLowerCase();
    const matches = loadLocalThreads()
      .filter((t) => (!platform ? true : (t.platform || '').toLowerCase() === platform.toLowerCase()))
      .filter((t) => (hasCode ? Boolean(t.hasCode) : true))
      .filter((t) => {
        const hay = [
          t.title || '',
          Array.isArray(t.tags) ? t.tags.join(' ') : '',
          ...(Array.isArray(t.messages) ? t.messages.map((m) => m?.contentMarkdown || '') : []),
        ]
          .join('\n')
          .toLowerCase();
        return hay.includes(needle);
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
      .flatMap((m) => (Array.isArray(m?.codeBlocks) ? m.codeBlocks : []))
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
