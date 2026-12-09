import type { Metadata } from 'next';
import Link from 'next/link';
import Navbar from '../../components/Navbar';
import Footer from '../../components/Footer';
import { Shield, ArrowLeft, Mail, MessageSquare } from 'lucide-react';

export const metadata: Metadata = {
  title: 'Privacy Policy — VaultAI',
  description:
    'VaultAI stores all AI conversations locally in IndexedDB with zero telemetry, zero broad <all_urls> permissions, and strict user-triggered optional hosts.',
  alternates: {
    canonical: '/privacy',
  },
};

const SUPPORT_EMAIL =
  process.env.NEXT_PUBLIC_SUPPORT_EMAIL?.trim() || 'amartyaanand94@gmail.com';

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-[#030712] text-slate-100 flex flex-col">
      <Navbar />
      <main className="flex-1 max-w-3xl mx-auto px-4 sm:px-6 py-12 w-full">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-blue-400 transition-colors mb-6"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Home</span>
        </Link>

        <div className="flex items-center gap-2 mb-2">
          <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
            <Shield className="w-5 h-5" />
          </div>
          <h1 className="text-3xl font-extrabold text-white">VaultAI Privacy Policy</h1>
        </div>
        <p className="text-xs text-slate-400 mb-8">Effective Date: December 2026 • Local-First Architecture</p>

        <div className="space-y-8 text-sm text-slate-300 leading-relaxed">
          <section className="p-5 rounded-2xl bg-[#090e1a] border border-slate-800">
            <h2 className="text-lg font-bold text-white mb-2">1. 100% Local-First Storage</h2>
            <p>
              VaultAI stores all captured AI conversations (via the Floating Quick-Save button, Side Panel, or <code className="text-blue-300 bg-blue-950/60 px-1 py-0.5 rounded font-mono text-xs">Alt+S</code> keyboard shortcut), folders, tags, and full-text search indexes locally in your browser&apos;s IndexedDB storage. VaultAI never uploads, reads, sells, or transmits your conversation content to any remote VaultAI server.
            </p>
          </section>

          <section className="p-5 rounded-2xl bg-[#090e1a] border border-slate-800">
            <h2 className="text-lg font-bold text-white mb-2">2. Minimal &amp; Optional Browser Permissions</h2>
            <p className="mb-3">
              VaultAI requests only <code className="text-blue-300 bg-blue-950/60 px-1 py-0.5 rounded font-mono text-xs">storage</code>, <code className="text-blue-300 bg-blue-950/60 px-1 py-0.5 rounded font-mono text-xs">sidePanel</code>, <code className="text-blue-300 bg-blue-950/60 px-1 py-0.5 rounded font-mono text-xs">activeTab</code>, <code className="text-blue-300 bg-blue-950/60 px-1 py-0.5 rounded font-mono text-xs">alarms</code>, and explicit host permissions for the 7 supported AI platforms (<code className="text-slate-200 font-mono text-xs">chatgpt.com</code>, <code className="text-slate-200 font-mono text-xs">claude.ai</code>, <code className="text-slate-200 font-mono text-xs">gemini.google.com</code>, <code className="text-slate-200 font-mono text-xs">chat.deepseek.com</code>, <code className="text-slate-200 font-mono text-xs">perplexity.ai</code>, <code className="text-slate-200 font-mono text-xs">grok.com</code>, and <code className="text-slate-200 font-mono text-xs">notebooklm.google.com</code>) plus <code className="text-slate-200 font-mono text-xs">live.dodopayments.com</code> strictly for Pro license activation and 24-hour background grace validation. VaultAI never requests broad <code className="text-rose-300 bg-rose-950/60 px-1 py-0.5 rounded font-mono text-xs">&lt;all_urls&gt;</code> access.
            </p>
            <p className="text-slate-300">
              <strong className="text-white">Optional, User-Triggered Permissions:</strong> Host access for <code className="text-blue-300 bg-blue-950/60 px-1 py-0.5 rounded font-mono text-xs">api.notion.com</code>, <code className="text-blue-300 bg-blue-950/60 px-1 py-0.5 rounded font-mono text-xs">api.openai.com</code>, and <code className="text-blue-300 bg-blue-950/60 px-1 py-0.5 rounded font-mono text-xs">generativelanguage.googleapis.com</code> is never requested at install time. It is only requested on-demand via <code className="text-blue-300 bg-blue-950/60 px-1 py-0.5 rounded font-mono text-xs">chrome.permissions.request()</code> if you explicitly configure Notion Direct Push or Bring-Your-Own-Key (BYOK) AI features.
            </p>
          </section>

          <section className="p-5 rounded-2xl bg-[#090e1a] border border-slate-800">
            <h2 className="text-lg font-bold text-white mb-2">3. Optional Network Requests</h2>
            <ul className="list-disc list-inside space-y-2 text-slate-300">
              <li>
                <strong className="text-white">24h Passive Selector Configuration:</strong> Once every 24 hours, VaultAI fetches a passive <code className="text-blue-300 bg-blue-950/60 px-1 py-0.5 rounded font-mono text-xs">selector-map.json</code> file containing CSS selectors so extraction stays resilient if an AI platform updates its layout. Zero user data is sent.
              </li>
              <li>
                <strong className="text-white">Pro License Validation:</strong> If you upgrade to VaultAI Pro, your license key and a random anonymous browser instance ID are validated with Dodo Payments (our Merchant of Record) to unlock Pro features on up to 3 devices, with a 7-day offline grace window between checks.
              </li>
              <li>
                <strong className="text-white">Optional User-Configured Integrations:</strong> Only if you explicitly opt into Notion Push or BYOK AI Tag / Semantic Search and grant the corresponding optional host permission with your own Notion token or OpenAI/Gemini API key, VaultAI sends the selected redacted thread directly from your browser to Notion or your chosen AI provider. VaultAI never proxies or stores these keys remotely.
              </li>
            </ul>
          </section>

          <section className="p-5 rounded-2xl bg-[#090e1a] border border-slate-800">
            <h2 className="text-lg font-bold text-white mb-2">4. Data Deletion</h2>
            <p>
              Because all data lives locally on your device, you can delete individual conversations at any time inside the Side Panel, or remove all VaultAI data permanently by uninstalling the extension.
            </p>
          </section>

          <section className="p-5 rounded-2xl bg-[#090e1a] border border-slate-800">
            <h2 className="text-lg font-bold text-white mb-2">5. Support &amp; Contact</h2>
            <p className="mb-4">
              Have a question about privacy, Pro license keys, or a broken AI platform layout? Contact our team directly by email or submit a structured inquiry without sharing private chat transcripts. Typical email &amp; billing replies take 1 business day.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <a
                href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('VaultAI Privacy or License Support')}`}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>Email {SUPPORT_EMAIL}</span>
              </a>
              <Link
                href="/report?mode=support"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200 text-xs font-semibold transition-colors"
              >
                <MessageSquare className="w-3.5 h-3.5 text-amber-400" />
                <span>License / Support Form</span>
              </Link>
              <Link
                href="/report"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-800 bg-slate-950 hover:bg-slate-900 text-slate-300 text-xs font-medium transition-colors"
              >
                <span>Report a Broken Platform</span>
              </Link>
            </div>
          </section>
        </div>
      </main>
      <Footer />
    </div>
  );
}
