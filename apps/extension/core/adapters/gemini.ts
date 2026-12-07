import type { CapturedConversationInput, Message } from '../schema/conversation';
import {
  deduplicateTurnContainers,
  elementToMarkdown,
  extractCanonicalExternalId,
  extractCodeBlocks,
  extractStructuralFallback,
  filterNonChromeTurns,
  queryFirst,
  resolveTitle,
  safeMatches,
  safeQuerySelectorAll,
} from './dom-utils';
import { resolveSelectors } from './selectors';
import type { ConversationMetadata, PlatformAdapter, PlatformSelectors } from './types';

const GEMINI_URL_PATTERN = /^https:\/\/gemini\.google\.com(?:\/|$)/i;

export class GeminiAdapter implements PlatformAdapter {
  readonly platform = 'gemini' as const;

  matchesUrl(url: string): boolean {
    return GEMINI_URL_PATTERN.test(url);
  }

  detectConversation(
    doc: Document,
    url: string,
    overrides?: Partial<PlatformSelectors>,
  ): boolean {
    if (!this.matchesUrl(url)) return false;
    const selectors = resolveSelectors('gemini', overrides);
    return safeQuerySelectorAll(doc, [...selectors.userTurn, ...selectors.assistantTurn]).length > 0;
  }

  getMetadata(
    doc: Document,
    url: string,
    overrides?: Partial<PlatformSelectors>,
  ): ConversationMetadata {
    const selectors = resolveSelectors('gemini', overrides);
    const externalId = extractCanonicalExternalId(this.platform, url);

    const rawTitle = resolveTitle(
      doc,
      selectors.title,
      /\s*[-|]\s*(Google\s+)?Gemini$/i,
      'Untitled Gemini Thread',
    );

    const modelText =
      queryFirst(doc, selectors.modelBadge)?.textContent?.trim() ?? null;

    return {
      externalId,
      url,
      title: rawTitle,
      model: modelText || null,
    };
  }

  extractMessages(
    doc: Document,
    overrides?: Partial<PlatformSelectors>,
  ): Message[] {
    const selectors = resolveSelectors('gemini', overrides);

    let turnNodes = filterNonChromeTurns(
      safeQuerySelectorAll(doc, [...selectors.userTurn, ...selectors.assistantTurn]),
    );
    if (turnNodes.length === 0) {
      turnNodes = filterNonChromeTurns(
        safeQuerySelectorAll(doc, selectors.turnContainer),
      );
    }
    turnNodes = deduplicateTurnContainers(turnNodes);
    const now = new Date().toISOString();
    const messages: Message[] = [];

    turnNodes.forEach((node) => {
      const isAssistant = safeMatches(node, selectors.assistantTurn);
      const isUser =
        !isAssistant &&
        (safeMatches(node, selectors.userTurn) || queryFirst(node, selectors.userTurn) !== null);
      const role = isUser
        ? 'user'
        : isAssistant
          ? 'assistant'
          : messages.length % 2 === 0
            ? 'user'
            : 'assistant';
      const bodyNode = queryFirst(node, selectors.messageBody) ?? node;
      let contentMarkdown = elementToMarkdown(bodyNode);
      if (!contentMarkdown && bodyNode !== node) {
        contentMarkdown = elementToMarkdown(node);
      }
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
    const metadata = this.getMetadata(doc, url, overrides);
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
