import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://vaultai.itsstoic.online';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: 'VaultAI — Local-First Multi-LLM Chat Exporter & Organiser',
  description:
    'Capture, organise, search, and export ChatGPT, Claude, Google Gemini, DeepSeek, Perplexity, Grok, and NotebookLM conversations cleanly in a zero-login Chrome & Edge Side Panel.',
  alternates: {
    canonical: '/',
  },
  openGraph: {
    type: 'website',
    url: SITE_URL,
    siteName: 'VaultAI',
    title: 'VaultAI — Local-First Multi-LLM Chat Exporter & Organiser',
    description:
      '100% local-first Chrome & Edge Side Panel for ChatGPT, Claude, Google Gemini, DeepSeek, Perplexity, Grok, and NotebookLM. Zero login, sub-50ms offline search, Obsidian Markdown, KaTeX PDF, DOCX, Code ZIP, and local MCP.',
    images: [
      {
        url: '/og-image.png',
        width: 1280,
        height: 800,
        alt: 'VaultAI Side Panel Workspace for ChatGPT, Claude, Gemini, DeepSeek, Perplexity, Grok & NotebookLM',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'VaultAI — Local-First Multi-LLM Chat Exporter & Organiser',
    description:
      'Capture, search, and export ChatGPT, Claude, Google Gemini, DeepSeek, Perplexity, Grok, and NotebookLM locally in Chrome & Edge with zero login.',
    images: ['/og-image.png'],
  },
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
