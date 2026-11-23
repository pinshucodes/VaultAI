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

const GEMINI_URL_PATTERN = /^https:\/\/gemini\.google\.com(?:\/|$)/i;
const GEMINI_ID_PATTERN = /\/(?:app|share)\/([a-zA-Z0-9_-]+)/;

export class GeminiAdapter implements PlatformAdapter {
  readonly platform = 'gemini' as const;

  matchesUrl(url: string): boolean {
    return GEMINI_URL_PATTERN.test(url);
  }

  detectConversation(doc: Document, url: string): boolean {
    if (!this.matchesUrl(url)) return false;
    const selectors = resolveSelectors('gemini');
    const combined = [...selectors.userTurn, ...selectors.assistantTurn].join(', ');
    return doc.querySelectorAll(combined).length > 0;
  }

  getMetadata(doc: Document, url: string): ConversationMetadata {
    const selectors = resolveSelectors('gemini');
    const cleanUrl = url.replace(/[?#].*$/, '').replace(/\/+$/, '');
    const idMatch = url.match(GEMINI_ID_PATTERN);
    const externalId = idMatch?.[1] ?? `gemini_${encodeURIComponent(cleanUrl)}`;

    const rawTitle =
      queryFirst(doc, selectors.title)?.textContent?.trim() ??
      doc.title.replace(/\s*[-|]\s*(Google\s+)?Gemini$/i, '').trim() ??
      'Untitled Gemini Thread';

    const modelText =
      queryFirst(doc, selectors.modelBadge)?.textContent?.trim() ?? null;

    return {
      externalId,
      url,
      title: rawTitle || 'Untitled Gemini Thread',
      model: modelText || null,
    };
  }

  extractMessages(
    doc: Document,
    overrides?: Partial<PlatformSelectors>,
  ): Message[] {
    const selectors = resolveSelectors('gemini', overrides);
    const userSelector = selectors.userTurn.join(', ');
    const assistantSelector = selectors.assistantTurn.join(', ');
    const combined = `${userSelector}, ${assistantSelector}`;

    let turnNodes = Array.from(doc.querySelectorAll(combined));
    if (turnNodes.length === 0) {
      turnNodes = Array.from(doc.querySelectorAll(selectors.turnContainer.join(', ')));
    }
    turnNodes = deduplicateTurnContainers(turnNodes);
    const now = new Date().toISOString();
    const messages: Message[] = [];

    turnNodes.forEach((node) => {
      const isAssistant = node.matches(assistantSelector);
      const isUser =
        !isAssistant &&
        (node.matches(userSelector) || queryFirst(node, selectors.userTurn) !== null);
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
        id: `gemini_msg_${messages.length + 1}`,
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

export const geminiAdapter = new GeminiAdapter();
