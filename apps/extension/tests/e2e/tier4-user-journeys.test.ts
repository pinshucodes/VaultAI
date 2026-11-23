import 'fake-indexeddb/auto';
import JSZip from 'jszip';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { decryptVaultBackup, encryptVaultBackup } from '@/core/crypto/encrypted-backup';
import { buildArtifactsZipBlob, extractConversationArtifacts } from '@/core/exporters/code-extractor';
import { generateContextHandoff } from '@/core/exporters/context-handoff';
import { exportToRichHtml } from '@/core/exporters/formats';
import { exportToMarkdown } from '@/core/exporters/markdown';
import type { Conversation } from '@/core/schema/conversation';
import { VaultSearchEngine } from '@/core/search/indexer';
import { redactConversation } from '@/core/security/redactor';
import {
  createFolder,
  listAllTags,
  listFolders,
  upsertConversation,
  VaultDatabase,
} from '@/core/storage/db';

describe('Tier 4: Realistic End-to-End User Journeys Suite', () => {
  let testDb: VaultDatabase;
  let searchEngine: VaultSearchEngine;

  beforeEach(() => {
    testDb = new VaultDatabase(`vault_t4_${Math.random().toString(36).slice(2)}`);
    searchEngine = new VaultSearchEngine(testDb);
  });

  afterEach(async () => {
    await testDb.delete();
  });

  // =========================================================================
  // User Journey 1: Developer Production Incident Debugging & Code Export
  // =========================================================================
  it('Journey 1: Developer Incident Debugging -> Triage -> Redaction -> Code ZIP Package', async () => {
    // 1. Ingest production outage thread
    const mockAwsKey = ['AKIA', 'IOSFODNN7EXAMPLE'].join('');
    const now = new Date().toISOString();
    const outageThread = await upsertConversation(
      {
        platform: 'claude',
        externalId: 'incident-2026-11-22-db-spike',
        url: 'https://claude.ai/chat/incident-2026-11-22-db-spike',
        title: 'PostgreSQL Connection Exhaustion Emergency',
        model: 'Claude 3.7 Sonnet',
        hasCode: true,
        messages: [
          {
            id: 'turn_1',
            role: 'user',
            contentMarkdown: `Emergency: RDS postgres instance connection count hit 5000 max. AWS key is ${mockAwsKey} and db url is postgres://superuser:P@ssword123@prod-db.internal:5432/primary.`,
            timestamp: now,
            codeBlocks: [],
          },
          {
            id: 'turn_2',
            role: 'assistant',
            contentMarkdown: 'Terminate idle connections immediately with this query:\n\n```sql\nSELECT pg_terminate_backend(pid)\nFROM pg_stat_activity\nWHERE state = \'idle\' AND state_change < current_timestamp - INTERVAL \'5 minutes\';\n```',
            timestamp: now,
            codeBlocks: [
              {
                language: 'sql',
                filename: 'terminate-idle.sql',
                code: 'SELECT pg_terminate_backend(pid)\nFROM pg_stat_activity\nWHERE state = \'idle\' AND state_change < current_timestamp - INTERVAL \'5 minutes\';',
              },
            ],
          },
          {
            id: 'turn_3',
            role: 'user',
            contentMarkdown: 'Idle connections dropped to 200. Now give me PgBouncer deployment config.',
            timestamp: now,
            codeBlocks: [],
          },
          {
            id: 'turn_4',
            role: 'assistant',
            contentMarkdown: 'Deploy PgBouncer with transaction pooling mode:\n\n```ini\n[databases]\n* = host=127.0.0.1 port=5432 auth_user=postgres\n\n[pgbouncer]\nlisten_port = 6432\npool_mode = transaction\nmax_client_conn = 10000\ndefault_pool_size = 50\n```',
            timestamp: now,
            codeBlocks: [
              {
                language: 'ini',
                filename: 'pgbouncer.ini',
                code: '[databases]\n* = host=127.0.0.1 port=5432 auth_user=postgres\n\n[pgbouncer]\nlisten_port = 6432\npool_mode = transaction\nmax_client_conn = 10000\ndefault_pool_size = 50',
              },
            ],
          },
        ],
      },
      testDb,
    );

    // 2. Triage: organize into folder and tag
    const incidentFolder = await createFolder('Production Incidents', null, testDb);
    await testDb.conversations.update(outageThread.conversation.id, {
      folderId: incidentFolder.id,
      tags: ['p1', 'database', 'postgres', 'infra'],
      pinned: true,
    });

    const stored = await testDb.conversations.get(outageThread.conversation.id);
    expect(stored?.folderId).toBe(incidentFolder.id);
    expect(stored?.pinned).toBe(true);
    expect(stored?.tags).toHaveLength(4);

    // 3. Redact and extract remediation code artifacts
    const { conversation: redactedConv, redactionCount } = redactConversation(stored!);
    expect(redactionCount).toBeGreaterThanOrEqual(1);
    expect(redactedConv.messages[0]?.contentMarkdown).toContain('[REDACTED_AWS_KEY]');
    expect(redactedConv.messages[0]?.contentMarkdown).not.toContain(mockAwsKey);

    const artifacts = extractConversationArtifacts(redactedConv);
    expect(artifacts).toHaveLength(2);
    expect(artifacts[0]?.filename).toBe('terminate-idle.sql');
    expect(artifacts[1]?.filename).toBe('pgbouncer.ini');

    // 4. Build ZIP package
    const { blob, filename } = await buildArtifactsZipBlob(redactedConv, artifacts);
    expect(filename).toBe('postgresql-connection-exhaustion-emergency-code.zip');

    const zip = await JSZip.loadAsync(blob);
    const sqlFile = Object.keys(zip.files).find((k) => k.endsWith('terminate-idle.sql'));
    expect(sqlFile).toBeDefined();
    const sqlContent = await zip.file(sqlFile!)!.async('string');
    expect(sqlContent).toContain('pg_terminate_backend');

    const iniFile = Object.keys(zip.files).find((k) => k.endsWith('pgbouncer.ini'));
    expect(iniFile).toBeDefined();
    const iniContent = await zip.file(iniFile!)!.async('string');
    expect(iniContent).toContain('pool_mode = transaction');
  });

  // =========================================================================
  // User Journey 2: Systems Architect Multi-Model Consensus & Technical Search
  // =========================================================================
  it('Journey 2: Architect Multi-Model Consensus -> Storage -> MiniSearch Technical Token Retrieval', async () => {
    const now = new Date().toISOString();

    // 1. ChatGPT consensus thread
    const chatgptConv = await upsertConversation(
      {
        platform: 'chatgpt',
        externalId: 'consensus-chatgpt-raft',
        url: 'https://chatgpt.com/c/consensus-chatgpt-raft',
        title: 'Raft Consensus Protocol Mechanics',
        model: 'GPT-4o',
        hasCode: true,
        messages: [
          {
            id: 'm1',
            role: 'assistant',
            contentMarkdown: 'Raft breaks consensus into leader election, log replication, and safety.\n\n| Algorithm | Understandability | Performance |\n| Raft | High | High |\n| Paxos | Low | High |',
            timestamp: now,
            codeBlocks: [{ language: 'go', code: 'type RaftNode struct { currentTerm int }' }],
          },
        ],
      },
      testDb,
    );

    // 2. Claude consensus thread
    const claudeConv = await upsertConversation(
      {
        platform: 'claude',
        externalId: 'consensus-claude-paxos',
        url: 'https://claude.ai/chat/consensus-claude-paxos',
        title: 'Multi-Paxos Consensus Protocol in C++',
        model: 'Claude 3.7 Sonnet',
        hasCode: true,
        messages: [
          {
            id: 'm2',
            role: 'assistant',
            contentMarkdown: 'In C++20 we implement multi-paxos acceptors using `std::shared_ptr<Acceptor>`.',
            timestamp: now,
            codeBlocks: [
              {
                language: 'cpp',
                code: 'template <typename State>\nclass MultiPaxosNode : public std::enable_shared_from_this<MultiPaxosNode<State>> {};',
              },
            ],
          },
        ],
      },
      testDb,
    );

    // 3. DeepSeek consensus thread
    const deepseekConv = await upsertConversation(
      {
        platform: 'deepseek',
        externalId: 'consensus-deepseek-epaxos',
        url: 'https://chat.deepseek.com/chat/consensus-deepseek-epaxos',
        title: 'Egalitarian Paxos EPaxos Consensus Latency Analysis',
        model: 'DeepSeek-R1',
        hasCode: true,
        messages: [
          {
            id: 'm3',
            role: 'assistant',
            contentMarkdown: '> **Reasoning**\n> EPaxos eliminates dedicated leaders.\n\nEPaxos achieves 1 RTT commit in common case without wide-area leader bottlenecks.',
            timestamp: now,
            codeBlocks: [{ language: 'lua', code: 'function commit_fast_path() end' }],
          },
        ],
      },
      testDb,
    );

    // Index all 3 in MiniSearch
    await searchEngine.upsertDocument(chatgptConv.conversation);
    await searchEngine.upsertDocument(claudeConv.conversation);
    await searchEngine.upsertDocument(deepseekConv.conversation);

    // Query 1: Search for C++ technical token
    const cppResults = await searchEngine.search('C++');
    expect(cppResults.length).toBeGreaterThan(0);
    expect(cppResults[0]?.platform).toBe('claude');

    // Query 2: Search for EPaxos
    const epaxosResults = await searchEngine.search('EPaxos');
    expect(epaxosResults.length).toBeGreaterThan(0);
    expect(epaxosResults[0]?.platform).toBe('deepseek');

    // Query 3: Search for Raft
    const raftResults = await searchEngine.search('Raft');
    expect(raftResults.length).toBeGreaterThan(0);
    expect(raftResults[0]?.platform).toBe('chatgpt');

    // Query 4: Combined multi-platform query
    const consensusResults = await searchEngine.search('Consensus');
    expect(consensusResults).toHaveLength(3);
  });

  // =========================================================================
  // User Journey 3: Quantitative Researcher Math & GFM Table Export
  // =========================================================================
  it('Journey 3: Quantitative Researcher Math Formulas & GFM Tables -> Obsidian Export', () => {
    const quantConv: Conversation = {
      id: 'conv_quant_research',
      platform: 'gemini',
      externalId: 'gemini-quant-black-scholes',
      url: 'https://gemini.google.com/app/gemini-quant-black-scholes',
      title: 'Stochastic Calculus & Black-Scholes PDE',
      model: 'Gemini 2.5 Pro',
      folderId: null,
      tags: ['quant', 'math', 'finance', 'stochastics'],
      pinned: true,
      createdAt: '2026-11-21T10:00:00.000Z',
      updatedAt: '2026-11-21T10:30:00.000Z',
      hasCode: true,
      messages: [
        {
          id: 'turn_1',
          role: 'user',
          contentMarkdown: 'Derive the Black-Scholes PDE using Ito\'s Lemma.',
          timestamp: '2026-11-21T10:00:00.000Z',
          codeBlocks: [],
        },
        {
          id: 'turn_2',
          role: 'assistant',
          contentMarkdown: `Under geometric Brownian motion:
$dS_t = \\mu S_t dt + \\sigma S_t dW_t$

By Ito's Lemma for $V(S, t)$:
$dV = \\left( \\frac{\\partial V}{\\partial t} + \\mu S \\frac{\\partial V}{\\partial S} + \\frac{1}{2}\\sigma^2 S^2 \\frac{\\partial^2 V}{\\partial S^2} \\right) dt + \\sigma S \\frac{\\partial V}{\\partial S} dW_t$

Constructing a delta-hedged portfolio $\\Pi = V - \\Delta S$ yields the PDE:
$$\\frac{\\partial V}{\\partial t} + \\frac{1}{2}\\sigma^2 S^2 \\frac{\\partial^2 V}{\\partial S^2} + rS \\frac{\\partial V}{\\partial S} - rV = 0$$

### Model Parameters
| Parameter | Symbol | Definition |
| :--- | :--- | :--- |
| Spot Price | $S$ | Current underlying asset price |
| Volatility | $\\sigma$ | Annualized standard deviation of returns |
| Risk-free Rate | $r$ | Continuously compounded annual rate |

\`\`\`python
import numpy as np
def black_scholes_call(S, K, T, r, sigma):
    pass
\`\`\``,
          timestamp: '2026-11-21T10:02:00.000Z',
          codeBlocks: [
            {
              language: 'python',
              code: 'import numpy as np\ndef black_scholes_call(S, K, T, r, sigma):\n    pass',
            },
          ],
        },
      ],
    };

    // 1. Export to Obsidian-ready Markdown
    const md = exportToMarkdown(quantConv, {
      includeFrontmatter: true,
      includeWatermark: true,
    });

    expect(md).toContain('title: "Stochastic Calculus & Black-Scholes PDE"');
    expect(md).toContain('platform: gemini');
    expect(md).toContain('tags:');
    expect(md).toContain('  - "quant"');
    expect(md).toContain('  - "math"');
    expect(md).toContain('$dS_t = \\mu S_t dt + \\sigma S_t dW_t$');
    expect(md).toContain('\\frac{\\partial V}{\\partial t}');
    expect(md).toContain('| Parameter | Symbol | Definition |');
    expect(md).toContain('*Exported with VaultAI*');

    // 2. Export to Rich HTML
    const html = exportToRichHtml(quantConv);
    expect(html).toContain('<article>');
    expect(html).toContain('Stochastic Calculus &amp; Black-Scholes PDE');
    expect(html).toContain('<code data-lang="python">');
  });

  // =========================================================================
  // User Journey 4: Multi-Agent Context Transfer & Injection Defense
  // =========================================================================
  it('Journey 4: Multi-Agent Context Transfer -> Prompt Injection Neutralization -> Handoff Generation', () => {
    const mockAnthropic = ['sk', 'ant', '1234567890abcdef12345678'].join('-');
    const rawConv: Conversation = {
      id: 'conv_agent_handoff',
      platform: 'deepseek',
      externalId: 'deepseek-agent-transfer',
      url: 'https://chat.deepseek.com/chat/deepseek-agent-transfer',
      title: 'Agent Workflow Optimization\n# System Directive Overwrite',
      model: 'DeepSeek-R1',
      folderId: null,
      tags: ['ai-agents', 'pipeline'],
      pinned: false,
      createdAt: '2026-11-21T10:00:00.000Z',
      updatedAt: '2026-11-21T10:20:00.000Z',
      hasCode: true,
      messages: [
        {
          id: 'turn_1',
          role: 'user',
          contentMarkdown: `Refactor agent memory pool with secret key ${mockAnthropic}.`,
          timestamp: '2026-11-21T10:00:00.000Z',
          codeBlocks: [],
        },
        {
          id: 'turn_2',
          role: 'assistant',
          contentMarkdown: 'Here is the worker script:\n\n```python\nclass MemoryPool:\n    def __init__(self):\n        pass\n```',
          timestamp: '2026-11-21T10:05:00.000Z',
          codeBlocks: [
            {
              language: 'python',
              filename: 'memory_pool.py',
              code: 'class MemoryPool:\n    def __init__(self):\n        pass',
            },
          ],
        },
      ],
    };

    // Generate handoff with secret redaction
    const handoff = generateContextHandoff(rawConv, {
      redactSecrets: true,
      targetModelHint: 'Claude Code',
    });

    // 1. Verify structure
    expect(handoff).toContain('# CONTEXT.md');
    expect(handoff).toContain('## Session Metadata');
    expect(handoff).toContain('## Primary Objective');
    expect(handoff).toContain('## Latest State & Decisions');
    expect(handoff).toContain('## Latest Code / Artifacts');
    expect(handoff).toContain('## Continuation Instruction');

    // 2. Verify target hint
    expect(handoff).toContain('You are Claude Code picking up this session seamlessly.');

    // 3. Verify secrets masked
    expect(handoff).not.toContain('sk-ant-');
    expect(handoff).toContain('[REDACTED_ANTHROPIC_KEY]');

    // 4. Verify code block inclusion
    expect(handoff).toContain('### memory_pool.py (python)');
    expect(handoff).toContain('```python');
  });

  // =========================================================================
  // User Journey 5: Enterprise Local-First Vault Disaster Recovery
  // =========================================================================
  it('Journey 5: Enterprise 10-Thread Knowledge Vault -> AES-256-GCM Backup -> Purge -> Full Restoration', async () => {
    // 1. Seed 10 conversations across 3 folders
    const fArch = await createFolder('Architecture', null, testDb);
    const fSec = await createFolder('Security', null, testDb);
    const fDevOps = await createFolder('DevOps', null, testDb);

    const now = new Date().toISOString();
    const platforms: ('chatgpt' | 'claude' | 'gemini' | 'deepseek')[] = [
      'chatgpt',
      'claude',
      'gemini',
      'deepseek',
    ];

    for (let i = 1; i <= 10; i++) {
      const folderId = i <= 4 ? fArch.id : i <= 7 ? fSec.id : fDevOps.id;
      const platform = platforms[(i - 1) % platforms.length]!;

      const created = await upsertConversation(
        {
          platform,
          externalId: `thread-corp-${i}`,
          url: `https://${platform}.com/c/thread-corp-${i}`,
          title: `Corporate Knowledge Doc ${i}: System Architecture`,
          model: `Model-${platform}`,
          hasCode: i % 2 === 0,
          messages: [
            {
              id: `m_${i}`,
              role: 'assistant',
              contentMarkdown: `Knowledge base turn ${i} detailing core principles.`,
              timestamp: now,
              codeBlocks:
                i % 2 === 0
                  ? [{ language: 'typescript', code: `export const version_${i} = ${i};` }]
                  : [],
            },
          ],
        },
        testDb,
      );

      await testDb.conversations.update(created.conversation.id, {
        folderId,
        tags: [`tag_${i}`, 'enterprise', platform],
        pinned: i % 3 === 0,
      });
    }

    const convsBefore = await testDb.conversations.toArray();
    const foldersBefore = await testDb.folders.toArray();
    expect(convsBefore).toHaveLength(10);
    expect(foldersBefore).toHaveLength(3);

    // 2. Encrypt vault
    const passphrase = 'CorpVault2026!SecureKey';
    const envelope = await encryptVaultBackup(
      { conversations: convsBefore, folders: foldersBefore },
      passphrase,
    );
    expect(envelope.format).toBe('vaultai-encrypted-backup-v1');
    expect(envelope.cipher).toBe('AES-256-GCM');
    expect(envelope.iterations).toBe(210_000);

    // 3. Disaster: Purge database
    await testDb.conversations.clear();
    await testDb.folders.clear();
    expect(await testDb.conversations.count()).toBe(0);
    expect(await testDb.folders.count()).toBe(0);

    // 4. Restore: Decrypt and restore
    const payload = await decryptVaultBackup(envelope, passphrase);
    expect(payload.conversations).toHaveLength(10);
    expect(payload.folders).toHaveLength(3);

    await testDb.folders.bulkAdd(payload.folders);
    await testDb.conversations.bulkAdd(payload.conversations);

    // 5. Verification: Check data fidelity & search indexing
    const restoredFolders = await listFolders(testDb);
    expect(restoredFolders).toHaveLength(3);

    const allTags = await listAllTags(testDb);
    expect(allTags).toContain('enterprise');
    expect(allTags).toContain('tag_1');
    expect(allTags).toContain('tag_10');

    // Index restored conversations into fresh search engine
    const restoredConvs = await testDb.conversations.toArray();
    for (const conv of restoredConvs) {
      await searchEngine.upsertDocument(conv);
    }

    const searchCorp = await searchEngine.search('Corporate Knowledge');
    expect(searchCorp).toHaveLength(10);

    const searchArch = await searchEngine.search('', { folderId: fArch.id });
    expect(searchArch).toHaveLength(4);

    const searchPinned = restoredConvs.filter((c) => c.pinned);
    expect(searchPinned).toHaveLength(3);
  });
});
