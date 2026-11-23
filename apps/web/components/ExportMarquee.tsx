'use client';

import {
  FileText,
  Sparkles,
  Terminal,
  Archive,
  Database,
  Shield,
  Layers,
  Cpu,
  Share2,
} from 'lucide-react';

const INTEGRATIONS = [
  { name: 'Obsidian YAML Markdown', icon: FileText, color: 'text-purple-400' },
  { name: 'KaTeX Vector Math PDF', icon: Sparkles, color: 'text-blue-400' },
  { name: 'Cursor IDE (via MCP)', icon: Terminal, color: 'text-emerald-400' },
  { name: 'Claude Code CLI', icon: Terminal, color: 'text-amber-400' },
  { name: 'Multi-File Code ZIPs', icon: Archive, color: 'text-cyan-400' },
  { name: 'IndexedDB (Dexie.js)', icon: Database, color: 'text-indigo-400' },
  { name: 'Sub-50ms MiniSearch', icon: Cpu, color: 'text-rose-400' },
  { name: '0 Cloud Telemetry', icon: Shield, color: 'text-emerald-400' },
  { name: 'Chrome Side Panel', icon: Layers, color: 'text-sky-400' },
  { name: 'Edge Side Panel', icon: Layers, color: 'text-blue-400' },
];

export default function ExportMarquee() {
  return (
    <div className="relative w-full overflow-hidden py-6 border-y border-slate-800/80 bg-[#020512]">
      {/* Edge gradient masks (Responsive to prevent swallowing visible content on 320px mobile screens) */}
      <div className="pointer-events-none absolute left-0 top-0 bottom-0 w-8 sm:w-16 md:w-24 bg-gradient-to-r from-[#030712] to-transparent z-10"></div>
      <div className="pointer-events-none absolute right-0 top-0 bottom-0 w-8 sm:w-16 md:w-24 bg-gradient-to-l from-[#030712] to-transparent z-10"></div>

      <div className="flex w-max animate-marquee">
        {/* First repetition */}
        <div className="flex items-center gap-6 px-3">
          {INTEGRATIONS.map((item, idx) => {
            const Icon = item.icon;
            return (
              <div
                key={`m1-${idx}`}
                className="flex items-center gap-2.5 px-4 py-2 rounded-xl bg-slate-900/60 border border-slate-800/80 hover:border-slate-700 transition-colors shrink-0"
              >
                <Icon className={`w-4 h-4 ${item.color}`} />
                <span className="text-xs font-medium text-slate-300 whitespace-nowrap">
                  {item.name}
                </span>
              </div>
            );
          })}
        </div>

        {/* Second repetition for seamless loop */}
        <div className="flex items-center gap-6 px-3">
          {INTEGRATIONS.map((item, idx) => {
            const Icon = item.icon;
            return (
              <div
                key={`m2-${idx}`}
                className="flex items-center gap-2.5 px-4 py-2 rounded-xl bg-slate-900/60 border border-slate-800/80 hover:border-slate-700 transition-colors shrink-0"
              >
                <Icon className={`w-4 h-4 ${item.color}`} />
                <span className="text-xs font-medium text-slate-300 whitespace-nowrap">
                  {item.name}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
