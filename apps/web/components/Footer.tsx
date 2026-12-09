import Link from 'next/link';
import { Shield, Sparkles, Terminal, Heart } from 'lucide-react';

export default function Footer() {
  return (
    <footer className="border-t border-slate-800 bg-[#02050f] text-slate-400 text-xs">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16">
        <div className="grid grid-cols-1 md:grid-cols-5 gap-10">
          {/* Brand Col (2 cols) */}
          <div className="md:col-span-2 space-y-4">
            <Link href="/" className="flex items-center gap-2.5">
              <img src="/icon.svg" alt="VaultAI Logo" className="w-7 h-7" />
              <span className="text-base font-bold text-white tracking-tight">VaultAI</span>
              <span className="px-2 py-0.5 text-[10px] rounded-full bg-blue-500/10 text-blue-400 border border-blue-500/20 font-medium">
                v1.0 Local-First
              </span>
            </Link>
            <p className="text-xs text-slate-400 max-w-sm leading-relaxed">
              The high-performance Chrome &amp; Edge Side Panel extension for capturing, searching, and exporting conversations across ChatGPT, Claude, Gemini, DeepSeek, Perplexity, Grok, and NotebookLM. 100% private in browser IndexedDB.
            </p>
            <div className="flex items-center gap-2 pt-2 text-[11px] text-slate-400">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
              <span>Cloudflare Worker Selectors: Operational</span>
            </div>
          </div>

          {/* Product links */}
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-200 mb-3">
              Product
            </h4>
            <ul className="space-y-2">
              <li>
                <Link href="/#features" className="hover:text-white transition-colors">
                  Features Bento
                </Link>
              </li>
              <li>
                <Link href="/#live-demo" className="hover:text-white transition-colors">
                  Interactive Side Panel
                </Link>
              </li>
              <li>
                <Link href="/#compare" className="hover:text-white transition-colors">
                  Multi-LLM Compare
                </Link>
              </li>
              <li>
                <Link href="/#security" className="hover:text-white transition-colors">
                  Zero-Cloud Security Matrix
                </Link>
              </li>
              <li>
                <Link href="/#pricing" className="hover:text-white transition-colors">
                  Lifetime &amp; Monthly Pricing
                </Link>
              </li>
            </ul>
          </div>

          {/* Exporters & Tech */}
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-200 mb-3">
              Exporters &amp; MCP
            </h4>
            <ul className="space-y-2">
              <li>
                <span className="text-slate-300">Obsidian YAML Markdown</span>
              </li>
              <li>
                <span className="text-slate-300">KaTeX Math Vector PDF</span>
              </li>
              <li>
                <span className="text-slate-300">Code ZIP Bundle Extractor</span>
              </li>
              <li>
                <span className="text-slate-300">CONTEXT.md AI Handoff</span>
              </li>
              <li>
                <span className="text-amber-400 font-mono text-[11px]">vaultai-mcp (local stdio)</span>
              </li>
            </ul>
          </div>

          {/* Support & Legal */}
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-200 mb-3">
              Support &amp; Trust
            </h4>
            <ul className="space-y-2">
              <li>
                <Link href="/report" className="hover:text-white transition-colors">
                  Report Broken Platform
                </Link>
              </li>
              <li>
                <Link href="/report?mode=support" className="hover:text-white transition-colors">
                  License Support
                </Link>
              </li>
              <li>
                <Link href="/privacy" className="hover:text-white transition-colors">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link href="/#guides" className="hover:text-white transition-colors">
                  Workflow Guides
                </Link>
              </li>
              <li>
                <Link href="/#faq" className="hover:text-white transition-colors">
                  FAQ
                </Link>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom bar */}
        <div className="mt-12 pt-8 border-t border-slate-800/80 flex flex-col sm:flex-row items-center justify-between gap-4 text-slate-400">
          <div>
            © {new Date().getFullYear()} VaultAI. All rights reserved. Zero telemetry on conversation content.
          </div>
          <div className="flex items-center gap-4 text-[11px]">
            <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800">
              Manifest V3 Compliant
            </span>
            <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800">
              Payments by Dodo Payments
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}
