import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: 'VaultAI — Local-First Multi-LLM Chat Exporter & Organiser',
  description:
    'Capture, organise, search, and export ChatGPT, Claude, Gemini, DeepSeek, Perplexity, Grok, and NotebookLM conversations cleanly in a zero-login Chrome & Edge Side Panel.',
  icons: {
    icon: '/icon.svg',
    apple: '/icon-128.png',
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="dark scroll-smooth overflow-x-hidden">
      <body className="min-h-screen overflow-x-hidden bg-[#030712] text-slate-100 antialiased selection:bg-blue-600/40 selection:text-white">
        {children}
      </body>
    </html>
  );
}
