'use client';

import { useState } from 'react';
import {
  MousePointerClick,
  Database,
  Share2,
  Sparkles,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  Terminal,
  FileCode,
  Lock,
} from 'lucide-react';

const STEPS = [
  {
    step: '01',
    title: '1-Click Capture While You Chat',
    subtitle: 'Zero context switching',
    badge: 'Works on All 7 Platforms',
    icon: MousePointerClick,
    accent: 'blue',
    description:
      'While chatting on ChatGPT, Claude, Gemini, DeepSeek, Perplexity, Grok, or NotebookLM, click the floating VaultAI button or open the Side Panel. VaultAI extracts the complete message history, code blocks, and math formulas silently.',
    codePreview: {
      type: 'dom-scanner',
      badge: 'DOM Parser Active',
      status: 'Extracting clean markdown nodes',
      details: [
        'Detected: Claude 3.7 Sonnet thread',
        'Parsed: 18 messages & 4 TypeScript blocks',
        'Status: Cleaned KaTeX math equations',
      ],
    },
  },
  {
    step: '02',
    title: 'Indexed Locally & Secrets Masked',
    subtitle: '100% Client-Side IndexedDB',
    badge: '0 Cloud Servers',
    icon: Database,
    accent: 'emerald',
    description:
      'Data never leaves your machine. Your thread is immediately tokenized by MiniSearch for sub-50ms offline search, while our sanitization engine intercepts API keys (sk-...) and tokens before export.',
    codePreview: {
      type: 'redactor',
      badge: 'MiniSearch + Regex Redactor',
      status: 'Dexie.js IndexedDB commit',
      details: [
        'sk-ant-api03-9F9... → [REDACTED_API_KEY]',
        'Tokenized 4,120 query terms in 18ms',
        'Storage: 0 bytes uploaded to cloud',
      ],
    },
  },
  {
    step: '03',
    title: 'Export Clean Files or Query in Cursor',
    subtitle: 'Obsidian, PDF & Native MCP',
    badge: 'Universal Exporters',
    icon: Share2,
    accent: 'indigo',
    description:
      'Generate perfect Obsidian Markdown with YAML frontmatter, vector KaTeX math PDFs, or multi-file code ZIPs. Or query your vault directly from Cursor or Claude Code using our free stdio MCP server.',
    codePreview: {
      type: 'exporters',
      badge: 'MCP Stdio Protocol Ready',
      status: '4 Pro Exporters Generated',
      details: [
        'Exported: obsidian-vault/jwt-auth.md',
        'Exported: math-proof-vector.pdf',
        'IDE Tool: vaultai-mcp local stdio',
      ],
    },
  },
];

export default function WorkflowSection() {
  const [activeStep, setActiveStep] = useState(0);

  return (
    <section id="how-it-works" className="py-24 relative overflow-hidden bg-[#030712] border-t border-slate-800/80">
      {/* Background radial glow */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-full max-w-5xl h-96 radial-glow-cyan pointer-events-none opacity-30"></div>

      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="text-center max-w-3xl mx-auto mb-16">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-400 text-xs font-semibold uppercase tracking-wider mb-3">
            <Sparkles className="w-3.5 h-3.5" />
            <span>How VaultAI Works</span>
          </div>
          <h2 className="text-3xl sm:text-4xl md:text-5xl font-extrabold text-white tracking-tight">
            From Fleeting Web Chat to Permanent Knowledge in 3 Steps
          </h2>
          <p className="mt-4 text-base sm:text-lg text-slate-400">
            Engineered from day one for developers, researchers, and power users who refuse to lose their best AI solutions.
          </p>
        </div>

        {/* 3 Step Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {STEPS.map((item, idx) => {
            const Icon = item.icon;
            const isSelected = activeStep === idx;
            return (
              <div
                key={item.step}
                onClick={() => setActiveStep(idx)}
                className={`min-w-0 group relative flex flex-col justify-between p-7 rounded-2xl border transition-all duration-300 cursor-pointer ${
                  isSelected
                    ? 'bg-gradient-to-b from-[#0c152a] to-[#070d1d] border-blue-500/60 shadow-xl shadow-blue-500/10'
                    : 'bg-[#070c18] border-slate-800 hover:border-slate-700 hover:bg-[#0a1122]'
                }`}
              >
                <div>
                  {/* Step Top Bar */}
                  <div className="flex items-center justify-between mb-5">
                    <span className="font-mono text-2xl font-black text-slate-500 group-hover:text-blue-400 transition-colors">
                      {item.step}
                    </span>
                    <span
                      className={`text-[10px] font-semibold uppercase tracking-wider px-2.5 py-1 rounded-full border ${
                        isSelected
                          ? 'bg-blue-500/20 text-blue-300 border-blue-500/40'
                          : 'bg-slate-800 text-slate-400 border-slate-700'
                      }`}
                    >
                      {item.badge}
                    </span>
                  </div>

                  <div className="flex items-center gap-3 mb-3">
                    <div
                      className={`p-2.5 rounded-xl border ${
                        isSelected
                          ? 'bg-blue-500/20 text-blue-400 border-blue-500/30'
                          : 'bg-slate-800/80 text-slate-400 border-slate-700'
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-base sm:text-lg font-bold text-white group-hover:text-blue-300 transition-colors">
                        {item.title}
                      </h3>
                      <p className="text-xs text-slate-400">{item.subtitle}</p>
                    </div>
                  </div>

                  <p className="text-xs sm:text-sm text-slate-300 leading-relaxed mt-3">
                    {item.description}
                  </p>
                </div>

                {/* Step Simulated Terminal Mini-Widget */}
                <div className="mt-6 pt-4 border-t border-slate-800/80">
                  <div className="p-3 rounded-xl bg-slate-950 border border-slate-800/80 font-mono text-[11px] space-y-1.5">
                    <div className="flex items-center justify-between text-slate-400 text-[10px] border-b border-slate-800 pb-1 mb-1">
                      <span className="flex items-center gap-1 text-slate-300">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                        <span>{item.codePreview.badge}</span>
                      </span>
                      <span className="text-blue-400">VaultAI v1.0</span>
                    </div>
                    {item.codePreview.details.map((line, lIdx) => (
                      <div key={lIdx} className="flex items-center gap-1.5 text-slate-300">
                        <span className="text-blue-400">›</span>
                        <span className="truncate">{line}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
