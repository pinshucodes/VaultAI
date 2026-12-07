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

function buildTextRun(
  text: string,
  opts: {
    bold?: boolean;
    italic?: boolean;
    mono?: boolean;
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
  if (opts.sizeHalfPt) {
    rPrParts.push(`<w:sz w:val="${opts.sizeHalfPt}"/><w:szCs w:val="${opts.sizeHalfPt}"/>`);
  }
  const rPr = rPrParts.length > 0 ? `<w:rPr>${rPrParts.join('')}</w:rPr>` : '';
  return `<w:r>${rPr}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r>`;
}

function renderInlineRuns(text: string, defaultSizeHalfPt = 22): string {
  // Support **bold** and `inline code` cleanly
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  const parts: string[] = [];
  let cursor = 0;
  for (const match of text.matchAll(tokenRegex)) {
    const idx = match.index ?? 0;
    if (idx > cursor) {
      parts.push(
        buildTextRun(text.slice(cursor, idx), { sizeHalfPt: defaultSizeHalfPt }),
      );
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        buildTextRun(token.slice(2, -2), {
          bold: true,
          sizeHalfPt: defaultSizeHalfPt,
        }),
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        buildTextRun(token.slice(1, -1), {
          mono: true,
          color: '0F172A',
          sizeHalfPt: Math.max(18, defaultSizeHalfPt - 2),
        }),
      );
    }
    cursor = idx + token.length;
  }
  if (cursor < text.length) {
    parts.push(
      buildTextRun(text.slice(cursor), { sizeHalfPt: defaultSizeHalfPt }),
    );
  }
  return parts.length > 0 ? parts.join('') : buildTextRun('', { sizeHalfPt: defaultSizeHalfPt });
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

function markdownToDocxParagraphs(markdown: string): string[] {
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
    for (const rawLine of lines) {
      const line = rawLine.trimEnd();
      if (!line.trim()) continue;
      const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
      if (headingMatch) {
        const level = headingMatch[1]?.length ?? 2;
        const sizeHalfPt = level === 1 ? 30 : level === 2 ? 26 : 24;
        paragraphs.push(
          buildParagraph(
            buildTextRun(headingMatch[2] ?? '', {
              bold: true,
              color: '0F172A',
              sizeHalfPt,
            }),
            { spaceBefore: 140, spaceAfter: 80 },
          ),
        );
        continue;
      }

      const bulletMatch = line.match(/^\s*[-*]\s+(.+)$/);
      if (bulletMatch) {
        paragraphs.push(
          buildParagraph(
            buildTextRun('•  ', { bold: true, color: '2563EB', sizeHalfPt: 22 }) +
              renderInlineRuns(bulletMatch[1] ?? ''),
            { spaceBefore: 20, spaceAfter: 60, leftIndent: 360 },
          ),
        );
        continue;
      }

      const quoteMatch = line.match(/^>\s?(.*)$/);
      if (quoteMatch) {
        paragraphs.push(
          buildParagraph(
            renderInlineRuns(quoteMatch[1] ?? '', 21),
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
        buildParagraph(renderInlineRuns(line.trim()), { spaceBefore: 20, spaceAfter: 100 }),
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

  if (safeUrl !== '#') {
    bodyParagraphs.push(
      buildParagraph(
        `<w:hyperlink r:id="rId1" w:history="1"><w:r><w:rPr><w:color w:val="2563EB"/><w:u w:val="single"/><w:sz w:val="18"/></w:rPr><w:t>${escapeXml(safeUrl)}</w:t></w:r></w:hyperlink>`,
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
    bodyParagraphs.push(...markdownToDocxParagraphs(msg.contentMarkdown));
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

  const docRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${
  safeUrl !== '#'
    ? `  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${escapeXml(safeUrl)}" TargetMode="External"/>`
    : ''
}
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
