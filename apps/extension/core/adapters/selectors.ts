import type { PlatformId } from '../schema/conversation';
import type { PlatformSelectors, SelectorMap } from './types';

export type SupportedV1Platform = 'chatgpt' | 'claude' | 'gemini' | 'deepseek' | 'notebooklm';

export const DEFAULT_SELECTOR_MAP: Record<SupportedV1Platform, PlatformSelectors> = {
  chatgpt: {
    turnContainer: [
      '[data-virtualized-turn]',
      '[data-turn-key]',
      '[data-content-search-turn-key]',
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
      '[data-chatgpt-search-unit-key$=":user"]',
      '[data-content-search-unit-key$=":user"]',
      '[data-user-message-bubble="true"]',
      '.group\\/user-message',
      '[data-message-role="user"]',
      'li[data-message-role="user"]',
      '[data-message-author-role="user"]',
      '[data-testid="user-turn"]',
      '[data-testid*="user"]',
      '[class*="user-turn"]',
      'div[data-message-author-role="user"]',
    ],
    assistantTurn: [
      '[data-chatgpt-assistant-response]',
      '[data-final-response]',
      '[data-chatgpt-search-unit-key$=":assistant"]',
      '[data-content-search-unit-key$=":assistant"]',
      '[data-response-body]',
      '[data-markdown-text-style="assistant-message"]',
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
      '[data-response-body]',
      '[data-markdown-text-style="assistant-message"]',
      '[data-user-message-bubble="true"] .text-size-chat.whitespace-pre-wrap',
      '[data-user-message-bubble="true"]',
      '.text-size-chat.whitespace-pre-wrap',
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
      'header div.text-conversation-title.truncate',
      'div.text-conversation-title.truncate',
      'nav a[aria-current="page"]',
      '[data-testid="chat-title"]',
      'header h1',
      'h1',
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
      'article[role="article"][data-transcript-row="true"]',
      '[data-transcript-row="true"]',
      '[data-cds="UserMessage"]',
      '[data-cds="AssistantMessage"]',
      'article[data-perf-row="human"]',
      'article[data-perf-row="assistant"]',
      '[data-perf-row="human"]',
      '[data-perf-row="assistant"]',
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
      '[data-cds="UserMessage"]',
      'article[data-perf-row="human"]',
      '[data-perf-row="human"]',
      '[data-testid="user-message"]',
      '[data-testid*="user"]',
      'div.font-user-message',
      'div[class*="font-user"]',
      '[class*="user-message"]',
    ],
    assistantTurn: [
      '[data-cds="AssistantMessage"]',
      'article[data-perf-row="assistant"]',
      '[data-perf-row="assistant"]',
      '[data-testid="assistant-message"]',
      '[data-cds="Prose"].prose',
      'div.standard-markdown[data-alluvium="true"]',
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
      'div.standard-markdown[data-alluvium="true"]',
      '[data-cds="Prose"].prose',
      '[data-cds="AssistantMessage"]',
      '[data-testid="assistant-message"]',
      '[data-cds="UserMessage"]',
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
      '[role="toolbar"][aria-label="Page tools"] button[data-cds="Button"][data-action="name"][aria-label$=", rename session"] > span[dir="auto"]',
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

export function prependUniqueSelectors(
  incoming?: string[],
  fallback: string[] = [],
): string[] {
  const merged: string[] = [];
  const seen = new Set<string>();
  for (const sel of [...(incoming ?? []), ...fallback]) {
    const trimmed = typeof sel === 'string' ? sel.trim() : '';
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    merged.push(trimmed);
  }
  return merged;
}

export function resolveSelectors(
  platform: SupportedV1Platform,
  overrides?: Partial<PlatformSelectors>,
): PlatformSelectors {
  const base = DEFAULT_SELECTOR_MAP[platform];
  if (!overrides) return base;

  return {
    turnContainer: prependUniqueSelectors(overrides.turnContainer, base.turnContainer),
    userTurn: prependUniqueSelectors(overrides.userTurn, base.userTurn),
    assistantTurn: prependUniqueSelectors(overrides.assistantTurn, base.assistantTurn),
    messageBody: prependUniqueSelectors(overrides.messageBody, base.messageBody),
    title: prependUniqueSelectors(overrides.title, base.title),
    modelBadge: prependUniqueSelectors(overrides.modelBadge, base.modelBadge),
  };
}

export function mergeRemoteSelectorMap(
  base: SelectorMap,
  remote: Partial<Record<PlatformId, Partial<PlatformSelectors>>> | null | undefined,
): SelectorMap {
  if (!remote) return base;
  const merged: SelectorMap = { ...base };
  for (const key of Object.keys(remote) as PlatformId[]) {
    const incoming = remote[key];
    if (!incoming) continue;
    const prev = base[key];
    merged[key] = {
      turnContainer: prependUniqueSelectors(incoming.turnContainer, prev?.turnContainer ?? []),
      userTurn: prependUniqueSelectors(incoming.userTurn, prev?.userTurn ?? []),
      assistantTurn: prependUniqueSelectors(incoming.assistantTurn, prev?.assistantTurn ?? []),
      messageBody: prependUniqueSelectors(incoming.messageBody, prev?.messageBody ?? []),
      title: prependUniqueSelectors(incoming.title, prev?.title ?? []),
      modelBadge: prependUniqueSelectors(incoming.modelBadge, prev?.modelBadge ?? []),
    };
  }
  return merged;
}

export function extractPriorityTurnOverrides(
  overrideTurnSelectors: string[] | undefined,
  defaultTurnSelectors: string[],
  knownTurnSelectors: ReadonlySet<string> = new Set(defaultTurnSelectors),
): string[] {
  if (!overrideTurnSelectors || overrideTurnSelectors.length === 0) return [];
  const defaultFirst = defaultTurnSelectors[0];
  const firstDefaultIdx = defaultFirst
    ? overrideTurnSelectors.indexOf(defaultFirst)
    : -1;
  if (firstDefaultIdx > 0) {
    return overrideTurnSelectors.slice(0, firstDefaultIdx);
  }
  const customSelectors = overrideTurnSelectors.filter(
    (s) => !knownTurnSelectors.has(s),
  );
  if (customSelectors.length > 0) {
    return customSelectors;
  }
  if (overrideTurnSelectors.length < defaultTurnSelectors.length) {
    return overrideTurnSelectors;
  }
  return [];
}
