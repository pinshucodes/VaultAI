'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Navbar from '../../components/Navbar';
import Footer from '../../components/Footer';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Mail,
  Send,
} from 'lucide-react';

const WORKER_API_BASE = (
  process.env.NEXT_PUBLIC_WORKER_API_BASE?.trim() || 'https://vaultai.itsstoic.online'
).replace(/\/+$/, '');
const REPORT_ENDPOINT = `${WORKER_API_BASE}/v1/report-broken`;
const SUPPORT_EMAIL =
  process.env.NEXT_PUBLIC_SUPPORT_EMAIL?.trim() || 'amartyaanand94@gmail.com';

const MAX_DETAILS_CHARS = 1400;
const MAX_EMAIL_CHARS = 160;
const MAX_ORDER_ID_CHARS = 80;
const MAX_REPORT_BODY_BYTES = 2048;

type ReportMode = 'broken-platform' | 'license-support';

export default function ReportClient() {
  const [mode, setMode] = useState<ReportMode>('broken-platform');
  const [platform, setPlatform] = useState('chatgpt');
  const [email, setEmail] = useState('');
  const [orderId, setOrderId] = useState('');
  const [details, setDetails] = useState('');
  const [status, setStatus] = useState<'idle' | 'submitting' | 'sent' | 'error'>('idle');
  const [errorDetail, setErrorDetail] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('mode') === 'support') {
      setMode('license-support');
    }
  }, []);

  const clearError = () => {
    if (status === 'error' || status === 'sent') {
      setStatus('idle');
      setErrorDetail(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedDetails = details.trim();
    const trimmedEmail = email.trim();
    const trimmedOrderId = orderId.trim();

    if (mode === 'license-support') {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
        setErrorDetail('Please enter a valid reply email address so we can respond.');
        setStatus('error');
        return;
      }
      if (trimmedEmail.length > MAX_EMAIL_CHARS) {
        setErrorDetail(`Email must be ${MAX_EMAIL_CHARS} characters or fewer.`);
        setStatus('error');
        return;
      }
      if (trimmedOrderId.length > MAX_ORDER_ID_CHARS) {
        setErrorDetail(`Order ID must be ${MAX_ORDER_ID_CHARS} characters or fewer.`);
        setStatus('error');
        return;
      }
    }

    if (!trimmedDetails) {
      setErrorDetail('Please enter details (whitespace-only input is not accepted).');
      setStatus('error');
      return;
    }
    if (trimmedDetails.length > MAX_DETAILS_CHARS) {
      setErrorDetail(`Details must be ${MAX_DETAILS_CHARS} characters or fewer.`);
      setStatus('error');
      return;
    }

    const payloadObj =
      mode === 'license-support'
        ? {
            category: 'license-support',
            platform: 'other',
            email: trimmedEmail,
            ...(trimmedOrderId ? { orderId: trimmedOrderId } : {}),
            details: trimmedDetails,
          }
        : {
            category: 'broken-platform',
            platform,
            details: trimmedDetails,
          };

    const payloadBody = JSON.stringify(payloadObj);
    if (new TextEncoder().encode(payloadBody).byteLength > MAX_REPORT_BODY_BYTES) {
      setErrorDetail('Payload exceeds the 2 KB size limit. Please shorten your description.');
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
      setErrorDetail('Network error reaching support endpoint. You can also email us directly.');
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
            {mode === 'license-support' ? (
              <KeyRound className="w-5 h-5" />
            ) : (
              <AlertCircle className="w-5 h-5" />
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white">
            {mode === 'license-support'
              ? 'License & Billing Support'
              : 'Report a Broken Platform or Bug'}
          </h1>
        </div>
        <p className="text-xs sm:text-sm text-slate-400 mb-5 leading-relaxed">
          {mode === 'license-support'
            ? 'Need help activating VaultAI Pro, recovering a license key, or resetting a browser slot? Submit a support request below or email us directly — replies are typically sent within 1 business day.'
            : 'If an AI platform changed its DOM layout and capture stopped working, let us know. We push passive selector fixes within minutes with zero extension reinstall delay.'}
        </p>

        {/* Mode Switcher */}
        <div
          role="tablist"
          aria-label="Report category"
          className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-900 border border-slate-800 mb-6"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'broken-platform'}
            onClick={() => {
              setMode('broken-platform');
              clearError();
            }}
            className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors ${
              mode === 'broken-platform'
                ? 'bg-blue-600 text-white shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Broken AI Platform
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'license-support'}
            onClick={() => {
              setMode('license-support');
              clearError();
            }}
            className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors ${
              mode === 'license-support'
                ? 'bg-blue-600 text-white shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            License &amp; Billing Support
          </button>
        </div>

        {/* Direct Email Fallback Banner */}
        <div className="mb-6 p-3.5 rounded-xl bg-slate-900/70 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="text-slate-300">
            <span className="font-semibold text-white">Direct Email Support:</span>{' '}
            <a
              href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
                mode === 'license-support'
                  ? 'VaultAI Pro License Support'
                  : 'VaultAI Broken Platform Report',
              )}`}
              className="text-blue-400 hover:underline font-mono"
            >
              {SUPPORT_EMAIL}
            </a>
          </div>
          <span className="text-[11px] text-slate-400">Response SLA: 1 business day</span>
        </div>

        <div className="p-6 rounded-2xl bg-[#090e1a] border border-slate-800 shadow-xl">
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
            {mode === 'broken-platform' ? (
              <div>
                <label htmlFor="platform" className="block text-xs font-semibold text-slate-200 mb-2">
                  Affected AI Platform
                </label>
                <select
                  id="platform"
                  value={platform}
                  onChange={(e) => {
                    setPlatform(e.target.value);
                    clearError();
                  }}
                  className="w-full px-3.5 py-2.5 text-xs rounded-xl bg-slate-900 border border-slate-700 text-white focus:outline-none focus:border-blue-500"
                >
                  <option value="chatgpt">ChatGPT (chatgpt.com)</option>
                  <option value="claude">Claude (claude.ai)</option>
                  <option value="gemini">Google Gemini (gemini.google.com)</option>
                  <option value="deepseek">DeepSeek (chat.deepseek.com)</option>
                  <option value="perplexity">Perplexity (perplexity.ai)</option>
                  <option value="grok">Grok (grok.com)</option>
                  <option value="notebooklm">NotebookLM (notebooklm.google.com)</option>
                  <option value="other">Other / General Bug</option>
                </select>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="support-email" className="block text-xs font-semibold text-slate-200 mb-2">
                    Your Email Address <span className="text-rose-400">*</span>
                  </label>
                  <input
                    id="support-email"
                    type="email"
                    required
                    maxLength={MAX_EMAIL_CHARS}
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      clearError();
                    }}
                    placeholder="you@domain.com"
                    className="w-full px-3.5 py-2.5 text-xs rounded-xl bg-slate-900 border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label htmlFor="order-id" className="block text-xs font-semibold text-slate-200 mb-2">
                    Order ID / License Prefix (optional)
                  </label>
                  <input
                    id="order-id"
                    type="text"
                    maxLength={MAX_ORDER_ID_CHARS}
                    value={orderId}
                    onChange={(e) => {
                      setOrderId(e.target.value);
                      clearError();
                    }}
                    placeholder="ord_... or key prefix"
                    className="w-full px-3.5 py-2.5 text-xs rounded-xl bg-slate-900 border border-slate-700 text-white placeholder-slate-500 font-mono focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>
            )}

            <div>
              <label htmlFor="details" className="block text-xs font-semibold text-slate-200 mb-2">
                {mode === 'license-support'
                  ? 'How can we help with your license or checkout?'
                  : 'What happened? (Do not paste private conversation content)'}
              </label>
              <textarea
                id="details"
                rows={5}
                required
                maxLength={MAX_DETAILS_CHARS}
                value={details}
                onChange={(e) => {
                  setDetails(e.target.value);
                  clearError();
                }}
                placeholder={
                  mode === 'license-support'
                    ? 'Example: I switched laptops and need a 3-device slot reset for my Annual Pro license.'
                    : 'Example: The 1-click Quick Save button appears on chatgpt.com, but code block fences are missing syntax language tags.'
                }
                className="w-full px-3.5 py-2.5 text-xs rounded-xl bg-slate-900 border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 resize-none"
              />
              <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
                <span>
                  {mode === 'license-support'
                    ? 'We reply directly to your email address within 1 business day.'
                    : 'Please summarize the layout or export issue concisely.'}
                </span>
                <span className="font-mono">
                  {details.length} / {MAX_DETAILS_CHARS}
                </span>
              </div>
            </div>

            <button
              type="submit"
              disabled={status === 'submitting'}
              className="inline-flex items-center justify-center gap-2 w-full py-3 px-4 text-xs font-semibold rounded-xl bg-blue-600 hover:bg-blue-500 text-white shadow-md shadow-blue-600/30 active:scale-95 transition-all disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>
                {status === 'submitting'
                  ? 'Sending…'
                  : mode === 'license-support'
                    ? 'Submit License Support Request'
                    : 'Submit Broken Platform Report'}
              </span>
            </button>

            {status === 'sent' && (
              <div className="flex items-center gap-2 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-400">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  {mode === 'license-support'
                    ? 'Received! Our support team will reply to your email within 1 business day.'
                    : 'Thank you! Your report has been dispatched to the selector maintenance queue.'}
                </span>
              </div>
            )}

            {status === 'error' && (
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-xs text-rose-400">
                <div className="flex items-center gap-2 flex-1">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>
                    Could not submit ({errorDetail ?? 'Worker unavailable'}).
                  </span>
                </div>
                <a
                  href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
                    mode === 'license-support'
                      ? 'VaultAI License Support'
                      : `VaultAI Broken Platform: ${platform}`,
                  )}&body=${encodeURIComponent(details)}`}
                  className="inline-flex items-center gap-1 font-semibold text-blue-300 hover:underline shrink-0"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>Email Instead</span>
                </a>
              </div>
            )}
          </form>
        </div>
      </main>
      <Footer />
    </div>
  );
}
