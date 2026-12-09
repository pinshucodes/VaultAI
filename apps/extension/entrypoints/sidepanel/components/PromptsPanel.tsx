import { useEffect, useState } from 'react';
import { Check, Copy, Plus, Sparkles, Trash2 } from 'lucide-react';
import type { VaultEntitlements } from '@/core/licensing/entitlements';
import {
  deletePrompt,
  extractTemplateVariables,
  listPrompts,
  renderPromptTemplate,
  savePrompt,
  type PromptTemplate,
} from '@/core/prompts/library';

interface PromptsPanelProps {
  entitlements?: VaultEntitlements;
  onClose: () => void;
}

export function PromptsPanel({
  entitlements,
  onClose,
}: PromptsPanelProps) {
  const [prompts, setPrompts] = useState<PromptTemplate[]>([]);
  const [title, setTitle] = useState('');
  const [shortcut, setShortcut] = useState('');
  const [body, setBody] = useState('');
  const [varValuesByPrompt, setVarValuesByPrompt] = useState<
    Record<string, Record<string, string>>
  >({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = async () => {
    setPrompts(await listPrompts());
  };

  useEffect(() => {
    void reload();
  }, []);

  const isPro = Boolean(entitlements?.isPro);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await savePrompt({ title, shortcut, body }, { isPro });
      setTitle('');
      setShortcut('');
      setBody('');
      await reload();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Shortcut must be 2-32 lowercase letters/numbers/hyphens.',
      );
    }
  };

  const handleCopyPrompt = async (prompt: PromptTemplate) => {
    const rendered = renderPromptTemplate(
      prompt.body,
      varValuesByPrompt[prompt.id] ?? {},
    );
    try {
      await navigator.clipboard.writeText(rendered);
      setCopiedId(prompt.id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      setError('Could not access clipboard. Copy manually from preview.');
    }
  };

  const handleDeletePrompt = async (id: string) => {
    await deletePrompt(id);
    await reload();
  };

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
          <Sparkles className="h-3.5 w-3.5 text-blue-400" /> Prompt Library
          <span className="ml-1 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
            {prompts.length} saved
          </span>
        </span>
      </div>

      <form
        onSubmit={(e) => void handleSave(e)}
        className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5 space-y-2"
      >
        <div className="grid grid-cols-2 gap-1.5">
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Title (e.g. Code Review)"
            className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-slate-100"
          />
          <input
            type="text"
            required
            value={shortcut}
            onChange={(e) => setShortcut(e.target.value)}
            placeholder="shortcut (for /review)"
            className="rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px] text-slate-100"
          />
        </div>
        <textarea
          rows={3}
          required
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Prompt body with {{variables}}, e.g. Review this {{language}} code for security issues..."
          className="w-full rounded border border-slate-700 bg-slate-950 p-2 text-[11px] text-slate-100"
        />
        <button
          type="submit"
          className="flex w-full items-center justify-center gap-1 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500"
        >
          <Plus className="h-3.5 w-3.5" /> Save Prompt
        </button>
        {error && <p className="text-[11px] text-rose-400">{error}</p>}
      </form>

      <div className="space-y-2">
        {prompts.map((p) => {
          const vars = extractTemplateVariables(p.body);
          return (
            <div
              key={p.id}
              className="rounded-lg border border-slate-800 bg-slate-900/60 p-2.5 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-medium text-slate-100">{p.title}</div>
                  <div className="font-mono text-[10px] text-blue-400">/{p.shortcut}</div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void handleCopyPrompt(p)}
                    className="inline-flex items-center gap-1 rounded border border-slate-700 px-2 py-1 text-[10px] text-slate-200 hover:bg-slate-800"
                  >
                    {copiedId === p.id ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-400" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" /> Copy
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeletePrompt(p.id)}
                    className="rounded border border-slate-700 p-1 text-slate-400 hover:bg-slate-800 hover:text-rose-400"
                    title="Delete prompt"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
              {vars.length > 0 && (
                <div className="grid grid-cols-2 gap-1">
                  {vars.map((v) => (
                    <input
                      key={v}
                      type="text"
                      value={varValuesByPrompt[p.id]?.[v] ?? ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setVarValuesByPrompt((prev) => ({
                          ...prev,
                          [p.id]: {
                            ...(prev[p.id] ?? {}),
                            [v]: val,
                          },
                        }));
                      }}
                      placeholder={`{{${v}}}`}
                      className="rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-[10px] text-slate-200"
                    />
                  ))}
                </div>
              )}
              <pre className="whitespace-pre-wrap font-sans text-[11px] text-slate-300">
                {p.body}
              </pre>
            </div>
          );
        })}
      </div>
    </div>
  );
}
