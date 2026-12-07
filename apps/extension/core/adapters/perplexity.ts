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
import { prependUniqueSelectors } from './selectors';
import type { ConversationMetadata, PlatformAdapter, PlatformSelectors } from './types';

const PERPLEXITY_URL_PATTERN = /^https:\/\/(www\.)?perplexity\.ai(?:\/|$)/i;

const DEFAULT_PERPLEXITY_SELECTORS: PlatformSelectors = {
  turnContainer: ['[data-testid="user-query"], [data-testid="answer-content"]'],
  userTurn: ['[data-testid="user-query"]', 'h1[data-testid="query-title"]'],
  assistantTurn: ['[data-testid="answer-content"]', '.prose'],
  messageBody: ['[data-testid="answer-content"]', '.prose'],
  title: ['h1', 'title'],
  modelBadge: ['[data-testid="model-badge"]'],
};

export function mergePerplexitySelectors(overrides?: Partial<PlatformSelectors>): PlatformSelectors {
  return {
    turnContainer: prependUniqueSelectors(overrides?.turnContainer, DEFAULT_PERPLEXITY_SELECTORS.turnContainer),
    userTurn: prependUniqueSelectors(overrides?.userTurn, DEFAULT_PERPLEXITY_SELECTORS.userTurn),
    assistantTurn: prependUniqueSelectors(overrides?.assistantTurn, DEFAULT_PERPLEXITY_SELECTORS.assistantTurn),
    messageBody: prependUniqueSelectors(overrides?.messageBody, DEFAULT_PERPLEXITY_SELECTORS.messageBody),
    title: prependUniqueSelectors(overrides?.title, DEFAULT_PERPLEXITY_SELECTORS.title),
    modelBadge: prependUniqueSelectors(overrides?.modelBadge, DEFAULT_PERPLEXITY_SELECTORS.modelBadge),
  };
}

export class PerplexityAdapter implements PlatformAdapter {
  readonly platform = 'perplexity' as const;

  matchesUrl(url: string): boolean {
    return PERPLEXITY_URL_PATTERN.test(url);
  }

  detectConversation(doc: Document, url: string, overrides?: Partial<PlatformSelectors>): boolean {
    if (!this.matchesUrl(url)) return false;
    const selectors = mergePerplexitySelectors(overrides);
    return safeQuerySelectorAll(doc, [...selectors.userTurn, ...selectors.assistantTurn]).length > 0;
  }

  getMetadata(doc: Document, url: string, overrides?: Partial<PlatformSelectors>): ConversationMetadata {
    const selectors = mergePerplexitySelectors(overrides);
    const externalId = extractCanonicalExternalId(this.platform, url);
    const rawTitle = resolveTitle(
      doc,
      selectors.title,
      /\s*[-|]\s*Perplexity$/i,
      'Untitled Perplexity Research',
    );

    const modelText =
      queryFirst(doc, selectors.modelBadge)?.textContent?.trim() ??
      null;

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
    const selectors = mergePerplexitySelectors(overrides);
    const rawNodes = filterNonChromeTurns(
      safeQuerySelectorAll(doc, [...selectors.userTurn, ...selectors.assistantTurn]),
    );
    const nodes = deduplicateTurnContainers(rawNodes);
    const now = new Date().toISOString();
    const messages: Message[] = [];

    nodes.forEach((node) => {
      const isUser = safeMatches(node, selectors.userTurn);
      const isAssistant = safeMatches(node, selectors.assistantTurn);
      const role = isUser
        ? 'user'
        : isAssistant
          ? 'assistant'
          : messages.length % 2 === 0
            ? 'user'
            : 'assistant';
      const bodyNode = isUser ? node : (queryFirst(node, selectors.messageBody) ?? node);
      let contentMarkdown = elementToMarkdown(bodyNode);
      if (!contentMarkdown && bodyNode !== node) {
        contentMarkdown = elementToMarkdown(node);
      }
      if (!contentMarkdown) return;

      messages.push({
        id: `perplexity_msg_${messages.length + 1}`,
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

export const perplexityAdapter = new PerplexityAdapter();
