'use client';

import { useState } from 'react';
import {
  ArrowRight,
  ShieldCheck,
  Zap,
  HardDrive,
  Terminal,
  FileCode,
  CheckCircle2,
  Lock,
  Search,
  Sparkles,
  Layers,
  FileText,
  Archive,
} from 'lucide-react';
import { openInstallExtensionModal } from './InstallExtensionModal';

const SUPPORTED_PLATFORMS = [
  {
    name: 'ChatGPT',
    domain: 'chatgpt.com',
    color: 'from-emerald-500/20 to-teal-500/20 text-emerald-400 border-emerald-500/30',
    dotColor: 'bg-emerald-400',
    icon: (
      <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
        <path d="M22.28 10.42c-.22-1.74-1.32-3.2-2.92-3.89-.35-.15-.72-.25-1.1-.31-.27-.85-.81-1.58-1.55-2.07-1.14-.76-2.58-.93-3.88-.47-.4-.95-1.14-1.71-2.09-2.14-1.48-.67-3.21-.49-4.52.48-1.07.79-1.73 2.03-1.8 3.37-.96.22-1.8.8-2.38 1.62-.92 1.3-1.12 2.97-.54 4.45-.63 1.05-.8 2.3-.47 3.5.51 1.87 2.07 3.25 3.99 3.53.25.79.77 1.48 1.48 1.95 1.15.76 2.59.93 3.9.46.41.97 1.16 1.74 2.13 2.18 1.49.67 3.23.49 4.54-.48 1.06-.78 1.72-2.01 1.8-3.34.93-.21 1.76-.77 2.34-1.57.94-1.3 1.16-2.98.59-4.48.65-1.05.83-2.32.47-3.52z" />
      </svg>
    ),
  },
  {
    name: 'Claude',
    domain: 'claude.ai',
    color: 'from-amber-500/20 to-orange-500/20 text-amber-400 border-amber-500/30',
    dotColor: 'bg-amber-400',
    icon: (
      <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="2" fill="none" />
        <path d="M12 7v10M7 12h10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    name: 'Google Gemini',
    domain: 'gemini.google.com',
    color: 'from-blue-500/20 to-cyan-500/20 text-blue-400 border-blue-500/30',
    dotColor: 'bg-blue-400',
    icon: (
      <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
        <path d="M12 2L14.5 9.5L22 12L14.5 14.5L12 22L9.5 14.5L2 12L9.5 9.5L12 2Z" />
      </svg>
    ),
  },
  {
    name: 'DeepSeek',
    domain: 'chat.deepseek.com',
    color: 'from-indigo-500/20 to-violet-500/20 text-indigo-400 border-indigo-500/30',
    dotColor: 'bg-indigo-400',
    icon: (
      <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
        <circle cx="8" cy="8" r="4" />
        <circle cx="16" cy="16" r="4" />
        <path d="M8 8L16 16" stroke="currentColor" strokeWidth="2" />
      </svg>
    ),
  },
  {
    name: 'Perplexity',
    domain: 'perplexity.ai',
    color: 'from-cyan-500/20 to-teal-500/20 text-cyan-300 border-cyan-500/30',
    dotColor: 'bg-cyan-400',
    icon: (
      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M12 3v18M5 8l7 4 7-4M5 16l7-4 7 4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    name: 'Grok',
    domain: 'grok.com',
    color: 'from-slate-500/20 to-zinc-500/20 text-slate-200 border-slate-500/40',
    dotColor: 'bg-slate-200',
    icon: (
      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
        <path d="M5 19L19 5M11 5h8v8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    name: 'NotebookLM',
    domain: 'notebooklm.google.com',
    color: 'from-violet-500/20 to-fuchsia-500/20 text-violet-300 border-violet-500/30',
    dotColor: 'bg-violet-400',
    icon: (
      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <rect x="4" y="4" width="16" height="16" rx="3" />
        <path d="M8 9h8M8 13h8M8 17h5" strokeLinecap="round" />
      </svg>
    ),
  },
];

export default function Hero() {
  const [heroTab, setHeroTab] = useState<'markdown' | 'mcp' | 'redacted'>('markdown');

  return (
    <section className="relative overflow-hidden pt-10 pb-20 md:pt-16 md:pb-28">
      {/* Background Gradients & Animated Grid Glow */}
      <div className="absolute inset-0 bg-grid-pattern opacity-45 pointer-events-none"></div>
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-5xl h-96 radial-glow-top pointer-events-none animate-glow-pulse"></div>
      <div className="absolute top-48 right-10 w-96 h-96 radial-glow-cyan pointer-events-none opacity-60"></div>
      <div className="absolute bottom-10 left-10 w-96 h-96 radial-glow-purple pointer-events-none opacity-50"></div>

      <div className="relative mx-auto max-w-6xl px-3 sm:px-6 lg:px-8 text-center">
        {/* Top Feature Pill (Wrapped & mobile-safe to prevent horizontal overflow on 320px screens) */}
        <div className="inline-flex max-w-full flex-wrap items-center justify-center gap-x-2 gap-y-1 px-3.5 py-1.5 rounded-full bg-slate-900/90 border border-slate-700/80 text-[11px] sm:text-xs text-slate-300 shadow-lg shadow-blue-900/20 mb-8 hover:border-blue-500/60 hover:bg-slate-900 transition-all cursor-default backdrop-blur-md text-center">
          <span className="flex h-2 w-2 relative shrink-0">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
          </span>
          <span className="font-semibold text-white">v1.0 Launch Ready</span>
          <span className="text-slate-500 hidden sm:inline">•</span>
          <span className="text-slate-400 hidden sm:inline">Zero Cloud Relay</span>
          <span className="text-slate-500">•</span>
          <span className="text-blue-400 font-medium">Sub-50ms Offline MiniSearch</span>
        </div>

        {/* Hero Title */}
        <h1 className="text-2xl sm:text-5xl md:text-6xl lg:text-7xl font-extrabold tracking-tight text-white max-w-4xl mx-auto leading-[1.18] sm:leading-[1.1] break-words">
          Your Private, Local-First Vault for{' '}
          <span className="bg-gradient-to-r from-blue-400 via-sky-300 to-indigo-400 bg-clip-text text-transparent">
            Every AI Conversation
          </span>
        </h1>

        {/* Hero Subtitle */}
        <p className="mt-6 text-sm sm:text-lg md:text-xl text-slate-300 max-w-2xl mx-auto leading-relaxed px-2">
          Capture chats across <strong className="text-white font-semibold">ChatGPT, Claude, Gemini, DeepSeek, Perplexity, Grok &amp; NotebookLM</strong> in one click. Search everything offline in 50ms, strip secrets automatically, and export clean Obsidian Markdown, KaTeX PDFs, or code ZIPs.
        </p>

        {/* Hero Action Buttons */}
        <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-4 px-2">
          <button
            type="button"
            onClick={openInstallExtensionModal}
            className="group relative inline-flex items-center justify-center gap-2.5 px-6 sm:px-8 py-3.5 sm:py-4 text-sm sm:text-base font-bold text-white bg-gradient-to-r from-blue-600 to-indigo-600 rounded-xl hover:from-blue-500 hover:to-indigo-500 shadow-xl shadow-blue-500/30 hover:shadow-blue-500/50 active:scale-95 transition-all w-full sm:w-auto"
          >
            <span>Get VaultAI for Chrome &amp; Edge</span>
            <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
          </button>

          <a
            href="#live-demo"
            className="inline-flex items-center justify-center gap-2.5 px-5 sm:px-7 py-3.5 sm:py-4 text-sm sm:text-base font-semibold text-slate-200 bg-slate-900/90 border border-slate-700/80 rounded-xl hover:bg-slate-800 hover:text-white hover:border-slate-600 active:scale-95 transition-all w-full sm:w-auto shadow-sm backdrop-blur-md"
          >
            <Zap className="w-4 h-4 text-amber-400 animate-pulse" />
            <span>Try Interactive Side Panel Demo</span>
          </a>
        </div>

        {/* Floating Product Preview Showcase Graphic */}
        <div className="relative mt-12 sm:mt-14 max-w-5xl mx-auto">
          {/* Floating Micro-Badges (Visible on xl to avoid clipping/overflow on 1024px screens) */}
          <div className="hidden xl:flex items-center gap-2 absolute -top-4 -left-6 z-20 px-3.5 py-2 rounded-xl bg-slate-900/95 border border-slate-700 shadow-2xl text-xs font-semibold text-white animate-float-slow backdrop-blur-md">
            <span className="p-1 rounded-lg bg-emerald-500/20 text-emerald-400">
              <Zap className="w-3.5 h-3.5" />
            </span>
            <span>Instant 1-Click Save (Alt+S)</span>
          </div>

          <div className="hidden xl:flex items-center gap-2 absolute -bottom-4 -right-4 z-20 px-3.5 py-2 rounded-xl bg-slate-900/95 border border-slate-700 shadow-2xl text-xs font-semibold text-white animate-float-delayed backdrop-blur-md">
            <span className="p-1 rounded-lg bg-blue-500/20 text-blue-400">
              <HardDrive className="w-3.5 h-3.5" />
            </span>
            <span>100% Client IndexedDB</span>
          </div>

          <div className="hidden xl:flex items-center gap-2 absolute top-1/2 -right-8 -translate-y-1/2 z-20 px-3.5 py-2 rounded-xl bg-slate-900/95 border border-slate-700 shadow-2xl text-xs font-semibold text-white animate-float-slow backdrop-blur-md">
            <span className="p-1 rounded-lg bg-indigo-500/20 text-indigo-400">
              <Terminal className="w-3.5 h-3.5" />
            </span>
            <span>Local MCP stdio ready</span>
          </div>

          {/* Browser Window Mockup Frame */}
          <div className="rounded-2xl border border-slate-700/80 bg-[#090e1a] shadow-2xl shadow-blue-950/40 overflow-hidden text-left">
            {/* Simulated Browser Chrome Top Header with Resilient Destination URL Bar */}
            <div className="flex items-center justify-between px-2.5 sm:px-4 py-2 sm:py-3 bg-[#0a101f] border-b border-slate-800 text-xs text-slate-400 gap-2">
              <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
                <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                  <span className="w-2.5 sm:w-3 h-2.5 sm:h-3 rounded-full bg-rose-500/80"></span>
                  <span className="w-2.5 sm:w-3 h-2.5 sm:h-3 rounded-full bg-amber-500/80"></span>
                  <span className="w-2.5 sm:w-3 h-2.5 sm:h-3 rounded-full bg-emerald-500/80"></span>
                </div>
                {/* Destination URL Bar — Fluid flex-1 with safe max-width and truncate to prevent overlapping at all sizes */}
                <div className="ml-1 sm:ml-2 flex items-center gap-1.5 px-2 sm:px-3 py-1 rounded-md bg-slate-900 border border-slate-800 text-[10px] sm:text-[11px] text-slate-300 min-w-0 flex-1 max-w-[190px] xs:max-w-[240px] sm:max-w-xs md:max-w-sm">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0"></span>
                  <span className="font-mono truncate">https://claude.ai/chat/auth-rotation</span>
                </div>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-500/10 border border-blue-500/20 text-[10px] text-blue-300 font-medium">
                  <Layers className="w-3 h-3" />
                  <span>Chrome Side Panel</span>
                </span>
                <div className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-bold border border-emerald-500/30 flex items-center gap-1 shrink-0 whitespace-nowrap">
                  <Sparkles className="w-2.5 h-2.5" />
                  <span className="hidden xs:inline">Captured (38ms)</span>
                  <span className="xs:hidden">Captured</span>
                </div>
              </div>
            </div>

            {/* Split View: Left (Web Chat) & Right (VaultAI Side Panel) */}
            <div className="grid grid-cols-1 md:grid-cols-12 min-h-[320px]">
              {/* Left Column: AI Conversation View (7 cols) */}
              <div className="md:col-span-7 min-w-0 p-5 bg-[#060b17] border-b md:border-b-0 md:border-r border-slate-800 flex flex-col justify-between">
                <div className="min-w-0">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-800/80 mb-3 gap-2">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span className="p-1 rounded-md bg-amber-500/10 text-amber-400 border border-amber-500/20 text-xs font-semibold shrink-0">
                        Claude 3.7 Sonnet
                      </span>
                      <span className="text-xs text-slate-400 font-medium truncate">
                        JWT Token Rotation with Redis
                      </span>
                    </div>
                    <span className="text-[10px] text-slate-400 font-mono shrink-0">10 mins ago</span>
                  </div>

                  <div className="space-y-3 text-xs">
                    <div className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800 text-slate-300">
                      <span className="text-[10px] font-bold uppercase text-slate-400 block mb-1">
                        You:
                      </span>
                      How do I prevent token reuse replay attacks in Fastify with Redis token family tracking?
                    </div>

                    <div className="p-2.5 rounded-lg bg-slate-900/40 border border-slate-800/60 text-slate-300">
                      <span className="text-[10px] font-bold uppercase text-amber-400 block mb-1">
                        Claude Response:
                      </span>
                      Track active family tokens in Redis. When a refresh occurs, issue a new pair and blacklist the previous token with TTL:
                      <div className="mt-2 p-2 rounded bg-slate-950 font-mono text-[11px] text-slate-300 border border-slate-800/90 overflow-x-auto">
                        <code>
                          const API_TOKEN = <span className="text-emerald-400 bg-emerald-950/80 px-1 py-0.5 rounded border border-emerald-500/30 font-bold">[REDACTED_API_KEY]</span>;
                          <br />
                          await redis.sadd(`family:${'{id}'}:revoked`, tokenHash);
                        </code>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-slate-400">
                  <span className="flex items-center gap-1.5 text-emerald-400 font-medium shrink-0">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>0 Sensitive API Keys Leaked</span>
                  </span>
                  <span className="font-mono text-slate-400 shrink-0">IndexedDB: 42 KB</span>
                </div>
              </div>

              {/* Right Column: VaultAI Side Panel (5 cols) */}
              <div className="md:col-span-5 min-w-0 p-4 bg-[#0a1224] flex flex-col justify-between">
                <div className="min-w-0">
                  <div className="flex items-center justify-between pb-2.5 border-b border-slate-800 mb-3">
                    <span className="text-xs font-bold text-white flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-blue-500"></span>
                      VaultAI Organizer
                    </span>
                    <span className="text-[10px] font-mono text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded border border-emerald-500/20">
                      Search &lt;14ms
                    </span>
                  </div>

                  {/* Interactive preview tabs */}
                  <div className="flex items-center gap-1 mb-3">
                    <button
                      onClick={() => setHeroTab('markdown')}
                      className={`flex-1 py-1 px-2 rounded text-[10px] font-medium transition-colors ${
                        heroTab === 'markdown'
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-900 text-slate-400 hover:text-white'
                      }`}
                    >
                      Obsidian
                    </button>
                    <button
                      onClick={() => setHeroTab('mcp')}
                      className={`flex-1 py-1 px-2 rounded text-[10px] font-medium transition-colors ${
                        heroTab === 'mcp'
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-900 text-slate-400 hover:text-white'
                      }`}
                    >
                      MCP Stdio
                    </button>
                    <button
                      onClick={() => setHeroTab('redacted')}
                      className={`flex-1 py-1 px-2 rounded text-[10px] font-medium transition-colors ${
                        heroTab === 'redacted'
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-900 text-slate-400 hover:text-white'
                      }`}
                    >
                      Redactor
                    </button>
                  </div>

                  {/* Tab Body */}
                  <div className="p-2.5 rounded-lg bg-slate-950 font-mono text-[11px] text-slate-300 border border-slate-800/80 min-h-[140px] overflow-x-auto">
                    {heroTab === 'markdown' && (
                      <div className="space-y-1">
                        <div className="text-slate-400">---</div>
                        <div className="text-blue-300">title: "JWT Token Rotation"</div>
                        <div className="text-blue-300">platform: "claude"</div>
                        <div className="text-blue-300">tags: [auth, redis, security]</div>
                        <div className="text-slate-400">---</div>
                        <div className="text-emerald-400"># Ready for Obsidian Vault</div>
                      </div>
                    )}
                    {heroTab === 'mcp' && (
                      <div className="space-y-1.5">
                        <div className="text-amber-400 font-bold">$ npx -y vaultai-mcp</div>
                        <div className="text-slate-400 text-[10px]">Exposed tools to Cursor:</div>
                        <div className="text-blue-300">• list_threads / search_vault(query)</div>
                        <div className="text-blue-300">• get_thread(id)</div>
                        <div className="text-blue-300">• get_code_artifacts(id)</div>
                      </div>
                    )}
                    {heroTab === 'redacted' && (
                      <div className="space-y-1.5">
                        <div className="text-emerald-400 font-bold">Sanitization Engine:</div>
                        <div className="text-slate-400 line-through text-[10px]">
                          {['sk', 'ant', 'api03'].join('-')}••••••••
                        </div>
                        <div className="text-emerald-300 bg-emerald-950/80 px-1 py-0.5 rounded text-[10px] font-bold">
                          ✓ Replaced with [REDACTED_API_KEY]
                        </div>
                        <div className="text-slate-400 text-[10px]">
                          Matches OpenAI, Anthropic, AWS, GitHub PATs
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-3 pt-2 border-t border-slate-800 text-[10px] text-slate-400 flex items-center justify-between">
                  <span>Press <kbd className="px-1 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300">Alt+S</kbd> to save</span>
                  <a href="#live-demo" className="text-blue-400 hover:underline">
                    Interactive Demo →
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Micro-Interaction Platform Bar */}
        <div className="mt-12 sm:mt-14 pt-8 border-t border-slate-800/80 max-w-6xl mx-auto px-1">
          <p className="text-[11px] sm:text-xs uppercase tracking-widest text-slate-400 font-semibold mb-4">
            Unified Zero-Login Capture Across All 7 Leading LLMs
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 sm:gap-2.5">
            {SUPPORTED_PLATFORMS.map((platform) => (
              <div
                key={platform.name}
                className="group flex items-center justify-start sm:justify-center gap-2 sm:gap-2.5 px-2.5 sm:px-3 py-2 sm:py-2.5 rounded-xl bg-slate-900/60 border border-slate-800 hover:border-slate-700 hover:bg-slate-900/90 transition-all cursor-default min-w-0"
              >
                <span className={`p-1.5 rounded-lg bg-gradient-to-br ${platform.color} border shrink-0`}>
                  {platform.icon}
                </span>
                <div className="text-left min-w-0">
                  <div className="text-[11px] sm:text-xs font-semibold text-slate-200 group-hover:text-white transition-colors truncate">
                    {platform.name}
                  </div>
                  <div className="flex items-center gap-1.5 text-[9px] sm:text-[10px] text-slate-400">
                    <span className={`w-1.5 h-1.5 rounded-full ${platform.dotColor} shrink-0`}></span>
                    <span className="truncate">1-Click Save</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Guarantee Pills */}
        <div className="mt-8 flex flex-wrap items-center justify-center gap-x-4 sm:gap-x-6 gap-y-2 text-[11px] sm:text-xs font-medium text-slate-400 px-2">
          <div className="flex items-center gap-1.5 shrink-0">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            <span>Zero Sign-up or Accounts</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <HardDrive className="w-3.5 h-3.5 text-blue-400" />
            <span>100% Client-Side IndexedDB</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <Lock className="w-3.5 h-3.5 text-indigo-400" />
            <span>No Unsafe DOM Sinks / Strict MV3</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <Terminal className="w-3.5 h-3.5 text-amber-400" />
            <span>Open MCP Stdio Server for Cursor</span>
          </div>
        </div>
      </div>
    </section>
  );
}
