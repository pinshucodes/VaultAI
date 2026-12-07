import 'fake-indexeddb/auto';
import JSZip from 'jszip';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { decryptVaultBackup, encryptVaultBackup } from '@/core/crypto/encrypted-backup';
import { buildArtifactsZipBlob, extractConversationArtifacts } from '@/core/exporters/code-extractor';
import { generateContextHandoff } from '@/core/exporters/context-handoff';
import { exportToRichHtml } from '@/core/exporters/formats';
import { exportToMarkdown } from '@/core/exporters/markdown';
import type { Conversation, Folder } from '@/core/schema/conversation';
import { VaultSearchEngine } from '@/core/search/indexer';
import { redactConversation } from '@/core/security/redactor';
import {
  createFolder,
  listAllTags,
  listFolders,
  upsertConversation,
  VaultDatabase,
} from '@/core/storage/db';

describe('Tier 3: Pairwise Cross-Feature Integration Suite', () => {
  let testDb: VaultDatabase;
  let searchEngine: VaultSearchEngine;

  beforeEach(() => {
    testDb = new VaultDatabase(`vault_t3_${Math.random().toString(36).slice(2)}`);
    searchEngine = new VaultSearchEngine(testDb);
  });

  afterEach(async () => {
    await testDb.delete();
  });

  // =========================================================================
  // Combination 1: Capture -> Redaction -> Code ZIP Extraction & Verification
  // =========================================================================
  it('T3-CF-01: Capture -> Secret Redaction -> Code ZIP Artifact Extraction -> Manifest Integrity', async () => {
    const mockAws = ['AKIA', 'IOSFODNN7EXAMPLE'].join('');
    const mockOpenAi = ['sk', 'proj', '1234567890abcdef1234567890abcdef'].join('-');

    const rawConversation: Conversation = {
      id: 'conv_code_zip_combo',
      platform: 'chatgpt',
      externalId: 'chatgpt_cloud_sec',
      url: 'https://chatgpt.com/c/chatgpt_cloud_sec',
      title: 'Cloud Security Audit & S3 Sync',
      model: 'GPT-4o',
      folderId: null,
      tags: ['security', 'cloud'],
      pinned: false,
      createdAt: '2026-11-21T10:00:00.000Z',
      updatedAt: '2026-11-21T10:15:00.000Z',
      hasCode: true,
      messages: [
        {
          id: 'turn_1',
          role: 'user',
          contentMarkdown: `Deploy cloud scripts with access key ${mockAws}.`,
          timestamp: '2026-11-21T10:00:00.000Z',
          codeBlocks: [],
        },
        {
          id: 'turn_2',
          role: 'assistant',
          contentMarkdown: 'Here are the bash script and python sync script.',
          timestamp: '2026-11-21T10:01:00.000Z',
          codeBlocks: [
            {
              language: 'bash',
              filename: 'deploy.sh',
              code: `#!/usr/bin/env bash\nexport AWS_KEY="${mockAws}"\naws s3 sync . s3://my-bucket`,
            },
            {
              language: 'python',
              filename: 'sync.py',
              code: `import boto3\n# Secret ${mockOpenAi}\nprint("Syncing data")`,
            },
          ],
        },
      ],
    };

    // 1. Redact secrets from conversation
    const { conversation: redactedConv, redactionCount } = redactConversation(rawConversation);
    expect(redactionCount).toBeGreaterThanOrEqual(2);

    // 2. Extract code artifacts from redacted conversation
    const artifacts = extractConversationArtifacts(redactedConv);
    expect(artifacts).toHaveLength(2);
    expect(artifacts[0]?.filename).toBe('deploy.sh');
    expect(artifacts[0]?.code).not.toContain(mockAws);
    expect(artifacts[0]?.code).toContain('[REDACTED_AWS_KEY]');
    expect(artifacts[1]?.filename).toBe('sync.py');
    expect(artifacts[1]?.code).not.toContain('sk-proj-');

    // 3. Build ZIP archive
    const { blob, filename } = await buildArtifactsZipBlob(redactedConv, artifacts);
    expect(filename).toContain('.zip');
    expect(blob.size).toBeGreaterThan(0);

    // 4. Verify ZIP content and manifest
    const zip = await JSZip.loadAsync(blob);
    const files = Object.keys(zip.files);
    const manifestFile = files.find((f) => f.endsWith('vaultai-manifest.json'));
    expect(manifestFile).toBeDefined();

    const manifestContent = await zip.file(manifestFile!)!.async('string');
    const parsedManifest = JSON.parse(manifestContent);
    expect(parsedManifest.title).toBe('Cloud Security Audit & S3 Sync');
    expect(parsedManifest.platform).toBe('chatgpt');
    expect(parsedManifest.files).toHaveLength(2);

    const deployFile = files.find((f) => f.endsWith('deploy.sh'));
    expect(deployFile).toBeDefined();
    const deployContent = await zip.file(deployFile!)!.async('string');
    expect(deployContent).toContain('[REDACTED_AWS_KEY]');
    expect(deployContent).not.toContain(mockAws);
  });

  // =========================================================================
  // Combination 2: Multi-Platform Ingestion -> Dexie -> MiniSearch Multi-Filter
  // =========================================================================
  it('T3-CF-02: Multi-Platform Ingestion -> Folder Allocation -> MiniSearch Multi-Criteria Filtering', async () => {
    // Create folders
    const backendFolder = await createFolder('Backend Engineering', null, testDb);
    const mlFolder = await createFolder('Machine Learning', null, testDb);

    const now = new Date().toISOString();

    // Ingest Claude conversation
    const claudeConv = await upsertConversation(
      {
        platform: 'claude',
        externalId: 'claude-rust-grpc',
        url: 'https://claude.ai/chat/claude-rust-grpc',
        title: 'High Performance Rust gRPC Service',
        model: 'Claude 3.7 Sonnet',
        hasCode: true,
        messages: [
          {
            id: 'm1',
            role: 'assistant',
            contentMarkdown: 'Tonic and Tokio provide async gRPC in Rust.',
            timestamp: now,
            codeBlocks: [{ language: 'rust', code: 'async fn serve() {}' }],
          },
        ],
      },
      testDb,
    );

    // Ingest Gemini conversation
    const geminiConv = await upsertConversation(
      {
        platform: 'gemini',
        externalId: 'gemini-torch-compile',
        url: 'https://gemini.google.com/app/gemini-torch-compile',
        title: 'PyTorch torch.compile Performance',
        model: 'Gemini 2.5 Pro',
        hasCode: true,
        messages: [
          {
            id: 'm1',
            role: 'assistant',
            contentMarkdown: 'TorchInductor generates fused Triton kernels.',
            timestamp: now,
            codeBlocks: [{ language: 'python', code: 'model = torch.compile(raw_model)' }],
          },
        ],
      },
      testDb,
    );

    // Ingest DeepSeek conversation
    const deepseekConv = await upsertConversation(
      {
        platform: 'deepseek',
        externalId: 'deepseek-rl-ppo',
        url: 'https://chat.deepseek.com/chat/deepseek-rl-ppo',
        title: 'DeepSeek-R1 Reinforcement Learning PPO',
        model: 'DeepSeek-R1',
        hasCode: false,
        messages: [
          {
            id: 'm1',
            role: 'assistant',
            contentMarkdown: 'Group Relative Policy Optimization eliminates critic models.',
            timestamp: now,
            codeBlocks: [],
          },
        ],
      },
      testDb,
    );

    // Assign folders and tags in Dexie
    await testDb.conversations.update(claudeConv.conversation.id, {
      folderId: backendFolder.id,
      tags: ['rust', 'grpc', 'networking'],
    });
    await testDb.conversations.update(geminiConv.conversation.id, {
      folderId: mlFolder.id,
      tags: ['python', 'pytorch', 'gpu'],
    });
    await testDb.conversations.update(deepseekConv.conversation.id, {
      folderId: mlFolder.id,
      tags: ['rl', 'deepseek', 'gpu'],
    });

    // Index all 3 in MiniSearch
    const allConvs = await testDb.conversations.toArray();
    for (const conv of allConvs) {
      await searchEngine.upsertDocument(conv);
    }

    // Query 1: Filter by ML folder
    const mlResults = await searchEngine.search('', { folderId: mlFolder.id });
    expect(mlResults).toHaveLength(2);

    // Query 2: Filter by ML folder + hasCodeOnly
    const mlCodeResults = await searchEngine.search('', {
      folderId: mlFolder.id,
      hasCodeOnly: true,
    });
    expect(mlCodeResults).toHaveLength(1);
    expect(mlCodeResults[0]?.platform).toBe('gemini');

    // Query 3: Filter by tag 'gpu'
    const gpuResults = await searchEngine.search('', { tag: 'gpu' });
    expect(gpuResults).toHaveLength(2);

    // Query 4: Search query + platform filter
    const rustResults = await searchEngine.search('Rust', { platform: 'claude' });
    expect(rustResults).toHaveLength(1);
    expect(rustResults[0]?.id).toBe(claudeConv.conversation.id);
  });

  // =========================================================================
  // Combination 3: Ingestion -> Re-Capture (Preserve User Edits) -> Search
  // =========================================================================
  it('T3-CF-03: Ingestion -> User Tag/Folder Customization -> Stream Re-Capture -> Tag Preservation & Search Retrieval', async () => {
    const folder = await createFolder('Algorithms', null, testDb);
    const now = new Date().toISOString();

    // Initial capture (turn 1 only)
    const initial = await upsertConversation(
      {
        platform: 'chatgpt',
        externalId: 'math_cpp_stream',
        url: 'https://chatgpt.com/c/math_cpp_stream',
        title: 'C++ Fast Fourier Transform',
        model: 'GPT-4o',
        hasCode: true,
        messages: [
          {
            id: 'm1',
            role: 'user',
            contentMarkdown: 'How do we compute FFT in C++20 with std::complex?',
            timestamp: now,
            codeBlocks: [],
          },
        ],
      },
      testDb,
    );

    // User organizes conversation
    await testDb.conversations.update(initial.conversation.id, {
      folderId: folder.id,
      tags: ['cpp', 'math', 'fft'],
      pinned: true,
    });

    // Re-capture conversation with streaming response appended
    const updated = await upsertConversation(
      {
        platform: 'chatgpt',
        externalId: 'math_cpp_stream',
        url: 'https://chatgpt.com/c/math_cpp_stream',
        title: 'C++ Fast Fourier Transform and Math',
        model: 'GPT-4o',
        hasCode: true,
        messages: [
          {
            id: 'm1',
            role: 'user',
            contentMarkdown: 'How do we compute FFT in C++20 with std::complex?',
            timestamp: now,
            codeBlocks: [],
          },
          {
            id: 'm2',
            role: 'assistant',
            contentMarkdown: 'Cooley-Tukey algorithm runs in $O(N \\log N)$:\n```cpp\n#include <complex>\nvoid fft() {}\n```',
            timestamp: now,
            codeBlocks: [{ language: 'cpp', code: '#include <complex>\nvoid fft() {}' }],
          },
        ],
      },
      testDb,
    );

    // Assert user customization preserved
    expect(updated.isNew).toBe(false);
    expect(updated.conversation.id).toBe(initial.conversation.id);
    expect(updated.conversation.folderId).toBe(folder.id);
    expect(updated.conversation.tags).toEqual(['cpp', 'math', 'fft']);
    expect(updated.conversation.pinned).toBe(true);

    // Index in MiniSearch and search for technical tokens
    await searchEngine.upsertDocument(updated.conversation);
    const searchCpp = await searchEngine.search('C++');
    expect(searchCpp.length).toBeGreaterThan(0);
    expect(searchCpp[0]?.id).toBe(initial.conversation.id);

    const searchFft = await searchEngine.search('Cooley-Tukey');
    expect(searchFft.length).toBeGreaterThan(0);
  });

  // =========================================================================
  // Combination 4: Selective Turn Picker -> Redaction -> Context Handoff & HTML
  // =========================================================================
  it('T3-CF-04: Selective Turn Picker -> Secret Redaction -> Context Handoff & Sanitized HTML Export', () => {
    const mockAws = ['AKIA', 'IOSFODNN7EXAMPLE'].join('');
    const multiTurnConv: Conversation = {
      id: 'conv_selective_combo',
      platform: 'claude',
      externalId: 'sel-42',
      url: 'https://claude.ai/chat/sel-42',
      title: 'Database Troubleshooting Session',
      model: 'Claude 3.7 Sonnet',
      folderId: null,
      tags: ['postgres', 'troubleshooting'],
      pinned: false,
      createdAt: '2026-11-21T10:00:00.000Z',
      updatedAt: '2026-11-21T10:30:00.000Z',
      hasCode: true,
      messages: [
        {
          id: 'turn_1',
          role: 'user',
          contentMarkdown: 'Initial chit-chat, ignore this turn.',
          timestamp: '2026-11-21T10:00:00.000Z',
          codeBlocks: [],
        },
        {
          id: 'turn_2',
          role: 'assistant',
          contentMarkdown: 'Sure, how can I help today?',
          timestamp: '2026-11-21T10:01:00.000Z',
          codeBlocks: [],
        },
        {
          id: 'turn_3',
          role: 'user',
          contentMarkdown: `AWS RDS connection string with postgres://admin:${mockAws}@rds.internal:5432/db is slow.`,
          timestamp: '2026-11-21T10:10:00.000Z',
          codeBlocks: [],
        },
        {
          id: 'turn_4',
          role: 'assistant',
          contentMarkdown: 'Check connection pooling with PgBouncer:\n\n```ini\n[databases]\ndb = host=127.0.0.1 port=5432\n```',
          timestamp: '2026-11-21T10:15:00.000Z',
          codeBlocks: [{ language: 'ini', code: '[databases]\ndb = host=127.0.0.1 port=5432' }],
        },
      ],
    };

    // Export selected turns (turns 3 and 4 only) with secret redaction
    const selectedOptions = {
      selectedMessageIds: ['turn_3', 'turn_4'],
      redactSecrets: true,
    };

    // 1. Generate Context Handoff
    const handoff = generateContextHandoff(multiTurnConv, selectedOptions);
    expect(handoff).not.toContain('Initial chit-chat');
    expect(handoff).not.toContain(mockAws);
    expect(handoff).toContain('[REDACTED_AWS_KEY]');
    expect(handoff).toContain('PgBouncer');
    expect(handoff).toContain('```ini');

    // 2. Export to Rich HTML
    const html = exportToRichHtml(multiTurnConv, selectedOptions);
    expect(html).not.toContain('Initial chit-chat');
    expect(html).not.toContain(mockAws);
    expect(html).toContain('[REDACTED_AWS_KEY]');
    expect(html).toContain('data-lang="ini"');

    // 3. Export to Markdown
    const md = exportToMarkdown(multiTurnConv, selectedOptions);
    expect(md).not.toContain('Initial chit-chat');
    expect(md).not.toContain(mockAws);
    expect(md).toContain('[REDACTED_AWS_KEY]');
    expect(md).toContain('turns: 2');
  });

  // =========================================================================
  // Combination 5: Full Encrypted Backup -> Purge -> Decryption & Restoration
  // =========================================================================
  it('T3-CF-05: Full Encrypted Vault Backup -> Database Wipe -> Decryption Restoration -> Search Consistency', async () => {
    // 1. Seed database with conversations and folders
    const f1 = await createFolder('Frontend', null, testDb);
    const f2 = await createFolder('Backend', null, testDb);

    const now = new Date().toISOString();
    const c1 = await upsertConversation(
      {
        platform: 'claude',
        externalId: 'b-1',
        url: 'https://claude.ai/chat/b-1',
        title: 'React 19 Server Components',
        model: 'Claude 3.7 Sonnet',
        hasCode: true,
        messages: [
          {
            id: 'm1',
            role: 'assistant',
            contentMarkdown: 'Server actions execute on server.',
            timestamp: now,
            codeBlocks: [{ language: 'typescript', code: '"use server";' }],
          },
        ],
      },
      testDb,
    );
    await testDb.conversations.update(c1.conversation.id, { folderId: f1.id, tags: ['react', 'nextjs'] });

    const c2 = await upsertConversation(
      {
        platform: 'chatgpt',
        externalId: 'b-2',
        url: 'https://chatgpt.com/c/b-2',
        title: 'PostgreSQL Connection Pooling',
        model: 'GPT-4o',
        hasCode: false,
        messages: [
          {
            id: 'm2',
            role: 'assistant',
            contentMarkdown: 'PgBouncer session vs transaction mode.',
            timestamp: now,
            codeBlocks: [],
          },
        ],
      },
      testDb,
    );
    await testDb.conversations.update(c2.conversation.id, { folderId: f2.id, tags: ['postgres', 'db'] });

    // 2. Create encrypted backup
    const convsBefore = await testDb.conversations.toArray();
    const foldersBefore = await testDb.folders.toArray();
    const passphrase = 'SuperSecretVaultKey2026!';

    const envelope = await encryptVaultBackup(
      { conversations: convsBefore, folders: foldersBefore },
      passphrase,
    );
    expect(envelope.cipher).toBe('AES-256-GCM');
    expect(envelope.ciphertextBase64).toBeTruthy();

    // 3. Test wrong passphrase rejection
    await expect(decryptVaultBackup(envelope, 'WrongPassphrase!')).rejects.toThrow(
      /Decryption failed/,
    );

    // 4. Wipe database completely
    await testDb.conversations.clear();
    await testDb.folders.clear();
    const emptyConvs = await testDb.conversations.toArray();
    expect(emptyConvs).toHaveLength(0);

    // 5. Decrypt and restore
    const restored = await decryptVaultBackup(envelope, passphrase);
    expect(restored.conversations).toHaveLength(2);
    expect(restored.folders).toHaveLength(2);

    await testDb.folders.bulkAdd(restored.folders);
    await testDb.conversations.bulkAdd(restored.conversations);

    const convsAfter = await testDb.conversations.toArray();
    expect(convsAfter).toHaveLength(2);

    // 6. Verify restored search index
    for (const conv of convsAfter) {
      await searchEngine.upsertDocument(conv);
    }

    const searchReact = await searchEngine.search('Server Components');
    expect(searchReact).toHaveLength(1);
    expect(searchReact[0]?.platform).toBe('claude');

    const searchPg = await searchEngine.search('PgBouncer');
    expect(searchPg).toHaveLength(1);
    expect(searchPg[0]?.platform).toBe('chatgpt');

    const allTags = await listAllTags(testDb);
    expect(allTags.sort()).toEqual(['db', 'nextjs', 'postgres', 'react'].sort());
  }, 15_000);
});
