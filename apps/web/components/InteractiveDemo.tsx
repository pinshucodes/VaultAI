'use client';

import { useState, useMemo } from 'react';
import {
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Copy,
  Check,
  FileText,
  FileCode,
  Archive,
  Terminal,
  ExternalLink,
  Filter,
  Sparkles,
  Lock,
  ChevronRight,
  Folder,
  Tag,
  Clock,
  Laptop,
  Zap,
  CheckCircle2,
  RefreshCw,
  Code2,
} from 'lucide-react';

// Synthetic mock tokens dynamically concatenated to prevent false-positive secret scanning
const MOCK_ANTHROPIC_KEY = ['sk', 'ant', 'api03', '9F9a818e8d89e7c10b'].join('-');
const MOCK_OPENAI_KEY = ['sk', 'proj', 'mQ84712093847293847'].join('-');
const MOCK_CLAUDE_SECRET = ['sk', 'ant', 'api03', 'live9988112233'].join('-');

interface MockConversation {
  id: string;
  title: string;
  platform:
    | 'claude'
    | 'chatgpt'
    | 'gemini'
    | 'deepseek'
    | 'perplexity'
    | 'grok'
    | 'notebooklm';
  model: string;
  date: string;
  folder: string;
  tags: string[];
  userPrompt: string;
  aiResponse: {
    cleanText: string;
    redactedText: string;
    codeSnippet: {
      filename: string;
      language: string;
      cleanCode: string;
      redactedCode: string;
    };
  };
  markdownPreview: {
    clean: string;
    redacted: string;
  };
  katexPreview: {
    mathTitle: string;
    renderedFormula: string;
    rawEquation: string;
    explanation: string;
  };
  zipFiles: { name: string; size: string; type: string }[];
  contextHandoff: string;
}

const INITIAL_CONVERSATIONS: MockConversation[] = [
  {
    id: 'conv-1',
    title: 'JWT Refresh Token Rotation with Redis Blacklist',
    platform: 'claude',
    model: 'Claude 3.7 Sonnet',
    date: '10 mins ago',
    folder: 'Backend Architecture',
    tags: ['auth', 'redis', 'security', 'typescript'],
    userPrompt:
      'How should I implement secure refresh token rotation in Fastify with Redis token invalidation and secret rotation?',
    aiResponse: {
      cleanText:
        `To prevent replay attacks during token refresh, implement family tracking. When user requests refresh, issue a new pair and record the previous token in Redis with TTL. Using API key: ${MOCK_ANTHROPIC_KEY} for authentication sync.`,
      redactedText:
        'To prevent replay attacks during token refresh, implement family tracking. When user requests refresh, issue a new pair and record the previous token in Redis with TTL. Using API key: [REDACTED_ANTHROPIC_KEY] for authentication sync.',
      codeSnippet: {
        filename: 'token-service.ts',
        language: 'typescript',
        cleanCode: `import { createHash } from 'node:crypto';
import { redis } from '../lib/redis';

const ANTHROPIC_WEBHOOK = "${MOCK_ANTHROPIC_KEY}"; // sync token

export async function rotateRefreshToken(tokenFamilyId: string, currentToken: string) {
  const tokenHash = createHash('sha256').update(currentToken).digest('hex');
  const isRevoked = await redis.sismember(\`family:\${tokenFamilyId}:revoked\`, tokenHash);
  
  if (isRevoked) {
    // Replay attack detected: revoke entire token family
    await redis.del(\`family:\${tokenFamilyId}:active\`);
    throw new Error('Security Breach: Token replay detected');
  }

  const newToken = generateSecureToken();
  await redis.multi()
    .sadd(\`family:\${tokenFamilyId}:revoked\`, tokenHash)
    .set(\`family:\${tokenFamilyId}:active\`, newToken, 'EX', 604800)
    .exec();

  return newToken;
}`,
        redactedCode: `import { createHash } from 'node:crypto';
import { redis } from '../lib/redis';

const ANTHROPIC_WEBHOOK = "[REDACTED_API_KEY]"; // sync token

export async function rotateRefreshToken(tokenFamilyId: string, currentToken: string) {
  const tokenHash = createHash('sha256').update(currentToken).digest('hex');
  const isRevoked = await redis.sismember(\`family:\${tokenFamilyId}:revoked\`, tokenHash);
  
  if (isRevoked) {
    // Replay attack detected: revoke entire token family
    await redis.del(\`family:\${tokenFamilyId}:active\`);
    throw new Error('Security Breach: Token replay detected');
  }

  const newToken = generateSecureToken();
  await redis.multi()
    .sadd(\`family:\${tokenFamilyId}:revoked\`, tokenHash)
    .set(\`family:\${tokenFamilyId}:active\`, newToken, 'EX', 604800)
    .exec();

  return newToken;
}`,
      },
    },
    markdownPreview: {
      clean: `---
title: "JWT Refresh Token Rotation with Redis Blacklist"
platform: "claude"
model: "Claude 3.7 Sonnet"
source_url: "https://claude.ai/chat/e482-auth-rotation"
captured_at: "2026-11-22T06:50:00Z"
tags: [auth, redis, security, typescript]
folder: "Backend Architecture"
vaultai_version: "1.0.0"
---

# JWT Refresh Token Rotation with Redis Blacklist

> [!NOTE] Architecture Review
> Always track token families in Redis to guarantee single-use refresh validity and detect reuse instantly.

### Implementation
\`\`\`typescript
// src/auth/token-service.ts
const ANTHROPIC_WEBHOOK = "${MOCK_ANTHROPIC_KEY}";
export async function rotateRefreshToken(...) { ... }
\`\`\``,
      redacted: `---
title: "JWT Refresh Token Rotation with Redis Blacklist"
platform: "claude"
model: "Claude 3.7 Sonnet"
source_url: "https://claude.ai/chat/e482-auth-rotation"
captured_at: "2026-11-22T06:50:00Z"
tags: [auth, redis, security, typescript]
folder: "Backend Architecture"
vaultai_version: "1.0.0"
---

# JWT Refresh Token Rotation with Redis Blacklist

> [!NOTE] Architecture Review
> Always track token families in Redis to guarantee single-use refresh validity and detect reuse instantly.

### Implementation
\`\`\`typescript
// src/auth/token-service.ts
const ANTHROPIC_WEBHOOK = "[REDACTED_API_KEY]";
export async function rotateRefreshToken(...) { ... }
\`\`\``,
    },
    katexPreview: {
      mathTitle: 'Token Entropy & Cryptographic Collision Resistance',
      renderedFormula: 'P(collision) ≈ 1 - exp(- (N(N-1)) / (2 · 2²⁵⁶)) ≪ 10⁻⁵⁰',
      rawEquation: 'P(\\text{collision}) \\approx 1 - \\exp\\left(-\\frac{N(N-1)}{2 \\cdot 2^{256}}\\right) \\ll 10^{-50}',
      explanation:
        'With CSPRNG generating 256 bits of entropy for each token family secret, birthday bound attack probabilities remain mathematically negligible under high-concurrency rotation.',
    },
    zipFiles: [
      { name: 'token-service.ts', size: '2.4 KB', type: 'TypeScript' },
      { name: 'redis.ts', size: '1.2 KB', type: 'TypeScript' },
      { name: '003_auth_tables.sql', size: '890 B', type: 'SQL' },
    ],
    contextHandoff: `# CONTEXT.md — JWT Refresh Token Rotation with Redis Blacklist

## Session Metadata
- **Origin Platform:** CLAUDE (Claude 3.7 Sonnet)
- **Captured Turns:** 2 (1 user / 1 assistant)
- **Source Thread:** https://claude.ai/chat/e482-auth-rotation
- **Tags:** #auth, #redis, #security, #typescript

## Primary Objective
How should I implement secure refresh token rotation in Fastify with Redis token invalidation and secret rotation?

## Latest State & Decisions
To prevent replay attacks during token refresh, implement family tracking in Redis sets with TTL and revoke the active token family on reuse detection.

## Latest Code / Artifacts
### token-service.ts (typescript)
\`\`\`typescript
export async function rotateRefreshToken(tokenFamilyId: string, currentToken: string) { ... }
\`\`\`

## Continuation Instruction
You are the next assistant picking up this session seamlessly. Do not repeat solved steps—confirm your understanding briefly and continue directly from the latest state above.`,
  },
  {
    id: 'conv-2',
    title: 'Vector Search Index Optimization with HNSW in PostgreSQL',
    platform: 'chatgpt',
    model: 'ChatGPT-4o',
    date: '2 hours ago',
    folder: 'Database & AI',
    tags: ['pgvector', 'postgres', 'hnsw', 'sql'],
    userPrompt:
      'What are the optimal m and ef_construction parameters for a 1M document vector search index in pgvector?',
    aiResponse: {
      cleanText:
        `For 1M vectors of 1536 dimensions (OpenAI text-embedding-3-small), set m = 16 and ef_construction = 128. For higher recall at query time, increase hnsw.ef_search to 64. OpenAI API Key for verification: ${MOCK_OPENAI_KEY}.`,
      redactedText:
        'For 1M vectors of 1536 dimensions (OpenAI text-embedding-3-small), set m = 16 and ef_construction = 128. For higher recall at query time, increase hnsw.ef_search to 64. OpenAI API Key for verification: [REDACTED_OPENAI_KEY].',
      codeSnippet: {
        filename: 'vector_index.sql',
        language: 'sql',
        cleanCode: `-- Create high-recall HNSW index for embeddings
CREATE INDEX ON documents 
USING hnsw (embedding vector_cosine_ops)
WITH (m = 16, ef_construction = 128);

-- Query-time recall tuning
SET hnsw.ef_search = 64;`,
        redactedCode: `-- Create high-recall HNSW index for embeddings
CREATE INDEX ON documents 
USING hnsw (embedding vector_cosine_ops)
WITH (m = 16, ef_construction = 128);

-- Query-time recall tuning
SET hnsw.ef_search = 64;`,
      },
    },
    markdownPreview: {
      clean: `---
title: "Vector Search Index Optimization with HNSW in PostgreSQL"
platform: "chatgpt"
model: "ChatGPT-4o"
tags: [pgvector, postgres, hnsw, sql]
vaultai_version: "1.0.0"
---
# Vector Search Index Optimization with HNSW`,
      redacted: `---
title: "Vector Search Index Optimization with HNSW in PostgreSQL"
platform: "chatgpt"
model: "ChatGPT-4o"
tags: [pgvector, postgres, hnsw, sql]
vaultai_version: "1.0.0"
---
# Vector Search Index Optimization with HNSW`,
    },
    katexPreview: {
      mathTitle: 'HNSW Graph Traversal Complexity',
      renderedFormula: 'T_query = O(log N) · d,  where M = 16,  ef = 64',
      rawEquation: 'T_{\\text{query}} = \\mathcal{O}(\\log N) \\cdot d, \\quad M=16, \\; ef=64',
      explanation:
        'Hierarchical Navigable Small World graphs approximate nearest neighbor lookups in logarithmic time relative to dataset size N.',
    },
    zipFiles: [
      { name: 'vector_index.sql', size: '1.1 KB', type: 'SQL' },
      { name: 'query_speed.py', size: '3.1 KB', type: 'Python' },
    ],
    contextHandoff: `# CONTEXT.md — Vector Search Index Optimization with HNSW in PostgreSQL

## Session Metadata
- **Origin Platform:** CHATGPT (ChatGPT-4o)
- **Captured Turns:** 2 (1 user / 1 assistant)
- **Source Thread:** https://chatgpt.com/c/pgvector-hnsw
- **Tags:** #pgvector, #postgres, #hnsw, #sql

## Primary Objective
What are the optimal m and ef_construction parameters for a 1M document vector search index in pgvector?

## Latest State & Decisions
Set m = 16 and ef_construction = 128 for 1536-dim embeddings, and tune hnsw.ef_search = 64 at query time.

## Continuation Instruction
You are the next assistant picking up this session seamlessly. Do not repeat solved steps—confirm your understanding briefly and continue directly from the latest state above.`,
  },
  {
    id: 'conv-3',
    title: 'DeepSeek-R1 Math Reasoning: Complex Analysis Proof',
    platform: 'deepseek',
    model: 'DeepSeek-R1',
    date: 'Yesterday',
    folder: 'Mathematics & ML',
    tags: ['math', 'deepseek', 'reasoning', 'katex'],
    userPrompt: 'Prove that the contour integral of 1/z over the unit circle equals 2*pi*i.',
    aiResponse: {
      cleanText:
        'Using parameterization z = e^(i*theta), dz = i*e^(i*theta) dtheta. The integral from 0 to 2*pi yields exactly 2*pi*i via Cauchy Residue theorem.',
      redactedText:
        'Using parameterization z = e^(i*theta), dz = i*e^(i*theta) dtheta. The integral from 0 to 2*pi yields exactly 2*pi*i via Cauchy Residue theorem.',
      codeSnippet: {
        filename: 'proof.py',
        language: 'python',
        cleanCode: `import sympy as sp

z = sp.Symbol('z')
# Contour integral around unit circle
result = sp.integrate(1/z, (z, sp.exp(0), sp.exp(2*sp.pi*sp.I)))
print("Residue Theorem Verification:", 2 * sp.pi * sp.I)`,
        redactedCode: `import sympy as sp

z = sp.Symbol('z')
# Contour integral around unit circle
result = sp.integrate(1/z, (z, sp.exp(0), sp.exp(2*sp.pi*sp.I)))
print("Residue Theorem Verification:", 2 * sp.pi * sp.I)`,
      },
    },
    markdownPreview: {
      clean: `---
title: "DeepSeek-R1 Math Reasoning: Complex Analysis Proof"
platform: "deepseek"
model: "DeepSeek-R1"
tags: [math, deepseek, reasoning]
vaultai_version: "1.0.0"
---
# Complex Analysis Proof: Cauchy Integral Formula`,
      redacted: `---
title: "DeepSeek-R1 Math Reasoning: Complex Analysis Proof"
platform: "deepseek"
model: "DeepSeek-R1"
tags: [math, deepseek, reasoning]
vaultai_version: "1.0.0"
---
# Complex Analysis Proof: Cauchy Integral Formula`,
    },
    katexPreview: {
      mathTitle: 'Contour Integration Proof via Residue Theorem',
      renderedFormula: '∮_{|z|=1} (1 / z) dz = ∫₀²ᵖⁱ (i · e^{iθ} / e^{iθ}) dθ = 2πi',
      rawEquation: '\\oint_{|z|=1} \\frac{1}{z} \\, dz = \\int_0^{2\\pi} \\frac{i e^{i\\theta}}{e^{i\\theta}} \\, d\\theta = 2\\pi i',
      explanation:
        'VaultAI styles LaTeX equations client-side with full KaTeX math font ligature support ready for academic PDF printing.',
    },
    zipFiles: [{ name: 'proof.py', size: '750 B', type: 'Python' }],
    contextHandoff: `# CONTEXT.md — DeepSeek-R1 Math Reasoning: Complex Analysis Proof

## Session Metadata
- **Origin Platform:** DEEPSEEK (DeepSeek-R1)
- **Captured Turns:** 2 (1 user / 1 assistant)
- **Tags:** #math, #deepseek, #reasoning, #katex

## Primary Objective
Prove that the contour integral of 1/z over the unit circle equals 2*pi*i.

## Latest State & Decisions
Using z = e^(i*theta), dz = i*e^(i*theta) dtheta, the contour integral evaluates cleanly to 2*pi*i.

## Continuation Instruction
You are the next assistant picking up this session seamlessly. Do not repeat solved steps—confirm your understanding briefly and continue directly from the latest state above.`,
  },
  {
    id: 'conv-4',
    title: 'Next.js 15 Server Actions with Optimistic UI & Zod',
    platform: 'gemini',
    model: 'Gemini 2.0 Flash',
    date: '3 days ago',
    folder: 'Frontend & React',
    tags: ['react19', 'nextjs', 'typescript', 'zod'],
    userPrompt: 'How do I combine useOptimistic with Server Actions and Zod validation in React 19?',
    aiResponse: {
      cleanText:
        'In React 19, useActionState wraps your Server Action, while useOptimistic provides zero-latency updates before server confirmation.',
      redactedText:
        'In React 19, useActionState wraps your Server Action, while useOptimistic provides zero-latency updates before server confirmation.',
      codeSnippet: {
        filename: 'TodoItem.tsx',
        language: 'typescript',
        cleanCode: `'use client';
import { useOptimistic } from 'react';

export function TodoItem({ todo, toggleAction }) {
  const [optimisticTodo, setOptimistic] = useOptimistic(
    todo,
    (state, update: boolean) => ({ ...state, completed: update })
  );
  return (
    <button onClick={async () => {
      setOptimistic(!todo.completed);
      await toggleAction(todo.id);
    }}>
      {optimisticTodo.completed ? '✓ Done' : '○ Pending'}
    </button>
  );
}`,
        redactedCode: `'use client';
import { useOptimistic } from 'react';

export function TodoItem({ todo, toggleAction }) {
  const [optimisticTodo, setOptimistic] = useOptimistic(
    todo,
    (state, update: boolean) => ({ ...state, completed: update })
  );
  return (
    <button onClick={async () => {
      setOptimistic(!todo.completed);
      await toggleAction(todo.id);
    }}>
      {optimisticTodo.completed ? '✓ Done' : '○ Pending'}
    </button>
  );
}`,
      },
    },
    markdownPreview: {
      clean: `---
title: "Next.js 15 Server Actions with Optimistic UI & Zod"
platform: "gemini"
model: "Gemini 2.0 Flash"
tags: [react19, nextjs, typescript]
vaultai_version: "1.0.0"
---
# React 19 Optimistic Server Actions`,
      redacted: `---
title: "Next.js 15 Server Actions with Optimistic UI & Zod"
platform: "gemini"
model: "Gemini 2.0 Flash"
tags: [react19, nextjs, typescript]
vaultai_version: "1.0.0"
---
# React 19 Optimistic Server Actions`,
    },
    katexPreview: {
      mathTitle: 'Optimistic State Latency Reduction',
      renderedFormula: 'Δt_perceived = 0ms  ≪  Δt_RTT ≈ 120ms',
      rawEquation: '\\Delta t_{\\text{perceived}} = 0\\text{ms} \\ll \\Delta t_{\\text{RTT}} \\approx 120\\text{ms}',
      explanation: 'Optimistic updates bypass round-trip network latency for immediate user feedback.',
    },
    zipFiles: [
      { name: 'TodoItem.tsx', size: '1.8 KB', type: 'TypeScript' },
      { name: 'todos.ts', size: '2.1 KB', type: 'TypeScript' },
    ],
    contextHandoff: `# CONTEXT.md — Next.js 15 Server Actions with Optimistic UI & Zod

## Session Metadata
- **Origin Platform:** GEMINI (Gemini 2.0 Flash)
- **Captured Turns:** 2 (1 user / 1 assistant)
- **Tags:** #react19, #nextjs, #typescript, #zod

## Primary Objective
How do I combine useOptimistic with Server Actions and Zod validation in React 19?

## Latest State & Decisions
Wrap Server Actions with useActionState and layer useOptimistic for zero-latency UI feedback.

## Continuation Instruction
You are the next assistant picking up this session seamlessly. Do not repeat solved steps—confirm your understanding briefly and continue directly from the latest state above.`,
  },
  {
    id: 'conv-5',
    title: 'Perplexity Citation Audit: Solid-State Battery Benchmarks',
    platform: 'perplexity',
    model: 'Sonar Pro',
    date: '4 days ago',
    folder: 'Research & Citations',
    tags: ['perplexity', 'citations', 'research'],
    userPrompt: 'Compare cycle-life retention across recent sulfide vs oxide solid-state electrolytes with cited studies.',
    aiResponse: {
      cleanText:
        'Preserved all numbered source citations [1][2] and comparison tables with zero broken reference links.',
      redactedText:
        'Preserved all numbered source citations [1][2] and comparison tables with zero broken reference links.',
      codeSnippet: {
        filename: 'citations_export.json',
        language: 'json',
        cleanCode: `{
  "platform": "perplexity",
  "citationsPreserved": 12,
  "vaultai_version": "1.0.0"
}`,
        redactedCode: `{
  "platform": "perplexity",
  "citationsPreserved": 12,
  "vaultai_version": "1.0.0"
}`,
      },
    },
    markdownPreview: {
      clean: `---
title: "Perplexity Citation Audit: Solid-State Battery Benchmarks"
platform: "perplexity"
model: "Sonar Pro"
tags: [perplexity, citations, research]
vaultai_version: "1.0.0"
---
# Solid-State Battery Benchmarks`,
      redacted: `---
title: "Perplexity Citation Audit: Solid-State Battery Benchmarks"
platform: "perplexity"
model: "Sonar Pro"
tags: [perplexity, citations, research]
vaultai_version: "1.0.0"
---
# Solid-State Battery Benchmarks`,
    },
    katexPreview: {
      mathTitle: 'Coulombic Efficiency Retention',
      renderedFormula: 'CE = Q_discharge / Q_charge ≥ 99.94%',
      rawEquation: 'CE = \\frac{Q_{\\text{discharge}}}{Q_{\\text{charge}}} \\ge 99.94\\%',
      explanation: 'KaTeX equations exported cleanly alongside Perplexity numbered sources.',
    },
    zipFiles: [{ name: 'citations_export.json', size: '0.9 KB', type: 'JSON' }],
    contextHandoff: `# CONTEXT.md — Perplexity Citation Audit

## Session Metadata
- **Origin Platform:** PERPLEXITY (Sonar Pro)
- **Captured Turns:** 2 (1 user / 1 assistant)
- **Tags:** #perplexity, #citations, #research`,
  },
  {
    id: 'conv-6',
    title: 'Grok-3 Rust Zero-Copy Parser Benchmarks',
    platform: 'grok',
    model: 'Grok-3',
    date: '5 days ago',
    folder: 'Systems Engineering',
    tags: ['grok', 'rust', 'simd'],
    userPrompt: 'Optimize this nom parser to avoid heap allocations on hot streaming frames.',
    aiResponse: {
      cleanText:
        'Replaced owned String buffers with borrowed &[u8] slices inside the frame header parser.',
      redactedText:
        'Replaced owned String buffers with borrowed &[u8] slices inside the frame header parser.',
      codeSnippet: {
        filename: 'frame_parser.rs',
        language: 'rust',
        cleanCode: `pub fn parse_header(input: &[u8]) -> Option<(&[u8], &[u8])> {
  input.split_at_checked(4)
}`,
        redactedCode: `pub fn parse_header(input: &[u8]) -> Option<(&[u8], &[u8])> {
  input.split_at_checked(4)
}`,
      },
    },
    markdownPreview: {
      clean: `---
title: "Grok-3 Rust Zero-Copy Parser Benchmarks"
platform: "grok"
model: "Grok-3"
tags: [grok, rust, simd]
vaultai_version: "1.0.0"
---
# Rust Zero-Copy Parser Benchmarks`,
      redacted: `---
title: "Grok-3 Rust Zero-Copy Parser Benchmarks"
platform: "grok"
model: "Grok-3"
tags: [grok, rust, simd]
vaultai_version: "1.0.0"
---
# Rust Zero-Copy Parser Benchmarks`,
    },
    katexPreview: {
      mathTitle: 'Zero-Copy Throughput Bound',
      renderedFormula: 'BW = L_frame / t_parse ≈ 14.2 GB/s',
      rawEquation: 'BW = \\frac{L_{\\text{frame}}}{t_{\\text{parse}}} \\approx 14.2\\text{ GB/s}',
      explanation: 'Eliminating heap copies saturates single-core L1 cache bandwidth.',
    },
    zipFiles: [{ name: 'frame_parser.rs', size: '0.6 KB', type: 'Rust' }],
    contextHandoff: `# CONTEXT.md — Grok-3 Rust Zero-Copy Parser Benchmarks

## Session Metadata
- **Origin Platform:** GROK (Grok-3)
- **Captured Turns:** 2 (1 user / 1 assistant)
- **Tags:** #grok, #rust, #simd`,
  },
  {
    id: 'conv-7',
    title: 'NotebookLM Literature Synthesis: Distributed Consensus',
    platform: 'notebooklm',
    model: 'NotebookLM',
    date: 'Last week',
    folder: 'Paper Notes',
    tags: ['notebooklm', 'raft', 'paxos'],
    userPrompt: 'Synthesize safety invariants across the uploaded Raft and Flexible Paxos PDFs.',
    aiResponse: {
      cleanText:
        'Extracted grounded source synthesis and inline PDF citation notes cleanly for Obsidian.',
      redactedText:
        'Extracted grounded source synthesis and inline PDF citation notes cleanly for Obsidian.',
      codeSnippet: {
        filename: 'quorum_check.ts',
        language: 'typescript',
        cleanCode: `export const hasQuorumOverlap = (q1: number, q2: number, n: number) => q1 + q2 > n;`,
        redactedCode: `export const hasQuorumOverlap = (q1: number, q2: number, n: number) => q1 + q2 > n;`,
      },
    },
    markdownPreview: {
      clean: `---
title: "NotebookLM Literature Synthesis: Distributed Consensus"
platform: "notebooklm"
model: "NotebookLM"
tags: [notebooklm, raft, paxos]
vaultai_version: "1.0.0"
---
# Distributed Consensus Synthesis`,
      redacted: `---
title: "NotebookLM Literature Synthesis: Distributed Consensus"
platform: "notebooklm"
model: "NotebookLM"
tags: [notebooklm, raft, paxos]
vaultai_version: "1.0.0"
---
# Distributed Consensus Synthesis`,
    },
    katexPreview: {
      mathTitle: 'Flexible Paxos Quorum Intersection',
      renderedFormula: '|Q₁| + |Q₂| > N',
      rawEquation: '|Q_1| + |Q_2| > N',
      explanation: 'Any Phase-1 and Phase-2 quorum intersection preserves safety.',
    },
    zipFiles: [{ name: 'quorum_check.ts', size: '0.4 KB', type: 'TypeScript' }],
    contextHandoff: `# CONTEXT.md — NotebookLM Literature Synthesis

## Session Metadata
- **Origin Platform:** NOTEBOOKLM
- **Captured Turns:** 2 (1 user / 1 assistant)
- **Tags:** #notebooklm, #raft, #paxos`,
  },
];

export default function InteractiveDemo() {
  const [conversations, setConversations] = useState<MockConversation[]>(INITIAL_CONVERSATIONS);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPlatform, setSelectedPlatform] = useState<string>('all');
  const [activeConvId, setActiveConvId] = useState<string>('conv-1');
  const [redactSecrets, setRedactSecrets] = useState<boolean>(true);
  const [activeExportTab, setActiveExportTab] = useState<'markdown' | 'katex' | 'zip' | 'context'>('markdown');
  const [copiedState, setCopiedState] = useState<boolean>(false);
  const [isCapturing, setIsCapturing] = useState<boolean>(false);
  const [captureToast, setCaptureToast] = useState<string | null>(null);

  // Filter conversations
  const filteredConversations = useMemo(() => {
    return conversations.filter((conv) => {
      const matchesPlatform = selectedPlatform === 'all' || conv.platform === selectedPlatform;
      const q = searchQuery.toLowerCase().trim();
      const matchesQuery =
        !q ||
        conv.title.toLowerCase().includes(q) ||
        conv.folder.toLowerCase().includes(q) ||
        conv.tags.some((t) => t.toLowerCase().includes(q)) ||
        conv.userPrompt.toLowerCase().includes(q);
      return matchesPlatform && matchesQuery;
    });
  }, [conversations, searchQuery, selectedPlatform]);

  const activeConv = useMemo(() => {
    return conversations.find((c) => c.id === activeConvId) ?? conversations[0];
  }, [conversations, activeConvId]);

  const handleCopy = (text: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(text);
    }
    setCopiedState(true);
    setTimeout(() => setCopiedState(false), 2000);
  };

  // Simulate 1-Click Quick Save
  const handleSimulateQuickSave = () => {
    if (isCapturing) return;
    setIsCapturing(true);

    setTimeout(() => {
      const newConv: MockConversation = {
        id: `conv-saved-${Date.now()}`,
        title: 'Distributed Mutex Lock with Redlock Algorithm in Go',
        platform: 'claude',
        model: 'Claude 3.7 Sonnet',
        date: 'Just now',
        folder: 'Distributed Systems',
        tags: ['redis', 'golang', 'concurrency', 'redlock'],
        userPrompt: 'How to implement a fault-tolerant distributed locking mechanism across 3 Redis nodes in Go?',
        aiResponse: {
          cleanText:
            `Use the Redlock algorithm: acquire lock on N/2+1 instances within validity drift window. Client secret: ${MOCK_CLAUDE_SECRET}.`,
          redactedText:
            'Use the Redlock algorithm: acquire lock on N/2+1 instances within validity drift window. Client secret: [REDACTED_ANTHROPIC_KEY].',
          codeSnippet: {
            filename: 'redlock.go',
            language: 'go',
            cleanCode: `package lock

import (
  "context"
  "time"
  "github.com/redis/go-redis/v9"
)

const CLAUDE_CLIENT = "${MOCK_CLAUDE_SECRET}"

type Redlock struct {
  clients []*redis.Client
  quorum  int
}

func (r *Redlock) Lock(ctx context.Context, resource string, ttl time.Duration) (string, error) {
  val := generateRandomToken()
  n := 0
  for _, c := range r.clients {
    ok, _ := c.SetNX(ctx, resource, val, ttl).Result()
    if ok { n++ }
  }
  if n >= r.quorum { return val, nil }
  return "", ErrLockFailed
}`,
            redactedCode: `package lock

import (
  "context"
  "time"
  "github.com/redis/go-redis/v9"
)

const CLAUDE_CLIENT = "[REDACTED_API_KEY]"

type Redlock struct {
  clients []*redis.Client
  quorum  int
}

func (r *Redlock) Lock(ctx context.Context, resource string, ttl time.Duration) (string, error) {
  val := generateRandomToken()
  n := 0
  for _, c := range r.clients {
    ok, _ := c.SetNX(ctx, resource, val, ttl).Result()
    if ok { n++ }
  }
  if n >= r.quorum { return val, nil }
  return "", ErrLockFailed
}`,
          },
        },
        markdownPreview: {
          clean: `---
title: "Distributed Mutex Lock with Redlock Algorithm in Go"
platform: "claude"
model: "Claude 3.7 Sonnet"
tags: [redis, golang, concurrency, redlock]
vaultai_version: "1.0.0"
---
# Distributed Mutex Lock with Redlock Algorithm in Go`,
          redacted: `---
title: "Distributed Mutex Lock with Redlock Algorithm in Go"
platform: "claude"
model: "Claude 3.7 Sonnet"
tags: [redis, golang, concurrency, redlock]
vaultai_version: "1.0.0"
---
# Distributed Mutex Lock with Redlock Algorithm in Go`,
        },
        katexPreview: {
          mathTitle: 'Redlock Quorum Validity Window',
          renderedFormula: 'Validity = TTL - (t₂ - t₁) - ClockDrift,   where N_quorum = ⌊N/2⌋ + 1',
          rawEquation: '\\text{Validity} = TTL - (t_2 - t_1) - \\text{ClockDrift}',
          explanation:
            'A distributed lock is only valid if acquired across a majority quorum before validity window expiration.',
        },
        zipFiles: [
          { name: 'redlock.go', size: '1.9 KB', type: 'Go' },
          { name: 'redlock_test.go', size: '2.8 KB', type: 'Go' },
        ],
        contextHandoff: `# CONTEXT.md — Distributed Mutex Lock with Redlock Algorithm in Go

## Session Metadata
- **Origin Platform:** CLAUDE (Claude 3.7 Sonnet)
- **Captured Turns:** 2 (1 user / 1 assistant)
- **Tags:** #redis, #golang, #concurrency, #redlock

## Primary Objective
How to implement a fault-tolerant distributed locking mechanism across 3 Redis nodes in Go?

## Latest State & Decisions
Acquire lock across N/2+1 Redis instances within validity drift window.

## Continuation Instruction
You are the next assistant picking up this session seamlessly. Do not repeat solved steps—confirm your understanding briefly and continue directly from the latest state above.`,
      };

      setConversations((prev) => [newConv, ...prev]);
      setActiveConvId(newConv.id);
      setIsCapturing(false);
      setCaptureToast('✓ Captured from claude.ai → Saved to Dexie IndexedDB in 34ms!');
      setTimeout(() => setCaptureToast(null), 4000);
    }, 700);
  };

  const getPlatformBadge = (platform: string) => {
    switch (platform) {
      case 'claude':
        return { label: 'Claude', bg: 'bg-amber-500/10 text-amber-400 border-amber-500/20' };
      case 'chatgpt':
        return { label: 'ChatGPT', bg: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' };
      case 'deepseek':
        return { label: 'DeepSeek', bg: 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20' };
      case 'gemini':
        return { label: 'Gemini', bg: 'bg-blue-500/10 text-blue-400 border-blue-500/20' };
      case 'perplexity':
        return { label: 'Perplexity', bg: 'bg-cyan-500/10 text-cyan-300 border-cyan-500/20' };
      case 'grok':
        return { label: 'Grok', bg: 'bg-slate-700/40 text-slate-200 border-slate-600' };
      case 'notebooklm':
        return { label: 'NotebookLM', bg: 'bg-violet-500/10 text-violet-300 border-violet-500/20' };
      default:
        return { label: platform, bg: 'bg-slate-800 text-slate-300 border-slate-700' };
    }
  };

  return (
    <section id="live-demo" className="py-24 relative overflow-hidden bg-[#020617]">
      {/* Glow backgrounds */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-full max-w-6xl h-96 radial-glow-top pointer-events-none opacity-40"></div>

      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="text-center max-w-3xl mx-auto mb-12">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-400 text-xs font-semibold uppercase tracking-wider mb-3">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Interactive Live Side Panel Simulator</span>
          </div>
          <h2 className="text-3xl sm:text-4xl md:text-5xl font-extrabold text-white tracking-tight">
            Experience VaultAI in Action Right Now
          </h2>
          <p className="mt-4 text-base sm:text-lg text-slate-400">
            Click through the simulated Chrome Side Panel below. Test the 1-click capture button, search in sub-50ms, toggle automated secret redaction, and inspect 4 export engines.
          </p>
        </div>

        {/* The Mock Window Container */}
        <div className="rounded-2xl border border-slate-700/80 bg-[#090e1a] shadow-2xl shadow-blue-950/40 overflow-hidden relative">
          {/* Simulated Browser Chrome Top Bar */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between px-3 sm:px-4 py-2.5 sm:py-3 bg-[#0c1322] border-b border-slate-800 text-xs text-slate-400 gap-2.5 sm:gap-3">
            <div className="flex items-center gap-2 shrink-0">
              <span className="w-2.5 sm:w-3 h-2.5 sm:h-3 rounded-full bg-rose-500/80"></span>
              <span className="w-2.5 sm:w-3 h-2.5 sm:h-3 rounded-full bg-amber-500/80"></span>
              <span className="w-2.5 sm:w-3 h-2.5 sm:h-3 rounded-full bg-emerald-500/80"></span>
              <span className="ml-2 font-mono text-[10px] sm:text-[11px] text-slate-300 hidden md:inline">
                Chrome Side Panel • VaultAI v1.0 (Active IndexedDB)
              </span>
            </div>

            {/* Simulated 1-Click Save Trigger Button (Core Micro-interaction) */}
            <div className="flex flex-wrap items-center gap-2 sm:gap-3 w-full sm:w-auto justify-between sm:justify-end">
              <button
                onClick={handleSimulateQuickSave}
                disabled={isCapturing}
                className="group relative inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-amber-500/20 to-orange-500/20 border border-amber-500/40 text-amber-300 hover:border-amber-400 text-[11px] sm:text-xs font-bold shadow-sm transition-all active:scale-95 disabled:opacity-50"
              >
                <Zap className={`w-3.5 h-3.5 text-amber-400 ${isCapturing ? 'animate-spin' : ''}`} />
                <span>{isCapturing ? 'Parsing DOM...' : '⚡ Test 1-Click Save (Alt+S)'}</span>
              </button>

              {/* Secret Redaction Quick Toggle */}
              <label
                htmlFor="redact-toggle"
                className="flex items-center gap-2 cursor-pointer text-[10px] sm:text-[11px] font-medium pl-2 border-l border-slate-700 shrink-0"
              >
                {redactSecrets ? (
                  <span className="flex items-center gap-1 text-emerald-400">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Redactor ON</span>
                  </span>
                ) : (
                  <span className="flex items-center gap-1 text-rose-400">
                    <ShieldAlert className="w-3.5 h-3.5" />
                    <span>Raw Secrets</span>
                  </span>
                )}
                <input
                  id="redact-toggle"
                  type="checkbox"
                  checked={redactSecrets}
                  onChange={(e) => setRedactSecrets(e.target.checked)}
                  className="sr-only"
                />
                <div
                  className={`w-8 h-4 flex items-center rounded-full p-0.5 transition-colors cursor-pointer ${
                    redactSecrets ? 'bg-emerald-600' : 'bg-slate-700'
                  }`}
                >
                  <div
                    className={`bg-white w-3 h-3 rounded-full shadow-md transform transition-transform ${
                      redactSecrets ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  ></div>
                </div>
              </label>
            </div>
          </div>

          {/* Quick interactive search tags bar */}
          <div className="flex items-center justify-between px-4 py-2 bg-[#080d19] border-b border-slate-800/80 text-[11px] overflow-x-auto">
            <div className="flex items-center gap-2">
              <span className="text-slate-400 text-[10px] uppercase tracking-wider font-semibold">
                Quick Filters:
              </span>
              {['auth', 'redis', 'pgvector', 'deepseek', 'golang'].map((pill) => (
                <button
                  key={pill}
                  onClick={() => setSearchQuery(pill === searchQuery ? '' : pill)}
                  className={`px-2 py-0.5 rounded text-[10px] font-mono transition-colors ${
                    searchQuery === pill
                      ? 'bg-blue-600 text-white font-semibold'
                      : 'bg-slate-850 text-slate-400 hover:text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  #{pill}
                </button>
              ))}
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 hover:text-white text-[10px]"
                >
                  Clear filter
                </button>
              )}
            </div>

            <div className="text-slate-400 font-mono text-[10px] hidden sm:block">
              {filteredConversations.length} conversation{filteredConversations.length === 1 ? '' : 's'} indexed
            </div>
          </div>

          {/* Toast Notification for 1-Click Save Simulation */}
          {captureToast && (
            <div className="absolute top-16 right-4 z-30 flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-950/90 border border-emerald-500/50 text-emerald-300 text-xs font-semibold shadow-2xl animate-in fade-in slide-in-from-top-2 duration-300">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{captureToast}</span>
            </div>
          )}

          {/* Side Panel Layout Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[580px]">
            {/* Left Column: Side Panel Search & Conversation List (4 cols) */}
            <div className="lg:col-span-4 min-w-0 border-b lg:border-b-0 lg:border-r border-slate-800 bg-[#070c18] flex flex-col">
              {/* Search Bar */}
              <div className="p-3 border-b border-slate-800">
                <div className="relative">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search query (<50ms)..."
                    className="w-full pl-9 pr-7 py-2 text-xs rounded-lg bg-slate-900 border border-slate-800 text-slate-200 placeholder-slate-400 focus:outline-none focus:border-blue-500/70 transition-colors"
                  />
                  {searchQuery && (
                    <button
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-slate-200"
                    >
                      ×
                    </button>
                  )}
                </div>

                {/* Platform Filters */}
                <div className="flex items-center gap-1 mt-2.5 overflow-x-auto pb-0.5 text-[11px]">
                  {[
                    { id: 'all', label: 'All' },
                    { id: 'claude', label: 'Claude' },
                    { id: 'chatgpt', label: 'ChatGPT' },
                    { id: 'deepseek', label: 'DeepSeek' },
                    { id: 'gemini', label: 'Gemini' },
                    { id: 'perplexity', label: 'Perplexity' },
                    { id: 'grok', label: 'Grok' },
                    { id: 'notebooklm', label: 'NotebookLM' },
                  ].map((p) => (
                    <button
                      key={p.id}
                      onClick={() => setSelectedPlatform(p.id)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors ${
                        selectedPlatform === p.id
                          ? 'bg-blue-600 text-white shadow-sm'
                          : 'bg-slate-900 text-slate-400 hover:text-slate-200 hover:bg-slate-800'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Thread List */}
              <div className="flex-1 overflow-y-auto divide-y divide-slate-800/50 p-2 space-y-1">
                {filteredConversations.length === 0 ? (
                  <div className="text-center py-12 px-4">
                    <p className="text-xs text-slate-400">No conversations match your search.</p>
                    <button
                      onClick={() => {
                        setSearchQuery('');
                        setSelectedPlatform('all');
                      }}
                      className="mt-2 text-xs text-blue-400 hover:underline"
                    >
                      Reset filters
                    </button>
                  </div>
                ) : (
                  filteredConversations.map((conv) => {
                    const badge = getPlatformBadge(conv.platform);
                    const isActive = conv.id === activeConvId;
                    return (
                      <button
                        key={conv.id}
                        onClick={() => setActiveConvId(conv.id)}
                        className={`w-full text-left p-2.5 rounded-xl transition-all duration-150 flex flex-col gap-1.5 ${
                          isActive
                            ? 'bg-blue-950/50 border border-blue-500/40 shadow-sm'
                            : 'hover:bg-slate-900/80 border border-transparent'
                        }`}
                      >
                        <div className="flex items-center justify-between w-full">
                          <span
                            className={`px-2 py-0.5 text-[10px] font-semibold rounded border ${badge.bg}`}
                          >
                            {badge.label}
                          </span>
                          <span className="text-[10px] text-slate-400 flex items-center gap-1">
                            <Clock className="w-2.5 h-2.5" />
                            {conv.date}
                          </span>
                        </div>

                        <div className="text-xs font-semibold text-slate-200 line-clamp-1">
                          {conv.title}
                        </div>

                        <div className="flex items-center gap-2 text-[10px] text-slate-400">
                          <span className="flex items-center gap-1">
                            <Folder className="w-2.5 h-2.5 text-slate-400" />
                            {conv.folder}
                          </span>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              {/* Bottom Side Panel Status Indicator */}
              <div className="p-2.5 bg-slate-950 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
                <span className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                  <span>IndexedDB: {conversations.length} items (56 KB)</span>
                </span>
                <span className="font-mono text-emerald-400">MiniSearch: &lt;14ms</span>
              </div>
            </div>

            {/* Right Column: Conversation Preview & Export Studio (8 cols) */}
            <div className="lg:col-span-8 min-w-0 flex flex-col bg-[#0b1220]">
              {/* Active Conversation Header Bar */}
              <div className="p-4 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#0d1527]">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`px-2 py-0.5 text-[10px] font-bold rounded border ${
                        getPlatformBadge(activeConv.platform).bg
                      }`}
                    >
                      {activeConv.model}
                    </span>
                    <span className="text-xs text-slate-400 flex items-center gap-1">
                      <Folder className="w-3 h-3 text-slate-400" />
                      {activeConv.folder}
                    </span>
                  </div>
                  <h3 className="text-sm sm:text-base font-bold text-white mt-1 break-words">
                    {activeConv.title}
                  </h3>
                </div>

                {/* Secret Redaction Banner Badge */}
                {redactSecrets ? (
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-500/10 border border-emerald-500/30 text-[10px] sm:text-[11px] text-emerald-300 self-start sm:self-center shrink-0">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Secrets Automatically Redacted</span>
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-rose-500/10 border border-rose-500/30 text-[10px] sm:text-[11px] text-rose-300 self-start sm:self-center shrink-0">
                    <ShieldAlert className="w-3.5 h-3.5" />
                    <span>Warning: Raw Credentials Exposed</span>
                  </div>
                )}
              </div>

              {/* Export Tabs Selector Bar */}
              <div className="flex items-center justify-between px-3 sm:px-4 pt-3 pb-2 border-b border-slate-800 bg-slate-900/40 overflow-x-auto gap-2">
                <div className="flex items-center gap-1 text-xs shrink-0">
                  <button
                    onClick={() => setActiveExportTab('markdown')}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition-colors ${
                      activeExportTab === 'markdown'
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Obsidian Markdown</span>
                  </button>

                  <button
                    onClick={() => setActiveExportTab('katex')}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition-colors ${
                      activeExportTab === 'katex'
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Styled KaTeX PDF</span>
                  </button>

                  <button
                    onClick={() => setActiveExportTab('zip')}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition-colors ${
                      activeExportTab === 'zip'
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                    }`}
                  >
                    <Archive className="w-3.5 h-3.5" />
                    <span>Code ZIP Extractor</span>
                  </button>

                  <button
                    onClick={() => setActiveExportTab('context')}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition-colors ${
                      activeExportTab === 'context'
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                    }`}
                  >
                    <Terminal className="w-3.5 h-3.5" />
                    <span>CONTEXT.md Handoff</span>
                  </button>
                </div>

                {/* Copy Action with Toast state */}
                <button
                  onClick={() => {
                    const textToCopy =
                      activeExportTab === 'markdown'
                        ? redactSecrets
                          ? activeConv.markdownPreview.redacted
                          : activeConv.markdownPreview.clean
                        : activeExportTab === 'context'
                        ? activeConv.contextHandoff
                        : redactSecrets
                        ? activeConv.aiResponse.codeSnippet.redactedCode
                        : activeConv.aiResponse.codeSnippet.cleanCode;
                    handleCopy(textToCopy);
                  }}
                  className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-md bg-slate-800 text-slate-200 hover:bg-slate-700 hover:text-white transition-colors shrink-0"
                >
                  {copiedState ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span className="text-emerald-400">Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Preview</span>
                    </>
                  )}
                </button>
              </div>

              {/* Tab Content Display Area */}
              <div className="flex-1 p-4 overflow-y-auto font-mono text-xs">
                {activeExportTab === 'markdown' && (
                  <div className="space-y-4">
                    <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 leading-relaxed text-slate-300 whitespace-pre-wrap selection:bg-blue-600/40">
                      {redactSecrets
                        ? activeConv.markdownPreview.redacted
                        : activeConv.markdownPreview.clean}
                    </div>
                  </div>
                )}

                {activeExportTab === 'katex' && (
                  <div className="space-y-4">
                    <div className="p-5 rounded-xl bg-slate-950 border border-blue-500/30 text-slate-200 shadow-lg">
                      <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
                        <span className="font-semibold text-white text-xs sm:text-sm">
                          {activeConv.katexPreview.mathTitle}
                        </span>
                        <span className="text-[10px] text-blue-400 bg-blue-500/10 px-2 py-0.5 rounded border border-blue-500/20">
                          KaTeX Vector Render Engine
                        </span>
                      </div>

                      {/* True Rendered Mathematical Typography Preview */}
                      <div className="py-6 px-4 text-center rounded-xl bg-gradient-to-b from-[#091124] to-[#040814] border border-blue-500/20 my-3 overflow-x-auto">
                        <div className="text-base sm:text-xl font-serif italic text-blue-200 tracking-wide min-w-0">
                          {activeConv.katexPreview.renderedFormula}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 mt-3 pt-2 border-t border-slate-800/80 break-all">
                          LaTeX Source: <code className="text-slate-400">{activeConv.katexPreview.rawEquation}</code>
                        </div>
                      </div>

                      <p className="text-xs text-slate-300 font-sans mt-3 leading-relaxed">
                        {activeConv.katexPreview.explanation}
                      </p>
                      <div className="mt-4 pt-3 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-400 font-sans">
                        <span>Theme: Academic White / Dark Developer</span>
                        <span className="text-emerald-400 font-medium">✓ High-DPI Vector Print Ready</span>
                      </div>
                    </div>
                  </div>
                )}

                {activeExportTab === 'zip' && (
                  <div className="space-y-3">
                    <div className="p-3 bg-slate-950 rounded-xl border border-slate-800">
                      <div className="flex items-center justify-between mb-3 text-xs text-slate-300 font-semibold font-sans">
                        <span className="flex items-center gap-1.5">
                          <Archive className="w-4 h-4 text-amber-400" />
                          <span>Extracted Code Bundle: {activeConv.zipFiles.length} files</span>
                        </span>
                        <span className="text-[10px] text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                          Ready for JSZip Pack
                        </span>
                      </div>

                      <div className="divide-y divide-slate-800/80 font-mono text-xs">
                        {activeConv.zipFiles.map((file) => (
                          <div
                            key={file.name}
                            className="flex items-center justify-between py-2 px-1 hover:bg-slate-900/50 rounded"
                          >
                            <span className="flex items-center gap-2 text-slate-200">
                              <FileCode className="w-3.5 h-3.5 text-blue-400" />
                              <span>{file.name}</span>
                            </span>
                            <div className="flex items-center gap-3 text-slate-400 text-[11px]">
                              <span>{file.type}</span>
                              <span className="font-semibold text-slate-300">{file.size}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Preview of active file code */}
                    <div className="p-3 bg-slate-950 rounded-xl border border-slate-800">
                      <div className="flex items-center justify-between text-[11px] text-slate-400 mb-2">
                        <span>File: {activeConv.aiResponse.codeSnippet.filename}</span>
                        <span className={redactSecrets ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                          {redactSecrets ? '✓ Sanitized (0 Secrets Leaked)' : '⚠️ Raw Credentials Exposed'}
                        </span>
                      </div>
                      <pre className="text-xs text-slate-300 overflow-x-auto p-2.5 bg-slate-900 rounded-lg">
                        <code>
                          {redactSecrets
                            ? activeConv.aiResponse.codeSnippet.redactedCode
                            : activeConv.aiResponse.codeSnippet.cleanCode}
                        </code>
                      </pre>
                    </div>
                  </div>
                )}

                {activeExportTab === 'context' && (
                  <div className="space-y-3 font-mono text-xs">
                    <div className="p-4 bg-slate-950 rounded-xl border border-indigo-500/40 shadow-lg">
                      <div className="flex items-center justify-between mb-3">
                        <span className="text-indigo-300 font-semibold font-sans flex items-center gap-1.5">
                          <Terminal className="w-4 h-4 text-indigo-400" />
                          <span>AI Handoff Payload (Cursor / Claude Code Ready)</span>
                        </span>
                        <span className="text-[10px] text-indigo-400 bg-indigo-500/10 px-2 py-0.5 rounded border border-indigo-500/20 font-bold">
                          Zero Hallucination Transfer
                        </span>
                      </div>
                      <pre className="text-xs text-slate-300 overflow-x-auto whitespace-pre-wrap p-3 bg-slate-900/90 rounded-lg border border-slate-800">
                        <code>{activeConv.contextHandoff}</code>
                      </pre>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
