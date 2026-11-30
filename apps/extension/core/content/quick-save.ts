import { getEffectiveSelectorMap } from '../adapters/remote-config';
import type { PlatformAdapter } from '../adapters/types';
import type {
  CaptureActiveTabResponse,
  ErrorResponse,
  VaultMessage,
} from '../messaging/protocol';
import { getSettings } from '../storage/settings';
import { startManualContainerPicker } from './manual-picker';
import { initSlashCommandPalette } from './slash-palette';

const HOST_ID = 'vaultai-quick-save-host';

function mountQuickSaveButton(onSave: () => Promise<void>): void {
  if (document.getElementById(HOST_ID)) return;

  const host = document.createElement('div');
  host.id = HOST_ID;
  host.style.position = 'fixed';
  host.style.bottom = '20px';
  host.style.right = '20px';
  host.style.zIndex = '2147483640';

  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = `
    button {
      all: initial;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      font-size: 12px;
      font-weight: 600;
      color: #f8fafc;
      background: #0f172a;
      border: 1px solid #334155;
      border-radius: 9999px;
      padding: 8px 14px;
      cursor: pointer;
      box-shadow: 0 6px 20px rgba(0, 0, 0, 0.25);
      transition: background 120ms ease, transform 120ms ease;
    }
    button:hover {
      background: #1e293b;
      transform: translateY(-1px);
    }
    button[data-state="saved"] {
      background: #065f46;
      border-color: #10b981;
    }
    button[data-state="error"] {
      background: #881337;
      border-color: #f43f5e;
    }
  `;

  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'Save to VaultAI';

  button.addEventListener('click', () => {
    void (async () => {
      button.textContent = 'Saving…';
      button.removeAttribute('data-state');
      try {
        await onSave();
        button.textContent = 'Saved ✓';
        button.setAttribute('data-state', 'saved');
      } catch {
        button.textContent = 'Save failed';
        button.setAttribute('data-state', 'error');
      } finally {
        setTimeout(() => {
          button.textContent = 'Save to VaultAI';
          button.removeAttribute('data-state');
        }, 2200);
      }
    })();
  });

  shadow.appendChild(style);
  shadow.appendChild(button);
  document.documentElement.appendChild(host);
}

export async function initContentEnhancements(adapter: PlatformAdapter): Promise<void> {
  chrome.runtime.onMessage.addListener(
    (message: VaultMessage, sender, sendResponse: (res: { ok: boolean }) => void) => {
      if (!sender.id || sender.id !== chrome.runtime.id) return false;
      if (message?.type === 'START_MANUAL_PICKER') {
        startManualContainerPicker(adapter.platform);
        sendResponse?.({ ok: true });
        return false;
      }
      return false;
    },
  );

  const settings = await getSettings();

  if (settings.slashCommandsEnabled) {
    initSlashCommandPalette();
  }

  const captureAndSave = async () => {
    if (!adapter.detectConversation(document, window.location.href)) {
      throw new Error('No conversation detected');
    }
    const effectiveMap = await getEffectiveSelectorMap();
    const overrides = effectiveMap[adapter.platform];
    const payload = adapter.capture(document, window.location.href, overrides);
    if (payload.messages.length === 0) {
      throw new Error('Empty conversation');
    }
    const res = (await chrome.runtime.sendMessage({
      type: 'UPSERT_CONVERSATION_DIRECT',
      payload,
    } satisfies VaultMessage)) as CaptureActiveTabResponse | ErrorResponse;

    if (!res?.ok) {
      throw new Error(res?.error ?? 'Save failed');
    }
  };

  if (settings.showQuickSaveButton) {
    mountQuickSaveButton(captureAndSave);
  }

  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let observer: MutationObserver | null = null;
  let currentHref = window.location.href;

  const startObserver = () => {
    if (observer) return;
    currentHref = window.location.href;
    observer = new MutationObserver(() => {
      if (window.location.href !== currentHref) {
        if (debounceTimer) {
          clearTimeout(debounceTimer);
          debounceTimer = null;
        }
        currentHref = window.location.href;
        return;
      }
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        void captureAndSave().catch(() => {
          // Ignore transient mid-stream DOM states
        });
      }, 2500);
    });

    const targetNode = document.body ?? document.documentElement;
    if (targetNode) {
      observer.observe(targetNode, {
        childList: true,
        subtree: true,
      });
    }
  };

  const cleanupObserver = () => {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    if (observer) {
      observer.disconnect();
      observer = null;
    }
  };

  const handleNavigation = () => {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    currentHref = window.location.href;
  };

  if (settings.autoIndexEnabled) {
    startObserver();
  }

  window.addEventListener('beforeunload', cleanupObserver, { once: true });
  window.addEventListener('pagehide', cleanupObserver, { once: true });
  window.addEventListener('popstate', handleNavigation);

  if (chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== 'local' || !changes.vaultai_user_settings_v1) return;
      const next = changes.vaultai_user_settings_v1.newValue as typeof settings | undefined;
      if (!next) return;

      const host = document.getElementById(HOST_ID);
      if (!next.showQuickSaveButton && host) {
        host.remove();
      } else if (next.showQuickSaveButton && !host) {
        mountQuickSaveButton(captureAndSave);
      }

      if (!next.autoIndexEnabled) {
        cleanupObserver();
      } else if (next.autoIndexEnabled && !observer) {
        startObserver();
      }
    });
  }
}
