'use client';

import { Shield, Check, X, Lock, HardDrive, EyeOff } from 'lucide-react';

const COMPARISON_ROWS = [
  {
    feature: 'Conversation Storage Location',
    vaultai: '100% Local IndexedDB (in your own browser sandbox)',
    others: 'Uploaded to 3rd-party cloud database (Supabase/AWS)',
    isVaultAdvantage: true,
  },
  {
    feature: 'User Account & Email Required',
    vaultai: 'Zero accounts required. Works immediately after install.',
    others: 'Forced account sign-up, tracking IDs, marketing emails',
    isVaultAdvantage: true,
  },
  {
    feature: 'Browser Permissions Scope',
    vaultai: 'Narrow host permissions (only ChatGPT, Claude, Gemini, DeepSeek, Perplexity, Grok, NotebookLM)',
    others: 'Demands dangerous <all_urls> full browser access',
    isVaultAdvantage: true,
  },
  {
    feature: 'Secret & API Key Auto-Redaction',
    vaultai: 'Automated client-side regex masks sk-... and tokens before export',
    others: 'None (accidental credential leaks in exports)',
    isVaultAdvantage: true,
  },
  {
    feature: 'Full Offline Usability',
    vaultai: 'Sub-50ms search & export work 100% offline (e.g. on flights)',
    others: 'Broken without active cloud connection',
    isVaultAdvantage: true,
  },
  {
    feature: 'Local MCP Server (Cursor / Claude Code)',
    vaultai: 'Included open-source local stdio bridge (vaultai-mcp)',
    others: 'No developer IDE integration',
    isVaultAdvantage: true,
  },
  {
    feature: 'Export Formats',
    vaultai: 'Obsidian YAML, Styled KaTeX PDF, Code ZIPs, CONTEXT.md',
    others: 'Basic plain text or raw JSON only',
    isVaultAdvantage: true,
  },
];

export default function SecurityMatrix() {
  return (
    <section id="security" className="py-20 relative bg-[#030712]">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-3xl mx-auto mb-14">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-semibold uppercase tracking-wider mb-3">
            <Lock className="w-3.5 h-3.5" />
            <span>Zero-Cloud Privacy Guarantee</span>
          </div>
          <h2 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight">
            Why Engineering Teams Demand Local-First
          </h2>
          <p className="mt-4 text-base sm:text-lg text-slate-400">
            Never trust a Chrome extension that forces you to pipe sensitive company prompts, API designs, and proprietary code through their cloud.
          </p>
        </div>

        {/* Matrix Table */}
        <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-[#070c18] shadow-2xl">
          <table className="w-full text-left border-collapse min-w-[640px]">
            <thead>
              <tr className="border-b border-slate-800 bg-[#0c1426] text-xs uppercase tracking-wider font-semibold text-slate-300">
                <th className="py-4 px-6 w-1/3">Architecture &amp; Privacy</th>
                <th className="py-4 px-6 w-1/3 bg-blue-950/40 border-x border-blue-500/30 text-blue-400">
                  <div className="flex items-center gap-2">
                    <img src="/icon.svg" alt="VaultAI" className="w-5 h-5" />
                    <span className="font-bold text-white text-sm">VaultAI (Local-First)</span>
                  </div>
                </th>
                <th className="py-4 px-6 w-1/3 text-slate-400">
                  Legacy Cloud AI Scrapers
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 text-xs">
              {COMPARISON_ROWS.map((row, idx) => (
                <tr
                  key={row.feature}
                  className={`transition-colors hover:bg-slate-900/60 ${
                    idx % 2 === 0 ? 'bg-transparent' : 'bg-slate-900/20'
                  }`}
                >
                  <td className="py-4 px-6 font-medium text-slate-200">
                    {row.feature}
                  </td>
                  <td className="py-4 px-6 bg-blue-950/20 border-x border-blue-500/20 text-slate-200 font-medium">
                    <div className="flex items-start gap-2.5">
                      <span className="p-0.5 rounded-full bg-emerald-500/20 text-emerald-400 shrink-0 mt-0.5">
                        <Check className="w-3.5 h-3.5" />
                      </span>
                      <span>{row.vaultai}</span>
                    </div>
                  </td>
                  <td className="py-4 px-6 text-slate-400">
                    <div className="flex items-start gap-2.5">
                      <span className="p-0.5 rounded-full bg-rose-500/20 text-rose-400 shrink-0 mt-0.5">
                        <X className="w-3.5 h-3.5" />
                      </span>
                      <span>{row.others}</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
