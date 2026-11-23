import { useEffect, useMemo, useState } from 'react';
import katex from 'katex';
import { filterSelectedMessages } from '@/core/exporters/markdown';
import {
  loadPrintJob,
  type PdfPageSize,
  type PdfPrintJob,
  type PdfTheme,
} from '@/core/exporters/print-job';
import type { Conversation } from '@/core/schema/conversation';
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

export function renderMarkdownWithKatex(md: string): string {
  const nonce = Math.random().toString(36).slice(2, 10);
  const placeholders: string[] = [];
  const stash = (html: string) => {
    const token = `@@VAULT_${nonce}_${placeholders.length}@@`;
    placeholders.push(html);
    return token;
  };

  let working = md.replace(
    /```([a-z0-9_+#.-]*)\n([\s\S]*?)```/gi,
    (_m, lang: string, code: string) =>
      stash(
        `<pre><code data-lang="${escapeHtml(lang)}">${escapeHtml(code.trimEnd())}</code></pre>`,
      ),
  );

  working = working.replace(/\$\$([\s\S]+?)\$\$/g, (_m, tex: string) =>
    stash(`<div class="math-block">${renderKatexSafe(tex, true)}</div>`),
  );

  working = working.replace(/(?<!\$)\$([^\n$]+?)\$(?!\$)/g, (_m, tex: string) =>
    stash(renderKatexSafe(tex, false)),
  );

  const tokenRegex = new RegExp(`^@@VAULT_${nonce}_\\d+@@$`);

  const blocks = working.split(/\n{2,}/).map((block) => {
    const trimmed = block.trim();
    if (!trimmed) return '';
    if (tokenRegex.test(trimmed)) return trimmed;

    const lines = trimmed.split('\n');
    if (
      lines.length >= 2 &&
      lines[0]?.includes('|') &&
      /^\|?[\s:-]+\|[\s|:-]+$/.test(lines[1]?.trim() ?? '')
    ) {
      const parseRow = (line: string) =>
        line
          .trim()
          .replace(/^\||\|$/g, '')
          .split('|')
          .map((c) => escapeHtml(c.trim()));
      const headerCells = parseRow(lines[0]);
      const bodyRows = lines.slice(2).map(parseRow);
      return `<table><thead><tr>${headerCells.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${bodyRows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    }

    if (trimmed.startsWith('### ')) return `<h3>${escapeHtml(trimmed.slice(4))}</h3>`;
    if (trimmed.startsWith('## ')) return `<h2>${escapeHtml(trimmed.slice(3))}</h2>`;
    if (trimmed.startsWith('# ')) return `<h1>${escapeHtml(trimmed.slice(2))}</h1>`;
    if (trimmed.startsWith('> ')) {
      const quoteBody = lines
        .map((l) => escapeHtml(l.replace(/^>\s?/, '')))
        .join('<br/>');
      return `<blockquote>${quoteBody}</blockquote>`;
    }

    const inlineFormatted = escapeHtml(trimmed)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\*([^*]+)\*/g, '<em>$1</em>')
      .replace(/\n/g, '<br/>');
    return `<p>${inlineFormatted}</p>`;
  });

  let html = blocks.filter(Boolean).join('\n');
  placeholders.forEach((content, idx) => {
    html = html.replace(`@@VAULT_${nonce}_${idx}@@`, () => content);
  });
  return html;
}

export function PrintView() {
  const [job, setJob] = useState<PdfPrintJob | null>(null);
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [theme, setTheme] = useState<PdfTheme>('minimal');
  const [pageSize, setPageSize] = useState<PdfPageSize>('A4');
  const [includeToc, setIncludeToc] = useState(true);
  const [pageBreakPerPrompt, setPageBreakPerPrompt] = useState(false);

  useEffect(() => {
    void (async () => {
      const activeJob = await loadPrintJob();
      if (!activeJob) return;
      setJob(activeJob);
      setTheme(activeJob.theme);
      setPageSize(activeJob.pageSize);
      setIncludeToc(activeJob.includeToc);
      setPageBreakPerPrompt(activeJob.pageBreakPerPrompt);

      const conv = await getConversationById(activeJob.conversationId);
      if (conv) {
        const finalConv = activeJob.redactSecrets ? redactConversation(conv).conversation : conv;
        setConversation(finalConv);
        document.title = `${finalConv.title} — VaultAI PDF`;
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
              value={theme}
              onChange={(e) => setTheme(e.target.value as PdfTheme)}
            >
              <option value="minimal">Minimal</option>
              <option value="academic">Academic</option>
              <option value="dark-dev">Dark Dev</option>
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
                  <a href={`#turn-${idx}`}>
                    {msg.contentMarkdown.slice(0, 90)}
                    {msg.contentMarkdown.length > 90 ? '…' : ''}
                  </a>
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

        {job?.includeWatermark !== false && (
          <footer className="doc-footer">Exported with VaultAI</footer>
        )}
      </article>
    </div>
  );
}
