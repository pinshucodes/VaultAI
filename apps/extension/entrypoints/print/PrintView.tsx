import { useEffect, useMemo, useState } from 'react';
import katex from 'katex';
import { filterSelectedMessages } from '@/core/exporters/markdown';
import {
  loadPrintJob,
  type PdfPageSize,
  type PdfPrintJob,
  type PdfTheme,
} from '@/core/exporters/print-job';
import {
  DEFAULT_LICENSE_STATE,
  getCachedLicenseState,
} from '@/core/licensing/dodo';
import { getEntitlements } from '@/core/licensing/entitlements';
import type { Conversation, LicenseState } from '@/core/schema/conversation';
import { redactConversation } from '@/core/security/redactor';
import { sanitizeHttpUrl } from '@/core/security/sanitize';
import { getConversationById } from '@/core/storage/db';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderKatexSafe(tex: string, displayMode: boolean): string {
  try {
    return katex.renderToString(tex.trim(), {
      displayMode,
      throwOnError: false,
      trust: false,
      strict: 'ignore',
      maxExpand: 200,
    });
  } catch {
    return `<code>${escapeHtml(tex)}</code>`;
  }
}

function formatInlineMarkdown(escapedRaw: string): string {
  const inlineNonce = Math.random().toString(36).slice(2, 10);
  const inlineStash: string[] = [];
  const stashInline = (html: string) => {
    const token = `@@INL_${inlineNonce}_${inlineStash.length}@@`;
    inlineStash.push(html);
    return token;
  };

  let out = escapedRaw.replace(/`([^`]+)`/g, (_m, code: string) =>
    stashInline(`<code>${code}</code>`),
  );

  out = out.replace(
    /\[([^\]]+)\]\((https?:\/\/(?:[^\s()]+|\([^\s()]*\))+)\)/g,
    (_m, label: string, url: string) => {
      const safe = escapeHtml(sanitizeHttpUrl(url.replace(/&amp;/g, '&')));
      return stashInline(`<a href="${safe}" target="_blank" rel="noopener noreferrer">${label}</a>`);
    },
  );

  out = out
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>');

  inlineStash.forEach((html, idx) => {
    out = out.replace(`@@INL_${inlineNonce}_${idx}@@`, () => html);
  });
  return out;
}

export function splitMarkdownTableRow(rowLine: string): string[] {
  let trimmed = rowLine.trim();
  if (trimmed.startsWith('|')) {
    trimmed = trimmed.slice(1);
  }
  if (trimmed.endsWith('|')) {
    let backslashCount = 0;
    for (let k = trimmed.length - 2; k >= 0 && trimmed[k] === '\\'; k -= 1) {
      backslashCount += 1;
    }
    if (backslashCount % 2 === 0) {
      trimmed = trimmed.slice(0, -1);
    }
  }

  const cells: string[] = [];
  let current = '';

  for (let idx = 0; idx < trimmed.length; idx += 1) {
    const ch = trimmed[idx]!;
    if (ch === '\\' && idx + 1 < trimmed.length) {
      const next = trimmed[idx + 1]!;
      if (next === '|') {
        current += '|';
        idx += 1;
        continue;
      }
      current += ch + next;
      idx += 1;
      continue;
    }
    if (ch === '`') {
      let tickCount = 1;
      while (idx + tickCount < trimmed.length && trimmed[idx + tickCount] === '`') {
        tickCount += 1;
      }
      const fence = '`'.repeat(tickCount);
      const closeIdx = trimmed.indexOf(fence, idx + tickCount);
      if (closeIdx !== -1) {
        current += trimmed.slice(idx, closeIdx + tickCount);
        idx = closeIdx + tickCount - 1;
        continue;
      }
      current += fence;
      idx += tickCount - 1;
      continue;
    }
    if (ch === '$' && (idx === 0 || trimmed[idx - 1] !== '\\')) {
      const rest = trimmed.slice(idx);
      const mathSpan =
        rest.match(/^\$\$(?:\\\$|[^$])+?\$\$/) ??
        rest.match(/^\$(?!\s)(?:\\\$|[^$\n])+?(?<!\s)\$(?![0-9])/);
      if (mathSpan) {
        current += mathSpan[0];
        idx += mathSpan[0].length - 1;
        continue;
      }
    }
    if (ch === '|') {
      cells.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  cells.push(current.trim());
  return cells;
}

export function formatTocLabel(rawMarkdown: string, maxLen = 90): string {
  const cleaned = rawMarkdown
    .replace(/\r\n/g, '\n')
    .replace(/^`{3,}[^\n]*$/gm, ' ')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s{0,3}>\s?/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/(\*\*|__|~~|`)/g, '')
    .replace(/\*(?!\s)([^*\n]+?)(?<!\s)\*/g, '$1')
    .replace(/(?<![a-zA-Z0-9_])_(?!\s)([^_\n]+?)(?<!\s)_(?![a-zA-Z0-9_])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'Prompt';
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen)}…` : cleaned;
}

export function renderMarkdownWithKatex(md: string): string {
  const nonce = Math.random().toString(36).slice(2, 10);
  const placeholders: string[] = [];
  const stashBlock = (html: string) => {
    const token = `@@VAULT_BLK_${nonce}_${placeholders.length}@@`;
    placeholders.push(html);
    return token;
  };
  const stashText = (html: string) => {
    const token = `@@VAULT_TXT_${nonce}_${placeholders.length}@@`;
    placeholders.push(html);
    return token;
  };

  // Normalize CRLF and stash 3+ backtick code fences first
  let working = md.replace(/\r\n/g, '\n').replace(
    /^(`{3,})([a-z0-9_+#.-]*)[^\n`]*\n([\s\S]*?)^\1[ \t]*$/gim,
    (_m, _fence: string, lang: string, code: string) =>
      stashBlock(
        `<pre><code data-lang="${escapeHtml(lang)}">${escapeHtml(code.trimEnd())}</code></pre>`,
      ),
  );

  // Stash inline code spans BEFORE math extraction so `$VAR` inside backticks is never parsed as KaTeX
  working = working.replace(/`([^`\n]+)`/g, (_m, code: string) =>
    stashText(`<code>${escapeHtml(code)}</code>`),
  );

  working = working.replace(/\$\$([\s\S]+?)\$\$/g, (_m, tex: string) =>
    `\n\n${stashBlock(`<div class="math-block">${renderKatexSafe(tex, true)}</div>`)}\n\n`,
  );

  working = working.replace(
    /(?<!\\|\$)\$(?!\s)([^\n$]*?\S)\$(?!\$|[0-9])/g,
    (_m, tex: string) => stashText(renderKatexSafe(tex, false)),
  );

  const tokenRegex = new RegExp(`^@@VAULT_BLK_${nonce}_\\d+@@$`);
  const allTokenRegex = new RegExp(`@@VAULT_(?:BLK|TXT)_${nonce}_(\\d+)@@`, 'g');
  const rawLines = working.split('\n');
  const htmlBlocks: string[] = [];

  const isTableSep = (s: string) =>
    /^\|?(?:\s*:?-{1,}:?\s*\|)+(?:\s*:?-{1,}:?\s*)?\|?$/.test(s.trim());
  const isUl = (s: string) => /^\s*[-*]\s+/.test(s);
  const isOl = (s: string) => /^\s*\d+\.\s+/.test(s);
  const isQuote = (s: string) => /^\s*>/.test(s);
  const isHeading = (s: string) => /^#{1,6}\s+/.test(s.trim());
  const isHr = (s: string) => /^(-{3,}|\*{3,})$/.test(s.trim());

  let i = 0;
  while (i < rawLines.length) {
    const line = rawLines[i] ?? '';
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    if (tokenRegex.test(trimmed)) {
      htmlBlocks.push(trimmed);
      i += 1;
      continue;
    }

    if (isHr(trimmed)) {
      htmlBlocks.push('<hr/>');
      i += 1;
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,6})\s+(.*)$/);
    if (headingMatch) {
      const level = headingMatch[1]!.length;
      htmlBlocks.push(
        `<h${level}>${formatInlineMarkdown(escapeHtml(headingMatch[2] ?? ''))}</h${level}>`,
      );
      i += 1;
      continue;
    }

    if (line.includes('|') && i + 1 < rawLines.length && isTableSep(rawLines[i + 1] ?? '')) {
      const parseRow = (rowLine: string) =>
        splitMarkdownTableRow(rowLine).map((c) => formatInlineMarkdown(escapeHtml(c)));
      const headerCells = parseRow(line);
      i += 2;
      const bodyRows: string[][] = [];
      while (i < rawLines.length && (rawLines[i] ?? '').includes('|') && (rawLines[i] ?? '').trim() !== '') {
        bodyRows.push(parseRow(rawLines[i] ?? ''));
        i += 1;
      }
      htmlBlocks.push(
        `<table><thead><tr>${headerCells.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${bodyRows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`,
      );
      continue;
    }

    if (isUl(line)) {
      const items: string[] = [];
      while (i < rawLines.length && isUl(rawLines[i] ?? '')) {
        const text = (rawLines[i] ?? '').trim().replace(/^[-*]\s+/, '');
        items.push(`<li>${formatInlineMarkdown(escapeHtml(text))}</li>`);
        i += 1;
      }
      htmlBlocks.push(`<ul>${items.join('')}</ul>`);
      continue;
    }

    if (isOl(line)) {
      const items: string[] = [];
      while (i < rawLines.length && isOl(rawLines[i] ?? '')) {
        const text = (rawLines[i] ?? '').trim().replace(/^\d+\.\s+/, '');
        items.push(`<li>${formatInlineMarkdown(escapeHtml(text))}</li>`);
        i += 1;
      }
      htmlBlocks.push(`<ol>${items.join('')}</ol>`);
      continue;
    }

    if (isQuote(line)) {
      const qLines: string[] = [];
      while (i < rawLines.length && isQuote(rawLines[i] ?? '')) {
        qLines.push(formatInlineMarkdown(escapeHtml((rawLines[i] ?? '').trim().replace(/^>\s?/, ''))));
        i += 1;
      }
      htmlBlocks.push(`<blockquote>${qLines.join('<br/>')}</blockquote>`);
      continue;
    }

    const pLines: string[] = [];
    while (i < rawLines.length) {
      const cur = rawLines[i] ?? '';
      const curTrim = cur.trim();
      if (
        !curTrim ||
        tokenRegex.test(curTrim) ||
        isHr(curTrim) ||
        isHeading(curTrim) ||
        isUl(cur) ||
        isOl(cur) ||
        isQuote(cur) ||
        (cur.includes('|') && i + 1 < rawLines.length && isTableSep(rawLines[i + 1] ?? ''))
      ) {
        break;
      }
      pLines.push(formatInlineMarkdown(escapeHtml(curTrim)));
      i += 1;
    }
    if (pLines.length > 0) {
      htmlBlocks.push(`<p>${pLines.join('<br/>')}</p>`);
    }
  }

  const html = htmlBlocks.filter(Boolean).join('\n');
  return html.replace(allTokenRegex, (_m, idx: string) => placeholders[Number(idx)] ?? '');
}

export function PrintView() {
  const [isLoading, setIsLoading] = useState(true);
  const [job, setJob] = useState<PdfPrintJob | null>(null);
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [license, setLicense] = useState<LicenseState>(DEFAULT_LICENSE_STATE);
  const [theme, setTheme] = useState<PdfTheme>('minimal');
  const [pageSize, setPageSize] = useState<PdfPageSize>('A4');
  const [includeToc, setIncludeToc] = useState(true);
  const [pageBreakPerPrompt, setPageBreakPerPrompt] = useState(false);

  const entitlements = useMemo(() => getEntitlements(license), [license]);

  useEffect(() => {
    void (async () => {
      try {
        const jobId =
          typeof window !== 'undefined'
            ? (new URLSearchParams(window.location.search).get('jobId') ?? undefined)
            : undefined;
        const [activeJob, cachedLicense] = await Promise.all([
          loadPrintJob(jobId),
          getCachedLicenseState(),
        ]);
        setLicense(cachedLicense);
        const currentEnt = getEntitlements(cachedLicense);
        if (!activeJob) return;
        setJob(activeJob);
        const requestedTheme: PdfTheme =
          activeJob.theme === 'academic' || activeJob.theme === 'dark-dev'
            ? activeJob.theme
            : 'minimal';
        const safeTheme: PdfTheme = currentEnt.canUsePremiumPdfThemes
          ? requestedTheme
          : 'minimal';
        const safePageSize: PdfPageSize =
          activeJob.pageSize === 'Letter' ? 'Letter' : 'A4';
        setTheme(safeTheme);
        setPageSize(safePageSize);
        setIncludeToc(Boolean(activeJob.includeToc));
        setPageBreakPerPrompt(Boolean(activeJob.pageBreakPerPrompt));

        const conv = await getConversationById(activeJob.conversationId);
        if (conv) {
          const finalConv = activeJob.redactSecrets ? redactConversation(conv).conversation : conv;
          setConversation(finalConv);
          document.title = `${finalConv.title} — VaultAI PDF`;
        }
      } finally {
        setIsLoading(false);
      }
    })();
  }, []);

  const messages = useMemo(() => {
    if (!conversation) return [];
    return filterSelectedMessages(conversation, job?.selectedMessageIds);
  }, [conversation, job]);

  const userPrompts = useMemo(
    () =>
      messages
        .map((m, idx) => ({ msg: m, idx }))
        .filter((item) => item.msg.role === 'user'),
    [messages],
  );

  if (isLoading) {
    return (
      <div style={{ padding: 40, fontFamily: 'sans-serif' }}>
        <h2>Loading VaultAI Print Studio…</h2>
      </div>
    );
  }

  if (!conversation) {
    return (
      <div style={{ padding: 40, fontFamily: 'sans-serif' }}>
        <h2>No active VaultAI print job found.</h2>
        <p>Trigger Export PDF from the VaultAI Side Panel to open a print-ready view.</p>
      </div>
    );
  }

  return (
    <div className={`theme-${theme}`}>
      <style>{`@page { size: ${pageSize}; margin: 16mm; }`}</style>

      <div className="print-toolbar">
        <div>
          <strong>VaultAI Print Studio</strong> · {messages.length} turns
        </div>
        <div className="print-toolbar-controls">
          <label>
            Theme:{' '}
            <select
              value={entitlements.canUsePremiumPdfThemes ? theme : 'minimal'}
              onChange={(e) => {
                const next = e.target.value as PdfTheme;
                if (next !== 'minimal' && !entitlements.canUsePremiumPdfThemes) {
                  setTheme('minimal');
                  return;
                }
                setTheme(next);
              }}
            >
              <option value="minimal">Minimal</option>
              <option value="academic" disabled={!entitlements.canUsePremiumPdfThemes}>
                Academic{!entitlements.canUsePremiumPdfThemes ? ' (Pro)' : ''}
              </option>
              <option value="dark-dev" disabled={!entitlements.canUsePremiumPdfThemes}>
                Dark Dev{!entitlements.canUsePremiumPdfThemes ? ' (Pro)' : ''}
              </option>
            </select>
          </label>
          <label>
            Page:{' '}
            <select
              value={pageSize}
              onChange={(e) => setPageSize(e.target.value as PdfPageSize)}
            >
              <option value="A4">A4</option>
              <option value="Letter">Letter</option>
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              checked={includeToc}
              onChange={(e) => setIncludeToc(e.target.checked)}
            />{' '}
            TOC
          </label>
          <label>
            <input
              type="checkbox"
              checked={pageBreakPerPrompt}
              onChange={(e) => setPageBreakPerPrompt(e.target.checked)}
            />{' '}
            Page break per prompt
          </label>
          <button
            type="button"
            className="btn-primary"
            onClick={() => window.print()}
          >
            Print / Save as PDF
          </button>
        </div>
      </div>

      <article className="page-sheet">
        <header className="doc-header">
          <h1 className="doc-title">{conversation.title}</h1>
          <div className="doc-meta">
            {conversation.platform.toUpperCase()}
            {conversation.model ? ` · ${conversation.model}` : ''} ·{' '}
            {new Date(conversation.updatedAt).toLocaleDateString()} ·{' '}
            <a href={sanitizeHttpUrl(conversation.url)} rel="noreferrer">
              {sanitizeHttpUrl(conversation.url)}
            </a>
          </div>
        </header>

        {includeToc && userPrompts.length > 0 && (
          <nav className="doc-toc">
            <h2>Table of Contents</h2>
            <ol>
              {userPrompts.map(({ msg, idx }) => (
                <li key={msg.id}>
                  <a href={`#turn-${idx}`}>{formatTocLabel(msg.contentMarkdown)}</a>
                </li>
              ))}
            </ol>
          </nav>
        )}

        {messages.map((msg, idx) => (
          <section
            key={msg.id}
            id={`turn-${idx}`}
            className={`turn-card ${
              pageBreakPerPrompt && idx > 0 && msg.role === 'user'
                ? 'page-break-before'
                : ''
            }`}
          >
            <div className="turn-role">{msg.role}</div>
            <div
              className="turn-body"
              dangerouslySetInnerHTML={{
                __html: renderMarkdownWithKatex(msg.contentMarkdown),
              }}
            />
          </section>
        ))}

        {(!entitlements.canRemoveWatermark || job?.includeWatermark !== false) && (
          <footer className="doc-footer">Exported with VaultAI</footer>
        )}
      </article>
    </div>
  );
}
