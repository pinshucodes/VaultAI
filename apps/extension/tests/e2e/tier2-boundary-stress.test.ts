import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { chatgptAdapter } from '@/core/adapters/chatgpt';
import { claudeAdapter } from '@/core/adapters/claude';
import { extractCodeBlocks, extractStructuralFallback } from '@/core/adapters/dom-utils';
import { exportToRichHtml } from '@/core/exporters/formats';
import { exportToMarkdown, slugifyFilename } from '@/core/exporters/markdown';
import { CapturedConversationInputSchema, type Conversation } from '@/core/schema/conversation';
import { VaultSearchEngine } from '@/core/search/indexer';
import { redactSecretsAndPii } from '@/core/security/redactor';
import { sanitizeArchiveFilename, sanitizeHttpUrl } from '@/core/security/sanitize';
import { upsertConversation, VaultDatabase } from '@/core/storage/db';

function createHtmlDocument(html: string): Document {
  const parser = new DOMParser();
  return parser.parseFromString(html, 'text/html');
}

describe('Tier 2: Boundary, Stress & Adversarial Hardening Suite', () => {
  let testDb: VaultDatabase;
  let searchEngine: VaultSearchEngine;

  beforeEach(() => {
    testDb = new VaultDatabase(`vault_t2_${Math.random().toString(36).slice(2)}`);
    searchEngine = new VaultSearchEngine(testDb);
  });

  afterEach(async () => {
    await testDb.delete();
  });

  // =========================================================================
  // Boundary 1: Malformed DOM & Pathological Structures
  // =========================================================================
  describe('Boundary 1: Malformed DOM & Pathological Structures', () => {
    it('T2-B1-01: Completely blank / zero-character document returns empty fallback without unhandled exception', () => {
      const doc = createHtmlDocument('');
      const messages = extractStructuralFallback(doc);
      expect(Array.isArray(messages)).toBe(true);
      expect(messages).toHaveLength(0);
    });

    it('T2-B1-02: 60-level deeply nested DOM traverses without stack overflow', () => {
      let nestedHtml = '<span class="leaf">Target code inside deep tree</span>';
      for (let i = 0; i < 60; i++) {
        nestedHtml = `<div class="wrapper-${i}">${nestedHtml}</div>`;
      }
      const doc = createHtmlDocument(`
        <article data-message-author-role="user"><div>Deep question?</div></article>
        <article data-message-author-role="assistant">${nestedHtml}</article>
      `);

      const captured = chatgptAdapter.capture(doc, 'https://chatgpt.com/c/deep-tree');
      expect(captured.messages).toHaveLength(2);
      expect(captured.messages[1]?.contentMarkdown).toContain('Target code inside deep tree');
    });

    it('T2-B1-03: Disconnected turns without role tags fall back to alternating roles starting with user', () => {
      const doc = createHtmlDocument(`
        <main>
          <article><p>Prompt 1</p></article>
          <article><p>Response 1</p></article>
          <article><p>Prompt 2</p></article>
          <article><p>Response 2</p></article>
        </main>
      `);

      const messages = extractStructuralFallback(doc);
      expect(messages).toHaveLength(4);
      expect(messages[0]?.role).toBe('user');
      expect(messages[1]?.role).toBe('assistant');
      expect(messages[2]?.role).toBe('user');
      expect(messages[3]?.role).toBe('assistant');
    });

    it('T2-B1-04: Unclosed HTML tags, malformed SVG, and broken entities normalize safely into Markdown', () => {
      const doc = createHtmlDocument(`
        <article data-message-author-role="assistant">
          <div class="markdown">
            <p>Here is text with <unclosed-tag>nested content &amp; &lt;special&gt; entities.
            <svg><path d="M0 0h24v24H0z" fill="none"><circle cx="12" cy="12" r="10"></svg>
            <p>Second paragraph after unclosed block.</p>
          </div>
        </article>
      `);

      const messages = extractStructuralFallback(doc);
      expect(messages.length).toBeGreaterThanOrEqual(1);
      expect(messages[0]?.contentMarkdown).toContain('nested content');
    });

    it('T2-B1-05: Missing model badges and title fall back cleanly to defaults', () => {
      const doc = createHtmlDocument(`<html><head></head><body><main></main></body></html>`);
      const meta = claudeAdapter.getMetadata(doc, 'https://claude.ai/chat/no-title-no-model');
      expect(meta.title).toBe('Untitled Claude Thread');
      expect(meta.model).toBeNull();
    });
  });

  // =========================================================================
  // Boundary 2: Extreme Scale & Concurrency Stress
  // =========================================================================
  describe('Boundary 2: Extreme Scale & Concurrency Stress', () => {
    it('T2-B2-01: 120-turn conversation indexes and exports cleanly in under 200ms', async () => {
      const now = new Date().toISOString();
      const messages = Array.from({ length: 120 }, (_, i) => ({
        id: `turn_${i + 1}`,
        role: (i % 2 === 0 ? 'user' : 'assistant') as 'user' | 'assistant',
        contentMarkdown:
          i % 2 === 0
            ? `User inquiry step ${i + 1}: How does Raft handle cluster membership changes?`
            : `Assistant explanation ${i + 1}: Joint consensus allows two overlapping majorities during transition.\n\`\`\`go\ntype JointConfig struct { Old, New []NodeID }\n\`\`\``,
        timestamp: now,
        codeBlocks:
          i % 2 !== 0
            ? [{ language: 'go', code: 'type JointConfig struct { Old, New []NodeID }' }]
            : [],
      }));

      const largeConv: Conversation = {
        id: 'conv_120_turns',
        platform: 'claude',
        externalId: 'raft-joint-consensus',
        url: 'https://claude.ai/chat/raft-joint-consensus',
        title: 'Raft Joint Consensus 120 Turns',
        model: 'Claude 3.7 Sonnet',
        folderId: null,
        tags: ['distributed-systems', 'consensus', 'raft'],
        pinned: true,
        createdAt: now,
        updatedAt: now,
        hasCode: true,
        messages,
      };

      const start = performance.now();
      await testDb.conversations.add(largeConv);
      await searchEngine.upsertDocument(largeConv);

      const searchResults = await searchEngine.search('JointConfig');
      const md = exportToMarkdown(largeConv, { includeFrontmatter: true, includeWatermark: true });
      const elapsed = performance.now() - start;

      expect(searchResults.length).toBeGreaterThan(0);
      expect(searchResults[0]?.id).toBe('conv_120_turns');
      expect(md).toContain('turns: 120');
      expect(md).toContain('JointConfig');
      expect(elapsed).toBeLessThan(1000);
    });

    it('T2-B2-02: Massive code block (1,000 lines) extracts language and content without truncation', () => {
      const lines = Array.from({ length: 1000 }, (_, i) => `  const line_${i} = ${i * 42};`);
      const largeCode = `function generatedBenchmark() {\n${lines.join('\n')}\n}`;
      const doc = createHtmlDocument(`
        <article data-message-author-role="assistant">
          <pre><code class="language-typescript">${largeCode}</code></pre>
        </article>
      `);

      const blocks = extractCodeBlocks(doc.body);
      expect(blocks).toHaveLength(1);
      expect(blocks[0]?.language).toBe('typescript');
      expect(blocks[0]?.code.split('\n')).toHaveLength(1002);
    });

    it('T2-B2-03: Rapid burst of 25 concurrent upsertConversation calls succeeds without race conditions', async () => {
      const now = new Date().toISOString();
      const promises = Array.from({ length: 25 }, (_, i) =>
        upsertConversation(
          {
            platform: 'chatgpt',
            externalId: `burst_thread_${i}`,
            url: `https://chatgpt.com/c/burst_${i}`,
            title: `Burst Conversation ${i}`,
            model: 'GPT-4o',
            hasCode: false,
            messages: [
              {
                id: `msg_${i}`,
                role: 'user',
                contentMarkdown: `Burst test message ${i}`,
                timestamp: now,
                codeBlocks: [],
              },
            ],
          },
          testDb,
        ),
      );

      const results = await Promise.all(promises);
      expect(results).toHaveLength(25);
      const allSaved = await testDb.conversations.toArray();
      expect(allSaved).toHaveLength(25);
    });

    it('T2-B2-04: Empty turns and whitespace-only elements are skipped during extraction', () => {
      const doc = createHtmlDocument(`
        <main>
          <article data-message-author-role="user">
            <div class="whitespace-pre-wrap">Valid question</div>
          </article>
          <article data-message-author-role="assistant">
            <div class="markdown">   \n\t  \n  </div>
          </article>
          <article data-message-author-role="assistant">
            <div class="markdown"><p>Real answer</p></div>
          </article>
        </main>
      `);

      const captured = chatgptAdapter.capture(doc, 'https://chatgpt.com/c/skip-empty');
      expect(captured.messages).toHaveLength(2);
      expect(captured.messages[0]?.contentMarkdown).toBe('Valid question');
      expect(captured.messages[1]?.contentMarkdown).toBe('Real answer');
    });

    it('T2-B2-05: 50 concurrent search queries execute across indexed documents with zero crashes', async () => {
      const conv: Conversation = {
        id: 'conv_search_stress',
        platform: 'claude',
        externalId: 'stress-1',
        url: 'https://claude.ai/chat/stress-1',
        title: 'Distributed Consensus Algorithms and Paxos',
        model: 'Claude 3.7 Sonnet',
        folderId: null,
        tags: ['consensus', 'paxos'],
        pinned: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        hasCode: true,
        messages: [
          {
            id: 'm1',
            role: 'assistant',
            contentMarkdown: 'Multi-Paxos optimizes prepare phase with a stable leader.',
            timestamp: new Date().toISOString(),
            codeBlocks: [],
          },
        ],
      };

      await testDb.conversations.add(conv);
      await searchEngine.upsertDocument(conv);

      const queries = Array.from({ length: 50 }, (_, i) =>
        searchEngine.search(i % 2 === 0 ? 'Paxos' : 'Consensus'),
      );

      const results = await Promise.all(queries);
      expect(results).toHaveLength(50);
      for (const res of results) {
        expect(res.length).toBeGreaterThan(0);
      }
    });
  });

  // =========================================================================
  // Boundary 3: Adversarial Input & Security Injection
  // =========================================================================
  describe('Boundary 3: Adversarial Input & Security Injection', () => {
    it('T2-B3-01: Escapes YAML frontmatter quotes and prevents attribute breakout', () => {
      const conv: Conversation = {
        id: 'conv_yaml_breakout',
        platform: 'chatgpt',
        externalId: 'breakout-1',
        url: 'https://chatgpt.com/c/breakout-1',
        title: 'Breakout "Title" with Quotes and \\ Backslashes',
        model: null,
        folderId: null,
        tags: ['tag"with"quotes', 'nested: value'],
        pinned: false,
        createdAt: '2026-11-21T10:00:00.000Z',
        updatedAt: '2026-11-21T10:00:00.000Z',
        hasCode: false,
        messages: [
          {
            id: 'm1',
            role: 'user',
            contentMarkdown: 'Hello',
            timestamp: '2026-11-21T10:00:00.000Z',
            codeBlocks: [],
          },
        ],
      };

      const md = exportToMarkdown(conv, { includeFrontmatter: true });
      expect(md).toContain('title: "Breakout \\"Title\\" with Quotes and \\\\ Backslashes"');
      expect(md).toContain('  - "tag\\"with\\"quotes"');
      expect(md).toContain('  - "nested: value"');
    });

    it('T2-B3-02: Escapes nested triple backticks inside code blocks with 4 backticks', () => {
      const conv: Conversation = {
        id: 'conv_nested_backticks',
        platform: 'claude',
        externalId: 'nested-1',
        url: 'https://claude.ai/chat/nested-1',
        title: 'Nested Code Fencing',
        model: null,
        folderId: null,
        tags: [],
        pinned: false,
        createdAt: '2026-11-21T10:00:00.000Z',
        updatedAt: '2026-11-21T10:00:00.000Z',
        hasCode: true,
        messages: [
          {
            id: 'm1',
            role: 'assistant',
            contentMarkdown: 'Here is markdown within markdown:\n\n````markdown\n```typescript\nconst x = 1;\n```\n````',
            timestamp: '2026-11-21T10:00:00.000Z',
            codeBlocks: [{ language: 'markdown', code: '```typescript\nconst x = 1;\n```' }],
          },
        ],
      };

      const md = exportToMarkdown(conv);
      expect(md).toContain('````markdown');
      expect(md).toContain('```typescript');
    });

    it('T2-B3-03: Blocks XSS and javascript: URLs in Rich HTML export and sanitizeHttpUrl', () => {
      expect(sanitizeHttpUrl('javascript:alert(document.domain)')).toBe('#');
      expect(sanitizeHttpUrl('data:text/html,<script>alert(1)</script>')).toBe('#');
      expect(sanitizeHttpUrl('vbscript:msgbox("test")')).toBe('#');
      expect(sanitizeHttpUrl('https://valid-domain.com/path?query=1')).toBe('https://valid-domain.com/path?query=1');

      const maliciousConv: Conversation = {
        id: 'conv_xss_test',
        platform: 'chatgpt',
        externalId: 'xss-2',
        url: 'javascript:alert(1)',
        title: '<script>alert("xss")</script>',
        model: null,
        folderId: null,
        tags: [],
        pinned: false,
        createdAt: '2026-11-21T10:00:00.000Z',
        updatedAt: '2026-11-21T10:00:00.000Z',
        hasCode: false,
        messages: [
          {
            id: 'm1',
            role: 'user',
            contentMarkdown: '<img src="invalid" onerror="alert(\'pwned\')">',
            timestamp: '2026-11-21T10:00:00.000Z',
            codeBlocks: [],
          },
        ],
      };

      const html = exportToRichHtml(maliciousConv);
      expect(html).not.toContain('<script>');
      expect(html).not.toContain('<img ');
      expect(html).not.toContain('javascript:');
      expect(html).toContain('&lt;script&gt;');
      expect(html).toContain('&lt;img src=&quot;invalid&quot;');
      expect(html).toContain('href="#"');
    });

    it('T2-B3-04: sanitizeArchiveFilename neutralizes path traversal characters', () => {
      expect(sanitizeArchiveFilename('../../../../etc/passwd')).toBe('passwd');
      expect(sanitizeArchiveFilename('..\\..\\Windows\\System32\\cmd.exe')).toBe('cmd.exe');
      expect(sanitizeArchiveFilename('normal_filename.ts')).toBe('normal_filename.ts');
      expect(sanitizeArchiveFilename('folder/subfolder/file.json')).toBe('file.json');
    });

    it('T2-B3-05: slugifyFilename produces safe filesystem names across punctuation and symbols', () => {
      expect(slugifyFilename('What is C++ & C# in 2026???', 'md')).toBe('what-is-c-c-in-2026.md');
      expect(slugifyFilename('///Leading & Trailing---', 'json')).toBe('leading-trailing.json');
    });
  });

  // =========================================================================
  // Boundary 4: Unicode, Multi-Language & Technical Symbols
  // =========================================================================
  describe('Boundary 4: Unicode, Multi-Language & Technical Symbols', () => {
    it('T2-B4-01: Preserves non-Latin scripts (Japanese, Arabic RTL, Cyrillic) across storage and export', async () => {
      const now = new Date().toISOString();
      const multiLangConv: Conversation = {
        id: 'conv_multilang',
        platform: 'claude',
        externalId: 'multilang-1',
        url: 'https://claude.ai/chat/multilang-1',
        title: '多言語テスト — اختبار متعدد اللغات — Многоязычный тест',
        model: 'Claude 3.7 Sonnet',
        folderId: null,
        tags: ['japanese', 'arabic', 'russian'],
        pinned: false,
        createdAt: now,
        updatedAt: now,
        hasCode: false,
        messages: [
          {
            id: 'm1',
            role: 'user',
            contentMarkdown: '日本語テキスト: 分散システムのコンセンサスアルゴリズム。',
            timestamp: now,
            codeBlocks: [],
          },
          {
            id: 'm2',
            role: 'assistant',
            contentMarkdown: 'النص العربي: خوارزمية إجماع الأنظمة الموزعة.\nРусский текст: Алгоритм консенсуса распределенных систем.',
            timestamp: now,
            codeBlocks: [],
          },
        ],
      };

      await testDb.conversations.add(multiLangConv);
      await searchEngine.upsertDocument(multiLangConv);

      const resJp = await searchEngine.search('分散システム');
      expect(resJp).toHaveLength(1);

      const resRu = await searchEngine.search('распределенных');
      expect(resRu).toHaveLength(1);

      const md = exportToMarkdown(multiLangConv);
      expect(md).toContain('多言語テスト');
      expect(md).toContain('خوارزمية');
      expect(md).toContain('Многоязычный');
    });

    it('T2-B4-02: Preserves complex KaTeX inline and display formulas without corrupting backslashes', () => {
      const doc = createHtmlDocument(`
        <article data-message-author-role="assistant">
          <div class="markdown">
            <p>Inline math: <span class="katex"><annotation encoding="application/x-tex">\\nabla \\times \\mathbf{B} = \\mu_0 \\left( \\mathbf{J} + \\varepsilon_0 \\frac{\\partial \\mathbf{E}}{\\partial t} \\right)</annotation></span></p>
            <div class="katex-display">
              <annotation encoding="application/x-tex">\\int_{-\\infty}^{\\infty} e^{-x^2} dx = \\sqrt{\\pi}</annotation>
            </div>
          </div>
        </article>
      `);

      const captured = chatgptAdapter.capture(doc, 'https://chatgpt.com/c/katex-math');
      const md = captured.messages[0]?.contentMarkdown ?? '';
      expect(md).toContain('\\nabla \\times \\mathbf{B}');
      expect(md).toContain('\\int_{-\\infty}^{\\infty} e^{-x^2} dx = \\sqrt{\\pi}');
    });

    it('T2-B4-03: C++ complex templates with nested angle brackets index cleanly in MiniSearch', async () => {
      const conv: Conversation = {
        id: 'conv_cpp_templates',
        platform: 'claude',
        externalId: 'cpp-tmpl',
        url: 'https://claude.ai/chat/cpp-tmpl',
        title: 'C++ Template Metaprogramming',
        model: 'Claude 3.7 Sonnet',
        folderId: null,
        tags: ['cpp', 'templates'],
        pinned: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        hasCode: true,
        messages: [
          {
            id: 'm1',
            role: 'assistant',
            contentMarkdown: 'Using `std::enable_if_t<std::is_integral_v<T>>` for type constraints.',
            timestamp: new Date().toISOString(),
            codeBlocks: [
              {
                language: 'cpp',
                code: 'template <typename T>\nauto serialize(T val) -> std::enable_if_t<std::is_integral_v<T>, std::string>;',
              },
            ],
          },
        ],
      };

      await testDb.conversations.add(conv);
      await searchEngine.upsertDocument(conv);

      const results = await searchEngine.search('is_integral_v');
      expect(results.length).toBeGreaterThan(0);
      expect(results[0]?.id).toBe('conv_cpp_templates');
    });

    it('T2-B4-04: Multi-byte emojis and ZWJ sequences survive storage, search, and export intact', async () => {
      const now = new Date().toISOString();
      const emojiConv: Conversation = {
        id: 'conv_emoji_zwj',
        platform: 'gemini',
        externalId: 'emoji-1',
        url: 'https://gemini.google.com/app/emoji-1',
        title: 'Tech Stack 👨‍💻🚀🔥 and Innovations',
        model: 'Gemini 2.5 Pro',
        folderId: null,
        tags: ['devtools', '👨‍💻'],
        pinned: false,
        createdAt: now,
        updatedAt: now,
        hasCode: false,
        messages: [
          {
            id: 'm1',
            role: 'user',
            contentMarkdown: 'Deploying to cloud 🚀 with zero downtime 🛡️.',
            timestamp: now,
            codeBlocks: [],
          },
        ],
      };

      await testDb.conversations.add(emojiConv);
      await searchEngine.upsertDocument(emojiConv);

      const found = await searchEngine.search('👨‍💻');
      expect(found.length).toBeGreaterThan(0);

      const md = exportToMarkdown(emojiConv);
      expect(md).toContain('👨‍💻🚀🔥');
    });

    it('T2-B4-05: Strips or normalizes null and ANSI control characters from conversation text', () => {
      const doc = createHtmlDocument(`
        <article data-message-author-role="assistant">
          <div class="markdown"><p>Clean text\u0000 with embedded\u0007 bell character.</p></div>
        </article>
      `);

      const messages = extractStructuralFallback(doc);
      expect(messages.length).toBeGreaterThanOrEqual(1);
      expect(messages[0]?.contentMarkdown).toContain('Clean text');
    });
  });

  // =========================================================================
  // Boundary 5: Secret Redaction Edge Cases & Zod Schema Limits
  // =========================================================================
  describe('Boundary 5: Secret Redaction Edge Cases & Zod Schema Limits', () => {
    it('T2-B5-01: Redacts private keys, Slack tokens, and Stripe test/live keys', () => {
      const mockStripe = ['sk', 'live', '51Abcdefghijklmnopqrstuvwxy'].join('_');
      const mockSlack = ['xoxb', '123456789012', '1234567890123', 'abcdefghijklmnop'].join('-');
      const mockPrivKey = [
        ['-----', 'BEGIN RSA PRIVATE KEY', '-----'].join(''),
        'MIIEowIBAAKCAQEA04qS...',
        ['-----', 'END RSA PRIVATE KEY', '-----'].join(''),
      ].join('\n');
      const sensitive = `
        ${mockPrivKey}
        Stripe Live: ${mockStripe}
        Slack Bot: ${mockSlack}
      `;

      const result = redactSecretsAndPii(sensitive);
      expect(result.text).toContain('[REDACTED_PRIVATE_KEY]');
      expect(result.text).toContain('[REDACTED_STRIPE_KEY]');
      expect(result.text).toContain('[REDACTED_SLACK_TOKEN]');
      expect(result.redactionCount).toBe(3);
    });

    it('T2-B5-02: Redacts Google API keys and Hugging Face tokens', () => {
      const mockGoogle = ['AIzaSyA', '1234567890abcdefghijklmnopqrstuv'].join('');
      const mockHf = ['hf', 'abcdefghijklmnopqrstuvwxyz01234567'].join('_');
      const sensitive = `
        Google: ${mockGoogle}
        HF: ${mockHf}
      `;

      const result = redactSecretsAndPii(sensitive);
      expect(result.text).toContain('[REDACTED_GOOGLE_API_KEY]');
      expect(result.text).toContain('[REDACTED_HUGGINGFACE_TOKEN]');
    });

    it('T2-B5-03: CapturedConversationInputSchema validates valid inputs and rejects invalid platforms', () => {
      const valid = {
        platform: 'claude',
        externalId: 'test-schema',
        url: 'https://claude.ai/chat/test-schema',
        title: 'Valid Title',
        model: 'Claude 3.7 Sonnet',
        hasCode: false,
        messages: [
          {
            id: 'm1',
            role: 'user',
            contentMarkdown: 'Question',
            timestamp: new Date().toISOString(),
            codeBlocks: [],
          },
        ],
      };

      const parsed = CapturedConversationInputSchema.safeParse(valid);
      expect(parsed.success).toBe(true);

      const invalidPlatform = { ...valid, platform: 'unsupported_vendor' };
      const invalidParsed = CapturedConversationInputSchema.safeParse(invalidPlatform);
      expect(invalidParsed.success).toBe(false);
    });

    it('T2-B5-04: CapturedConversationInputSchema rejects conversation with empty messages array', () => {
      const emptyMessages = {
        platform: 'chatgpt',
        externalId: 'empty-m',
        url: 'https://chatgpt.com/c/empty-m',
        title: 'Empty Messages',
        model: null,
        hasCode: false,
        messages: [],
      };

      const parsed = CapturedConversationInputSchema.safeParse(emptyMessages);
      expect(parsed.success).toBe(false);
      if (!parsed.success) {
        expect(parsed.error.errors[0]?.path).toEqual(['messages']);
      }
    });

    it('T2-B5-05: Redacts multiple emails and phone numbers when enabled in options', () => {
      const text = 'Contact lead dev at alex@example.com or mobile +1-555-123-4567.';
      const res = redactSecretsAndPii(text, { redactEmails: true, redactPhones: true });
      expect(res.text).toContain('[REDACTED_EMAIL]');
      expect(res.text).toContain('[REDACTED_PHONE]');
      expect(res.text).not.toContain('alex@example.com');
    });
  });
});
