import {
  extractCanonicalExternalId,
  extractStructuralFallback,
  hasCanonicalThreadId,
  isActivelyStreaming,
  isThreadPotentiallyTruncated,
  scrollAndStabilizeContainer,
} from '../adapters/dom-utils';
import { getEffectiveSelectorMap } from '../adapters/selector-cache';
import type { PlatformAdapter } from '../adapters/types';
import type {
  CaptureActiveTabResponse,
  ErrorResponse,
  VaultMessage,
} from '../messaging/protocol';
import type { CapturedConversationInput } from '../schema/conversation';
import {
  DEFAULT_SETTINGS,
  SETTINGS_KEY,
  getSettings,
  normalizeVaultSettings,
} from '../storage/settings';
import { startManualContainerPicker } from './manual-picker';
import { initSlashCommandPalette } from './slash-palette';

const HOST_ID = 'vaultai-quick-save-host';
const TOAST_HOST_ID = 'vaultai-page-toast-host';

export function showPageCaptureToast(message: string, ok: boolean): void {
  document.getElementById(TOAST_HOST_ID)?.remove();
  const host = document.createElement('div');
  host.id = TOAST_HOST_ID;
  host.style.position = 'fixed';
  host.style.top = '16px';
  host.style.right = '20px';
  host.style.zIndex = '2147483646';

  const shadow = host.attachShadow({ mode: 'open' });
  const pill = document.createElement('div');
  pill.textContent = message;
  pill.style.cssText = [
    'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif',
    'font-size:12px',
    'font-weight:600',
    'padding:8px 14px',
    'border-radius:9999px',
    `background:${ok ? '#065f46' : '#881337'}`,
    'color:#f8fafc',
    `border:1px solid ${ok ? '#10b981' : '#f43f5e'}`,
    'box-shadow:0 10px 25px rgba(0,0,0,0.35)',
  ].join(';');
  shadow.appendChild(pill);
  document.documentElement.appendChild(host);
  setTimeout(() => host.remove(), 3000);
}

interface QuickSaveResult {
  potentiallyTruncated: boolean;
  isPartial: boolean;
  messageCount: number;
}

function mountQuickSaveButton(
  onSave: (opts?: { fullScroll?: boolean }) => Promise<QuickSaveResult>,
): () => void {
  if (document.getElementById(HOST_ID)) {
    return () => {
      document.getElementById(HOST_ID)?.remove();
    };
  }

  const host = document.createElement('div');
  host.id = HOST_ID;
  host.style.position = 'fixed';
  host.style.bottom = '20px';
  host.style.right = '20px';
  host.style.zIndex = '2147483640';

  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = `
    .wrap {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 6px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    .pill {
      display: inline-flex;
      align-items: center;
      background: #0f172a;
      border: 1px solid #334155;
      border-radius: 9999px;
      box-shadow: 0 6px 20px rgba(0, 0, 0, 0.25);
      overflow: hidden;
      transition: background 120ms ease, transform 120ms ease, border-color 120ms ease;
    }
    .pill:hover {
      background: #1e293b;
      transform: translateY(-1px);
    }
    .pill[data-state="saved"] {
      background: #065f46;
      border-color: #10b981;
    }
    .pill[data-state="error"] {
      background: #881337;
      border-color: #f43f5e;
    }
    .save-btn {
      all: initial;
      font-family: inherit;
      font-size: 12px;
      font-weight: 600;
      color: #f8fafc;
      padding: 8px 10px 8px 14px;
      cursor: pointer;
    }
    .hide-btn {
      all: initial;
      font-family: inherit;
      font-size: 13px;
      line-height: 1;
      color: #94a3b8;
      padding: 8px 11px 8px 6px;
      cursor: pointer;
      border-left: 1px solid rgba(148, 163, 184, 0.2);
    }
    .hide-btn:hover {
      color: #f8fafc;
    }
    .warn {
      display: flex;
      align-items: center;
      gap: 8px;
      background: #451a03;
      color: #fde68a;
      border: 1px solid #d97706;
      border-radius: 10px;
      padding: 6px 10px;
      font-size: 11px;
      box-shadow: 0 6px 20px rgba(0, 0, 0, 0.25);
    }
    .warn button {
      all: initial;
      font-family: inherit;
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
      color: #fef3c7;
      background: #b45309;
      padding: 3px 8px;
      border-radius: 6px;
    }
    .warn button:hover {
      background: #d97706;
    }
    .warn .warn-close {
      background: transparent;
      color: #fcd34d;
      padding: 2px 4px;
    }
  `;

  const wrap = document.createElement('div');
  wrap.className = 'wrap';

  const warnBar = document.createElement('div');
  warnBar.className = 'warn';
  warnBar.style.display = 'none';
  const warnText = document.createElement('span');
  warnText.textContent = 'Earlier turns scrolled off-screen.';
  const fullScrollBtn = document.createElement('button');
  fullScrollBtn.type = 'button';
  fullScrollBtn.textContent = 'Full Scroll Capture';
  const warnCloseBtn = document.createElement('button');
  warnCloseBtn.type = 'button';
  warnCloseBtn.className = 'warn-close';
  warnCloseBtn.textContent = '×';
  warnCloseBtn.setAttribute('aria-label', 'Dismiss truncation warning');
  warnBar.appendChild(warnText);
  warnBar.appendChild(fullScrollBtn);
  warnBar.appendChild(warnCloseBtn);

  const pill = document.createElement('div');
  pill.className = 'pill';

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'save-btn';
  button.textContent = 'Save to VaultAI';

  const hideBtn = document.createElement('button');
  hideBtn.type = 'button';
  hideBtn.className = 'hide-btn';
  hideBtn.textContent = '×';
  hideBtn.title = 'Hide VaultAI button on this page';
  hideBtn.setAttribute('aria-label', 'Hide Save to VaultAI button');

  pill.appendChild(button);
  pill.appendChild(hideBtn);
  wrap.appendChild(warnBar);
  wrap.appendChild(pill);

  let isSaving = false;
  let isUnmounted = false;
  let resetTimer: ReturnType<typeof setTimeout> | null = null;

  const runSave = (fullScroll: boolean) => {
    if (isSaving || isUnmounted) return;
    isSaving = true;
    if (resetTimer) {
      clearTimeout(resetTimer);
      resetTimer = null;
    }
    void (async () => {
      button.textContent = fullScroll ? 'Scrolling…' : 'Saving…';
      pill.removeAttribute('data-state');
      try {
        const res = await onSave({ fullScroll });
        if (isUnmounted) return;
        button.textContent = res.isPartial ? 'Saved partial ✓' : 'Saved ✓';
        pill.setAttribute('data-state', 'saved');
        if (res.potentiallyTruncated || res.isPartial) {
          warnText.textContent =
            res.potentiallyTruncated && res.isPartial
              ? 'AI still streaming & earlier turns scrolled off-screen.'
              : res.potentiallyTruncated
                ? 'Earlier turns scrolled off-screen.'
                : 'AI still streaming — captured partial draft.';
          fullScrollBtn.style.display = res.potentiallyTruncated ? '' : 'none';
          warnBar.style.display = 'flex';
        } else {
          warnBar.style.display = 'none';
        }
      } catch {
        if (isUnmounted) return;
        button.textContent = 'Save failed';
        pill.setAttribute('data-state', 'error');
      } finally {
        isSaving = false;
        if (!isUnmounted) {
          resetTimer = setTimeout(() => {
            resetTimer = null;
            if (isUnmounted) return;
            button.textContent = 'Save to VaultAI';
            pill.removeAttribute('data-state');
          }, 2200);
        }
      }
    })();
  };

  const unmount = () => {
    isUnmounted = true;
    if (resetTimer) {
      clearTimeout(resetTimer);
      resetTimer = null;
    }
    host.remove();
  };

  button.addEventListener('click', () => runSave(false));
  fullScrollBtn.addEventListener('click', () => runSave(true));
  warnCloseBtn.addEventListener('click', () => {
    warnBar.style.display = 'none';
  });
  hideBtn.addEventListener('click', unmount);

  shadow.appendChild(style);
  shadow.appendChild(wrap);
  document.documentElement.appendChild(host);
  return unmount;
}

export async function initContentEnhancements(adapter: PlatformAdapter): Promise<() => void> {
  const runtimeMessageListener = (
    message: VaultMessage,
    sender: chrome.runtime.MessageSender,
    sendResponse: (res: { ok: boolean }) => void,
  ) => {
    if (!sender.id || sender.id !== chrome.runtime.id) return false;
    if (message?.type === 'START_MANUAL_PICKER') {
      startManualContainerPicker(adapter.platform);
      sendResponse?.({ ok: true });
      return false;
    }
    if (message?.type === 'SHOW_CAPTURE_TOAST') {
      showPageCaptureToast(message.message, message.ok);
      sendResponse?.({ ok: true });
      return false;
    }
    return false;
  };
  chrome.runtime.onMessage.addListener(runtimeMessageListener);

  let disposed = false;
  let seenStorageChange = false;
  let slashCleanup: (() => void) | null = null;
  let unmountQuickSave: (() => void) | null = null;

  const isChatGptPendingRoute = (): boolean => {
    if (adapter.platform !== 'chatgpt') return false;
    if (hasCanonicalThreadId('chatgpt', window.location.href)) return false;
    if (window.location.pathname !== '/' || window.location.search.includes('temporary-chat')) {
      return false;
    }
    return !document.querySelector('nav a[aria-current="page"]')?.getAttribute('href')?.match(/\/(?:c|uc|share)\//);
  };

  const captureAndSave = async (options?: {
    allowFallback?: boolean;
    fullScroll?: boolean;
  }): Promise<QuickSaveResult> => {
    if (!chrome.runtime?.id) {
      throw new Error('Extension context invalidated');
    }

    if (isChatGptPendingRoute()) {
      if (!options?.allowFallback) {
        throw new Error('ChatGPT SPA route not resolved yet');
      }
      for (let i = 0; i < 8; i += 1) {
        await new Promise((r) => setTimeout(r, 150));
        if (!isChatGptPendingRoute()) break;
      }
    }

    const startHref = window.location.href;
    const effectiveMap = await getEffectiveSelectorMap();
    if (window.location.href !== startHref) {
      throw new Error('Navigation changed mid-capture');
    }
    const overrides = effectiveMap[adapter.platform];

    let restoreScroll: (() => void) | null = null;
    let accumulatedMessages: ReturnType<typeof extractStructuralFallback> | undefined;
    try {
      if (options?.fullScroll) {
        const scrollResult = await scrollAndStabilizeContainer(document, {
          collectMessages: () => {
            if (adapter.detectConversation(document, startHref, overrides)) {
              const msgs = adapter.extractMessages(document, overrides);
              if (msgs.length > 0) return msgs;
            }
            return extractStructuralFallback(document);
          },
        });
        restoreScroll = scrollResult.restore;
        accumulatedMessages = scrollResult.accumulatedMessages;
      }

      const potentiallyTruncated = options?.fullScroll
        ? false
        : isThreadPotentiallyTruncated(document);
      const isPartial = isActivelyStreaming(document);

      let payload: CapturedConversationInput | undefined;
      if (!adapter.detectConversation(document, startHref, overrides)) {
        if (options?.allowFallback) {
          const fallbackMessages =
            accumulatedMessages && accumulatedMessages.length > 0
              ? accumulatedMessages
              : extractStructuralFallback(document);
          if (fallbackMessages.length > 0) {
            payload = {
              platform: adapter.platform,
              externalId: extractCanonicalExternalId(adapter.platform, startHref, adapter.platform, document),
              url: startHref,
              title: document.title || `${adapter.platform.toUpperCase()} Conversation`,
              model: null,
              hasCode: fallbackMessages.some((m) => m.codeBlocks.length > 0),
              messages: fallbackMessages,
              capturedAt: new Date().toISOString(),
            };
          }
        }
        if (!payload) {
          throw new Error('No conversation detected');
        }
      } else {
        payload = adapter.capture(document, startHref, overrides);
        if (accumulatedMessages && accumulatedMessages.length > payload.messages.length) {
          payload.messages = accumulatedMessages;
          payload.hasCode = accumulatedMessages.some((m) => m.codeBlocks.length > 0);
        }
        if (payload.messages.length === 0 && options?.allowFallback) {
          const fallbackMessages = extractStructuralFallback(document);
          if (fallbackMessages.length > 0) {
            payload.messages = fallbackMessages;
            payload.hasCode = fallbackMessages.some((m) => m.codeBlocks.length > 0);
          }
        }
      }
      if (payload.messages.length === 0) {
        throw new Error('Empty conversation');
      }
      const res = (await chrome.runtime.sendMessage({
        type: 'UPSERT_CONVERSATION_DIRECT',
        payload,
        ...(isPartial ? { isPartial: true } : {}),
      } satisfies VaultMessage)) as CaptureActiveTabResponse | ErrorResponse;

      if (!res?.ok) {
        throw new Error(res?.error ?? 'Save failed');
      }

      return {
        potentiallyTruncated,
        isPartial,
        messageCount: payload.messages.length,
      };
    } finally {
      restoreScroll?.();
    }
  };

  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let observer: MutationObserver | null = null;
  let currentHref = window.location.href;

  const VAULT_HOST_SELECTOR =
    '#vaultai-quick-save-host, #vaultai-slash-palette-host, #vaultai-manual-picker-host, #vaultai-manual-picker-toast, #vaultai-page-toast-host';

  const isVaultAiHostNode = (node: Node | null): boolean => {
    if (!(node instanceof Element)) return false;
    return node.matches(VAULT_HOST_SELECTOR) || Boolean(node.closest(VAULT_HOST_SELECTOR));
  };

  const isVaultAiOnlyMutation = (m: MutationRecord): boolean => {
    if (isVaultAiHostNode(m.target)) return true;
    const touchedNodes = [...Array.from(m.addedNodes), ...Array.from(m.removedNodes)];
    return touchedNodes.length > 0 && touchedNodes.every((n) => isVaultAiHostNode(n));
  };

  const scheduleAutoCapture = () => {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      if (!chrome.runtime?.id) return;
      if (isActivelyStreaming() || isChatGptPendingRoute()) {
        scheduleAutoCapture();
        return;
      }
      void captureAndSave().catch(() => {
        // Ignore transient mid-stream DOM states
      });
    }, 2500);
  };

  const startObserver = () => {
    if (observer) return;
    currentHref = window.location.href;
    observer = new MutationObserver((mutations) => {
      if (!chrome.runtime?.id) {
        cleanupObserver();
        return;
      }
      const hasExternalMutation = mutations.some((m) => !isVaultAiOnlyMutation(m));
      if (!hasExternalMutation) return;

      if (window.location.href !== currentHref) {
        if (debounceTimer) {
          clearTimeout(debounceTimer);
          debounceTimer = null;
        }
        currentHref = window.location.href;
        scheduleAutoCapture();
        return;
      }
      scheduleAutoCapture();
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

  const applySettings = (next: typeof DEFAULT_SETTINGS) => {
    if (disposed) return;

    const host = document.getElementById(HOST_ID);
    if (!next.showQuickSaveButton) {
      if (unmountQuickSave) {
        unmountQuickSave();
        unmountQuickSave = null;
      } else if (host) {
        host.remove();
      }
    } else if (!host) {
      unmountQuickSave = mountQuickSaveButton((opts) =>
        captureAndSave({ allowFallback: true, fullScroll: opts?.fullScroll }),
      );
    }

    if (!next.autoIndexEnabled) {
      cleanupObserver();
    } else if (!observer) {
      startObserver();
    }

    if (!next.slashCommandsEnabled && slashCleanup) {
      slashCleanup();
      slashCleanup = null;
    } else if (next.slashCommandsEnabled && !slashCleanup) {
      slashCleanup = initSlashCommandPalette();
    }
  };

  const storageListener = (
    changes: Record<string, chrome.storage.StorageChange>,
    areaName: string,
  ) => {
    if (disposed || areaName !== 'local' || !changes[SETTINGS_KEY]) return;
    seenStorageChange = true;
    applySettings(normalizeVaultSettings(changes[SETTINGS_KEY].newValue));
  };

  const handleNavigation = () => {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    currentHref = window.location.href;
    if (observer) {
      scheduleAutoCapture();
    }
  };

  const cleanupAll = () => {
    if (disposed) return;
    disposed = true;
    cleanupObserver();
    if (slashCleanup) {
      slashCleanup();
      slashCleanup = null;
    }
    if (unmountQuickSave) {
      unmountQuickSave();
      unmountQuickSave = null;
    } else {
      document.getElementById(HOST_ID)?.remove();
    }
    window.removeEventListener('beforeunload', cleanupAll);
    window.removeEventListener('pagehide', cleanupAll);
    window.removeEventListener('popstate', handleNavigation);
    chrome.storage?.onChanged?.removeListener(storageListener);
    chrome.runtime.onMessage?.removeListener?.(runtimeMessageListener);
  };

  if (chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener(storageListener);
  }

  window.addEventListener('beforeunload', cleanupAll, { once: true });
  window.addEventListener('pagehide', cleanupAll, { once: true });
  window.addEventListener('popstate', handleNavigation);

  let settings = DEFAULT_SETTINGS;
  try {
    settings = await getSettings();
  } catch {
    settings = DEFAULT_SETTINGS;
  }

  if (!disposed && !seenStorageChange) {
    applySettings(settings);
  }

  return cleanupAll;
}
