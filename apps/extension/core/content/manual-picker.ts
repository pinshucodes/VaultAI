import {
  elementToMarkdown,
  extractCanonicalExternalId,
  extractCodeBlocks,
  extractStructuralFallback,
} from '../adapters/dom-utils';
import type {
  CaptureActiveTabResponse,
  ErrorResponse,
  VaultMessage,
} from '../messaging/protocol';
import type { CapturedConversationInput, PlatformId } from '../schema/conversation';

const OVERLAY_HOST_ID = 'vaultai-manual-picker-host';

export function extractManualExternalId(
  platform: PlatformId,
  href: string,
  doc?: Document | null,
): string {
  return extractCanonicalExternalId(platform, href, platform, doc);
}

/**
 * Interactive fallback DOM container picker (zero innerHTML usage).
 */
export function startManualContainerPicker(platform: PlatformId): void {
  if (document.getElementById(OVERLAY_HOST_ID)) return;

  const host = document.createElement('div');
  host.id = OVERLAY_HOST_ID;
  host.style.position = 'fixed';
  host.style.inset = '0';
  host.style.pointerEvents = 'none';
  host.style.zIndex = '2147483645';

  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = `
    .banner {
      position: fixed;
      top: 14px;
      left: 50%;
      transform: translateX(-50%);
      pointer-events: auto;
      display: flex;
      align-items: center;
      gap: 10px;
      background: #0f172a;
      color: #f8fafc;
      border: 1px solid #3b82f6;
      border-radius: 9999px;
      padding: 8px 16px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      font-size: 12px;
      box-shadow: 0 10px 25px rgba(0, 0, 0, 0.35);
    }
    .banner button {
      all: initial;
      font-family: inherit;
      font-size: 11px;
      color: #94a3b8;
      cursor: pointer;
      padding: 2px 8px;
      border-radius: 9999px;
      border: 1px solid #334155;
    }
    .banner button:hover { color: #fff; border-color: #64748b; }
    .highlight {
      position: fixed;
      border: 2px solid #3b82f6;
      background: rgba(59, 130, 246, 0.12);
      border-radius: 6px;
      pointer-events: none;
      transition: all 60ms ease;
    }
  `;

  const banner = document.createElement('div');
  banner.className = 'banner';

  const label = document.createElement('span');
  const strong = document.createElement('strong');
  strong.textContent = 'VaultAI Manual Pick: ';
  label.appendChild(strong);
  label.appendChild(
    document.createTextNode('Click the chat container to capture cleanly (Esc to cancel)'),
  );
  banner.appendChild(label);

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.textContent = 'Cancel';
  banner.appendChild(cancelBtn);

  const highlight = document.createElement('div');
  highlight.className = 'highlight';
  highlight.style.display = 'none';

  shadow.appendChild(style);
  shadow.appendChild(highlight);
  shadow.appendChild(banner);
  document.documentElement.appendChild(host);

  let currentTarget: Element | null = null;

  const updateHighlight = () => {
    if (!currentTarget) {
      highlight.style.display = 'none';
      return;
    }
    const rect = currentTarget.getBoundingClientRect();
    highlight.style.display = 'block';
    highlight.style.top = `${rect.top}px`;
    highlight.style.left = `${rect.left}px`;
    highlight.style.width = `${rect.width}px`;
    highlight.style.height = `${rect.height}px`;
  };

  const onScroll = () => {
    updateHighlight();
  };

  const cleanup = () => {
    document.removeEventListener('mousemove', onMouseMove, true);
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('scroll', onScroll, true);
    window.removeEventListener('beforeunload', cleanup);
    host.remove();
  };

  const onMouseMove = (event: MouseEvent) => {
    const path = event.composedPath();
    if (path.includes(host)) return;
    const target = (path[0] as Element | null) ?? (event.target as Element | null);
    if (!target || target === host || host.contains(target)) return;
    currentTarget = target;
    updateHighlight();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      cleanup();
    }
  };

  const onClick = (event: MouseEvent) => {
    const path = event.composedPath();
    if (path.includes(cancelBtn) || event.target === cancelBtn) {
      event.preventDefault();
      event.stopPropagation();
      cleanup();
      return;
    }
    if (path.includes(host)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation?.();

    const target = currentTarget ?? (event.target as Element | null);
    cleanup();
    if (!target) return;

    const markdown = elementToMarkdown(target);
    if (!markdown) {
      showPickerToast('Selected element had no text to capture.', false);
      return;
    }

    const now = new Date().toISOString();
    const fallbackTurns = extractStructuralFallback(target);
    const messages =
      fallbackTurns.length >= 1
        ? fallbackTurns
        : [
            {
              id: 'manual_msg_1',
              role: 'assistant' as const,
              contentMarkdown: markdown,
              timestamp: now,
              codeBlocks: extractCodeBlocks(target),
            },
          ];

    const payload: CapturedConversationInput = {
      platform,
      externalId: extractManualExternalId(platform, window.location.href, document),
      url: window.location.href,
      title: document.title || `Manual ${platform.toUpperCase()} Capture`,
      model: null,
      hasCode: messages.some((m) => m.codeBlocks.length > 0),
      capturedAt: now,
      messages,
    };

    if (!chrome.runtime?.id) {
      showPickerToast('VaultAI extension updated — refresh tab and retry.', false);
      return;
    }

    chrome.runtime
      .sendMessage({
        type: 'UPSERT_CONVERSATION_DIRECT',
        payload,
      } satisfies VaultMessage)
      .then((res) => {
        const result = res as CaptureActiveTabResponse | ErrorResponse | undefined;
        showPickerToast(
          result?.ok
            ? `Saved ${messages.length} turn(s) to VaultAI ✓`
            : result?.error ?? 'Manual save failed.',
          Boolean(result?.ok),
        );
      })
      .catch((err) => {
        console.warn('[VaultAI] Manual pick direct upsert encountered error:', err);
        showPickerToast('VaultAI save failed — refresh tab and retry.', false);
      });
  };

  function showPickerToast(message: string, ok: boolean): void {
    document.getElementById('vaultai-manual-picker-toast')?.remove();
    const toastHost = document.createElement('div');
    toastHost.id = 'vaultai-manual-picker-toast';
    toastHost.style.position = 'fixed';
    toastHost.style.top = '16px';
    toastHost.style.left = '50%';
    toastHost.style.transform = 'translateX(-50%)';
    toastHost.style.zIndex = '2147483646';
    const toastShadow = toastHost.attachShadow({ mode: 'open' });
    const pill = document.createElement('div');
    pill.textContent = message;
    pill.style.cssText = [
      'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif',
      'font-size:12px',
      'font-weight:600',
      'padding:8px 16px',
      'border-radius:9999px',
      `background:${ok ? '#065f46' : '#881337'}`,
      'color:#f8fafc',
      `border:1px solid ${ok ? '#10b981' : '#f43f5e'}`,
      'box-shadow:0 10px 25px rgba(0,0,0,0.35)',
    ].join(';');
    toastShadow.appendChild(pill);
    document.documentElement.appendChild(toastHost);
    setTimeout(() => toastHost.remove(), 2600);
  }

  cancelBtn.addEventListener('click', cleanup);
  document.addEventListener('mousemove', onMouseMove, true);
  document.addEventListener('click', onClick, true);
  document.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('scroll', onScroll, { capture: true, passive: true });
  window.addEventListener('beforeunload', cleanup, { once: true });
}
