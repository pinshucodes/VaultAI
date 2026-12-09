'use client';

import { useState } from 'react';
import {
  Search,
  FileText,
  Shield,
  Terminal,
  Zap,
  Lock,
  Cpu,
  Layers,
  Code2,
  FolderTree,
  Sliders,
  CheckCircle,
  Copy,
  Check,
  Sparkles,
  ArrowRight,
} from 'lucide-react';

const SEARCH_DEMOS: Record<
  string,
  { query: string; time: string; results: { title: string; match: string; model: string }[] }
> = {
  jwt: {
    query: 'jwt refresh redis',
    time: '14ms',
    results: [
      { title: 'JWT Fastify Token Rotation', match: '98% match', model: 'Claude 3.7' },
      { title: 'Redis Blacklist Token TTL', match: '92% match', model: 'Claude 3.5' },
      { title: 'Auth Session Cookies', match: '84% match', model: 'ChatGPT-4o' },
    ],
  },
  pgvector: {
    query: 'pgvector hnsw index',
    time: '11ms',
    results: [
      { title: 'HNSW Parameter Tuning (m=16)', match: '99% match', model: 'ChatGPT-4o' },
      { title: 'Cosine Distance vs L2 Norm', match: '90% match', model: 'DeepSeek-R1' },
      { title: 'Postgres Vector Partitioning', match: '83% match', model: 'Claude 3.7' },
    ],
  },
  math: {
    query: 'contour integral 1/z',
    time: '9ms',
    results: [
      { title: 'Cauchy Residue Theorem Proof', match: '100% match', model: 'DeepSeek-R1' },
      { title: 'Complex Line Integrals in SymPy', match: '88% match', model: 'ChatGPT-4o' },
    ],
  },
};

const PROMPT_TEMPLATES: Record<string, { cmd: string; prompt: string; tag: string }> = {
  refactor: {
    cmd: '/vault refactor-clean-arch',
    prompt:
      'Review the following module against SOLID principles and extract clean domain interfaces with zero side effects.',
    tag: 'Clean Architecture',
  },
  security: {
    cmd: '/vault security-audit',
    prompt:
      'Audit this endpoint for timing attacks, SQL injection, IDOR vulnerabilities, and unsanitized client inputs.',
    tag: 'AppSec Review',
  },
  math: {
    cmd: '/vault math-proof',
    prompt:
      'Provide a formal rigorous mathematical proof with step-by-step KaTeX notation and boundary conditions.',
    tag: 'Formal Proof',
  },
};

export default function FeaturesBento() {
  const [activeQueryKey, setActiveQueryKey] = useState<'jwt' | 'pgvector' | 'math'>('jwt');
  const [redactorDemoActive, setRedactorDemoActive] = useState<boolean>(true);
  const [mcpCopied, setMcpCopied] = useState<boolean>(false);
  const [activePromptKey, setActivePromptKey] = useState<'refactor' | 'security' | 'math'>('refactor');

  const handleMcpCopy = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText('npx -y vaultai-mcp');
    }
    setMcpCopied(true);
    setTimeout(() => setMcpCopied(false), 2000);
  };

  const currentSearch = SEARCH_DEMOS[activeQueryKey];
  const currentPrompt = PROMPT_TEMPLATES[activePromptKey];

  return (
    <section id="features" className="py-24 relative overflow-hidden bg-[#030712]">
      {/* Glow backgrounds */}
      <div className="absolute top-1/2 left-0 w-80 h-80 radial-glow-cyan pointer-events-none opacity-40"></div>
      <div className="absolute bottom-10 right-0 w-80 h-80 radial-glow-purple pointer-events-none opacity-40"></div>

      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="text-center max-w-3xl mx-auto mb-16">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-400 text-xs font-semibold uppercase tracking-wider mb-3">
            <Zap className="w-3.5 h-3.5" />
            <span>Engineered for Power Users &amp; Developers</span>
          </div>
          <h2 className="text-3xl sm:text-4xl md:text-5xl font-extrabold text-white tracking-tight">
            Everything You Need to Turn Fleeting AI Chats into Permanent Knowledge
          </h2>
          <p className="mt-4 text-base sm:text-lg text-slate-400">
            No SaaS logins. No recurring telemetry. Just blazingly fast local-first tools running directly in your browser side panel.
          </p>
        </div>

        {/* Bento Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {/* Card 1: Sub-50ms Search (Spans 2 cols on LG) */}
          <div className="lg:col-span-2 min-w-0 group relative p-8 rounded-2xl bg-gradient-to-b from-[#0b1324] to-[#070c18] border border-slate-800 hover:border-blue-500/40 transition-all duration-300 shadow-xl overflow-hidden">
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-3">
                <div className="p-3 rounded-xl bg-blue-500/10 text-blue-400 border border-blue-500/20">
                  <Search className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-xl font-bold text-white">Sub-50ms Offline Full-Text Search</h3>
                  <p className="text-xs text-slate-400">Powered by MiniSearch + Dexie IndexedDB</p>
                </div>
              </div>
              <span className="hidden sm:inline-flex px-2.5 py-1 text-xs font-mono font-medium rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                0ms Network RTT
              </span>
            </div>

            <p className="text-slate-300 text-sm leading-relaxed mb-6">
              Forget waiting on slow cloud APIs. VaultAI tokenizes and indexes all conversations, user prompts, assistant answers, and code blocks locally. Filter effortlessly with prefix queries like <code className="text-blue-300 bg-blue-950/60 px-1.5 py-0.5 rounded border border-blue-800/40 font-mono text-xs">platform:claude</code>, <code className="text-blue-300 bg-blue-950/60 px-1.5 py-0.5 rounded border border-blue-800/40 font-mono text-xs">tag:security</code>, or exact code symbols.
            </p>

            {/* Interactive Query Visual with Clickable Chips */}
            <div className="p-4 rounded-xl bg-slate-950/90 border border-slate-800/90 font-mono text-xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-slate-400 text-[11px] font-sans">Try query:</span>
                  {(['jwt', 'pgvector', 'math'] as const).map((key) => (
                    <button
                      key={key}
                      onClick={() => setActiveQueryKey(key)}
                      className={`px-2 py-0.5 rounded text-[11px] font-mono transition-colors ${
                        activeQueryKey === key
                          ? 'bg-blue-600 text-white font-bold'
                          : 'bg-slate-900 text-slate-400 hover:text-white'
                      }`}
                    >
                      {key}
                    </button>
                  ))}
                </div>
                <span className="text-emerald-400 font-bold text-[11px]">
                  Matched {currentSearch.results.length} items ({currentSearch.time})
                </span>
              </div>

              <div className="text-blue-400 text-xs">
                <span>❯ search --query=&quot;{currentSearch.query}&quot;</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 text-[11px]">
                {currentSearch.results.map((res, rIdx) => (
                  <div key={rIdx} className="p-2.5 rounded-lg bg-slate-900/90 border border-slate-800">
                    <div className="text-white font-medium truncate">{res.title}</div>
                    <div className="text-slate-400 text-[10px] flex items-center justify-between mt-1">
                      <span className="text-emerald-400">{res.match}</span>
                      <span>{res.model}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Card 2: Automatic Secret Redactor */}
          <div className="group relative p-8 rounded-2xl bg-gradient-to-b from-[#0b1324] to-[#070c18] border border-slate-800 hover:border-emerald-500/40 transition-all duration-300 shadow-xl overflow-hidden flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-6">
                <div className="p-3 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 w-fit">
                  <Shield className="w-6 h-6" />
                </div>
                <button
                  onClick={() => setRedactorDemoActive(!redactorDemoActive)}
                  className={`text-[11px] font-semibold px-2.5 py-1 rounded-full border transition-colors ${
                    redactorDemoActive
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      : 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                  }`}
                >
                  {redactorDemoActive ? 'Mask Active' : 'Mask Disabled'}
                </button>
              </div>

              <h3 className="text-xl font-bold text-white mb-2">Automated Secret Redactor</h3>
              <p className="text-slate-300 text-sm leading-relaxed mb-4">
                Never leak API keys or credentials again. VaultAI automatically intercepts OpenAI (<code className="font-mono text-xs text-emerald-400">sk-...</code>), Anthropic, AWS, GitHub PATs, and internal emails before you export or share notes.
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800/80 font-mono text-[11px] text-slate-300 space-y-2">
              <div className="flex items-center justify-between text-slate-400 text-[10px]">
                <span>Sanitization Engine:</span>
                <span className={redactorDemoActive ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                  {redactorDemoActive ? 'Intercepting Secrets' : 'Pass-Through'}
                </span>
              </div>
              {redactorDemoActive ? (
                <>
                  <div className="p-1.5 bg-slate-900 rounded border border-slate-800 text-slate-400 line-through truncate text-[10px]">
                    {['sk', 'proj', '49fk829384729384'].join('-')} (OpenAI Key)
                  </div>
                  <div className="p-1.5 bg-emerald-950/80 rounded border border-emerald-500/40 text-emerald-300 font-bold truncate flex items-center justify-between">
                    <span>[REDACTED_API_KEY]</span>
                    <span className="text-[9px] uppercase tracking-wider text-emerald-400">Protected</span>
                  </div>
                </>
              ) : (
                <div className="p-2 bg-rose-950/40 rounded border border-rose-500/40 text-rose-300 text-[11px] font-mono">
                  {['sk', 'proj', '49fk829384729384'].join('-')} (Exposed!)
                </div>
              )}
            </div>
          </div>

          {/* Card 3: Free + Pro Exporter Formats */}
          <div className="group relative p-8 rounded-2xl bg-gradient-to-b from-[#0b1324] to-[#070c18] border border-slate-800 hover:border-blue-500/40 transition-all duration-300 shadow-xl overflow-hidden">
            <div className="p-3 rounded-xl bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 w-fit mb-6">
              <FileText className="w-6 h-6" />
            </div>
            <h3 className="text-xl font-bold text-white mb-2">Free &amp; Pro Export Engines</h3>
            <p className="text-slate-300 text-sm leading-relaxed mb-6">
              Stop fighting with malformed copy-pastes and clipped browser prints:
            </p>

            <ul className="space-y-3 text-xs text-slate-300">
              <li className="flex items-start gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>
                  <strong className="text-white">Obsidian Markdown &amp; JSON (Free):</strong> YAML metadata, backlinks, tags, and intact nested code fences.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
                <span>
                  <strong className="text-white">Styled KaTeX PDF (2/day Free, Unlimited Pro):</strong> Clean vector math equations, academic &amp; dev themes, zero clipping.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
                <span>
                  <strong className="text-white">Code ZIP Extractor (Pro):</strong> Unpacks multi-file code blocks with inferred, sanitized filenames and a manifest JSON.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
                <span>
                  <strong className="text-white">Word (.docx), Bulk ZIP &amp; CONTEXT.md (Pro):</strong> Client-side OOXML Word documents and handoff prompts for Cursor &amp; Claude Code.
                </span>
              </li>
            </ul>
          </div>

          {/* Card 4: Model Context Protocol (MCP) Server */}
          <div className="min-w-0 group relative p-8 rounded-2xl bg-gradient-to-b from-[#0b1324] to-[#070c18] border border-slate-800 hover:border-amber-500/40 transition-all duration-300 shadow-xl overflow-hidden">
            <div className="p-3 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20 w-fit mb-6">
              <Terminal className="w-6 h-6" />
            </div>
            <h3 className="text-xl font-bold text-white mb-2">Local MCP Stdio Server</h3>
            <p className="text-slate-300 text-sm leading-relaxed mb-4">
              Bring your vault straight into your IDE. Run the local Model Context Protocol server to expose your saved AI reasoning directly to Cursor, Claude Code, Windsurf, or Gemini CLI.
            </p>

            <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 font-mono text-xs text-slate-300">
              <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1.5">
                <span>In your Cursor mcp.json:</span>
                <button
                  onClick={handleMcpCopy}
                  className="flex items-center gap-1 text-[10px] text-blue-400 hover:text-white"
                >
                  {mcpCopied ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-400" />
                      <span className="text-emerald-400">Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>Copy Command</span>
                    </>
                  )}
                </button>
              </div>
              <div className="text-amber-300 font-bold p-2 bg-slate-900 rounded border border-slate-800 select-all overflow-x-auto whitespace-nowrap">
                npx -y vaultai-mcp
              </div>
              <div className="text-[10px] text-slate-400 mt-2">
                Reads exported JSON from ~/vaultai-exports · Tools: list_threads, search_vault, get_thread, get_code_artifacts
              </div>
            </div>
          </div>

          {/* Card 5: Slash Command Palette */}
          <div className="group relative p-8 rounded-2xl bg-gradient-to-b from-[#0b1324] to-[#070c18] border border-slate-800 hover:border-cyan-500/40 transition-all duration-300 shadow-xl overflow-hidden">
            <div className="p-3 rounded-xl bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 w-fit mb-6">
              <Sliders className="w-6 h-6" />
            </div>
            <h3 className="text-xl font-bold text-white mb-2">Slash Palette &amp; Prompt Library</h3>
            <p className="text-slate-300 text-sm leading-relaxed mb-4">
              Type <code className="font-mono text-xs text-cyan-400 bg-cyan-950/60 px-1 py-0.5 rounded border border-cyan-800/40">/&lt;shortcut&gt;</code> or <code className="font-mono text-xs text-cyan-400 bg-cyan-950/60 px-1 py-0.5 rounded border border-cyan-800/40">/vault</code> inside ChatGPT or Claude to search and insert saved prompt templates without touching the mouse.
            </p>

            {/* Clickable prompt chips */}
            <div className="flex items-center gap-1.5 mb-2.5">
              {(['refactor', 'security', 'math'] as const).map((k) => (
                <button
                  key={k}
                  onClick={() => setActivePromptKey(k)}
                  className={`px-2 py-0.5 rounded text-[10px] font-mono transition-colors ${
                    activePromptKey === k
                      ? 'bg-cyan-600 text-white font-bold'
                      : 'bg-slate-900 text-slate-400 hover:text-white'
                  }`}
                >
                  {k}
                </button>
              ))}
            </div>

            <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 font-mono text-[11px] text-slate-300 space-y-1.5">
              <div className="text-cyan-400 font-semibold">{currentPrompt.cmd}</div>
              <div className="text-slate-300 text-[10px] bg-slate-900 p-2 rounded border border-slate-800/80 leading-relaxed">
                &quot;{currentPrompt.prompt}&quot;
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
