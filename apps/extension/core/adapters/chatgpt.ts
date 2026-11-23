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

const CHATGPT_URL_PATTERN = /^https:\/\/chatgpt\.com(?:\/|$)/i;
const CHATGPT_ID_PATTERN = /\/(?:c|uc|share)\/([a-zA-Z0-9_-]+)/;

export class ChatGPTAdapter implements PlatformAdapter {
  readonly platform = 'chatgpt' as const;

  matchesUrl(url: string): boolean {
    return CHATGPT_URL_PATTERN.test(url);
  }

  detectConversation(doc: Document, url: string): boolean {
    if (!this.matchesUrl(url)) return false;
    const selectors = resolveSelectors('chatgpt');
    const combined = [
      ...selectors.turnContainer,
      ...selectors.userTurn,
      ...selectors.assistantTurn,
      '[data-message-role]',
      '[data-message-author-role]',
      'article',
      '.markdown',
      '[class*="markdown"]',
    ].join(', ');
    return doc.querySelectorAll(combined).length > 0;
  }

  getMetadata(doc: Document, url: string): ConversationMetadata {
    const selectors = resolveSelectors('chatgpt');
    const cleanUrl = url.replace(/[?#].*$/, '').replace(/\/+$/, '');
    const idMatch = url.match(CHATGPT_ID_PATTERN);
    const externalId = idMatch?.[1] ?? `chatgpt_${encodeURIComponent(cleanUrl)}`;

    const rawTitle =
      queryFirst(doc, selectors.title)?.textContent?.trim() ??
      doc.title.replace(/\s*[-|]\s*ChatGPT$/i, '').trim() ??
      'Untitled ChatGPT Thread';

    const modelText =
      queryFirst(doc, selectors.modelBadge)?.textContent?.trim() ?? null;

    return {
      externalId,
      url,
      title: rawTitle || 'Untitled ChatGPT Thread',
      model: modelText || null,
    };
  }

  extractMessages(
    doc: Document,
    overrides?: Partial<PlatformSelectors>,
  ): Message[] {
    const selectors = resolveSelectors('chatgpt', overrides);
    let roleNodes = Array.from(
      doc.querySelectorAll('[data-message-author-role], [data-message-role], li[data-message-role]'),
    );
    if (roleNodes.length === 0) {
      const articles = Array.from(doc.querySelectorAll('article'));
      if (articles.length > 0) {
        roleNodes = articles;
      } else {
        roleNodes = Array.from(
          doc.querySelectorAll(selectors.turnContainer.join(', ')),
        );
      }
    }
    roleNodes = deduplicateTurnContainers(roleNodes);
    const now = new Date().toISOString();
    const messages: Message[] = [];

    roleNodes.forEach((node, index) => {
      const explicitRole =
        node.getAttribute('data-message-author-role') ??
        node.getAttribute('data-message-role') ??
        node.querySelector('[data-message-author-role]')?.getAttribute('data-message-author-role') ??
        node.querySelector('[data-message-role]')?.getAttribute('data-message-role');
      const hasMarkdown =
        node.querySelector('.markdown, [class*="markdown"]') !== null ||
        node.matches('.markdown, [class*="markdown"]');
      const isExplicitAssistant =
        explicitRole === 'assistant' ||
        node.matches(selectors.assistantTurn.join(', '));
      const isExplicitUser =
        !isExplicitAssistant &&
        (explicitRole === 'user' ||
          node.matches(selectors.userTurn.join(', ')) ||
          queryFirst(node, selectors.userTurn) !== null);
      const role = isExplicitUser
        ? 'user'
        : isExplicitAssistant || hasMarkdown
          ? 'assistant'
          : messages.length % 2 === 0
            ? 'user'
            : 'assistant';

      const bodyNode =
        queryFirst(node, selectors.messageBody) ?? node;
      let contentMarkdown = elementToMarkdown(bodyNode);
      if (!contentMarkdown && bodyNode !== node) {
        contentMarkdown = elementToMarkdown(node);
      }
      if (!contentMarkdown) return;

      const codeBlocks = extractCodeBlocks(bodyNode).concat(
        bodyNode !== node ? extractCodeBlocks(node) : [],
      );
      const uniqueCodeBlocks = codeBlocks.filter(
        (cb, i, arr) => arr.findIndex((x) => x.code === cb.code) === i,
      );

      const externalMsgId =
        node.getAttribute('data-message-id') ??
        node.getAttribute('id') ??
        node.querySelector('[data-message-id]')?.getAttribute('data-message-id') ??
        node.querySelector('[id]')?.getAttribute('id') ??
        `chatgpt_msg_${index + 1}`;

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

export const chatgptAdapter = new ChatGPTAdapter();
