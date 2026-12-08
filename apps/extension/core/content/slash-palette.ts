import {
  extractTemplateVariables,
  listPrompts,
  renderPromptTemplate,
  type PromptTemplate,
} from '../prompts/template';

const PALETTE_HOST_ID = 'vaultai-slash-palette-host';

function isEditableComposer(el: EventTarget | null): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName.toLowerCase();
  return tag === 'textarea' || el.isContentEditable;
}

const SLASH_TAIL_PATTERN = /(?:^|\s)\/(?:vault\s+)?([a-z0-9_-]{0,32})$/i;
const SLASH_REPLACE_PATTERN = /\/(?:vault\s+)?[a-z0-9_-]*$/i;

function getComposerTextBeforeCaret(el: HTMLElement): string {
  if (el instanceof HTMLTextAreaElement) {
    const pos = typeof el.selectionStart === 'number' ? el.selectionStart : el.value.length;
    return el.value.slice(0, pos);
  }
  const sel = window.getSelection();
  if (sel && sel.rangeCount > 0) {
    const range = sel.getRangeAt(0);
    if (el.contains(range.endContainer)) {
      const nodeText = range.endContainer.textContent ?? '';
      return nodeText.slice(0, range.endOffset);
    }
  }
  return el.textContent ?? '';
}

function replaceSlashCommand(el: HTMLElement, replacement: string): void {
  if (el instanceof HTMLTextAreaElement) {
    const pos = typeof el.selectionStart === 'number' ? el.selectionStart : el.value.length;
    const before = el.value.slice(0, pos);
    const after = el.value.slice(pos);
    const replacedBefore = before.replace(SLASH_REPLACE_PATTERN, () => replacement);
    const next = `${replacedBefore}${after}`;
    const nativeSetter = Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      'value',
    )?.set;
    if (nativeSetter) {
      nativeSetter.call(el, next);
    } else {
      el.value = next;
    }
    el.focus();
    const caret = replacedBefore.length;
    el.setSelectionRange?.(caret, caret);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return;
  }

  // ProseMirror / Quill / React contenteditable: select the trailing /command inside
  // the current text node before the caret and dispatch native execCommand('insertText').
  el.focus();
  const sel = window.getSelection();
  if (sel && sel.rangeCount > 0 && typeof document.execCommand === 'function') {
    const curRange = sel.getRangeAt(0);
    if (
      el.contains(curRange.endContainer) &&
      curRange.endContainer.nodeType === Node.TEXT_NODE
    ) {
      const tn = curRange.endContainer as Text;
      const beforeCaret = tn.data.slice(0, curRange.endOffset);
      const tailMatch = beforeCaret.match(SLASH_REPLACE_PATTERN);
      if (tailMatch) {
        const range = document.createRange();
        range.setStart(tn, curRange.endOffset - tailMatch[0].length);
        range.setEnd(tn, curRange.endOffset);
        sel.removeAllRanges();
        sel.addRange(range);
        if (document.execCommand('insertText', false, replacement)) {
          return;
        }
      }
    }

    const current = el.textContent ?? '';
    const tailMatch = current.match(SLASH_REPLACE_PATTERN);
    if (tailMatch) {
      const targetLen = tailMatch[0].length;
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const textNodes: Text[] = [];
      let node: Node | null;
      while ((node = walker.nextNode())) {
        textNodes.push(node as Text);
      }
      if (textNodes.length > 0) {
        let remaining = targetLen;
        let startNode: Text = textNodes[textNodes.length - 1]!;
        let startOffset = 0;
        const endNode = textNodes[textNodes.length - 1]!;
        const endOffset = endNode.data.length;

        for (let i = textNodes.length - 1; i >= 0; i -= 1) {
          const tn = textNodes[i]!;
          if (tn.data.length >= remaining) {
            startNode = tn;
            startOffset = tn.data.length - remaining;
            remaining = 0;
            break;
          }
          remaining -= tn.data.length;
        }

        if (remaining === 0) {
          const range = document.createRange();
          range.setStart(startNode, startOffset);
          range.setEnd(endNode, endOffset);
          sel.removeAllRanges();
          sel.addRange(range);
          if (document.execCommand('insertText', false, replacement)) {
            return;
          }
        }
      }
    }
  }

  el.textContent = (el.textContent ?? '').replace(SLASH_REPLACE_PATTERN, () => replacement);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

/**
 * Mounts a zero-innerHTML Shadow-DOM "/" slash-command prompt picker when the
 * user types "/<shortcut>" inside supported AI chat composers.
 * Supports full keyboard navigation (ArrowUp / ArrowDown / Enter / Tab / Escape).
 */
export function initSlashCommandPalette(): () => void {
  let host: HTMLDivElement | null = null;
  let activeComposer: HTMLElement | null = null;
  let currentMatches: PromptTemplate[] = [];
  let selectedIndex = 0;
  let itemButtons: HTMLButtonElement[] = [];
  let inVariableForm = false;
  let requestSeq = 0;

  const closePalette = () => {
    requestSeq += 1;
    host?.remove();
    host = null;
    currentMatches = [];
    itemButtons = [];
    selectedIndex = 0;
    inVariableForm = false;
  };

  const syncSelectionHighlight = () => {
    itemButtons.forEach((btn, idx) => {
      if (idx === selectedIndex) {
        btn.setAttribute('data-active', 'true');
        btn.scrollIntoView?.({ block: 'nearest' });
      } else {
        btn.removeAttribute('data-active');
      }
    });
  };

  const renderVariableForm = (prompt: PromptTemplate, vars: string[]) => {
    if (!host?.shadowRoot) return;
    const panel = host.shadowRoot.querySelector('.panel');
    if (!panel) return;
    inVariableForm = true;
    panel.replaceChildren();

    const header = document.createElement('div');
    header.className = 'var-header';
    const titleEl = document.createElement('span');
    titleEl.className = 'title';
    titleEl.textContent = prompt.title;
    const scEl = document.createElement('span');
    scEl.className = 'shortcut';
    scEl.textContent = `/${prompt.shortcut}`;
    header.appendChild(titleEl);
    header.appendChild(scEl);

    const form = document.createElement('form');
    form.className = 'var-form';

    const inputs = new Map<string, HTMLInputElement>();
    vars.forEach((v, idx) => {
      const label = document.createElement('label');
      label.className = 'var-label';
      label.textContent = `{{${v}}}`;

      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'var-input';
      input.placeholder = v;
      input.setAttribute('data-var', v);
      label.appendChild(input);
      form.appendChild(label);
      inputs.set(v, input);
      if (idx === 0) {
        setTimeout(() => input.focus(), 0);
      }
    });

    const actions = document.createElement('div');
    actions.className = 'var-actions';

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'var-cancel';
    cancelBtn.textContent = 'Cancel';
    cancelBtn.addEventListener('click', () => closePalette());

    const submitBtn = document.createElement('button');
    submitBtn.type = 'submit';
    submitBtn.className = 'var-submit';
    submitBtn.textContent = 'Insert Prompt';

    actions.appendChild(cancelBtn);
    actions.appendChild(submitBtn);
    form.appendChild(actions);

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const values: Record<string, string> = {};
      inputs.forEach((inp, key) => {
        if (inp.value) values[key] = inp.value;
      });
      if (activeComposer) {
        replaceSlashCommand(activeComposer, renderPromptTemplate(prompt.body, values));
      }
      closePalette();
    });

    panel.appendChild(header);
    panel.appendChild(form);
  };

  const selectPrompt = (chosen: PromptTemplate) => {
    const vars = extractTemplateVariables(chosen.body);
    if (vars.length > 0 && host?.shadowRoot) {
      renderVariableForm(chosen, vars);
      return;
    }
    if (activeComposer) {
      replaceSlashCommand(activeComposer, chosen.body);
    }
    closePalette();
  };

  const renderPalette = (matches: PromptTemplate[], anchorRect: DOMRect) => {
    host?.remove();
    host = null;
    currentMatches = matches.slice(0, 6);
    itemButtons = [];
    selectedIndex = 0;
    if (currentMatches.length === 0) return;

    const clampedLeft = Math.min(
      Math.max(12, anchorRect.left),
      Math.max(12, window.innerWidth - 296),
    );

    host = document.createElement('div');
    host.id = PALETTE_HOST_ID;
    host.style.position = 'fixed';
    host.style.left = `${clampedLeft}px`;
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
      .item:hover, .item[data-active="true"] { background: #1e293b; }
      .title { font-size: 12px; font-weight: 600; color: #f8fafc; display: block; }
      .shortcut { font-size: 10px; color: #60a5fa; font-family: monospace; }
      .var-header { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 4px 4px 8px; border-bottom: 1px solid #1e293b; margin-bottom: 8px; }
      .var-form { display: flex; flex-direction: column; gap: 7px; padding: 2px 4px; }
      .var-label { display: flex; flex-direction: column; gap: 3px; font-size: 10px; font-family: monospace; color: #93c5fd; }
      .var-input { box-sizing: border-box; width: 100%; border-radius: 6px; border: 1px solid #334155; background: #020617; color: #f8fafc; padding: 5px 8px; font-size: 12px; font-family: inherit; outline: none; }
      .var-input:focus { border-color: #3b82f6; }
      .var-actions { display: flex; justify-content: flex-end; gap: 6px; margin-top: 4px; }
      .var-cancel, .var-submit { all: initial; font-family: inherit; font-size: 11px; font-weight: 600; padding: 5px 10px; border-radius: 6px; cursor: pointer; }
      .var-cancel { background: #1e293b; color: #cbd5e1; }
      .var-submit { background: #2563eb; color: #ffffff; }
    `;

    const panel = document.createElement('div');
    panel.className = 'panel';

    currentMatches.forEach((prompt, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'item';
      if (idx === 0) btn.setAttribute('data-active', 'true');

      const titleSpan = document.createElement('span');
      titleSpan.className = 'title';
      titleSpan.textContent = prompt.title;

      const scSpan = document.createElement('span');
      scSpan.className = 'shortcut';
      scSpan.textContent = `/${prompt.shortcut}`;

      btn.appendChild(titleSpan);
      btn.appendChild(scSpan);
      btn.addEventListener('mouseenter', () => {
        selectedIndex = idx;
        syncSelectionHighlight();
      });
      btn.addEventListener('mousedown', (ev) => {
        ev.preventDefault();
        selectPrompt(prompt);
      });

      itemButtons.push(btn);
      panel.appendChild(btn);
    });

    shadow.appendChild(style);
    shadow.appendChild(panel);
    document.documentElement.appendChild(host);
  };

  const onInput = (event: Event) => {
    if (!isEditableComposer(event.target)) return;
    if (!chrome.runtime?.id) {
      closePalette();
      return;
    }
    activeComposer = event.target;
    const text = getComposerTextBeforeCaret(activeComposer);
    const match = text.match(SLASH_TAIL_PATTERN);
    if (!match) {
      closePalette();
      return;
    }

    const prefix = (match[1] ?? '').toLowerCase();
    const rect = activeComposer.getBoundingClientRect();
    const seq = ++requestSeq;
    void listPrompts()
      .then((prompts) => {
        if (seq !== requestSeq) return;
        const hits = prompts.filter(
          (p) =>
            p.shortcut.toLowerCase().startsWith(prefix) ||
            p.title.toLowerCase().includes(prefix),
        );
        renderPalette(hits, rect);
      })
      .catch(() => {
        if (seq === requestSeq) closePalette();
      });
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (!host || currentMatches.length === 0) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      closePalette();
      return;
    }
    if (inVariableForm) {
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      selectedIndex = (selectedIndex + 1) % currentMatches.length;
      syncSelectionHighlight();
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      selectedIndex = (selectedIndex - 1 + currentMatches.length) % currentMatches.length;
      syncSelectionHighlight();
      return;
    }
    if (event.key === 'Enter' || event.key === 'Tab') {
      const chosen = currentMatches[selectedIndex];
      if (chosen && activeComposer) {
        event.preventDefault();
        event.stopPropagation();
        selectPrompt(chosen);
      }
    }
  };

  const onMouseDownOutside = (event: MouseEvent) => {
    if (host && !event.composedPath().includes(host)) {
      closePalette();
    }
  };

  document.addEventListener('input', onInput, true);
  document.addEventListener('keydown', onKeyDown, true);
  document.addEventListener('mousedown', onMouseDownOutside, true);

  return () => {
    closePalette();
    document.removeEventListener('input', onInput, true);
    document.removeEventListener('keydown', onKeyDown, true);
    document.removeEventListener('mousedown', onMouseDownOutside, true);
  };
}
