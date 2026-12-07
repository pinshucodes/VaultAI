'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Download, Menu, X } from 'lucide-react';
import InstallExtensionModal, { openInstallExtensionModal } from './InstallExtensionModal';

export default function Navbar() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <>
    <header className="sticky top-0 z-50 w-full border-b border-slate-800/80 bg-[#030712]/90 backdrop-blur-md transition-all">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-3 sm:px-6 lg:px-8 h-16">
        {/* Brand */}
        <Link href="/" className="flex items-center gap-2 group shrink-0">
          <div className="relative flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-br from-blue-500/20 to-indigo-500/20 border border-blue-500/30 group-hover:border-blue-400/60 transition-all shadow-sm shadow-blue-500/20 shrink-0">
            <img src="/icon.svg" alt="VaultAI Logo" className="w-5 h-5 sm:w-6 sm:h-6 object-contain" />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-base sm:text-lg font-bold tracking-tight text-white group-hover:text-blue-400 transition-colors">
              VaultAI
            </span>
            <span className="hidden xl:inline-flex items-center gap-1 px-2 py-0.5 text-[10px] sm:text-[11px] font-medium tracking-wide rounded-full bg-blue-500/10 text-blue-400 border border-blue-500/20 shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
              Local-First MV3
            </span>
          </div>
        </Link>

        {/* Desktop Navigation Links (Visible on lg and above with adaptive spacing to prevent collisions on tablets / small laptops) */}
        <nav className="hidden lg:flex items-center gap-2.5 xl:gap-6 text-xs xl:text-sm font-medium text-slate-300">
          <Link
            href="/#how-it-works"
            className="hover:text-white transition-colors hover:-translate-y-0.5 transform duration-150 whitespace-nowrap"
          >
            How It Works
          </Link>
          <Link
            href="/#features"
            className="hover:text-white transition-colors hover:-translate-y-0.5 transform duration-150 whitespace-nowrap"
          >
            Features
          </Link>
          <Link
            href="/#live-demo"
            className="flex items-center gap-1.5 hover:text-white transition-colors hover:-translate-y-0.5 transform duration-150 whitespace-nowrap"
          >
            <span>Live Side Panel</span>
            <span className="hidden xl:inline-block px-1.5 py-0.5 text-[10px] font-semibold bg-blue-600/30 text-blue-300 rounded border border-blue-500/30">
              Interactive
            </span>
          </Link>
          <Link
            href="/#compare"
            className="hover:text-white transition-colors hover:-translate-y-0.5 transform duration-150 whitespace-nowrap"
          >
            Model Compare
          </Link>
          <Link
            href="/#security"
            className="hover:text-white transition-colors hover:-translate-y-0.5 transform duration-150 whitespace-nowrap"
          >
            Security
          </Link>
          <Link
            href="/#pricing"
            className="hover:text-white transition-colors hover:-translate-y-0.5 transform duration-150 whitespace-nowrap"
          >
            Pricing
          </Link>
          <Link
            href="/#guides"
            className="hover:text-white transition-colors hover:-translate-y-0.5 transform duration-150 whitespace-nowrap"
          >
            Guides
          </Link>
        </nav>

        {/* Desktop Right Actions */}
        <div className="hidden lg:flex items-center gap-2 xl:gap-3 shrink-0">
          <Link
            href="/report"
            className="hidden xl:inline-flex text-xs font-medium text-slate-400 hover:text-slate-200 transition-colors px-2.5 py-1.5 rounded-lg hover:bg-slate-800/60 whitespace-nowrap"
          >
            Report Issue
          </Link>
          <button
            type="button"
            onClick={openInstallExtensionModal}
            className="relative inline-flex items-center gap-2 px-3.5 xl:px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-blue-600 to-indigo-600 rounded-lg hover:from-blue-500 hover:to-indigo-500 shadow-md shadow-blue-500/25 active:scale-95 transition-all whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Get Extension</span>
          </button>
        </div>

        {/* Mobile / Tablet Menu Toggle */}
        <button
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          className="lg:hidden p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/60 focus:outline-none"
          aria-label="Toggle menu"
          aria-expanded={mobileMenuOpen}
        >
          {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Mobile / Tablet Menu Drawer with full-height scroll protection */}
      {mobileMenuOpen && (
        <div className="lg:hidden border-b border-slate-800 bg-[#070d1d] px-4 pt-3 pb-5 space-y-3 animate-in fade-in slide-in-from-top-2 duration-200 max-h-[calc(100dvh-4rem)] overflow-y-auto">
          <div className="flex flex-col space-y-1.5 text-sm font-medium text-slate-300">
            <Link
              href="/#how-it-works"
              onClick={() => setMobileMenuOpen(false)}
              className="px-3 py-2 rounded-lg hover:bg-slate-800/60 hover:text-white"
            >
              How It Works
            </Link>
            <Link
              href="/#features"
              onClick={() => setMobileMenuOpen(false)}
              className="px-3 py-2 rounded-lg hover:bg-slate-800/60 hover:text-white"
            >
              Features
            </Link>
            <Link
              href="/#live-demo"
              onClick={() => setMobileMenuOpen(false)}
              className="px-3 py-2 rounded-lg hover:bg-slate-800/60 hover:text-white flex items-center justify-between"
            >
              <span>Interactive Live Demo</span>
              <span className="text-[10px] bg-blue-600/30 text-blue-300 px-1.5 py-0.5 rounded">Demo</span>
            </Link>
            <Link
              href="/#compare"
              onClick={() => setMobileMenuOpen(false)}
              className="px-3 py-2 rounded-lg hover:bg-slate-800/60 hover:text-white"
            >
              Model Compare Panel
            </Link>
            <Link
              href="/#security"
              onClick={() => setMobileMenuOpen(false)}
              className="px-3 py-2 rounded-lg hover:bg-slate-800/60 hover:text-white"
            >
              Security Guarantee
            </Link>
            <Link
              href="/#pricing"
              onClick={() => setMobileMenuOpen(false)}
              className="px-3 py-2 rounded-lg hover:bg-slate-800/60 hover:text-white"
            >
              Pricing
            </Link>
            <Link
              href="/#guides"
              onClick={() => setMobileMenuOpen(false)}
              className="px-3 py-2 rounded-lg hover:bg-slate-800/60 hover:text-white"
            >
              Workflow Guides
            </Link>
            <Link
              href="/report"
              onClick={() => setMobileMenuOpen(false)}
              className="px-3 py-2 rounded-lg hover:bg-slate-800/60 hover:text-white"
            >
              Report Broken Platform
            </Link>
            <Link
              href="/privacy"
              onClick={() => setMobileMenuOpen(false)}
              className="px-3 py-2 rounded-lg hover:bg-slate-800/60 hover:text-white"
            >
              Privacy Policy
            </Link>
          </div>
          <div className="pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                openInstallExtensionModal();
              }}
              className="flex items-center justify-center gap-2 w-full px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-500 shadow-md shadow-blue-600/30 active:scale-95 transition-all"
            >
              <Download className="w-4 h-4" />
              <span>Get VaultAI Extension</span>
            </button>
          </div>
        </div>
      )}
    </header>
    <InstallExtensionModal />
    </>
  );
}
