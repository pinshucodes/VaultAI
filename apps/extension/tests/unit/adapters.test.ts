import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { chatgptAdapter } from '@/core/adapters/chatgpt';
import { claudeAdapter } from '@/core/adapters/claude';
import { deepseekAdapter } from '@/core/adapters/deepseek';
import {
  deduplicateTurnContainers,
  detectCodeLanguage,
  extractCodeBlocks,
  extractStructuralFallback,
  findScrollableChatContainer,
} from '@/core/adapters/dom-utils';
import { geminiAdapter } from '@/core/adapters/gemini';
import { grokAdapter } from '@/core/adapters/grok';
import { notebooklmAdapter } from '@/core/adapters/notebooklm';
import { perplexityAdapter } from '@/core/adapters/perplexity';
import { DEFAULT_SELECTOR_MAP, mergeRemoteSelectorMap } from '@/core/adapters/selectors';
import { extractManualExternalId } from '@/core/content/manual-picker';
import { htmlElementToMarkdown } from '@/core/normalizer/markdown';
import { RemoteSelectorResponseSchema } from '@/core/security/sanitize';

function loadFixtureDocument(filename: string): Document {
  const html = fs.readFileSync(
    path.resolve(__dirname, '../fixtures', filename),
    'utf-8',
  );
  const parser = new DOMParser();
  return parser.parseFromString(html, 'text/html');
}

function parseHtml(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html');
}

describe('All 4 Launch Platform Adapters (W1-05 & W2-01)', () => {
  it('extracts metadata, turns, code blocks, KaTeX math, and GFM tables from ChatGPT fixture', () => {
    const doc = loadFixtureDocument('chatgpt-sample.html');
    const url = 'https://chatgpt.com/c/6740a9e2-1111-4000-8000-123456789abc';

    expect(chatgptAdapter.detectConversation(doc, url)).toBe(true);

    const captured = chatgptAdapter.capture(doc, url);
    expect(captured.platform).toBe('chatgpt');
    expect(captured.externalId).toBe('6740a9e2-1111-4000-8000-123456789abc');
    expect(captured.title).toBe('PostgreSQL Indexing Strategy');
    expect(captured.model).toBe('GPT-4o');
    expect(captured.hasCode).toBe(true);
    expect(captured.messages).toHaveLength(2);

    const assistantMsg = captured.messages[1];
    expect(assistantMsg?.role).toBe('assistant');
    expect(assistantMsg?.codeBlocks).toEqual([
      {
        language: 'sql',
        code: 'CREATE UNIQUE INDEX idx_links_short_code ON links(short_code);',
      },
    ]);
    expect(assistantMsg?.contentMarkdown).toContain('$O(\\log n)$');
    expect(assistantMsg?.contentMarkdown).toContain('| Index Type | Best For |');
  });

  it('extracts metadata, turns, and TypeScript code blocks from Claude fixture', () => {
    const doc = loadFixtureDocument('claude-sample.html');
    const url = 'https://claude.ai/chat/9f8e7d6c-1234-5678-90ab-cdef12345678';

    expect(claudeAdapter.detectConversation(doc, url)).toBe(true);

    const captured = claudeAdapter.capture(doc, url);
    expect(captured.platform).toBe('claude');
    expect(captured.externalId).toBe('9f8e7d6c-1234-5678-90ab-cdef12345678');
    expect(captured.title).toBe('WXT Side Panel Architecture');
    expect(captured.model).toBe('Claude 3.7 Sonnet');
    expect(captured.hasCode).toBe(true);
    expect(captured.messages).toHaveLength(2);
    expect(captured.messages[1]?.codeBlocks[0]?.language).toBe('typescript');
  });

  it('extracts turns, code fences, and display math from Gemini fixture', () => {
    const doc = loadFixtureDocument('gemini-sample.html');
    const url = 'https://gemini.google.com/app/abc123def456';

    expect(geminiAdapter.detectConversation(doc, url)).toBe(true);

    const captured = geminiAdapter.capture(doc, url);
    expect(captured.platform).toBe('gemini');
    expect(captured.externalId).toBe('abc123def456');
    expect(captured.title).toBe('IndexedDB Performance Tuning');
    expect(captured.model).toBe('Gemini 2.5 Pro');
    expect(captured.messages).toHaveLength(2);
    expect(captured.messages[1]?.codeBlocks[0]?.language).toBe('typescript');
    expect(captured.messages[1]?.contentMarkdown).toContain('T(n) = O(\\log n)');
  });

  it('extracts DeepSeek reasoning blocks alongside final answer and Lua code', () => {
    const doc = loadFixtureDocument('deepseek-sample.html');
    const url = 'https://chat.deepseek.com/a/chat/s/ds-987654';

    expect(deepseekAdapter.detectConversation(doc, url)).toBe(true);

    const captured = deepseekAdapter.capture(doc, url);
    expect(captured.platform).toBe('deepseek');
    expect(captured.externalId).toBe('ds-987654');
    expect(captured.title).toBe('Rate Limiter Token Bucket');
    expect(captured.model).toBe('DeepSeek-R1');
    expect(captured.messages).toHaveLength(2);

    const assistantMsg = captured.messages[1];
    expect(assistantMsg?.contentMarkdown).toContain('> **Reasoning**');
    expect(assistantMsg?.contentMarkdown).toContain('atomic refill + consume');
    expect(assistantMsg?.codeBlocks[0]?.language).toBe('lua');
  });
});

describe('Milestone 1 Hardened Resilience & Edge-Cases (Features 1–12)', () => {
  it('Feature 1 & 2: extracts canonical ID from ChatGPT /share/* route and deduplicates nested role containers', () => {
    const doc = loadFixtureDocument('chatgpt-share-sample.html');
    const url = 'https://chatgpt.com/share/6740a9e2-1111-4000-8000-123456789abc';

    expect(chatgptAdapter.detectConversation(doc, url)).toBe(true);
    const captured = chatgptAdapter.capture(doc, url);

    expect(captured.platform).toBe('chatgpt');
    expect(captured.externalId).toBe('6740a9e2-1111-4000-8000-123456789abc');
    expect(captured.title).toBe('Shared Architectural Blueprint');
    // Ensure nested li[data-message-role] and div[data-message-author-role] are deduplicated to exactly 2 turns
    expect(captured.messages).toHaveLength(2);
    expect(captured.messages[0]?.role).toBe('user');
    expect(captured.messages[1]?.role).toBe('assistant');
    expect(captured.messages[1]?.contentMarkdown).toContain('$O(1)$');
    expect(captured.messages[1]?.contentMarkdown).toContain('| Component | Role |');
  });

  it('Feature 3: strips copy buttons and UI chrome from code blocks during extraction', () => {
    const doc = loadFixtureDocument('chatgpt-share-sample.html');
    const preEl = doc.querySelector('pre');
    expect(preEl).not.toBeNull();

    const blocks = extractCodeBlocks(preEl!);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]?.code).not.toContain('Copy code');
    expect(blocks[0]?.code).toContain('export class EventStreamer');
    expect(blocks[0]?.language).toBe('typescript');
  });

  it('Feature 4, 5, 6: extracts Claude turns with obfuscated classes, missing [data-is-streaming], and maintains role parity', () => {
    const doc = loadFixtureDocument('claude-obfuscated-sample.html');
    const url = 'https://claude.ai/chat/cl-distributed-999';

    expect(claudeAdapter.detectConversation(doc, url)).toBe(true);
    const captured = claudeAdapter.capture(doc, url);

    expect(captured.platform).toBe('claude');
    expect(captured.externalId).toBe('cl-distributed-999');
    expect(captured.title).toBe('Distributed Consensus Invariants');
    expect(captured.messages).toHaveLength(2);
    expect(captured.messages[0]?.role).toBe('user');
    expect(captured.messages[0]?.contentMarkdown).toContain('difference between Raft log compaction and snapshotting');
    expect(captured.messages[1]?.role).toBe('assistant');
    expect(captured.messages[1]?.contentMarkdown).toContain('Log compaction discards committed prefix entries');
    expect(captured.messages[1]?.codeBlocks[0]?.language).toBe('rust');
    expect(captured.messages[1]?.codeBlocks[0]?.code).toContain('pub struct SnapshotMetadata');
  });

  it('Feature 7: extracts Gemini turns using .query-text, message-content, and .response-content fallbacks', () => {
    const doc = loadFixtureDocument('gemini-fallback-sample.html');
    const url = 'https://gemini.google.com/app/gem-quantum-789';

    expect(geminiAdapter.detectConversation(doc, url)).toBe(true);
    const captured = geminiAdapter.capture(doc, url);

    expect(captured.platform).toBe('gemini');
    expect(captured.externalId).toBe('gem-quantum-789');
    expect(captured.title).toBe('Quantum Circuit Synthesis');
    expect(captured.messages).toHaveLength(2);
    expect(captured.messages[0]?.role).toBe('user');
    expect(captured.messages[0]?.contentMarkdown).toContain('Toffoli gate');
    expect(captured.messages[1]?.role).toBe('assistant');
    expect(captured.messages[1]?.contentMarkdown).toContain('Decomposing the Toffoli gate');
    expect(captured.messages[1]?.codeBlocks[0]?.language).toBe('python');
  });

  it('Feature 8 & 9: captures DeepSeek div[class*="reasoning"] blockquote without shadowing response body, and matches direct /chat/<id>', () => {
    const doc = loadFixtureDocument('deepseek-reasoning-sample.html');
    const url = 'https://chat.deepseek.com/chat/ds-direct-route-123';

    expect(deepseekAdapter.detectConversation(doc, url)).toBe(true);
    const captured = deepseekAdapter.capture(doc, url);

    expect(captured.platform).toBe('deepseek');
    expect(captured.externalId).toBe('ds-direct-route-123');
    expect(captured.title).toBe('Lockless Ring Buffer');
    expect(captured.messages).toHaveLength(2);

    const assistantMsg = captured.messages[1];
    expect(assistantMsg?.role).toBe('assistant');
    // Reasoning blockquote format
    expect(assistantMsg?.contentMarkdown).toContain('> **Reasoning**');
    expect(assistantMsg?.contentMarkdown).toContain('> Analyze memory ordering');
    // Response body must NOT be shadowed by the reasoning container's nested .ds-markdown
    expect(assistantMsg?.contentMarkdown).toContain('Here is the Final answer solution using atomic head and tail pointers:');
    expect(assistantMsg?.codeBlocks[0]?.language).toBe('c');
    expect(assistantMsg?.codeBlocks[0]?.code).toContain('spsc_queue_t');
  });

  it('Feature 10: extracts NotebookLM conversations with metadata, turns, and code blocks', () => {
    const doc = loadFixtureDocument('notebooklm-sample.html');
    const url = 'https://notebooklm.google.com/notebook/nb-research-456';

    expect(notebooklmAdapter.detectConversation(doc, url)).toBe(true);
    const captured = notebooklmAdapter.capture(doc, url);

    expect(captured.platform).toBe('notebooklm');
    expect(captured.externalId).toBe('nb-research-456');
    expect(captured.title).toBe('Q3 Research Notes');
    expect(captured.model).toBe('Gemini (NotebookLM)');
    expect(captured.messages).toHaveLength(2);
    expect(captured.messages[0]?.role).toBe('user');
    expect(captured.messages[0]?.contentMarkdown).toContain('key findings from the uploaded Q3 distributed systems paper');
    expect(captured.messages[1]?.role).toBe('assistant');
    expect(captured.messages[1]?.contentMarkdown).toContain('Raft consensus latency reduces by 40%');
    expect(captured.messages[1]?.codeBlocks[0]?.language).toBe('go');
    expect(captured.messages[1]?.codeBlocks[0]?.code).toContain('func (r *Raft) ProposeLeaseRenewal() error');
  });

  it('Feature 11: extracts turns from unbranded HTML using extractStructuralFallback', () => {
    const doc = loadFixtureDocument('structural-fallback-sample.html');
    const messages = extractStructuralFallback(doc);

    expect(messages.length).toBeGreaterThanOrEqual(2);
    expect(messages[0]?.role).toBe('user');
    expect(messages[0]?.contentMarkdown).toContain('cooperative and preemptive multitasking');
    expect(messages[1]?.role).toBe('assistant');
    expect(messages[1]?.contentMarkdown).toContain('threads yield control voluntarily');
    expect(messages[1]?.codeBlocks[0]?.language).toBe('c');
    expect(messages[1]?.codeBlocks[0]?.code).toContain('void schedule(void)');
  });
});

describe('Adversarial Hardening: Quoted Roles & DeepSeek Multi-Block (Iteration 2)', () => {
  it('ChatGPT: preserves assistant role when assistant turn quotes user query via blockquote', () => {
    const html = `
      <main>
        <div data-testid="chat-title">ChatGPT Role Hardening</div>
        <article data-message-author-role="user" data-message-id="msg-1">
          <div class="whitespace-pre-wrap">Explain quantum entanglement in simple terms.</div>
        </article>
        <article data-message-author-role="assistant" data-message-id="msg-2">
          <div class="markdown">
            <blockquote data-message-author-role="user">
              <p>Explain quantum entanglement in simple terms.</p>
            </blockquote>
            <p>Quantum entanglement occurs when two particles become interconnected.</p>
            <pre><code class="language-python">print("entangled")</code></pre>
          </div>
        </article>
      </main>
    `;
    const doc = parseHtml(html);
    const captured = chatgptAdapter.capture(doc, 'https://chatgpt.com/c/chatgpt-quoted-test');

    expect(captured.messages).toHaveLength(2);
    expect(captured.messages[0]?.role).toBe('user');
    expect(captured.messages[0]?.contentMarkdown).toContain('Explain quantum entanglement');
    expect(captured.messages[1]?.role).toBe('assistant');
    expect(captured.messages[1]?.contentMarkdown).toContain('Quantum entanglement occurs');
    expect(captured.messages[1]?.codeBlocks).toHaveLength(1);
    expect(captured.messages[1]?.codeBlocks[0]?.language).toBe('python');
  });

  it('Claude: preserves assistant role when assistant turn contains quoted user text matching font-user-message', () => {
    const html = `
      <div>
        <div data-testid="chat-title">Claude Quoted Message</div>
        <div class="font-user-message">
          <div class="whitespace-pre-wrap">How does Raft handle network partitions?</div>
        </div>
        <div class="font-claude-message">
          <div class="standard-markdown">
            <blockquote class="font-user-message">
              How does Raft handle network partitions?
            </blockquote>
            <p>In Raft, when a network partition occurs, only the partition with a majority quorum can elect a leader.</p>
          </div>
        </div>
      </div>
    `;
    const doc = parseHtml(html);
    const captured = claudeAdapter.capture(doc, 'https://claude.ai/chat/claude-quoted-test');

    expect(captured.messages).toHaveLength(2);
    expect(captured.messages[0]?.role).toBe('user');
    expect(captured.messages[1]?.role).toBe('assistant');
    expect(captured.messages[1]?.contentMarkdown).toContain('In Raft, when a network partition occurs');
  });

  it('Gemini: preserves assistant role when response-content contains nested query-text citation', () => {
    const html = `
      <div>
        <div data-testid="conversation-title">Gemini Quoted Query</div>
        <user-query>
          <div class="query-text">What is Byzantine fault tolerance?</div>
        </user-query>
        <model-response>
          <div class="response-content">
            <div class="query-text" style="opacity: 0.7">
              Quoting your question: "What is Byzantine fault tolerance?"
            </div>
            <p>Byzantine Fault Tolerance (BFT) is the dependability of a fault-tolerant system.</p>
          </div>
        </model-response>
      </div>
    `;
    const doc = parseHtml(html);
    const captured = geminiAdapter.capture(doc, 'https://gemini.google.com/app/gemini-quoted-test');

    expect(captured.messages).toHaveLength(2);
    expect(captured.messages[0]?.role).toBe('user');
    expect(captured.messages[1]?.role).toBe('assistant');
    expect(captured.messages[1]?.contentMarkdown).toContain('Byzantine Fault Tolerance (BFT) is the dependability');
  });

  it('NotebookLM: preserves assistant role when model-message contains quoted user-message citation', () => {
    const html = `
      <div>
        <div data-testid="notebook-title">NotebookLM Quoting User</div>
        <div class="user-message">
          <div class="message-content">Summarize the findings on memory safety in Rust.</div>
        </div>
        <div class="model-message">
          <div class="message-content">
            <div class="user-message">Summarize the findings on memory safety in Rust.</div>
            <p>Rust enforces memory safety at compile-time without a garbage collector through its ownership model.</p>
          </div>
        </div>
      </div>
    `;
    const doc = parseHtml(html);
    const captured = notebooklmAdapter.capture(doc, 'https://notebooklm.google.com/notebook/nb-quoted-test');

    expect(captured.messages).toHaveLength(2);
    expect(captured.messages[0]?.role).toBe('user');
    expect(captured.messages[1]?.role).toBe('assistant');
    expect(captured.messages[1]?.contentMarkdown).toContain('Rust enforces memory safety at compile-time');
  });

  it('DeepSeek: captures all multiple reasoning blocks without dropping subsequent blocks', () => {
    const html = `
      <div class="chat-container">
        <div data-testid="chat-title">DeepSeek Multi-Reasoning</div>
        <div data-role="user" class="ds-message ds-message--user">
          <div class="ds-markdown">Find shortest path with negative edges.</div>
        </div>
        <div data-role="assistant" class="ds-message ds-message--assistant">
          <div class="reasoning-content" data-testid="reasoning-block">
            <p>Step 1: Check for negative cycles using Bellman-Ford.</p>
          </div>
          <div class="reasoning-content" data-testid="reasoning-block">
            <p>Step 2: Alternatively consider SPFA with queue optimization.</p>
          </div>
          <div class="ds-message__content">
            <div class="ds-markdown">
              <p>Use the Bellman-Ford algorithm to detect negative weight cycles.</p>
              <pre><code class="language-python">def bellman_ford(): pass</code></pre>
            </div>
          </div>
        </div>
      </div>
    `;
    const doc = parseHtml(html);
    const captured = deepseekAdapter.capture(doc, 'https://chat.deepseek.com/chat/ds-multi-reasoning-test');

    expect(captured.messages).toHaveLength(2);
    expect(captured.messages[0]?.role).toBe('user');

    const assistantMsg = captured.messages[1];
    expect(assistantMsg?.role).toBe('assistant');
    expect(assistantMsg?.contentMarkdown).toContain('> **Reasoning**');
    expect(assistantMsg?.contentMarkdown).toContain('Step 1: Check for negative cycles');
    expect(assistantMsg?.contentMarkdown).toContain('Step 2: Alternatively consider SPFA');
    expect(assistantMsg?.contentMarkdown).toContain('Use the Bellman-Ford algorithm');
    expect(assistantMsg?.codeBlocks).toHaveLength(1);
    expect(assistantMsg?.codeBlocks[0]?.language).toBe('python');
  });

  it('DeepSeek: captures entire message body across sibling .ds-markdown elements in .ds-message__content', () => {
    const html = `
      <div class="chat-container">
        <div data-testid="chat-title">DeepSeek Sibling Markdown</div>
        <div data-role="user" class="ds-message ds-message--user">
          <div class="ds-markdown">Explain topological sorting.</div>
        </div>
        <div data-role="assistant" class="ds-message ds-message--assistant">
          <div class="ds-think-content">
            <p>Analyze Kahn's algorithm vs DFS traversal.</p>
          </div>
          <div class="ds-message__content">
            <div class="ds-markdown">
              <p>Paragraph 1: Kahn's algorithm uses in-degree counting.</p>
              <pre><code class="language-python">def topo_sort(): pass</code></pre>
            </div>
            <div class="ds-markdown">
              <p>Paragraph 2: Time complexity is strictly O(V + E).</p>
            </div>
          </div>
        </div>
      </div>
    `;
    const doc = parseHtml(html);
    const captured = deepseekAdapter.capture(doc, 'https://chat.deepseek.com/chat/ds-sibling-markdown-test');

    expect(captured.messages).toHaveLength(2);
    expect(captured.messages[0]?.role).toBe('user');

    const assistantMsg = captured.messages[1];
    expect(assistantMsg?.role).toBe('assistant');
    expect(assistantMsg?.contentMarkdown).toContain('> **Reasoning**');
    expect(assistantMsg?.contentMarkdown).toContain("Analyze Kahn's algorithm vs DFS traversal.");
    expect(assistantMsg?.contentMarkdown).toContain("Paragraph 1: Kahn's algorithm uses in-degree counting.");
    expect(assistantMsg?.contentMarkdown).toContain('Paragraph 2: Time complexity is strictly O(V + E).');
    expect(assistantMsg?.codeBlocks).toHaveLength(1);
    expect(assistantMsg?.codeBlocks[0]?.language).toBe('python');
  });

  it('detectCodeLanguage ignores internal syntax-highlighted code spans and resolves language from parent header', () => {
    // 1. Spans inside <code> must NOT be mistaken for language
    const htmlNoHeader = `
      <pre><code><span class="token-keyword">const</span> <span class="token-variable">data</span> = 42;</code></pre>
    `;
    const docNoHeader = parseHtml(htmlNoHeader);
    const preEl1 = docNoHeader.querySelector('pre')!;
    expect(detectCodeLanguage(preEl1)).toBe('text');

    // 2. Language in parent container outside <pre> must be resolved accurately
    const htmlWithParentHeader = `
      <div class="code-block-wrapper">
        <div class="code-header">
          <span class="code-lang">rust</span>
          <button class="copy-btn">Copy</button>
        </div>
        <pre><code>fn main() { println!("Hello"); }</code></pre>
      </div>
    `;
    const docParent = parseHtml(htmlWithParentHeader);
    const preEl2 = docParent.querySelector('pre')!;
    expect(detectCodeLanguage(preEl2)).toBe('rust');
  });

  it('extracts conversation ID from shared URLs on Claude, Gemini, and DeepSeek', () => {
    const doc = parseHtml('<html><head><title>Shared Chat</title></head><body><article data-message-role="user"><p>Query</p></article><article data-message-role="assistant"><p>Answer</p></article></body></html>');

    const claudeMeta = claudeAdapter.getMetadata(doc, 'https://claude.ai/share/cl-shared-abc-123');
    expect(claudeMeta.externalId).toBe('cl-shared-abc-123');

    const geminiMeta = geminiAdapter.getMetadata(doc, 'https://gemini.google.com/share/gem-shared-xyz-789');
    expect(geminiMeta.externalId).toBe('gem-shared-xyz-789');

    const deepseekMeta = deepseekAdapter.getMetadata(doc, 'https://chat.deepseek.com/share/ds-shared-555');
    expect(deepseekMeta.externalId).toBe('ds-shared-555');
  });

  it('strips screen reader chrome (.sr-only / .visually-hidden) from markdown conversion', () => {
    const html = `
      <main>
        <article data-message-author-role="user">
          <span class="sr-only">You said:</span>
          <div class="whitespace-pre-wrap">How do goroutines schedule work?</div>
        </article>
        <article data-message-author-role="assistant">
          <h6 class="sr-only">ChatGPT said:</h6>
          <div class="markdown">
            <p>Goroutines use an M:N cooperative scheduler with work stealing.</p>
          </div>
        </article>
      </main>
    `;
    const doc = parseHtml(html);
    const captured = chatgptAdapter.capture(doc, 'https://chatgpt.com/c/sr-only-test');

    expect(captured.messages).toHaveLength(2);
    expect(captured.messages[0]?.contentMarkdown).not.toContain('You said:');
    expect(captured.messages[0]?.contentMarkdown).toContain('How do goroutines schedule work?');
    expect(captured.messages[1]?.contentMarkdown).not.toContain('ChatGPT said:');
    expect(captured.messages[1]?.contentMarkdown).toContain('Goroutines use an M:N cooperative scheduler');
  });

  it('automatically falls back to structural extraction when primary platform selectors match 0 turns', () => {
    // Unbranded structure with <article> tags on a ChatGPT URL
    const html = `
      <div>
        <header><h1>Autonomous System Overview</h1></header>
        <article class="chat-turn-item">
          <p>What is BGP routing?</p>
        </article>
        <article class="chat-turn-item">
          <p>Border Gateway Protocol is an exterior gateway protocol designed to exchange routing information.</p>
        </article>
      </div>
    `;
    const doc = parseHtml(html);
    const captured = chatgptAdapter.capture(doc, 'https://chatgpt.com/c/structural-fallback-auto');

    expect(captured.messages.length).toBeGreaterThanOrEqual(2);
    expect(captured.messages[0]?.role).toBe('user');
    expect(captured.messages[0]?.contentMarkdown).toContain('What is BGP routing?');
    expect(captured.messages[1]?.role).toBe('assistant');
    expect(captured.messages[1]?.contentMarkdown).toContain('Border Gateway Protocol is an exterior gateway protocol');
  });

  it('deduplicateTurnContainers drops multi-turn wrappers and keeps individual sibling turns', () => {
    const html = `
      <div id="wrapper" class="react-scroll-to-bottom">
        <div class="turn" id="turn-1"><p>Turn 1</p></div>
        <div class="turn" id="turn-2"><p>Turn 2</p></div>
      </div>
    `;
    const doc = parseHtml(html);
    const wrapper = doc.querySelector('#wrapper')!;
    const turn1 = doc.querySelector('#turn-1')!;
    const turn2 = doc.querySelector('#turn-2')!;

    const result = deduplicateTurnContainers([wrapper, turn1, turn2]);
    expect(result).toHaveLength(2);
    expect(result).toContain(turn1);
    expect(result).toContain(turn2);
    expect(result).not.toContain(wrapper);
  });

  it('deduplicateTurnContainers retains outer turn container and drops inner duplicate elements within a single turn', () => {
    const html = `
      <article id="art" data-message-author-role="assistant">
        <div id="inner" data-message-author-role="assistant">
          <p>Message text</p>
        </div>
      </article>
    `;
    const doc = parseHtml(html);
    const art = doc.querySelector('#art')!;
    const inner = doc.querySelector('#inner')!;

    const result = deduplicateTurnContainers([art, inner]);
    expect(result).toHaveLength(1);
    expect(result[0]).toBe(art);
  });

  it('ChatGPT: extracts multiple turns when DOM is wrapped in react-scroll-to-bottom container', () => {
    const html = `
      <div class="react-scroll-to-bottom--css-test">
        <div>
          <div>
            <div data-testid="conversation-turn-1">
              <div class="whitespace-pre-wrap">How does Raft elect a leader?</div>
            </div>
            <div data-testid="conversation-turn-2">
              <div class="markdown"><p>Raft uses randomized election timers to elect a leader.</p></div>
            </div>
          </div>
        </div>
      </div>
    `;
    const doc = parseHtml(html);
    const captured = chatgptAdapter.capture(doc, 'https://chatgpt.com/c/chatgpt-scroll-test');

    expect(captured.messages).toHaveLength(2);
    expect(captured.messages[0]?.role).toBe('user');
    expect(captured.messages[0]?.contentMarkdown).toContain('How does Raft elect a leader?');
    expect(captured.messages[1]?.role).toBe('assistant');
    expect(captured.messages[1]?.contentMarkdown).toContain('Raft uses randomized election timers');
  });

  it('ChatGPT: maintains role parity even if an initial empty candidate element is encountered', () => {
    const html = `
      <main>
        <article data-message-author-role="user" data-message-id="msg-empty">
          <!-- Empty avatar or typing node with zero text -->
        </article>
        <article data-message-author-role="user" data-message-id="msg-1">
          <div class="whitespace-pre-wrap">What is a lock-free queue?</div>
        </article>
        <article data-message-author-role="assistant" data-message-id="msg-2">
          <div class="markdown"><p>A lock-free queue allows concurrent enqueuing without mutexes.</p></div>
        </article>
      </main>
    `;
    const doc = parseHtml(html);
    const captured = chatgptAdapter.capture(doc, 'https://chatgpt.com/c/parity-test');

    expect(captured.messages).toHaveLength(2);
    expect(captured.messages[0]?.role).toBe('user');
    expect(captured.messages[0]?.contentMarkdown).toContain('What is a lock-free queue?');
    expect(captured.messages[1]?.role).toBe('assistant');
    expect(captured.messages[1]?.contentMarkdown).toContain('A lock-free queue allows concurrent enqueuing');
  });

  it('Claude: extracts multiple turns when wrapped in div.group chat container without collapsing', () => {
    const html = `
      <main>
        <div class="group chat-wrapper">
          <div class="font-user-message"><p>Explain memory barriers.</p></div>
          <div class="font-claude-message">
            <div class="standard-markdown"><p>Memory barriers prevent CPU instruction reordering.</p></div>
          </div>
        </div>
      </main>
    `;
    const doc = parseHtml(html);
    const captured = claudeAdapter.capture(doc, 'https://claude.ai/chat/claude-group-test');

    expect(captured.messages).toHaveLength(2);
    expect(captured.messages[0]?.role).toBe('user');
    expect(captured.messages[0]?.contentMarkdown).toContain('Explain memory barriers.');
    expect(captured.messages[1]?.role).toBe('assistant');
    expect(captured.messages[1]?.contentMarkdown).toContain('Memory barriers prevent CPU instruction reordering.');
  });

  it('DeepSeek: extracts multiple turns when wrapped in div.messages-container without collapsing', () => {
    const html = `
      <div class="messages-container">
        <div class="ds-message ds-message--user">
          <p>What is write amplification?</p>
        </div>
        <div class="ds-message ds-message--assistant">
          <div class="ds-markdown"><p>Write amplification is the ratio of bytes written to storage vs user data.</p></div>
        </div>
      </div>
    `;
    const doc = parseHtml(html);
    const captured = deepseekAdapter.capture(doc, 'https://chat.deepseek.com/chat/ds-messages-wrapper-test');

    expect(captured.messages).toHaveLength(2);
    expect(captured.messages[0]?.role).toBe('user');
    expect(captured.messages[0]?.contentMarkdown).toContain('What is write amplification?');
    expect(captured.messages[1]?.role).toBe('assistant');
    expect(captured.messages[1]?.contentMarkdown).toContain('Write amplification is the ratio of bytes written');
  });

  it('DeepSeek: extracts code blocks from reasoning blocks into message.codeBlocks', () => {
    const html = `
      <div class="chat-container">
        <div data-role="user" class="ds-message ds-message--user">
          <p>Can we implement a binary search?</p>
        </div>
        <div data-role="assistant" class="ds-message ds-message--assistant">
          <div class="reasoning-content">
            <p>Thinking about edge conditions:</p>
            <pre><code class="language-python"># check mid calculation\nmid = lo + (hi - lo) // 2</code></pre>
          </div>
          <div class="ds-message__content">
            <p>Here is the final binary search implementation:</p>
            <pre><code class="language-python">def bsearch(arr, target): return 0</code></pre>
          </div>
        </div>
      </div>
    `;
    const doc = parseHtml(html);
    const captured = deepseekAdapter.capture(doc, 'https://chat.deepseek.com/chat/ds-reasoning-code-test');

    expect(captured.messages).toHaveLength(2);
    const assistantMsg = captured.messages[1];
    expect(assistantMsg?.codeBlocks).toHaveLength(2);
    expect(assistantMsg?.codeBlocks.some((b) => b.code.includes('mid = lo + (hi - lo) // 2'))).toBe(true);
    expect(assistantMsg?.codeBlocks.some((b) => b.code.includes('def bsearch(arr, target)'))).toBe(true);
  });

  it('extractStructuralFallback preserves multiple child sections within a conversation wrapper', () => {
    const html = `
      <section aria-label="Conversation History">
        <section class="turn-query"><p>What is an inverted index?</p></section>
        <section class="turn-response"><p>An inverted index maps terms to their document locations.</p></section>
      </section>
    `;
    const doc = parseHtml(html);
    const messages = extractStructuralFallback(doc);

    expect(messages).toHaveLength(2);
    expect(messages[0]?.role).toBe('user');
    expect(messages[0]?.contentMarkdown).toContain('What is an inverted index?');
    expect(messages[1]?.role).toBe('assistant');
    expect(messages[1]?.contentMarkdown).toContain('An inverted index maps terms to their document locations.');
  });

  it('detectCodeLanguage resolves language from data-language and data-lang attributes', () => {
    const htmlDataLang = '<pre data-language="rust"><code>fn foo() {}</code></pre>';
    const doc1 = parseHtml(htmlDataLang);
    expect(detectCodeLanguage(doc1.querySelector('pre')!)).toBe('rust');

    const htmlCodeDataLang = '<pre><code data-lang="golang">func bar() {}</code></pre>';
    const doc2 = parseHtml(htmlCodeDataLang);
    expect(detectCodeLanguage(doc2.querySelector('pre')!)).toBe('golang');
  });

  it('preserves KaTeX MathML <annotation encoding="application/x-tex"> and <math display="block">', () => {
    // Inline MathML with annotation
    const inlineMathHtml = `
      <div>
        <p>The equation is <math xmlns="http://www.w3.org/1998/Math/MathML"><semantics><mrow><mi>E</mi><mo>=</mo><mi>m</mi><msup><mi>c</mi><mn>2</mn></msup></mrow><annotation encoding="application/x-tex">E = mc^2</annotation></semantics></math> in physics.</p>
      </div>
    `;
    const docInline = parseHtml(inlineMathHtml);
    const inlineMd = htmlElementToMarkdown(docInline.querySelector('div')!);
    expect(inlineMd).toContain('$E = mc^2$');

    // Display MathML
    const displayMathHtml = `
      <div>
        <math display="block" xmlns="http://www.w3.org/1998/Math/MathML">
          <semantics>
            <annotation encoding="application/x-tex">\\int_{-\\infty}^{\\infty} e^{-x^2} dx = \\sqrt{\\pi}</annotation>
          </semantics>
        </math>
      </div>
    `;
    const docDisplay = parseHtml(displayMathHtml);
    const displayMd = htmlElementToMarkdown(docDisplay.querySelector('div')!);
    expect(displayMd).toContain('$$\n\\int_{-\\infty}^{\\infty} e^{-x^2} dx = \\sqrt{\\pi}\n$$');
  });

  it('strips query parameters and hashes from fallback external IDs across secondary platforms', () => {
    const doc = parseHtml('<html><head><title>Research Query</title></head><body><div data-testid="user-query"><p>Query</p></div><div data-testid="answer-content"><p>Answer</p></div></body></html>');

    const pMeta = perplexityAdapter.getMetadata(doc, 'https://www.perplexity.ai/search/some-topic?copilot=false#section-1');
    expect(pMeta.externalId).toBe('some-topic');

    const gDoc = parseHtml('<html><head><title>Grok Chat</title></head><body><div data-testid="user-message"><p>Q</p></div><div data-testid="grok-response"><p>A</p></div></body></html>');
    const gMeta = grokAdapter.getMetadata(gDoc, 'https://grok.com/chat/grok-thread-999?model=grok-2#bottom');
    expect(gMeta.externalId).toBe('grok-thread-999');

    const nbDoc = parseHtml('<html><head><title>Notebook</title></head><body><div class="user-message"><p>Q</p></div><div class="model-message"><p>A</p></div></body></html>');
    const nbMeta = notebooklmAdapter.getMetadata(nbDoc, 'https://notebooklm.google.com/notebook/nb-12345?authuser=1#notes');
    expect(nbMeta.externalId).toBe('nb-12345');
  });

  it('extractManualExternalId resolves deterministic thread IDs across all supported platforms', () => {
    expect(extractManualExternalId('chatgpt', 'https://chatgpt.com/c/chatgpt-thread-1?model=4o')).toBe('chatgpt-thread-1');
    expect(extractManualExternalId('claude', 'https://claude.ai/chat/claude-thread-2#bottom')).toBe('claude-thread-2');
    expect(extractManualExternalId('gemini', 'https://gemini.google.com/app/gemini-thread-3')).toBe('gemini-thread-3');
    expect(extractManualExternalId('deepseek', 'https://chat.deepseek.com/a/chat/s/deepseek-thread-4')).toBe('deepseek-thread-4');
    expect(extractManualExternalId('perplexity', 'https://www.perplexity.ai/search/pplx-thread-5')).toBe('pplx-thread-5');
    expect(extractManualExternalId('grok', 'https://grok.com/chat/grok-thread-6')).toBe('grok-thread-6');
    expect(extractManualExternalId('notebooklm', 'https://notebooklm.google.com/notebook/nb-thread-7')).toBe('nb-thread-7');

    // Fallback when path does not match standard pattern matches canonical primary/fallback prefix
    expect(extractManualExternalId('chatgpt', 'https://chatgpt.com/')).toBe('chatgpt_https%3A%2F%2Fchatgpt.com');
  });

  it('extractStructuralFallback extracts turns from custom div[class*="message"] structures', () => {
    const html = `
      <div id="custom-chat-app">
        <div class="chat-item user-message">
          <p>What is idempotency?</p>
        </div>
        <div class="chat-item assistant-message">
          <p>An operation is idempotent if applying it multiple times produces the same result.</p>
        </div>
      </div>
    `;
    const doc = parseHtml(html);
    const turns = extractStructuralFallback(doc);
    expect(turns).toHaveLength(2);
    expect(turns[0]?.role).toBe('user');
    expect(turns[0]?.contentMarkdown).toContain('What is idempotency?');
    expect(turns[1]?.role).toBe('assistant');
    expect(turns[1]?.contentMarkdown).toContain('produces the same result');
  });

  it('captures live Dec 2026 ChatGPT DOM with [data-virtualized-turn], <pre>-less [data-code-block="true"], and inline-code spans', () => {
    const html = `
      <!doctype html>
      <html>
        <head><title>ChatGPT</title></head>
        <body>
          <header>
            <div class="text-conversation-title truncate">Live Dec 2026 ChatGPT Thread</div>
          </header>
          <main>
            <div id="chatgpt-scroller" data-rail-chat-transcript="true">
              <div data-virtualized-turn="true" data-turn-key="turn-u1" data-content-search-turn-key="cs-u1">
                <div class="group/user-message" data-chatgpt-search-unit-key="u1:user" data-user-message-bubble="true">
                  <div class="text-size-chat whitespace-pre-wrap">
                    Explain <span data-markdown-copy="inline-code"><code>EdDSA</code></span> and <span data-markdown-copy="inline-code">JWT</span>.
                  </div>
                </div>
              </div>
              <div data-virtualized-turn="true" data-turn-key="turn-a1" data-content-search-turn-key="cs-a1">
                <div data-chatgpt-assistant-response="true" data-final-response="true" data-chatgpt-search-unit-key="a1:assistant">
                  <div data-response-body="true">
                    <div data-markdown-text-style="assistant-message">
                      <h1>Assistant Heading Should Not Hijack Title</h1>
                      <p>Use <span data-markdown-copy="inline-code">Ed25519</span> keys:</p>
                      <div data-code-block="true" data-markdown-copy="code-block">
                        <div data-markdown-copy="exclude">
                          <div class="min-w-0 truncate flex-1">typescript</div>
                          <div data-code-block-controls="true"><button>Copy</button></div>
                        </div>
                        <div data-code-block-source="true">
                          <code data-language="typescript">// src/jwt.ts
export const alg = 'EdDSA';</code>
                        </div>
                      </div>
                      <div data-code-block-source="true">
                        <code data-language="python"># app/verify.py
def ok():
    return True</code>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </main>
        </body>
      </html>
    `;
    const doc = parseHtml(html);
    const scroller = doc.getElementById('chatgpt-scroller')!;
    Object.defineProperty(scroller, 'clientHeight', { value: 400, configurable: true });
    Object.defineProperty(scroller, 'scrollHeight', { value: 1200, configurable: true });
    expect(findScrollableChatContainer(doc)).toBe(scroller);

    const url = 'https://chatgpt.com/c/dec-2026-live-1';
    expect(chatgptAdapter.detectConversation(doc, url)).toBe(true);
    const captured = chatgptAdapter.capture(doc, url);

    expect(captured.title).toBe('Live Dec 2026 ChatGPT Thread');
    expect(captured.externalId).toBe('dec-2026-live-1');
    expect(captured.hasCode).toBe(true);
    expect(captured.messages).toHaveLength(2);

    expect(captured.messages[0]?.id).toBe('turn-u1');
    expect(captured.messages[0]?.role).toBe('user');
    expect(captured.messages[0]?.contentMarkdown).toContain('`EdDSA`');
    expect(captured.messages[0]?.contentMarkdown).toContain('`JWT`');
    expect(captured.messages[0]?.codeBlocks).toEqual([]);

    const assistantMsg = captured.messages[1]!;
    expect(assistantMsg.id).toBe('turn-a1');
    expect(assistantMsg.role).toBe('assistant');
    expect(assistantMsg.contentMarkdown).toContain('`Ed25519`');
    expect(assistantMsg.contentMarkdown).toContain('```typescript\n// src/jwt.ts\nexport const alg = \'EdDSA\';\n```');
    expect(assistantMsg.contentMarkdown).toContain('```python\n# app/verify.py\ndef ok():\n    return True\n```');
    expect(assistantMsg.contentMarkdown).not.toContain('Copy');
    expect(assistantMsg.codeBlocks).toHaveLength(2);
    expect(assistantMsg.codeBlocks[0]).toMatchObject({
      language: 'typescript',
      filename: 'jwt.ts',
    });
    expect(assistantMsg.codeBlocks[1]).toMatchObject({
      language: 'python',
      filename: 'verify.py',
    });
  });

  it('captures live Dec 2026 Claude DOM with [data-transcript-row="true"], [data-cds], and [role="group"] code blocks', () => {
    const html = `
      <!doctype html>
      <html>
        <head><title>Claude</title></head>
        <body>
          <header>
            <div role="toolbar" aria-label="Page tools">
              <button data-cds="Button" data-action="name" aria-label="Live Dec 2026 Claude Session, rename session">
                <span dir="auto">Live Dec 2026 Claude Session</span>
              </button>
            </div>
          </header>
          <main>
            <div id="claude-feed" role="feed" aria-label="Chat messages">
              <article role="article" data-transcript-row="true" data-perf-row="human" data-turn-key="cl-u1">
                <div data-cds="UserMessage"><p>Show a Rust config loader.</p></div>
              </article>
              <article role="article" data-transcript-row="true" data-perf-row="assistant" data-turn-key="cl-a1">
                <div data-cds="AssistantMessage" data-testid="assistant-message">
                  <div data-cds="Prose" class="prose">
                    <div class="standard-markdown" data-alluvium="true">
                      <p>Here is the loader:</p>
                      <div role="group" aria-label="rust code">
                        <div data-chrome=""><span>rust</span><button>Copy</button></div>
                        <pre class="code-block__code"><span data-copy-unwrap=""><code class="language-rust" data-highlight="final">// src/config.rs
pub fn load() {}</code></span></pre>
                      </div>
                    </div>
                  </div>
                </div>
              </article>
            </div>
          </main>
        </body>
      </html>
    `;
    const doc = parseHtml(html);
    const feed = doc.getElementById('claude-feed')!;
    Object.defineProperty(feed, 'clientHeight', { value: 400, configurable: true });
    Object.defineProperty(feed, 'scrollHeight', { value: 1200, configurable: true });
    expect(findScrollableChatContainer(doc)).toBe(feed);

    const url = 'https://claude.ai/chat/cl-dec-2026-1';
    expect(claudeAdapter.detectConversation(doc, url)).toBe(true);
    const captured = claudeAdapter.capture(doc, url);

    expect(captured.title).toBe('Live Dec 2026 Claude Session');
    expect(captured.externalId).toBe('cl-dec-2026-1');
    expect(captured.hasCode).toBe(true);
    expect(captured.messages).toHaveLength(2);
    expect(captured.messages[0]?.id).toBe('cl-u1');
    expect(captured.messages[0]?.role).toBe('user');
    expect(captured.messages[1]?.id).toBe('cl-a1');
    expect(captured.messages[1]?.role).toBe('assistant');
    expect(captured.messages[1]?.contentMarkdown).toContain('```rust\n// src/config.rs');
    expect(captured.messages[1]?.contentMarkdown).not.toMatch(/^rust\b/m);
    expect(captured.messages[1]?.contentMarkdown).not.toContain('Copy');
    expect(captured.messages[1]?.codeBlocks).toEqual([
      {
        language: 'rust',
        filename: 'config.rs',
        code: '// src/config.rs\npub fn load() {}',
      },
    ]);
  });

  it('validates worker selector-map-v1.json against RemoteSelectorResponseSchema with <=10 items per selector array', () => {
    const raw = fs.readFileSync(
      path.resolve(__dirname, '../../../worker/selector-map-v1.json'),
      'utf-8',
    );
    const parsedJson = JSON.parse(raw) as unknown;
    const result = RemoteSelectorResponseSchema.safeParse(parsedJson);
    expect(result.success).toBe(true);
    expect(raw).not.toContain('"h1"');
    expect(raw).not.toContain('".message-bubble"');
    expect(raw).toContain('"notebooklm"');
    expect(raw).toContain('[data-virtualized-turn]');
    expect(raw).toContain('[data-transcript-row=\\"true\\"]');
  });

  it('preserves full ChatGPT & Claude turns with merged selector overrides even when turns contain <ol><li>, Tailwind div.group, or multiple body sections', () => {
    const workerJson = JSON.parse(
      fs.readFileSync(
        path.resolve(__dirname, '../../../worker/selector-map-v1.json'),
        'utf-8',
      ),
    ) as { selectors: Record<string, Record<string, string[]>> };
    const effectiveMap = mergeRemoteSelectorMap(DEFAULT_SELECTOR_MAP, workerJson.selectors);

    const chatgptHtml = `
      <html>
        <head><title>Ordered List Edge Case - ChatGPT</title></head>
        <body>
          <main>
            <section aria-label="Conversation">
              <div data-virtualized-turn="true" data-turn-key="u-ol-1">
                <div data-user-message-bubble="true">
                  <div class="text-size-chat whitespace-pre-wrap">List 2 steps.</div>
                </div>
              </div>
              <div data-virtualized-turn="true" data-turn-key="a-ol-1">
                <div data-chatgpt-assistant-response="true" data-response-body="true">
                  <p>Intro text that must not be dropped:</p>
                  <ol>
                    <li>Step one</li>
                    <li>Step two</li>
                  </ol>
                </div>
              </div>
            </section>
          </main>
        </body>
      </html>
    `;
    const chatgptDoc = parseHtml(chatgptHtml);
    const chatgptCap = chatgptAdapter.capture(
      chatgptDoc,
      'https://chatgpt.com/c/ol-edge-1',
      effectiveMap.chatgpt,
    );
    expect(chatgptCap.messages).toHaveLength(2);
    expect(chatgptCap.messages[0]?.role).toBe('user');
    expect(chatgptCap.messages[1]?.role).toBe('assistant');
    expect(chatgptCap.messages[1]?.contentMarkdown).toContain('Intro text that must not be dropped:');
    expect(chatgptCap.messages[1]?.contentMarkdown).toContain('1.  Step one');
    expect(chatgptCap.messages[1]?.contentMarkdown).toContain('2.  Step two');

    const claudeHtml = `
      <html>
        <head><title>Claude Multi-Group Edge Case - Claude</title></head>
        <body>
          <main>
            <div role="feed" aria-label="Chat messages">
              <article role="article" data-transcript-row="true" data-perf-row="human" data-turn-key="cl-u1">
                <div data-cds="UserMessage"><p>Show two modules.</p></div>
              </article>
              <article role="article" data-transcript-row="true" data-perf-row="assistant" data-turn-key="cl-a1">
                <div data-cds="AssistantMessage">
                  <div data-cds="Prose" class="prose">
                    <div class="standard-markdown" data-alluvium="true">
                      <p>Lead-in explanation that must not collapse.</p>
                      <div class="group"><p>Card A</p></div>
                      <div class="group"><p>Card B</p></div>
                    </div>
                    <div class="standard-markdown" data-alluvium="true">
                      <p>Second markdown section in same turn.</p>
                      <pre><code class="language-ts">// src/b.ts\nexport const b = 2;</code></pre>
                    </div>
                  </div>
                </div>
              </article>
            </div>
          </main>
        </body>
      </html>
    `;
    const claudeDoc = parseHtml(claudeHtml);
    const claudeCap = claudeAdapter.capture(
      claudeDoc,
      'https://claude.ai/chat/cl-group-edge-1',
      effectiveMap.claude,
    );
    expect(claudeCap.messages).toHaveLength(2);
    expect(claudeCap.messages[0]?.role).toBe('user');
    expect(claudeCap.messages[1]?.role).toBe('assistant');
    expect(claudeCap.messages[1]?.contentMarkdown).toContain('Lead-in explanation that must not collapse.');
    expect(claudeCap.messages[1]?.contentMarkdown).toContain('Card A');
    expect(claudeCap.messages[1]?.contentMarkdown).toContain('Card B');
    expect(claudeCap.messages[1]?.contentMarkdown).toContain('Second markdown section in same turn.');
    expect(claudeCap.messages[1]?.codeBlocks).toHaveLength(1);
    expect(claudeCap.messages[1]?.codeBlocks[0]).toMatchObject({
      language: 'ts',
      filename: 'b.ts',
    });
  });

  it('handles edge cases: Claude data-chrome filename+Copy button, <pre>-less [role="group"] code, nested data-turn-key, UserMessage+.prose role, and multi-block language isolation', () => {
    // 1. Claude: [data-chrome] filename alongside <button>Copy</button>, <pre>-less [role="group"], nested data-turn-key, and UserMessage containing .prose
    const claudeEdgeHtml = `
      <html>
        <head><title>Claude Edge Cases - Claude</title></head>
        <body>
          <main>
            <div role="feed" aria-label="Chat messages">
              <article role="article" data-transcript-row="true">
                <div data-turn-key="nested-cl-u1" data-cds="UserMessage">
                  <div data-cds="Prose" class="prose"><p>Check this user prompt inside prose.</p></div>
                </div>
              </article>
              <article role="article" data-transcript-row="true">
                <div data-turn-key="nested-cl-a1" data-cds="AssistantMessage">
                  <div class="standard-markdown" data-alluvium="true">
                    <div role="group" aria-label="typescript code">
                      <div data-chrome=""><span>app.ts</span><button>Copy</button></div>
                      <pre><code>export const <span class="token copy">copy</span> = 1;</code></pre>
                    </div>
                    <div role="group" aria-label="python code">
                      <div data-chrome=""><span>python</span><button>Copy</button></div>
                      <div class="code-block__code"><code>print("no-pre")</code></div>
                    </div>
                    <pre><code>plain block without language</code></pre>
                  </div>
                </div>
              </article>
            </div>
          </main>
        </body>
      </html>
    `;
    const claudeDoc = parseHtml(claudeEdgeHtml);
    const claudeCap = claudeAdapter.capture(claudeDoc, 'https://claude.ai/chat/cl-edge-cases');
    expect(claudeCap.messages).toHaveLength(2);
    expect(claudeCap.messages[0]?.id).toBe('nested-cl-u1');
    expect(claudeCap.messages[0]?.role).toBe('user');
    expect(claudeCap.messages[1]?.id).toBe('nested-cl-a1');
    expect(claudeCap.messages[1]?.role).toBe('assistant');
    expect(claudeCap.messages[1]?.codeBlocks).toHaveLength(3);
    expect(claudeCap.messages[1]?.codeBlocks[0]).toEqual({
      language: 'typescript',
      filename: 'app.ts',
      code: 'export const copy = 1;',
    });
    expect(claudeCap.messages[1]?.codeBlocks[1]).toEqual({
      language: 'python',
      code: 'print("no-pre")',
    });
    expect(claudeCap.messages[1]?.codeBlocks[2]).toEqual({
      language: 'text',
      code: 'plain block without language',
    });
    expect(claudeCap.messages[1]?.contentMarkdown).toContain('```python\nprint("no-pre")\n```');
    expect(claudeCap.messages[1]?.contentMarkdown).toContain('export const copy = 1;');
    expect(claudeCap.messages[1]?.contentMarkdown).not.toContain('Copy');

    // 2. ChatGPT: nested data-turn-key, User turn with inner .markdown, and standalone .group/user-message + [data-chatgpt-assistant-response]
    const chatgptNestedHtml = `
      <html>
        <head><title>ChatGPT Edge Cases - ChatGPT</title></head>
        <body>
          <main>
            <div data-virtualized-turn="true">
              <div data-turn-key="nested-gpt-u1" class="group/user-message">
                <div class="markdown"><p>User prompt in markdown div</p></div>
              </div>
            </div>
            <div data-virtualized-turn="true">
              <div data-turn-key="nested-gpt-a1" data-chatgpt-assistant-response="true">
                <div data-response-body="true"><p>Assistant reply</p></div>
              </div>
            </div>
          </main>
        </body>
      </html>
    `;
    const gptDoc1 = parseHtml(chatgptNestedHtml);
    const gptCap1 = chatgptAdapter.capture(gptDoc1, 'https://chatgpt.com/c/gpt-edge-1');
    expect(gptCap1.messages).toHaveLength(2);
    expect(gptCap1.messages[0]?.id).toBe('nested-gpt-u1');
    expect(gptCap1.messages[0]?.role).toBe('user');
    expect(gptCap1.messages[1]?.id).toBe('nested-gpt-a1');
    expect(gptCap1.messages[1]?.role).toBe('assistant');

    const chatgptDirectHtml = `
      <html>
        <body>
          <main>
            <div class="group/user-message"><p>Direct user group</p></div>
            <div data-chatgpt-assistant-response="true"><p>Direct assistant response</p></div>
          </main>
        </body>
      </html>
    `;
    const gptDoc2 = parseHtml(chatgptDirectHtml);
    const gptCap2 = chatgptAdapter.capture(gptDoc2, 'https://chatgpt.com/c/gpt-edge-2');
    expect(gptCap2.messages).toHaveLength(2);
    expect(gptCap2.messages[0]?.role).toBe('user');
    expect(gptCap2.messages[1]?.role).toBe('assistant');

    // 3. Claude: non-article [data-perf-row] fallback
    const claudePerfHtml = `
      <html>
        <body>
          <main>
            <div data-perf-row="human"><p>Perf human</p></div>
            <div data-perf-row="assistant"><div class="prose"><p>Perf assistant</p></div></div>
          </main>
        </body>
      </html>
    `;
    const claudePerfCap = claudeAdapter.capture(parseHtml(claudePerfHtml), 'https://claude.ai/chat/cl-perf');
    expect(claudePerfCap.messages).toHaveLength(2);
    expect(claudePerfCap.messages[0]?.role).toBe('user');
    expect(claudePerfCap.messages[1]?.role).toBe('assistant');
  });

  it('preserves underscores/operators in inline-code spans, newlines in <code>-less line-div code blocks, and .cm-copy tokens', () => {
    const html = `
      <div class="markdown">
        <p>Check <span data-markdown-copy="inline-code">user_id</span>, <span data-markdown-copy="inline-code">a * b</span>, <span data-markdown-copy="inline-code">arr[0]</span>, and <span data-markdown-copy="inline-code">\`raw\`</span>.</p>
        <div data-code-block="true">
          <div data-markdown-copy="exclude"><span>python</span><button>Copy</button></div>
          <div data-code-block-source="true">
            <div class="cm-line"># app/demo.py</div>
            <div class="cm-line">def <span class="cm-copy">copy</span>(x):</div>
            <div class="cm-line"><br></div>
            <div class="cm-line">    return x + 1</div>
          </div>
        </div>
      </div>
    `;
    const doc = parseHtml(html);
    const md = htmlElementToMarkdown(doc.querySelector('.markdown')!);
    expect(md).toContain('`user_id`');
    expect(md).toContain('`a * b`');
    expect(md).toContain('`arr[0]`');
    expect(md).not.toContain('user\\_id');
    expect(md).toContain('`` `raw` ``');
    expect(md).toContain('```python\n# app/demo.py\ndef copy(x):\n\n    return x + 1\n```');

    const blocks = extractCodeBlocks(doc.querySelector('.markdown')!);
    expect(blocks).toEqual([
      {
        language: 'python',
        filename: 'demo.py',
        code: '# app/demo.py\ndef copy(x):\n\n    return x + 1',
      },
    ]);
  });

  it('handles Claude UserMessage wrapping [data-testid="chat-message-content"], sibling code blocks outside messageBody, hybrid turns, and KV selector reordering', () => {
    // 1. Claude: UserMessage wrapping generic [data-testid="chat-message-content"] must remain role='user',
    //    empty body placeholder must not shadow .standard-markdown, and sibling code outside body must stay in contentMarkdown
    const claudeHtml = `
      <html>
        <body>
          <main>
            <article role="article" data-transcript-row="true" data-turn-key="u1">
              <div data-cds="UserMessage">
                <div data-testid="chat-message-content"><p>Explain Raft consensus.</p></div>
              </div>
            </article>
            <article role="article" data-transcript-row="true" data-turn-key="a1">
              <div data-cds="AssistantMessage">
                <div class="standard-markdown" data-alluvium="true"></div>
                <div class="prose"><p>Raft elects a leader via majority quorum:</p></div>
                <div role="group" aria-label="go code">
                  <div data-chrome=""><span>raft.go</span><button>Copy</button></div>
                  <pre><code>func vote() bool { return true }</code></pre>
                </div>
              </div>
            </article>
          </main>
        </body>
      </html>
    `;
    const claudeCap = claudeAdapter.capture(parseHtml(claudeHtml), 'https://claude.ai/chat/cl-role-and-sibling');
    expect(claudeCap.messages).toHaveLength(2);
    expect(claudeCap.messages[0]?.role).toBe('user');
    expect(claudeCap.messages[1]?.role).toBe('assistant');
    expect(claudeCap.messages[1]?.contentMarkdown).toContain('Raft elects a leader via majority quorum:');
    expect(claudeCap.messages[1]?.contentMarkdown).toContain('```go\nfunc vote() bool { return true }\n```');
    expect(claudeCap.messages[1]?.codeBlocks[0]?.filename).toBe('raft.go');

    // 2. Hybrid ChatGPT turns + sibling [data-code-block="true"] outside [data-markdown-text-style="assistant-message"]
    const chatgptHybridHtml = `
      <html>
        <body>
          <main>
            <div data-virtualized-turn="true" data-turn-key="hy-u1">
              <div data-user-message-bubble="true">Show SQL query.</div>
            </div>
            <article data-message-author-role="assistant" data-message-id="hy-a1">
              <div data-chatgpt-assistant-response="true">
                <div data-markdown-text-style="assistant-message"><p>Run this query:</p></div>
                <div data-code-block="true">
                  <div data-markdown-copy="exclude"><div class="truncate">sql</div></div>
                  <div data-code-block-source="true"><code>SELECT 1;</code></div>
                </div>
              </div>
            </article>
          </main>
        </body>
      </html>
    `;
    const gptHybrid = chatgptAdapter.capture(parseHtml(chatgptHybridHtml), 'https://chatgpt.com/c/hybrid-1');
    expect(gptHybrid.messages).toHaveLength(2);
    expect(gptHybrid.messages[0]?.role).toBe('user');
    expect(gptHybrid.messages[1]?.role).toBe('assistant');
    expect(gptHybrid.messages[1]?.contentMarkdown).toContain('Run this query:');
    expect(gptHybrid.messages[1]?.contentMarkdown).toContain('```sql\nSELECT 1;\n```');

    // 3. Merged KV hotfix reordering an existing selector ([data-message-author-role]) ahead of broken [data-virtualized-turn] wrapper
    const reorderedMap = mergeRemoteSelectorMap(DEFAULT_SELECTOR_MAP, {
      chatgpt: {
        turnContainer: ['[data-message-author-role]'],
      },
    });
    const brokenOuterHtml = `
      <html>
        <body>
          <main>
            <div data-virtualized-turn="true">
              <div data-message-author-role="user">First turn</div>
              <div data-message-author-role="assistant"><div class="markdown"><p>Second turn</p></div></div>
            </div>
          </main>
        </body>
      </html>
    `;
    const reorderedCap = chatgptAdapter.capture(
      parseHtml(brokenOuterHtml),
      'https://chatgpt.com/c/reordered-kv',
      reorderedMap.chatgpt,
    );
    expect(reorderedCap.messages).toHaveLength(2);
    expect(reorderedCap.messages[0]?.contentMarkdown).toContain('First turn');
    expect(reorderedCap.messages[1]?.contentMarkdown).toContain('Second turn');
  });
});
