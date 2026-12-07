'use client';

import { useState } from 'react';
import Link from 'next/link';
import Navbar from '../../components/Navbar';
import Footer from '../../components/Footer';
import { AlertCircle, ArrowLeft, Send, CheckCircle2 } from 'lucide-react';

const REPORT_ENDPOINT =
  process.env.NEXT_PUBLIC_WORKER_API_BASE
    ? `${process.env.NEXT_PUBLIC_WORKER_API_BASE}/v1/report-broken`
    : 'https://vaultai-worker-prod.contact-priyanshushekhar.workers.dev/v1/report-broken';

const MAX_DETAILS_CHARS = 1800;
const MAX_REPORT_BODY_BYTES = 2048;

export default function ReportPage() {
  const [platform, setPlatform] = useState('chatgpt');
  const [details, setDetails] = useState('');
  const [status, setStatus] = useState<'idle' | 'submitting' | 'sent' | 'error'>('idle');
  const [errorDetail, setErrorDetail] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedDetails = details.trim();
    if (!trimmedDetails) {
      setErrorDetail('Please enter report details (whitespace-only input is not accepted).');
      setStatus('error');
      return;
    }
    if (trimmedDetails.length > MAX_DETAILS_CHARS) {
      setErrorDetail(`Report details must be ${MAX_DETAILS_CHARS} characters or fewer.`);
      setStatus('error');
      return;
    }
    const payloadBody = JSON.stringify({ platform, details: trimmedDetails });
    if (new TextEncoder().encode(payloadBody).byteLength > MAX_REPORT_BODY_BYTES) {
      setErrorDetail('Report payload exceeds the 2 KB size limit. Please shorten your description.');
      setStatus('error');
      return;
    }

    setStatus('submitting');
    setErrorDetail(null);
    try {
      const res = await fetch(REPORT_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payloadBody,
      });
      if (res.ok) {
        setStatus('sent');
        setDetails('');
      } else {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        setErrorDetail(body?.error ?? `HTTP ${res.status}`);
        setStatus('error');
      }
    } catch {
      setErrorDetail('Network error reaching selector worker.');
      setStatus('error');
    }
  };

  return (
    <div className="min-h-screen bg-[#030712] text-slate-100 flex flex-col">
      <Navbar />
      <main className="flex-1 max-w-2xl mx-auto px-4 sm:px-6 py-12 w-full">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-blue-400 transition-colors mb-6"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Home</span>
        </Link>

        <div className="flex items-center gap-2 mb-2">
          <div className="p-2 rounded-lg bg-blue-500/10 text-blue-400 border border-blue-500/20">
            <AlertCircle className="w-5 h-5" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white">
            Report a Broken Platform or Beta Bug
          </h1>
        </div>
        <p className="text-xs sm:text-sm text-slate-400 mb-8 leading-relaxed">
          If an AI platform changed its layout and capture stopped working, let us know. We can push a passive selector update within minutes—no extension reinstall or Chrome Web Store review delay required.
        </p>

        <div className="p-6 rounded-2xl bg-[#090e1a] border border-slate-800 shadow-xl">
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
            <div>
              <label htmlFor="platform" className="block text-xs font-semibold text-slate-200 mb-2">
                Affected AI Platform
              </label>
              <select
                id="platform"
                value={platform}
                onChange={(e) => setPlatform(e.target.value)}
                className="w-full px-3.5 py-2.5 text-xs rounded-xl bg-slate-900 border border-slate-700 text-white focus:outline-none focus:border-blue-500"
              >
                <option value="chatgpt">ChatGPT (chatgpt.com)</option>
                <option value="claude">Claude (claude.ai)</option>
                <option value="gemini">Google Gemini (gemini.google.com)</option>
                <option value="deepseek">DeepSeek (chat.deepseek.com)</option>
                <option value="grok">Grok (grok.com)</option>
                <option value="perplexity">Perplexity (perplexity.ai)</option>
                <option value="notebooklm">NotebookLM (notebooklm.google.com)</option>
                <option value="other">Other / General Feedback</option>
              </select>
            </div>

            <div>
              <label htmlFor="details" className="block text-xs font-semibold text-slate-200 mb-2">
                What happened? (Do not paste private conversation content)
              </label>
              <textarea
                id="details"
                rows={5}
                required
                maxLength={MAX_DETAILS_CHARS}
                value={details}
                onChange={(e) => {
                  setDetails(e.target.value);
                  if (status === 'error') {
                    setStatus('idle');
                    setErrorDetail(null);
                  }
                }}
                placeholder="Example: The 1-click Quick Save button appears on chatgpt.com, but code block fences are missing syntax language tags."
                className="w-full px-3.5 py-2.5 text-xs rounded-xl bg-slate-900 border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 resize-none"
              />
              <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
                <span>Please summarize the layout or export issue concisely.</span>
                <span className="font-mono">{details.length} / {MAX_DETAILS_CHARS}</span>
              </div>
            </div>

            <button
              type="submit"
              disabled={status === 'submitting'}
              className="inline-flex items-center justify-center gap-2 w-full py-3 px-4 text-xs font-semibold rounded-xl bg-blue-600 hover:bg-blue-500 text-white shadow-md shadow-blue-600/30 active:scale-95 transition-all disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{status === 'submitting' ? 'Transmitting Report…' : 'Submit Broken Platform Report'}</span>
            </button>

            {status === 'sent' && (
              <div className="flex items-center gap-2 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-400">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Thank you! Your report has been dispatched to the selector maintenance queue.</span>
              </div>
            )}

            {status === 'error' && (
              <div className="flex items-center gap-2 p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-xs text-rose-400">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>
                  Could not dispatch report ({errorDetail ?? 'Worker unavailable'}). Please retry in a few moments.
                </span>
              </div>
            )}
          </form>
        </div>
      </main>
      <Footer />
    </div>
  );
}
