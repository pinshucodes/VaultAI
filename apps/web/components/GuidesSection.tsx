import Link from 'next/link';
import { BookOpen, ArrowRight, FileText } from 'lucide-react';
import { SEO_GUIDES } from '../app/guides/data';

export default function GuidesSection() {
  return (
    <section id="guides" className="py-20 relative bg-[#020617] border-t border-slate-800/80">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between mb-12">
          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-400 text-xs font-semibold uppercase tracking-wider mb-3">
              <BookOpen className="w-3.5 h-3.5" />
              <span>Developer Knowledge Hub</span>
            </div>
            <h2 className="text-3xl font-extrabold text-white tracking-tight">
              Popular Workflow &amp; Migration Guides
            </h2>
            <p className="mt-2 text-sm text-slate-400 max-w-xl">
              Step-by-step walkthroughs for exporting, formatting, and transferring conversations across major AI models.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {SEO_GUIDES.map((guide) => (
            <Link
              key={guide.slug}
              href={`/guides/${guide.slug}`}
              className="group flex flex-col justify-between p-5 rounded-2xl bg-[#070c18] border border-slate-800 hover:border-blue-500/40 hover:bg-[#0b1326] transition-all duration-200 shadow-lg"
            >
              <div>
                <div className="flex items-center justify-between text-xs text-slate-400 mb-3">
                  <span className="flex items-center gap-1 text-[11px] font-mono text-blue-400">
                    <FileText className="w-3.5 h-3.5" />
                    <span>Guide</span>
                  </span>
                  <span className="text-[10px]">3 min read</span>
                </div>
                <h3 className="text-sm font-bold text-slate-200 group-hover:text-white transition-colors leading-snug mb-2">
                  {guide.headline}
                </h3>
                <p className="text-xs text-slate-400 line-clamp-3 leading-relaxed">
                  {guide.intro}
                </p>
              </div>

              <div className="pt-4 mt-4 border-t border-slate-800/80 flex items-center justify-between text-xs font-medium text-blue-400 group-hover:text-blue-300">
                <span>Read Full Guide</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
