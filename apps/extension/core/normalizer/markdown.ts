import TurndownService from 'turndown';
import { gfm } from 'turndown-plugin-gfm';
import {
  detectCodeLanguage,
  extractCodeBlockText,
  findCodeBlockElements,
} from '../adapters/dom-utils';

function createTurndownService(): TurndownService {
  const service = new TurndownService({
    headingStyle: 'atx',
    hr: '---',
    bulletListMarker: '-',
    codeBlockStyle: 'fenced',
    fence: '```',
    emDelimiter: '*',
    strongDelimiter: '**',
  });

  // Enable GitHub Flavored Markdown (tables, strikethrough, task lists)
  service.use(gfm);

  // Strip interactive UI chrome (copy buttons, icons, hidden screen-reader labels, inputs)
  service.addRule('stripUiChrome', {
    filter: (node) => {
      if (node.nodeType !== Node.ELEMENT_NODE) return false;
      const el = node as Element;
      const tag = el.tagName.toLowerCase();
      if (
        tag === 'button' ||
        tag === 'svg' ||
        tag === 'style' ||
        tag === 'script' ||
        tag === 'input' ||
        tag === 'textarea'
      ) {
        return true;
      }
      const role = el.getAttribute('role');
      if (role === 'button' && (el.getAttribute('aria-label')?.toLowerCase().includes('copy') || el.classList.contains('copy-button'))) {
        return true;
      }
      if (
        el.getAttribute('aria-hidden') === 'true' &&
        !el.classList.contains('katex') &&
        !el.classList.contains('katex-display') &&
        !el.closest?.('.katex, .katex-display, .math-inline, .math, math')
      ) {
        return true;
      }
      // Strip screen reader-only text chrome ("You said:", "ChatGPT said:", etc.)
      if (
        el.classList?.contains('sr-only') ||
        el.classList?.contains('visually-hidden')
      ) {
        return true;
      }
      // Strip ChatGPT / Claude code-block header & toolbar chrome
      if (
        (el.getAttribute('data-markdown-copy') === 'exclude' ||
          el.getAttribute('data-code-block-controls') === 'true' ||
          el.hasAttribute('data-chrome')) &&
        !el.querySelector?.('code, pre')
      ) {
        return true;
      }
      return false;
    },
    replacement: () => '',
  });

  // Preserve inline KaTeX / LaTeX expressions (added first so display rule takes precedence)
  service.addRule('katexInline', {
    filter: (node) => {
      if (node.nodeType !== Node.ELEMENT_NODE) return false;
      const el = node as Element;
      if (
        el.classList.contains('katex-display') ||
        el.hasAttribute('data-math-display') ||
        Boolean(el.closest?.('.katex-display, [data-math-display]'))
      ) {
        return false;
      }
      const tag = el.tagName.toLowerCase();
      if (
        el.classList.contains('katex') ||
        el.classList.contains('math-inline') ||
        el.classList.contains('math') ||
        el.hasAttribute('data-latex') ||
        el.hasAttribute('data-math')
      ) {
        return true;
      }
      if (tag === 'math' && el.getAttribute('display') !== 'block' && !el.closest?.('.katex, .math-inline, .math')) {
        return true;
      }
      if (
        tag === 'annotation' &&
        el.getAttribute('encoding') === 'application/x-tex' &&
        !el.closest?.('.katex, math, .math-inline, .math')
      ) {
        return true;
      }
      return false;
    },
    replacement: (_content, node) => {
      const el = node as Element;
      const tex =
        el.getAttribute('data-latex') ??
        el.getAttribute('data-math') ??
        (el.tagName.toLowerCase() === 'annotation' ? el.textContent : null) ??
        el.querySelector('annotation[encoding="application/x-tex"]')?.textContent ??
        '';
      const cleaned = tex.trim();
      return cleaned ? `$${cleaned}$` : '';
    },
  });

  // Preserve display KaTeX / LaTeX blocks (evaluated with precedence over inline)
  service.addRule('katexDisplay', {
    filter: (node) => {
      if (node.nodeType !== Node.ELEMENT_NODE) return false;
      const el = node as Element;
      const tag = el.tagName.toLowerCase();
      if (el.classList.contains('katex-display') || el.hasAttribute('data-math-display')) {
        return true;
      }
      if (
        tag === 'math' &&
        el.getAttribute('display') === 'block' &&
        !el.closest?.('.katex-display, [data-math-display]')
      ) {
        return true;
      }
      return false;
    },
    replacement: (_content, node) => {
      const el = node as Element;
      const tex =
        el.getAttribute('data-latex') ??
        el.getAttribute('data-math') ??
        el.querySelector('annotation[encoding="application/x-tex"]')?.textContent ??
        '';
      const cleaned = tex.trim();
      return cleaned ? `\n\n$$\n${cleaned}\n$$\n\n` : '';
    },
  });

  // Preserve DeepSeek / reasoning thinking blocks as clean blockquotes (without double-wrapping nested nodes)
  const isReasoningElement = (el: Element): boolean => {
    const classAttr = el.getAttribute('class') || '';
    return (
      el.classList.contains('ds-think-content') ||
      el.classList.contains('reasoning-content') ||
      classAttr.includes('reasoning') ||
      classAttr.includes('ds-think') ||
      classAttr.includes('ds-thought') ||
      el.getAttribute('data-testid') === 'thinking-block' ||
      el.getAttribute('data-testid') === 'reasoning-block'
    );
  };

  service.addRule('reasoningBlock', {
    filter: (node) => {
      if (node.nodeType !== Node.ELEMENT_NODE) return false;
      const el = node as Element;
      if (!isReasoningElement(el)) return false;
      // Skip nested reasoning children when an ancestor is also a reasoning container
      let parent = el.parentElement;
      while (parent) {
        if (isReasoningElement(parent)) return false;
        parent = parent.parentElement;
      }
      return true;
    },
    replacement: (content) => {
      const trimmed = content.trim();
      if (!trimmed) return '';
      if (trimmed.startsWith('> **Reasoning**')) {
        return `\n\n${trimmed}\n\n`;
      }
      const quoted = trimmed
        .split('\n')
        .map((line) => `> ${line}`)
        .join('\n');
      return `\n\n> **Reasoning**\n>\n${quoted}\n\n`;
    },
  });

  // Preserve ChatGPT inline-code spans that omit an inner <code> element
  service.addRule('inlineCodeSpan', {
    filter: (node) => {
      if (node.nodeType !== Node.ELEMENT_NODE) return false;
      const el = node as Element;
      return (
        el.tagName.toLowerCase() === 'span' &&
        el.getAttribute('data-markdown-copy') === 'inline-code' &&
        !el.querySelector('code') &&
        !el.parentElement?.closest?.(
          'pre, [data-code-block="true"], div[data-code-block-source="true"], [role="group"][aria-label$="code"]',
        )
      );
    },
    replacement: (_content, node) => {
      const raw = ((node as Element).textContent ?? '').replace(/\r\n/g, '\n');
      const trimmed = raw.trim();
      if (!trimmed) return '';
      const maxTicks = (trimmed.match(/`+/g) || []).reduce(
        (max, run) => Math.max(max, run.length),
        0,
      );
      const fence = '`'.repeat(maxTicks + 1);
      const needsPad =
        maxTicks > 0 || trimmed.startsWith('`') || trimmed.endsWith('`');
      return needsPad ? `${fence} ${trimmed} ${fence}` : `${fence}${trimmed}${fence}`;
    },
  });

  // Preserve fenced code blocks with detected language identifier and variable fence length
  service.addRule('fencedCodeWithLang', {
    filter: (node) => {
      if (node.nodeType !== Node.ELEMENT_NODE) return false;
      const el = node as Element;
      if (
        el.getAttribute('data-markdown-copy') === 'inline-code' ||
        el.closest?.('[data-markdown-copy="inline-code"]')
      ) {
        return false;
      }
      const tag = el.tagName.toLowerCase();
      if (el.getAttribute('data-code-block') === 'true') {
        return true;
      }
      if (
        el.getAttribute('role') === 'group' &&
        (el.getAttribute('aria-label') ?? '').endsWith('code') &&
        el.querySelector('code, pre') !== null &&
        !el.parentElement?.closest?.('[data-code-block="true"]')
      ) {
        return true;
      }
      if (
        tag === 'div' &&
        el.getAttribute('data-code-block-source') === 'true' &&
        !el.parentElement?.closest?.('[data-code-block="true"], [role="group"][aria-label$="code"]')
      ) {
        return true;
      }
      if (
        tag === 'pre' &&
        !el.parentElement?.closest?.('[data-code-block="true"], [role="group"][aria-label$="code"]')
      ) {
        return true;
      }
      return false;
    },
    replacement: (_content, node) => {
      const blockEl = node as Element;
      const presetLang = blockEl.getAttribute('data-vault-lang');
      const lang = presetLang || detectCodeLanguage(blockEl);
      const raw = (
        presetLang !== null
          ? (blockEl.querySelector('code')?.textContent ?? blockEl.textContent ?? '')
          : extractCodeBlockText(blockEl)
      )
        .replace(/\r\n/g, '\n')
        .replace(/^\n+|\n+$/g, '');
      if (!raw) return '';
      // Dynamically use N+1 backticks if code itself contains triple or more backticks
      const maxTicks = (raw.match(/`{3,}/g) || []).reduce(
        (max, run) => Math.max(max, run.length),
        2,
      );
      const fence = '`'.repeat(Math.max(3, maxTicks + 1));
      return `\n\n${fence}${lang}\n${raw}\n${fence}\n\n`;
    },
  });

  return service;
}

const sharedTurndown = createTurndownService();

function preserveCodeBlocksBeforeTurndown(
  originalRoot: Element,
  clonedRoot: Element,
  doc: Document | null,
): void {
  if (!doc) return;
  const origBlocks = findCodeBlockElements(originalRoot);
  const cloneBlocks = findCodeBlockElements(clonedRoot);
  if (origBlocks.length !== cloneBlocks.length) return;

  for (let i = 0; i < cloneBlocks.length; i += 1) {
    const origEl = origBlocks[i];
    const cloneEl = cloneBlocks[i];
    if (!origEl || !cloneEl || !cloneEl.parentNode) continue;

    const raw = extractCodeBlockText(origEl).replace(/^\n+|\n+$/g, '');
    if (!raw) {
      cloneEl.remove();
      continue;
    }
    const lang = detectCodeLanguage(origEl);
    const pre = doc.createElement('pre');
    pre.setAttribute('data-vault-lang', lang);
    const code = doc.createElement('code');
    code.textContent = raw;
    pre.appendChild(code);
    cloneEl.replaceWith(pre);
  }
}

export function htmlElementToMarkdown(element: Element): string {
  const doc = element.ownerDocument || (typeof document !== 'undefined' ? document : null);
  const container = doc ? doc.createElement('div') : null;
  const clone = element.cloneNode(true) as HTMLElement;
  if (container) {
    container.appendChild(clone);
    preserveCodeBlocksBeforeTurndown(element, clone, doc);
    return sharedTurndown
      .turndown(container)
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }
  return sharedTurndown
    .turndown(clone)
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
