import type { Conversation, Message } from '../schema/conversation';
import { redactConversation, type RedactionOptions } from '../security/redactor';
import { sanitizeHttpUrl } from '../security/sanitize';

export interface ExportOptions {
  selectedMessageIds?: string[];
  includeFrontmatter?: boolean;
  includeWatermark?: boolean;
  includeTimestamps?: boolean;
  redactSecrets?: boolean;
  redactionOptions?: RedactionOptions;
}

export function filterSelectedMessages(
  conversation: Conversation,
  selectedMessageIds?: string[],
): Message[] {
  if (!selectedMessageIds || selectedMessageIds.length === 0) {
    return conversation.messages;
  }
  const allowed = new Set(selectedMessageIds);
  return conversation.messages.filter((m) => allowed.has(m.id));
}

function escapeYamlString(value: string): string {
  const singleLine = value.replace(/[\r\n]+/g, ' ').trim();
  const escaped = singleLine.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  return `"${escaped}"`;
}

export function buildYamlFrontmatter(
  conversation: Conversation,
  messageCount: number,
): string {
  const tagsYaml =
    conversation.tags.length > 0
      ? `\n${conversation.tags.map((t) => `  - ${escapeYamlString(t)}`).join('\n')}`
      : ' []';

  const lines = [
    '---',
    `title: ${escapeYamlString(conversation.title)}`,
    `platform: ${conversation.platform}`,
    ...(conversation.model ? [`model: ${escapeYamlString(conversation.model)}`] : []),
    `created_at: ${escapeYamlString(conversation.createdAt)}`,
    `updated_at: ${escapeYamlString(conversation.updatedAt)}`,
    `source_url: ${escapeYamlString(sanitizeHttpUrl(conversation.url))}`,
    `turns: ${messageCount}`,
    `tags:${tagsYaml}`,
    '---',
  ];

  return lines.join('\n');
}

export function exportToMarkdown(
  rawConversation: Conversation,
  options: ExportOptions = {},
): string {
  const {
    selectedMessageIds,
    includeFrontmatter = true,
    includeWatermark = true,
    includeTimestamps = false,
    redactSecrets = false,
    redactionOptions,
  } = options;

  const conversation = redactSecrets
    ? redactConversation(rawConversation, redactionOptions).conversation
    : rawConversation;

  const messages = filterSelectedMessages(conversation, selectedMessageIds);
  const sections: string[] = [];

  if (includeFrontmatter) {
    sections.push(buildYamlFrontmatter(conversation, messages.length));
  }

  const safeTitle =
    conversation.title.replace(/[\r\n]+/g, ' ').trim() || 'Untitled Conversation';
  sections.push(`# ${safeTitle}`);

  for (const msg of messages) {
    const roleLabel =
      msg.role === 'user'
        ? 'User'
        : msg.role === 'assistant'
          ? 'Assistant'
          : 'System';
    const tsSuffix = includeTimestamps ? ` _(${msg.timestamp})_` : '';
    sections.push(`## ${roleLabel}${tsSuffix}\n\n${msg.contentMarkdown.trim()}`);
  }

  if (includeWatermark) {
    sections.push('---\n\n*Exported with VaultAI*');
  }

  return `${sections.join('\n\n')}\n`;
}

export function slugifyFilename(title: string, extension: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  const safeBase = base || 'vaultai-conversation';
  const cleanExt = extension.replace(/^\./, '');
  return cleanExt ? `${safeBase}.${cleanExt}` : safeBase;
}
