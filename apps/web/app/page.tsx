import type { Metadata } from 'next';
import Navbar from '../components/Navbar';
import Hero from '../components/Hero';
import ExportMarquee from '../components/ExportMarquee';
import WorkflowSection from '../components/WorkflowSection';
import InteractiveDemo from '../components/InteractiveDemo';
import FeaturesBento from '../components/FeaturesBento';
import ModelComparePreview from '../components/ModelComparePreview';
import SecurityMatrix from '../components/SecurityMatrix';
import PricingSection from '../components/PricingSection';
import GuidesSection from '../components/GuidesSection';
import FaqSection from '../components/FaqSection';
import Footer from '../components/Footer';
import { GetExtensionButton } from '../components/InstallExtensionModal';
import { ArrowRight, Shield, Sparkles, Terminal } from 'lucide-react';

const WELCOME_REDIRECT = encodeURIComponent('https://vaultai.itsstoic.online/welcome');

export const metadata: Metadata = {
  alternates: {
    canonical: '/',
  },
};

const MONTHLY_URL =
  process.env.NEXT_PUBLIC_DODO_CHECKOUT_MONTHLY ||
  `https://checkout.dodopayments.com/buy/pdt_0NtZEPO2caKoPTI0BchLW?quantity=1&redirect_url=${WELCOME_REDIRECT}`;
const ANNUAL_URL =
  process.env.NEXT_PUBLIC_DODO_CHECKOUT_ANNUAL ||
  `https://checkout.dodopayments.com/buy/pdt_0NtZEPCsaoJMozXd3O3to?quantity=1&redirect_url=${WELCOME_REDIRECT}`;
const LIFETIME_URL =
  process.env.NEXT_PUBLIC_DODO_CHECKOUT_LIFETIME ||
  `https://checkout.dodopayments.com/buy/pdt_0NtZEPZ6YLvLYryC0LZv8?quantity=1&redirect_url=${WELCOME_REDIRECT}`;

export default function HomePage() {
  return (
    <div className="min-h-screen overflow-x-hidden bg-[#030712] text-slate-100 flex flex-col selection:bg-blue-600/40 selection:text-white">
      {/* Top Sticky Navbar */}
      <Navbar />

      {/* Hero Showcase Section */}
      <Hero />

      {/* Infinite Scrolling Integrations Marquee */}
      <ExportMarquee />

      {/* How It Works 3-Step Flow */}
      <WorkflowSection />

      {/* Interactive Side Panel Simulator */}
      <InteractiveDemo />

      {/* Bento Grid of Features */}
      <FeaturesBento />

      {/* Multi-LLM Model Compare Preview */}
      <ModelComparePreview />

      {/* Zero-Cloud Security Comparison Matrix */}
      <SecurityMatrix />

      {/* Pricing Section with Dodo Payments */}
      <PricingSection
        monthlyUrl={MONTHLY_URL}
        annualUrl={ANNUAL_URL}
        lifetimeUrl={LIFETIME_URL}
      />

      {/* Workflow Guides */}
      <GuidesSection />

      {/* FAQ Accordion */}
      <FaqSection />

      {/* Bottom High-Converting CTA Strip */}
      <section className="py-24 relative bg-gradient-to-b from-[#030712] via-[#091124] to-[#02050f] border-t border-slate-800/80 overflow-hidden">
        <div className="absolute inset-0 bg-grid-pattern opacity-30 pointer-events-none"></div>
        <div className="relative mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 text-center">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-400 text-xs font-semibold uppercase tracking-wider mb-4">
            <Shield className="w-3.5 h-3.5" />
            <span>100% Local • Zero Login • Manifest V3</span>
          </div>

          <h2 className="text-3xl sm:text-4xl md:text-5xl font-extrabold text-white tracking-tight leading-tight">
            Take Permanent Control of Your AI Conversations Today
          </h2>

          <p className="mt-4 text-base sm:text-lg text-slate-300 max-w-xl mx-auto">
            Install VaultAI in seconds. Search every prompt offline in 50ms and export clean, formatted files with zero privacy compromise.
          </p>

          <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-4">
            <GetExtensionButton
              label="Get VaultAI for Chrome & Edge"
              showArrow
              className="group inline-flex items-center justify-center gap-2 px-8 py-4 text-sm sm:text-base font-bold text-white bg-gradient-to-r from-blue-600 to-indigo-600 rounded-xl hover:from-blue-500 hover:to-indigo-500 shadow-xl shadow-blue-500/30 active:scale-95 transition-all w-full sm:w-auto"
            />

            <a
              href="#live-demo"
              className="inline-flex items-center justify-center gap-2 px-6 py-4 text-sm sm:text-base font-semibold text-slate-300 bg-slate-900 border border-slate-700 rounded-xl hover:bg-slate-800 hover:text-white transition-all w-full sm:w-auto"
            >
              <Sparkles className="w-4 h-4 text-amber-400" />
              <span>Back to Live Demo</span>
            </a>
          </div>
        </div>
      </section>

      {/* Footer */}
      <Footer />
    </div>
  );
}
