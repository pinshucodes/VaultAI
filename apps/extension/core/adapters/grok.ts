import type { CapturedConversationInput, Message } from '../schema/conversation';
import {
  deduplicateTurnContainers,
  elementToMarkdown,
  extractCodeBlocks,
  extractStructuralFallback,
  queryFirst,
} from './dom-utils';
import type { ConversationMetadata, PlatformAdapter, PlatformSelectors } from './types';

const GROK_URL_PATTERN = /^https:\/\/grok\.com(?:\/|$)/i;
const GROK_ID_PATTERN = /\/(?:chat|share)\/([a-zA-Z0-9_-]+)/;

const DEFAULT_GROK_SELECTORS: PlatformSelectors = {
  turnContainer: ['[data-testid="user-message"], [data-testid="grok-response"]'],
  userTurn: ['[data-testid="user-message"]'],
  assistantTurn: ['[data-testid="grok-response"]'],
  messageBody: ['.message-bubble', '.markdown'],
  title: ['header h1', 'title'],
  modelBadge: ['[data-testid="model-switcher"]'],
};

export class GrokAdapter implements PlatformAdapter {
  readonly platform = 'grok' as const;

  matchesUrl(url: string): boolean {
    return GROK_URL_PATTERN.test(url);
  }

  detectConversation(doc: Document, url: string): boolean {
    if (!this.matchesUrl(url)) return false;
    const combined = [
      ...DEFAULT_GROK_SELECTORS.userTurn,
      ...DEFAULT_GROK_SELECTORS.assistantTurn,
    ].join(', ');
    return doc.querySelectorAll(combined).length > 0;
  }

  getMetadata(doc: Document, url: string): ConversationMetadata {
    const cleanUrl = url.replace(/[?#].*$/, '').replace(/\/+$/, '');
    const idMatch = url.match(GROK_ID_PATTERN);
    const externalId = idMatch?.[1] ?? `grok_${encodeURIComponent(cleanUrl)}`;
    const rawTitle =
      queryFirst(doc, DEFAULT_GROK_SELECTORS.title)?.textContent?.trim() ??
      doc.title.replace(/\s*[-|]\s*Grok$/i, '').trim() ??
      'Untitled Grok Thread';

    const modelText =
      queryFirst(doc, DEFAULT_GROK_SELECTORS.modelBadge)?.textContent?.trim() ??
      null;

    return {
      externalId,
      url,
      title: rawTitle || 'Untitled Grok Thread',
      model: modelText || null,
    };
  }

  extractMessages(
    doc: Document,
    overrides?: Partial<PlatformSelectors>,
  ): Message[] {
    const userSel = (overrides?.userTurn ?? DEFAULT_GROK_SELECTORS.userTurn).join(', ');
    const assistantSel = (
      overrides?.assistantTurn ?? DEFAULT_GROK_SELECTORS.assistantTurn
    ).join(', ');
    const bodySels = overrides?.messageBody ?? DEFAULT_GROK_SELECTORS.messageBody;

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
      const bodyNode = queryFirst(node, bodySels) ?? node;
      const contentMarkdown = elementToMarkdown(bodyNode);
      if (!contentMarkdown) return;

      messages.push({
        id: `grok_msg_${messages.length + 1}`,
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

export const grokAdapter = new GrokAdapter();
