import {
  extractCanonicalExternalId,
  extractStructuralFallback,
  hasCanonicalThreadId,
  isActivelyStreaming,
  isThreadPotentiallyTruncated,
  resolveEffectivePlatformUrl,
  scrollAndStabilizeContainer,
} from '../adapters/dom-utils';
import { getEffectiveSelectorMap } from '../adapters/selector-cache';
import type { PlatformAdapter } from '../adapters/types';
import type {
  ErrorResponse,
  ExtractConversationResponse,
  VaultMessage,
} from '../messaging/protocol';
import { initContentEnhancements } from './quick-save';

async function waitForChatGptRouteIfPending(platform: PlatformAdapter['platform']): Promise<void> {
  if (platform !== 'chatgpt') return;
  if (hasCanonicalThreadId('chatgpt', window.location.href)) return;
  if (window.location.pathname !== '/' || window.location.search.includes('temporary-chat')) return;
  const hasNavRoute = Boolean(document.querySelector('nav a[aria-current="page"]')?.getAttribute('href')?.match(/\/(?:c|uc|share)\//));
  if (hasNavRoute) return;
  for (let i = 0; i < 8; i += 1) {
    await new Promise((r) => setTimeout(r, 150));
    if (hasCanonicalThreadId('chatgpt', resolveEffectivePlatformUrl('chatgpt', document, window.location.href))) return;
  }
}

/**
 * Unified content script registration helper:
 * 1. Initializes Shadow-DOM Quick-Save, opt-in auto-indexing, and Manual Picker.
 * 2. Loads cached passive remote selector overrides before every extraction.
 */
export function registerPlatformContentScript(adapter: PlatformAdapter): void {
  // Prevent duplicate execution across child frames or re-injections
  if (typeof window !== 'undefined') {
    if (window.top !== window.self) {
      return;
    }
    const win = window as unknown as Record<string, boolean>;
    const flag = `__VAULTAI_CONTENT_SCRIPT_${adapter.platform.toUpperCase()}__`;
    if (win[flag]) {
      return;
    }
    win[flag] = true;
  }

  void initContentEnhancements(adapter);

  chrome.runtime.onMessage.addListener(
    (
      message: VaultMessage,
      sender,
      sendResponse: (
        response: ExtractConversationResponse | ErrorResponse,
      ) => void,
    ) => {
      if (!sender.id || sender.id !== chrome.runtime.id) {
        return false;
      }
      const isNormalExtract = message?.type === 'EXTRACT_CONVERSATION';
      const isFullScroll = message?.type === 'CAPTURE_CONVERSATION_FULL_SCROLL';
      if (!isNormalExtract && !isFullScroll) return false;

      const shouldFullScroll =
        isFullScroll || (isNormalExtract && Boolean(message.fullScroll));

      void (async () => {
        let restoreScroll: (() => void) | null = null;
        try {
          await waitForChatGptRouteIfPending(adapter.platform);
          const effectiveMap = await getEffectiveSelectorMap();
          const overrides = effectiveMap[adapter.platform];

          let accumulatedMessages: ReturnType<typeof extractStructuralFallback> | undefined;
          if (shouldFullScroll) {
            const scrollResult = await scrollAndStabilizeContainer(document, {
              collectMessages: () => {
                if (adapter.detectConversation(document, window.location.href, overrides)) {
                  const msgs = adapter.extractMessages(document, overrides);
                  if (msgs.length > 0) return msgs;
                }
                return extractStructuralFallback(document);
              },
            });
            restoreScroll = scrollResult.restore;
            accumulatedMessages = scrollResult.accumulatedMessages;
          }

          const potentiallyTruncated = shouldFullScroll
            ? false
            : isThreadPotentiallyTruncated(document);
          const isPartial = isActivelyStreaming(document);

          if (!adapter.detectConversation(document, window.location.href, overrides)) {
            // Attempt structural fallback before reporting failure
            const fallbackMessages =
              accumulatedMessages && accumulatedMessages.length > 0
                ? accumulatedMessages
                : extractStructuralFallback(document);
            if (fallbackMessages.length > 0) {
              const payload = {
                platform: adapter.platform,
                externalId: extractCanonicalExternalId(adapter.platform, window.location.href, adapter.platform, document),
                url: window.location.href,
                title: document.title || `${adapter.platform.toUpperCase()} Conversation`,
                model: null,
                hasCode: fallbackMessages.some((m) => m.codeBlocks.length > 0),
                messages: fallbackMessages,
                capturedAt: new Date().toISOString(),
              };
              sendResponse({
                ok: true,
                payload,
                potentiallyTruncated,
                ...(isPartial ? { isPartial: true } : {}),
              });
              return;
            }

            sendResponse({
              ok: false,
              error: `No ${adapter.platform.toUpperCase()} conversation turns detected. Use Manual Pick (⌖) to select the chat container.`,
            });
            return;
          }

          const payload = adapter.capture(document, window.location.href, overrides);
          if (accumulatedMessages && accumulatedMessages.length > payload.messages.length) {
            payload.messages = accumulatedMessages;
            payload.hasCode = accumulatedMessages.some((m) => m.codeBlocks.length > 0);
          }

          if (payload.messages.length === 0) {
            const fallbackMessages = extractStructuralFallback(document);
            if (fallbackMessages.length > 0) {
              payload.messages = fallbackMessages;
              payload.hasCode = fallbackMessages.some((m) => m.codeBlocks.length > 0);
              sendResponse({
                ok: true,
                payload,
                potentiallyTruncated,
                ...(isPartial ? { isPartial: true } : {}),
              });
              return;
            }

            sendResponse({
              ok: false,
              error: `${adapter.platform.toUpperCase()} thread matched, but no message content could be extracted. Use Manual Pick (⌖) to select the chat container.`,
            });
            return;
          }

          sendResponse({
            ok: true,
            payload,
            potentiallyTruncated,
            ...(isPartial ? { isPartial: true } : {}),
          });
        } catch (err) {
          sendResponse({
            ok: false,
            error:
              err instanceof Error
                ? err.message
                : `${adapter.platform.toUpperCase()} extraction failed.`,
          });
        } finally {
          restoreScroll?.();
        }
      })();

      return true;
    },
  );
}
