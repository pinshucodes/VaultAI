import { describe, expect, it } from 'vitest';
import { grokAdapter } from '@/core/adapters/grok';
import { perplexityAdapter } from '@/core/adapters/perplexity';
import {
  decryptVaultBackup,
  encryptVaultBackup,
} from '@/core/crypto/encrypted-backup';
import { buildObsidianUri } from '@/core/exporters/obsidian';
import {
  extractTemplateVariables,
  renderPromptTemplate,
} from '@/core/prompts/library';
import type { Conversation } from '@/core/schema/conversation';

const SAMPLE_CONV: Conversation = {
  id: 'conv_v11',
  platform: 'perplexity',
  externalId: 'p_123',
  url: 'https://www.perplexity.ai/search/p_123',
  title: 'WebGPU Local Embeddings Benchmark',
  model: 'Sonar Pro',
  folderId: null,
  tags: ['ai', 'webgpu'],
  pinned: false,
  createdAt: '2026-11-21T10:00:00.000Z',
  updatedAt: '2026-11-21T10:05:00.000Z',
  hasCode: false,
  messages: [
    {
      id: 'm1',
      role: 'user',
      contentMarkdown: 'How fast is all-MiniLM-L6-v2 on WebGPU?',
      timestamp: '2026-11-21T10:00:00.000Z',
      codeBlocks: [],
    },
    {
      id: 'm2',
      role: 'assistant',
      contentMarkdown: 'Typically 5-15ms per embedding in modern Chromium.',
      timestamp: '2026-11-21T10:01:00.000Z',
      codeBlocks: [],
    },
  ],
};

describe('VaultAI v1.1 Modules (Perplexity, Grok, Obsidian URI, Prompts, AES-GCM Backup)', () => {
  it('captures Perplexity and Grok conversations cleanly', () => {
    const parser = new DOMParser();
    const perpDoc = parser.parseFromString(
      '<html><head><title>WebGPU - Perplexity</title></head><body><h1 data-testid="user-query">What is WebGPU?</h1><div data-testid="answer-content"><p>A modern GPU API.</p></div></body></html>',
      'text/html',
    );
    const perp = perplexityAdapter.capture(
      perpDoc,
      'https://www.perplexity.ai/search/webgpu-123',
    );
    expect(perp.platform).toBe('perplexity');
    expect(perp.messages).toHaveLength(2);

    const grokDoc = parser.parseFromString(
      '<html><head><title>Rust Async - Grok</title></head><body><div data-testid="user-message">Explain Tokio</div><div data-testid="grok-response"><div class="markdown"><p>Tokio is an async runtime.</p></div></div></body></html>',
      'text/html',
    );
    const grok = grokAdapter.capture(grokDoc, 'https://grok.com/chat/abc-99');
    expect(grok.platform).toBe('grok');
    expect(grok.externalId).toBe('abc-99');
    expect(grok.messages).toHaveLength(2);
  });

  it('builds safe Obsidian URI with vault and folder prefix', () => {
    const res = buildObsidianUri(SAMPLE_CONV, {
      vaultName: 'SecondBrain',
      folderPrefix: 'AI/Research',
    });
    expect(res.uri.startsWith('obsidian://new?')).toBe(true);
    expect(res.uri).toContain('vault=SecondBrain');
    expect(res.uri).toContain('AI%2FResearch%2Fwebgpu-local-embeddings-benchmark');
    expect(res.exceedsUriLimit).toBe(false);
  });

  it('extracts and interpolates Prompt Library {{variables}}', () => {
    const tpl = 'Review this {{language}} code for {{focus}} bugs:\n{{code}}';
    expect(extractTemplateVariables(tpl)).toEqual(['language', 'focus', 'code']);
    expect(
      renderPromptTemplate(tpl, {
        language: 'TypeScript',
        focus: 'XSS',
        code: 'const a = 1;',
      }),
    ).toContain('Review this TypeScript code for XSS bugs:');
  });

  it('encrypts and decrypts a full vault with AES-256-GCM and rejects wrong passphrases', async () => {
    const envelope = await encryptVaultBackup(
      { conversations: [SAMPLE_CONV], folders: [] },
      'correct-horse-battery-staple',
    );
    expect(envelope.cipher).toBe('AES-256-GCM');
    expect(envelope.iterations).toBeGreaterThanOrEqual(210_000);

    const restored = await decryptVaultBackup(
      envelope,
      'correct-horse-battery-staple',
    );
    expect(restored.conversations).toHaveLength(1);
    expect(restored.conversations[0]?.title).toBe(
      'WebGPU Local Embeddings Benchmark',
    );

    await expect(
      decryptVaultBackup(envelope, 'wrong-passphrase-123'),
    ).rejects.toThrow(/Decryption failed/i);
  });
});
