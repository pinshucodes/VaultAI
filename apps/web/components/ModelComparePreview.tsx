'use client';

import { useState } from 'react';
import { Columns2, Sparkles, Check, ArrowRight, Zap, Award, Copy, CheckCheck } from 'lucide-react';

interface Scenario {
  id: string;
  title: string;
  category: string;
  prompt: string;
  modelA: {
    name: string;
    badge: string;
    badgeColor: string;
    code: string;
    verdict: string;
  };
  modelB: {
    name: string;
    badge: string;
    badgeColor: string;
    code: string;
    verdict: string;
  };
}

const COMPARISON_SCENARIOS: Scenario[] = [
  {
    id: 'postgres',
    title: 'PostgreSQL Row Locking & Concurrency',
    category: 'Backend Architecture',
    prompt: 'How to safely decrement inventory count under high concurrency in PostgreSQL without race conditions?',
    modelA: {
      name: 'Claude 3.7 Sonnet',
      badge: 'Best for Production Architecture & Nuance',
      badgeColor: 'border-amber-500/30 text-amber-400 bg-amber-500/10',
      code: `UPDATE inventory 
SET quantity = quantity - 1 
WHERE item_id = $1 AND quantity > 0 
RETURNING quantity;

-- In Fastify/Node:
if (result.rowCount === 0) {
  throw new OutOfStockError('Item sold out');
}`,
      verdict:
        'Uses atomic condition check directly in SQL UPDATE. Avoids SELECT FOR UPDATE lock contention unless row modification requires auxiliary table reads.',
    },
    modelB: {
      name: 'DeepSeek-R1',
      badge: 'Explicit ACID Isolation & Locking',
      badgeColor: 'border-indigo-500/30 text-indigo-400 bg-indigo-500/10',
      code: `BEGIN TRANSACTION ISOLATION LEVEL READ COMMITTED;

SELECT quantity FROM inventory 
WHERE item_id = 42 FOR UPDATE;

-- Check and UPDATE
UPDATE inventory SET quantity = quantity - 1
WHERE item_id = 42;

COMMIT;`,
      verdict:
        'Employs explicit row-level locking (FOR UPDATE) within an ACID transaction block with deterministic isolation guarantees.',
    },
  },
  {
    id: 'crypto',
    title: 'AES-256-GCM Browser WebCrypto Encryption',
    category: 'Cryptography & Security',
    prompt: 'Write Web Crypto API code for client-side AES-GCM 256-bit encryption with PBKDF2 key derivation.',
    modelA: {
      name: 'Claude 3.7 Sonnet',
      badge: 'Optimal Zero-Dependency Web Standards',
      badgeColor: 'border-amber-500/30 text-amber-400 bg-amber-500/10',
      code: `const salt = crypto.getRandomValues(new Uint8Array(16));
const iv = crypto.getRandomValues(new Uint8Array(12));

const keyMaterial = await crypto.subtle.importKey(
  'raw', new TextEncoder().encode(passphrase), 
  'PBKDF2', false, ['deriveKey']
);

const key = await crypto.subtle.deriveKey(
  { name: 'PBKDF2', salt, iterations: 100_000, hash: 'SHA-256' },
  keyMaterial, { name: 'AES-GCM', length: 256 }, false, ['encrypt']
);

const ciphertext = await crypto.subtle.encrypt(
  { name: 'AES-GCM', iv }, key, new TextEncoder().encode(data)
);`,
      verdict:
        'Adheres to 100,000 PBKDF2 iterations and standard 96-bit GCM IV initialization vectors without external npm packages.',
    },
    modelB: {
      name: 'DeepSeek-R1',
      badge: 'Explicit Memory Buffer Layout',
      badgeColor: 'border-indigo-500/30 text-indigo-400 bg-indigo-500/10',
      code: `// Prepends Salt (16B) + IV (12B) + Tag/Ciphertext into single ArrayBuffer
const resultBuffer = new Uint8Array(salt.byteLength + iv.byteLength + ciphertext.byteLength);
resultBuffer.set(salt, 0);
resultBuffer.set(iv, 16);
resultBuffer.set(new Uint8Array(ciphertext), 28);`,
      verdict:
        'Provides detailed byte-array concatenation pattern ensuring self-contained serialized output for storage.',
    },
  },
  {
    id: 'math',
    title: 'Cauchy Residue Theorem Contour Proof',
    category: 'Mathematics & Formal Reasoning',
    prompt: 'Prove that the contour integral of 1/z over the unit circle equals 2*pi*i.',
    modelA: {
      name: 'DeepSeek-R1',
      badge: 'Step-by-Step Formal Reasoning',
      badgeColor: 'border-indigo-500/30 text-indigo-400 bg-indigo-500/10',
      code: `Parameterize unit circle: z(θ) = e^{iθ}, θ ∈ [0, 2π]
Differential: dz = i · e^{iθ} dθ

∮_{|z|=1} (1/z) dz = ∫₀²ᵖⁱ (1 / e^{iθ}) · (i · e^{iθ}) dθ
                 = i ∫₀²ᵖⁱ 1 dθ
                 = i · [2π - 0]
                 = 2πi  ∎`,
      verdict:
        'Direct parameterization proves singularity residue at z=0 with zero hand-waving.',
    },
    modelB: {
      name: 'ChatGPT-4o',
      badge: 'SymPy Computational Check',
      badgeColor: 'border-emerald-500/30 text-emerald-400 bg-emerald-500/10',
      code: `import sympy as sp

z = sp.Symbol('z')
# Contour integral around circle |z| = 1
# Cauchy Residue Formula: Res(f, 0) = 1
# ∮ f(z) dz = 2 * pi * i * Res(f, 0) = 2*pi*i
result = 2 * sp.pi * sp.I
print("Exact Analytic Integral:", result)`,
      verdict:
        'Fast conceptual summary pairing algebraic residue definitions with quick Python SymPy verification script.',
    },
  },
];

export default function ModelComparePreview() {
  const [activeScenarioId, setActiveScenarioId] = useState('postgres');
  const [copiedCol, setCopiedCol] = useState<'A' | 'B' | null>(null);

  const activeScenario =
    COMPARISON_SCENARIOS.find((s) => s.id === activeScenarioId) ?? COMPARISON_SCENARIOS[0];

  const handleCopyCode = (code: string, col: 'A' | 'B') => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(code);
    }
    setCopiedCol(col);
    setTimeout(() => setCopiedCol(null), 2000);
  };

  return (
    <section id="compare" className="py-24 relative bg-[#020617] border-t border-slate-800/80">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-3xl mx-auto mb-14">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 text-xs font-semibold uppercase tracking-wider mb-3">
            <Columns2 className="w-3.5 h-3.5" />
            <span>Built-in Multi-LLM Evaluation Panel</span>
          </div>
          <h2 className="text-3xl sm:text-4xl md:text-5xl font-extrabold text-white tracking-tight">
            Stop Guessing Which AI Is Right. Compare Them Side by Side.
          </h2>
          <p className="mt-4 text-base sm:text-lg text-slate-400">
            VaultAI lets you capture answers from Claude, ChatGPT, Gemini, and DeepSeek into your local vault and run line-by-line side-by-side diffs right inside your Chrome Side Panel.
          </p>

          {/* Scenario Selectors */}
          <div className="flex flex-wrap items-center justify-center gap-2 mt-8">
            {COMPARISON_SCENARIOS.map((scenario) => (
              <button
                key={scenario.id}
                onClick={() => setActiveScenarioId(scenario.id)}
                className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all ${
                  activeScenarioId === scenario.id
                    ? 'bg-blue-600 text-white shadow-md shadow-blue-500/30'
                    : 'bg-slate-900 text-slate-400 border border-slate-800 hover:text-white hover:bg-slate-800'
                }`}
              >
                {scenario.title}
              </button>
            ))}
          </div>
        </div>

        {/* Comparison Showcase Container */}
        <div className="rounded-2xl border border-slate-800 bg-[#090e1a] p-6 sm:p-8 shadow-2xl">
          {/* User Prompt Banner */}
          <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="p-1.5 rounded-lg bg-blue-500/20 text-blue-400 font-mono text-xs font-bold shrink-0">
                PROMPT
              </span>
              <div className="text-xs sm:text-sm text-slate-200 font-medium">
                &quot;{activeScenario.prompt}&quot;
              </div>
            </div>
            <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded bg-slate-900 text-slate-400 border border-slate-800 self-start sm:self-center">
              {activeScenario.category}
            </span>
          </div>

          {/* Side by side columns */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Column A */}
            <div className="min-w-0 flex flex-col rounded-xl border border-slate-800 hover:border-slate-700 bg-[#0d1424] p-4 sm:p-5 transition-all">
              <div className="flex flex-wrap items-center justify-between pb-3 border-b border-slate-800 mb-4 gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-400 shrink-0"></span>
                  <span className="font-bold text-white text-sm">
                    {activeScenario.modelA.name}
                  </span>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded border max-w-full ${activeScenario.modelA.badgeColor}`}
                  >
                    {activeScenario.modelA.badge}
                  </span>
                  <button
                    onClick={() => handleCopyCode(activeScenario.modelA.code, 'A')}
                    className="p-1.5 rounded-lg bg-slate-800 text-slate-400 hover:text-white transition-colors shrink-0"
                    title="Copy code"
                  >
                    {copiedCol === 'A' ? (
                      <CheckCheck className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              <div className="flex-1 font-mono text-xs overflow-x-auto p-3 sm:p-4 bg-slate-950 rounded-lg text-slate-300 border border-slate-800 mb-4">
                <pre>
                  <code>{activeScenario.modelA.code}</code>
                </pre>
              </div>

              <div className="text-xs text-slate-300 bg-slate-900/80 p-3 rounded-lg border border-slate-800">
                <strong className="text-blue-400">VaultAI Analysis:</strong>{' '}
                {activeScenario.modelA.verdict}
              </div>
            </div>

            {/* Column B */}
            <div className="min-w-0 flex flex-col rounded-xl border border-slate-800 hover:border-slate-700 bg-[#0d1424] p-4 sm:p-5 transition-all">
              <div className="flex flex-wrap items-center justify-between pb-3 border-b border-slate-800 mb-4 gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-indigo-400 shrink-0"></span>
                  <span className="font-bold text-white text-sm">
                    {activeScenario.modelB.name}
                  </span>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded border max-w-full ${activeScenario.modelB.badgeColor}`}
                  >
                    {activeScenario.modelB.badge}
                  </span>
                  <button
                    onClick={() => handleCopyCode(activeScenario.modelB.code, 'B')}
                    className="p-1.5 rounded-lg bg-slate-800 text-slate-400 hover:text-white transition-colors shrink-0"
                    title="Copy code"
                  >
                    {copiedCol === 'B' ? (
                      <CheckCheck className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              <div className="flex-1 font-mono text-xs overflow-x-auto p-3 sm:p-4 bg-slate-950 rounded-lg text-slate-300 border border-slate-800 mb-4">
                <pre>
                  <code>{activeScenario.modelB.code}</code>
                </pre>
              </div>

              <div className="text-xs text-slate-300 bg-slate-900/80 p-3 rounded-lg border border-slate-800">
                <strong className="text-blue-400">VaultAI Analysis:</strong>{' '}
                {activeScenario.modelB.verdict}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
