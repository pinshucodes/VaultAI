import { useMemo, useState } from 'react';
import {
  Archive,
  BookOpen,
  Check,
  Code2,
  Copy,
  Database,
  FileCode,
  FileJson,
  FileText,
  Folder as FolderIcon,
  Lock,
  Plus,
  Printer,
  Share2,
  Shield,
  Star,
  Tag,
  X,
} from 'lucide-react';
import {
  buildArtifactsZipBlob,
  extractConversationArtifacts,
} from '@/core/exporters/code-extractor';
import { generateContextHandoff } from '@/core/exporters/context-handoff';
import {
  copyConversationToClipboard,
  exportToJson,
  exportToPlainText,
  triggerFileDownload,
} from '@/core/exporters/formats';
import { exportToMarkdown, slugifyFilename } from '@/core/exporters/markdown';
import { buildObsidianUri } from '@/core/exporters/obsidian';
import { openPdfPrintTab, type PdfTheme } from '@/core/exporters/print-job';
import {
  getNotionConfig,
  pushConversationToNotion,
} from '@/core/integrations/notion';
import type { VaultEntitlements } from '@/core/licensing/entitlements';
import type { Conversation, Folder } from '@/core/schema/conversation';
import { vaultSearch } from '@/core/search/indexer';
import {
  assignConversationFolder,
  toggleMessageBookmark,
  updateConversationTags,
} from '@/core/storage/db';

type DetailTab = 'turns' | 'code' | 'handoff';

interface ConversationDetailProps {
  conversation: Conversation;
  folders: Folder[];
  entitlements: VaultEntitlements;
  defaultFrontmatter: boolean;
  onUpdated: (conv: Conversation) => void;
  onOpenUpgrade: () => void;
  onBack: () => void;
}

export function ConversationDetail({
  conversation,
  folders,
  entitlements,
  defaultFrontmatter,
  onUpdated,
  onOpenUpgrade,
  onBack,
}: ConversationDetailProps) {
  const [activeTab, setActiveTab] = useState<DetailTab>('turns');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(conversation.messages.map((m) => m.id)),
  );
  const [includeFrontmatter, setIncludeFrontmatter] = useState(defaultFrontmatter);
  const [redactSecrets, setRedactSecrets] = useState(true);
  const [removeWatermark, setRemoveWatermark] = useState(entitlements.canRemoveWatermark);
  const [pdfTheme, setPdfTheme] = useState<PdfTheme>('minimal');
  const [tagInput, setTagInput] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const selectedList = useMemo(
    () =>
      conversation.messages
        .filter((m) => selectedIds.has(m.id))
        .map((m) => m.id),
    [conversation.messages, selectedIds],
  );

  const artifacts = useMemo(
    () => extractConversationArtifacts(conversation, { redactSecrets }),
    [conversation, redactSecrets],
  );

  const handoffMarkdown = useMemo(
    () =>
      generateContextHandoff(conversation, {
        selectedMessageIds: selectedList,
        redactSecrets,
      }),
    [conversation, selectedList, redactSecrets],
  );

  const toggleTurn = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const flash = (msg: string) => {
    setError(null);
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 2600);
  };

  const handleBookmarkTurn = async (messageId: string) => {
    const updated = await toggleMessageBookmark(conversation.id, messageId);
    if (updated) {
      await vaultSearch.upsertDocument(updated);
      onUpdated(updated);
      flash('Updated Golden Answer bookmark');
    }
  };

  const handleFolderChange = async (folderId: string) => {
    const updated = await assignConversationFolder(
      conversation.id,
      folderId || null,
    );
    if (updated) {
      await vaultSearch.upsertDocument(updated);
      onUpdated(updated);
      flash('Folder updated');
    }
  };

  const handleAddTag = async () => {
    const cleaned = tagInput.trim().toLowerCase().replace(/^#/, '');
    if (!cleaned) return;
    try {
      const updated = await updateConversationTags(
        conversation.id,
        [...conversation.tags, cleaned],
        { isPro: entitlements.isPro },
      );
      if (updated) {
        await vaultSearch.upsertDocument(updated);
        onUpdated(updated);
        setTagInput('');
        flash(`Added #${cleaned}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add tag.');
    }
  };

  const handleRemoveTag = async (tagToRemove: string) => {
    const updated = await updateConversationTags(
      conversation.id,
      conversation.tags.filter((t) => t !== tagToRemove),
      { isPro: entitlements.isPro },
    );
    if (updated) {
      await vaultSearch.upsertDocument(updated);
      onUpdated(updated);
    }
  };

  const exportOptions = {
    selectedMessageIds: selectedList,
    includeFrontmatter,
    includeWatermark: !(entitlements.canRemoveWatermark && removeWatermark),
    redactSecrets,
  };

  const handleDownloadMd = () => {
    if (selectedList.length === 0) return;
    const md = exportToMarkdown(conversation, exportOptions);
    triggerFileDownload(
      md,
      slugifyFilename(conversation.title, 'md'),
      'text/markdown;charset=utf-8',
    );
    flash(redactSecrets ? 'Exported redacted .md' : 'Exported .md');
  };

  const handleDownloadTxt = () => {
    if (selectedList.length === 0) return;
    const txt = exportToPlainText(conversation, exportOptions);
    triggerFileDownload(
      txt,
      slugifyFilename(conversation.title, 'txt'),
      'text/plain;charset=utf-8',
    );
    flash('Exported .txt');
  };

  const handleDownloadJson = () => {
    if (selectedList.length === 0) return;
    const json = exportToJson(conversation, exportOptions);
    triggerFileDownload(
      json,
      slugifyFilename(conversation.title, 'json'),
      'application/json;charset=utf-8',
    );
    flash('Exported .json');
  };

  const handleOpenObsidian = () => {
    if (selectedList.length === 0) return;
    const { uri, exceedsUriLimit, markdown, filename } = buildObsidianUri(
      conversation,
      exportOptions,
    );
    if (exceedsUriLimit) {
      triggerFileDownload(markdown, filename, 'text/markdown;charset=utf-8');
      flash('Thread exceeded URI limit — downloaded Obsidian .md file');
      return;
    }
    window.open(uri, '_blank', 'noopener,noreferrer');
    flash('Sent to Obsidian');
  };

  const handlePushNotion = async () => {
    setError(null);
    const cfg = await getNotionConfig();
    if (!cfg) {
      setError('Configure your Notion token & database ID in Settings first.');
      return;
    }
    try {
      const res = await pushConversationToNotion(conversation, cfg, undefined, {
        redactSecrets: exportOptions.redactSecrets,
      });
      flash(`Pushed to Notion (${res.pageId.slice(0, 8)}…)`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Notion push failed.');
    }
  };

  const handleOpenPdf = async () => {
    if (!entitlements.canExportStyledPdf) {
      onOpenUpgrade();
      return;
    }
    if (selectedList.length === 0) return;
    await openPdfPrintTab({
      conversationId: conversation.id,
      selectedMessageIds: selectedList,
      theme: pdfTheme,
      pageSize: 'A4',
      includeToc: true,
      pageBreakPerPrompt: false,
      includeWatermark: exportOptions.includeWatermark,
      redactSecrets: exportOptions.redactSecrets,
      createdAt: new Date().toISOString(),
    });
    flash('Opened Print-to-PDF tab');
  };

  const handleDownloadAllZip = async () => {
    if (!entitlements.canUseCodeExtractorZip) {
      onOpenUpgrade();
      return;
    }
    const { blob, filename } = await buildArtifactsZipBlob(
      conversation,
      artifacts,
      { redactSecrets },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    flash(`Downloaded ${filename}`);
  };

  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={onBack}
        className="text-xs text-blue-400 hover:underline"
      >
        ← Back to vault
      </button>

      <div>
        <h2 className="text-sm font-semibold leading-snug">{conversation.title}</h2>
        <p className="mt-0.5 text-[11px] text-slate-400">
          {conversation.platform.toUpperCase()} · {selectedList.length} /{' '}
          {conversation.messages.length} turns
          {conversation.model ? ` · ${conversation.model}` : ''}
        </p>
      </div>

      {/* Mode Tabs */}
      <div className="grid grid-cols-3 gap-1 rounded-lg border border-slate-800 bg-slate-900 p-1 text-[11px]">
        <button
          type="button"
          onClick={() => setActiveTab('turns')}
          className={`rounded-md py-1 font-medium ${
            activeTab === 'turns'
              ? 'bg-slate-800 text-white'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Export
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('code')}
          className={`inline-flex items-center justify-center gap-1 rounded-md py-1 font-medium ${
            activeTab === 'code'
              ? 'bg-slate-800 text-white'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Code2 className="h-3 w-3" /> Code ({artifacts.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('handoff')}
          className={`inline-flex items-center justify-center gap-1 rounded-md py-1 font-medium ${
            activeTab === 'handoff'
              ? 'bg-slate-800 text-white'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Share2 className="h-3 w-3" /> Handoff
        </button>
      </div>

      {feedback && (
        <div className="flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-300">
          <Check className="h-3.5 w-3.5" /> {feedback}
        </div>
      )}
      {error && (
        <div className="rounded-md border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-300">
          {error}
        </div>
      )}

      {activeTab === 'code' && (
        <div className="space-y-2.5">
          {artifacts.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-400">
              No fenced code blocks detected in this conversation.
            </p>
          ) : (
            <>
              <button
                type="button"
                onClick={() => void handleDownloadAllZip()}
                className="flex w-full items-center justify-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500"
              >
                {entitlements.canUseCodeExtractorZip ? (
                  <Archive className="h-3.5 w-3.5" />
                ) : (
                  <Lock className="h-3.5 w-3.5" />
                )}
                Download All {artifacts.length} Files as ZIP
                {!entitlements.canUseCodeExtractorZip && ' (Pro)'}
              </button>

              {artifacts.map((art) => (
                <div
                  key={art.id}
                  className="rounded-lg border border-slate-800 bg-slate-900/80 p-2.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-mono text-slate-200">{art.filename}</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(art.code);
                          flash(`Copied ${art.filename}`);
                        }}
                        className="rounded border border-slate-700 px-1.5 py-0.5 text-[10px] text-slate-300 hover:bg-slate-800"
                      >
                        Copy
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          triggerFileDownload(
                            `${art.code}\n`,
                            art.filename,
                            'text/plain;charset=utf-8',
                          );
                          flash(`Downloaded ${art.filename}`);
                        }}
                        className="rounded border border-slate-700 px-1.5 py-0.5 text-[10px] text-slate-300 hover:bg-slate-800"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                  <pre className="max-h-40 overflow-auto rounded bg-slate-950 p-2 font-mono text-[11px] text-slate-300">
                    {art.code}
                  </pre>
                </div>
              ))}
            </>
          )}
        </div>
      )}

      {activeTab === 'handoff' && (
        <div className="space-y-2.5">
          {!entitlements.canUseContextHandoff ? (
            <div className="rounded-lg border border-blue-500/30 bg-blue-950/20 p-3 space-y-2 text-xs">
              <div className="flex items-center gap-1.5 font-semibold text-blue-200">
                <Lock className="h-3.5 w-3.5" /> Context Handoff (Pro)
              </div>
              <p className="text-[11px] text-slate-300">
                Compress long threads into a token-efficient <code>CONTEXT.md</code> block
                with optional secret redaction to continue seamlessly in another AI.
              </p>
              <button
                type="button"
                onClick={onOpenUpgrade}
                className="w-full rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500"
              >
                Unlock Pro / Lifetime
              </button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(handoffMarkdown);
                    flash('Copied CONTEXT.md');
                  }}
                  className="inline-flex items-center justify-center gap-1 rounded-md bg-blue-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-blue-500"
                >
                  <Copy className="h-3.5 w-3.5" /> Copy Handoff
                </button>
                <button
                  type="button"
                  onClick={() => {
                    triggerFileDownload(
                      handoffMarkdown,
                      'CONTEXT.md',
                      'text/markdown;charset=utf-8',
                    );
                    flash('Downloaded CONTEXT.md');
                  }}
                  className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-100 hover:bg-slate-700"
                >
                  <FileCode className="h-3.5 w-3.5" /> Save CONTEXT.md
                </button>
              </div>
              <pre className="max-h-96 overflow-auto whitespace-pre-wrap rounded-lg border border-slate-800 bg-slate-900/80 p-2.5 font-mono text-[11px] leading-relaxed text-slate-200">
                {handoffMarkdown}
              </pre>
            </>
          )}
        </div>
      )}

      {activeTab === 'turns' && (
        <>
          <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5 space-y-2">
            <div className="flex items-center gap-2">
              <FolderIcon className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              <select
                value={conversation.folderId ?? ''}
                onChange={(e) => void handleFolderChange(e.target.value)}
                className="flex-1 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-slate-200"
              >
                <option value="">No folder (Unfiled)</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <Tag className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              {conversation.tags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 rounded-full border border-blue-500/30 bg-blue-500/10 px-2 py-0.5 text-[10px] text-blue-300"
                >
                  #{tag}
                  <button
                    type="button"
                    onClick={() => void handleRemoveTag(tag)}
                    className="hover:text-white"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                </span>
              ))}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleAddTag();
                }}
                className="inline-flex items-center gap-1"
              >
                <input
                  type="text"
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  placeholder="Add tag…"
                  className="w-24 rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-[10px] text-slate-200 placeholder:text-slate-500"
                />
                <button
                  type="submit"
                  className="rounded border border-slate-700 p-0.5 text-slate-300 hover:bg-slate-800"
                  title="Add tag"
                >
                  <Plus className="h-3 w-3" />
                </button>
              </form>
            </div>
          </div>

          <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-2.5 space-y-2.5">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="text-slate-400 mr-1">Select:</span>
              <button
                type="button"
                onClick={() =>
                  setSelectedIds(new Set(conversation.messages.map((m) => m.id)))
                }
                className="rounded border border-slate-700 px-2 py-0.5 text-slate-200 hover:bg-slate-800"
              >
                All
              </button>
              <button
                type="button"
                onClick={() =>
                  setSelectedIds(
                    new Set(
                      conversation.messages
                        .filter((m) => m.role === 'assistant')
                        .map((m) => m.id),
                    ),
                  )
                }
                className="rounded border border-slate-700 px-2 py-0.5 text-slate-200 hover:bg-slate-800"
              >
                Assistant
              </button>
              <button
                type="button"
                onClick={() =>
                  setSelectedIds(
                    new Set(
                      conversation.messages
                        .filter((m) => m.codeBlocks.length > 0)
                        .map((m) => m.id),
                    ),
                  )
                }
                className="rounded border border-slate-700 px-2 py-0.5 text-slate-200 hover:bg-slate-800"
              >
                With Code
              </button>
              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className="rounded border border-slate-700 px-2 py-0.5 text-slate-400 hover:bg-slate-800"
              >
                None
              </button>
            </div>

            <div className="space-y-1">
              <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={redactSecrets}
                  onChange={(e) => setRedactSecrets(e.target.checked)}
                  className="rounded border-slate-700 bg-slate-950 text-emerald-500"
                />
                <Shield className="h-3 w-3 text-emerald-400" /> Redact Secrets &amp; PII
              </label>
              <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeFrontmatter}
                  onChange={(e) => setIncludeFrontmatter(e.target.checked)}
                  className="rounded border-slate-700 bg-slate-950 text-blue-500"
                />
                Include Obsidian YAML frontmatter
              </label>
              <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={removeWatermark && entitlements.canRemoveWatermark}
                  onChange={(e) => {
                    if (!entitlements.canRemoveWatermark) {
                      onOpenUpgrade();
                      return;
                    }
                    setRemoveWatermark(e.target.checked);
                  }}
                  className="rounded border-slate-700 bg-slate-950 text-blue-500"
                />
                Remove footer watermark {!entitlements.canRemoveWatermark && '(Pro)'}
              </label>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                disabled={selectedList.length === 0}
                onClick={handleDownloadMd}
                className="inline-flex items-center justify-center gap-1 rounded-md bg-blue-600 px-2 py-1.5 text-[11px] font-medium text-white hover:bg-blue-500 disabled:opacity-40"
              >
                <FileCode className="h-3 w-3" /> .md
              </button>
              <button
                type="button"
                disabled={selectedList.length === 0}
                onClick={handleDownloadTxt}
                className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2 py-1.5 text-[11px] font-medium text-slate-100 hover:bg-slate-700 disabled:opacity-40"
              >
                <FileText className="h-3 w-3" /> .txt
              </button>
              <button
                type="button"
                disabled={selectedList.length === 0}
                onClick={handleDownloadJson}
                className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2 py-1.5 text-[11px] font-medium text-slate-100 hover:bg-slate-700 disabled:opacity-40"
              >
                <FileJson className="h-3 w-3" /> .json
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={selectedList.length === 0}
                onClick={handleOpenObsidian}
                className="inline-flex items-center justify-center gap-1 rounded-md border border-purple-500/40 bg-purple-500/15 px-2 py-1.5 text-[11px] font-medium text-purple-200 hover:bg-purple-500/25 disabled:opacity-40"
              >
                <BookOpen className="h-3 w-3" /> Obsidian
              </button>
              <button
                type="button"
                disabled={selectedList.length === 0}
                onClick={() => void handlePushNotion()}
                className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2 py-1.5 text-[11px] font-medium text-slate-100 hover:bg-slate-700 disabled:opacity-40"
              >
                <Database className="h-3 w-3" /> Notion
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <select
                value={pdfTheme}
                onChange={(e) => setPdfTheme(e.target.value as PdfTheme)}
                className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-[11px] text-slate-200"
              >
                <option value="minimal">PDF: Minimal</option>
                <option value="academic">PDF: Academic</option>
                <option value="dark-dev">PDF: Dark Dev</option>
              </select>
              <button
                type="button"
                disabled={selectedList.length === 0}
                onClick={() => void handleOpenPdf()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-md border border-blue-500/40 bg-blue-500/15 px-2.5 py-1.5 text-[11px] font-medium text-blue-200 hover:bg-blue-500/25 disabled:opacity-40"
              >
                {entitlements.canExportStyledPdf ? (
                  <Printer className="h-3.5 w-3.5" />
                ) : (
                  <Lock className="h-3.5 w-3.5" />
                )}
                Styled PDF {!entitlements.canExportStyledPdf && '(Pro)'}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={selectedList.length === 0}
                onClick={() => {
                  void copyConversationToClipboard(
                    conversation,
                    'markdown',
                    exportOptions,
                  );
                  flash('Copied Markdown');
                }}
                className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-700 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-800 disabled:opacity-40"
              >
                <Copy className="h-3 w-3" /> Copy MD
              </button>
              <button
                type="button"
                disabled={selectedList.length === 0}
                onClick={() => {
                  void copyConversationToClipboard(
                    conversation,
                    'rich-html',
                    exportOptions,
                  );
                  flash('Copied Rich HTML');
                }}
                className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-700 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-800 disabled:opacity-40"
              >
                <Copy className="h-3 w-3" /> Copy Rich HTML
              </button>
            </div>
          </div>

          <div className="space-y-2">
            {conversation.messages.map((msg) => {
              const checked = selectedIds.has(msg.id);
              return (
                <div
                  key={msg.id}
                  className={`rounded-lg border p-2.5 transition ${
                    checked
                      ? 'border-blue-500/40 bg-slate-900/80'
                      : 'border-slate-800/80 bg-slate-900/30 opacity-60'
                  }`}
                >
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wider text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleTurn(msg.id)}
                        className="rounded border-slate-700 bg-slate-950 text-blue-500"
                      />
                      {msg.role}
                    </label>
                    <div className="flex items-center gap-1.5">
                      {msg.codeBlocks.length > 0 && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] text-sky-400">
                          <Code2 className="h-3 w-3" /> {msg.codeBlocks.length}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleBookmarkTurn(msg.id)}
                        className={`rounded p-0.5 hover:bg-slate-800 ${
                          msg.bookmarked ? 'text-amber-400' : 'text-slate-500'
                        }`}
                        title={
                          msg.bookmarked
                            ? 'Remove Golden Answer star'
                            : 'Star as Golden Answer'
                        }
                      >
                        <Star className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-200">
                    {msg.contentMarkdown}
                  </pre>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
