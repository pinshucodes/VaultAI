import { useEffect, useMemo, useState } from 'react';
import { ExternalLink, GitCompare, Lock } from 'lucide-react';
import { compareConversations } from '@/core/diff/compare';
import { DODO_CONFIG } from '@/core/licensing/dodo';
import type { VaultEntitlements } from '@/core/licensing/entitlements';
import type { Conversation } from '@/core/schema/conversation';

interface ComparePanelProps {
  conversations: Conversation[];
  entitlements?: VaultEntitlements;
  onOpenUpgrade?: () => void;
  onClose: () => void;
}

export function ComparePanel({
  conversations,
  entitlements,
  onOpenUpgrade,
  onClose,
}: ComparePanelProps) {
  const [leftId, setLeftId] = useState(conversations[0]?.id ?? '');
  const [rightId, setRightId] = useState(
    conversations[1]?.id ?? conversations[0]?.id ?? '',
  );

  useEffect(() => {
    if (conversations.length === 0) return;
    if (!conversations.some((c) => c.id === leftId)) {
      setLeftId(conversations[0]?.id ?? '');
    }
    if (!conversations.some((c) => c.id === rightId)) {
      setRightId(conversations[1]?.id ?? conversations[0]?.id ?? '');
    }
  }, [conversations, leftId, rightId]);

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

      {entitlements && !entitlements.canUseCrossModelDiff ? (
        <div className="rounded-lg border border-blue-500/30 bg-blue-950/20 p-3 space-y-2 text-xs">
          <div className="flex items-center gap-1.5 font-semibold text-blue-200">
            <Lock className="h-3.5 w-3.5 text-blue-400" />
            Cross-Model Diff (Pro)
          </div>
          <p className="text-[11px] leading-relaxed text-slate-300">
            Compare responses from Claude, ChatGPT, Gemini, or DeepSeek side-by-side with line-level LCS diffing and similarity scoring.
          </p>
          <div className="grid grid-cols-1 gap-1.5 pt-1">
            {onOpenUpgrade && (
              <button
                type="button"
                onClick={onOpenUpgrade}
                className="w-full rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500"
              >
                Unlock Pro / Paste License Key
              </button>
            )}
            <a
              href={DODO_CONFIG.checkoutLifetime}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-3 py-1.5 text-[11px] text-slate-200 hover:bg-slate-800"
            >
              Launch-Week Lifetime Pro ($39) <ExternalLink className="h-3 w-3" />
            </a>
            <div className="grid grid-cols-2 gap-1.5">
              <a
                href={DODO_CONFIG.checkoutAnnual}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-800"
              >
                $19 / yr <ExternalLink className="h-2.5 w-2.5" />
              </a>
              <a
                href={DODO_CONFIG.checkoutMonthly}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-800"
              >
                $9 / mo <ExternalLink className="h-2.5 w-2.5" />
              </a>
            </div>
          </div>
        </div>
      ) : conversations.length < 2 ? (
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
                    className={`whitespace-pre-wrap break-words px-1.5 py-0.5 ${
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
