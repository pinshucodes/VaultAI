import JSZip from 'jszip';
import type { Conversation } from '../schema/conversation';
import { redactConversation } from '../security/redactor';
import { sanitizeHttpUrl } from '../security/sanitize';
import {
  filterSelectedMessages,
  slugifyFilename,
  type ExportOptions,
} from './markdown';

function stripInvalidXmlChars(raw: string): string {
  // Strip XML 1.0 disallowed control chars except \t, \n, \r
  return raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
}

function escapeXml(raw: string): string {
  return stripInvalidXmlChars(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

interface HyperlinkRel {
  rId: string;
  target: string;
}

class HyperlinkRegistry {
  private readonly rels: HyperlinkRel[] = [];
  private readonly byUrl = new Map<string, string>();

  register(rawUrl: string): string | null {
    const safeUrl = sanitizeHttpUrl(rawUrl);
    if (safeUrl === '#') return null;
    const existing = this.byUrl.get(safeUrl);
    if (existing) return existing;
    const rId = `rId${this.rels.length + 1}`;
    this.byUrl.set(safeUrl, rId);
    this.rels.push({ rId, target: safeUrl });
    return rId;
  }

  getAll(): readonly HyperlinkRel[] {
    return this.rels;
  }
}

function buildTextRun(
  text: string,
  opts: {
    bold?: boolean;
    italic?: boolean;
    mono?: boolean;
    underline?: boolean;
    color?: string;
    sizeHalfPt?: number;
  } = {},
): string {
  const rPrParts: string[] = [];
  if (opts.mono) {
    rPrParts.push('<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/>');
  }
  if (opts.bold) rPrParts.push('<w:b/>');
  if (opts.italic) rPrParts.push('<w:i/>');
  if (opts.color) rPrParts.push(`<w:color w:val="${opts.color}"/>`);
  if (opts.underline) rPrParts.push('<w:u w:val="single"/>');
  if (opts.sizeHalfPt) {
    rPrParts.push(`<w:sz w:val="${opts.sizeHalfPt}"/><w:szCs w:val="${opts.sizeHalfPt}"/>`);
  }
  const rPr = rPrParts.length > 0 ? `<w:rPr>${rPrParts.join('')}</w:rPr>` : '';
  return `<w:r>${rPr}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r>`;
}

function renderInlineRuns(
  text: string,
  defaultSizeHalfPt = 22,
  registry?: HyperlinkRegistry,
  baseStyle: { bold?: boolean; italic?: boolean; color?: string } = {},
): string {
  // Support [label](url), `inline code`, ***bold italic***, **bold**, *italic*, _italic_
  const tokenRegex =
    /(\[[^\]\n]+\]\((?:[^()\s]+|\([^()\s]*\))+\)|`[^`\n]+`|\*\*\*[^*\n]+\*\*\*|\*\*[^*\n]+\*\*|\*(?!\s)[^*\n]+?(?<!\s)\*|(?<![a-zA-Z0-9_])_(?!\s)[^_\n]+?(?<!\s)_(?![a-zA-Z0-9_]))/g;
  const parts: string[] = [];
  let cursor = 0;
  for (const match of text.matchAll(tokenRegex)) {
    const idx = match.index ?? 0;
    if (idx > cursor) {
      parts.push(
        buildTextRun(text.slice(cursor, idx), {
          bold: baseStyle.bold,
          italic: baseStyle.italic,
          color: baseStyle.color,
          sizeHalfPt: defaultSizeHalfPt,
        }),
      );
    }
    const token = match[0];
    if (token.startsWith('[')) {
      const linkMatch = token.match(/^\[([^\]\n]+)\]\((.+)\)$/);
      if (linkMatch) {
        const label = linkMatch[1] ?? '';
        const rawUrl = linkMatch[2] ?? '';
        const rId = registry?.register(rawUrl) ?? null;
        if (rId) {
          parts.push(
            `<w:hyperlink r:id="${rId}" w:history="1">${buildTextRun(label, {
              bold: baseStyle.bold,
              italic: baseStyle.italic,
              color: '2563EB',
              underline: true,
              sizeHalfPt: defaultSizeHalfPt,
            })}</w:hyperlink>`,
          );
        } else {
          parts.push(
            buildTextRun(label, {
              bold: baseStyle.bold,
              italic: baseStyle.italic,
              color: baseStyle.color,
              sizeHalfPt: defaultSizeHalfPt,
            }),
          );
        }
      }
    } else if (token.startsWith('***') && token.endsWith('***') && token.length > 6) {
      parts.push(
        buildTextRun(token.slice(3, -3), {
          bold: true,
          italic: true,
          color: baseStyle.color,
          sizeHalfPt: defaultSizeHalfPt,
        }),
      );
    } else if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
      parts.push(
        buildTextRun(token.slice(2, -2), {
          bold: true,
          italic: baseStyle.italic,
          color: baseStyle.color,
          sizeHalfPt: defaultSizeHalfPt,
        }),
      );
    } else if (
      ((token.startsWith('*') && token.endsWith('*')) ||
        (token.startsWith('_') && token.endsWith('_'))) &&
      token.length > 2
    ) {
      parts.push(
        buildTextRun(token.slice(1, -1), {
          bold: baseStyle.bold,
          italic: true,
          color: baseStyle.color,
          sizeHalfPt: defaultSizeHalfPt,
        }),
      );
    } else if (token.startsWith('`') && token.endsWith('`') && token.length > 2) {
      parts.push(
        buildTextRun(token.slice(1, -1), {
          bold: baseStyle.bold,
          mono: true,
          color: baseStyle.color ?? '0F172A',
          sizeHalfPt: Math.max(18, defaultSizeHalfPt - 2),
        }),
      );
    }
    cursor = idx + token.length;
  }
  if (cursor < text.length) {
    parts.push(
      buildTextRun(text.slice(cursor), {
        bold: baseStyle.bold,
        italic: baseStyle.italic,
        color: baseStyle.color,
        sizeHalfPt: defaultSizeHalfPt,
      }),
    );
  }
  return parts.length > 0
    ? parts.join('')
    : buildTextRun('', {
        bold: baseStyle.bold,
        italic: baseStyle.italic,
        color: baseStyle.color,
        sizeHalfPt: defaultSizeHalfPt,
      });
}

function buildParagraph(
  runsXml: string,
  opts: {
    spaceBefore?: number;
    spaceAfter?: number;
    shadingFill?: string;
    leftIndent?: number;
    borderLeftColor?: string;
  } = {},
): string {
  const pPrParts: string[] = [];
  if (opts.spaceBefore !== undefined || opts.spaceAfter !== undefined) {
    pPrParts.push(
      `<w:spacing w:before="${opts.spaceBefore ?? 0}" w:after="${opts.spaceAfter ?? 120}"/>`,
    );
  }
  if (opts.leftIndent) {
    pPrParts.push(`<w:ind w:left="${opts.leftIndent}"/>`);
  }
  if (opts.borderLeftColor) {
    pPrParts.push(
      `<w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="${opts.borderLeftColor}"/></w:pBdr>`,
    );
  }
  if (opts.shadingFill) {
    pPrParts.push(`<w:shd w:val="clear" w:color="auto" w:fill="${opts.shadingFill}"/>`);
  }
  const pPr = pPrParts.length > 0 ? `<w:pPr>${pPrParts.join('')}</w:pPr>` : '';
  return `<w:p>${pPr}${runsXml}</w:p>`;
}

function splitDocxTableRow(row: string): string[] {
  let trimmed = row.trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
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

  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i]!;
    if (ch === '\\' && i + 1 < trimmed.length) {
      const next = trimmed[i + 1]!;
      if (next === '|') {
        current += '|';
        i += 1;
        continue;
      }
      current += ch + next;
      i += 1;
      continue;
    }
    if (ch === '`') {
      let tickCount = 1;
      while (i + tickCount < trimmed.length && trimmed[i + tickCount] === '`') {
        tickCount += 1;
      }
      const fence = '`'.repeat(tickCount);
      const closeIdx = trimmed.indexOf(fence, i + tickCount);
      if (closeIdx !== -1) {
        current += trimmed.slice(i, closeIdx + tickCount);
        i = closeIdx + tickCount - 1;
        continue;
      }
      current += fence;
      i += tickCount - 1;
      continue;
    }
    if (ch === '$' && (i === 0 || trimmed[i - 1] !== '\\')) {
      const rest = trimmed.slice(i);
      const mathSpan =
        rest.match(/^\$\$(?:\\\$|[^$])+?\$\$/) ??
        rest.match(/^\$(?!\s)(?:\\\$|[^$\n])+?(?<!\s)\$(?![0-9])/);
      if (mathSpan) {
        current += mathSpan[0];
        i += mathSpan[0].length - 1;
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

function isDocxTableSeparator(line: string): boolean {
  if (!line.includes('|')) return false;
  const cells = splitDocxTableRow(line);
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

function buildDocxTable(
  headers: string[],
  rows: string[][],
  registry?: HyperlinkRegistry,
): string {
  const colCount = Math.max(
    1,
    headers.length,
    ...rows.map((r) => r.length),
  );
  const totalWidthDxa = 9360;
  const baseColWidth = Math.floor(totalWidthDxa / colCount);
  const gridCols = Array.from({ length: colCount }, (_, idx) => {
    const width =
      idx === colCount - 1
        ? totalWidthDxa - baseColWidth * (colCount - 1)
        : baseColWidth;
    return `<w:gridCol w:w="${width}"/>`;
  }).join('');

  const buildRow = (cells: string[], isHeader: boolean, rowIdx: number): string => {
    const fill = isHeader ? 'F1F5F9' : rowIdx % 2 === 1 ? 'F8FAFC' : 'FFFFFF';
    const renderedCells = Array.from({ length: colCount }, (_, idx) => {
      const width =
        idx === colCount - 1
          ? totalWidthDxa - baseColWidth * (colCount - 1)
          : baseColWidth;
      const cellText = cells[idx] ?? '';
      const runs = renderInlineRuns(cellText, 20, registry, {
        bold: isHeader,
        color: isHeader ? '0F172A' : undefined,
      });
      return `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="${fill}"/></w:tcPr>${buildParagraph(
        runs,
        { spaceBefore: 40, spaceAfter: 40 },
      )}</w:tc>`;
    }).join('');
    return `<w:tr>${renderedCells}</w:tr>`;
  };

  const headerXml = buildRow(headers, true, 0);
  const bodyRowsXml = rows.map((r, i) => buildRow(r, false, i)).join('');

  return `<w:tbl><w:tblPr><w:tblW w:w="${totalWidthDxa}" w:type="dxa"/><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:left w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:right w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/></w:tblBorders><w:tblCellMar><w:top w:w="80" w:type="dxa"/><w:left w:w="120" w:type="dxa"/><w:bottom w:w="80" w:type="dxa"/><w:right w:w="120" w:type="dxa"/></w:tblCellMar><w:tblLook w:val="04A0" w:firstRow="1" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/></w:tblPr><w:tblGrid>${gridCols}</w:tblGrid>${headerXml}${bodyRowsXml}</w:tbl>`;
}

function markdownToDocxParagraphs(
  markdown: string,
  registry?: HyperlinkRegistry,
): string[] {
  const paragraphs: string[] = [];
  const normalized = markdown.replace(/\r\n/g, '\n');
  const fenceRegex = /^(`{3,})([a-z0-9_+#.-]*)[^\n`]*\n([\s\S]*?)^\1[ \t]*$/gim;

  let cursor = 0;
  const segments: Array<{ kind: 'text'; text: string } | { kind: 'code'; lang: string; code: string }> = [];
  for (const match of normalized.matchAll(fenceRegex)) {
    const idx = match.index ?? 0;
    if (idx > cursor) {
      segments.push({ kind: 'text', text: normalized.slice(cursor, idx) });
    }
    segments.push({
      kind: 'code',
      lang: (match[2] ?? '').trim(),
      code: (match[3] ?? '').replace(/\n+$/, ''),
    });
    cursor = idx + match[0].length;
  }
  if (cursor < normalized.length) {
    segments.push({ kind: 'text', text: normalized.slice(cursor) });
  }

  for (const seg of segments) {
    if (seg.kind === 'code') {
      if (seg.lang) {
        paragraphs.push(
          buildParagraph(
            buildTextRun(`[${seg.lang.toUpperCase()}]`, {
              bold: true,
              mono: true,
              color: '475569',
              sizeHalfPt: 18,
            }),
            { spaceBefore: 80, spaceAfter: 20, shadingFill: 'F1F5F9', leftIndent: 240 },
          ),
        );
      }
      const codeLines = seg.code.split('\n');
      for (const line of codeLines) {
        paragraphs.push(
          buildParagraph(
            buildTextRun(line || ' ', {
              mono: true,
              color: '0F172A',
              sizeHalfPt: 19,
            }),
            { spaceBefore: 0, spaceAfter: 20, shadingFill: 'F8FAFC', leftIndent: 240 },
          ),
        );
      }
      continue;
    }

    const lines = seg.text.split('\n');
    for (let i = 0; i < lines.length; i += 1) {
      const line = (lines[i] ?? '').trimEnd();
      if (!line.trim()) continue;

      if (
        line.includes('|') &&
        i + 1 < lines.length &&
        isDocxTableSeparator(lines[i + 1] ?? '')
      ) {
        const headers = splitDocxTableRow(line);
        i += 2;
        const tableRows: string[][] = [];
        while (i < lines.length) {
          const rowLine = (lines[i] ?? '').trim();
          if (!rowLine || !rowLine.includes('|')) {
            i -= 1;
            break;
          }
          tableRows.push(splitDocxTableRow(rowLine));
          i += 1;
        }
        paragraphs.push(buildDocxTable(headers, tableRows, registry));
        continue;
      }

      const headingMatch = line.match(/^(#{1,6})\s+(.+)$/);
      if (headingMatch) {
        const level = headingMatch[1]?.length ?? 2;
        const sizeHalfPt =
          level === 1
            ? 30
            : level === 2
              ? 26
              : level === 3
                ? 24
                : level === 4
                  ? 22
                  : level === 5
                    ? 20
                    : 19;
        paragraphs.push(
          buildParagraph(
            renderInlineRuns(headingMatch[2] ?? '', sizeHalfPt, registry, {
              bold: true,
              color: '0F172A',
            }),
            { spaceBefore: 140, spaceAfter: 80 },
          ),
        );
        continue;
      }

      const numberedMatch = line.match(/^\s*(\d+)[.)]\s+(.+)$/);
      if (numberedMatch) {
        paragraphs.push(
          buildParagraph(
            buildTextRun(`${numberedMatch[1] ?? '1'}.  `, {
              bold: true,
              color: '2563EB',
              sizeHalfPt: 22,
            }) + renderInlineRuns(numberedMatch[2] ?? '', 22, registry),
            { spaceBefore: 20, spaceAfter: 60, leftIndent: 360 },
          ),
        );
        continue;
      }

      const bulletMatch = line.match(/^\s*[-*+]\s+(.+)$/);
      if (bulletMatch) {
        paragraphs.push(
          buildParagraph(
            buildTextRun('•  ', { bold: true, color: '2563EB', sizeHalfPt: 22 }) +
              renderInlineRuns(bulletMatch[1] ?? '', 22, registry),
            { spaceBefore: 20, spaceAfter: 60, leftIndent: 360 },
          ),
        );
        continue;
      }

      const quoteMatch = line.match(/^>\s?(.*)$/);
      if (quoteMatch) {
        paragraphs.push(
          buildParagraph(
            renderInlineRuns(quoteMatch[1] ?? '', 21, registry),
            {
              spaceBefore: 40,
              spaceAfter: 60,
              leftIndent: 300,
              borderLeftColor: '94A3B8',
              shadingFill: 'F8FAFC',
            },
          ),
        );
        continue;
      }

      paragraphs.push(
        buildParagraph(renderInlineRuns(line.trim(), 22, registry), {
          spaceBefore: 20,
          spaceAfter: 100,
        }),
      );
    }
  }

  return paragraphs;
}

export async function buildConversationDocxBlob(
  rawConversation: Conversation,
  options: ExportOptions = {},
): Promise<{ blob: Blob; filename: string }> {
  const conversation = options.redactSecrets
    ? redactConversation(rawConversation, options.redactionOptions).conversation
    : rawConversation;
  const messages = filterSelectedMessages(conversation, options.selectedMessageIds);
  const safeUrl = sanitizeHttpUrl(conversation.url);
  const hyperlinks = new HyperlinkRegistry();
  const sourceRelId = safeUrl !== '#' ? hyperlinks.register(safeUrl) : null;

  const bodyParagraphs: string[] = [];

  // Title
  bodyParagraphs.push(
    buildParagraph(
      buildTextRun(conversation.title, {
        bold: true,
        color: '0F172A',
        sizeHalfPt: 36,
      }),
      { spaceBefore: 0, spaceAfter: 100 },
    ),
  );

  // Metadata + optional safe hyperlink
  const metaText = `${conversation.platform.toUpperCase()}${
    conversation.model ? ` (${conversation.model})` : ''
  }  •  ${messages.length} turn${messages.length === 1 ? '' : 's'}  •  ${conversation.updatedAt.slice(0, 10)}`;
  bodyParagraphs.push(
    buildParagraph(
      buildTextRun(metaText, { color: '475569', sizeHalfPt: 19 }),
      { spaceBefore: 0, spaceAfter: 60 },
    ),
  );

  if (sourceRelId && safeUrl !== '#') {
    bodyParagraphs.push(
      buildParagraph(
        `<w:hyperlink r:id="${sourceRelId}" w:history="1"><w:r><w:rPr><w:color w:val="2563EB"/><w:u w:val="single"/><w:sz w:val="18"/></w:rPr><w:t>${escapeXml(safeUrl)}</w:t></w:r></w:hyperlink>`,
        { spaceBefore: 0, spaceAfter: 180 },
      ),
    );
  }

  if (conversation.tags.length > 0) {
    bodyParagraphs.push(
      buildParagraph(
        buildTextRun(
          `Tags: ${conversation.tags.map((t) => `#${t}`).join('  ')}`,
          { italic: true, color: '2563EB', sizeHalfPt: 19 },
        ),
        { spaceBefore: 0, spaceAfter: 160 },
      ),
    );
  }

  // Conversation turns
  for (const msg of messages) {
    const roleLabel =
      msg.role === 'user'
        ? 'USER'
        : msg.role === 'assistant'
          ? 'ASSISTANT'
          : 'SYSTEM';
    const accent = msg.role === 'user' ? '2563EB' : '059669';
    bodyParagraphs.push(
      buildParagraph(
        buildTextRun(roleLabel, { bold: true, color: accent, sizeHalfPt: 22 }),
        {
          spaceBefore: 200,
          spaceAfter: 80,
          borderLeftColor: accent,
          shadingFill: 'F1F5F9',
          leftIndent: 120,
        },
      ),
    );
    bodyParagraphs.push(...markdownToDocxParagraphs(msg.contentMarkdown, hyperlinks));
  }

  if (options.includeWatermark !== false) {
    bodyParagraphs.push(
      buildParagraph(
        buildTextRun('Exported locally with VaultAI (Zero-Cloud Privacy)', {
          italic: true,
          color: '64748B',
          sizeHalfPt: 18,
        }),
        { spaceBefore: 260, spaceAfter: 0 },
      ),
    );
  }

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>
    ${bodyParagraphs.join('\n    ')}
    <w:sectPr>
      <w:pgSz w:w="12240" w:h="15840"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const relEntries = hyperlinks
    .getAll()
    .map(
      (rel) =>
        `  <Relationship Id="${rel.rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${escapeXml(rel.target)}" TargetMode="External"/>`,
    )
    .join('\n');

  const docRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${relEntries}
</Relationships>`;

  const zip = new JSZip();
  zip.file('[Content_Types].xml', contentTypesXml);
  zip.folder('_rels')?.file('.rels', rootRelsXml);
  const wordDir = zip.folder('word');
  wordDir?.file('document.xml', documentXml);
  wordDir?.folder('_rels')?.file('document.xml.rels', docRelsXml);

  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });

  return {
    blob,
    filename: slugifyFilename(conversation.title, 'docx'),
  };
}
