import { useMemo, useState } from 'react';
import { GitCompare } from 'lucide-react';
import { compareConversations } from '@/core/diff/compare';
import type { Conversation } from '@/core/schema/conversation';

interface ComparePanelProps {
  conversations: Conversation[];
  onClose: () => void;
}

export function ComparePanel({ conversations, onClose }: ComparePanelProps) {
  const [leftId, setLeftId] = useState(conversations[0]?.id ?? '');
  const [rightId, setRightId] = useState(
    conversations[1]?.id ?? conversations[0]?.id ?? '',
  );

  const left = conversations.find((c) => c.id === leftId);
  const right = conversations.find((c) => c.id === rightId);

  const diff = useMemo(() => {
    if (!left || !right) return null;
    return compareConversations(left, right);
  }, [left, right]);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onClose}
          className="text-xs text-blue-400 hover:underline"
        >
          ← Back to vault
        </button>
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-300">
          <GitCompare className="h-3.5 w-3.5 text-blue-400" /> Cross-Model Diff
        </span>
      </div>

      {conversations.length < 2 ? (
        <p className="py-8 text-center text-xs text-slate-400">
          Capture at least 2 conversations to compare answers side-by-side.
        </p>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-1.5 rounded-lg border border-slate-800 bg-slate-900/70 p-2.5">
            <select
              value={leftId}
              onChange={(e) => setLeftId(e.target.value)}
              className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-slate-200"
            >
              {conversations.map((c) => (
                <option key={c.id} value={c.id}>
                  Base ({c.platform.toUpperCase()}): {c.title}
                </option>
              ))}
            </select>
            <select
              value={rightId}
              onChange={(e) => setRightId(e.target.value)}
              className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-slate-200"
            >
              {conversations.map((c) => (
                <option key={c.id} value={c.id}>
                  Compare ({c.platform.toUpperCase()}): {c.title}
                </option>
              ))}
            </select>
          </div>

          {diff && (
            <>
              <div className="grid grid-cols-3 gap-1.5 text-center text-[10px]">
                <div className="rounded border border-slate-800 bg-slate-900 p-2">
                  <div className="text-slate-400">Similarity</div>
                  <div className="mt-0.5 text-xs font-semibold text-blue-300">
                    {Math.round(diff.similarityRatio * 100)}%
                  </div>
                </div>
                <div className="rounded border border-slate-800 bg-slate-900 p-2">
                  <div className="text-slate-400">{diff.leftPlatform.toUpperCase()}</div>
                  <div className="mt-0.5 text-xs font-semibold text-slate-200">
                    {diff.leftWordCount} words
                  </div>
                </div>
                <div className="rounded border border-slate-800 bg-slate-900 p-2">
                  <div className="text-slate-400">{diff.rightPlatform.toUpperCase()}</div>
                  <div className="mt-0.5 text-xs font-semibold text-slate-200">
                    {diff.rightWordCount} words
                  </div>
                </div>
              </div>

              <div className="max-h-96 overflow-auto rounded-lg border border-slate-800 bg-slate-950 p-2 font-mono text-[11px] leading-relaxed">
                {diff.lines.map((line, idx) => (
                  <div
                    key={`${line.kind}-${idx}`}
                    className={`whitespace-pre-wrap px-1.5 py-0.5 ${
                      line.kind === 'added'
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : line.kind === 'removed'
                          ? 'bg-rose-500/15 text-rose-300'
                          : 'text-slate-400'
                    }`}
                  >
                    {line.kind === 'added' ? '+ ' : line.kind === 'removed' ? '- ' : '  '}
                    {line.text}
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
