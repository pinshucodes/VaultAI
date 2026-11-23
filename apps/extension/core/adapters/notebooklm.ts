import type { CapturedConversationInput, Message } from '../schema/conversation';
import {
  deduplicateTurnContainers,
  elementToMarkdown,
  extractCodeBlocks,
  extractStructuralFallback,
  queryFirst,
} from './dom-utils';
import { resolveSelectors } from './selectors';
import type { ConversationMetadata, PlatformAdapter, PlatformSelectors } from './types';

const NOTEBOOKLM_URL_PATTERN = /^https:\/\/notebooklm\.google\.com(?:\/|$)/i;
const NOTEBOOKLM_ID_PATTERN = /\/(?:notebook|share)\/([a-zA-Z0-9_-]+)/;

export class NotebookLMAdapter implements PlatformAdapter {
  readonly platform = 'notebooklm' as const;

  matchesUrl(url: string): boolean {
    return NOTEBOOKLM_URL_PATTERN.test(url);
  }

  detectConversation(doc: Document, url: string): boolean {
    if (!this.matchesUrl(url)) return false;
    const selectors = resolveSelectors('notebooklm');
    const combined = [
      ...selectors.userTurn,
      ...selectors.assistantTurn,
      ...selectors.turnContainer,
    ].join(', ');
    return doc.querySelectorAll(combined).length > 0;
  }

  getMetadata(doc: Document, url: string): ConversationMetadata {
    const selectors = resolveSelectors('notebooklm');
    const cleanUrl = url.replace(/[?#].*$/, '').replace(/\/+$/, '');
    const idMatch = url.match(NOTEBOOKLM_ID_PATTERN);
    const externalId = idMatch?.[1] ?? `notebooklm_${encodeURIComponent(cleanUrl)}`;
    const rawTitle =
      queryFirst(doc, selectors.title)?.textContent?.trim() ??
      doc.title.replace(/\s*[-|]\s*NotebookLM$/i, '').trim() ??
      'Untitled NotebookLM Note';

    const modelText =
      queryFirst(doc, selectors.modelBadge)?.textContent?.trim() ?? 'Gemini (NotebookLM)';

    return {
      externalId,
      url,
      title: rawTitle || 'Untitled NotebookLM Note',
      model: modelText,
    };
  }

  extractMessages(
    doc: Document,
    overrides?: Partial<PlatformSelectors>,
  ): Message[] {
    const selectors = resolveSelectors('notebooklm', overrides);
    const userSel = selectors.userTurn.join(', ');
    const assistantSel = selectors.assistantTurn.join(', ');

    let nodes = Array.from(doc.querySelectorAll(`${userSel}, ${assistantSel}`));
    if (nodes.length === 0) {
      nodes = Array.from(doc.querySelectorAll(selectors.turnContainer.join(', ')));
    }
    nodes = deduplicateTurnContainers(nodes);

    const now = new Date().toISOString();
    const messages: Message[] = [];

    nodes.forEach((node) => {
      const isAssistant = node.matches(assistantSel);
      const isUser =
        !isAssistant &&
        (node.matches(userSel) || queryFirst(node, selectors.userTurn) !== null);
      const role = isUser
        ? 'user'
        : isAssistant
          ? 'assistant'
          : messages.length % 2 === 0
            ? 'user'
            : 'assistant';
      const bodyNode = queryFirst(node, selectors.messageBody) ?? node;
      const contentMarkdown = elementToMarkdown(bodyNode);
      if (!contentMarkdown) return;

      messages.push({
        id: `notebooklm_msg_${messages.length + 1}`,
        role,
        contentMarkdown,
        timestamp: now,
        codeBlocks: extractCodeBlocks(bodyNode),
      });
    });

    if (messages.length === 0) {
      return extractStructuralFallback(doc);
    }

    return messages;
  }

  capture(
    doc: Document,
    url: string,
    overrides?: Partial<PlatformSelectors>,
  ): CapturedConversationInput {
    const metadata = this.getMetadata(doc, url);
    const messages = this.extractMessages(doc, overrides);

    return {
      platform: this.platform,
      externalId: metadata.externalId,
      url: metadata.url,
      title: metadata.title,
      model: metadata.model,
      hasCode: messages.some((m) => m.codeBlocks.length > 0),
      messages,
      capturedAt: new Date().toISOString(),
    };
  }
}

export const notebooklmAdapter = new NotebookLMAdapter();
