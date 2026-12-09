import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Laptop,
  Mail,
  MessageSquare,
  Settings,
  Sparkles,
} from 'lucide-react';
import Footer from '../../components/Footer';
import { GetExtensionButton } from '../../components/InstallExtensionModal';
import Navbar from '../../components/Navbar';

const SUPPORT_EMAIL =
  process.env.NEXT_PUBLIC_SUPPORT_EMAIL?.trim() || 'amartyaanand94@gmail.com';

export const metadata: Metadata = {
  title: 'Welcome to VaultAI Pro — Activate Your License Key',
  description:
    'Activate your VaultAI Pro or Lifetime license key in 30 seconds inside the VaultAI Chrome & Edge Side Panel.',
  alternates: {
    canonical: '/welcome',
  },
  robots: {
    index: false,
    follow: true,
  },
};

export default function WelcomePage() {
  return (
    <div className="min-h-screen bg-[#030712] text-slate-100 flex flex-col">
      <Navbar />

      <main className="flex-1 max-w-3xl mx-auto px-4 sm:px-6 py-12 sm:py-16 w-full">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-blue-400 transition-colors mb-6"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Home</span>
        </Link>

        <div className="rounded-2xl border border-emerald-500/30 bg-gradient-to-b from-emerald-950/20 to-[#090e1a] p-6 sm:p-8 shadow-2xl">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-semibold mb-4">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Payment Confirmed • VaultAI Pro Unlocked</span>
          </div>

          <h1 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight">
            Activate Your VaultAI License in 30 Seconds
          </h1>
          <p className="mt-3 text-sm sm:text-base text-slate-300 leading-relaxed">
            Thank you for supporting local-first AI software. Your license works completely offline for 7 days between checks and never sends your conversations to our servers.
          </p>

          <div className="mt-8 space-y-4">
            <div className="flex items-start gap-3.5 rounded-xl border border-slate-800 bg-slate-950/80 p-4">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-600/20 border border-blue-500/30 text-xs font-bold text-blue-300">
                1
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <KeyRound className="w-4 h-4 text-blue-400 shrink-0" />
                  <span>Copy your license key from Dodo Payments</span>
                </div>
                <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                  Grab the license key shown on your Dodo Payments confirmation screen or in your receipt email (check Spam/Promotions if it takes more than a minute).
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5 rounded-xl border border-slate-800 bg-slate-950/80 p-4">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-600/20 border border-blue-500/30 text-xs font-bold text-blue-300">
                2
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Settings className="w-4 h-4 text-blue-400 shrink-0" />
                  <span>Open VaultAI Side Panel → Settings → License Key Activation</span>
                </div>
                <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                  Click the VaultAI extension icon in Chrome or Edge, open the top-right <strong className="text-slate-200">Settings</strong> (gear icon), paste your key under <strong className="text-slate-200">License Key Activation</strong>, and click <strong className="text-slate-200">Activate License</strong>.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5 rounded-xl border border-slate-800 bg-slate-950/80 p-4">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-600/20 border border-blue-500/30 text-xs font-bold text-blue-300">
                3
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Laptop className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Use on up to 3 browsers / machines</span>
                </div>
                <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                  Your key activates simultaneously on up to 3 personal browser profiles or machines (e.g. work laptop, desktop, and Edge). You can click <strong className="text-slate-200">Deactivate This Browser</strong> in Settings anytime to free a slot.
                </p>
              </div>
            </div>
          </div>

          <div className="mt-8 flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-3">
            <GetExtensionButton
              label="Need the Extension? Install Now"
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 text-white text-xs sm:text-sm font-semibold hover:from-blue-500 hover:to-indigo-500 shadow-lg shadow-blue-500/25 transition-all"
            />
            <a
              href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('VaultAI Pro License Activation Support')}`}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl border border-slate-700 bg-slate-900 text-slate-200 text-xs sm:text-sm font-medium hover:bg-slate-800 hover:text-white transition-all"
            >
              <Mail className="w-4 h-4 text-amber-400" />
              <span>Email License Support</span>
            </a>
            <Link
              href="/report?mode=support"
              className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-slate-800 bg-slate-950 text-slate-300 text-xs font-medium hover:bg-slate-900 hover:text-white transition-all"
            >
              <MessageSquare className="w-4 h-4 text-blue-400" />
              <span>Submit Support Inquiry</span>
            </Link>
          </div>
          <p className="mt-2.5 text-[11px] text-slate-400">
            License or billing help: email{' '}
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="text-blue-400 hover:underline font-mono"
            >
              {SUPPORT_EMAIL}
            </a>{' '}
            with your order ID — replies within 1 business day.
          </p>

          <div className="mt-6 pt-5 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-blue-400" />
              <span>
                Unlocks Word (.docx) Export, Bulk Vault ZIP, Persisted Obsidian Folder Sync, Full-Vault MCP Sync, Notion Direct Push, Unlimited KaTeX PDFs &amp; Themes.
              </span>
            </span>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
