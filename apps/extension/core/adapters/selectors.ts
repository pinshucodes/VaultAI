import type { PlatformId } from '../schema/conversation';
import type { PlatformSelectors, SelectorMap } from './types';

export type SupportedV1Platform = 'chatgpt' | 'claude' | 'gemini' | 'deepseek' | 'notebooklm';

export const DEFAULT_SELECTOR_MAP: Record<SupportedV1Platform, PlatformSelectors> = {
  chatgpt: {
    turnContainer: [
      'section[aria-label="Conversation"] article',
      'section[aria-label="Conversation"] [data-message-author-role]',
      'section[aria-label="Conversation"] li[data-message-role]',
      'section[aria-label="Conversation"] ol > li',
      '[data-message-role]',
      'li[data-message-role]',
      'article',
      '[data-testid^="conversation-turn"]',
      '[data-message-author-role]',
      '[data-message-id]',
      '[class*="conversation-turn"]',
      'div[class*="react-scroll-to-bottom"] > div > div',
    ],
    userTurn: [
      '[data-message-role="user"]',
      'li[data-message-role="user"]',
      '[data-message-author-role="user"]',
      '[data-testid="user-turn"]',
      '[data-testid*="user"]',
      '[class*="user-turn"]',
      'div[data-message-author-role="user"]',
    ],
    assistantTurn: [
      '[data-message-role="assistant"]',
      'li[data-message-role="assistant"]',
      '[data-message-author-role="assistant"]',
      '[data-testid="assistant-turn"]',
      '[data-testid*="assistant"]',
      '.agent-turn',
      '.markdown',
      '[class*="markdown"]',
    ],
    messageBody: [
      '.markdown',
      '.prose',
      '[class*="markdown"]',
      '[data-message-author-role] .whitespace-pre-wrap',
      '.whitespace-pre-wrap',
      '[class*="whitespace-pre-wrap"]',
      'div[dir="auto"]',
      '[data-message-author-role]',
    ],
    title: [
      'h1',
      'nav a[aria-current="page"]',
      'header h1',
      'title',
    ],
    modelBadge: [
      '[data-testid="model-switcher-dropdown-button"]',
      'button[aria-label*="Model selector"]',
      'button[aria-label*="model"]',
      'button[data-testid*="model"]',
    ],
  },
  claude: {
    turnContainer: [
      '[data-test-render-count]',
      'div.group',
      'div[class*="conversation-turn"]',
      '[data-testid="user-message"], [data-testid="chat-message-content"]',
      '[data-testid*="message"]',
      'div.font-user-message',
      'div.font-claude-message',
      'div[class*="font-user"]',
      'div[class*="font-claude"]',
      'div[data-is-streaming]',
      '.standard-markdown',
      '.prose',
    ],
    userTurn: [
      '[data-testid="user-message"]',
      '[data-testid*="user"]',
      'div.font-user-message',
      'div[class*="font-user"]',
      '[class*="user-message"]',
    ],
    assistantTurn: [
      '.font-claude-message',
      'div.font-claude-message',
      'div[class*="font-claude"]',
      '[data-testid="chat-message-content"]',
      '[data-testid*="assistant"]',
      '[data-testid*="message-content"]',
      '[data-is-streaming]',
      '.prose',
      '.standard-markdown',
      'div[class*="font-tiempos"]',
    ],
    messageBody: [
      '.standard-markdown',
      '.font-claude-message',
      'div[class*="font-claude"]',
      '.prose',
      '[data-testid="user-message"]',
      '[data-testid="chat-message-content"]',
      '[data-testid*="message"]',
      'div[class*="font-user"]',
      '.grid-cols-1',
    ],
    title: [
      '[data-testid="chat-title-button"]',
      'button[data-testid="chat-title-button"]',
      'header h1',
      'h1',
      'title',
    ],
    modelBadge: [
      '[data-testid="model-selector-dropdown"]',
      'button[aria-label*="Select model"]',
      'button[data-testid*="model"]',
    ],
  },
  gemini: {
    turnContainer: [
      'user-query',
      'model-response',
      '[data-test-id="user-query"]',
      '[data-test-id="model-response"]',
      '.query-text',
      'message-content',
      '.response-content',
    ],
    userTurn: [
      'user-query',
      '[data-test-id="user-query"]',
      '.query-text',
      'div[class*="query-text"]',
      '[data-testid*="user-query"]',
    ],
    assistantTurn: [
      'model-response',
      '[data-test-id="model-response"]',
      'message-content',
      '.response-content',
      'div[class*="response-content"]',
      '[data-testid*="model-response"]',
    ],
    messageBody: [
      'message-content .markdown',
      'message-content',
      '.response-content',
      '.markdown',
      '.query-text',
    ],
    title: [
      '.conversation-title',
      '[data-test-id="conversation-title"]',
      'header h1',
      'title',
    ],
    modelBadge: [
      '[data-test-id="bard-mode-menu-button"]',
      'button[aria-label*="Gemini"]',
      'button[data-testid*="model"]',
    ],
  },
  deepseek: {
    turnContainer: [
      '[data-message-role]',
      '[data-role]',
      '.ds-message',
      'div[class*="message"]',
    ],
    userTurn: [
      '[data-message-role="user"]',
      '[data-role="user"]',
      '.ds-message--user',
      '[class*="user"]',
    ],
    assistantTurn: [
      '[data-message-role="assistant"]',
      '[data-role="assistant"]',
      '.ds-message--assistant',
      '[class*="assistant"]',
    ],
    messageBody: [
      '.ds-message__content',
      '[data-testid="message-content"]',
      '.ds-markdown',
      'div[class*="markdown"]',
    ],
    title: [
      '[data-testid="chat-title"]',
      'header h1',
      'title',
    ],
    modelBadge: [
      '[data-testid="model-selector"]',
      '[data-testid="deepseek-model-badge"]',
    ],
  },
  notebooklm: {
    turnContainer: [
      '[data-message-author]',
      '.chat-message',
      'div[class*="chat-bubble"]',
      'div[class*="message-container"]',
    ],
    userTurn: [
      '[data-message-author="user"]',
      '.user-message',
      'div[class*="user-query"]',
    ],
    assistantTurn: [
      '[data-message-author="model"]',
      '[data-message-author="assistant"]',
      '.model-message',
      'div[class*="model-response"]',
    ],
    messageBody: [
      '.message-content',
      '.markdown-content',
      'div[class*="content"]',
    ],
    title: ['header h1', 'input[aria-label*="title"]', 'title'],
    modelBadge: ['[data-testid="model-badge"]'],
  },
};

export function resolveSelectors(
  platform: SupportedV1Platform,
  overrides?: Partial<PlatformSelectors>,
): PlatformSelectors {
  const base = DEFAULT_SELECTOR_MAP[platform];
  if (!overrides) return base;

  return {
    turnContainer: overrides.turnContainer?.length
      ? overrides.turnContainer
      : base.turnContainer,
    userTurn: overrides.userTurn?.length ? overrides.userTurn : base.userTurn,
    assistantTurn: overrides.assistantTurn?.length
      ? overrides.assistantTurn
      : base.assistantTurn,
    messageBody: overrides.messageBody?.length
      ? overrides.messageBody
      : base.messageBody,
    title: overrides.title?.length ? overrides.title : base.title,
    modelBadge: overrides.modelBadge?.length
      ? overrides.modelBadge
      : base.modelBadge,
  };
}

export function mergeRemoteSelectorMap(
  base: SelectorMap,
  remote: SelectorMap | null | undefined,
): SelectorMap {
  if (!remote) return base;
  const merged: SelectorMap = { ...base };
  for (const key of Object.keys(remote) as PlatformId[]) {
    const incoming = remote[key];
    if (!incoming) continue;
    merged[key] = {
      ...(base[key] ?? incoming),
      ...incoming,
    };
  }
  return merged;
}
