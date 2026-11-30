import { syncRemoteSelectorConfig } from '@/core/adapters/remote-config';
import { validateCachedLicense } from '@/core/licensing/dodo';
import {
  detectSupportedPlatform,
  type AckResponse,
  type ActiveTabStatusResponse,
  type CaptureActiveTabResponse,
  type ErrorResponse,
  type ExtractConversationResponse,
  type VaultMessage,
} from '@/core/messaging/protocol';
import { vaultSearch } from '@/core/search/indexer';
import { upsertConversation } from '@/core/storage/db';

const SELECTOR_SYNC_ALARM = 'vaultai_selector_sync_24h';
const LICENSE_CHECK_ALARM = 'vaultai_license_validate_24h';

export async function getActiveTab(): Promise<chrome.tabs.Tab | null> {
  try {
    if (typeof chrome === 'undefined' || !chrome.tabs?.query) {
      return null;
    }
    const [tab] = await chrome.tabs.query({
      active: true,
      lastFocusedWindow: true,
    });
    if (tab) return tab;
    const [fallbackTab] = await chrome.tabs.query({
      active: true,
      currentWindow: true,
    });
    return fallbackTab ?? null;
  } catch (err) {
    console.warn('[VaultAI] Failed to query active tab:', err);
    return null;
  }
}

export function formatTabMessagingError(err: unknown, defaultMessage: string): string {
  const message =
    err instanceof Error
      ? err.message
      : typeof err === 'object' &&
          err !== null &&
          'message' in err &&
          typeof (err as { message: unknown }).message === 'string'
        ? (err as { message: string }).message
        : typeof err === 'string' &&
            (/could not establish connection/i.test(err) ||
              /receiving end does not exist/i.test(err))
          ? err
          : null;

  if (message) {
    if (
      message.includes('Could not establish connection. Receiving end does not exist.') ||
      /Could not establish connection/i.test(message) ||
      /Receiving end does not exist/i.test(message)
    ) {
      return 'VaultAI is not loaded on this tab. Please refresh the page (F5 or ⌘R) and try again.';
    }
    return message;
  }
  return defaultMessage;
}

const bgEntrypoint =
  typeof defineBackground !== 'undefined'
    ? defineBackground
    : (fn: () => void) => fn;

export default bgEntrypoint(() => {
  chrome.sidePanel
    ?.setPanelBehavior({ openPanelOnActionClick: true })
    .catch((err) => console.warn('[VaultAI] Failed to set sidePanel behavior:', err));

  chrome.runtime.onInstalled.addListener(() => {
    chrome.alarms.create(SELECTOR_SYNC_ALARM, { periodInMinutes: 60 * 24 });
    chrome.alarms.create(LICENSE_CHECK_ALARM, { periodInMinutes: 60 * 24 });
    void syncRemoteSelectorConfig();
  });

  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === SELECTOR_SYNC_ALARM) {
      void syncRemoteSelectorConfig();
    } else if (alarm.name === LICENSE_CHECK_ALARM) {
      void validateCachedLicense();
    }
  });

  chrome.runtime.onMessage.addListener(
    (
      message: VaultMessage,
      sender,
      sendResponse: (
        response:
          | ActiveTabStatusResponse
          | CaptureActiveTabResponse
          | AckResponse
          | ErrorResponse,
      ) => void,
    ) => {
      // Security: strictly reject messages from external extensions or untrusted origins
      if (sender.id !== chrome.runtime.id) {
        sendResponse({ ok: false, error: 'Unauthorized sender.' });
        return false;
      }

      if (!message || typeof message !== 'object' || !('type' in message)) {
        return false;
      }

      if (message.type === 'GET_ACTIVE_TAB_STATUS') {
        void (async () => {
          try {
            const tab = await getActiveTab();
            const platform = detectSupportedPlatform(tab?.url);
            sendResponse({
              ok: true,
              supported: platform !== null,
              platform,
              url: tab?.url ?? null,
              title: tab?.title ?? null,
            });
          } catch (err) {
            sendResponse({
              ok: false,
              error: formatTabMessagingError(err, 'Failed to query active tab status.'),
            });
          }
        })();
        return true;
      }

      if (message.type === 'START_MANUAL_PICKER') {
        void (async () => {
          try {
            const tab = await getActiveTab();
            if (!tab?.id || !detectSupportedPlatform(tab.url)) {
              sendResponse({
                ok: false,
                error: 'Open a supported AI platform tab to use Manual Pick.',
              });
              return;
            }
            await chrome.tabs.sendMessage(tab.id, {
              type: 'START_MANUAL_PICKER',
            } satisfies VaultMessage);
            sendResponse({ ok: true });
          } catch (err) {
            sendResponse({
              ok: false,
              error: formatTabMessagingError(err, 'Failed to launch manual picker.'),
            });
          }
        })();
        return true;
      }

      if (message.type === 'UPSERT_CONVERSATION_DIRECT') {
        void (async () => {
          try {
            // Verify sender tab origin matches claimed platform to prevent spoofed upserts
            const senderUrl = sender.tab?.url ?? sender.url;
            const senderPlatform = detectSupportedPlatform(senderUrl);
            if (!senderPlatform || senderPlatform !== message.payload?.platform) {
              sendResponse({
                ok: false,
                error: 'Sender origin does not match claimed AI platform.',
              });
              return;
            }

            const { conversation, isNew } = await upsertConversation(message.payload);
            await vaultSearch.upsertDocument(conversation, { immediate: true });
            chrome.runtime
              .sendMessage({
                type: 'VAULT_CONVERSATION_SAVED',
                conversation,
                isNew,
              })
              .catch(() => {});
            sendResponse({ ok: true, conversation, isNew });
          } catch (err) {
            sendResponse({
              ok: false,
              error: formatTabMessagingError(err, 'Direct upsert failed.'),
            });
          }
        })();
        return true;
      }

      if (message.type === 'CAPTURE_ACTIVE_TAB') {
        void (async () => {
          try {
            const tab = await getActiveTab();
            if (!tab?.id || !tab.url) {
              sendResponse({ ok: false, error: 'No active browser tab found.' });
              return;
            }

            const platform = detectSupportedPlatform(tab.url);
            if (!platform) {
              sendResponse({
                ok: false,
                error:
                  'Open a conversation on ChatGPT, Claude, Gemini, DeepSeek, Perplexity, Grok, or NotebookLM to capture.',
              });
              return;
            }

            const extracted = (await chrome.tabs.sendMessage(tab.id, {
              type: 'EXTRACT_CONVERSATION',
            } satisfies VaultMessage)) as
              | ExtractConversationResponse
              | ErrorResponse;

            if (!extracted || !extracted.ok) {
              sendResponse({
                ok: false,
                error:
                  extracted?.error ??
                  'Could not extract conversation from the active tab. Try refreshing the page.',
              });
              return;
            }

            const { conversation, isNew } = await upsertConversation(
              extracted.payload,
            );
            await vaultSearch.upsertDocument(conversation, { immediate: true });
            sendResponse({ ok: true, conversation, isNew });
          } catch (err) {
            sendResponse({
              ok: false,
              error: formatTabMessagingError(err, 'Unexpected capture error.'),
            });
          }
        })();
        return true;
      }

      return false;
    },
  );
});
