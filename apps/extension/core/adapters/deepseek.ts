import type { CapturedConversationInput, CodeBlock, Message } from '../schema/conversation';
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

const DEEPSEEK_URL_PATTERN = /^https:\/\/chat\.deepseek\.com(?:\/|$)/i;

export class DeepSeekAdapter implements PlatformAdapter {
  readonly platform = 'deepseek' as const;

  matchesUrl(url: string): boolean {
    return DEEPSEEK_URL_PATTERN.test(url);
  }

  detectConversation(
    doc: Document,
    url: string,
    overrides?: Partial<PlatformSelectors>,
  ): boolean {
    if (!this.matchesUrl(url)) return false;
    const selectors = resolveSelectors('deepseek', overrides);
    return safeQuerySelectorAll(doc, [...selectors.userTurn, ...selectors.assistantTurn]).length > 0;
  }

  getMetadata(
    doc: Document,
    url: string,
    overrides?: Partial<PlatformSelectors>,
  ): ConversationMetadata {
    const selectors = resolveSelectors('deepseek', overrides);
    const externalId = extractCanonicalExternalId(this.platform, url);

    const rawTitle = resolveTitle(
      doc,
      selectors.title,
      /\s*[-|]\s*DeepSeek$/i,
      'Untitled DeepSeek Thread',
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
    const selectors = resolveSelectors('deepseek', overrides);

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
      const isExplicitUser =
        safeMatches(node, selectors.userTurn) ||
        node.getAttribute('data-role') === 'user' ||
        node.getAttribute('data-message-role') === 'user';
      const isExplicitAssistant =
        safeMatches(node, selectors.assistantTurn) ||
        node.getAttribute('data-role') === 'assistant' ||
        node.getAttribute('data-message-role') === 'assistant';
      const role = isExplicitUser
        ? 'user'
        : isExplicitAssistant
          ? 'assistant'
          : messages.length % 2 === 0
            ? 'user'
            : 'assistant';

      let contentMarkdown = '';
      let codeBlocks: CodeBlock[] = [];

      if (role === 'user') {
        const bodyNode = queryFirst(node, selectors.messageBody) ?? node;
        contentMarkdown = elementToMarkdown(bodyNode);
        codeBlocks = extractCodeBlocks(bodyNode);
      } else {
        const thinkSelector =
          '.ds-think-content, div[class*="reasoning"], [data-testid="thinking-block"], [data-testid="reasoning-block"], .reasoning-block';
        const rawThinkNodes = Array.from(node.querySelectorAll(thinkSelector));
        const thinkNodes = rawThinkNodes.filter(
          (tNode) => !rawThinkNodes.some((other) => other !== tNode && other.contains(tNode)),
        );

        // Clone node so we can safely remove reasoning block before reading body markdown,
        // without mutating the live DOM tree
        const turnClone = node.cloneNode(true) as Element;
        turnClone.querySelectorAll(thinkSelector).forEach((el) => el.remove());

        const bodyNode = queryFirst(turnClone, selectors.messageBody) ?? turnClone;
        const bodyMd = elementToMarkdown(bodyNode);
        const bodyCodeBlocks = extractCodeBlocks(bodyNode);
        const thinkCodeBlocks = thinkNodes.flatMap((tNode) => extractCodeBlocks(tNode));
        codeBlocks = bodyCodeBlocks
          .concat(thinkCodeBlocks)
          .filter((cb, i, arr) => arr.findIndex((x) => x.code === cb.code) === i);

        const parts: string[] = [];
        thinkNodes.forEach((tNode) => {
          const thinkMd = elementToMarkdown(tNode);
          if (thinkMd) {
            if (thinkMd.includes('> **Reasoning**')) {
              parts.push(thinkMd);
            } else {
              const quoted = thinkMd
                .split('\n')
                .map((line) => (line ? `> ${line}` : '>'))
                .join('\n');
              parts.push(`> **Reasoning**\n>\n${quoted}`);
            }
          }
        });
        if (bodyMd) {
          parts.push(bodyMd);
        }
        contentMarkdown = parts.join('\n\n').trim();
      }

      if (!contentMarkdown) return;

      messages.push({
        id: `deepseek_msg_${messages.length + 1}`,
        role,
        contentMarkdown,
        timestamp: now,
        codeBlocks,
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

export const deepseekAdapter = new DeepSeekAdapter();
