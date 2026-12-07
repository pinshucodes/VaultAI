import type { CapturedConversationInput, Message } from '../schema/conversation';
import {
  collectTurnContentNodes,
  deduplicateTurnContainers,
  elementToMarkdown,
  extractCanonicalExternalId,
  extractCodeBlocks,
  extractStructuralFallback,
  filterNonChromeTurns,
  mergeDisjointTurnNodes,
  queryFirst,
  resolveEffectiveChatGptUrl,
  resolveTitle,
  safeMatches,
  safeQuerySelectorAll,
} from './dom-utils';
import {
  DEFAULT_SELECTOR_MAP,
  extractPriorityTurnOverrides,
  resolveSelectors,
} from './selectors';
import type { ConversationMetadata, PlatformAdapter, PlatformSelectors } from './types';

const CHATGPT_URL_PATTERN = /^https:\/\/chatgpt\.com(?:\/|$)/i;
const KNOWN_CHATGPT_TURN_SELECTORS = new Set<string>([
  ...DEFAULT_SELECTOR_MAP.chatgpt.turnContainer,
  'article[data-testid^="conversation-turn"]',
]);

export { resolveEffectiveChatGptUrl };

export class ChatGPTAdapter implements PlatformAdapter {
  readonly platform = 'chatgpt' as const;

  matchesUrl(url: string): boolean {
    return CHATGPT_URL_PATTERN.test(url);
  }

  detectConversation(
    doc: Document,
    url: string,
    overrides?: Partial<PlatformSelectors>,
  ): boolean {
    if (!this.matchesUrl(url)) return false;
    const selectors = resolveSelectors('chatgpt', overrides);
    const combined = [
      ...selectors.turnContainer,
      ...selectors.userTurn,
      ...selectors.assistantTurn,
      '[data-rail-chat-transcript="true"]',
      '[data-virtualized-turn]',
      '[data-turn-key]',
      '[data-chatgpt-assistant-response]',
      '[data-user-message-bubble="true"]',
      '[data-message-role]',
      '[data-message-author-role]',
      'article',
      '.markdown',
      '[class*="markdown"]',
    ];
    return safeQuerySelectorAll(doc, combined).length > 0;
  }

  getMetadata(
    doc: Document,
    url: string,
    overrides?: Partial<PlatformSelectors>,
  ): ConversationMetadata {
    const selectors = resolveSelectors('chatgpt', overrides);
    const effectiveUrl = resolveEffectiveChatGptUrl(doc, url);
    const externalId = extractCanonicalExternalId(this.platform, effectiveUrl);

    const rawTitle = resolveTitle(
      doc,
      selectors.title,
      /\s*[-|]\s*ChatGPT$/i,
      'Untitled ChatGPT Thread',
    );

    const modelText =
      queryFirst(doc, selectors.modelBadge)?.textContent?.trim() ?? null;

    return {
      externalId,
      url: effectiveUrl,
      title: rawTitle,
      model: modelText || null,
    };
  }

  extractMessages(
    doc: Document,
    overrides?: Partial<PlatformSelectors>,
  ): Message[] {
    const selectors = resolveSelectors('chatgpt', overrides);
    const tryTier = (tierSelectors: string[]): Element[] =>
      deduplicateTurnContainers(
        filterNonChromeTurns(safeQuerySelectorAll(doc, tierSelectors)).filter(
          (el) => !el.closest('blockquote'),
        ),
      );

    let roleNodes: Element[] = [];
    const priorityOverrides = extractPriorityTurnOverrides(
      overrides?.turnContainer,
      DEFAULT_SELECTOR_MAP.chatgpt.turnContainer,
      KNOWN_CHATGPT_TURN_SELECTORS,
    );
    if (priorityOverrides.length > 0) {
      roleNodes = tryTier(priorityOverrides);
    }
    if (roleNodes.length === 0) {
      roleNodes = tryTier([
        '[data-virtualized-turn]',
        '[data-turn-key]',
        '[data-content-search-turn-key]',
      ]);
      // Augment with non-overlapping strong turns in hybrid DOMs without splitting virtualized turns
      roleNodes = mergeDisjointTurnNodes(
        roleNodes,
        tryTier([
          '[data-message-author-role]',
          '[data-message-role]',
          'li[data-message-role]',
          'article[data-testid^="conversation-turn"]',
          '[data-testid^="conversation-turn"]',
        ]),
      );
      roleNodes = mergeDisjointTurnNodes(
        roleNodes,
        tryTier([
          '.group\\/user-message',
          '[data-chatgpt-assistant-response]',
          '[data-user-message-bubble="true"]',
          '[data-final-response]',
        ]),
      );
    }
    if (roleNodes.length === 0) {
      roleNodes = tryTier(['section[aria-label="Conversation"] article', 'article']);
    }
    if (roleNodes.length === 0) {
      roleNodes = tryTier(selectors.turnContainer);
    }
    if (roleNodes.length === 0) {
      roleNodes = tryTier([...selectors.userTurn, ...selectors.assistantTurn]);
    }
    const now = new Date().toISOString();
    const usedIds = new Set<string>();
    const messages: Message[] = [];

    const WEAK_CHATGPT_ASSISTANT_SET = new Set(['.markdown', '[class*="markdown"]']);
    const strongAssistantSelectors = selectors.assistantTurn.filter(
      (s) => !WEAK_CHATGPT_ASSISTANT_SET.has(s),
    );
    const findNonQuoted = (root: Element, selectorList: string[]): Element | null => {
      for (const sel of selectorList) {
        try {
          const hits = root.querySelectorAll(sel);
          for (const el of hits) {
            if (!el.closest('blockquote')) return el;
          }
        } catch {
          // Ignore invalid CSS selector from remote config
        }
      }
      return null;
    };

    roleNodes.forEach((node, index) => {
      const explicitRole =
        node.getAttribute('data-message-author-role') ??
        node.getAttribute('data-message-role') ??
        findNonQuoted(node, ['[data-message-author-role]'])?.getAttribute('data-message-author-role') ??
        findNonQuoted(node, ['[data-message-role]'])?.getAttribute('data-message-role') ??
        null;
      const hasMarkdown =
        node.querySelector('.markdown, [class*="markdown"], [data-markdown-text-style="assistant-message"]') !== null ||
        node.matches('.markdown, [class*="markdown"], [data-markdown-text-style="assistant-message"]');
      const isSelfAssistant = safeMatches(node, selectors.assistantTurn);
      const isSelfUser = safeMatches(node, selectors.userTurn);
      const isExplicitAssistant =
        explicitRole === 'assistant' ||
        isSelfAssistant ||
        (!isSelfUser &&
          explicitRole !== 'user' &&
          findNonQuoted(node, strongAssistantSelectors) !== null);
      const isExplicitUser =
        !isExplicitAssistant &&
        (explicitRole === 'user' ||
          isSelfUser ||
          findNonQuoted(node, selectors.userTurn) !== null);
      const role = isExplicitUser
        ? 'user'
        : isExplicitAssistant || hasMarkdown
          ? 'assistant'
          : messages.length % 2 === 0
            ? 'user'
            : 'assistant';

      const { contentNodes, usingSelfFallback } = collectTurnContentNodes(
        node,
        selectors.messageBody,
      );
      let contentMarkdown = contentNodes
        .map((bodyEl) => elementToMarkdown(bodyEl))
        .filter(Boolean)
        .join('\n\n')
        .trim();
      if (!contentMarkdown && !usingSelfFallback) {
        contentMarkdown = elementToMarkdown(node);
      }
      if (!contentMarkdown) return;

      const uniqueCodeBlocks = contentNodes.flatMap((bodyEl) =>
        extractCodeBlocks(bodyEl),
      );

      const candidateId =
        node.getAttribute('data-message-id') ??
        node.getAttribute('data-turn-key') ??
        node.getAttribute('data-content-search-turn-key') ??
        node.getAttribute('id') ??
        node.querySelector('[data-message-id]')?.getAttribute('data-message-id') ??
        node.querySelector('[data-turn-key]')?.getAttribute('data-turn-key') ??
        node.querySelector('[data-content-search-turn-key]')?.getAttribute('data-content-search-turn-key') ??
        null;
      const externalMsgId =
        candidateId && !usedIds.has(candidateId)
          ? candidateId
          : `chatgpt_msg_${index + 1}`;
      usedIds.add(externalMsgId);

      messages.push({
        id: externalMsgId,
        role,
        contentMarkdown,
        timestamp: now,
        codeBlocks: uniqueCodeBlocks,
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

export const chatgptAdapter = new ChatGPTAdapter();
