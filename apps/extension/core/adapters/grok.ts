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

const GROK_URL_PATTERN = /^https:\/\/grok\.com(?:\/|$)/i;

const DEFAULT_GROK_SELECTORS: PlatformSelectors = {
  turnContainer: ['[data-testid="user-message"], [data-testid="grok-response"]'],
  userTurn: ['[data-testid="user-message"]'],
  assistantTurn: ['[data-testid="grok-response"]'],
  messageBody: ['.message-bubble', '.markdown'],
  title: ['header h1', 'title'],
  modelBadge: ['[data-testid="model-switcher"]'],
};

export function mergeGrokSelectors(overrides?: Partial<PlatformSelectors>): PlatformSelectors {
  return {
    turnContainer: prependUniqueSelectors(overrides?.turnContainer, DEFAULT_GROK_SELECTORS.turnContainer),
    userTurn: prependUniqueSelectors(overrides?.userTurn, DEFAULT_GROK_SELECTORS.userTurn),
    assistantTurn: prependUniqueSelectors(overrides?.assistantTurn, DEFAULT_GROK_SELECTORS.assistantTurn),
    messageBody: prependUniqueSelectors(overrides?.messageBody, DEFAULT_GROK_SELECTORS.messageBody),
    title: prependUniqueSelectors(overrides?.title, DEFAULT_GROK_SELECTORS.title),
    modelBadge: prependUniqueSelectors(overrides?.modelBadge, DEFAULT_GROK_SELECTORS.modelBadge),
  };
}

export class GrokAdapter implements PlatformAdapter {
  readonly platform = 'grok' as const;

  matchesUrl(url: string): boolean {
    return GROK_URL_PATTERN.test(url);
  }

  detectConversation(doc: Document, url: string, overrides?: Partial<PlatformSelectors>): boolean {
    if (!this.matchesUrl(url)) return false;
    const selectors = mergeGrokSelectors(overrides);
    return safeQuerySelectorAll(doc, [...selectors.userTurn, ...selectors.assistantTurn]).length > 0;
  }

  getMetadata(doc: Document, url: string, overrides?: Partial<PlatformSelectors>): ConversationMetadata {
    const selectors = mergeGrokSelectors(overrides);
    const externalId = extractCanonicalExternalId(this.platform, url);
    const rawTitle = resolveTitle(
      doc,
      selectors.title,
      /\s*[-|]\s*Grok$/i,
      'Untitled Grok Thread',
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
    const selectors = mergeGrokSelectors(overrides);
    const bodySels = selectors.messageBody;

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
      const bodyNode = queryFirst(node, bodySels) ?? node;
      let contentMarkdown = elementToMarkdown(bodyNode);
      if (!contentMarkdown && bodyNode !== node) {
        contentMarkdown = elementToMarkdown(node);
      }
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

export const grokAdapter = new GrokAdapter();
