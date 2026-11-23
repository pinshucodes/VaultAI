import { extractStructuralFallback } from '../adapters/dom-utils';
import { getEffectiveSelectorMap } from '../adapters/remote-config';
import type { PlatformAdapter } from '../adapters/types';
import type {
  ErrorResponse,
  ExtractConversationResponse,
  VaultMessage,
} from '../messaging/protocol';
import { initContentEnhancements } from './quick-save';

/**
 * Unified content script registration helper:
 * 1. Initializes Shadow-DOM Quick-Save, opt-in auto-indexing, and Manual Picker.
 * 2. Loads cached passive remote selector overrides before every extraction.
 */
export function registerPlatformContentScript(adapter: PlatformAdapter): void {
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
      if (message?.type !== 'EXTRACT_CONVERSATION') return false;

      void (async () => {
        try {
          if (!adapter.detectConversation(document, window.location.href)) {
            // Attempt structural fallback before reporting failure
            const fallbackMessages = extractStructuralFallback(document);
            if (fallbackMessages.length > 0) {
              const payload = {
                platform: adapter.platform,
                externalId: `fallback_${Date.now()}`,
                url: window.location.href,
                title: document.title || `${adapter.platform.toUpperCase()} Conversation`,
                model: null,
                hasCode: fallbackMessages.some((m) => m.codeBlocks.length > 0),
                messages: fallbackMessages,
                capturedAt: new Date().toISOString(),
              };
              sendResponse({ ok: true, payload });
              return;
            }

            sendResponse({
              ok: false,
              error: `No ${adapter.platform.toUpperCase()} conversation turns detected. Use Manual Pick (⌖) to select the chat container.`,
            });
            return;
          }

          const effectiveMap = await getEffectiveSelectorMap();
          const overrides = effectiveMap[adapter.platform];
          const payload = adapter.capture(document, window.location.href, overrides);

          if (payload.messages.length === 0) {
            const fallbackMessages = extractStructuralFallback(document);
            if (fallbackMessages.length > 0) {
              payload.messages = fallbackMessages;
              payload.hasCode = fallbackMessages.some((m) => m.codeBlocks.length > 0);
              sendResponse({ ok: true, payload });
              return;
            }

            sendResponse({
              ok: false,
              error: `${adapter.platform.toUpperCase()} thread matched, but no message content could be extracted. Use Manual Pick (⌖) to select the chat container.`,
            });
            return;
          }

          sendResponse({ ok: true, payload });
        } catch (err) {
          sendResponse({
            ok: false,
            error:
              err instanceof Error
                ? err.message
                : `${adapter.platform.toUpperCase()} extraction failed.`,
          });
        }
      })();

      return true;
    },
  );
}
