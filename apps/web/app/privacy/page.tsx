import Link from 'next/link';
import Navbar from '../../components/Navbar';
import Footer from '../../components/Footer';
import { Shield, ArrowLeft } from 'lucide-react';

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
        <p className="text-xs text-slate-400 mb-8">Effective Date: November 21, 2026 • Local-First Architecture</p>

        <div className="space-y-8 text-sm text-slate-300 leading-relaxed">
          <section className="p-5 rounded-2xl bg-[#090e1a] border border-slate-800">
            <h2 className="text-lg font-bold text-white mb-2">1. 100% Local-First Storage</h2>
            <p>
              VaultAI stores all captured AI conversations, folders, tags, and full-text search indexes locally in your browser&apos;s IndexedDB storage. VaultAI never uploads, reads, sells, or transmits your conversation content to any remote server.
            </p>
          </section>

          <section className="p-5 rounded-2xl bg-[#090e1a] border border-slate-800">
            <h2 className="text-lg font-bold text-white mb-2">2. Minimal Browser Permissions</h2>
            <p>
              VaultAI requests only <code className="text-blue-300 bg-blue-950/60 px-1 py-0.5 rounded font-mono text-xs">storage</code>, <code className="text-blue-300 bg-blue-950/60 px-1 py-0.5 rounded font-mono text-xs">sidePanel</code>, <code className="text-blue-300 bg-blue-950/60 px-1 py-0.5 rounded font-mono text-xs">activeTab</code>, and explicit host permissions for supported AI platforms (ChatGPT, Claude, Google Gemini, DeepSeek). VaultAI never requests broad <code className="text-rose-300 bg-rose-950/60 px-1 py-0.5 rounded font-mono text-xs">&lt;all_urls&gt;</code> access.
            </p>
          </section>

          <section className="p-5 rounded-2xl bg-[#090e1a] border border-slate-800">
            <h2 className="text-lg font-bold text-white mb-2">3. Optional Network Requests</h2>
            <ul className="list-disc list-inside space-y-2 text-slate-300">
              <li>
                <strong className="text-white">Passive Selector Configuration:</strong> Once every 24 hours, VaultAI fetches a passive JSON file containing CSS selectors so extraction stays resilient if an AI platform updates its layout. Zero user data is sent.
              </li>
              <li>
                <strong className="text-white">Pro License Validation:</strong> If you upgrade to VaultAI Pro, your license key and a random anonymous browser instance ID are validated with Dodo Payments (our Merchant of Record) to unlock Pro features on up to 3 devices.
              </li>
            </ul>
          </section>

          <section className="p-5 rounded-2xl bg-[#090e1a] border border-slate-800">
            <h2 className="text-lg font-bold text-white mb-2">4. Data Deletion</h2>
            <p>
              Because all data lives locally on your device, you can delete individual conversations at any time inside the Side Panel, or remove all VaultAI data permanently by uninstalling the extension.
            </p>
          </section>
        </div>
      </main>
      <Footer />
    </div>
  );
}
