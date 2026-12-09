import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import Navbar from '../../../components/Navbar';
import Footer from '../../../components/Footer';
import { GetExtensionButton } from '../../../components/InstallExtensionModal';
import { ArrowLeft, CheckCircle2, Sparkles, BookOpen } from 'lucide-react';
import { SEO_GUIDES, getGuideBySlug } from '../data';

interface GuidePageProps {
  params: Promise<{ slug: string }>;
}

export function generateStaticParams() {
  return SEO_GUIDES.map((guide) => ({ slug: guide.slug }));
}

export async function generateMetadata({
  params,
}: GuidePageProps): Promise<Metadata> {
  const { slug } = await params;
  const guide = getGuideBySlug(slug);
  if (!guide) return {};
  return {
    title: guide.title,
    description: guide.metaDescription,
    alternates: {
      canonical: `/guides/${guide.slug}`,
    },
  };
}

export default async function GuidePage({ params }: GuidePageProps) {
  const { slug } = await params;
  const guide = getGuideBySlug(slug);
  if (!guide) notFound();

  return (
    <div className="min-h-screen bg-[#030712] text-slate-100 flex flex-col">
      <Navbar />
      <main className="flex-1 max-w-3xl mx-auto px-4 sm:px-6 py-12 w-full leading-relaxed">
        <div className="mb-6">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-blue-400 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to VaultAI Home</span>
          </Link>
        </div>

        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-400 text-xs font-semibold uppercase tracking-wider mb-4">
          <BookOpen className="w-3.5 h-3.5" />
          <span>Workflow Guide</span>
        </div>

        <h1 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight leading-tight mb-4">
          {guide.headline}
        </h1>

        <p className="text-base sm:text-lg text-slate-300 mb-10 leading-relaxed">
          {guide.intro}
        </p>

        {/* Steps Card */}
        <section className="p-6 sm:p-8 rounded-2xl bg-[#090e1a] border border-slate-800 shadow-xl mb-8">
          <h2 className="text-xl font-bold text-white mb-6 flex items-center gap-2">
            <span className="p-1 rounded-lg bg-blue-500/10 text-blue-400">
              <Sparkles className="w-4 h-4" />
            </span>
            <span>How to Do It in Under 30 Seconds</span>
          </h2>
          <ol className="space-y-4">
            {guide.steps.map((step, idx) => (
              <li key={step} className="flex items-start gap-3 text-sm text-slate-300">
                <span className="flex items-center justify-center w-6 h-6 rounded-full bg-blue-600/20 text-blue-400 text-xs font-bold shrink-0 mt-0.5 border border-blue-500/30">
                  {idx + 1}
                </span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
        </section>

        {/* Why VaultAI Card */}
        <section className="p-6 sm:p-8 rounded-2xl bg-[#090e1a] border border-slate-800 shadow-xl mb-12">
          <h2 className="text-xl font-bold text-white mb-6">Why Power Users Choose VaultAI</h2>
          <ul className="space-y-3">
            {guide.whyVaultAi.map((point) => (
              <li key={point} className="flex items-start gap-2.5 text-sm text-slate-300">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>{point}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* Call to action bottom banner */}
        <div className="p-8 rounded-2xl bg-gradient-to-r from-blue-950/60 to-indigo-950/60 border border-blue-500/30 text-center">
          <h3 className="text-xl font-bold text-white mb-2">Start Locally — Zero Login Required</h3>
          <p className="text-xs sm:text-sm text-slate-300 max-w-md mx-auto mb-6">
            Install VaultAI for Chrome or Edge and keep every ChatGPT, Claude, Gemini, DeepSeek, Perplexity, Grok, and NotebookLM thread searchable offline.
          </p>
          <GetExtensionButton
            label="Get VaultAI for Chrome & Edge"
            showArrow
            className="inline-flex items-center gap-2 px-6 py-3 text-xs sm:text-sm font-semibold rounded-xl bg-blue-600 hover:bg-blue-500 text-white shadow-lg shadow-blue-600/30 transition-all"
          />
        </div>
      </main>
      <Footer />
    </div>
  );
}
