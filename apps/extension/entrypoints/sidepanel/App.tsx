import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookMarked,
  Code2,
  Crosshair,
  Download,
  FolderPlus,
  GitCompare,
  Pin,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  DEFAULT_LICENSE_STATE,
  getCachedLicenseState,
} from '@/core/licensing/dodo';
import { getEntitlements } from '@/core/licensing/entitlements';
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
import { vaultSearch } from '@/core/search/indexer';
import {
  createFolder,
  deleteConversation,
  deleteFolder,
  listAllTags,
  listFolders,
  toggleConversationPin,
} from '@/core/storage/db';
import {
  DEFAULT_SETTINGS,
  getSettings,
  updateSettings,
  type VaultSettings,
} from '@/core/storage/settings';
import { ComparePanel } from './components/ComparePanel';
import { ConversationDetail } from './components/ConversationDetail';
import { PromptsPanel } from './components/PromptsPanel';
import { SettingsModal } from './components/SettingsModal';

type ActiveView = 'list' | 'settings' | 'prompts' | 'compare';

const PLATFORM_BADGES: Record<string, string> = {
  chatgpt: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  claude: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  gemini: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  deepseek: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  perplexity: 'bg-teal-500/15 text-teal-300 border-teal-500/30',
  grok: 'bg-zinc-500/15 text-zinc-300 border-zinc-500/30',
  notebooklm: 'bg-purple-500/15 text-purple-300 border-purple-500/30',
};

export function App() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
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
  const [newFolderName, setNewFolderName] = useState('');
  const [showFolderForm, setShowFolderForm] = useState(false);

  const [isCapturing, setIsCapturing] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const entitlements = useMemo(() => getEntitlements(license), [license]);

  const refreshMeta = useCallback(async () => {
    const [folderList, tagList] = await Promise.all([
      listFolders(),
      listAllTags(),
    ]);
    setFolders(folderList);
    setAllTags(tagList);
  }, []);

  const refreshVault = useCallback(async () => {
    const items = await vaultSearch.search(query, {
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
    setConversations(items);
  }, [query, platformFilter, folderFilter, tagFilter, hasCodeOnly]);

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
    void getSettings().then(setSettings);
    void getCachedLicenseState().then(setLicense);

    const handleTabActivated = () => {
      setErrorMessage(null);
      setStatusMessage(null);
      void refreshTabStatus();
    };

    const handleTabUpdated = (_tabId: number, changeInfo: chrome.tabs.TabChangeInfo) => {
      if (changeInfo.status === 'complete' || changeInfo.url) {
        setErrorMessage(null);
        setStatusMessage(null);
        void refreshTabStatus();
      }
    };

    const handleRuntimeMessage = (msg: unknown) => {
      if (
        typeof msg === 'object' &&
        msg !== null &&
        'type' in msg &&
        msg.type === 'VAULT_CONVERSATION_SAVED'
      ) {
        const payload = msg as unknown as { conversation: Conversation; isNew: boolean };
        void Promise.all([refreshVault(), refreshMeta()]);
        setSelected(payload.conversation);
        setActiveView('list');
        setStatusMessage(
          payload.isNew
            ? `Captured "${payload.conversation.title}" (${payload.conversation.messages.length} turns).`
            : `Updated "${payload.conversation.title}" (${payload.conversation.messages.length} turns).`,
        );
        setErrorMessage(null);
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

    return () => {
      if (chrome.tabs?.onActivated) {
        chrome.tabs.onActivated.removeListener(handleTabActivated);
      }
      if (chrome.tabs?.onUpdated) {
        chrome.tabs.onUpdated.removeListener(handleTabUpdated);
      }
      if (chrome.runtime?.onMessage) {
        chrome.runtime.onMessage.removeListener(handleRuntimeMessage);
      }
    };
  }, [refreshMeta, refreshTabStatus, refreshVault]);

  const openSubView = (view: ActiveView) => {
    setSelected(null);
    setActiveView((prev) => (prev === view ? 'list' : view));
  };

  const handleCapture = async () => {
    setIsCapturing(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const res = (await chrome.runtime.sendMessage({
        type: 'CAPTURE_ACTIVE_TAB',
      } satisfies VaultMessage)) as CaptureActiveTabResponse | ErrorResponse;

      if (!res?.ok) {
        setErrorMessage(res?.error ?? 'Capture failed.');
        return;
      }

      await Promise.all([refreshVault(), refreshMeta()]);
      setActiveView('list');
      setSelected(res.conversation);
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
    await deleteFolder(folderId);
    if (folderFilter === folderId) setFolderFilter('ALL');
    await Promise.all([refreshMeta(), refreshVault()]);
  };

  const handleToggleAutoIndex = async () => {
    try {
      const updated = await updateSettings({
        autoIndexEnabled: !settings.autoIndexEnabled,
      });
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
      await deleteConversation(id);
      await vaultSearch.removeDocument(id);
      if (selected?.id === id) setSelected(null);
      await Promise.all([refreshVault(), refreshMeta()]);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not delete conversation.',
      );
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800 px-3.5 py-3 space-y-2.5">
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
            <button
              type="button"
              onClick={() => void handleManualPick()}
              className="rounded-md border border-slate-800 p-1.5 text-slate-400 hover:bg-slate-900 hover:text-slate-100"
              title="Manual container fallback picker"
            >
              <Crosshair className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void refreshTabStatus()}
              className="rounded-md border border-slate-800 p-1.5 text-slate-400 hover:bg-slate-900 hover:text-slate-100"
              title="Refresh active tab status"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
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
              {entitlements.isPro ? (
                <Settings className="h-3.5 w-3.5" />
              ) : (
                <Sparkles className="h-3.5 w-3.5 text-blue-400" />
              )}
            </button>
          </div>
        </div>

        <button
          type="button"
          disabled={isCapturing}
          onClick={() => void handleCapture()}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-xs font-medium text-white transition hover:bg-blue-500 disabled:opacity-50"
        >
          <Download className="h-3.5 w-3.5" />
          {isCapturing ? 'Capturing…' : 'Capture Current Chat'}
        </button>

        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span>
            {tabStatus?.supported ? (
              <span className="font-medium text-emerald-400">
                {tabStatus.platform?.toUpperCase()} ready
              </span>
            ) : (
              'ChatGPT, Claude, Gemini, DeepSeek, Perplexity, Grok'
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
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder='Search or use platform:claude lang:sql "exact" -exclude'
                className="w-full rounded-md border border-slate-800 bg-slate-900 pl-8 pr-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
              />
            </div>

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
          <div className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-xs text-emerald-300">
            {statusMessage}
          </div>
        )}
        {errorMessage && (
          <div className="flex items-center justify-between gap-2 rounded-md border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-300">
            <span className="flex-1">{errorMessage}</span>
            <button
              type="button"
              onClick={() => void handleManualPick()}
              className="inline-flex items-center gap-1 rounded border border-rose-500/40 bg-rose-500/20 px-2 py-0.5 text-[11px] font-medium text-rose-200 hover:bg-rose-500/30"
              title="Launch Manual Container Picker"
            >
              <Crosshair className="h-3 w-3" /> Pick ⌖
            </button>
          </div>
        )}
      </header>

      <main className="flex-1 overflow-y-auto p-3">
        {activeView === 'settings' ? (
          <SettingsModal
            license={license}
            entitlements={entitlements}
            onLicenseChanged={setLicense}
            onVaultImported={() => void Promise.all([refreshVault(), refreshMeta()])}
            onClose={() => setActiveView('list')}
          />
        ) : activeView === 'prompts' ? (
          <PromptsPanel onClose={() => setActiveView('list')} />
        ) : activeView === 'compare' ? (
          <ComparePanel
            conversations={conversations}
            onClose={() => setActiveView('list')}
          />
        ) : selected ? (
          <ConversationDetail
            conversation={selected}
            folders={folders}
            entitlements={entitlements}
            defaultFrontmatter={settings.defaultIncludeFrontmatter}
            onUpdated={(updated) => {
              setSelected(updated);
              void Promise.all([refreshVault(), refreshMeta()]);
            }}
            onOpenUpgrade={() => {
              setSelected(null);
              setActiveView('settings');
            }}
            onBack={() => setSelected(null)}
          />
        ) : conversations.length === 0 ? (
          <div className="mt-12 text-center text-xs text-slate-400">
            <p className="font-medium text-slate-300">
              {query || platformFilter || folderFilter !== 'ALL' || tagFilter || hasCodeOnly
                ? 'No matching conversations.'
                : 'Your local vault is empty.'}
            </p>
            <p className="mt-1">
              Capture an active AI chat or import your ChatGPT/Claude archive in Settings.
            </p>
          </div>
        ) : (
          <ul className="space-y-2">
            {conversations.map((conv) => (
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
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-400">
                      <span
                        className={`rounded border px-1.5 py-0.5 uppercase ${
                          PLATFORM_BADGES[conv.platform] ??
                          'border-slate-700 bg-slate-800 text-slate-300'
                        }`}
                      >
                        {conv.platform}
                      </span>
                      <span>{conv.messages.length} turns</span>
                      {conv.hasCode && (
                        <span className="inline-flex items-center gap-0.5 text-sky-400">
                          <Code2 className="h-3 w-3" /> code
                        </span>
                      )}
                      {conv.tags.slice(0, 3).map((t) => (
                        <span key={t} className="text-blue-400">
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
                    <button
                      type="button"
                      onClick={() => void handleDelete(conv.id)}
                      className="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-rose-400"
                      title="Delete"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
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
