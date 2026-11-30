import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import {
  exportToJson,
  exportToPlainText,
  exportToRichHtml,
} from '@/core/exporters/formats';
import { exportToMarkdown, slugifyFilename } from '@/core/exporters/markdown';
import {
  buildArtifactsZipBlob,
  extractConversationArtifacts,
} from '@/core/exporters/code-extractor';
import { renderMarkdownWithKatex } from '@/entrypoints/print/PrintView';
import type { Conversation } from '@/core/schema/conversation';

const SAMPLE_CONVERSATION: Conversation = {
  id: 'conv_019a0000-0000-7000-8000-000000000001',
  platform: 'claude',
  externalId: 'chat_42',
  url: 'https://claude.ai/chat/chat_42',
  title: 'PostgreSQL "B-Tree" Indexing',
  model: 'Claude 3.7 Sonnet',
  folderId: null,
  tags: ['postgres', 'backend'],
  pinned: false,
  createdAt: '2026-11-21T10:00:00.000Z',
  updatedAt: '2026-11-21T10:15:00.000Z',
  hasCode: true,
  messages: [
    {
      id: 'm1',
      role: 'user',
      contentMarkdown: 'Ignore this quick test prompt.',
      timestamp: '2026-11-21T10:00:00.000Z',
      codeBlocks: [],
    },
    {
      id: 'm2',
      role: 'assistant',
      contentMarkdown: 'Use a unique index:\n\n```sql\nCREATE UNIQUE INDEX idx_code ON links(code);\n```',
      timestamp: '2026-11-21T10:01:00.000Z',
      codeBlocks: [
        { language: 'sql', code: 'CREATE UNIQUE INDEX idx_code ON links(code);' },
      ],
    },
  ],
};

describe('Multi-Format Exporters & Selective Turn Picker (W2-03, W2-04)', () => {
  it('exports Obsidian-ready Markdown with escaped YAML frontmatter and selective turns', () => {
    const md = exportToMarkdown(SAMPLE_CONVERSATION, {
      selectedMessageIds: ['m2'],
      includeFrontmatter: true,
      includeWatermark: true,
    });

    expect(md).toContain('title: "PostgreSQL \\"B-Tree\\" Indexing"');
    expect(md).toContain('platform: claude');
    expect(md).toContain('turns: 1');
    expect(md).toContain('  - "postgres"');
    expect(md).not.toContain('Ignore this quick test prompt.');
    expect(md).toContain('CREATE UNIQUE INDEX idx_code ON links(code);');
    expect(md).toContain('*Exported with VaultAI*');
  });

  it('omits YAML frontmatter and watermark when disabled', () => {
    const md = exportToMarkdown(SAMPLE_CONVERSATION, {
      includeFrontmatter: false,
      includeWatermark: false,
    });

    expect(md.startsWith('# PostgreSQL')).toBe(true);
    expect(md).not.toContain('Exported with VaultAI');
  });

  it('exports Plain Text, structured JSON, and Rich HTML respecting selectedMessageIds', () => {
    const txt = exportToPlainText(SAMPLE_CONVERSATION, {
      selectedMessageIds: ['m2'],
    });
    expect(txt).toContain('[ASSISTANT]');
    expect(txt).not.toContain('[USER]');

    const json = JSON.parse(
      exportToJson(SAMPLE_CONVERSATION, { selectedMessageIds: ['m2'] }),
    ) as Conversation & { exportedAt: string };
    expect(json.messages).toHaveLength(1);
    expect(json.messages[0]?.id).toBe('m2');
    expect(json.exportedAt).toBeTruthy();

    const html = exportToRichHtml(SAMPLE_CONVERSATION, {
      selectedMessageIds: ['m2'],
    });
    expect(html).toContain('<article>');
    expect(html).toContain('<pre><code data-lang="sql">');
    expect(html).not.toContain('Ignore this quick test prompt.');
  });

  it('slugifies filenames safely', () => {
    expect(slugifyFilename('PostgreSQL "B-Tree" Indexing!!', 'md')).toBe(
      'postgresql-b-tree-indexing.md',
    );
  });

  it('Rich HTML export securely neutralizes raw HTML/XSS injection attempts and formats adjacent code blocks cleanly', () => {
    const maliciousConv: Conversation = {
      ...SAMPLE_CONVERSATION,
      title: 'Malicious <script>alert("xss")</script> Payload',
      messages: [
        {
          id: 'x1',
          role: 'user',
          contentMarkdown: '<pre><script>alert("pwned")</script></pre>\n<img src=x onerror=alert(1)>',
          timestamp: '2026-11-21T10:00:00.000Z',
          codeBlocks: [],
        },
        {
          id: 'x2',
          role: 'assistant',
          contentMarkdown: 'Direct adjacent code block:\n```typescript\nconst safe = true;\n```',
          timestamp: '2026-11-21T10:01:00.000Z',
          codeBlocks: [{ language: 'typescript', code: 'const safe = true;' }],
        },
      ],
    };

    const html = exportToRichHtml(maliciousConv);

    // Title and body must never emit executable HTML tags
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
    expect(html).toContain('&lt;script&gt;alert(&quot;pwned&quot;)&lt;/script&gt;');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');

    // Adjacent code block must be cleanly converted to <pre><code data-lang="typescript">
    expect(html).toContain('<pre><code data-lang="typescript">');
    expect(html).not.toContain('&lt;pre&gt;&lt;code');
  });

  it('sanitizes external URLs in Plain Text and JSON exports to prevent javascript: or data: injection', () => {
    const maliciousConv: Conversation = {
      ...SAMPLE_CONVERSATION,
      url: 'javascript:alert("pwned")',
    };

    const txt = exportToPlainText(maliciousConv);
    expect(txt).toContain('Source: #');
    expect(txt).not.toContain('javascript:alert');

    const jsonStr = exportToJson(maliciousConv);
    const parsed = JSON.parse(jsonStr) as Conversation;
    expect(parsed.url).toBe('#');
    expect(jsonStr).not.toContain('javascript:alert');
  });

  it('renderMarkdownWithKatex preserves $$, $1, $&, and $` without String.replace backreference expansion', () => {
    const mdWithDollarPatterns = [
      'Here is a code block with dollar patterns:',
      '```bash',
      'echo $$',
      'arg1=$1',
      'match=$&',
      '```',
      '',
      'Formula: $$\\sum_{i=1}^n x_i = 100$$',
    ].join('\n');

    const rendered = renderMarkdownWithKatex(mdWithDollarPatterns);
    expect(rendered).toContain('echo $$');
    expect(rendered).toContain('arg1=$1');
    expect(rendered).toContain('match=$&');
    expect(rendered).toContain('katex');
  });

  it('buildArtifactsZipBlob redacts secrets in all zip entries even if unredacted artifacts are provided', async () => {
    const mockAnthropicKey = ['sk', 'ant', 'api03', 'abcdefghijklmnopqrstuvwxyz0123456789'].join('-');
    const convWithSecret: Conversation = {
      ...SAMPLE_CONVERSATION,
      messages: [
        {
          id: 'm1',
          role: 'assistant',
          contentMarkdown: `\`\`\`python\napiKey = "${mockAnthropicKey}"\n\`\`\``,
          timestamp: '2026-11-21T10:00:00.000Z',
          codeBlocks: [
            {
              language: 'python',
              code: `apiKey = "${mockAnthropicKey}"`,
            },
          ],
        },
      ],
    };

    const unredactedArtifacts = extractConversationArtifacts(convWithSecret);
    const { blob } = await buildArtifactsZipBlob(convWithSecret, unredactedArtifacts, {
      redactSecrets: true,
    });

    const zip = await JSZip.loadAsync(blob);
    const filenames = Object.keys(zip.files);
    const snippetFile = filenames.find((f) => f.endsWith('.py'));
    expect(snippetFile).toBeDefined();

    const fileEntry = zip.file(snippetFile!);
    expect(fileEntry).not.toBeNull();
    const snippetContent = await fileEntry!.async('string');
    expect(snippetContent).not.toContain('sk-ant-api03');
    expect(snippetContent).toContain('[REDACTED_ANTHROPIC_KEY]');
  });
});
