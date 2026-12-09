import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  BookMarked,
  Code2,
  Crosshair,
  Download,
  ExternalLink,
  FileJson,
  FolderPlus,
  FolderSync,
  GitCompare,
  Lock,
  Pin,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  BYOK_STORAGE_KEY,
  MAX_SEMANTIC_CANDIDATES,
  getByokConfig,
  semanticSearchConversations,
  type ByokConfig,
} from '@/core/ai/byok';
import {
  buildBulkVaultZip,
  exportVaultMcpSnapshot,
} from '@/core/exporters/bulk-export';
import { triggerFileDownload } from '@/core/exporters/formats';
import {
  clearPersistedSyncDirectory,
  getOrPickSyncDirectory,
  getPersistedSyncDirectory,
  isFileSystemAccessSupported,
  syncVaultToDirectory,
} from '@/core/exporters/obsidian-fs';
import {
  DEFAULT_LICENSE_STATE,
  DODO_CONFIG,
  getCachedLicenseState,
} from '@/core/licensing/dodo';
import { getEntitlements } from '@/core/licensing/entitlements';
import {
  DAILY_FREE_PDF_LIMIT,
  DAILY_PDF_QUOTA_KEY,
  getRemainingDailyPdfQuota,
} from '@/core/licensing/usage-quota';
import { LicenseStateSchema } from '@/core/schema/conversation';
import type {
  AckResponse,
  ActiveTabStatusResponse,
  CaptureActiveTabResponse,
  ErrorResponse,
  VaultMessage,
} from '@/core/messaging/protocol';
import type {
  Conversation,
  Folder,
  LicenseState,
  PlatformId,
} from '@/core/schema/conversation';
import {
  getByokHostOrigin,
  requestOptionalHostPermission,
} from '@/core/security/permissions';
import { vaultSearch } from '@/core/search/indexer';
import {
  createFolder,
  db,
  deleteConversation,
  deleteFolder,
  listAllTags,
  listConversations,
  listFolders,
  toggleConversationPin,
} from '@/core/storage/db';
import { seedSampleVault } from '@/core/storage/sample-vault';
import {
  DEFAULT_SETTINGS,
  SETTINGS_KEY,
  getSettings,
  hasPendingSettingsWrites,
  updateSettings,
  type VaultSettings,
} from '@/core/storage/settings';
import { ComparePanel } from './components/ComparePanel';
import { ConversationDetail } from './components/ConversationDetail';
import { PromptsPanel } from './components/PromptsPanel';
import { SettingsModal } from './components/SettingsModal';

type ActiveView = 'list' | 'settings' | 'prompts' | 'compare';

const QUICK_OPEN_PLATFORMS: Array<{ label: string; url: string }> = [
  { label: 'ChatGPT', url: 'https://chatgpt.com' },
  { label: 'Claude', url: 'https://claude.ai' },
  { label: 'Gemini', url: 'https://gemini.google.com' },
  { label: 'DeepSeek', url: 'https://chat.deepseek.com' },
  { label: 'Perplexity', url: 'https://www.perplexity.ai' },
  { label: 'Grok', url: 'https://grok.com' },
  { label: 'NotebookLM', url: 'https://notebooklm.google.com' },
];

const PLATFORM_BADGES: Record<string, string> = {
  chatgpt: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  claude: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  gemini: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  deepseek: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  perplexity: 'bg-teal-500/15 text-teal-300 border-teal-500/30',
  grok: 'bg-zinc-500/15 text-zinc-300 border-zinc-500/30',
  notebooklm: 'bg-purple-500/15 text-purple-300 border-purple-500/30',
};

const LIST_VIRTUAL_THRESHOLD = 40;
const DEFAULT_LIST_ITEM_STRIDE_PX = 71;
const LIST_OVERSCAN = 8;

export function App() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [allConversations, setAllConversations] = useState<Conversation[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [allTags, setAllTags] = useState<string[]>([]);
  const [selected, setSelected] = useState<Conversation | null>(null);
  const [activeView, setActiveView] = useState<ActiveView>('list');
  const [license, setLicense] = useState<LicenseState>(DEFAULT_LICENSE_STATE);
  const [tabStatus, setTabStatus] = useState<ActiveTabStatusResponse | null>(null);
  const [settings, setSettings] = useState<VaultSettings>(DEFAULT_SETTINGS);

  const [query, setQuery] = useState('');
  const [platformFilter, setPlatformFilter] = useState<PlatformId | ''>('');
  const [folderFilter, setFolderFilter] = useState<string>('ALL');
  const [tagFilter, setTagFilter] = useState<string>('');
  const [hasCodeOnly, setHasCodeOnly] = useState(false);
  const [starredOnly, setStarredOnly] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [showFolderForm, setShowFolderForm] = useState(false);

  const [isCapturing, setIsCapturing] = useState(false);
  const [potentiallyTruncated, setPotentiallyTruncated] = useState(false);
  const [capturedPartial, setCapturedPartial] = useState(false);
  const [dailyPdfRemaining, setDailyPdfRemaining] = useState(DAILY_FREE_PDF_LIMIT);
  const [showBulkExport, setShowBulkExport] = useState(false);
  const [bulkScope, setBulkScope] = useState<'all' | 'filtered'>('all');
  const [bulkRedactSecrets, setBulkRedactSecrets] = useState(true);
  const [bulkUpgradeFeature, setBulkUpgradeFeature] = useState<string | null>(null);
  const [linkedSyncDirName, setLinkedSyncDirName] = useState<string | null>(null);
  const [isBulkBusy, setIsBulkBusy] = useState(false);
  const [byokConfig, setByokConfig] = useState<ByokConfig | null>(null);
  const [isSemanticBusy, setIsSemanticBusy] = useState(false);
  const [semanticActive, setSemanticActive] = useState(false);
  const [semanticScores, setSemanticScores] = useState<Record<string, number>>({});
  const [semanticTruncated, setSemanticTruncated] = useState<{
    scanned: number;
    total: number;
  } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletedUndo, setDeletedUndo] = useState<Conversation | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mainScrollRef = useRef<HTMLElement | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);
  const [listScrollTop, setListScrollTop] = useState(0);
  const [listViewportHeight, setListViewportHeight] = useState(640);
  const [listItemStridePx, setListItemStridePx] = useState(DEFAULT_LIST_ITEM_STRIDE_PX);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const entitlements = useMemo(
    () => getEntitlements(license, Date.now(), dailyPdfRemaining),
    [license, dailyPdfRemaining],
  );

  const refreshPdfQuota = useCallback(async () => {
    setDailyPdfRemaining(await getRemainingDailyPdfQuota());
  }, []);

  const refreshMeta = useCallback(async () => {
    const [folderList, tagList, allList] = await Promise.all([
      listFolders(),
      listAllTags(),
      listConversations(),
    ]);
    setFolders(folderList);
    setAllTags(tagList);
    setAllConversations(allList);
  }, []);

  const searchSeqRef = useRef(0);

  const refreshVault = useCallback(async () => {
    const seq = ++searchSeqRef.current;
    setIsSemanticBusy(false);
    setSemanticActive(false);
    setSemanticScores({});
    setSemanticTruncated(null);
    const effectiveQuery = starredOnly
      ? `${query} has:bookmark`.trim()
      : query;
    const items = await vaultSearch.search(effectiveQuery, {
      platform: platformFilter || undefined,
      folderId:
        folderFilter === 'ALL'
          ? undefined
          : folderFilter === 'UNFILED'
            ? null
            : folderFilter,
      tag: tagFilter || undefined,
      hasCodeOnly: hasCodeOnly || undefined,
    });
    if (seq !== searchSeqRef.current) return;
    setConversations(items);
  }, [query, platformFilter, folderFilter, tagFilter, hasCodeOnly, starredOnly]);

  const handleSemanticSearch = async () => {
    const trimmed = query.trim();
    if (!trimmed) return;
    if (!byokConfig) {
      setErrorMessage(
        'Add your Gemini or OpenAI BYOK API key in Settings to use AI Semantic search.',
      );
      return;
    }
    const seq = ++searchSeqRef.current;
    setIsSemanticBusy(true);
    setSemanticTruncated(null);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await requestOptionalHostPermission(
        getByokHostOrigin(byokConfig.provider),
        `${byokConfig.provider === 'gemini' ? 'Gemini' : 'OpenAI'} BYOK semantic search`,
      );
      const candidatePool = await vaultSearch.search(
        starredOnly ? 'has:bookmark' : '',
        {
          platform: platformFilter || undefined,
          folderId:
            folderFilter === 'ALL'
              ? undefined
              : folderFilter === 'UNFILED'
                ? null
                : folderFilter,
          tag: tagFilter || undefined,
          hasCodeOnly: hasCodeOnly || undefined,
        },
      );
      let truncatedInfo: { scanned: number; total: number } | null = null;
      const ranked = await semanticSearchConversations(trimmed, candidatePool, byokConfig, {
        onTruncated: (info) => {
          truncatedInfo = info;
        },
      });
      if (seq !== searchSeqRef.current) return;
      const nextScores: Record<string, number> = {};
      for (const hit of ranked) {
        nextScores[hit.conversation.id] = hit.score;
      }
      setSemanticScores(nextScores);
      setSemanticActive(true);
      setSemanticTruncated(
        truncatedInfo ??
          (candidatePool.length > MAX_SEMANTIC_CANDIDATES
            ? { scanned: MAX_SEMANTIC_CANDIDATES, total: candidatePool.length }
            : null),
      );
      setConversations(ranked.map((r) => r.conversation));
      setStatusMessage(
        `AI Semantic search (${byokConfig.provider.toUpperCase()}) matched ${ranked.length} thread${ranked.length === 1 ? '' : 's'}.`,
      );
    } catch (err) {
      if (seq === searchSeqRef.current) {
        setErrorMessage(
          err instanceof Error ? err.message : 'AI Semantic search failed.',
        );
      }
    } finally {
      if (seq === searchSeqRef.current) {
        setIsSemanticBusy(false);
      }
    }
  };

  const refreshVaultRef = useRef(refreshVault);
  refreshVaultRef.current = refreshVault;
  const refreshMetaRef = useRef(refreshMeta);
  refreshMetaRef.current = refreshMeta;
  const selectedIdRef = useRef<string | null>(null);
  selectedIdRef.current = selected?.id ?? null;
  const settingsSyncSeqRef = useRef(0);

  const refreshTabStatus = useCallback(async () => {
    try {
      const response = (await chrome.runtime.sendMessage({
        type: 'GET_ACTIVE_TAB_STATUS',
      } satisfies VaultMessage)) as ActiveTabStatusResponse | ErrorResponse;
      if (response?.ok) {
        setTabStatus(response);
      }
    } catch {
      setTabStatus(null);
    }
  }, []);

  useEffect(() => {
    void refreshVault();
  }, [refreshVault]);

  useEffect(() => {
    void refreshMeta();
    void refreshTabStatus();
    void refreshPdfQuota();
    const initSettingsSeq = settingsSyncSeqRef.current;
    void getSettings().then((loaded) => {
      if (initSettingsSeq === settingsSyncSeqRef.current && !hasPendingSettingsWrites()) {
        setSettings(loaded);
      }
    });
    void getCachedLicenseState().then(setLicense);
    void getByokConfig().then(setByokConfig);
    if (isFileSystemAccessSupported()) {
      void getPersistedSyncDirectory({ promptIfNeeded: false }).then((h) => {
        if (h) setLinkedSyncDirName(h.name);
      });
    }

    const handleTabActivated = () => {
      setErrorMessage(null);
      setStatusMessage(null);
      void refreshTabStatus();
    };

    const handleTabUpdated = (
      _tabId: number,
      changeInfo: chrome.tabs.TabChangeInfo,
      tab?: chrome.tabs.Tab,
    ) => {
      if (tab && !tab.active) return;
      if (changeInfo.status === 'complete' || changeInfo.url) {
        setErrorMessage(null);
        setStatusMessage(null);
        void refreshTabStatus();
      }
    };

    const handleRuntimeMessage = (
      msg: unknown,
      sender: chrome.runtime.MessageSender,
    ) => {
      if (!sender?.id || sender.id !== chrome.runtime.id) {
        return;
      }
      if (
        typeof msg === 'object' &&
        msg !== null &&
        'type' in msg &&
        msg.type === 'VAULT_CAPTURE_ERROR'
      ) {
        const errPayload = msg as { error?: unknown };
        setErrorMessage(
          typeof errPayload.error === 'string' && errPayload.error
            ? errPayload.error
            : 'Capture failed.',
        );
        setStatusMessage(null);
        return;
      }
      if (
        typeof msg === 'object' &&
        msg !== null &&
        'type' in msg &&
        msg.type === 'VAULT_CONVERSATION_SAVED'
      ) {
        const payload = msg as unknown as {
          conversation?: Conversation;
          isNew?: boolean;
          isPartial?: boolean;
        };
        const conv = payload.conversation;
        if (
          !conv ||
          typeof conv.id !== 'string' ||
          typeof conv.title !== 'string' ||
          !Array.isArray(conv.messages)
        ) {
          return;
        }
        void Promise.all([refreshVaultRef.current(), refreshMetaRef.current()]);
        if (selectedIdRef.current === conv.id) {
          setSelected(conv);
        }
        setCapturedPartial(Boolean(payload.isPartial));
        setStatusMessage(
          payload.isNew
            ? `Captured "${conv.title}" (${conv.messages.length} turns).`
            : `Updated "${conv.title}" (${conv.messages.length} turns).`,
        );
        setErrorMessage(null);
      }
    };

    const handleStorageChanged = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string,
    ) => {
      if (areaName !== 'local') return;
      if (changes.vaultai_license_state_v1) {
        const parsed = LicenseStateSchema.safeParse(changes.vaultai_license_state_v1.newValue);
        setLicense(parsed.success ? parsed.data : DEFAULT_LICENSE_STATE);
      }
      if (changes[SETTINGS_KEY]) {
        if (hasPendingSettingsWrites()) return;
        const syncSeq = ++settingsSyncSeqRef.current;
        void getSettings().then((latest) => {
          if (syncSeq !== settingsSyncSeqRef.current || hasPendingSettingsWrites()) return;
          setSettings(latest);
        });
      }
      if (changes[DAILY_PDF_QUOTA_KEY]) {
        void refreshPdfQuota();
      }
      if (changes[BYOK_STORAGE_KEY]) {
        void getByokConfig().then(setByokConfig);
      }
    };

    if (chrome.tabs?.onActivated) {
      chrome.tabs.onActivated.addListener(handleTabActivated);
    }
    if (chrome.tabs?.onUpdated) {
      chrome.tabs.onUpdated.addListener(handleTabUpdated);
    }
    if (chrome.runtime?.onMessage) {
      chrome.runtime.onMessage.addListener(handleRuntimeMessage);
    }
    if (chrome.storage?.onChanged) {
      chrome.storage.onChanged.addListener(handleStorageChanged);
    }

    return () => {
      if (undoTimerRef.current) {
        clearTimeout(undoTimerRef.current);
        undoTimerRef.current = null;
      }
      if (chrome.tabs?.onActivated) {
        chrome.tabs.onActivated.removeListener(handleTabActivated);
      }
      if (chrome.tabs?.onUpdated) {
        chrome.tabs.onUpdated.removeListener(handleTabUpdated);
      }
      if (chrome.runtime?.onMessage) {
        chrome.runtime.onMessage.removeListener(handleRuntimeMessage);
      }
      if (chrome.storage?.onChanged) {
        chrome.storage.onChanged.removeListener(handleStorageChanged);
      }
    };
  }, [refreshMeta, refreshPdfQuota, refreshTabStatus]);

  const openSubView = (view: ActiveView) => {
    setSelected(null);
    setActiveView((prev) => (prev === view ? 'list' : view));
  };

  const handleCapture = async (fullScroll: boolean = false) => {
    setIsCapturing(true);
    setErrorMessage(null);
    setStatusMessage(null);
    setPotentiallyTruncated(false);
    setCapturedPartial(false);

    try {
      const res = (await chrome.runtime.sendMessage({
        type: fullScroll ? 'CAPTURE_CONVERSATION_FULL_SCROLL' : 'CAPTURE_ACTIVE_TAB',
      } satisfies VaultMessage)) as CaptureActiveTabResponse | ErrorResponse;

      if (!res?.ok) {
        setErrorMessage(res?.error ?? 'Capture failed.');
        return;
      }

      await Promise.all([refreshVault(), refreshMeta()]);
      setActiveView('list');
      setSelected(res.conversation);
      setPotentiallyTruncated(Boolean(res.potentiallyTruncated));
      setCapturedPartial(Boolean(res.isPartial));
      setStatusMessage(
        res.isNew
          ? `Captured "${res.conversation.title}" (${res.conversation.messages.length} turns).`
          : `Updated "${res.conversation.title}" (${res.conversation.messages.length} turns).`,
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Capture failed.');
    } finally {
      setIsCapturing(false);
    }
  };

  const handleSeedSampleVault = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const seeded = await seedSampleVault();
      await Promise.all([refreshVault(), refreshMeta()]);
      setStatusMessage(
        `Loaded ${seeded.length} sample threads. Try KaTeX PDF, Secret Redactor, or Search!`,
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to load sample threads.');
    }
  };

  const fullVaultList = allConversations.length > 0 ? allConversations : conversations;
  const hasActiveFilterSubset = allConversations.length > conversations.length;
  const effectiveBulkScope: 'all' | 'filtered' = hasActiveFilterSubset ? bulkScope : 'all';
  const bulkTargetConversations =
    effectiveBulkScope === 'filtered' ? conversations : fullVaultList;

  const handleBulkObsidianZip = async (scopeOverride?: 'all' | 'filtered') => {
    if (!entitlements.canUseBulkExport) {
      setBulkUpgradeFeature('Bulk Obsidian Vault ZIP Export (Pro)');
      return;
    }
    const targetScope = scopeOverride ?? effectiveBulkScope;
    const sourceList = targetScope === 'filtered' ? conversations : fullVaultList;
    setBulkUpgradeFeature(null);
    setIsBulkBusy(true);
    setErrorMessage(null);
    try {
      const { blob, filename, fileCount } = await buildBulkVaultZip(sourceList, {
        mode: 'obsidian',
        folders,
        includeFrontmatter: settings.defaultIncludeFrontmatter,
        includeWatermark: !entitlements.canRemoveWatermark,
        redactSecrets: bulkRedactSecrets,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStatusMessage(`Exported ${fileCount} files into ${filename}.`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Bulk ZIP export failed.');
    } finally {
      setIsBulkBusy(false);
    }
  };

  const handleBulkDirectFolderSync = async (
    forceRepick = false,
    scopeOverride?: 'all' | 'filtered',
  ) => {
    if (!entitlements.canUseDirectFolderSync) {
      setBulkUpgradeFeature('Direct Local Obsidian Folder Sync (Pro)');
      return;
    }
    const targetScope = scopeOverride ?? effectiveBulkScope;
    const sourceList = targetScope === 'filtered' ? conversations : fullVaultList;
    setBulkUpgradeFeature(null);
    setIsBulkBusy(true);
    setErrorMessage(null);
    try {
      if (!isFileSystemAccessSupported()) {
        await handleBulkObsidianZip(targetScope);
        setStatusMessage('Folder Picker unavailable — downloaded Obsidian Vault .zip fallback.');
        return;
      }
      const dirHandle = await getOrPickSyncDirectory({ forceRepick });
      setLinkedSyncDirName(dirHandle.name);
      const res = await syncVaultToDirectory(dirHandle, sourceList, {
        mode: 'obsidian',
        folders,
        includeFrontmatter: settings.defaultIncludeFrontmatter,
        includeWatermark: !entitlements.canRemoveWatermark,
        redactSecrets: bulkRedactSecrets,
      });
      setStatusMessage(`Synced ${res.count} files directly to "${dirHandle.name}".`);
    } catch (err) {
      if (!(err instanceof Error && err.name === 'AbortError')) {
        setErrorMessage(err instanceof Error ? err.message : 'Local folder sync failed.');
      }
    } finally {
      setIsBulkBusy(false);
    }
  };

  const handleBulkMcpSnapshot = (scopeOverride?: 'all' | 'filtered') => {
    setBulkUpgradeFeature(null);
    setErrorMessage(null);
    try {
      const targetScope = scopeOverride ?? effectiveBulkScope;
      const sourceList = targetScope === 'filtered' ? conversations : fullVaultList;
      const maxConvs = entitlements.maxMcpSnapshotConversations;
      const snapshotJson = exportVaultMcpSnapshot(sourceList, {
        redactSecrets: bulkRedactSecrets,
        maxConversations: Number.isFinite(maxConvs) ? maxConvs : undefined,
      });
      triggerFileDownload(
        snapshotJson,
        'vaultai-mcp-export.json',
        'application/json;charset=utf-8',
      );
      const exportedCount = Number.isFinite(maxConvs)
        ? Math.min(sourceList.length, maxConvs)
        : sourceList.length;
      const capHint =
        Number.isFinite(maxConvs) && sourceList.length > maxConvs
          ? ` (Free cap: ${maxConvs}/${sourceList.length} — upgrade to Pro for Full-Vault MCP Sync)`
          : '';
      setStatusMessage(
        `Exported ${exportedCount} thread${exportedCount === 1 ? '' : 's'} to vaultai-mcp-export.json${capHint}.`,
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'MCP snapshot export failed.');
    }
  };

  const handleManualPick = async () => {
    setErrorMessage(null);
    try {
      const res = (await chrome.runtime.sendMessage({
        type: 'START_MANUAL_PICKER',
      } satisfies VaultMessage)) as AckResponse | ErrorResponse;
      if (!res?.ok) {
        setErrorMessage(res?.error ?? 'Could not start manual picker.');
      } else {
        setStatusMessage('Manual picker active — click a chat container on the page.');
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not start manual picker.',
      );
    }
  };

  const handleCreateFolder = async () => {
    if (!newFolderName.trim()) return;
    setErrorMessage(null);
    try {
      await createFolder(newFolderName.trim(), null, undefined, {
        isPro: entitlements.isPro,
      });
      setNewFolderName('');
      setShowFolderForm(false);
      await refreshMeta();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not create folder.');
    }
  };

  const handleDeleteFolder = async (folderId: string) => {
    setErrorMessage(null);
    try {
      await deleteFolder(folderId);
      if (folderFilter === folderId) setFolderFilter('ALL');
      await Promise.all([refreshMeta(), refreshVault()]);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not delete folder.',
      );
    }
  };

  const handleToggleAutoIndex = async () => {
    try {
      const updated = await updateSettings({
        autoIndexEnabled: !settings.autoIndexEnabled,
      });
      settingsSyncSeqRef.current += 1;
      setSettings(updated);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not update auto-index setting.',
      );
    }
  };

  const handlePin = async (id: string) => {
    try {
      await toggleConversationPin(id);
      await refreshVault();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not update conversation pin.',
      );
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const target =
        allConversations.find((c) => c.id === id) ??
        conversations.find((c) => c.id === id) ??
        (selected?.id === id ? selected : null);
      await deleteConversation(id);
      setConfirmDeleteId(null);
      if (selected?.id === id) setSelected(null);
      setConversations((prev) => prev.filter((c) => c.id !== id));
      setAllConversations((prev) => prev.filter((c) => c.id !== id));
      if (target) {
        if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
        setDeletedUndo(target);
        undoTimerRef.current = setTimeout(() => {
          setDeletedUndo(null);
          undoTimerRef.current = null;
        }, 8000);
      }
      await vaultSearch.removeDocument(id);
      await Promise.all([refreshVault(), refreshMeta()]);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not delete conversation.',
      );
    }
  };

  const handleUndoDelete = async () => {
    const target = deletedUndo;
    if (!target) return;
    if (undoTimerRef.current) {
      clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    setDeletedUndo(null);
    try {
      await db.conversations.put(target);
      await vaultSearch.upsertDocument(target, { immediate: true });
      await Promise.all([refreshVault(), refreshMeta()]);
      setStatusMessage(`Restored "${target.title}".`);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not restore conversation.',
      );
    }
  };

  const isVirtualized = conversations.length > LIST_VIRTUAL_THRESHOLD;
  const effectiveViewportHeight = listViewportHeight > 0 ? listViewportHeight : 640;
  const virtualStart = isVirtualized
    ? Math.max(0, Math.floor(listScrollTop / listItemStridePx) - LIST_OVERSCAN)
    : 0;
  const virtualVisibleCount = isVirtualized
    ? Math.ceil(effectiveViewportHeight / listItemStridePx) + LIST_OVERSCAN * 2
    : conversations.length;
  const virtualEnd = isVirtualized
    ? Math.min(conversations.length, virtualStart + virtualVisibleCount)
    : conversations.length;
  const visibleConversations = isVirtualized
    ? conversations.slice(virtualStart, virtualEnd)
    : conversations;
  const virtualPadTop = isVirtualized ? virtualStart * listItemStridePx : 0;
  const virtualPadBottom = isVirtualized
    ? Math.max(0, (conversations.length - virtualEnd) * listItemStridePx)
    : 0;

  useEffect(() => {
    const el = mainScrollRef.current;
    if (!el) return;
    const syncHeight = () => {
      if (el.clientHeight > 0) {
        setListViewportHeight(el.clientHeight);
      }
    };
    syncHeight();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(syncHeight);
    ro.observe(el);
    return () => ro.disconnect();
  }, [activeView, selected]);

  useEffect(() => {
    if (!isVirtualized || activeView !== 'list' || selected) return;
    const ul = listRef.current;
    if (!ul || ul.children.length < 2) return;
    const first = ul.children[0] as HTMLElement | undefined;
    const second = ul.children[1] as HTMLElement | undefined;
    if (!first || !second) return;
    const measuredStride = second.offsetTop - first.offsetTop;
    if (measuredStride >= 40 && Math.abs(measuredStride - listItemStridePx) >= 1) {
      setListItemStridePx(measuredStride);
    }
  }, [isVirtualized, activeView, selected, visibleConversations.length, listItemStridePx]);

  const selectedId = selected?.id ?? null;

  useEffect(() => {
    setListScrollTop(0);
    if (mainScrollRef.current) {
      mainScrollRef.current.scrollTop = 0;
    }
  }, [query, platformFilter, folderFilter, tagFilter, hasCodeOnly, starredOnly, activeView, selectedId]);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-slate-950 text-slate-100">
      <header className="shrink-0 max-h-[60vh] overflow-y-auto border-b border-slate-800 px-3.5 py-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-1.5">
              <img src="/icon/32.png" alt="VaultAI" className="h-5 w-5 rounded" />
              <h1 className="text-base font-semibold tracking-tight">VaultAI</h1>
              {entitlements.isPro && (
                <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-emerald-300">
                  Pro
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400">
              Local-first AI Vault · {conversations.length} shown
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => openSubView('prompts')}
              className={`rounded-md border p-1.5 ${
                activeView === 'prompts'
                  ? 'border-blue-500/50 bg-blue-500/15 text-blue-200'
                  : 'border-slate-800 text-slate-400 hover:bg-slate-900 hover:text-slate-100'
              }`}
              title="Prompt Library"
            >
              <BookMarked className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => openSubView('compare')}
              className={`rounded-md border p-1.5 ${
                activeView === 'compare'
                  ? 'border-blue-500/50 bg-blue-500/15 text-blue-200'
                  : 'border-slate-800 text-slate-400 hover:bg-slate-900 hover:text-slate-100'
              }`}
              title="Compare two models side-by-side"
            >
              <GitCompare className="h-3.5 w-3.5" />
            </button>
            {tabStatus?.supported && (
              <button
                type="button"
                onClick={() => void handleManualPick()}
                className="rounded-md border border-slate-800 p-1.5 text-slate-400 hover:bg-slate-900 hover:text-slate-100"
                title="Manual container fallback picker"
              >
                <Crosshair className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => void refreshTabStatus()}
              className="rounded-md border border-slate-800 p-1.5 text-slate-400 hover:bg-slate-900 hover:text-slate-100"
              title="Refresh active tab status"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
            {!entitlements.isPro && (
              <button
                type="button"
                onClick={() => {
                  setSelected(null);
                  setActiveView('settings');
                }}
                className="inline-flex items-center gap-1 rounded-full border border-blue-500/40 bg-blue-500/15 px-2 py-0.5 text-[10px] font-semibold text-blue-300 hover:bg-blue-500/25"
                title="Upgrade to VaultAI Pro"
              >
                <Sparkles className="h-2.5 w-2.5" /> Pro
              </button>
            )}
            <button
              type="button"
              onClick={() => openSubView('settings')}
              className={`rounded-md border p-1.5 ${
                activeView === 'settings'
                  ? 'border-blue-500/50 bg-blue-500/15 text-blue-200'
                  : 'border-slate-800 text-slate-400 hover:bg-slate-900 hover:text-slate-100'
              }`}
              title="Settings, Import & License"
            >
              <Settings className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <button
          type="button"
          disabled={isCapturing || !tabStatus?.supported}
          onClick={() => void handleCapture()}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-xs font-medium text-white transition hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <Download className="h-3.5 w-3.5" />
          {isCapturing
            ? 'Capturing…'
            : tabStatus?.supported
              ? 'Capture Current Chat'
              : 'Open an AI Chat Tab to Capture'}
        </button>

        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span>
            {tabStatus?.supported ? (
              <span className="font-medium text-emerald-400">
                {tabStatus.platform?.toUpperCase()} ready
              </span>
            ) : (
              'ChatGPT, Claude, Gemini, DeepSeek, Perplexity, Grok, NotebookLM'
            )}
          </span>
          <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-300">
            <input
              type="checkbox"
              checked={settings.autoIndexEnabled}
              onChange={() => void handleToggleAutoIndex()}
              className="rounded border-slate-700 bg-slate-900 text-blue-500"
            />
            Auto-index
          </label>
        </div>

        {!selected && activeView === 'list' && (
          <div className="space-y-2 pt-1">
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder='Search or use platform:claude lang:sql "exact" -exclude'
                  className="w-full rounded-md border border-slate-800 bg-slate-900 pl-8 pr-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                />
              </div>
              {query.trim().length > 0 && (
                <button
                  type="button"
                  disabled={isSemanticBusy}
                  onClick={() => void handleSemanticSearch()}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-1.5 text-[11px] font-medium transition ${
                    semanticActive
                      ? 'border-blue-500/60 bg-blue-500/20 text-blue-200'
                      : 'border-slate-800 bg-slate-900 text-slate-300 hover:border-blue-500/40 hover:text-white'
                  } disabled:opacity-50`}
                  title={
                    byokConfig
                      ? `Rank vault by semantic similarity (${byokConfig.provider.toUpperCase()} BYOK)`
                      : 'Add a Gemini or OpenAI BYOK key in Settings to enable AI Semantic search'
                  }
                >
                  <Sparkles className="h-3 w-3 text-blue-400" />
                  {isSemanticBusy ? 'Ranking…' : 'AI'}
                </button>
              )}
            </div>
            {semanticActive && (
              <div className="space-y-0.5">
                <div className="flex items-center justify-between text-[10px] text-blue-300">
                  <span>Showing BYOK semantic similarity ranking</span>
                  <button
                    type="button"
                    onClick={() => void refreshVault()}
                    className="text-slate-400 hover:text-slate-200 hover:underline"
                  >
                    Back to keyword search
                  </button>
                </div>
                {semanticTruncated && (
                  <p className="text-[10px] text-amber-300/90">
                    Ranked top {semanticTruncated.scanned} of {semanticTruncated.total} matching threads by recency — narrow filters to search older chats.
                  </p>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5">
              <select
                value={platformFilter}
                onChange={(e) =>
                  setPlatformFilter(e.target.value as PlatformId | '')
                }
                className="rounded border border-slate-800 bg-slate-900 px-1.5 py-1 text-[11px] text-slate-200"
              >
                <option value="">All LLMs</option>
                <option value="chatgpt">ChatGPT</option>
                <option value="claude">Claude</option>
                <option value="gemini">Gemini</option>
                <option value="deepseek">DeepSeek</option>
                <option value="perplexity">Perplexity</option>
                <option value="grok">Grok</option>
                <option value="notebooklm">NotebookLM</option>
              </select>

              <select
                value={folderFilter}
                onChange={(e) => setFolderFilter(e.target.value)}
                className="rounded border border-slate-800 bg-slate-900 px-1.5 py-1 text-[11px] text-slate-200"
              >
                <option value="ALL">All folders</option>
                <option value="UNFILED">Unfiled</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>

              {allTags.length > 0 && (
                <select
                  value={tagFilter}
                  onChange={(e) => setTagFilter(e.target.value)}
                  className="rounded border border-slate-800 bg-slate-900 px-1.5 py-1 text-[11px] text-slate-200"
                >
                  <option value="">All tags</option>
                  {allTags.map((t) => (
                    <option key={t} value={t}>
                      #{t}
                    </option>
                  ))}
                </select>
              )}

              <button
                type="button"
                onClick={() => setHasCodeOnly((v) => !v)}
                className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] ${
                  hasCodeOnly
                    ? 'border-sky-500/50 bg-sky-500/15 text-sky-300'
                    : 'border-slate-800 bg-slate-900 text-slate-400'
                }`}
              >
                <Code2 className="h-3 w-3" /> Code
              </button>

              <button
                type="button"
                onClick={() => setStarredOnly((v) => !v)}
                className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] ${
                  starredOnly
                    ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                    : 'border-slate-800 bg-slate-900 text-slate-400'
                }`}
                title="Filter threads with starred Golden Answers"
              >
                <Star className="h-3 w-3" /> Starred
              </button>

              <button
                type="button"
                onClick={() => setShowFolderForm((v) => !v)}
                className="ml-auto inline-flex items-center gap-1 rounded border border-slate-800 px-1.5 py-1 text-[11px] text-slate-300 hover:bg-slate-900"
                title="Create folder"
              >
                <FolderPlus className="h-3 w-3" />
              </button>
            </div>

            {showFolderForm && (
              <div className="space-y-1.5 rounded-md border border-slate-800 bg-slate-900/80 p-2">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleCreateFolder();
                  }}
                  className="flex gap-1.5"
                >
                  <input
                    type="text"
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    placeholder="New folder name…"
                    className="flex-1 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-slate-100"
                  />
                  <button
                    type="submit"
                    className="rounded bg-blue-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-blue-500"
                  >
                    Add
                  </button>
                </form>
                {folders.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-1">
                    {folders.map((f) => (
                      <span
                        key={f.id}
                        className="inline-flex items-center gap-1 rounded bg-slate-800 px-2 py-0.5 text-[10px] text-slate-300"
                      >
                        {f.name}
                        <button
                          type="button"
                          onClick={() => void handleDeleteFolder(f.id)}
                          className="text-slate-500 hover:text-rose-400"
                          title={`Delete folder ${f.name}`}
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {statusMessage && (
          <div className="space-y-1.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-xs text-emerald-300">
            <div>{statusMessage}</div>
            {capturedPartial && (
              <div className="flex items-center justify-between gap-2 border-t border-emerald-500/20 pt-1.5 text-[11px] text-amber-200">
                <span>AI response was still streaming — captured partial draft.</span>
                <button
                  type="button"
                  disabled={isCapturing}
                  onClick={() => void handleCapture(false)}
                  className="shrink-0 rounded bg-amber-500/20 px-2 py-0.5 font-medium text-amber-200 hover:bg-amber-500/30 disabled:opacity-50"
                >
                  Re-capture
                </button>
              </div>
            )}
            {potentiallyTruncated && (
              <div className="flex items-center justify-between gap-2 border-t border-emerald-500/20 pt-1.5 text-[11px] text-amber-200">
                <span>Long thread may have earlier turns scrolled off-screen.</span>
                <button
                  type="button"
                  disabled={isCapturing}
                  onClick={() => void handleCapture(true)}
                  className="shrink-0 rounded bg-amber-500/20 px-2 py-0.5 font-medium text-amber-200 hover:bg-amber-500/30 disabled:opacity-50"
                >
                  Scroll &amp; Capture Full History
                </button>
              </div>
            )}
          </div>
        )}
        {deletedUndo && (
          <div className="flex items-center justify-between gap-2 rounded-md border border-amber-500/40 bg-amber-950/30 px-2.5 py-1.5 text-[11px] text-amber-200">
            <span className="truncate">Deleted &quot;{deletedUndo.title}&quot;.</span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => void handleUndoDelete()}
                className="rounded border border-amber-400/50 bg-amber-500/20 px-2 py-0.5 font-semibold text-amber-100 hover:bg-amber-500/30"
              >
                Undo
              </button>
              <button
                type="button"
                onClick={() => {
                  if (undoTimerRef.current) {
                    clearTimeout(undoTimerRef.current);
                    undoTimerRef.current = null;
                  }
                  setDeletedUndo(null);
                }}
                className="text-slate-400 hover:text-slate-200"
                aria-label="Dismiss undo notice"
              >
                ×
              </button>
            </div>
          </div>
        )}
        {errorMessage && (
          <div className="flex items-center justify-between gap-2 rounded-md border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-300">
            <span className="flex-1">{errorMessage}</span>
            {tabStatus?.supported && (
              <button
                type="button"
                onClick={() => void handleManualPick()}
                className="inline-flex items-center gap-1 rounded border border-rose-500/40 bg-rose-500/20 px-2 py-0.5 text-[11px] font-medium text-rose-200 hover:bg-rose-500/30"
                title="Launch Manual Container Picker"
              >
                <Crosshair className="h-3 w-3" /> Pick ⌖
              </button>
            )}
          </div>
        )}
        {!selected && activeView === 'list' && conversations.length > 0 && (
          <div className="space-y-2 pt-1 border-t border-slate-800/80">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowBulkExport((v) => !v);
                  setBulkUpgradeFeature(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-800 bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:border-slate-700 hover:bg-slate-800"
              >
                <Archive className="h-3 w-3 text-blue-400" />
                Bulk Export ({bulkTargetConversations.length})
              </button>
              <span className="text-[10px] text-slate-500">
                Obsidian ZIP · Local Folder · MCP JSON
              </span>
            </div>

            {showBulkExport && (
              <div className="space-y-2 rounded-lg border border-slate-800 bg-slate-900/80 p-2.5">
                {hasActiveFilterSubset && (
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="text-slate-400">Export scope:</span>
                    <div className="inline-flex rounded-md border border-slate-800 bg-slate-950 p-0.5">
                      <button
                        type="button"
                        onClick={() => setBulkScope('all')}
                        className={`rounded px-2 py-0.5 font-medium ${
                          effectiveBulkScope === 'all'
                            ? 'bg-slate-800 text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        All Vault ({fullVaultList.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setBulkScope('filtered')}
                        className={`rounded px-2 py-0.5 font-medium ${
                          effectiveBulkScope === 'filtered'
                            ? 'bg-slate-800 text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        Filtered ({conversations.length})
                      </button>
                    </div>
                  </div>
                )}
                <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={bulkRedactSecrets}
                    onChange={(e) => setBulkRedactSecrets(e.target.checked)}
                    className="rounded border-slate-700 bg-slate-950 text-emerald-500"
                  />
                  Redact secrets &amp; PII in bulk exports
                </label>
                <div className="grid grid-cols-1 gap-1.5">
                  <button
                    type="button"
                    disabled={isBulkBusy}
                    onClick={() => void handleBulkObsidianZip()}
                    className="flex items-center justify-between rounded-md border border-blue-500/30 bg-blue-500/15 px-2.5 py-1.5 text-[11px] font-medium text-blue-200 hover:bg-blue-500/25 disabled:opacity-40"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      {entitlements.canUseBulkExport ? (
                        <Archive className="h-3.5 w-3.5" />
                      ) : (
                        <Lock className="h-3.5 w-3.5" />
                      )}
                      Obsidian Vault .zip ({bulkTargetConversations.length} chats)
                    </span>
                    {!entitlements.canUseBulkExport && (
                      <span className="text-[10px] text-blue-300">Pro</span>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={isBulkBusy}
                    onClick={() => void handleBulkDirectFolderSync(false)}
                    className="flex items-center justify-between rounded-md border border-purple-500/30 bg-purple-500/15 px-2.5 py-1.5 text-[11px] font-medium text-purple-200 hover:bg-purple-500/25 disabled:opacity-40"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      {entitlements.canUseDirectFolderSync ? (
                        <FolderSync className="h-3.5 w-3.5" />
                      ) : (
                        <Lock className="h-3.5 w-3.5" />
                      )}
                      {linkedSyncDirName
                        ? `Sync to "${linkedSyncDirName}" (${bulkTargetConversations.length})`
                        : `Sync to Local Obsidian Folder (${bulkTargetConversations.length})`}
                    </span>
                    {!entitlements.canUseDirectFolderSync && (
                      <span className="text-[10px] text-purple-300">Pro</span>
                    )}
                  </button>
                  {linkedSyncDirName && entitlements.canUseDirectFolderSync && (
                    <div className="flex items-center justify-end gap-2 px-1 text-[10px] text-slate-400">
                      <button
                        type="button"
                        onClick={() => void handleBulkDirectFolderSync(true)}
                        className="text-purple-300 hover:underline"
                      >
                        Change folder
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void clearPersistedSyncDirectory().then(() => setLinkedSyncDirName(null));
                        }}
                        className="text-slate-400 hover:underline"
                      >
                        Unlink
                      </button>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => handleBulkMcpSnapshot()}
                    className="flex items-center justify-between rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-medium text-amber-200 hover:bg-amber-500/20"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <FileJson className="h-3.5 w-3.5" />
                      Export {effectiveBulkScope === 'filtered' ? 'Filtered' : 'All Vault'} MCP .json ({bulkTargetConversations.length})
                    </span>
                    <span className="text-[10px] text-amber-300">
                      {entitlements.isPro ? 'Full' : 'Free: max 3'}
                    </span>
                  </button>
                </div>

                {bulkUpgradeFeature && (
                  <div className="rounded-md border border-blue-500/40 bg-blue-950/30 p-2 space-y-1.5 text-[11px]">
                    <div className="font-semibold text-blue-200">
                      {bulkUpgradeFeature}
                    </div>
                    <p className="text-[10px] text-slate-300">
                      Launch-Week Early Bird ($39 Lifetime, limited-time), $19/yr Annual, or $9/mo Monthly unlocks batch Obsidian ZIP, persisted Folder Sync, Word .docx, and Full-Vault MCP Sync.
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      <a
                        href={DODO_CONFIG.checkoutLifetime}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded bg-blue-600 px-2 py-1 text-[10px] font-medium text-white hover:bg-blue-500"
                      >
                        Lifetime ($39) <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                      <a
                        href={DODO_CONFIG.checkoutAnnual}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[10px] text-slate-200 hover:bg-slate-700"
                      >
                        $19/yr
                      </a>
                      <a
                        href={DODO_CONFIG.checkoutMonthly}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[10px] text-slate-200 hover:bg-slate-700"
                      >
                        $9/mo
                      </a>
                      <button
                        type="button"
                        onClick={() => setActiveView('settings')}
                        className="rounded border border-blue-500/40 px-2 py-1 text-[10px] text-blue-200 hover:bg-blue-500/20"
                      >
                        Paste Key
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </header>

      <main
        ref={mainScrollRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          setListScrollTop(el.scrollTop);
          if (el.clientHeight > 0 && el.clientHeight !== listViewportHeight) {
            setListViewportHeight(el.clientHeight);
          }
        }}
        className="flex-1 min-h-0 overflow-y-auto p-3"
      >
        {activeView === 'settings' ? (
          <SettingsModal
            license={license}
            entitlements={entitlements}
            settings={settings}
            onSettingsChanged={(next) => {
              settingsSyncSeqRef.current += 1;
              setSettings(next);
            }}
            onLicenseChanged={setLicense}
            onVaultImported={() => void Promise.all([refreshVault(), refreshMeta()])}
            onClose={() => {
              void getByokConfig().then(setByokConfig);
              setActiveView('list');
            }}
          />
        ) : activeView === 'prompts' ? (
          <PromptsPanel
            entitlements={entitlements}
            onClose={() => setActiveView('list')}
          />
        ) : activeView === 'compare' ? (
          <ComparePanel
            conversations={allConversations.length > 0 ? allConversations : conversations}
            entitlements={entitlements}
            onOpenUpgrade={() => setActiveView('settings')}
            onClose={() => setActiveView('list')}
          />
        ) : selected ? (
          <ConversationDetail
            conversation={selected}
            folders={folders}
            entitlements={entitlements}
            dailyPdfRemaining={dailyPdfRemaining}
            defaultFrontmatter={settings.defaultIncludeFrontmatter}
            obsidianVaultName={settings.obsidianVaultName}
            obsidianFolderPrefix={settings.obsidianFolderPrefix}
            onUpdated={(updated) => {
              setSelected(updated);
              void Promise.all([refreshVault(), refreshMeta()]);
            }}
            onQuotaUpdated={() => void refreshPdfQuota()}
            onDelete={handleDelete}
            onOpenUpgrade={() => {
              setSelected(null);
              setActiveView('settings');
            }}
            onBack={() => setSelected(null)}
          />
        ) : conversations.length === 0 ? (
          query || platformFilter || folderFilter !== 'ALL' || tagFilter || hasCodeOnly || starredOnly || allConversations.length > 0 ? (
            <div className="mt-10 text-center text-xs text-slate-400 space-y-2">
              <p className="font-medium text-slate-300">No matching conversations.</p>
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setPlatformFilter('');
                  setFolderFilter('ALL');
                  setTagFilter('');
                  setHasCodeOnly(false);
                  setStarredOnly(false);
                }}
                className="rounded-md border border-slate-700 bg-slate-900 px-3 py-1 text-[11px] text-blue-300 hover:bg-slate-800"
              >
                Reset filters
              </button>
            </div>
          ) : (
            <div className="mt-4 space-y-3 rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 text-xs">
              <div className="text-center space-y-1">
                <p className="font-semibold text-slate-100">Welcome to your local AI Vault</p>
                <p className="text-[11px] text-slate-400">
                  100% private in IndexedDB. Capture live chats, import your archive, or test sample threads in 5 seconds.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveView('settings')}
                  className="flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-medium text-white hover:bg-blue-500"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Import ChatGPT / Claude Archive
                </button>
                <button
                  type="button"
                  onClick={() => void handleSeedSampleVault()}
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-100 hover:bg-slate-700"
                >
                  <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                  Load 2 Sample Threads (Test PDF &amp; Redactor)
                </button>
              </div>
              <div className="pt-1 border-t border-slate-800">
                <p className="mb-1.5 text-[10px] font-medium uppercase tracking-wider text-slate-400">
                  Quick-Open AI Platform
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_OPEN_PLATFORMS.map((p) => (
                    <a
                      key={p.label}
                      href={p.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-950 px-2 py-0.5 text-[10px] text-slate-200 hover:border-blue-500/50 hover:text-white"
                    >
                      {p.label}
                      <ExternalLink className="h-2.5 w-2.5 text-slate-500" />
                    </a>
                  ))}
                </div>
              </div>
            </div>
          )
        ) : (
          <ul
            ref={listRef}
            className="space-y-2"
            style={
              isVirtualized
                ? { paddingTop: `${virtualPadTop}px`, paddingBottom: `${virtualPadBottom}px` }
                : undefined
            }
          >
            {visibleConversations.map((conv) => (
              <li
                key={conv.id}
                className="rounded-lg border border-slate-800 bg-slate-900/60 p-2.5 transition hover:border-slate-700"
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setSelected(conv)}
                    className="flex-1 text-left"
                  >
                    <div className="line-clamp-1 text-xs font-medium text-slate-100">
                      {conv.title}
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 overflow-hidden whitespace-nowrap text-[10px] text-slate-400">
                      <span
                        className={`shrink-0 rounded border px-1.5 py-0.5 uppercase ${
                          PLATFORM_BADGES[conv.platform] ??
                          'border-slate-700 bg-slate-800 text-slate-300'
                        }`}
                      >
                        {conv.platform}
                      </span>
                      <span className="shrink-0">{conv.messages.length} turns</span>
                      {semanticActive && semanticScores[conv.id] !== undefined && (
                        <span className="shrink-0 rounded bg-blue-500/15 px-1 py-0.5 text-[9px] font-medium text-blue-300">
                          {Math.round(semanticScores[conv.id]! * 100)}% match
                        </span>
                      )}
                      {conv.hasCode && (
                        <span className="shrink-0 inline-flex items-center gap-0.5 text-sky-400">
                          <Code2 className="h-3 w-3" /> code
                        </span>
                      )}
                      {conv.tags.slice(0, 3).map((t) => (
                        <span key={t} className="truncate text-blue-400">
                          #{t}
                        </span>
                      ))}
                    </div>
                  </button>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void handlePin(conv.id)}
                      className={`rounded p-1 hover:bg-slate-800 ${
                        conv.pinned ? 'text-amber-400' : 'text-slate-500'
                      }`}
                      title={conv.pinned ? 'Unpin' : 'Pin'}
                    >
                      <Pin className="h-3.5 w-3.5" />
                    </button>
                    {confirmDeleteId === conv.id ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleDelete(conv.id)}
                          className="rounded border border-rose-500/50 bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-medium text-rose-200 hover:bg-rose-500/30"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded border border-slate-700 px-1.5 py-0.5 text-[10px] text-slate-300 hover:bg-slate-800"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(conv.id)}
                        className="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-rose-400"
                        title="Delete"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
