import type { CapturedConversationInput, Message } from '../schema/conversation';
import {
  deduplicateTurnContainers,
  elementToMarkdown,
  extractCodeBlocks,
  extractStructuralFallback,
  queryFirst,
} from './dom-utils';
import type { ConversationMetadata, PlatformAdapter, PlatformSelectors } from './types';

const PERPLEXITY_URL_PATTERN = /^https:\/\/(www\.)?perplexity\.ai(?:\/|$)/i;
const PERPLEXITY_ID_PATTERN = /\/(?:search|share)\/([a-zA-Z0-9._-]+)/;

const DEFAULT_PERPLEXITY_SELECTORS: PlatformSelectors = {
  turnContainer: ['[data-testid="user-query"], [data-testid="answer-content"]'],
  userTurn: ['[data-testid="user-query"]', 'h1[data-testid="query-title"]'],
  assistantTurn: ['[data-testid="answer-content"]', '.prose'],
  messageBody: ['[data-testid="answer-content"]', '.prose'],
  title: ['h1', 'title'],
  modelBadge: ['[data-testid="model-badge"]'],
};

export class PerplexityAdapter implements PlatformAdapter {
  readonly platform = 'perplexity' as const;

  matchesUrl(url: string): boolean {
    return PERPLEXITY_URL_PATTERN.test(url);
  }

  detectConversation(doc: Document, url: string): boolean {
    if (!this.matchesUrl(url)) return false;
    const combined = [
      ...DEFAULT_PERPLEXITY_SELECTORS.userTurn,
      ...DEFAULT_PERPLEXITY_SELECTORS.assistantTurn,
    ].join(', ');
    return doc.querySelectorAll(combined).length > 0;
  }

  getMetadata(doc: Document, url: string): ConversationMetadata {
    const cleanUrl = url.replace(/[?#].*$/, '').replace(/\/+$/, '');
    const idMatch = url.match(PERPLEXITY_ID_PATTERN);
    const externalId = idMatch?.[1] ?? `perplexity_${encodeURIComponent(cleanUrl)}`;
    const rawTitle =
      queryFirst(doc, DEFAULT_PERPLEXITY_SELECTORS.title)?.textContent?.trim() ??
      doc.title.replace(/\s*[-|]\s*Perplexity$/i, '').trim() ??
      'Untitled Perplexity Research';

    const modelText =
      queryFirst(doc, DEFAULT_PERPLEXITY_SELECTORS.modelBadge)?.textContent?.trim() ??
      null;

    return {
      externalId,
      url,
      title: rawTitle || 'Untitled Perplexity Research',
      model: modelText || null,
    };
  }

  extractMessages(
    doc: Document,
    overrides?: Partial<PlatformSelectors>,
  ): Message[] {
    const userSel = (overrides?.userTurn ?? DEFAULT_PERPLEXITY_SELECTORS.userTurn).join(', ');
    const assistantSel = (
      overrides?.assistantTurn ?? DEFAULT_PERPLEXITY_SELECTORS.assistantTurn
    ).join(', ');
    const rawNodes = Array.from(doc.querySelectorAll(`${userSel}, ${assistantSel}`));
    const nodes = deduplicateTurnContainers(rawNodes);
    const now = new Date().toISOString();
    const messages: Message[] = [];

    nodes.forEach((node) => {
      const isUser = node.matches(userSel);
      const isAssistant = node.matches(assistantSel);
      const role = isUser
        ? 'user'
        : isAssistant
          ? 'assistant'
          : messages.length % 2 === 0
            ? 'user'
            : 'assistant';
      const contentMarkdown = elementToMarkdown(node);
      if (!contentMarkdown) return;

      messages.push({
        id: `perplexity_msg_${messages.length + 1}`,
        role,
        contentMarkdown,
        timestamp: now,
        codeBlocks: extractCodeBlocks(node),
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

export const perplexityAdapter = new PerplexityAdapter();
