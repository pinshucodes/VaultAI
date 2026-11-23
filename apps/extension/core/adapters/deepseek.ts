import type { CapturedConversationInput, CodeBlock, Message } from '../schema/conversation';
import {
  deduplicateTurnContainers,
  elementToMarkdown,
  extractCodeBlocks,
  extractStructuralFallback,
  queryFirst,
} from './dom-utils';
import { resolveSelectors } from './selectors';
import type { ConversationMetadata, PlatformAdapter, PlatformSelectors } from './types';

const DEEPSEEK_URL_PATTERN = /^https:\/\/chat\.deepseek\.com(?:\/|$)/i;
const DEEPSEEK_ID_PATTERN = /\/(?:(?:a\/)?chat(?:\/s)?|share)\/([a-zA-Z0-9_-]+)/;

export class DeepSeekAdapter implements PlatformAdapter {
  readonly platform = 'deepseek' as const;

  matchesUrl(url: string): boolean {
    return DEEPSEEK_URL_PATTERN.test(url);
  }

  detectConversation(doc: Document, url: string): boolean {
    if (!this.matchesUrl(url)) return false;
    const selectors = resolveSelectors('deepseek');
    const combined = [...selectors.userTurn, ...selectors.assistantTurn].join(', ');
    return doc.querySelectorAll(combined).length > 0;
  }

  getMetadata(doc: Document, url: string): ConversationMetadata {
    const selectors = resolveSelectors('deepseek');
    const cleanUrl = url.replace(/[?#].*$/, '').replace(/\/+$/, '');
    const idMatch = url.match(DEEPSEEK_ID_PATTERN);
    const externalId = idMatch?.[1] ?? `deepseek_${encodeURIComponent(cleanUrl)}`;

    const rawTitle =
      queryFirst(doc, selectors.title)?.textContent?.trim() ??
      doc.title.replace(/\s*[-|]\s*DeepSeek$/i, '').trim() ??
      'Untitled DeepSeek Thread';

    const modelText =
      queryFirst(doc, selectors.modelBadge)?.textContent?.trim() ?? null;

    return {
      externalId,
      url,
      title: rawTitle || 'Untitled DeepSeek Thread',
      model: modelText || null,
    };
  }

  extractMessages(
    doc: Document,
    overrides?: Partial<PlatformSelectors>,
  ): Message[] {
    const selectors = resolveSelectors('deepseek', overrides);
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
      const isExplicitUser =
        node.matches(userSelector) ||
        node.getAttribute('data-role') === 'user' ||
        node.getAttribute('data-message-role') === 'user';
      const isExplicitAssistant =
        node.matches(assistantSelector) ||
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
        const thinkNodes = Array.from(node.querySelectorAll(thinkSelector));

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

export const deepseekAdapter = new DeepSeekAdapter();
