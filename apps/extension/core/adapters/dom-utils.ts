import { htmlElementToMarkdown } from '../normalizer/markdown';
import type { CodeBlock, Message } from '../schema/conversation';

const LANG_CLASS_PATTERN = /(?:language-|lang-)([a-z0-9_+#-]+)/i;

export function queryFirst(root: ParentNode, selectors: string[]): Element | null {
  for (const selector of selectors) {
    const match = root.querySelector(selector);
    if (match) return match;
  }
  return null;
}

export function detectCodeLanguage(preElement: Element): string {
  const codeEl = preElement.querySelector('code');
  const className = `${codeEl?.className ?? ''} ${preElement.className ?? ''}`;
  const classMatch = className.match(LANG_CLASS_PATTERN);
  if (classMatch?.[1]) {
    return classMatch[1].toLowerCase();
  }

  // Check data-language and data-lang attributes on code and pre elements
  const dataLang =
    codeEl?.getAttribute('data-language') ??
    codeEl?.getAttribute('data-lang') ??
    preElement.getAttribute('data-language') ??
    preElement.getAttribute('data-lang');
  if (dataLang && /^[a-z0-9_+#.-]+$/i.test(dataLang.trim())) {
    return dataLang.trim().toLowerCase();
  }

  // Look for language label outside <code> (e.g. in code block header or parent container)
  const parent = preElement.parentElement;
  const explicitLabelEl =
    preElement.querySelector('[data-testid="code-block-lang"], .code-lang, [class*="language-label"], [class*="code-header"] span, [class*="code-block-header"] span') ??
    parent?.querySelector('[data-testid="code-block-lang"], .code-lang, [class*="language-label"], [class*="code-header"] span, [class*="code-block-header"] span');

  const headerLabel = explicitLabelEl
    ? explicitLabelEl.textContent?.trim().toLowerCase()
    : Array.from(preElement.querySelectorAll('span'))
        .find((span) => !codeEl?.contains(span) && (span.textContent?.trim().length ?? 0) > 0)
        ?.textContent?.trim()
        .toLowerCase();

  if (
    headerLabel &&
    headerLabel.length <= 20 &&
    /^[a-z0-9_+#.-]+$/.test(headerLabel) &&
    headerLabel !== 'copy' &&
    headerLabel !== 'copy code'
  ) {
    return headerLabel;
  }

  return 'text';
}

export function extractCodeBlocks(container: Element): CodeBlock[] {
  const blocks: CodeBlock[] = [];
  const preNodes = container.matches('pre')
    ? [container]
    : Array.from(container.querySelectorAll('pre'));

  preNodes.forEach((pre) => {
    const clone = pre.cloneNode(true) as Element;
    clone
      .querySelectorAll(
        'button, svg, [role="button"], .copy-button, [class*="copy"], span[data-testid="code-block-lang"]',
      )
      .forEach((el) => el.remove());
    const codeEl = clone.querySelector('code');
    const rawCode = (codeEl?.textContent ?? clone.textContent ?? '').replace(/\r\n/g, '\n');
    const trimmed = rawCode.replace(/^\n+|\n+$/g, '');
    if (!trimmed) return;

    blocks.push({
      language: detectCodeLanguage(pre),
      code: trimmed,
    });
  });

  return blocks;
}

export function elementToMarkdown(root: Element): string {
  return htmlElementToMarkdown(root);
}

/**
 * Robustly deduplicates conversation turn candidates:
 * 1. Multi-turn wrapper containers (any candidate containing >=2 disjoint child candidates)
 *    are discarded so individual child turns are preserved.
 * 2. Nested duplicate candidates belonging to the same turn lineage (e.g. outer <article>
 *    wrapping an inner <div> or <blockquote>) are deduplicated by preserving the outer
 *    turn container and discarding the inner descendant candidate.
 */
export function deduplicateTurnContainers(nodes: Element[]): Element[] {
  if (nodes.length <= 1) return nodes;

  const uniqueNodes = Array.from(new Set(nodes));

  // 1. Filter out multi-turn wrapper containers
  const nonWrappers = uniqueNodes.filter((node) => {
    const containedCandidates = uniqueNodes.filter(
      (other) => other !== node && node.contains(other),
    );
    if (containedCandidates.length <= 1) return true;

    // Check if any two contained candidates are disjoint branches (separate turns)
    for (let i = 0; i < containedCandidates.length; i++) {
      const c1 = containedCandidates[i];
      if (!c1) continue;
      for (let j = i + 1; j < containedCandidates.length; j++) {
        const c2 = containedCandidates[j];
        if (!c2) continue;
        if (!c1.contains(c2) && !c2.contains(c1)) {
          return false; // node contains multiple independent turns -> it is a wrapper!
        }
      }
    }
    return true;
  });

  // 2. Among nested candidate nodes within the same turn branch,
  // retain the outer turn container and discard inner descendants.
  return nonWrappers.filter((node) => {
    return !nonWrappers.some((ancestor) => ancestor !== node && ancestor.contains(node));
  });
}

export function extractStructuralFallback(root: ParentNode = document): Message[] {
  const structuralCandidateSelectors = [
    'article',
    '[data-message-author-role], [data-message-role], li[data-message-role]',
    'section[aria-label*="Conversation" i], section[aria-label*="chat" i], section',
    'main ol > li, [role="main"] ol > li, ol > li',
    'div[class*="message" i], div[class*="turn" i], div[class*="chat-item" i]',
    'main [role="region"], [role="main"] [role="region"]',
  ];

  let turnContainers: Element[] = [];

  for (const selector of structuralCandidateSelectors) {
    const candidates = Array.from(root.querySelectorAll(selector)).filter(
      (el) => (el.textContent?.trim().length ?? 0) > 0,
    );
    const valid = deduplicateTurnContainers(candidates);
    if (valid.length >= 1) {
      turnContainers = valid;
      break;
    }
  }

  if (turnContainers.length === 0) {
    const mainEl =
      root.querySelector('main, [role="main"], #__next, body') ??
      (('matches' in root && (root as Element).matches('article, section, main, div'))
        ? (root as Element)
        : null);
    if (mainEl && (mainEl.textContent?.trim().length ?? 0) > 0) {
      turnContainers = [mainEl];
    }
  }

  const now = new Date().toISOString();
  const messages: Message[] = [];

  turnContainers.forEach((container) => {
    const md = elementToMarkdown(container);
    if (!md) return;

    const textAttrs = (
      (container.className || '') +
      ' ' +
      (container.getAttribute('data-testid') ?? '') +
      ' ' +
      (container.getAttribute('aria-label') ?? '')
    ).toLowerCase();

    const isUser =
      textAttrs.includes('user') ||
      textAttrs.includes('query') ||
      textAttrs.includes('human') ||
      textAttrs.includes('prompt');

    const role: 'user' | 'assistant' = isUser
      ? 'user'
      : messages.length % 2 === 0
        ? 'user'
        : 'assistant';

    messages.push({
      id: `fallback_msg_${messages.length + 1}`,
      role,
      contentMarkdown: md,
      timestamp: now,
      codeBlocks: extractCodeBlocks(container),
    });
  });

  return messages;
}
