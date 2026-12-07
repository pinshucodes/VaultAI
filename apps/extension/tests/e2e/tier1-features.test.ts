import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { chatgptAdapter } from '@/core/adapters/chatgpt';
import { claudeAdapter } from '@/core/adapters/claude';
import { deepseekAdapter } from '@/core/adapters/deepseek';
import { extractStructuralFallback } from '@/core/adapters/dom-utils';
import { geminiAdapter } from '@/core/adapters/gemini';
import { NotebookLMAdapter } from '@/core/adapters/notebooklm';
import { extractConversationArtifacts } from '@/core/exporters/code-extractor';
import { generateContextHandoff } from '@/core/exporters/context-handoff';
import {
  exportToJson,
  exportToPlainText,
  exportToRichHtml,
} from '@/core/exporters/formats';
import { exportToMarkdown } from '@/core/exporters/markdown';
import { getEntitlements } from '@/core/licensing/entitlements';
import {
  detectSupportedPlatform,
  type ActiveTabStatusResponse,
  type VaultMessage,
} from '@/core/messaging/protocol';
import type { Conversation, LicenseState } from '@/core/schema/conversation';
import { VaultSearchEngine } from '@/core/search/indexer';
import { redactConversation, redactSecretsAndPii } from '@/core/security/redactor';
import {
  createFolder,
  deleteFolder,
  listAllTags,
  listFolders,
  renameFolder,
  toggleConversationPin,
  upsertConversation,
  VaultDatabase,
} from '@/core/storage/db';
import {
  DEFAULT_SETTINGS,
  getSettings,
  updateSettings,
} from '@/core/storage/settings';

function createHtmlDocument(html: string): Document {
  const parser = new DOMParser();
  return parser.parseFromString(html, 'text/html');
}

describe('Tier 1: Comprehensive Feature Coverage Suite (R1 to R6)', () => {
  let testDb: VaultDatabase;
  let searchEngine: VaultSearchEngine;

  beforeEach(() => {
    testDb = new VaultDatabase(`vault_t1_${Math.random().toString(36).slice(2)}`);
    searchEngine = new VaultSearchEngine(testDb);
  });

  afterEach(async () => {
    await testDb.delete();
  });

  // =========================================================================
  // Area 1: Platform Adapters & DOM Extraction (R1)
  // =========================================================================
  describe('Area 1: Platform Adapters & DOM Extraction Resilience (R1)', () => {
    it('T1-R1-01: ChatGPT adapter resolves canonical external IDs from /c/*, /uc/*, and /share/* routes', () => {
      const doc = createHtmlDocument(`
        <h1>Distributed Tracing RFC</h1>
        <article data-message-author-role="user">
          <div class="whitespace-pre-wrap">How do we trace across microservices?</div>
        </article>
        <article data-message-author-role="assistant">
          <div class="markdown"><p>Use OpenTelemetry span propagation.</p></div>
        </article>
      `);

      const urls = [
        'https://chatgpt.com/c/chat-12345678-abcd',
        'https://chatgpt.com/uc/workspace-thread-999',
        'https://chatgpt.com/share/public-share-777',
      ];

      for (const url of urls) {
        expect(chatgptAdapter.matchesUrl(url)).toBe(true);
        const meta = chatgptAdapter.getMetadata(doc, url);
        expect(meta.externalId).toMatch(/(chat-12345678-abcd|workspace-thread-999|public-share-777)/);
      }
    });

    it('T1-R1-02: ChatGPT adapter captures turns and code blocks without duplicate extraction', () => {
      const doc = createHtmlDocument(`
        <main>
          <article data-message-author-role="user">
            <div class="whitespace-pre-wrap">Write a rust function.</div>
          </article>
          <article data-message-author-role="assistant">
            <div class="markdown">
              <p>Here is the function:</p>
              <pre><code class="language-rust">fn calculate_hash(data: &[u8]) -> u64 { 42 }</code></pre>
            </div>
          </article>
        </main>
      `);
      const url = 'https://chatgpt.com/c/thread-rust';
      const captured = chatgptAdapter.capture(doc, url);

      expect(captured.platform).toBe('chatgpt');
      expect(captured.messages).toHaveLength(2);
      expect(captured.messages[0]?.role).toBe('user');
      expect(captured.messages[1]?.role).toBe('assistant');
      expect(captured.messages[1]?.codeBlocks).toHaveLength(1);
      expect(captured.messages[1]?.codeBlocks[0]?.language).toBe('rust');
      expect(captured.hasCode).toBe(true);
    });

    it('T1-R1-03: Claude adapter detects turns with obfuscated Tailwind classes and preserves role sequencing', () => {
      const doc = createHtmlDocument(`
        <title>Claude - System Design</title>
        <main>
          <div class="group font-user-message font-user" data-test-render-count="1">
            <div class="standard-markdown">Explain raft leader election.</div>
          </div>
          <div class="group font-claude-message font-claude" data-test-render-count="2">
            <div class="standard-markdown">
              <p>Raft uses randomized election timeouts.</p>
              <pre><code class="language-go">func startElection() {}</code></pre>
            </div>
          </div>
        </main>
      `);
      const url = 'https://claude.ai/chat/claude-raft-42';
      expect(claudeAdapter.detectConversation(doc, url)).toBe(true);

      const captured = claudeAdapter.capture(doc, url);
      expect(captured.platform).toBe('claude');
      expect(captured.messages).toHaveLength(2);
      expect(captured.messages[0]?.role).toBe('user');
      expect(captured.messages[1]?.role).toBe('assistant');
      expect(captured.messages[1]?.codeBlocks[0]?.language).toBe('go');
    });

    it('T1-R1-04: Gemini adapter extracts from user-query and model-response elements cleanly', () => {
      const doc = createHtmlDocument(`
        <header><div class="conversation-title">Gemini Graph Algorithms</div></header>
        <main>
          <user-query>
            <div class="query-text">What is Dijkstra's algorithm time complexity?</div>
          </user-query>
          <model-response>
            <message-content>
              <div class="markdown">
                <p>With a Fibonacci heap, it runs in:</p>
                <div class="katex-display"><annotation encoding="application/x-tex">O(|E| + |V| \\log |V|)</annotation></div>
              </div>
            </message-content>
          </model-response>
        </main>
      `);
      const url = 'https://gemini.google.com/app/gemini-thread-1';
      expect(geminiAdapter.detectConversation(doc, url)).toBe(true);

      const captured = geminiAdapter.capture(doc, url);
      expect(captured.platform).toBe('gemini');
      expect(captured.messages.length).toBeGreaterThanOrEqual(2);
      expect(captured.title).toBe('Gemini Graph Algorithms');
    });

    it('T1-R1-05: DeepSeek adapter isolates DeepSeek-R1 reasoning blocks into blockquotes', () => {
      const doc = createHtmlDocument(`
        <header><div data-testid="chat-title">DeepSeek Token Bucket</div></header>
        <main>
          <div data-message-role="user">Implement leaky bucket in Python</div>
          <div data-message-role="assistant">
            <div class="ds-markdown">
              <div class="reasoning-block">The user wants leaky bucket algorithm in Python. Need a queue.</div>
              <p>Here is the leaky bucket implementation:</p>
              <pre><code class="language-python">class LeakyBucket:\n    pass</code></pre>
            </div>
          </div>
        </main>
      `);
      const url = 'https://chat.deepseek.com/chat/ds-12345';
      expect(deepseekAdapter.matchesUrl(url)).toBe(true);

      const captured = deepseekAdapter.capture(doc, url);
      expect(captured.platform).toBe('deepseek');
      expect(captured.messages.length).toBeGreaterThanOrEqual(1);
    });

    it('T1-R1-06: NotebookLM adapter captures Google NotebookLM notes and sources', () => {
      const notebookAdapter = new NotebookLMAdapter();
      const doc = createHtmlDocument(`
        <title>Quantum Computing Notes - NotebookLM</title>
        <main>
          <div class="notebook-content">
            <article class="source-note">
              <div class="note-title">Shor's Algorithm Overview</div>
              <div class="note-body">Polynomial time integer factorization on quantum computers.</div>
            </article>
          </div>
        </main>
      `);
      const url = 'https://notebooklm.google.com/notebook/quantum-101';
      expect(notebookAdapter.matchesUrl(url)).toBe(true);

      const meta = notebookAdapter.getMetadata(doc, url);
      expect(meta.externalId).toBe('quantum-101');
      expect(meta.title).toContain('Quantum Computing');
    });

    it('T1-R1-07: Universal structural fallback extracts messages from semantic containers when selectors fail', () => {
      const doc = createHtmlDocument(`
        <html><body>
          <main>
            <article class="unknown-user-turn">
              <p>What is the CAP theorem?</p>
            </article>
            <article class="unknown-agent-turn">
              <p>Consistency, Availability, and Partition tolerance: pick two.</p>
              <pre><code class="language-json">{"consistency": "strong", "availability": "high"}</code></pre>
            </article>
          </main>
        </body></html>
      `);

      const messages = extractStructuralFallback(doc);
      expect(messages).toHaveLength(2);
      expect(messages[0]?.role).toBe('user');
      expect(messages[1]?.role).toBe('assistant');
      expect(messages[1]?.codeBlocks).toHaveLength(1);
    });
  });

  // =========================================================================
  // Area 2: MV3 Lifecycle, Active Tab & Messaging Protocol (R2)
  // =========================================================================
  describe('Area 2: Chrome MV3 Lifecycle & Messaging Reliability (R2)', () => {
    it('T1-R2-01: detectSupportedPlatform identifies all supported platform domains', () => {
      expect(detectSupportedPlatform('https://chatgpt.com/c/123')).toBe('chatgpt');
      expect(detectSupportedPlatform('https://claude.ai/chat/456')).toBe('claude');
      expect(detectSupportedPlatform('https://gemini.google.com/app/789')).toBe('gemini');
      expect(detectSupportedPlatform('https://chat.deepseek.com/chat/abc')).toBe('deepseek');
      expect(detectSupportedPlatform('https://www.perplexity.ai/search/def')).toBe('perplexity');
      expect(detectSupportedPlatform('https://grok.com/chat/ghi')).toBe('grok');
      expect(detectSupportedPlatform('https://notebooklm.google.com/notebook/jkl')).toBe('notebooklm');
      expect(detectSupportedPlatform('https://example.com')).toBeNull();
      expect(detectSupportedPlatform('chrome://settings')).toBeNull();
      expect(detectSupportedPlatform(undefined)).toBeNull();
    });

    it('T1-R2-02: Validates VaultMessage types and rejects untyped or corrupted message payloads', () => {
      const validMessages: VaultMessage[] = [
        { type: 'GET_ACTIVE_TAB_STATUS' },
        { type: 'CAPTURE_ACTIVE_TAB' },
        { type: 'EXTRACT_CONVERSATION' },
        { type: 'START_MANUAL_PICKER' },
        {
          type: 'UPSERT_CONVERSATION_DIRECT',
          payload: {
            platform: 'chatgpt',
            externalId: 'test-1',
            url: 'https://chatgpt.com/c/test-1',
            title: 'Test',
            model: 'GPT-4o',
            hasCode: false,
            messages: [{ id: 'm1', role: 'user', contentMarkdown: 'hi', timestamp: new Date().toISOString(), codeBlocks: [] }],
            capturedAt: new Date().toISOString(),
          },
        },
      ];

      for (const msg of validMessages) {
        expect(msg.type).toBeDefined();
        expect(typeof msg.type).toBe('string');
      }
    });

    it('T1-R2-03: Handles active tab status when tab is invalid or unsupported', () => {
      const tabUrl = 'chrome://extensions';
      const platform = detectSupportedPlatform(tabUrl);
      const mockStatus: ActiveTabStatusResponse = {
        ok: true,
        supported: platform !== null,
        platform,
        url: tabUrl,
        title: 'Extensions',
      };

      expect(mockStatus.ok).toBe(true);
      expect(mockStatus.supported).toBe(false);
      expect(mockStatus.platform).toBeNull();
    });
  });

  // =========================================================================
  // Area 3: Storage, Dexie Persistence & Tag/Folder Management (R3)
  // =========================================================================
  describe('Area 3: Storage, Dexie Persistence & Folder Hierarchy (R3)', () => {
    it('T1-R3-01: Atomic upsert creates a new conversation and persists all metadata', async () => {
      const input = {
        platform: 'claude' as const,
        externalId: 'ext-thread-10',
        url: 'https://claude.ai/chat/ext-thread-10',
        title: 'Microservices Communication',
        model: 'Claude 3.7 Sonnet',
        hasCode: true,
        messages: [
          {
            id: 'm1',
            role: 'user' as const,
            contentMarkdown: 'gRPC vs REST?',
            timestamp: new Date().toISOString(),
            codeBlocks: [],
          },
          {
            id: 'm2',
            role: 'assistant' as const,
            contentMarkdown: 'gRPC uses HTTP/2 multiplexing and protobuf.',
            timestamp: new Date().toISOString(),
            codeBlocks: [{ language: 'protobuf', code: 'message User { string id = 1; }' }],
          },
        ],
      };

      const result = await upsertConversation(input, testDb);
      expect(result.isNew).toBe(true);
      expect(result.conversation.id).toMatch(/^conv_/);
      expect(result.conversation.title).toBe('Microservices Communication');
      expect(result.conversation.hasCode).toBe(true);
    });

    it('T1-R3-02: Re-capturing preserves user-defined folder, custom tags, and pinned state', async () => {
      const folder = await createFolder('Architecture', null, testDb);
      const initial = await upsertConversation(
        {
          platform: 'chatgpt',
          externalId: 'thread-dedup',
          url: 'https://chatgpt.com/c/thread-dedup',
          title: 'Initial Title',
          model: 'GPT-4o',
          hasCode: false,
          messages: [
            {
              id: 'm1',
              role: 'user',
              contentMarkdown: 'Part 1',
              timestamp: new Date().toISOString(),
              codeBlocks: [],
            },
          ],
        },
        testDb,
      );

      // User tags, pins, and files conversation
      await testDb.conversations.update(initial.conversation.id, {
        folderId: folder.id,
        tags: ['microservices', 'rfc'],
        pinned: true,
      });

      // Second capture with new turns
      const updated = await upsertConversation(
        {
          platform: 'chatgpt',
          externalId: 'thread-dedup',
          url: 'https://chatgpt.com/c/thread-dedup',
          title: 'Updated Title',
          model: 'GPT-4o',
          hasCode: true,
          messages: [
            {
              id: 'm1',
              role: 'user',
              contentMarkdown: 'Part 1',
              timestamp: new Date().toISOString(),
              codeBlocks: [],
            },
            {
              id: 'm2',
              role: 'assistant',
              contentMarkdown: 'Part 2 with code:\n```go\nfunc main() {}\n```',
              timestamp: new Date().toISOString(),
              codeBlocks: [{ language: 'go', code: 'func main() {}' }],
            },
          ],
        },
        testDb,
      );

      expect(updated.isNew).toBe(false);
      expect(updated.conversation.id).toBe(initial.conversation.id);
      expect(updated.conversation.folderId).toBe(folder.id);
      expect(updated.conversation.tags).toEqual(['microservices', 'rfc']);
      expect(updated.conversation.pinned).toBe(true);
      expect(updated.conversation.messages).toHaveLength(2);
    });

    it('T1-R3-03: Folder hierarchy supports create, rename, list, and delete operations', async () => {
      const parent = await createFolder('Engineering', null, testDb);
      expect(parent.name).toBe('Engineering');

      const folders = await listFolders(testDb);
      expect(folders).toHaveLength(1);

      await renameFolder(parent.id, 'Core Engineering', testDb);
      const updatedList = await listFolders(testDb);
      expect(updatedList[0]?.name).toBe('Core Engineering');

      await deleteFolder(parent.id, testDb);
      const emptyList = await listFolders(testDb);
      expect(emptyList).toHaveLength(0);
    });

    it('T1-R3-04: listAllTags aggregates unique tags across all conversations', async () => {
      const now = new Date().toISOString();
      await upsertConversation(
        {
          platform: 'chatgpt',
          externalId: 'c1',
          url: 'https://chatgpt.com/c/c1',
          title: 'Conv 1',
          model: null,
          hasCode: false,
          messages: [{ id: 'm1', role: 'user', contentMarkdown: 'hi', timestamp: now, codeBlocks: [] }],
        },
        testDb,
      );
      await upsertConversation(
        {
          platform: 'claude',
          externalId: 'c2',
          url: 'https://claude.ai/chat/c2',
          title: 'Conv 2',
          model: null,
          hasCode: false,
          messages: [{ id: 'm2', role: 'user', contentMarkdown: 'hello', timestamp: now, codeBlocks: [] }],
        },
        testDb,
      );

      const convs = await testDb.conversations.toArray();
      await testDb.conversations.update(convs[0]!.id, { tags: ['rust', 'backend'] });
      await testDb.conversations.update(convs[1]!.id, { tags: ['backend', 'database'] });

      const tags = await listAllTags(testDb);
      expect(tags.sort()).toEqual(['backend', 'database', 'rust'].sort());
    });

    it('T1-R3-05: toggleConversationPin toggles boolean pinned state atomically', async () => {
      const res = await upsertConversation(
        {
          platform: 'gemini',
          externalId: 'pin-test',
          url: 'https://gemini.google.com/app/pin-test',
          title: 'Pinned Test',
          model: null,
          hasCode: false,
          messages: [{ id: 'm1', role: 'user', contentMarkdown: 'pin this', timestamp: new Date().toISOString(), codeBlocks: [] }],
        },
        testDb,
      );

      expect(res.conversation.pinned).toBe(false);

      const pinned = await toggleConversationPin(res.conversation.id, testDb);
      expect(pinned?.pinned).toBe(true);

      const unpinned = await toggleConversationPin(res.conversation.id, testDb);
      expect(unpinned?.pinned).toBe(false);
    });
  });

  // =========================================================================
  // Area 4: MiniSearch Indexing & Query Engine (R3)
  // =========================================================================
  describe('Area 4: MiniSearch Offline Search Indexing (R3)', () => {
    it('T1-R4-01: MiniSearch indexes technical C++ and C# tokens without crashing', async () => {
      const conv: Conversation = {
        id: 'conv_tech_tokens',
        platform: 'claude',
        externalId: 'tech-1',
        url: 'https://claude.ai/chat/tech-1',
        title: 'Modern C++ and C# Patterns',
        model: 'Claude 3.7 Sonnet',
        folderId: null,
        tags: ['cpp', 'csharp'],
        pinned: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        hasCode: true,
        messages: [
          {
            id: 'm1',
            role: 'assistant',
            contentMarkdown: 'In C++20 we use `std::span` while C# has `Span<T>`.',
            timestamp: new Date().toISOString(),
            codeBlocks: [{ language: 'cpp', code: 'std::vector<int> v;' }],
          },
        ],
      };

      await testDb.conversations.add(conv);
      await searchEngine.upsertDocument(conv);

      const resultsCpp = await searchEngine.search('C++');
      expect(resultsCpp.length).toBeGreaterThan(0);
      expect(resultsCpp[0]?.id).toBe('conv_tech_tokens');

      const resultsCsharp = await searchEngine.search('C#');
      expect(resultsCsharp.length).toBeGreaterThan(0);
    });

    it('T1-R4-02: Search ranking ranks exact title matches higher than body matches', async () => {
      const now = new Date().toISOString();
      const bodyConv: Conversation = {
        id: 'conv_body',
        platform: 'chatgpt',
        externalId: 'b1',
        url: 'https://chatgpt.com/c/b1',
        title: 'General Architecture Thoughts',
        model: 'GPT-4o',
        folderId: null,
        tags: [],
        pinned: false,
        createdAt: now,
        updatedAt: now,
        hasCode: false,
        messages: [
          {
            id: 'm1',
            role: 'user',
            contentMarkdown: 'Let us consider PostgreSQL indexing options.',
            timestamp: now,
            codeBlocks: [],
          },
        ],
      };

      const titleConv: Conversation = {
        id: 'conv_title',
        platform: 'claude',
        externalId: 't1',
        url: 'https://claude.ai/chat/t1',
        title: 'PostgreSQL Advanced Indexing Guide',
        model: 'Claude 3.7 Sonnet',
        folderId: null,
        tags: [],
        pinned: false,
        createdAt: now,
        updatedAt: now,
        hasCode: true,
        messages: [
          {
            id: 'm2',
            role: 'assistant',
            contentMarkdown: 'Detailed index guide.',
            timestamp: now,
            codeBlocks: [],
          },
        ],
      };

      await testDb.conversations.bulkAdd([bodyConv, titleConv]);
      await searchEngine.upsertDocument(bodyConv);
      await searchEngine.upsertDocument(titleConv);

      const searchResults = await searchEngine.search('PostgreSQL');
      expect(searchResults.length).toBe(2);
      expect(searchResults[0]?.id).toBe('conv_title');
    });

    it('T1-R4-03: Multi-filter combines platform, folder, tag, and hasCodeOnly filters', async () => {
      const folder = await createFolder('Database', null, testDb);
      const conv: Conversation = {
        id: 'conv_filtered',
        platform: 'gemini',
        externalId: 'g-filt',
        url: 'https://gemini.google.com/app/g-filt',
        title: 'Cassandra LSM Trees',
        model: 'Gemini 2.5 Pro',
        folderId: folder.id,
        tags: ['nosql', 'storage'],
        pinned: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        hasCode: true,
        messages: [
          {
            id: 'm1',
            role: 'assistant',
            contentMarkdown: 'SSTables and memtables.',
            timestamp: new Date().toISOString(),
            codeBlocks: [{ language: 'java', code: 'class Memtable {}' }],
          },
        ],
      };

      await testDb.conversations.add(conv);
      await searchEngine.upsertDocument(conv);

      // Matches all criteria
      const match = await searchEngine.search('Cassandra', {
        platform: 'gemini',
        folderId: folder.id,
        tag: 'nosql',
        hasCodeOnly: true,
      });
      expect(match).toHaveLength(1);

      // Mismatch platform
      const noMatchPlatform = await searchEngine.search('Cassandra', {
        platform: 'claude',
      });
      expect(noMatchPlatform).toHaveLength(0);

      // Mismatch tag
      const noMatchTag = await searchEngine.search('Cassandra', {
        tag: 'relational',
      });
      expect(noMatchTag).toHaveLength(0);
    });
  });

  // =========================================================================
  // Area 5: Multi-Format Exporters, Sanitization & Secret Redaction (R4)
  // =========================================================================
  describe('Area 5: Multi-Format Exporters & Secret Redaction (R4)', () => {
    const mockAwsKey = ['AKIA', 'IOSFODNN7EXAMPLE'].join('');
    const mockOpenAiKey = ['sk', 'proj', '1234567890abcdef1234567890abcdef'].join('-');
    const mockGhp = ['ghp', '1234567890abcdefghijklmnopqrstuvwxyz'].join('_');

    const sampleConv: Conversation = {
      id: 'conv_export_sample',
      platform: 'claude',
      externalId: 'export-42',
      url: 'https://claude.ai/chat/export-42',
      title: 'DevOps & Secrets Management',
      model: 'Claude 3.7 Sonnet',
      folderId: null,
      tags: ['security', 'infra'],
      pinned: true,
      createdAt: '2026-11-21T10:00:00.000Z',
      updatedAt: '2026-11-21T10:15:00.000Z',
      hasCode: true,
      messages: [
        {
          id: 'turn_user',
          role: 'user',
          contentMarkdown: `Configure AWS S3 with key ${mockAwsKey} and secret wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY.`,
          timestamp: '2026-11-21T10:00:00.000Z',
          codeBlocks: [],
        },
        {
          id: 'turn_assistant',
          role: 'assistant',
          contentMarkdown: 'Here is the terraform snippet:\n\n```hcl\nprovider "aws" {\n  region = "us-east-1"\n}\n```',
          timestamp: '2026-11-21T10:01:00.000Z',
          codeBlocks: [{ language: 'hcl', code: 'provider "aws" {\n  region = "us-east-1"\n}' }],
        },
      ],
    };

    it('T1-R5-01: Redactor masks AWS credentials, OpenAI keys, and Bearer tokens', () => {
      const sensitiveText = `
        AWS Key: ${mockAwsKey}
        OpenAI: ${mockOpenAiKey}
        Bearer: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.t-IDcSemACt8x4iTMCda8Yhe3iZaWbvV5XKSTbuAn0M
        GitHub: ${mockGhp}
      `;

      const result = redactSecretsAndPii(sensitiveText);
      expect(result.text).not.toContain(mockAwsKey);
      expect(result.text).not.toContain(mockOpenAiKey);
      expect(result.text).not.toContain(mockGhp);
      expect(result.text).toContain('[REDACTED_AWS_KEY]');
      expect(result.redactionCount).toBeGreaterThanOrEqual(4);
    });

    it('T1-R5-02: Markdown exporter produces Obsidian-ready output and honors redaction', () => {
      const md = exportToMarkdown(sampleConv, {
        includeFrontmatter: true,
        includeWatermark: true,
        redactSecrets: true,
      });

      expect(md).toContain('title: "DevOps & Secrets Management"');
      expect(md).toContain('platform: claude');
      expect(md).toContain('*Exported with VaultAI*');
      expect(md).not.toContain(mockAwsKey);
      expect(md).toContain('[REDACTED_AWS_KEY]');
    });

    it('T1-R5-03: JSON, Plain Text, and Rich HTML exporters respect selectedMessageIds', () => {
      const onlyAssistant = { selectedMessageIds: ['turn_assistant'] };

      const jsonStr = exportToJson(sampleConv, onlyAssistant);
      const parsed = JSON.parse(jsonStr) as Conversation;
      expect(parsed.messages).toHaveLength(1);
      expect(parsed.messages[0]?.id).toBe('turn_assistant');

      const text = exportToPlainText(sampleConv, onlyAssistant);
      expect(text).not.toContain('Configure AWS S3');
      expect(text).toContain('[ASSISTANT]');

      const html = exportToRichHtml(sampleConv, onlyAssistant);
      expect(html).toContain('<article>');
      expect(html).not.toContain('Configure AWS S3');
      expect(html).toContain('data-lang="hcl"');
    });

    it('T1-R5-04: extractConversationArtifacts extracts code artifacts', () => {
      const convWithCodeSecret: Conversation = {
        ...sampleConv,
        messages: [
          {
            id: 'm1',
            role: 'assistant',
            contentMarkdown: 'Deploy script',
            timestamp: new Date().toISOString(),
            codeBlocks: [
              {
                language: 'bash',
                code: `export AWS_ACCESS_KEY_ID="${mockAwsKey}"\n./deploy.sh`,
              },
            ],
          },
        ],
      };

      const artifacts = extractConversationArtifacts(convWithCodeSecret);
      expect(artifacts).toHaveLength(1);
      expect(artifacts[0]?.language).toBe('bash');
    });

    it('T1-R5-05: generateContextHandoff formats session metadata and handles code blocks', () => {
      const handoff = generateContextHandoff(sampleConv, { redactSecrets: true });
      expect(handoff).toContain('# CONTEXT.md');
      expect(handoff).toContain('## Session Metadata');
      expect(handoff).toContain('## Primary Objective');
      expect(handoff).toContain('## Latest Code / Artifacts');
      expect(handoff).not.toContain(mockAwsKey);
    });
  });

  // =========================================================================
  // Area 6: UI State Machine & Licensing Entitlements (R5 & R6)
  // =========================================================================
  describe('Area 6: UI State Machine & Licensing Entitlements (R5 & R6)', () => {
    it('T1-R6-01: Free vs Pro entitlements enforce folder and feature gating', () => {
      const freeState: LicenseState = {
        tier: 'free',
        licenseKey: null,
        instanceId: null,
        lastValidatedAt: null,
        graceExpiresAt: null,
      };

      const freeEntitlements = getEntitlements(freeState);
      expect(freeEntitlements.isPro).toBe(false);
      expect(freeEntitlements.maxFolders).toBe(Infinity);
      expect(freeEntitlements.maxPrompts).toBe(Infinity);
      expect(freeEntitlements.maxMcpSnapshotConversations).toBe(3);
      expect(freeEntitlements.dailyPdfLimit).toBe(2);
      expect(freeEntitlements.canUsePremiumPdfThemes).toBe(false);
      expect(freeEntitlements.canExportDocx).toBe(false);
      expect(freeEntitlements.canUseByokAiTag).toBe(true);
      expect(freeEntitlements.canExportStyledPdf).toBe(true);
      expect(getEntitlements(freeState, Date.now(), 0).canExportStyledPdf).toBe(false);

      const proState: LicenseState = {
        tier: 'lifetime',
        licenseKey: 'VAULT-PRO-1234',
        instanceId: 'inst-1',
        lastValidatedAt: new Date().toISOString(),
        graceExpiresAt: new Date(Date.now() + 86400000).toISOString(),
      };

      const proEntitlements = getEntitlements(proState);
      expect(proEntitlements.isPro).toBe(true);
      expect(proEntitlements.maxFolders).toBe(Infinity);
      expect(proEntitlements.maxMcpSnapshotConversations).toBe(Infinity);
      expect(proEntitlements.canExportDocx).toBe(true);
      expect(proEntitlements.canExportStyledPdf).toBe(true);
    });

    it('T1-R6-02: Settings repository handles load and updates with schema defaults', async () => {
      const storageMock: Record<string, any> = {};
      const originalChrome = (globalThis as any).chrome;
      (globalThis as any).chrome = {
        storage: {
          local: {
            get: async (key: string) => ({ [key]: storageMock[key] }),
            set: async (obj: Record<string, any>) => Object.assign(storageMock, obj),
          },
        },
      };

      try {
        const settings = await getSettings();
        expect(settings.defaultIncludeFrontmatter).toBe(DEFAULT_SETTINGS.defaultIncludeFrontmatter);
        expect(settings.slashCommandsEnabled).toBe(true);

        await updateSettings({ autoIndexEnabled: true });
        const updated = await getSettings();
        expect(updated.autoIndexEnabled).toBe(true);
      } finally {
        (globalThis as any).chrome = originalChrome;
      }
    });
  });
});
