import type { Conversation } from '../schema/conversation';
import { redactConversation } from '../security/redactor';
import { sanitizeHttpUrl } from '../security/sanitize';
import {
  exportToMarkdown,
  filterSelectedMessages,
  type ExportOptions,
} from './markdown';

function maybeRedact(
  conversation: Conversation,
  options: ExportOptions,
): Conversation {
  return options.redactSecrets
    ? redactConversation(conversation, options.redactionOptions).conversation
    : conversation;
}

export function exportToPlainText(
  rawConversation: Conversation,
  options: ExportOptions = {},
): string {
  const conversation = maybeRedact(rawConversation, options);
  const messages = filterSelectedMessages(
    conversation,
    options.selectedMessageIds,
  );
  const header = [
    conversation.title,
    `Platform: ${conversation.platform.toUpperCase()}${conversation.model ? ` (${conversation.model})` : ''}`,
    `Source: ${sanitizeHttpUrl(conversation.url)}`,
    `Captured: ${conversation.updatedAt}`,
    '',
  ].join('\n');

  const body = messages
    .map((m) => `[${m.role.toUpperCase()}]\n${m.contentMarkdown.trim()}`)
    .join('\n\n----------------------------------------\n\n');

  const footer =
    options.includeWatermark !== false ? '\n\nExported with VaultAI\n' : '\n';

  return `${header}\n${body}${footer}`;
}

export function exportToJson(
  rawConversation: Conversation,
  options: ExportOptions = {},
): string {
  const conversation = maybeRedact(rawConversation, options);
  const messages = filterSelectedMessages(
    conversation,
    options.selectedMessageIds,
  );
  const payload = {
    ...conversation,
    url: sanitizeHttpUrl(conversation.url),
    messages,
    exportedAt: new Date().toISOString(),
  };
  return `${JSON.stringify(payload, null, 2)}\n`;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function markdownToBasicHtml(md: string): string {
  // First escape all raw HTML characters to prevent ANY HTML / XSS injection
  const safeMd = escapeHtml(md.replace(/\r\n/g, '\n'));

  // Safely extract fenced code blocks (3+ backticks) into nonce-tagged placeholders
  const nonce = Math.random().toString(36).slice(2, 10);
  const placeholders: string[] = [];
  const textWithFencesProtected = safeMd.replace(
    /^(`{3,})([a-z0-9_+#.-]*)[^\n`]*\n([\s\S]*?)^\1[ \t]*$/gim,
    (_match, _fence: string, lang: string, code: string) => {
      const idx = placeholders.length;
      placeholders.push(
        `<pre><code data-lang="${lang.trim()}">${code.trimEnd()}</code></pre>`,
      );
      return `\n\n__VAULTAI_CODE_${nonce}_${idx}__\n\n`;
    },
  );

  const phRegex = new RegExp(`^__VAULTAI_CODE_${nonce}_(\\d+)__$`);
  return textWithFencesProtected
    .split(/\n{2,}/)
    .map((block) => {
      const trimmed = block.trim();
      if (!trimmed) return '';
      const phMatch = trimmed.match(phRegex);
      if (phMatch) {
        return placeholders[Number(phMatch[1])] ?? '';
      }
      const formatted = trimmed
        .replace(/`([^`]+)`/g, '<code>$1</code>')
        .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
        .replace(/\n/g, '<br/>');
      return `<p>${formatted}</p>`;
    })
    .filter(Boolean)
    .join('\n');
}

export function exportToRichHtml(
  rawConversation: Conversation,
  options: ExportOptions = {},
): string {
  const conversation = maybeRedact(rawConversation, options);
  const messages = filterSelectedMessages(
    conversation,
    options.selectedMessageIds,
  );

  const turnsHtml = messages
    .map((m) => {
      const roleTitle = m.role === 'user' ? 'User' : 'Assistant';
      return `<section><h2>${roleTitle}</h2>${markdownToBasicHtml(m.contentMarkdown)}</section>`;
    })
    .join('\n');

  const footer =
    options.includeWatermark !== false
      ? '<footer><p><em>Exported with VaultAI</em></p></footer>'
      : '';

  const safeHref = escapeHtml(sanitizeHttpUrl(conversation.url));

  return `<article><h1>${escapeHtml(conversation.title)}</h1><p><small>${escapeHtml(conversation.platform.toUpperCase())} · <a href="${safeHref}">Original thread</a></small></p>${turnsHtml}${footer}</article>`;
}

export async function copyConversationToClipboard(
  conversation: Conversation,
  mode: 'markdown' | 'rich-html',
  options: ExportOptions = {},
): Promise<void> {
  const markdown = exportToMarkdown(conversation, options);

  if (mode === 'rich-html' && typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
    const html = exportToRichHtml(conversation, options);
    const item = new ClipboardItem({
      'text/html': new Blob([html], { type: 'text/html' }),
      'text/plain': new Blob([markdown], { type: 'text/plain' }),
    });
    await navigator.clipboard.write([item]);
    return;
  }

  await navigator.clipboard.writeText(markdown);
}

export function triggerFileDownload(
  content: string,
  filename: string,
  mimeType: string,
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
