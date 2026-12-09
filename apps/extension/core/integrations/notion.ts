import { z } from 'zod';
import type { Conversation } from '../schema/conversation';
import { redactConversation, type RedactionOptions } from '../security/redactor';
import { sanitizeHttpUrl } from '../security/sanitize';

export interface NotionConfig {
  token: string;
  databaseId: string;
}

const NotionConfigSchema = z.object({
  token: z.string().trim().min(1),
  databaseId: z.string().trim().min(1),
});

export interface PushToNotionOptions {
  redactSecrets?: boolean;
  redactionOptions?: RedactionOptions;
}

const NOTION_CONFIG_KEY = 'vaultai_notion_config_v1';
const NOTION_RICH_TEXT_LIMIT = 1900;

const NOTION_LANG_MAP: Record<string, string> = {
  ts: 'typescript',
  tsx: 'typescript',
  js: 'javascript',
  jsx: 'javascript',
  py: 'python',
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  yml: 'yaml',
  md: 'markdown',
  rs: 'rust',
  cs: 'c#',
  cpp: 'c++',
  sql: 'sql',
  json: 'json',
  html: 'html',
  css: 'css',
  go: 'go',
  java: 'java',
  lua: 'lua',
  mermaid: 'mermaid',
};

export function normalizeNotionLanguage(lang: string): string {
  const key = lang.trim().toLowerCase();
  return NOTION_LANG_MAP[key] ?? 'plain text';
}

export function chunkText(text: string, maxLen: number = NOTION_RICH_TEXT_LIMIT): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  const chunks: string[] = [];
  for (let i = 0; i < trimmed.length; i += maxLen) {
    chunks.push(trimmed.slice(i, i + maxLen));
  }
  return chunks;
}

export function buildNotionBlocks(conversation: Conversation): Record<string, unknown>[] {
  const blocks: Record<string, unknown>[] = [];

  for (const msg of conversation.messages) {
    const roleLabel =
      msg.role === 'user' ? 'User' : msg.role === 'assistant' ? 'Assistant' : 'System';

    blocks.push({
      object: 'block',
      type: 'heading_2',
      heading_2: {
        rich_text: [{ type: 'text', text: { content: roleLabel } }],
      },
    });

    // Split text and variable-length fenced code blocks (3+ backticks) cleanly
    const normalized = msg.contentMarkdown.replace(/\r\n/g, '\n');
    const codeFenceRegex = /^(`{3,})([a-z0-9_+#.-]*)[^\n`]*\n([\s\S]*?)^\1[ \t]*$/gim;
    let cursor = 0;
    const segments: Array<{ kind: 'text'; text: string } | { kind: 'code'; lang: string; code: string }> = [];
    for (const match of normalized.matchAll(codeFenceRegex)) {
      const idx = match.index ?? 0;
      if (idx > cursor) {
        segments.push({ kind: 'text', text: normalized.slice(cursor, idx) });
      }
      segments.push({
        kind: 'code',
        lang: match[2] ?? '',
        code: match[3] ?? '',
      });
      cursor = idx + match[0].length;
    }
    if (cursor < normalized.length) {
      segments.push({ kind: 'text', text: normalized.slice(cursor) });
    }

    for (const seg of segments) {
      if (seg.kind === 'code') {
        const lang = normalizeNotionLanguage(seg.lang);
        for (const chunk of chunkText(seg.code)) {
          blocks.push({
            object: 'block',
            type: 'code',
            code: {
              language: lang,
              rich_text: [{ type: 'text', text: { content: chunk } }],
            },
          });
        }
      } else {
        for (const chunk of chunkText(seg.text)) {
          blocks.push({
            object: 'block',
            type: 'paragraph',
            paragraph: {
              rich_text: [{ type: 'text', text: { content: chunk } }],
            },
          });
        }
      }
    }
  }

  return blocks;
}

const NOTION_BATCH_LIMIT = 100;

async function appendNotionBlocksInBatches(
  pageId: string,
  remainingBlocks: Record<string, unknown>[],
  token: string,
  fetchImpl: typeof fetch,
): Promise<void> {
  for (let i = 0; i < remainingBlocks.length; i += NOTION_BATCH_LIMIT) {
    const batch = remainingBlocks.slice(i, i + NOTION_BATCH_LIMIT);
    const patchRes = await fetchImpl(
      `https://api.notion.com/v1/blocks/${encodeURIComponent(pageId)}/children`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          'Notion-Version': '2022-06-28',
        },
        body: JSON.stringify({ children: batch }),
      },
    );
    if (!patchRes.ok) {
      const errText = await patchRes.text().catch(() => '');
      throw new Error(
        `Notion block append failed at offset ${i + NOTION_BATCH_LIMIT}: ${errText || `HTTP ${patchRes.status}`}`,
      );
    }
  }
}

export async function getNotionConfig(): Promise<NotionConfig | null> {
  try {
    const res = await chrome.storage.local.get(NOTION_CONFIG_KEY);
    const parsed = NotionConfigSchema.safeParse(res[NOTION_CONFIG_KEY]);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function saveNotionConfig(config: NotionConfig): Promise<void> {
  await chrome.storage.local.set({
    [NOTION_CONFIG_KEY]: {
      token: config.token.trim(),
      databaseId: config.databaseId.trim(),
    },
  });
}

export async function clearNotionConfig(): Promise<void> {
  await chrome.storage.local.remove(NOTION_CONFIG_KEY);
}

export async function pushConversationToNotion(
  rawConversation: Conversation,
  config: NotionConfig,
  fetchImpl: typeof fetch = fetch,
  options?: PushToNotionOptions,
): Promise<{ pageId: string; pageUrl: string }> {
  if (!config.token || !config.databaseId) {
    throw new Error('Notion integration token and database ID are required.');
  }

  const conversation = options?.redactSecrets
    ? redactConversation(rawConversation, options.redactionOptions).conversation
    : rawConversation;

  const safeUrl = sanitizeHttpUrl(conversation.url);
  const safeTags = conversation.tags
    .map((t) => t.replace(/,/g, '').trim().slice(0, 100))
    .filter(Boolean)
    .slice(0, 10);

  const allBlocks = buildNotionBlocks(conversation);
  const body = {
    parent: { database_id: config.databaseId },
    properties: {
      Name: {
        title: [{ text: { content: conversation.title.slice(0, 200) } }],
      },
      Platform: {
        select: { name: conversation.platform.toUpperCase() },
      },
      Tags: {
        multi_select: safeTags.map((t) => ({ name: t })),
      },
      ...(safeUrl !== '#' ? { 'Source URL': { url: safeUrl } } : {}),
    },
    children: allBlocks.slice(0, NOTION_BATCH_LIMIT),
  };

  const res = await fetchImpl('https://api.notion.com/v1/pages', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.token}`,
      'Content-Type': 'application/json',
      'Notion-Version': '2022-06-28',
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    // Fallback if user's Notion database only has a default Title/Name column (missing Platform/Tags/Source URL)
    if (res.status === 400 && /property|Platform|Tags|Source URL/i.test(errText)) {
      const safeUrl = sanitizeHttpUrl(conversation.url);
      const metadataBlock = {
        object: 'block',
        type: 'callout',
        callout: {
          rich_text: [
            {
              type: 'text',
              text: {
                content: `${conversation.platform.toUpperCase()} · ${safeUrl}${conversation.tags.length ? ` · ${conversation.tags.map((t) => `#${t}`).join(' ')}` : ''}`,
              },
            },
          ],
        },
      };
      const minimalBlocks = [metadataBlock, ...allBlocks];
      const minimalBody = {
        parent: { database_id: config.databaseId },
        properties: {
          title: {
            title: [{ text: { content: conversation.title.slice(0, 200) } }],
          },
        },
        children: minimalBlocks.slice(0, NOTION_BATCH_LIMIT),
      };
      const retryRes = await fetchImpl('https://api.notion.com/v1/pages', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.token}`,
          'Content-Type': 'application/json',
          'Notion-Version': '2022-06-28',
        },
        body: JSON.stringify(minimalBody),
      });
      if (retryRes.ok) {
        const retryData = (await retryRes.json()) as { id: string; url: string };
        if (minimalBlocks.length > NOTION_BATCH_LIMIT) {
          await appendNotionBlocksInBatches(
            retryData.id,
            minimalBlocks.slice(NOTION_BATCH_LIMIT),
            config.token,
            fetchImpl,
          );
        }
        return {
          pageId: retryData.id,
          pageUrl: sanitizeHttpUrl(retryData.url),
        };
      }
    }

    let friendly = errText;
    try {
      const parsed = JSON.parse(errText) as { message?: string };
      if (parsed?.message) friendly = parsed.message;
    } catch {
      // keep raw text
    }
    throw new Error(friendly || `Notion push failed (HTTP ${res.status}).`);
  }

  const data = (await res.json()) as { id: string; url: string };
  if (allBlocks.length > NOTION_BATCH_LIMIT) {
    await appendNotionBlocksInBatches(
      data.id,
      allBlocks.slice(NOTION_BATCH_LIMIT),
      config.token,
      fetchImpl,
    );
  }
  return {
    pageId: data.id,
    pageUrl: sanitizeHttpUrl(data.url),
  };
}
