import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Database,
  ExternalLink,
  FileCode,
  FileJson,
  FileText,
  Folder as FolderIcon,
  FolderSync,
  Lock,
  Plus,
  Printer,
  Share2,
  Shield,
  Sparkles,
  Star,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  getByokConfig,
  suggestTitleAndTags,
  type ByokConfig,
} from '@/core/ai/byok';
import {
  buildArtifactsZipBlob,
  extractConversationArtifacts,
} from '@/core/exporters/code-extractor';
import { generateContextHandoff } from '@/core/exporters/context-handoff';
import { buildConversationDocxBlob } from '@/core/exporters/docx';
import {
  copyConversationToClipboard,
  exportToJson,
  exportToPlainText,
  triggerFileDownload,
} from '@/core/exporters/formats';
import { exportToMarkdown, slugifyFilename } from '@/core/exporters/markdown';
import { buildObsidianUri } from '@/core/exporters/obsidian';
import {
  clearPersistedSyncDirectory,
  getOrPickSyncDirectory,
  getPersistedSyncDirectory,
  isFileSystemAccessSupported,
  writeConversationToDirectory,
} from '@/core/exporters/obsidian-fs';
import { openPdfPrintTab, type PdfTheme } from '@/core/exporters/print-job';
import {
  getNotionConfig,
  pushConversationToNotion,
} from '@/core/integrations/notion';
import { DODO_CONFIG } from '@/core/licensing/dodo';
import type { VaultEntitlements } from '@/core/licensing/entitlements';
import { consumeDailyPdfQuota } from '@/core/licensing/usage-quota';
import type { Conversation, Folder } from '@/core/schema/conversation';
import {
  NOTION_HOST_ORIGIN,
  getByokHostOrigin,
  requestOptionalHostPermission,
} from '@/core/security/permissions';
import { sanitizeHttpUrl } from '@/core/security/sanitize';
import { vaultSearch } from '@/core/search/indexer';
import {
  assignConversationFolder,
  db,
  toggleMessageBookmark,
  updateConversationTags,
} from '@/core/storage/db';

type DetailTab = 'turns' | 'code' | 'handoff';

interface ProPreviewPrompt {
  feature: string;
  description: string;
  allowMinimalPdfFallback?: boolean;
}

interface ConversationDetailProps {
  conversation: Conversation;
  folders: Folder[];
  entitlements: VaultEntitlements;
  dailyPdfRemaining?: number;
  defaultFrontmatter: boolean;
  obsidianVaultName?: string;
  obsidianFolderPrefix?: string;
  onUpdated: (conv: Conversation) => void;
  onQuotaUpdated?: () => void;
  onDelete?: (id: string) => Promise<void> | void;
  onOpenUpgrade: () => void;
  onBack: () => void;
}

export function ConversationDetail({
  conversation,
  folders,
  entitlements,
  dailyPdfRemaining,
  defaultFrontmatter,
  obsidianVaultName,
  obsidianFolderPrefix,
  onUpdated,
  onQuotaUpdated,
  onDelete,
  onOpenUpgrade,
  onBack,
}: ConversationDetailProps) {
  const [activeTab, setActiveTab] = useState<DetailTab>('turns');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(conversation.messages.map((m) => m.id)),
  );
  const prevConvIdRef = useRef(conversation.id);
  const prevMsgIdsRef = useRef<Set<string>>(
    new Set(conversation.messages.map((m) => m.id)),
  );
  const [includeFrontmatter, setIncludeFrontmatter] = useState(defaultFrontmatter);
  const [redactSecrets, setRedactSecrets] = useState(true);
  const [removeWatermark, setRemoveWatermark] = useState(entitlements.canRemoveWatermark);
  const [pdfTheme, setPdfTheme] = useState<PdfTheme>('minimal');
  const [tagInput, setTagInput] = useState('');
  const [byokConfig, setByokConfig] = useState<ByokConfig | null>(null);
  const [linkedDirName, setLinkedDirName] = useState<string | null>(null);
  const [showMetaSection, setShowMetaSection] = useState(false);
  const [showExportOptions, setShowExportOptions] = useState(false);
  const [isAiBusy, setIsAiBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [proPreview, setProPreview] = useState<ProPreviewPrompt | null>(null);
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    void getByokConfig().then(setByokConfig);
    if (isFileSystemAccessSupported()) {
      void getPersistedSyncDirectory({ promptIfNeeded: false }).then((h) => {
        if (h) setLinkedDirName(h.name);
      });
    }
    return () => {
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    };
  }, []);

  useEffect(() => {
    setRemoveWatermark(entitlements.canRemoveWatermark);
  }, [entitlements.canRemoveWatermark]);

  useEffect(() => {
    const incomingIds = conversation.messages.map((m) => m.id);
    const incomingSet = new Set(incomingIds);
    if (prevConvIdRef.current !== conversation.id) {
      prevConvIdRef.current = conversation.id;
      prevMsgIdsRef.current = incomingSet;
      setSelectedIds(new Set(incomingIds));
      setConfirmDelete(false);
      setProPreview(null);
      setFeedback(null);
      setError(null);
      return;
    }
    const newlyAdded = incomingIds.filter((id) => !prevMsgIdsRef.current.has(id));
    const hasRemoved = Array.from(prevMsgIdsRef.current).some((id) => !incomingSet.has(id));
    if (newlyAdded.length > 0 || hasRemoved) {
      setSelectedIds((prev) => {
        const next = new Set(Array.from(prev).filter((id) => incomingSet.has(id)));
        newlyAdded.forEach((id) => next.add(id));
        return next;
      });
    }
    prevMsgIdsRef.current = incomingSet;
  }, [conversation.id, conversation.messages]);

  const selectedList = useMemo(
    () =>
      conversation.messages
        .filter((m) => selectedIds.has(m.id))
        .map((m) => m.id),
    [conversation.messages, selectedIds],
  );

  const selectedConversation = useMemo(
    () => ({
      ...conversation,
      messages: conversation.messages.filter((m) => selectedIds.has(m.id)),
    }),
    [conversation, selectedIds],
  );

  const artifacts = useMemo(
    () => extractConversationArtifacts(selectedConversation, { redactSecrets }),
    [selectedConversation, redactSecrets],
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
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    flashTimerRef.current = setTimeout(() => setFeedback(null), 2600);
  };

  const handleCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      flash(label);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Clipboard access failed.');
    }
  };

  const handleAutoTitleAndTag = async () => {
    if (!entitlements.canUseByokAiTag) {
      setProPreview({
        feature: 'BYOK AI Auto-Title & Auto-Tag',
        description:
          'Automatically generate concise titles and up to 6 tags directly via your Gemini or OpenAI API key with automated secret redaction.',
      });
      return;
    }
    if (!byokConfig) {
      setError('Add your Gemini or OpenAI BYOK API key in Settings first.');
      return;
    }
    setIsAiBusy(true);
    setError(null);
    try {
      await requestOptionalHostPermission(
        getByokHostOrigin(byokConfig.provider),
        `${byokConfig.provider === 'gemini' ? 'Gemini' : 'OpenAI'} BYOK AI tagging`,
      );
      const suggestion = await suggestTitleAndTags(conversation, byokConfig);
      const mergedTags = Array.from(
        new Set([...conversation.tags, ...suggestion.suggestedTags]),
      );
      const updatedTagsConv = await updateConversationTags(
        conversation.id,
        mergedTags,
        { isPro: entitlements.isPro },
      );
      const nextConv: Conversation = {
        ...(updatedTagsConv ?? conversation),
        title: suggestion.suggestedTitle,
        updatedAt: new Date().toISOString(),
      };
      await db.conversations.put(nextConv);
      await vaultSearch.upsertDocument(nextConv, { immediate: true });
      onUpdated(nextConv);
      flash('Applied BYOK title & tags');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'BYOK auto-tag failed.');
    } finally {
      setIsAiBusy(false);
    }
  };

  const handleBookmarkTurn = async (messageId: string) => {
    try {
      const updated = await toggleMessageBookmark(conversation.id, messageId);
      if (updated) {
        await vaultSearch.upsertDocument(updated, { immediate: true });
        onUpdated(updated);
        flash('Updated Golden Answer bookmark');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update bookmark.');
    }
  };

  const handleFolderChange = async (folderId: string) => {
    try {
      const updated = await assignConversationFolder(
        conversation.id,
        folderId || null,
      );
      if (updated) {
        await vaultSearch.upsertDocument(updated, { immediate: true });
        onUpdated(updated);
        flash('Folder updated');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update folder.');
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
        await vaultSearch.upsertDocument(updated, { immediate: true });
        onUpdated(updated);
        setTagInput('');
        flash(`Added #${cleaned}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add tag.');
    }
  };

  const handleRemoveTag = async (tagToRemove: string) => {
    try {
      const updated = await updateConversationTags(
        conversation.id,
        conversation.tags.filter((t) => t !== tagToRemove),
        { isPro: entitlements.isPro },
      );
      if (updated) {
        await vaultSearch.upsertDocument(updated, { immediate: true });
        onUpdated(updated);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove tag.');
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
      {
        ...exportOptions,
        vaultName: obsidianVaultName,
        folderPrefix: obsidianFolderPrefix,
      },
    );
    if (exceedsUriLimit) {
      triggerFileDownload(markdown, filename, 'text/markdown;charset=utf-8');
      flash('Thread exceeded URI limit — downloaded Obsidian .md file');
      return;
    }
    window.open(uri, '_blank', 'noopener,noreferrer');
    flash('Sent to Obsidian');
  };

  const handleDirectObsidianFolderSync = async (forceRepick = false) => {
    if (!entitlements.canUseDirectFolderSync) {
      setProPreview({
        feature: 'Direct Local Obsidian Folder Sync (Pro)',
        description:
          'Write full-length Markdown notes directly into your local Obsidian vault folder with 1-click re-sync (no 14 KB obsidian:// URI limit).',
      });
      return;
    }
    if (selectedList.length === 0) return;
    setError(null);
    if (!isFileSystemAccessSupported()) {
      const md = exportToMarkdown(conversation, exportOptions);
      triggerFileDownload(
        md,
        slugifyFilename(conversation.title, 'md'),
        'text/markdown;charset=utf-8',
      );
      flash('Browser lacks Folder Picker API — downloaded .md fallback');
      return;
    }
    try {
      const dirHandle = await getOrPickSyncDirectory({ forceRepick });
      setLinkedDirName(dirHandle.name);
      const result = await writeConversationToDirectory(dirHandle, conversation, {
        ...exportOptions,
        folders,
      });
      flash(`Saved ${result.path} directly to "${dirHandle.name}"`);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      setError(err instanceof Error ? err.message : 'Local folder sync failed.');
    }
  };

  const handleDownloadDocx = async () => {
    if (!entitlements.canExportDocx) {
      setProPreview({
        feature: 'Word (.docx) Client-Side Export (Pro)',
        description:
          'Export formatted Microsoft Word (.docx) documents 100% locally in your browser with code blocks, headings, clickable source links, and secret redaction.',
      });
      return;
    }
    if (selectedList.length === 0) return;
    setError(null);
    try {
      const { blob, filename } = await buildConversationDocxBlob(
        conversation,
        exportOptions,
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      flash(`Exported ${filename}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Word .docx export failed.');
    }
  };

  const handlePushNotion = async () => {
    if (!entitlements.canPushToNotion) {
      setProPreview({
        feature: 'Notion Direct Push (Pro)',
        description:
          'Push selected conversation turns with syntax-highlighted code blocks, tags, and source links directly into your Notion database (supports >100 blocks).',
      });
      return;
    }
    if (selectedList.length === 0) return;
    setError(null);
    try {
      await requestOptionalHostPermission(NOTION_HOST_ORIGIN, 'Notion Direct Push');
      const cfg = await getNotionConfig();
      if (!cfg) {
        setError('Configure your Notion token & database ID in Settings first.');
        return;
      }
      const res = await pushConversationToNotion(selectedConversation, cfg, undefined, {
        redactSecrets: exportOptions.redactSecrets,
      });
      flash(`Pushed ${selectedList.length} turn(s) to Notion (${res.pageId.slice(0, 8)}…)`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Notion push failed.');
    }
  };

  const handleOpenPdf = async () => {
    if (selectedList.length === 0) return;
    if (pdfTheme !== 'minimal' && !entitlements.canUsePremiumPdfThemes) {
      setProPreview({
        feature: `PDF ${pdfTheme === 'academic' ? 'Academic' : 'Dark Dev'} Theme (Pro)`,
        description:
          'Free tier includes 2 watermarked Minimal Styled KaTeX PDFs per UTC day. Upgrade to Pro for Academic & Dark Dev themes, watermark removal, and unlimited PDFs.',
        allowMinimalPdfFallback: entitlements.canExportStyledPdf,
      });
      return;
    }
    if (!entitlements.canExportStyledPdf) {
      setProPreview({
        feature: 'Daily Free PDF Limit Reached (2 / 2)',
        description:
          'You have used your 2 free watermarked Minimal PDFs for today (resets at 00:00 UTC). Upgrade to Pro for unlimited Styled KaTeX PDFs and all themes.',
      });
      return;
    }
    try {
      if (!entitlements.isPro) {
        const quota = await consumeDailyPdfQuota();
        onQuotaUpdated?.();
        if (!quota.allowed) {
          setProPreview({
            feature: 'Daily Free PDF Limit Reached (2 / 2)',
            description:
              'You have used your 2 free watermarked Minimal PDFs for today (resets at 00:00 UTC). Upgrade to Pro for unlimited Styled KaTeX PDFs and all themes.',
          });
          return;
        }
      }
      await openPdfPrintTab({
        conversationId: conversation.id,
        selectedMessageIds: selectedList,
        theme: entitlements.canUsePremiumPdfThemes ? pdfTheme : 'minimal',
        pageSize: 'A4',
        includeToc: true,
        pageBreakPerPrompt: false,
        includeWatermark: entitlements.canRemoveWatermark
          ? exportOptions.includeWatermark
          : true,
        redactSecrets: exportOptions.redactSecrets,
        createdAt: new Date().toISOString(),
      });
      flash(
        entitlements.isPro
          ? 'Opened Print-to-PDF tab'
          : 'Opened Print-to-PDF tab (Minimal Free preview)',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open Print tab.');
    }
  };

  const handleDownloadAllZip = async () => {
    if (!entitlements.canUseCodeExtractorZip) {
      setProPreview({
        feature: 'Code & Artifact ZIP Extractor (Pro)',
        description:
          'Extract all multi-file code snippets with inferred filenames and a vaultai-manifest.json into a clean ZIP package.',
      });
      return;
    }
    if (artifacts.length === 0) return;
    try {
      const { blob, filename } = await buildArtifactsZipBlob(
        selectedConversation,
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
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to build ZIP bundle.');
    }
  };

  const safeSourceUrl = sanitizeHttpUrl(conversation.url);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="text-xs text-blue-400 hover:underline"
        >
          ← Back to vault
        </button>
        <div className="flex items-center gap-1.5">
          {safeSourceUrl !== '#' && (
            <a
              href={safeSourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded border border-slate-700 px-1.5 py-0.5 text-[10px] text-slate-300 hover:bg-slate-800"
              title="Open original conversation"
            >
              Source <ExternalLink className="h-2.5 w-2.5" />
            </a>
          )}
          {onDelete && (
            confirmDelete ? (
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDelete(false);
                    void onDelete(conversation.id);
                  }}
                  className="rounded border border-rose-500/50 bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-medium text-rose-200 hover:bg-rose-500/30"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="rounded border border-slate-700 px-1.5 py-0.5 text-[10px] text-slate-300 hover:bg-slate-800"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="rounded border border-slate-800 p-1 text-slate-400 hover:border-rose-500/40 hover:text-rose-400"
                title="Delete conversation"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            )
          )}
        </div>
      </div>

      <div>
        <div className="flex items-start justify-between gap-2">
          <h2 className="text-sm font-semibold leading-snug">{conversation.title}</h2>
          <button
            type="button"
            disabled={isAiBusy}
            onClick={() => void handleAutoTitleAndTag()}
            className="shrink-0 inline-flex items-center gap-1 rounded border border-blue-500/40 bg-blue-500/15 px-1.5 py-0.5 text-[10px] text-blue-200 hover:bg-blue-500/25 disabled:opacity-50"
            title={
              byokConfig
                ? `Auto-title & tag via ${byokConfig.provider.toUpperCase()} BYOK`
                : 'Configure BYOK key in Settings'
            }
          >
            <Sparkles className="h-2.5 w-2.5" />
            {isAiBusy ? 'Tagging…' : 'AI Tag'}
          </button>
        </div>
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

      {proPreview && (
        <div className="rounded-lg border border-blue-500/40 bg-blue-950/30 p-3 space-y-2 text-xs">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-1.5 font-semibold text-blue-200">
              <Sparkles className="h-3.5 w-3.5 text-blue-400 shrink-0" />
              <span>{proPreview.feature}</span>
            </div>
            <button
              type="button"
              onClick={() => setProPreview(null)}
              className="rounded p-0.5 text-slate-400 hover:text-white"
              aria-label="Close upgrade preview"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="text-[11px] leading-relaxed text-slate-300">
            {proPreview.description}
          </p>
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {proPreview.allowMinimalPdfFallback && (
              <button
                type="button"
                onClick={() => {
                  setPdfTheme('minimal');
                  setProPreview(null);
                }}
                className="rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-100 hover:bg-slate-700"
              >
                Use Free Minimal
              </button>
            )}
            <a
              href={DODO_CONFIG.checkoutLifetime}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-blue-500"
            >
              Launch-Week Lifetime ($39) <ExternalLink className="h-3 w-3" />
            </a>
            <a
              href={DODO_CONFIG.checkoutAnnual}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-700"
            >
              $19/yr <ExternalLink className="h-2.5 w-2.5" />
            </a>
            <a
              href={DODO_CONFIG.checkoutMonthly}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-700"
            >
              $9/mo <ExternalLink className="h-2.5 w-2.5" />
            </a>
            <button
              type="button"
              onClick={() => {
                setProPreview(null);
                onOpenUpgrade();
              }}
              className="rounded-md border border-blue-500/40 bg-blue-500/10 px-2.5 py-1 text-[11px] font-medium text-blue-200 hover:bg-blue-500/20"
            >
              Paste License Key
            </button>
          </div>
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
                        onClick={() => void handleCopyText(art.code, `Copied ${art.filename}`)}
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
              <div className="flex flex-wrap gap-1.5 pt-1">
                <a
                  href={DODO_CONFIG.checkoutLifetime}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 inline-flex items-center justify-center gap-1 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500"
                >
                  Lifetime Pro ($39) <ExternalLink className="h-3 w-3" />
                </a>
                <a
                  href={DODO_CONFIG.checkoutAnnual}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] text-slate-200 hover:bg-slate-800"
                >
                  $19/yr
                </a>
                <a
                  href={DODO_CONFIG.checkoutMonthly}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] text-slate-200 hover:bg-slate-800"
                >
                  $9/mo
                </a>
                <button
                  type="button"
                  onClick={onOpenUpgrade}
                  className="rounded-md border border-blue-500/40 bg-blue-500/10 px-3 py-1.5 text-xs font-medium text-blue-200 hover:bg-blue-500/20"
                >
                  Paste License Key
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleCopyText(handoffMarkdown, 'Copied CONTEXT.md')}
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
              <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-slate-800 bg-slate-900/80 p-2.5 font-mono text-[11px] leading-relaxed text-slate-200">
                {handoffMarkdown}
              </pre>
            </>
          )}
        </div>
      )}

      {activeTab === 'turns' && (
        <>
          <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2 space-y-1.5">
            <button
              type="button"
              onClick={() => setShowMetaSection((v) => !v)}
              className="flex w-full items-center justify-between text-[11px] font-medium text-slate-300 hover:text-white"
            >
              <span className="inline-flex items-center gap-1.5 truncate">
                <FolderIcon className="h-3 w-3 text-slate-400 shrink-0" />
                <span>
                  {folders.find((f) => f.id === conversation.folderId)?.name ?? 'Unfiled'}
                </span>
                {conversation.tags.length > 0 && (
                  <span className="text-blue-400 truncate">
                    · {conversation.tags.slice(0, 3).map((t) => `#${t}`).join(' ')}
                  </span>
                )}
              </span>
              {showMetaSection ? (
                <ChevronUp className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              )}
            </button>

            {showMetaSection && (
              <div className="space-y-2 pt-1 border-t border-slate-800">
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
            )}
          </div>

          <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-2 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
              <div className="flex flex-wrap items-center gap-1">
                <span className="text-slate-400 mr-0.5">Select:</span>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedIds(new Set(conversation.messages.map((m) => m.id)))
                  }
                  className="rounded border border-slate-700 px-1.5 py-0.5 text-slate-200 hover:bg-slate-800"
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
                  className="rounded border border-slate-700 px-1.5 py-0.5 text-slate-200 hover:bg-slate-800"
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
                  className="rounded border border-slate-700 px-1.5 py-0.5 text-slate-200 hover:bg-slate-800"
                >
                  With Code
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="rounded border border-slate-700 px-1.5 py-0.5 text-slate-400 hover:bg-slate-800"
                >
                  None
                </button>
              </div>
              <button
                type="button"
                onClick={() => setShowExportOptions((v) => !v)}
                className="inline-flex items-center gap-0.5 text-[10px] text-slate-400 hover:text-slate-200"
              >
                Options {showExportOptions ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
              </button>
            </div>

            {showExportOptions && (
              <div className="space-y-1 border-t border-slate-800 pt-1.5">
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
                        setProPreview({
                          feature: 'Watermark Removal (Pro)',
                          description:
                            'Remove the "Exported with VaultAI" footer from Markdown, Plain Text, Word (.docx), Rich HTML, and Styled KaTeX PDFs with VaultAI Pro.',
                        });
                        return;
                      }
                      setRemoveWatermark(e.target.checked);
                    }}
                    className="rounded border-slate-700 bg-slate-950 text-blue-500"
                  />
                  Remove footer watermark {!entitlements.canRemoveWatermark && '(Pro)'}
                </label>
                {linkedDirName && (
                  <div className="flex items-center justify-between text-[10px] text-slate-400 pt-0.5">
                    <span>Linked folder: <strong className="text-slate-200">{linkedDirName}</strong></span>
                    <button
                      type="button"
                      onClick={() => {
                        void clearPersistedSyncDirectory().then(() => setLinkedDirName(null));
                      }}
                      className="text-blue-400 hover:underline"
                    >
                      Unlink
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-4 gap-1">
              <button
                type="button"
                disabled={selectedList.length === 0}
                onClick={handleDownloadMd}
                className="inline-flex items-center justify-center gap-1 rounded-md bg-blue-600 px-1.5 py-1.5 text-[11px] font-medium text-white hover:bg-blue-500 disabled:opacity-40"
              >
                <FileCode className="h-3 w-3" /> .md
              </button>
              <button
                type="button"
                disabled={selectedList.length === 0}
                onClick={() => void handleDownloadDocx()}
                className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-1.5 py-1.5 text-[11px] font-medium text-slate-100 hover:bg-slate-700 disabled:opacity-40"
                title="Export formatted Word (.docx) locally"
              >
                {!entitlements.canExportDocx && <Lock className="h-2.5 w-2.5 text-slate-400" />}
                .docx
              </button>
              <button
                type="button"
                disabled={selectedList.length === 0}
                onClick={handleDownloadTxt}
                className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-1.5 py-1.5 text-[11px] font-medium text-slate-100 hover:bg-slate-700 disabled:opacity-40"
              >
                <FileText className="h-3 w-3" /> .txt
              </button>
              <button
                type="button"
                disabled={selectedList.length === 0}
                onClick={handleDownloadJson}
                className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-1.5 py-1.5 text-[11px] font-medium text-slate-100 hover:bg-slate-700 disabled:opacity-40"
              >
                <FileJson className="h-3 w-3" /> .json
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                disabled={selectedList.length === 0}
                onClick={handleOpenObsidian}
                className="inline-flex items-center justify-center gap-1 rounded-md border border-purple-500/40 bg-purple-500/15 px-2 py-1 text-[11px] font-medium text-purple-200 hover:bg-purple-500/25 disabled:opacity-40"
                title="Open note via obsidian:// URI"
              >
                <BookOpen className="h-3 w-3" /> Obsidian
              </button>
              <button
                type="button"
                disabled={selectedList.length === 0}
                onClick={() => void handleDirectObsidianFolderSync(false)}
                className="inline-flex items-center justify-center gap-1 rounded-md border border-purple-500/30 bg-slate-800 px-2 py-1 text-[11px] font-medium text-slate-100 hover:bg-slate-700 disabled:opacity-40"
                title={linkedDirName ? `1-click save to "${linkedDirName}"` : 'Write full .md directly to a local Obsidian vault folder'}
              >
                {entitlements.canUseDirectFolderSync ? (
                  <FolderSync className="h-3 w-3 text-purple-300" />
                ) : (
                  <Lock className="h-3 w-3 text-slate-400" />
                )}
                Folder {!entitlements.canUseDirectFolderSync && '(Pro)'}
              </button>
              <button
                type="button"
                disabled={selectedList.length === 0}
                onClick={() => void handlePushNotion()}
                className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] font-medium text-slate-100 hover:bg-slate-700 disabled:opacity-40"
              >
                {entitlements.canPushToNotion ? (
                  <Database className="h-3 w-3" />
                ) : (
                  <Lock className="h-3 w-3 text-slate-400" />
                )}
                Notion {!entitlements.canPushToNotion && '(Pro)'}
              </button>
            </div>

            <div className="space-y-1">
              <div className="flex items-center gap-1.5">
                <select
                  value={pdfTheme}
                  onChange={(e) => {
                    const nextTheme = e.target.value as PdfTheme;
                    setPdfTheme(nextTheme);
                    if (nextTheme !== 'minimal' && !entitlements.canUsePremiumPdfThemes) {
                      setProPreview({
                        feature: `PDF ${nextTheme === 'academic' ? 'Academic' : 'Dark Dev'} Theme (Pro)`,
                        description:
                          'Free tier includes 2 watermarked Minimal Styled KaTeX PDFs per UTC day. Upgrade to Pro for Academic & Dark Dev themes and watermark removal.',
                        allowMinimalPdfFallback: entitlements.canExportStyledPdf,
                      });
                    }
                  }}
                  className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-slate-200"
                >
                  <option value="minimal">PDF: Minimal</option>
                  <option value="academic">
                    PDF: Academic {!entitlements.canUsePremiumPdfThemes ? '(Pro)' : ''}
                  </option>
                  <option value="dark-dev">
                    PDF: Dark Dev {!entitlements.canUsePremiumPdfThemes ? '(Pro)' : ''}
                  </option>
                </select>
                <button
                  type="button"
                  disabled={selectedList.length === 0}
                  onClick={() => void handleOpenPdf()}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-md border border-blue-500/40 bg-blue-500/15 px-2 py-1 text-[11px] font-medium text-blue-200 hover:bg-blue-500/25 disabled:opacity-40"
                >
                  {entitlements.canExportStyledPdf ? (
                    <Printer className="h-3.5 w-3.5" />
                  ) : (
                    <Lock className="h-3.5 w-3.5" />
                  )}
                  Styled PDF
                  {!entitlements.isPro && !entitlements.canExportStyledPdf && ' (Limit)'}
                </button>
              </div>
              {!entitlements.isPro && (
                <p className="text-[10px] text-slate-400">
                  Free PDF taste-test:{' '}
                  <span className="font-medium text-slate-200">
                    {dailyPdfRemaining ?? entitlements.dailyPdfLimit} / {entitlements.dailyPdfLimit}
                  </span>{' '}
                  watermarked Minimal PDFs left today (resets UTC midnight).
                </p>
              )}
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
                  )
                    .then(() => flash('Copied Markdown'))
                    .catch((err) =>
                      setError(err instanceof Error ? err.message : 'Clipboard write failed.'),
                    );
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
                  )
                    .then(() => flash('Copied Rich HTML'))
                    .catch((err) =>
                      setError(err instanceof Error ? err.message : 'Clipboard write failed.'),
                    );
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
                  <pre className="whitespace-pre-wrap break-words font-sans text-xs leading-relaxed text-slate-200">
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
