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

const CLAUDE_URL_PATTERN = /^https:\/\/claude\.ai(?:\/|$)/i;
const CLAUDE_ID_PATTERN = /\/(?:chat|share)\/([a-zA-Z0-9_-]+)/;

export class ClaudeAdapter implements PlatformAdapter {
  readonly platform = 'claude' as const;

  matchesUrl(url: string): boolean {
    return CLAUDE_URL_PATTERN.test(url);
  }

  detectConversation(doc: Document, url: string): boolean {
    if (!this.matchesUrl(url)) return false;
    const selectors = resolveSelectors('claude');
    const combined = [
      ...selectors.turnContainer,
      ...selectors.userTurn,
      ...selectors.assistantTurn,
      '.prose',
      '.standard-markdown',
      '[class*="font-claude"]',
      '[class*="font-user"]',
      '[data-testid*="message"]',
      '[data-test-render-count]',
    ].join(', ');
    return doc.querySelectorAll(combined).length > 0;
  }

  getMetadata(doc: Document, url: string): ConversationMetadata {
    const selectors = resolveSelectors('claude');
    const cleanUrl = url.replace(/[?#].*$/, '').replace(/\/+$/, '');
    const idMatch = url.match(CLAUDE_ID_PATTERN);
    const externalId = idMatch?.[1] ?? `claude_${encodeURIComponent(cleanUrl)}`;

    const rawTitle =
      queryFirst(doc, selectors.title)?.textContent?.trim() ??
      doc.title.replace(/\s*[-|]\s*Claude$/i, '').trim() ??
      'Untitled Claude Thread';

    const modelText =
      queryFirst(doc, selectors.modelBadge)?.textContent?.trim() ?? null;

    return {
      externalId,
      url,
      title: rawTitle || 'Untitled Claude Thread',
      model: modelText || null,
    };
  }

  extractMessages(
    doc: Document,
    overrides?: Partial<PlatformSelectors>,
  ): Message[] {
    const selectors = resolveSelectors('claude', overrides);
    const userSelector = selectors.userTurn.join(', ');
    const assistantSelector = selectors.assistantTurn.join(', ');
    const combinedSelector = `${userSelector}, ${assistantSelector}`;

    // 1. Try turn containers first to preserve document sequence
    let candidateNodes: Element[] = [];
    const containerNodes = Array.from(
      doc.querySelectorAll(selectors.turnContainer.join(', ')),
    );

    if (containerNodes.length > 0) {
      candidateNodes = deduplicateTurnContainers(containerNodes);
    }

    // 2. Fall back to combined explicit user/assistant turns if no containers found
    if (candidateNodes.length === 0) {
      const explicitNodes = Array.from(
        doc.querySelectorAll(`${userSelector}, ${assistantSelector}`),
      );
      candidateNodes = deduplicateTurnContainers(explicitNodes);
    }
    const now = new Date().toISOString();
    const seenElements = new Set<Element>();
    const messages: Message[] = [];

    candidateNodes.forEach((node) => {
      // Skip nested matches if an ancestor or descendant was already processed as a turn
      if (
        Array.from(seenElements).some(
          (parent) => parent.contains(node) || node.contains(parent),
        )
      ) {
        return;
      }

      const isSelfAssistant = node.matches(assistantSelector);
      const isSelfUser = node.matches(userSelector);
      const isExplicitAssistant =
        isSelfAssistant ||
        (!isSelfUser && (
          queryFirst(node, selectors.assistantTurn) !== null ||
          node.querySelector('.standard-markdown, .prose, [class*="font-claude"]') !== null
        ));
      const isExplicitUser =
        !isExplicitAssistant &&
        (isSelfUser || queryFirst(node, selectors.userTurn) !== null);

      // Use messages.length instead of loop index to prevent parity desynchronization
      const role = isExplicitUser
        ? 'user'
        : isExplicitAssistant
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

      seenElements.add(node);
      const codeBlocks = extractCodeBlocks(bodyNode).concat(
        bodyNode !== node ? extractCodeBlocks(node) : [],
      );
      const uniqueCodeBlocks = codeBlocks.filter(
        (cb, i, arr) => arr.findIndex((x) => x.code === cb.code) === i,
      );

      messages.push({
        id: `claude_msg_${messages.length + 1}`,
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

export const claudeAdapter = new ClaudeAdapter();
