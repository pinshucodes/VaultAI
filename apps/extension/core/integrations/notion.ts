import type { Conversation } from '../schema/conversation';
import { redactConversation, type RedactionOptions } from '../security/redactor';
import { sanitizeHttpUrl } from '../security/sanitize';

export interface NotionConfig {
  token: string;
  databaseId: string;
}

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

    // Split text and fenced code blocks cleanly
    const parts = msg.contentMarkdown.split(/(```[a-z0-9_+#.-]*\n[\s\S]*?```)/gi);
    for (const part of parts) {
      const trimmed = part.trim();
      if (!trimmed) continue;

      const codeMatch = trimmed.match(/^```([a-z0-9_+#.-]*)\n([\s\S]*?)```$/i);
      if (codeMatch) {
        const lang = normalizeNotionLanguage(codeMatch[1] ?? '');
        for (const chunk of chunkText(codeMatch[2] ?? '')) {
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
        for (const chunk of chunkText(trimmed)) {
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

  // Notion API accepts up to 100 children per initial page creation call
  return blocks.slice(0, 100);
}

export async function getNotionConfig(): Promise<NotionConfig | null> {
  try {
    const res = await chrome.storage.local.get(NOTION_CONFIG_KEY);
    const cfg = res[NOTION_CONFIG_KEY] as Partial<NotionConfig> | undefined;
    if (cfg?.token && cfg?.databaseId) {
      return { token: cfg.token, databaseId: cfg.databaseId };
    }
    return null;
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
        multi_select: conversation.tags.slice(0, 10).map((t) => ({ name: t })),
      },
      'Source URL': {
        url: sanitizeHttpUrl(conversation.url),
      },
    },
    children: buildNotionBlocks(conversation),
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
    throw new Error(errText || `Notion push failed (HTTP ${res.status}).`);
  }

  const data = (await res.json()) as { id: string; url: string };
  return {
    pageId: data.id,
    pageUrl: sanitizeHttpUrl(data.url),
  };
}
