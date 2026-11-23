import { listPrompts, type PromptTemplate } from '../prompts/library';

const PALETTE_HOST_ID = 'vaultai-slash-palette-host';

function isEditableComposer(el: EventTarget | null): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName.toLowerCase();
  return tag === 'textarea' || el.isContentEditable;
}

function getComposerText(el: HTMLElement): string {
  if (el instanceof HTMLTextAreaElement) return el.value;
  return el.textContent ?? '';
}

function replaceSlashCommand(el: HTMLElement, replacement: string): void {
  if (el instanceof HTMLTextAreaElement) {
    el.value = el.value.replace(/\/[a-z0-9_-]*$/i, () => replacement);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    return;
  }
  const current = el.textContent ?? '';
  el.textContent = current.replace(/\/[a-z0-9_-]*$/i, () => replacement);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

/**
 * Mounts a zero-innerHTML Shadow-DOM "/" slash-command prompt picker when the
 * user types "/<shortcut>" inside supported AI chat composers.
 */
export function initSlashCommandPalette(): () => void {
  let host: HTMLDivElement | null = null;
  let activeComposer: HTMLElement | null = null;

  const closePalette = () => {
    host?.remove();
    host = null;
  };

  const renderPalette = (matches: PromptTemplate[], anchorRect: DOMRect) => {
    closePalette();
    if (matches.length === 0) return;

    host = document.createElement('div');
    host.id = PALETTE_HOST_ID;
    host.style.position = 'fixed';
    host.style.left = `${Math.max(12, anchorRect.left)}px`;
    host.style.bottom = `${Math.max(64, window.innerHeight - anchorRect.top + 8)}px`;
    host.style.zIndex = '2147483644';

    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = `
      .panel {
        width: 280px;
        max-height: 220px;
        overflow-y: auto;
        background: #0f172a;
        color: #f8fafc;
        border: 1px solid #334155;
        border-radius: 10px;
        padding: 6px;
        box-shadow: 0 12px 30px rgba(0, 0, 0, 0.35);
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      }
      .item {
        all: initial;
        display: block;
        width: 100%;
        box-sizing: border-box;
        padding: 7px 10px;
        border-radius: 6px;
        cursor: pointer;
        font-family: inherit;
      }
      .item:hover { background: #1e293b; }
      .title { font-size: 12px; font-weight: 600; color: #f8fafc; display: block; }
      .shortcut { font-size: 10px; color: #60a5fa; font-family: monospace; }
    `;

    const panel = document.createElement('div');
    panel.className = 'panel';

    for (const prompt of matches.slice(0, 6)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'item';

      const titleSpan = document.createElement('span');
      titleSpan.className = 'title';
      titleSpan.textContent = prompt.title;

      const scSpan = document.createElement('span');
      scSpan.className = 'shortcut';
      scSpan.textContent = `/${prompt.shortcut}`;

      btn.appendChild(titleSpan);
      btn.appendChild(scSpan);
      btn.addEventListener('mousedown', (ev) => {
        ev.preventDefault();
        if (activeComposer) {
          replaceSlashCommand(activeComposer, prompt.body);
        }
        closePalette();
      });

      panel.appendChild(btn);
    }

    shadow.appendChild(style);
    shadow.appendChild(panel);
    document.documentElement.appendChild(host);
  };

  const onInput = (event: Event) => {
    if (!isEditableComposer(event.target)) return;
    activeComposer = event.target;
    const text = getComposerText(activeComposer);
    const match = text.match(/(?:^|\s)\/([a-z0-9_-]{1,32})$/i);
    if (!match) {
      closePalette();
      return;
    }

    const prefix = (match[1] ?? '').toLowerCase();
    const rect = activeComposer.getBoundingClientRect();
    void listPrompts().then((prompts) => {
      const hits = prompts.filter(
        (p) =>
          p.shortcut.toLowerCase().startsWith(prefix) ||
          p.title.toLowerCase().includes(prefix),
      );
      renderPalette(hits, rect);
    });
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') closePalette();
  };

  document.addEventListener('input', onInput, true);
  document.addEventListener('keydown', onKeyDown, true);

  return () => {
    closePalette();
    document.removeEventListener('input', onInput, true);
    document.removeEventListener('keydown', onKeyDown, true);
  };
}
