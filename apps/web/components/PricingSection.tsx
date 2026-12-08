'use client';

import { useState } from 'react';
import {
  Check,
  Sparkles,
  Shield,
  ArrowRight,
  Zap,
  CreditCard,
  Lock,
  CheckCircle2,
  HelpCircle,
} from 'lucide-react';
import { openInstallExtensionModal } from './InstallExtensionModal';

interface PricingProps {
  monthlyUrl: string;
  annualUrl: string;
  lifetimeUrl: string;
}

export default function PricingSection({ monthlyUrl, annualUrl, lifetimeUrl }: PricingProps) {
  const [billingCycle, setBillingCycle] = useState<'lifetime' | 'annual' | 'monthly'>('lifetime');

  return (
    <section id="pricing" className="py-24 relative bg-[#020617] border-t border-slate-800/80">
      {/* Background glow */}
      <div className="absolute top-1/3 left-1/2 -translate-x-1/2 w-full max-w-4xl h-80 radial-glow-top pointer-events-none opacity-40"></div>

      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-3xl mx-auto mb-14">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-400 text-xs font-semibold uppercase tracking-wider mb-3">
            <CreditCard className="w-3.5 h-3.5" />
            <span>Honest, Transparent Pricing</span>
          </div>
          <h2 className="text-3xl sm:text-4xl md:text-5xl font-extrabold text-white tracking-tight">
            Pay Once for Lifetime Freedom, or Subscribe Flexibly
          </h2>
          <p className="mt-4 text-base sm:text-lg text-slate-400">
            No forced recurring locks. Local-first software that respects your wallet. Global VAT/GST handled automatically by Dodo Payments.
          </p>

          {/* Billing Switcher Pills (Wrap-safe for mobile screens <420px) */}
          <div className="flex flex-wrap sm:inline-flex items-center justify-center p-1 mt-8 rounded-2xl sm:rounded-xl bg-slate-900 border border-slate-800 text-[11px] sm:text-xs font-medium max-w-full gap-1">
            <button
              type="button"
              aria-pressed={billingCycle === 'lifetime'}
              onClick={() => setBillingCycle('lifetime')}
              className={`flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg transition-all ${
                billingCycle === 'lifetime'
                  ? 'bg-blue-600 text-white font-semibold shadow-md shadow-blue-500/20'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <span>Lifetime Deal</span>
              <span className="px-1.5 py-0.5 text-[9px] sm:text-[10px] bg-emerald-500/20 text-emerald-300 rounded border border-emerald-500/30 font-bold">
                EARLY BIRD
              </span>
            </button>

            <button
              type="button"
              aria-pressed={billingCycle === 'annual'}
              onClick={() => setBillingCycle('annual')}
              className={`flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg transition-all ${
                billingCycle === 'annual'
                  ? 'bg-blue-600 text-white font-semibold shadow-md shadow-blue-500/20'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <span>Annual ($19/yr)</span>
              <span className="text-[9px] sm:text-[10px] text-blue-300">Save 82%</span>
            </button>

            <button
              type="button"
              aria-pressed={billingCycle === 'monthly'}
              onClick={() => setBillingCycle('monthly')}
              className={`flex-1 sm:flex-none px-3 sm:px-4 py-2 rounded-lg transition-all text-center ${
                billingCycle === 'monthly'
                  ? 'bg-blue-600 text-white font-semibold shadow-md shadow-blue-500/20'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <span>Monthly ($9/mo)</span>
            </button>
          </div>
        </div>

        {/* Pricing Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 sm:gap-8 max-w-6xl mx-auto items-stretch">
          {/* Tier 1: Free */}
          <div className="flex flex-col justify-between p-6 sm:p-8 rounded-2xl bg-[#090e1a] border border-slate-800 shadow-xl">
            <div>
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-xl font-bold text-white">Free Community</h3>
                <span className="text-xs text-slate-400 px-2 py-0.5 rounded bg-slate-800">
                  Forever Free
                </span>
              </div>
              <div className="flex items-baseline gap-1 mb-2">
                <span className="text-4xl font-extrabold text-white">$0</span>
                <span className="text-sm text-slate-400">/ user</span>
              </div>
              <p className="text-xs text-slate-400 mb-6">
                Zero sign-up required. Essential local-first chat capture and offline search.
              </p>

              <div className="space-y-3 border-t border-slate-800/80 pt-6 text-xs text-slate-300">
                <div className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>All 7 AI platforms (ChatGPT, Claude, Gemini, DeepSeek, Perplexity, Grok, NotebookLM)</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Alt+S instant capture, Selective Turn Picker &amp; unlimited folders, tags, and slash prompts</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>BYOK AI Auto-Title, Auto-Tag &amp; Semantic Search (bring your Gemini/OpenAI key)</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>2 watermarked Minimal Styled KaTeX PDFs / day + local MCP preview (up to 3 threads)</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Obsidian YAML Markdown (.md), Plain Text (.txt), JSON &amp; obsidian:// URI export</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Sub-50ms offline MiniSearch, Secret &amp; PII Redactor + AES-256-GCM backup</span>
                </div>
              </div>
            </div>

            <div className="pt-8">
              <button
                type="button"
                onClick={openInstallExtensionModal}
                className="block w-full py-3 text-center text-xs font-semibold rounded-xl bg-slate-800 text-slate-200 hover:bg-slate-700 hover:text-white transition-colors"
              >
                Install Free Extension
              </button>
            </div>
          </div>

          {/* Tier 2: Lifetime Pro (Featured when Lifetime billing tab is selected) */}
          <div
            className={`relative flex flex-col justify-between p-6 sm:p-8 rounded-2xl transition-all ${
              billingCycle === 'lifetime'
                ? 'bg-gradient-to-b from-[#0e1833] to-[#0a1124] border-2 border-blue-500 shadow-2xl shadow-blue-500/20 transform md:-translate-y-2'
                : 'bg-[#090e1a] border border-slate-800 shadow-xl'
            }`}
          >
            {/* Best Value Banner */}
            <div
              className={`absolute -top-3.5 left-1/2 -translate-x-1/2 px-3.5 py-1 rounded-full text-[11px] font-bold tracking-wide uppercase shadow-md flex items-center gap-1.5 whitespace-nowrap ${
                billingCycle === 'lifetime'
                  ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white'
                  : 'bg-slate-800 border border-slate-700 text-slate-300'
              }`}
            >
              <Sparkles
                className={`w-3 h-3 ${
                  billingCycle === 'lifetime' ? 'text-amber-300' : 'text-slate-400'
                }`}
              />
              <span>
                {billingCycle === 'lifetime' ? 'Selected • Early Bird' : 'Best Value • Early Bird'}
              </span>
            </div>

            <div>
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-xl font-bold text-white">Lifetime Pro</h3>
                <span className="text-xs font-semibold text-emerald-400 px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30">
                  Pay Once, Own Forever
                </span>
              </div>
              <div className="flex items-baseline gap-1.5 mb-2">
                <span className="text-5xl font-extrabold text-white">$39</span>
                <span className="text-sm font-medium text-slate-400">one-time payment</span>
              </div>
              <p className="text-xs text-blue-200/80 mb-6">
                Launch-week Early Bird offer before retiring Lifetime &amp; raising Annual post-launch. All 7 platforms, Word .docx, bulk sync, and updates.
              </p>

              <div className="space-y-3 border-t border-blue-500/30 pt-6 text-xs text-slate-200">
                <div className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-blue-400 shrink-0" />
                  <span className="font-semibold text-white">Bulk Obsidian Vault .zip + Word (.docx) local export</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-blue-400 shrink-0" />
                  <span className="font-semibold text-white">Persisted Direct Obsidian Folder Sync &amp; Full-Vault MCP Sync</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-blue-400 shrink-0" />
                  <span>Notion Direct Push (full paginated blocks)</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-blue-400 shrink-0" />
                  <span>Unlimited Styled KaTeX PDFs, Academic/Dark-Dev Themes &amp; Watermark Removal</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-blue-400 shrink-0" />
                  <span>Code &amp; Artifact ZIP Extractor + CONTEXT.md Handoff</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-blue-400 shrink-0" />
                  <span>Cross-Model Diff across saved threads</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-blue-400 shrink-0" />
                  <span>Activate on up to 3 personal browsers / machines</span>
                </div>
              </div>
            </div>

            <div className="pt-8">
              <a
                href={lifetimeUrl}
                className={`group flex items-center justify-center gap-2 w-full py-3.5 text-center text-sm font-bold rounded-xl active:scale-95 transition-all ${
                  billingCycle === 'lifetime'
                    ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white hover:from-blue-500 hover:to-indigo-500 shadow-lg shadow-blue-500/30'
                    : 'bg-slate-800 text-slate-200 hover:bg-slate-700 hover:text-white'
                }`}
              >
                <span>Get Lifetime Pro for $39</span>
                <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </a>
              <div className="mt-2.5 flex items-center justify-center gap-2 text-[11px] text-slate-400">
                <Shield className="w-3 h-3 text-emerald-400" />
                <span>30-Day Money-Back Guarantee • Instant License Key</span>
              </div>
            </div>
          </div>

          {/* Tier 3: Pro Subscription (Featured when Annual or Monthly billing tab is selected) */}
          <div
            className={`relative flex flex-col justify-between p-6 sm:p-8 rounded-2xl transition-all ${
              billingCycle !== 'lifetime'
                ? 'bg-gradient-to-b from-[#0e1833] to-[#0a1124] border-2 border-blue-500 shadow-2xl shadow-blue-500/20 transform md:-translate-y-2'
                : 'bg-[#090e1a] border border-slate-800 shadow-xl'
            }`}
          >
            {billingCycle !== 'lifetime' && (
              <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 px-3.5 py-1 rounded-full bg-gradient-to-r from-blue-600 to-indigo-600 text-white text-[11px] font-bold tracking-wide uppercase shadow-md flex items-center gap-1.5 whitespace-nowrap">
                <Zap className="w-3 h-3 text-amber-300" />
                <span>
                  {billingCycle === 'annual' ? 'Selected • Save 82% Yearly' : 'Selected • Flexible Monthly'}
                </span>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-xl font-bold text-white">Pro Subscription</h3>
                <span className="text-xs text-slate-400 px-2 py-0.5 rounded bg-slate-800">
                  Cancel Anytime
                </span>
              </div>
              <div className="flex items-baseline gap-1 mb-2">
                <span className="text-4xl font-extrabold text-white">
                  {billingCycle === 'annual' ? '$19' : '$9'}
                </span>
                <span className="text-sm text-slate-400">
                  {billingCycle === 'annual' ? '/year' : '/month'}
                </span>
              </div>
              <p className="text-xs text-slate-400 mb-6">
                {billingCycle === 'annual'
                  ? 'Billed annually (~$1.58/mo equivalent). Save 82% compared to monthly.'
                  : 'Billed monthly ($9/mo). Cancel anytime with 1 click in customer portal.'}
              </p>

              <div className="space-y-3 border-t border-slate-800/80 pt-6 text-xs text-slate-300">
                <div className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Bulk Obsidian ZIP, Word (.docx) &amp; Persisted Folder Sync</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Full-Vault MCP Sync, Notion Push &amp; Cross-Model Diff</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Unlimited KaTeX PDFs, Themes, Code ZIPs &amp; CONTEXT.md</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Activate on up to 3 personal browsers / machines</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Dodo Payments invoice &amp; tax receipts</span>
                </div>
              </div>
            </div>

            <div className="pt-8">
              <a
                href={billingCycle === 'annual' ? annualUrl : monthlyUrl}
                className={`group flex items-center justify-center gap-2 w-full py-3.5 text-center text-xs sm:text-sm font-bold rounded-xl active:scale-95 transition-all ${
                  billingCycle !== 'lifetime'
                    ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white hover:from-blue-500 hover:to-indigo-500 shadow-lg shadow-blue-500/30'
                    : 'bg-slate-800 text-slate-200 hover:bg-slate-700 hover:text-white'
                }`}
              >
                <span>
                  {billingCycle === 'annual' ? 'Subscribe Annual ($19/yr)' : 'Subscribe Monthly ($9/mo)'}
                </span>
                {billingCycle !== 'lifetime' && (
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                )}
              </a>
            </div>
          </div>
        </div>

        {/* Competitor Lifetime Value Comparison */}
        <div className="mt-14 max-w-5xl mx-auto rounded-2xl border border-slate-800 bg-[#070c18] p-6 sm:p-8 shadow-xl">
          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2 mb-6">
            <div>
              <h3 className="text-lg sm:text-xl font-bold text-white">
                Why Developers Switch to VaultAI ($39 Lifetime Early Bird)
              </h3>
              <p className="text-xs sm:text-sm text-slate-400 mt-1">
                Habit-forming daily capture stays $0 forever—without paying $99–$199+ for basic lifetime export tools.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 self-start sm:self-auto px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-[11px] font-semibold text-emerald-300">
              Save $60–$160+ vs Alternatives
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[540px] text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                  <th className="py-3 pr-4">Tool</th>
                  <th className="py-3 px-4">Lifetime Price</th>
                  <th className="py-3 px-4">Privacy &amp; Permissions</th>
                  <th className="py-3 pl-4">Developer &amp; Export Stack</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                <tr className="bg-blue-950/25">
                  <td className="py-3.5 pr-4 font-bold text-white">
                    VaultAI <span className="ml-1 text-[10px] font-semibold text-blue-300">(Early Bird)</span>
                  </td>
                  <td className="py-3.5 px-4 font-extrabold text-emerald-400">$39 once</td>
                  <td className="py-3.5 px-4 text-slate-200">
                    Zero login, 100% IndexedDB, 7 narrow host permissions (no &lt;all_urls&gt;)
                  </td>
                  <td className="py-3.5 pl-4 text-slate-200">
                    7 LLMs, KaTeX PDF, DOCX, Code ZIP, CONTEXT.md, Direct Folder Sync, Notion, Local MCP
                  </td>
                </tr>
                <tr>
                  <td className="py-3.5 pr-4 font-semibold text-slate-300">Echoes</td>
                  <td className="py-3.5 px-4 font-mono text-slate-400">$199.99 once</td>
                  <td className="py-3.5 px-4 text-slate-400">Account / cloud-centric workflow</td>
                  <td className="py-3.5 pl-4 text-slate-400">Search &amp; export without local MCP stdio or client-side DOCX/Secret Shield</td>
                </tr>
                <tr>
                  <td className="py-3.5 pr-4 font-semibold text-slate-300">AI Toolbox</td>
                  <td className="py-3.5 px-4 font-mono text-slate-400">$99–$199 once</td>
                  <td className="py-3.5 px-4 text-slate-400">Higher-cost bundled add-on tier</td>
                  <td className="py-3.5 pl-4 text-slate-400">Lacks VaultAI&apos;s local MCP bridge, Selective Turn Picker &amp; KaTeX Print Studio</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Payment Methods Trust Bar */}
        <div className="mt-14 pt-8 border-t border-slate-800/80 text-center max-w-3xl mx-auto">
          <div className="flex flex-wrap items-center justify-center gap-6 text-xs text-slate-400 font-medium">
            <span className="flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-blue-400" />
              <span>256-Bit SSL Encrypted Checkout</span>
            </span>
            <span className="flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-emerald-400" />
              <span>Merchant of Record: Dodo Payments</span>
            </span>
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-indigo-400" />
              <span>Cards, Apple Pay, Google Pay, Pix</span>
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
