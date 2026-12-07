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

const CLAUDE_URL_PATTERN = /^https:\/\/claude\.ai(?:\/|$)/i;
const DEFAULT_CLAUDE_TURN_SET = new Set<string>(DEFAULT_SELECTOR_MAP.claude.turnContainer);

export class ClaudeAdapter implements PlatformAdapter {
  readonly platform = 'claude' as const;

  matchesUrl(url: string): boolean {
    return CLAUDE_URL_PATTERN.test(url);
  }

  detectConversation(
    doc: Document,
    url: string,
    overrides?: Partial<PlatformSelectors>,
  ): boolean {
    if (!this.matchesUrl(url)) return false;
    const selectors = resolveSelectors('claude', overrides);
    const combined = [
      ...selectors.turnContainer,
      ...selectors.userTurn,
      ...selectors.assistantTurn,
      '[role="feed"][aria-label="Chat messages"]',
      '[data-transcript-row="true"]',
      '[data-cds="UserMessage"]',
      '[data-cds="AssistantMessage"]',
      '.prose',
      '.standard-markdown',
      '[class*="font-claude"]',
      '[class*="font-user"]',
      '[data-testid*="message"]',
      '[data-test-render-count]',
    ];
    return safeQuerySelectorAll(doc, combined).length > 0;
  }

  getMetadata(
    doc: Document,
    url: string,
    overrides?: Partial<PlatformSelectors>,
  ): ConversationMetadata {
    const selectors = resolveSelectors('claude', overrides);
    const externalId = extractCanonicalExternalId(this.platform, url);

    const rawTitle = resolveTitle(
      doc,
      selectors.title,
      /\s*[-|]\s*Claude$/i,
      'Untitled Claude Thread',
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
    const selectors = resolveSelectors('claude', overrides);
    const tryTier = (tierSelectors: string[]): Element[] =>
      deduplicateTurnContainers(
        filterNonChromeTurns(safeQuerySelectorAll(doc, tierSelectors)).filter(
          (el) => !el.closest('blockquote'),
        ),
      );

    // 1. Try custom/reordered remote overrides, then tiered turn containers to preserve document sequence
    // without letting inner Tailwind .group / .prose / .standard-markdown nodes split a single turn.
    let candidateNodes: Element[] = [];
    const priorityOverrides = extractPriorityTurnOverrides(
      overrides?.turnContainer,
      DEFAULT_SELECTOR_MAP.claude.turnContainer,
      DEFAULT_CLAUDE_TURN_SET,
    );
    if (priorityOverrides.length > 0) {
      candidateNodes = tryTier(priorityOverrides);
    }
    if (candidateNodes.length === 0) {
      candidateNodes = tryTier([
        'article[role="article"][data-transcript-row="true"]',
        '[data-transcript-row="true"]',
      ]);
      candidateNodes = mergeDisjointTurnNodes(
        candidateNodes,
        tryTier(['[data-cds="UserMessage"]', '[data-cds="AssistantMessage"]']),
      );
      candidateNodes = mergeDisjointTurnNodes(
        candidateNodes,
        tryTier([
          'article[data-perf-row="human"]',
          'article[data-perf-row="assistant"]',
          '[data-perf-row="human"]',
          '[data-perf-row="assistant"]',
        ]),
      );
      candidateNodes = mergeDisjointTurnNodes(
        candidateNodes,
        tryTier(['[data-test-render-count]']),
      );
    }
    if (candidateNodes.length === 0) {
      candidateNodes = tryTier([
        '[data-testid="user-message"]',
        '[data-testid="assistant-message"]',
        '[data-testid="chat-message-content"]',
        'div.font-user-message',
        'div.font-claude-message',
        'div[class*="font-user"]',
        'div[class*="font-claude"]',
      ]);
    }
    if (candidateNodes.length === 0) {
      candidateNodes = tryTier(selectors.turnContainer);
    }

    // 2. Fall back to combined explicit user/assistant turns if no containers found
    if (candidateNodes.length === 0) {
      candidateNodes = tryTier([...selectors.userTurn, ...selectors.assistantTurn]);
    }
    const now = new Date().toISOString();
    const seenElements = new Set<Element>();
    const usedIds = new Set<string>();
    const messages: Message[] = [];

    const WEAK_CLAUDE_ASSISTANT_SET = new Set([
      '.prose',
      '.standard-markdown',
      '[data-cds="Prose"].prose',
      'div[class*="font-tiempos"]',
      '[data-testid="chat-message-content"]',
      '[data-testid*="message-content"]',
      '[data-is-streaming]',
    ]);
    const strongAssistantSelectors = selectors.assistantTurn.filter(
      (s) => !WEAK_CLAUDE_ASSISTANT_SET.has(s),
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

    candidateNodes.forEach((node) => {
      // Skip nested matches if an ancestor or descendant was already processed as a turn
      if (
        Array.from(seenElements).some(
          (parent) => parent.contains(node) || node.contains(parent),
        )
      ) {
        return;
      }

      const isSelfAssistant = safeMatches(node, selectors.assistantTurn);
      const isSelfUser = safeMatches(node, selectors.userTurn);
      const hasStrongAssistant =
        isSelfAssistant ||
        (!isSelfUser && findNonQuoted(node, strongAssistantSelectors) !== null);
      const hasStrongUser =
        !hasStrongAssistant &&
        (isSelfUser || findNonQuoted(node, selectors.userTurn) !== null);
      const hasGenericAssistant =
        !hasStrongUser &&
        (findNonQuoted(node, selectors.assistantTurn) !== null ||
          node.querySelector('.standard-markdown, .prose, [class*="font-claude"]') !== null);

      // Use messages.length instead of loop index to prevent parity desynchronization
      const role = hasStrongUser
        ? 'user'
        : hasStrongAssistant || hasGenericAssistant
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

      seenElements.add(node);
      const uniqueCodeBlocks = contentNodes.flatMap((bodyEl) =>
        extractCodeBlocks(bodyEl),
      );

      const candidateId =
        node.getAttribute('data-turn-key') ??
        node.getAttribute('data-message-id') ??
        node.querySelector('[data-turn-key]')?.getAttribute('data-turn-key') ??
        node.querySelector('[data-message-id]')?.getAttribute('data-message-id') ??
        null;
      const msgId =
        candidateId && !usedIds.has(candidateId)
          ? candidateId
          : `claude_msg_${messages.length + 1}`;
      usedIds.add(msgId);

      messages.push({
        id: msgId,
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

export const claudeAdapter = new ClaudeAdapter();
