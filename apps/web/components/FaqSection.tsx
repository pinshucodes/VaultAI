'use client';

import { useState } from 'react';
import { ChevronDown, HelpCircle } from 'lucide-react';

interface FaqItem {
  question: string;
  answer: string;
}

const FAQ_DATA: FaqItem[] = [
  {
    question: 'Does VaultAI ever upload or read my conversation text?',
    answer:
      'No, never. VaultAI is strictly local-first. All conversation content, prompts, code snippets, tags, folders, and search indexes live entirely in your browser’s IndexedDB sandbox. We do not operate any middleman database servers, and we never collect telemetry on your chats.',
  },
  {
    question: 'How does the Model Context Protocol (MCP) server connect to Cursor or Claude Code?',
    answer:
      'Use our zero-install local stdio MCP server (`npx -y vaultai-mcp`). Click "Export All Vault for MCP" in VaultAI Settings (or Bulk Export) to save `vaultai-mcp-export.json` into `~/vaultai-exports` (`VAULTAI_EXPORT_DIR`), then point your Cursor, Claude Code, Windsurf, or Gemini CLI MCP config to `npx -y vaultai-mcp`. Your IDE assistant can then call `list_threads`, `search_vault`, `get_thread`, and `get_code_artifacts` completely offline.',
  },
  {
    question: 'What happens when ChatGPT, Claude, or DeepSeek changes their web markup?',
    answer:
      'We built a passive remote selector engine into our Cloudflare Worker. VaultAI checks a cached JSON mapping once every 24 hours. When an AI provider changes their DOM structure, we deploy updated selectors in minutes—zero extension reinstall or Chrome Web Store approval waiting required.',
  },
  {
    question: 'How does the automated Secret Redaction engine work?',
    answer:
      'VaultAI inspects text client-side before any export or clipboard action. It matches common patterns for OpenAI API keys (sk-...), Anthropic tokens, AWS secret keys, GitHub personal access tokens, JWT tokens, and email addresses, replacing them cleanly with [REDACTED_API_KEY] badges to prevent accidental leaks.',
  },
  {
    question: 'Can I import my existing ChatGPT or Claude data export ZIP files?',
    answer:
      'Yes! VaultAI includes built-in importers for official ChatGPT data export ZIP archives (`conversations.json`) and Claude export files. You can backfill years of conversational history into your local IndexedDB vault in seconds.',
  },
  {
    question: 'How does the Pro / Lifetime license work across multiple devices and offline?',
    answer:
      'Every VaultAI Pro or Lifetime Pro license key from Dodo Payments supports simultaneous activation on up to 3 personal browser profiles or machines (you can deactivate a browser in Settings anytime to free a slot). Once activated, VaultAI includes a 7-day offline grace period so Pro exports keep working seamlessly on flights or offline networks without constant license pings.',
  },
];

export default function FaqSection() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  const toggle = (idx: number) => {
    setOpenIndex(openIndex === idx ? null : idx);
  };

  return (
    <section id="faq" className="py-24 relative bg-[#030712] border-t border-slate-800/80">
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
        <div className="text-center mb-14">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-400 text-xs font-semibold uppercase tracking-wider mb-3">
            <HelpCircle className="w-3.5 h-3.5" />
            <span>Frequently Asked Questions</span>
          </div>
          <h2 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight">
            Got Questions? We Have Answers.
          </h2>
          <p className="mt-4 text-base text-slate-400">
            Everything you need to know about VaultAI privacy, licensing, and workflow integrations.
          </p>
        </div>

        <div className="space-y-3">
          {FAQ_DATA.map((faq, idx) => {
            const isOpen = openIndex === idx;
            return (
              <div
                key={faq.question}
                className="rounded-xl border border-slate-800 bg-[#070c18] overflow-hidden transition-all duration-200"
              >
                <button
                  onClick={() => toggle(idx)}
                  className="w-full flex items-center justify-between p-5 text-left text-sm sm:text-base font-semibold text-slate-200 hover:text-white transition-colors"
                >
                  <span>{faq.question}</span>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-400 transform transition-transform duration-200 shrink-0 ml-4 ${
                      isOpen ? 'rotate-180 text-blue-400' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="px-5 pb-5 pt-1 text-xs sm:text-sm text-slate-400 leading-relaxed border-t border-slate-800/60 animate-in fade-in duration-200">
                    {faq.answer}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
