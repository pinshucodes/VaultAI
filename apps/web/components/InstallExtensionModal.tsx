'use client';

import { useEffect, useState } from 'react';
import {
  Check,
  Chrome,
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  ShieldCheck,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';

const OPEN_INSTALL_MODAL_EVENT = 'vaultai:open-install-modal';

const CHROME_STORE_URL = process.env.NEXT_PUBLIC_CHROME_STORE_URL?.trim() || '';
const EDGE_STORE_URL = process.env.NEXT_PUBLIC_EDGE_STORE_URL?.trim() || '';
const CHROME_ZIP_URL =
  process.env.NEXT_PUBLIC_EXTENSION_ZIP_URL?.trim() ||
  '/downloads/vaultai-extension-1.0.0-chrome.zip';
const EDGE_ZIP_URL = '/downloads/vaultai-extension-1.0.0-edge.zip';
const CHECKSUMS_URL = '/downloads/SHA256SUMS.txt';

export function openInstallExtensionModal(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OPEN_INSTALL_MODAL_EVENT));
  }
}

export function GetExtensionButton({
  label = 'Get VaultAI for Chrome & Edge',
  className = '',
  showArrow = false,
}: {
  label?: string;
  className?: string;
  showArrow?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={openInstallExtensionModal}
      className={className}
    >
      <Download className="w-4 h-4 shrink-0" />
      <span>{label}</span>
      {showArrow && <span aria-hidden="true">→</span>}
    </button>
  );
}

export default function InstallExtensionModal() {
  const [isOpen, setIsOpen] = useState(false);
  const [copiedShaCmd, setCopiedShaCmd] = useState(false);

  const hasStoreUrls = Boolean(CHROME_STORE_URL || EDGE_STORE_URL);

  useEffect(() => {
    const handleOpen = () => setIsOpen(true);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };

    window.addEventListener(OPEN_INSTALL_MODAL_EVENT, handleOpen);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener(OPEN_INSTALL_MODAL_EVENT, handleOpen);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  if (!isOpen) return null;

  const shaCmd = 'shasum -a 256 vaultai-extension-*.zip';

  const handleCopySha = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(shaCmd);
    }
    setCopiedShaCmd(true);
    setTimeout(() => setCopiedShaCmd(false), 2000);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="install-modal-title"
      onClick={() => setIsOpen(false)}
    >
      <div
        className="relative w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-2xl border border-slate-700/90 bg-[#080e1d] p-5 sm:p-6 shadow-2xl shadow-blue-950/60 text-left"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold mb-2 border bg-amber-500/10 text-amber-300 border-amber-500/30">
              <Sparkles className="w-3 h-3" />
              <span>
                {hasStoreUrls
                  ? 'Official Store Releases'
                  : 'Early Access • CWS Review Pending'}
              </span>
            </div>
            <h2
              id="install-modal-title"
              className="text-lg sm:text-xl font-bold text-white"
            >
              {hasStoreUrls
                ? 'Install VaultAI for Chrome & Edge'
                : 'Install VaultAI Early Access (.zip)'}
            </h2>
          </div>

          <button
            type="button"
            onClick={() => setIsOpen(false)}
            aria-label="Close install modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {hasStoreUrls ? (
          <div className="mt-4 space-y-3">
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              VaultAI runs 100% locally in your browser Side Panel with zero account required. Choose your browser store below:
            </p>
            <div className="grid grid-cols-1 gap-2.5">
              {CHROME_STORE_URL && (
                <a
                  href={CHROME_STORE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between px-4 py-3 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 text-white text-sm font-semibold hover:from-blue-500 hover:to-indigo-500 transition-all"
                >
                  <span className="flex items-center gap-2">
                    <Chrome className="w-4 h-4" />
                    <span>Add to Chrome (Chrome Web Store)</span>
                  </span>
                  <ExternalLink className="w-4 h-4" />
                </a>
              )}
              {EDGE_STORE_URL && (
                <a
                  href={EDGE_STORE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between px-4 py-3 rounded-xl border border-slate-700 bg-slate-900 text-slate-100 text-sm font-semibold hover:bg-slate-800 transition-all"
                >
                  <span className="flex items-center gap-2">
                    <Download className="w-4 h-4 text-blue-400" />
                    <span>Get for Microsoft Edge (Edge Add-ons)</span>
                  </span>
                  <ExternalLink className="w-4 h-4" />
                </a>
              )}
            </div>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Our Chrome Web Store &amp; Edge Add-ons listings are currently under store review. You can install the signed-build release archive directly in 60 seconds:
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <a
                href={CHROME_ZIP_URL}
                download="vaultai-extension-1.0.0-chrome.zip"
                className="flex items-center justify-between w-full px-3.5 py-3 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 text-white text-xs font-bold hover:from-blue-500 hover:to-indigo-500 shadow-lg shadow-blue-500/25 transition-all"
              >
                <span className="flex items-center gap-2">
                  <Chrome className="w-4 h-4 shrink-0" />
                  <span>Chrome .zip (v1.0.0)</span>
                </span>
                <Download className="w-4 h-4 shrink-0" />
              </a>
              <a
                href={EDGE_ZIP_URL}
                download="vaultai-extension-1.0.0-edge.zip"
                className="flex items-center justify-between w-full px-3.5 py-3 rounded-xl border border-slate-700 bg-slate-900 text-slate-100 text-xs font-bold hover:bg-slate-800 transition-all"
              >
                <span className="flex items-center gap-2">
                  <Download className="w-4 h-4 text-blue-400 shrink-0" />
                  <span>Edge .zip (v1.0.0)</span>
                </span>
                <Download className="w-4 h-4 shrink-0" />
              </a>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/90 p-3.5 space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                <FolderOpen className="w-3.5 h-3.5 text-blue-400" />
                <span>3-Step Developer Mode Install</span>
              </div>
              <ol className="space-y-2 text-xs text-slate-300 list-decimal list-inside">
                <li>
                  Download and unzip <code className="px-1 py-0.5 rounded bg-slate-900 text-blue-300 font-mono text-[11px]">vaultai-extension-1.0.0-chrome.zip</code> (or <code className="px-1 py-0.5 rounded bg-slate-900 text-blue-300 font-mono text-[11px]">vaultai-extension-1.0.0-edge.zip</code>).
                </li>
                <li>
                  Open <code className="px-1 py-0.5 rounded bg-slate-900 text-blue-300 font-mono text-[11px]">chrome://extensions</code> (or <code className="px-1 py-0.5 rounded bg-slate-900 text-blue-300 font-mono text-[11px]">edge://extensions</code>) and enable <strong className="text-white">Developer mode</strong>.
                </li>
                <li>
                  Click <strong className="text-white">Load unpacked</strong>, select the unzipped folder, and pin the VaultAI Side Panel icon.
                </li>
              </ol>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="flex items-center gap-1.5 font-semibold text-emerald-400">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Verify SHA-256 Checksum</span>
                </span>
                <button
                  type="button"
                  onClick={handleCopySha}
                  className="inline-flex items-center gap-1 text-blue-400 hover:text-white"
                >
                  {copiedShaCmd ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-400" />
                      <span className="text-emerald-400">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
              <div className="flex items-center gap-2 rounded-lg bg-slate-950 border border-slate-800 px-2.5 py-1.5 font-mono text-[11px] text-slate-300 overflow-x-auto">
                <Terminal className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span className="whitespace-nowrap">{shaCmd}</span>
              </div>
              <p className="text-[11px] text-slate-400">
                Compare against{' '}
                <a
                  href={CHECKSUMS_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-blue-400 hover:underline font-mono"
                >
                  SHA256SUMS.txt
                </a>{' '}
                (or use <code className="text-slate-300">certutil -hashfile ... SHA256</code> on Windows).
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
