import { htmlElementToMarkdown } from '../normalizer/markdown';
import type { CodeBlock, Message, PlatformId } from '../schema/conversation';
import { sanitizeArchiveFilename } from '../security/url-filename';

const LANG_CLASS_PATTERN = /(?:language-|lang-)([a-z0-9_+#-]+)/i;

const PLATFORM_ID_PATTERNS: Record<PlatformId, RegExp> = {
  chatgpt: /\/(?:c|uc|share)\/([a-zA-Z0-9_-]+)/,
  claude: /\/(?:chat|share)\/([a-zA-Z0-9_-]+)/,
  gemini: /\/(?:app|share)\/([a-zA-Z0-9_-]+)/,
  deepseek: /\/(?:(?:a\/)?chat(?:\/s)?|share)\/([a-zA-Z0-9_-]+)/,
  perplexity: /\/(?:search|share)\/([a-zA-Z0-9._-]+)/,
  grok: /\/(?:c|chat|share)\/([a-zA-Z0-9_-]+)/,
  notebooklm: /\/(?:notebook|share)\/([a-zA-Z0-9_-]+)/,
};

export function hasCanonicalThreadId(platform: PlatformId, url: string): boolean {
  const cleanUrl = url.replace(/[?#].*$/, '').replace(/\/+$/, '');
  return PLATFORM_ID_PATTERNS[platform]?.test(cleanUrl) ?? false;
}

export function resolveEffectiveChatGptUrl(doc: Document | null | undefined, url: string): string {
  if (hasCanonicalThreadId('chatgpt', url)) return url;
  const activeNavHref = doc?.querySelector('nav a[aria-current="page"]')?.getAttribute('href');
  if (activeNavHref) {
    try {
      const resolved = new URL(activeNavHref, 'https://chatgpt.com').toString();
      if (hasCanonicalThreadId('chatgpt', resolved)) {
        return resolved;
      }
    } catch {
      // ignore invalid href
    }
  }
  return url;
}

export function resolveEffectivePlatformUrl(
  platform: PlatformId,
  doc: Document | null | undefined,
  url: string,
): string {
  if (platform === 'chatgpt') {
    return resolveEffectiveChatGptUrl(doc, url);
  }
  return url;
}

export function extractCanonicalExternalId(
  platform: PlatformId,
  url: string,
  fallbackPrefix: string = platform,
  doc?: Document | null,
): string {
  const effectiveUrl = resolveEffectivePlatformUrl(platform, doc, url);
  const cleanUrl = effectiveUrl.replace(/[?#].*$/, '').replace(/\/+$/, '');
  const match = cleanUrl.match(PLATFORM_ID_PATTERNS[platform] ?? /^$/);
  if (match?.[1]) {
    return match[1];
  }
  return `${fallbackPrefix}_${encodeURIComponent(cleanUrl)}`;
}

export function queryFirst(root: ParentNode, selectors: string[]): Element | null {
  for (const selector of selectors) {
    try {
      const match = root.querySelector(selector);
      if (match) return match;
    } catch {
      // Ignore invalid CSS selector from remote config
    }
  }
  return null;
}

const BODY_CHROME_ANCESTOR_SELECTOR =
  '[data-markdown-copy="exclude"], [data-code-block-controls="true"], [data-chrome], button';

function isNonEmptyBodyNode(el: Element): boolean {
  if ((el.textContent?.trim().length ?? 0) > 0) return true;
  return el.querySelector('img, math, .katex, svg.katex') !== null;
}

export function extractTurnBodyNodes(
  turnNode: Element,
  messageBodySelectors: string[],
): Element[] {
  for (const selector of messageBodySelectors) {
    try {
      const rawMatches = Array.from(turnNode.querySelectorAll(selector));
      if (rawMatches.length === 0) continue;
      const cleanMatches = rawMatches.filter(
        (el) =>
          !el.closest(BODY_CHROME_ANCESTOR_SELECTOR) &&
          !el.parentElement?.closest(CODE_BLOCK_ROOT_SELECTOR) &&
          isNonEmptyBodyNode(el),
      );
      if (cleanMatches.length === 0) continue;
      return cleanMatches.filter(
        (el) => !cleanMatches.some((other) => other !== el && other.contains(el)),
      );
    } catch {
      // Ignore invalid CSS selector from remote config
    }
  }
  return [turnNode];
}

export function collectTurnContentNodes(
  turnNode: Element,
  messageBodySelectors: string[],
): { contentNodes: Element[]; usingSelfFallback: boolean } {
  const bodyNodes = extractTurnBodyNodes(turnNode, messageBodySelectors);
  const usingSelfFallback = bodyNodes.length === 1 && bodyNodes[0] === turnNode;
  if (usingSelfFallback) {
    return { contentNodes: bodyNodes, usingSelfFallback: true };
  }
  const extraCodeEls = findCodeBlockElements(turnNode).filter(
    (blockEl) =>
      !bodyNodes.some(
        (bodyEl) => bodyEl.contains(blockEl) || blockEl.contains(bodyEl),
      ),
  );
  if (extraCodeEls.length === 0) {
    return { contentNodes: bodyNodes, usingSelfFallback: false };
  }
  const combined = [...bodyNodes, ...extraCodeEls].sort((a, b) => {
    if (a === b) return 0;
    const pos = a.compareDocumentPosition(b);
    if (pos & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
    if (pos & Node.DOCUMENT_POSITION_PRECEDING) return 1;
    return 0;
  });
  return { contentNodes: combined, usingSelfFallback: false };
}

export function mergeDisjointTurnNodes(
  primary: Element[],
  secondary: Element[],
): Element[] {
  if (secondary.length === 0) return primary;
  if (primary.length === 0) return secondary;
  const additions = secondary.filter(
    (cand) =>
      !primary.some(
        (existing) =>
          existing === cand || existing.contains(cand) || cand.contains(existing),
      ),
  );
  if (additions.length === 0) return primary;
  const merged = [...primary, ...additions];
  merged.sort((a, b) => {
    if (a === b) return 0;
    const pos = a.compareDocumentPosition(b);
    if (pos & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
    if (pos & Node.DOCUMENT_POSITION_PRECEDING) return 1;
    return 0;
  });
  return merged;
}

export function safeQuerySelectorAll(root: ParentNode, selectors: string[]): Element[] {
  const seen = new Set<Element>();
  for (const selector of selectors) {
    try {
      const hits = root.querySelectorAll(selector);
      for (const el of hits) {
        seen.add(el);
      }
    } catch {
      // Ignore invalid CSS selector so remaining fallbacks still run
    }
  }
  const results = Array.from(seen);
  if (results.length > 1) {
    results.sort((a, b) => {
      if (a === b) return 0;
      const pos = a.compareDocumentPosition(b);
      if (pos & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
      if (pos & Node.DOCUMENT_POSITION_PRECEDING) return 1;
      return 0;
    });
  }
  return results;
}

export function safeMatches(el: Element, selectors: string[]): boolean {
  for (const selector of selectors) {
    try {
      if (el.matches(selector)) return true;
    } catch {
      // Ignore invalid selector
    }
  }
  return false;
}

const MESSAGE_CONTENT_ANCESTOR =
  'article, [data-message-author-role], [data-message-role], [data-virtualized-turn], [data-turn-key], [data-content-search-turn-key], [data-chatgpt-assistant-response], [data-response-body], [data-markdown-text-style="assistant-message"], [data-user-message-bubble="true"], [data-transcript-row="true"], [data-cds="UserMessage"], [data-cds="AssistantMessage"], .markdown, .standard-markdown, .prose, .font-claude-message, [class*="font-claude"], user-query, model-response, .ds-message, [data-testid="user-message"], [data-testid="chat-message-content"], [data-testid="answer-content"], [data-testid="grok-response"]';

export function resolveTitle(
  doc: Document,
  selectors: string[],
  stripBrandRegex: RegExp,
  fallback: string,
): string {
  for (const selector of selectors) {
    if (selector === 'title') continue;
    let matches: Element[] = [];
    try {
      matches = Array.from(doc.querySelectorAll(selector));
    } catch {
      continue;
    }
    for (const el of matches) {
      if (el.closest(MESSAGE_CONTENT_ANCESTOR)) continue;
      const raw =
        el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement
          ? el.value.trim()
          : (el.textContent?.trim() ?? '');
      const cleaned = raw.replace(stripBrandRegex, '').trim();
      if (cleaned) return cleaned;
    }
  }
  const docTitle = (doc.title ?? '').replace(stripBrandRegex, '').trim();
  return docTitle || fallback;
}

export function filterNonChromeTurns(nodes: Element[]): Element[] {
  return nodes.filter((node) => !node.closest('nav, aside, header, footer'));
}

const CODE_HEADER_LANG_SELECTOR =
  '[data-markdown-copy="exclude"] div.min-w-0.truncate.flex-1, [data-markdown-copy="exclude"] .truncate, div[data-chrome], [data-testid="code-block-lang"], .code-lang, [class*="language-label"], [class*="code-header"] span, [class*="code-block-header"] span';
const CODE_HEADER_LANG_FALLBACK_SELECTOR = '[data-markdown-copy="exclude"]';

function readHeaderLanguageText(el: Element | null | undefined): string | undefined {
  if (!el) return undefined;
  const clone = el.cloneNode(true) as Element;
  clone
    .querySelectorAll('button, svg, [role="button"], [data-code-block-controls="true"]')
    .forEach((n) => n.remove());
  return clone.textContent?.trim().toLowerCase() || undefined;
}

function extractHeaderFilenameCandidates(el: Element): string[] {
  const clone = el.cloneNode(true) as Element;
  clone
    .querySelectorAll('button, svg, [role="button"], [data-code-block-controls="true"]')
    .forEach((n) => n.remove());
  const candidates: string[] = [];
  clone.querySelectorAll('span, div, code, a').forEach((child) => {
    const t = child.textContent?.trim();
    if (t) candidates.push(t);
  });
  const full = clone.textContent?.trim();
  if (full) candidates.push(full);
  return candidates;
}

export function detectCodeLanguage(blockElement: Element): string {
  const codeEl = blockElement.matches('code')
    ? blockElement
    : blockElement.querySelector('div[data-code-block-source="true"] > code, code');
  const className = `${codeEl?.className ?? ''} ${blockElement.className ?? ''}`;
  const classMatch = className.match(LANG_CLASS_PATTERN);
  if (classMatch?.[1]) {
    return classMatch[1].toLowerCase();
  }

  // Check data-language and data-lang attributes on code and block elements
  const sourceEl = blockElement.matches('[data-code-block-source="true"]')
    ? blockElement
    : blockElement.querySelector('[data-code-block-source="true"]');
  const dataLang =
    codeEl?.getAttribute('data-language') ??
    codeEl?.getAttribute('data-lang') ??
    sourceEl?.getAttribute('data-language') ??
    sourceEl?.getAttribute('data-lang') ??
    blockElement.getAttribute('data-language') ??
    blockElement.getAttribute('data-lang');
  if (dataLang && /^[a-z0-9_+#.-]+$/i.test(dataLang.trim())) {
    return dataLang.trim().toLowerCase();
  }

  // Look for language label outside <code> (e.g. in code block header, ChatGPT [data-markdown-copy="exclude"], or Claude [role="group"] div[data-chrome])
  const parent = blockElement.parentElement;
  const groupAncestor = blockElement.closest('[role="group"][aria-label$="code"]');
  const prevSibling = blockElement.previousElementSibling;
  const isPrevOwnHeader =
    prevSibling !== null &&
    !prevSibling.matches(CODE_BLOCK_ROOT_SELECTOR) &&
    prevSibling.querySelector(CODE_BLOCK_ROOT_SELECTOR) === null;
  const prevHeaderEl = isPrevOwnHeader
    ? prevSibling.matches(CODE_HEADER_LANG_SELECTOR)
      ? prevSibling
      : prevSibling.querySelector(CODE_HEADER_LANG_SELECTOR) ??
        (prevSibling.matches(CODE_HEADER_LANG_FALLBACK_SELECTOR)
          ? prevSibling
          : prevSibling.querySelector(CODE_HEADER_LANG_FALLBACK_SELECTOR))
    : null;
  const singleBlockParent =
    parent && findCodeBlockElements(parent).length <= 1 ? parent : null;
  const isCleanHeaderEl = (el: Element | null): el is Element =>
    el !== null &&
    !el.matches('code, pre, [data-code-block-source="true"]') &&
    el.querySelector('code, pre, [data-code-block-source="true"]') === null;
  const explicitLabelEl =
    [
      blockElement.querySelector(CODE_HEADER_LANG_SELECTOR),
      prevHeaderEl,
      groupAncestor?.querySelector(CODE_HEADER_LANG_SELECTOR) ?? null,
      singleBlockParent?.querySelector(CODE_HEADER_LANG_SELECTOR) ?? null,
      blockElement.querySelector(CODE_HEADER_LANG_FALLBACK_SELECTOR),
      groupAncestor?.querySelector(CODE_HEADER_LANG_FALLBACK_SELECTOR) ?? null,
      singleBlockParent?.querySelector(CODE_HEADER_LANG_FALLBACK_SELECTOR) ?? null,
    ].find(isCleanHeaderEl) ?? null;

  const headerLabel = explicitLabelEl
    ? readHeaderLanguageText(explicitLabelEl)
    : codeEl
      ? Array.from(blockElement.querySelectorAll('span'))
          .find(
            (span) =>
              !codeEl.contains(span) &&
              !span.closest('[data-code-block-controls="true"]') &&
              (span.textContent?.trim().length ?? 0) > 0,
          )
          ?.textContent?.trim()
          .toLowerCase()
      : undefined;

  if (
    headerLabel &&
    headerLabel.length <= 20 &&
    /^[a-z0-9_+#.-]+$/.test(headerLabel) &&
    !/\.(?:ts|tsx|js|jsx|mjs|cjs|py|rb|go|rs|java|kt|swift|php|sql|json|yml|yaml|toml|xml|html|css|scss|c|cpp|h|hpp|cs|sh|bash|zsh|md|txt|vue|svelte|tf)$/i.test(
      headerLabel,
    ) &&
    headerLabel !== 'copy' &&
    headerLabel !== 'copy code'
  ) {
    return headerLabel;
  }

  const groupAria = groupAncestor?.getAttribute('aria-label')?.trim() ?? '';
  const groupMatch = groupAria.match(/^([a-z0-9_+#.-]+)\s+code$/i);
  if (groupMatch?.[1]) {
    return groupMatch[1].toLowerCase();
  }

  return 'text';
}

const FILENAME_TOKEN_REGEX =
  /^(?:[a-zA-Z0-9_.-]+\/)*[a-zA-Z0-9_.-]+\.[a-zA-Z0-9]{1,12}$|^(?:Dockerfile|Makefile|Jenkinsfile|Containerfile|Vagrantfile)$/i;

function normalizeCandidateFilename(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim().replace(/^["'`]|["'`]$/g, '');
  if (!trimmed || trimmed.includes('://') || /\s/.test(trimmed)) return undefined;
  if (!FILENAME_TOKEN_REGEX.test(trimmed)) return undefined;
  const sanitized = sanitizeArchiveFilename(trimmed, '');
  return sanitized || undefined;
}

export function inferFilenameFromCodeAndInfo(
  code: string,
  infoString?: string,
): string | undefined {
  if (infoString) {
    const titleMatch = infoString.match(/(?:title|filename|file)=["']([^"']+)["']/i);
    if (titleMatch?.[1]) {
      const fromAttr = normalizeCandidateFilename(titleMatch[1]);
      if (fromAttr) return fromAttr;
    }
    const tokens = infoString.trim().split(/\s+/);
    for (let i = 1; i < tokens.length; i += 1) {
      const tok = tokens[i];
      if (!tok || tok.includes('=')) continue;
      const fromToken = normalizeCandidateFilename(tok);
      if (fromToken) return fromToken;
    }
  }

  const lines = code.replace(/\r\n/g, '\n').split('\n');
  let checked = 0;
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (checked === 0 && (line.startsWith('#!') || line === "'use client';" || line === "'use strict';")) {
      checked += 1;
      continue;
    }
    const commentMatch =
      line.match(/^\/\/\s*(?:file:\s*)?([^\s]+)$/i) ??
      line.match(/^#\s*(?:file:\s*)?([^\s]+)$/i) ??
      line.match(/^--\s*(?:file:\s*)?([^\s]+)$/i) ??
      line.match(/^\/\*\s*(?:file:\s*)?([^\s*]+)\s*\*\/$/i) ??
      line.match(/^<!--\s*(?:file:\s*)?([^\s-]+)\s*-->$/i);
    if (commentMatch?.[1]) {
      const fromComment = normalizeCandidateFilename(commentMatch[1]);
      if (fromComment) return fromComment;
    }
    checked += 1;
    if (checked >= 2) break;
  }

  return undefined;
}

export const CODE_BLOCK_ROOT_SELECTOR =
  'pre, [data-code-block="true"], div[data-code-block-source="true"], [role="group"][aria-label$="code"]';

function isValidCodeBlockRoot(el: Element): boolean {
  if (el.matches('[role="group"][aria-label$="code"]')) {
    return el.querySelector('code, pre') !== null;
  }
  return true;
}

export function findCodeBlockElements(container: Element): Element[] {
  if (container.matches(CODE_BLOCK_ROOT_SELECTOR) && isValidCodeBlockRoot(container)) {
    return [container];
  }
  const rawMatches = Array.from(container.querySelectorAll(CODE_BLOCK_ROOT_SELECTOR)).filter(
    isValidCodeBlockRoot,
  );
  if (rawMatches.length <= 1) return rawMatches;
  const matchSet = new Set(rawMatches);
  return rawMatches.filter((el) => {
    let parent = el.parentElement;
    while (parent && parent !== container) {
      if (matchSet.has(parent)) return false;
      parent = parent.parentElement;
    }
    return true;
  });
}

export function inferCodeBlockFilename(
  blockElement: Element | null,
  code: string,
  infoString?: string,
): string | undefined {
  if (blockElement) {
    const codeEl = blockElement.matches('code')
      ? blockElement
      : blockElement.querySelector('div[data-code-block-source="true"] > code, code');
    const parent = blockElement.parentElement;
    const attrCandidates = [
      codeEl?.getAttribute('data-filename'),
      codeEl?.getAttribute('data-file'),
      codeEl?.getAttribute('data-title'),
      blockElement.getAttribute('data-filename'),
      blockElement.getAttribute('data-file'),
      blockElement.getAttribute('data-title'),
      parent?.getAttribute('data-filename'),
      parent?.getAttribute('data-file'),
    ];
    for (const attr of attrCandidates) {
      const normalized = normalizeCandidateFilename(attr);
      if (normalized) return normalized;
    }

    const headerSelectors =
      '[data-markdown-copy="exclude"] div.min-w-0.truncate.flex-1, [data-markdown-copy="exclude"] .truncate, div[data-chrome], [data-testid="code-block-filename"], [class*="filename"], [class*="file-name"], [class*="code-header"] span, [class*="code-block-header"] span, [class*="code-header"] div, [class*="code-block-header"] div';
    const prevSibling = blockElement.previousElementSibling;
    const isPrevOwnHeader =
      prevSibling !== null &&
      !prevSibling.matches(CODE_BLOCK_ROOT_SELECTOR) &&
      prevSibling.querySelector(CODE_BLOCK_ROOT_SELECTOR) === null;
    const prevHeaders = isPrevOwnHeader
      ? prevSibling.matches(headerSelectors)
        ? [prevSibling]
        : Array.from(prevSibling.querySelectorAll(headerSelectors))
      : [];
    const groupAncestor = blockElement.closest('[role="group"][aria-label$="code"]');
    const groupHeaders =
      groupAncestor && groupAncestor !== blockElement
        ? Array.from(groupAncestor.querySelectorAll(headerSelectors))
        : [];
    const singleBlockParentHeaders =
      parent && findCodeBlockElements(parent).length <= 1
        ? Array.from(parent.querySelectorAll(headerSelectors))
        : [];
    const headerNodes = [
      ...Array.from(blockElement.querySelectorAll(headerSelectors)),
      ...prevHeaders,
      ...groupHeaders,
      ...singleBlockParentHeaders,
    ];
    for (const node of headerNodes) {
      if (codeEl && (codeEl.contains(node) || node.contains(codeEl))) continue;
      for (const candidate of extractHeaderFilenameCandidates(node)) {
        if (!candidate || /^copy(?:\s+code)?$/i.test(candidate)) continue;
        const normalized = normalizeCandidateFilename(candidate);
        if (normalized) return normalized;
      }
    }

    const metaInfo =
      infoString ??
      codeEl?.getAttribute('data-meta') ??
      blockElement.getAttribute('data-meta') ??
      undefined;
    if (metaInfo) {
      const fromMeta = inferFilenameFromCodeAndInfo(code, metaInfo);
      if (fromMeta) return fromMeta;
    }
  }

  return inferFilenameFromCodeAndInfo(code, infoString);
}

function extractCodeTargetText(target: Element): string {
  const work = target.cloneNode(true) as Element;
  const blockSelector = 'div, p, li, tr';
  const allBlocks = Array.from(work.querySelectorAll(blockSelector));
  const leafBlocks = allBlocks.filter((b) => b.querySelector(blockSelector) === null);

  if (leafBlocks.length > 0) {
    const hasUnwrappedNonWsText = Array.from(work.childNodes).some((child) => {
      if (child.nodeType === Node.TEXT_NODE) {
        return (child.nodeValue ?? '').trim().length > 0;
      }
      if (child.nodeType === Node.ELEMENT_NODE) {
        const el = child as Element;
        return (
          !el.matches(blockSelector) &&
          el.querySelector(blockSelector) === null &&
          (el.textContent?.trim().length ?? 0) > 0
        );
      }
      return false;
    });

    if (!hasUnwrappedNonWsText) {
      return leafBlocks
        .map((b) => {
          const lineEl = b.cloneNode(true) as Element;
          const brCount = lineEl.querySelectorAll('br').length;
          if ((lineEl.textContent ?? '') === '' && brCount === 1) {
            return '';
          }
          lineEl.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
          return (lineEl.textContent ?? '').replace(/\r\n/g, '\n');
        })
        .join('\n');
    }
  }

  const lineSpans = Array.from(work.querySelectorAll('.cm-line, .view-line, .line')).filter(
    (s) => s.querySelector('.cm-line, .view-line, .line') === null,
  );
  if (lineSpans.length >= 2 && !(work.textContent ?? '').includes('\n')) {
    return lineSpans
      .map((s) => {
        const spanClone = s.cloneNode(true) as Element;
        if ((spanClone.textContent ?? '') === '' && spanClone.querySelectorAll('br').length === 1) {
          return '';
        }
        spanClone.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
        return (spanClone.textContent ?? '').replace(/\r\n/g, '\n');
      })
      .join('\n');
  }

  work.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
  return (work.textContent ?? '').replace(/\r\n/g, '\n');
}

export function extractCodeBlockText(blockEl: Element): string {
  const clone = blockEl.cloneNode(true) as Element;
  clone
    .querySelectorAll(
      'button, svg, [role="button"], .copy-button, [class*="copy"], span[data-testid="code-block-lang"], [data-markdown-copy="exclude"], [data-code-block-controls="true"], [data-chrome]',
    )
    .forEach((el) => {
      if (
        !el.matches('code, pre, [data-code-block-source="true"]') &&
        !el.querySelector('code, [data-code-block-source="true"]') &&
        !el.closest('code, [data-code-block-source="true"]')
      ) {
        el.remove();
      }
    });
  const codeTarget =
    queryFirst(clone, [
      'div[data-code-block-source="true"] > code',
      'code',
      'div[data-code-block-source="true"]',
    ]) ?? clone;
  return extractCodeTargetText(codeTarget);
}

export function extractCodeBlocks(container: Element): CodeBlock[] {
  const blocks: CodeBlock[] = [];
  const blockNodes = findCodeBlockElements(container);

  blockNodes.forEach((blockEl) => {
    const rawCode = extractCodeBlockText(blockEl);
    const trimmed = rawCode.replace(/^\n+|\n+$/g, '');
    if (!trimmed) return;

    const filename = inferCodeBlockFilename(blockEl, trimmed);
    blocks.push({
      language: detectCodeLanguage(blockEl),
      code: trimmed,
      ...(filename ? { filename } : {}),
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
    '[data-virtualized-turn], [data-transcript-row="true"]',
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
      (container.getAttribute('aria-label') ?? '') +
      ' ' +
      (container.getAttribute('data-perf-row') ?? '') +
      ' ' +
      (container.getAttribute('data-message-author-role') ?? '') +
      ' ' +
      (container.getAttribute('data-message-role') ?? '')
    ).toLowerCase();

    const isUser =
      textAttrs.includes('user') ||
      textAttrs.includes('query') ||
      textAttrs.includes('human') ||
      textAttrs.includes('prompt') ||
      container.querySelector('[data-cds="UserMessage"], [data-user-message-bubble="true"]') !==
        null;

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

function isOverflowScrollableStyle(el: HTMLElement): boolean {
  try {
    const view = el.ownerDocument?.defaultView;
    if (!view || typeof view.getComputedStyle !== 'function') return false;
    const overflowY = view.getComputedStyle(el).overflowY;
    return overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay';
  } catch {
    return false;
  }
}

export function findScrollableChatContainer(doc: Document): HTMLElement | null {
  const selectorTiers = [
    '[data-rail-chat-transcript="true"], [role="feed"][aria-label="Chat messages"], [role="feed"], main [class*="overflow-y-auto"], [role="main"] [class*="overflow-y-auto"], main [class*="scroll"], [role="main"] [class*="scroll"]',
    'main, [role="main"]',
  ];

  for (const tierSelector of selectorTiers) {
    const candidates = Array.from(doc.querySelectorAll<HTMLElement>(tierSelector)).filter(
      (el) => el.clientHeight > 0 && el.scrollHeight > el.clientHeight * 1.5,
    );
    if (candidates.length === 0) continue;

    // Prefer an element that is already scrolled or explicitly scrollable
    const scrolledMatch = candidates.find((el) => el.scrollTop > 0);
    if (scrolledMatch) return scrolledMatch;

    const styledMatch = candidates.find((el) => isOverflowScrollableStyle(el));
    if (styledMatch) return styledMatch;

    // In the inner container tier, return first matching scrollable candidate;
    // for outer <main>/[role="main"] fallback, only return if it has scrollTop > 0 or scrollable overflow
    if (tierSelector === selectorTiers[0]) {
      return candidates[0] ?? null;
    }
  }

  const scrolling = doc.scrollingElement as HTMLElement | null;
  if (
    scrolling &&
    scrolling.clientHeight > 0 &&
    scrolling.scrollHeight > scrolling.clientHeight * 1.5
  ) {
    return scrolling;
  }

  return null;
}

export function isThreadPotentiallyTruncated(doc: Document): boolean {
  const container = findScrollableChatContainer(doc);
  if (!container) return false;
  return (
    container.scrollHeight > container.clientHeight * 1.5 &&
    container.scrollTop > 0
  );
}

const SYNTHETIC_MSG_ID_PATTERN =
  /^(?:chatgpt|claude|gemini|deepseek|perplexity|grok|notebooklm|fallback|manual)_msg_\d+$/;

function getMessageDedupeKey(msg: Message): string {
  if (!SYNTHETIC_MSG_ID_PATTERN.test(msg.id)) {
    return `id:${msg.id}`;
  }
  return `sig:${msg.role}:${msg.contentMarkdown.trim()}`;
}

export function mergeVirtualScrollMessages(
  accumulated: Message[],
  snapshot: Message[],
): Message[] {
  if (snapshot.length === 0) return accumulated;
  if (accumulated.length === 0) return [...snapshot];

  const accKeys = accumulated.map(getMessageDedupeKey);
  const snapKeys = snapshot.map(getMessageDedupeKey);

  // 1. Check if snapshot is already contained identically inside accumulated
  if (snapKeys.length <= accKeys.length) {
    for (let start = 0; start <= accKeys.length - snapKeys.length; start += 1) {
      let allMatch = true;
      for (let j = 0; j < snapKeys.length; j += 1) {
        if (accKeys[start + j] !== snapKeys[j]) {
          allMatch = false;
          break;
        }
      }
      if (allMatch) return accumulated;
    }
  }

  // 2. Suffix-prefix overlap alignment: append only newly revealed bottom turns
  const maxOverlap = Math.min(accKeys.length, snapKeys.length);
  for (let overlap = maxOverlap; overlap >= 1; overlap -= 1) {
    let matches = true;
    for (let j = 0; j < overlap; j += 1) {
      if (accKeys[accKeys.length - overlap + j] !== snapKeys[j]) {
        matches = false;
        break;
      }
    }
    if (matches) {
      return [...accumulated, ...snapshot.slice(overlap)];
    }
  }

  // 3. Disjoint window fallback (when virtualizer skipped intermediate turns in large step)
  const seenKeys = new Set(accKeys);
  const additions = snapshot.filter((msg) => {
    const key = getMessageDedupeKey(msg);
    if (seenKeys.has(key)) return false;
    seenKeys.add(key);
    return true;
  });
  return [...accumulated, ...additions];
}

function finalizeMergedMessages(messages: Message[]): Message[] {
  const usedIds = new Set<string>();
  return messages.map((msg, idx) => {
    if (!SYNTHETIC_MSG_ID_PATTERN.test(msg.id) && !usedIds.has(msg.id)) {
      usedIds.add(msg.id);
      return msg;
    }
    let candidate = msg.id.replace(/_\d+$/, `_${idx + 1}`);
    if (!SYNTHETIC_MSG_ID_PATTERN.test(candidate)) {
      candidate = `turn_msg_${idx + 1}`;
    }
    while (usedIds.has(candidate)) {
      candidate = `${candidate}_d`;
    }
    usedIds.add(candidate);
    return candidate === msg.id ? msg : { ...msg, id: candidate };
  });
}

export async function scrollAndStabilizeContainer(
  doc: Document,
  options: {
    maxSteps?: number;
    stepWaitMs?: number;
    maxDurationMs?: number;
    restoreScroll?: boolean;
    collectMessages?: () => Message[];
  } = {},
): Promise<{
  scrolled: boolean;
  steps: number;
  reachedTop: boolean;
  originalScrollTop: number;
  restore: () => void;
  accumulatedMessages?: Message[];
}> {
  const container = findScrollableChatContainer(doc);
  if (!container) {
    const initial = options.collectMessages ? options.collectMessages() : undefined;
    return {
      scrolled: false,
      steps: 0,
      reachedTop: true,
      originalScrollTop: 0,
      restore: () => {},
      ...(initial ? { accumulatedMessages: initial } : {}),
    };
  }

  const originalScrollTop = container.scrollTop;
  const restore = () => {
    container.scrollTop = originalScrollTop;
  };

  if (container.scrollHeight <= container.clientHeight * 1.5) {
    const initial = options.collectMessages ? options.collectMessages() : undefined;
    return {
      scrolled: false,
      steps: 0,
      reachedTop: true,
      originalScrollTop,
      restore,
      ...(initial ? { accumulatedMessages: initial } : {}),
    };
  }

  const hasCollector = typeof options.collectMessages === 'function';
  const maxSteps = Math.max(1, Math.min(options.maxSteps ?? (hasCollector ? 30 : 20), 60));
  const stepWaitMs = Math.max(0, Math.min(options.stepWaitMs ?? (hasCollector ? 110 : 160), 1000));
  const maxDurationMs = Math.max(
    100,
    Math.min(options.maxDurationMs ?? (hasCollector ? 10_000 : 4500), 15_000),
  );
  const deadline = Date.now() + maxDurationMs;

  let steps = 0;
  let stableAtTopChecks = 0;
  let lastHeight = container.scrollHeight;

  // Phase 1: Scroll up to top (scrollTop = 0) so earlier virtualized turns load
  while (steps < maxSteps && Date.now() < deadline) {
    if (container.scrollTop <= 0) {
      if (stableAtTopChecks >= 1 || !hasCollector) break;
    }
    const stepDelta = Math.max(container.clientHeight * 0.85, 600);
    const nextTop = Math.max(0, container.scrollTop - stepDelta);
    if (nextTop !== container.scrollTop) {
      container.scrollTop = nextTop;
      container.dispatchEvent?.(new Event('scroll'));
    }
    steps += 1;

    if (stepWaitMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, stepWaitMs));
    }

    const currentHeight = container.scrollHeight;
    if (container.scrollTop <= 0) {
      if (currentHeight === lastHeight) {
        stableAtTopChecks += 1;
        if (stableAtTopChecks >= (hasCollector ? 1 : 2)) break;
      } else {
        stableAtTopChecks = 0;
      }
    }
    lastHeight = currentHeight;
  }

  const reachedTop = container.scrollTop <= 0;
  let accumulated: Message[] | undefined;

  // Phase 2: When collectMessages is provided, sweep 0 -> bottom accumulating turns
  // across virtualized scroll windows so neither top nor bottom turns are lost.
  if (options.collectMessages) {
    accumulated = mergeVirtualScrollMessages([], options.collectMessages());
    let downSteps = 0;
    let stableBottomChecks = 0;
    const maxDownSteps = Math.max(maxSteps, 40);
    const phase2Deadline = Math.max(deadline, Date.now() + Math.floor(maxDurationMs * 0.6));

    while (downSteps < maxDownSteps && Date.now() < phase2Deadline) {
      const maxTop = Math.max(0, container.scrollHeight - container.clientHeight);
      if (container.scrollTop >= maxTop) {
        stableBottomChecks += 1;
        if (stableBottomChecks >= 1) break;
      } else {
        stableBottomChecks = 0;
      }

      const stepDelta = Math.max(container.clientHeight * 0.75, 500);
      const nextTop = Math.min(maxTop, container.scrollTop + stepDelta);
      container.scrollTop = nextTop;
      container.dispatchEvent?.(new Event('scroll'));
      steps += 1;
      downSteps += 1;

      if (stepWaitMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, stepWaitMs));
      }

      accumulated = mergeVirtualScrollMessages(accumulated, options.collectMessages());
    }

    accumulated = finalizeMergedMessages(accumulated);
  }

  if (options.restoreScroll) {
    restore();
  }

  return {
    scrolled: steps > 0,
    steps,
    reachedTop,
    originalScrollTop,
    restore,
    ...(accumulated ? { accumulatedMessages: accumulated } : {}),
  };
}

export const STREAMING_INDICATOR_SELECTOR = [
  'button[data-testid="stop-button"]',
  'button[aria-label*="Stop streaming" i]',
  'button[aria-label*="Stop response" i]',
  'button[aria-label*="Stop generating" i]',
  '[data-is-streaming="true"]',
  '.result-streaming',
  'main [aria-busy="true"]',
  '[role="main"] [aria-busy="true"]',
].join(', ');

export function isActivelyStreaming(doc: Document = document): boolean {
  try {
    return doc.querySelector(STREAMING_INDICATOR_SELECTOR) !== null;
  } catch {
    return false;
  }
}
