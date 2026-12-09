import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  ExternalLink,
  FolderSync,
  KeyRound,
  Lock,
  ShieldCheck,
  Sliders,
  Sparkles,
  Terminal,
  Upload,
} from 'lucide-react';
import {
  clearByokConfig,
  getByokConfig,
  saveByokConfig,
  type ByokProvider,
} from '@/core/ai/byok';
import {
  decryptVaultBackup,
  encryptVaultBackup,
} from '@/core/crypto/encrypted-backup';
import { exportVaultMcpSnapshot } from '@/core/exporters/bulk-export';
import { triggerFileDownload } from '@/core/exporters/formats';
import {
  MCP_DIR_HANDLE_KEY,
  clearPersistedSyncDirectory,
  getOrPickSyncDirectory,
  getPersistedSyncDirectory,
  isFileSystemAccessSupported,
  syncVaultToDirectory,
} from '@/core/exporters/obsidian-fs';
import { importOfficialExport } from '@/core/importers/official-export';
import {
  clearNotionConfig,
  getNotionConfig,
  saveNotionConfig,
} from '@/core/integrations/notion';
import {
  DODO_CONFIG,
  activateLicenseKey,
  deactivateLicenseKey,
  forceClearLocalLicenseState,
  isDodoTestMode,
} from '@/core/licensing/dodo';
import type { VaultEntitlements } from '@/core/licensing/entitlements';
import type { LicenseState } from '@/core/schema/conversation';
import {
  NOTION_HOST_ORIGIN,
  getByokHostOrigin,
  requestOptionalHostPermission,
} from '@/core/security/permissions';
import { vaultSearch } from '@/core/search/indexer';
import { db, listConversations } from '@/core/storage/db';
import {
  DEFAULT_SETTINGS,
  getSettings,
  updateSettings,
  type VaultSettings,
} from '@/core/storage/settings';

interface SettingsModalProps {
  license: LicenseState;
  entitlements: VaultEntitlements;
  settings?: VaultSettings;
  onSettingsChanged?: (next: VaultSettings) => void;
  onLicenseChanged: (next: LicenseState) => void;
  onVaultImported: () => void;
  onClose: () => void;
}

export function SettingsModal({
  license,
  entitlements,
  settings: controlledSettings,
  onSettingsChanged,
  onLicenseChanged,
  onVaultImported,
  onClose,
}: SettingsModalProps) {
  const [keyInput, setKeyInput] = useState(license.licenseKey ?? '');
  const [notionToken, setNotionToken] = useState('');
  const [notionDbId, setNotionDbId] = useState('');
  const [byokProvider, setByokProvider] = useState<ByokProvider>('gemini');
  const [byokKey, setByokKey] = useState('');
  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [mcpRedactSecrets, setMcpRedactSecrets] = useState(true);
  const [linkedMcpDirName, setLinkedMcpDirName] = useState<string | null>(null);
  const settingsEditSeqRef = useRef(0);
  const pendingEditsRef = useRef(0);
  const [localSettings, setLocalSettings] = useState<VaultSettings>(
    controlledSettings ?? DEFAULT_SETTINGS,
  );
  const [busy, setBusy] = useState(false);
  const [showForceDeactivate, setShowForceDeactivate] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const effectiveSettings =
    pendingEditsRef.current > 0
      ? localSettings
      : (controlledSettings ?? localSettings);
  const latestSettingsRef = useRef<VaultSettings>(effectiveSettings);
  latestSettingsRef.current = effectiveSettings;

  useEffect(() => {
    if (controlledSettings) {
      if (pendingEditsRef.current === 0) {
        setLocalSettings(controlledSettings);
      }
      return;
    }
    const loadSeq = settingsEditSeqRef.current;
    void getSettings().then((loaded) => {
      if (loadSeq === settingsEditSeqRef.current && pendingEditsRef.current === 0) {
        latestSettingsRef.current = loaded;
        setLocalSettings(loaded);
      }
    });
  }, [controlledSettings]);

  const handleToggleSetting = async (
    key: 'autoIndexEnabled' | 'showQuickSaveButton' | 'defaultIncludeFrontmatter' | 'slashCommandsEnabled',
  ) => {
    const editSeq = ++settingsEditSeqRef.current;
    pendingEditsRef.current += 1;
    setError(null);
    const optimistic: VaultSettings = {
      ...latestSettingsRef.current,
      [key]: !latestSettingsRef.current[key],
    };
    latestSettingsRef.current = optimistic;
    setLocalSettings(optimistic);
    onSettingsChanged?.(optimistic);
    try {
      const next = await updateSettings({ [key]: optimistic[key] });
      if (editSeq !== settingsEditSeqRef.current) return;
      latestSettingsRef.current = next;
      setLocalSettings(next);
      onSettingsChanged?.(next);
    } catch (err) {
      if (editSeq === settingsEditSeqRef.current) {
        setError(err instanceof Error ? err.message : 'Could not update preference.');
      }
    } finally {
      pendingEditsRef.current = Math.max(0, pendingEditsRef.current - 1);
    }
  };

  const handleTextSettingChange = async (
    key: 'obsidianVaultName' | 'obsidianFolderPrefix',
    value: string,
  ) => {
    const editSeq = ++settingsEditSeqRef.current;
    pendingEditsRef.current += 1;
    setError(null);
    const optimistic: VaultSettings = {
      ...latestSettingsRef.current,
      [key]: value,
    };
    latestSettingsRef.current = optimistic;
    setLocalSettings(optimistic);
    onSettingsChanged?.(optimistic);
    try {
      const next = await updateSettings({ [key]: value });
      if (editSeq !== settingsEditSeqRef.current) return;
      latestSettingsRef.current = next;
      setLocalSettings(next);
      onSettingsChanged?.(next);
    } catch (err) {
      if (editSeq === settingsEditSeqRef.current) {
        setError(err instanceof Error ? err.message : 'Could not update Obsidian URI preference.');
      }
    } finally {
      pendingEditsRef.current = Math.max(0, pendingEditsRef.current - 1);
    }
  };

  useEffect(() => {
    void getNotionConfig().then((cfg) => {
      if (cfg) {
        setNotionToken(cfg.token);
        setNotionDbId(cfg.databaseId);
      }
    });
    void getByokConfig().then((cfg) => {
      if (cfg) {
        setByokProvider(cfg.provider);
        setByokKey(cfg.apiKey);
      }
    });
    if (isFileSystemAccessSupported()) {
      void getPersistedSyncDirectory({
        promptIfNeeded: false,
        key: MCP_DIR_HANDLE_KEY,
      }).then((h) => {
        if (h) setLinkedMcpDirName(h.name);
      });
    }
  }, []);

  const handleActivate = async () => {
    setBusy(true);
    setError(null);
    setMessage(null);
    setShowForceDeactivate(false);
    try {
      const next = await activateLicenseKey(keyInput);
      onLicenseChanged(next);
      setMessage('VaultAI Pro activated on this browser (up to 3 devices per key).');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Activation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeactivate = async () => {
    setBusy(true);
    setError(null);
    setMessage(null);
    setShowForceDeactivate(false);
    try {
      const next = await deactivateLicenseKey();
      onLicenseChanged(next);
      setKeyInput('');
      setMessage('Device deactivated. You can now activate another browser.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Deactivation failed.');
      setShowForceDeactivate(true);
    } finally {
      setBusy(false);
    }
  };

  const handleForceClearLocalLicense = async () => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const next = await forceClearLocalLicenseState();
      onLicenseChanged(next);
      setKeyInput('');
      setShowForceDeactivate(false);
      setMessage(
        'Cleared local license state on this browser (warning: device slot may remain active on server).',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not clear local license state.');
    } finally {
      setBusy(false);
    }
  };

  const handleOfficialImport = async (file: File) => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const source = file.name.toLowerCase().endsWith('.zip')
        ? await file.arrayBuffer()
        : await file.text();
      const res = await importOfficialExport(source);
      onVaultImported();
      setMessage(
        `Imported ${res.imported} new threads (${res.updated} updated, ${res.skipped} skipped).`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Official archive import failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleEncryptedBackup = async () => {
    setError(null);
    setMessage(null);
    try {
      const [conversations, folders] = await Promise.all([
        db.conversations.toArray(),
        db.folders.toArray(),
      ]);
      const envelope = await encryptVaultBackup(
        { conversations, folders },
        backupPassphrase,
      );
      triggerFileDownload(
        `${JSON.stringify(envelope, null, 2)}\n`,
        `vaultai-backup-${new Date().toISOString().slice(0, 10)}.enc.json`,
        'application/json;charset=utf-8',
      );
      setBackupPassphrase('');
      setMessage('Downloaded AES-256-GCM encrypted vault backup.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Backup failed.');
    }
  };

  const handleRestoreEncrypted = async (file: File) => {
    if (backupPassphrase.length < 8) {
      setError('Enter the backup passphrase (min 8 chars) above before restoring.');
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const raw: unknown = JSON.parse(await file.text());
      const restored = await decryptVaultBackup(raw, backupPassphrase);
      await db.transaction('rw', [db.conversations, db.folders], async () => {
        if (restored.folders.length > 0) await db.folders.bulkPut(restored.folders);
        if (restored.conversations.length > 0) {
          await db.conversations.bulkPut(restored.conversations);
        }
      });
      await vaultSearch.rebuildIndex();
      onVaultImported();
      setBackupPassphrase('');
      setMessage(`Restored ${restored.conversations.length} encrypted conversations.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Encrypted restore failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleExportMcpSnapshot = async () => {
    setError(null);
    setMessage(null);
    try {
      const conversations = await listConversations();
      const maxConvs = entitlements.maxMcpSnapshotConversations;
      const snapshotJson = exportVaultMcpSnapshot(conversations, {
        redactSecrets: mcpRedactSecrets,
        maxConversations: Number.isFinite(maxConvs) ? maxConvs : undefined,
      });
      triggerFileDownload(
        snapshotJson,
        'vaultai-mcp-export.json',
        'application/json;charset=utf-8',
      );
      const exportedCount = Number.isFinite(maxConvs)
        ? Math.min(conversations.length, maxConvs)
        : conversations.length;
      const cappedNote =
        Number.isFinite(maxConvs) && conversations.length > maxConvs
          ? ` (Free tier capped at ${maxConvs} of ${conversations.length} — upgrade to Pro for Full-Vault MCP Sync)`
          : '';
      setMessage(
        `Exported ${exportedCount} conversation${exportedCount === 1 ? '' : 's'} to vaultai-mcp-export.json${mcpRedactSecrets ? ' (secrets redacted)' : ''}${cappedNote}.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'MCP snapshot export failed.');
    }
  };

  const handleSyncMcpToFolder = async (forceRepick = false) => {
    setError(null);
    setMessage(null);
    if (!isFileSystemAccessSupported()) {
      await handleExportMcpSnapshot();
      return;
    }
    try {
      const dirHandle = await getOrPickSyncDirectory({
        forceRepick,
        key: MCP_DIR_HANDLE_KEY,
      });
      setLinkedMcpDirName(dirHandle.name);
      const conversations = await listConversations();
      const maxConvs = entitlements.maxMcpSnapshotConversations;
      await syncVaultToDirectory(dirHandle, conversations, {
        mode: 'mcp-json',
        redactSecrets: mcpRedactSecrets,
        maxConversations: Number.isFinite(maxConvs) ? maxConvs : undefined,
      });
      const exportedCount = Number.isFinite(maxConvs)
        ? Math.min(conversations.length, maxConvs)
        : conversations.length;
      const cappedNote =
        Number.isFinite(maxConvs) && conversations.length > maxConvs
          ? ` (Free cap: ${maxConvs}/${conversations.length})`
          : '';
      setMessage(
        `Synced ${exportedCount} conversation${exportedCount === 1 ? '' : 's'} directly to "${dirHandle.name}/vaultai-mcp-export.json"${cappedNote}.`,
      );
    } catch (err) {
      if (!(err instanceof Error && err.name === 'AbortError')) {
        setError(err instanceof Error ? err.message : 'MCP folder sync failed.');
      }
    }
  };

  const handleSaveNotion = async () => {
    setError(null);
    setMessage(null);
    try {
      if (!notionToken.trim() && !notionDbId.trim()) {
        await clearNotionConfig();
        setMessage('Cleared local Notion configuration.');
        return;
      }
      if (!notionToken.trim() || !notionDbId.trim()) {
        setError('Enter both Notion Integration Token and Database ID (or clear both to remove).');
        return;
      }
      await requestOptionalHostPermission(NOTION_HOST_ORIGIN, 'Notion Direct Push');
      await saveNotionConfig({ token: notionToken, databaseId: notionDbId });
      setMessage('Saved Notion integration settings locally.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save Notion settings.');
    }
  };

  const handleSaveByok = async () => {
    setError(null);
    setMessage(null);
    try {
      if (!byokKey.trim()) {
        await clearByokConfig();
        setMessage('Cleared local BYOK API key.');
        return;
      }
      await requestOptionalHostPermission(
        getByokHostOrigin(byokProvider),
        `${byokProvider === 'gemini' ? 'Gemini' : 'OpenAI'} BYOK AI features`,
      );
      await saveByokConfig({ provider: byokProvider, apiKey: byokKey });
      setMessage(`Saved ${byokProvider.toUpperCase()} BYOK key locally.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save BYOK key.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onClose}
          className="text-xs text-blue-400 hover:underline"
        >
          ← Back to vault
        </button>
        <span
          className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase ${
            entitlements.isPro
              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
              : 'bg-slate-800 text-slate-300 border border-slate-700'
          }`}
        >
          {entitlements.isPro ? `${entitlements.tier} active` : 'Free Tier'}
        </span>
      </div>

      {message && (
        <p className="flex items-center gap-1.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-300">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> {message}
        </p>
      )}
      {error && (
        <p className="rounded-md border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-300">
          {error}
        </p>
      )}

      {!entitlements.isPro && (
        <section className="rounded-lg border border-blue-500/30 bg-blue-950/20 p-3 space-y-2.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-200">
            <Sparkles className="h-3.5 w-3.5 text-blue-400" />
            Upgrade to VaultAI Pro
          </div>
          <p className="text-[11px] leading-relaxed text-slate-300">
            Unlock Word (.docx) Export, Bulk Vault ZIP, Direct Obsidian Folder Sync, Full-Vault MCP Sync, Notion Direct Push,
            Unlimited Styled KaTeX PDFs &amp; Themes, Code ZIP, CONTEXT.md, and Cross-Model Diff.
          </p>
          <p className="text-[10px] text-blue-300/90">
            Launch-Week Early Bird: $39 Lifetime is a limited-time launch offer before we retire Lifetime and raise Annual Pro pricing post-launch.
          </p>
          {import.meta.env.DEV && isDodoTestMode() && (
            <p className="rounded border border-amber-500/30 bg-amber-500/10 px-2 py-1 text-[10px] text-amber-300">
              Test Mode build: Checkout links use Dodo sandbox (`test.dodopayments.com`).
            </p>
          )}
          <div className="grid grid-cols-1 gap-1.5">
            <a
              href={DODO_CONFIG.checkoutLifetime}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between rounded-md bg-blue-600 px-3 py-2 text-xs font-medium text-white hover:bg-blue-500"
            >
              <span>Lifetime Pro (Early Bird) — $39 once</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <div className="grid grid-cols-2 gap-1.5">
              <a
                href={DODO_CONFIG.checkoutMonthly}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px] text-slate-200 hover:bg-slate-800"
              >
                $9 / mo <ExternalLink className="h-3 w-3" />
              </a>
              <a
                href={DODO_CONFIG.checkoutAnnual}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px] text-slate-200 hover:bg-slate-800"
              >
                $19 / yr <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>
        </section>
      )}

      {/* Behavior & Capture Preferences */}
      <section className="rounded-lg border border-slate-800 bg-slate-900/70 p-3 space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
          <Sliders className="h-3.5 w-3.5 text-blue-400" />
          Capture &amp; Export Preferences
        </div>
        <div className="space-y-1.5 text-[11px] text-slate-300">
          <label className="flex items-center justify-between gap-2 cursor-pointer">
            <span>Floating &quot;Save to VaultAI&quot; button on AI pages</span>
            <input
              type="checkbox"
              checked={effectiveSettings.showQuickSaveButton}
              onChange={() => void handleToggleSetting('showQuickSaveButton')}
              className="rounded border-slate-700 bg-slate-950 text-blue-500"
            />
          </label>
          <label className="flex items-center justify-between gap-2 cursor-pointer">
            <span>Slash prompt palette (/shortcut or /vault)</span>
            <input
              type="checkbox"
              checked={effectiveSettings.slashCommandsEnabled}
              onChange={() => void handleToggleSetting('slashCommandsEnabled')}
              className="rounded border-slate-700 bg-slate-950 text-blue-500"
            />
          </label>
          <label className="flex items-center justify-between gap-2 cursor-pointer">
            <span>Include Obsidian YAML frontmatter by default</span>
            <input
              type="checkbox"
              checked={effectiveSettings.defaultIncludeFrontmatter}
              onChange={() => void handleToggleSetting('defaultIncludeFrontmatter')}
              className="rounded border-slate-700 bg-slate-950 text-blue-500"
            />
          </label>
          <div className="pt-2 border-t border-slate-800 space-y-1.5">
            <div className="text-[10px] font-medium text-slate-400">
              Obsidian URI Defaults (<code>obsidian://new</code>)
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="text"
                value={effectiveSettings.obsidianVaultName}
                onChange={(e) => void handleTextSettingChange('obsidianVaultName', e.target.value)}
                placeholder="Vault name (optional)"
                aria-label="Obsidian vault name"
                className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-slate-100 placeholder:text-slate-500"
              />
              <input
                type="text"
                value={effectiveSettings.obsidianFolderPrefix}
                onChange={(e) => void handleTextSettingChange('obsidianFolderPrefix', e.target.value)}
                placeholder="Folder prefix (e.g. AI/Chats)"
                aria-label="Obsidian folder prefix"
                className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-slate-100 placeholder:text-slate-500"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Official ChatGPT / Claude / VaultAI Archive Importer */}
      <section className="rounded-lg border border-slate-800 bg-slate-900/70 p-3 space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
          <Upload className="h-3.5 w-3.5 text-emerald-400" />
          Import ChatGPT / Claude / VaultAI JSON
        </div>
        <p className="text-[10px] text-slate-400">
          Drop your official OpenAI or Anthropic data export <code>.zip</code>,{' '}
          <code>conversations.json</code>, or VaultAI <code>.json</code> export.
        </p>
        <input
          type="file"
          accept=".zip,.json"
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void handleOfficialImport(f);
          }}
          className="block w-full text-[11px] text-slate-300 file:mr-2 file:rounded file:border-0 file:bg-slate-800 file:px-2.5 file:py-1 file:text-[11px] file:text-slate-100"
        />
      </section>

      {/* License Key Activation */}
      <section className="rounded-lg border border-slate-800 bg-slate-900/70 p-3 space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
          <KeyRound className="h-3.5 w-3.5 text-slate-400" />
          License Key Activation
        </div>
        <input
          type="text"
          value={keyInput}
          onChange={(e) => setKeyInput(e.target.value)}
          placeholder="Paste your Dodo Payments license key…"
          disabled={busy || entitlements.isPro}
          className="w-full rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-slate-100"
        />
        {!entitlements.isPro ? (
          <button
            type="button"
            disabled={busy || !keyInput.trim()}
            onClick={() => void handleActivate()}
            className="w-full rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-40"
          >
            {busy ? 'Activating…' : 'Activate License'}
          </button>
        ) : (
          <div className="space-y-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleDeactivate()}
              className="w-full rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20 disabled:opacity-40"
            >
              {busy ? 'Deactivating…' : 'Deactivate This Browser'}
            </button>
            {showForceDeactivate && (
              <div className="rounded-md border border-amber-500/40 bg-amber-950/30 p-2 space-y-1.5 text-[10px] text-amber-200">
                <p>
                  Warning: Server deactivation could not be confirmed. Forcing a local reset removes Pro on this browser, but the device slot may remain active on Dodo Payments.
                </p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleForceClearLocalLicense()}
                  className="w-full rounded border border-amber-500/50 bg-amber-500/15 px-2.5 py-1 text-[11px] font-medium text-amber-100 hover:bg-amber-500/25 disabled:opacity-40"
                >
                  Force clear local state anyway
                </button>
              </div>
            )}
          </div>
        )}
        {license.graceExpiresAt && entitlements.isPro && (
          <p className="flex items-center gap-1 text-[10px] text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            Offline grace valid until {new Date(license.graceExpiresAt).toLocaleDateString()}
          </p>
        )}
      </section>

      {/* Local MCP Bridge Snapshot Export */}
      <section className="rounded-lg border border-slate-800 bg-slate-900/70 p-3 space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
          <Terminal className="h-3.5 w-3.5 text-amber-400" />
          MCP Bridge for Cursor &amp; Claude Code
        </div>
        <p className="text-[10px] leading-relaxed text-slate-400">
          Export <code>vaultai-mcp-export.json</code> (auto-detected from <code>~/Downloads</code> or{' '}
          <code>~/vaultai-exports</code>) and run <code>npx -y vaultai-mcp</code> over local stdio.
        </p>
        <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={mcpRedactSecrets}
            onChange={(e) => setMcpRedactSecrets(e.target.checked)}
            className="rounded border-slate-700 bg-slate-950 text-emerald-500"
          />
          Redact API keys &amp; PII before MCP export
        </label>
        <button
          type="button"
          onClick={() => void handleExportMcpSnapshot()}
          className="flex w-full items-center justify-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-500/25"
        >
          <Download className="h-3.5 w-3.5" />
          {entitlements.isPro
            ? 'Export All Vault for MCP (vaultai-mcp-export.json)'
            : 'Export MCP Snapshot (Free: up to 3 threads · Pro: Full Vault)'}
        </button>
        <button
          type="button"
          onClick={() => void handleSyncMcpToFolder(false)}
          className="flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-700 bg-slate-800 px-3 py-1.5 text-[11px] font-medium text-slate-100 hover:bg-slate-700"
        >
          <FolderSync className="h-3.5 w-3.5 text-amber-300" />
          {linkedMcpDirName
            ? `1-Click Sync MCP .json to "${linkedMcpDirName}"`
            : 'Sync MCP .json Directly to Local Folder (~/vaultai-exports)'}
        </button>
        {linkedMcpDirName && (
          <div className="flex items-center justify-end gap-2 text-[10px] text-slate-400">
            <button
              type="button"
              onClick={() => void handleSyncMcpToFolder(true)}
              className="text-amber-300 hover:underline"
            >
              Change MCP folder
            </button>
            <button
              type="button"
              onClick={() => {
                void clearPersistedSyncDirectory(MCP_DIR_HANDLE_KEY).then(() =>
                  setLinkedMcpDirName(null),
                );
              }}
              className="text-slate-400 hover:underline"
            >
              Unlink
            </button>
          </div>
        )}
        <pre className="overflow-x-auto rounded border border-slate-800 bg-slate-950 p-2 font-mono text-[10px] text-slate-300">
{`{
  "mcpServers": {
    "vaultai": {
      "command": "npx",
      "args": ["-y", "vaultai-mcp"],
      "env": { "VAULTAI_EXPORT_DIR": "~/vaultai-exports" }
    }
  }
}`}
        </pre>
      </section>

      {/* Zero-Knowledge Encrypted Backup & Restore */}
      <section className="rounded-lg border border-slate-800 bg-slate-900/70 p-3 space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
          <Lock className="h-3.5 w-3.5 text-sky-400" />
          Encrypted Backup &amp; Restore (AES-256-GCM)
        </div>
        <input
          type="password"
          value={backupPassphrase}
          onChange={(e) => setBackupPassphrase(e.target.value)}
          placeholder="Passphrase (min 8 chars)…"
          className="w-full rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
        />
        <button
          type="button"
          disabled={backupPassphrase.length < 8}
          onClick={() => void handleEncryptedBackup()}
          className="flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-100 hover:bg-slate-700 disabled:opacity-40"
        >
          <Download className="h-3.5 w-3.5" /> Export Encrypted Vault
        </button>
        <label className="block text-[10px] text-slate-400 pt-1">
          Restore from <code>.enc.json</code>:
          <input
            type="file"
            accept=".json"
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void handleRestoreEncrypted(f);
            }}
            className="mt-1 block w-full text-[11px] text-slate-300 file:mr-2 file:rounded file:border-0 file:bg-slate-800 file:px-2 file:py-0.5 file:text-[10px] file:text-slate-100"
          />
        </label>
      </section>

      {/* Notion & BYOK Local Config */}
      <section className="rounded-lg border border-slate-800 bg-slate-900/70 p-3 space-y-2">
        <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-200">
          <span className="flex items-center gap-1.5">
            <Database className="h-3.5 w-3.5 text-slate-400" />
            Notion (Pro) &amp; BYOK AI Keys (Free)
          </span>
          {!entitlements.canPushToNotion && (
            <span className="rounded border border-blue-500/40 bg-blue-500/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-blue-300">
              Notion: Pro
            </span>
          )}
        </div>
        <div className="space-y-1.5">
          <input
            type="password"
            value={notionToken}
            onChange={(e) => setNotionToken(e.target.value)}
            placeholder="Notion Integration Token (secret_… / ntn_…)"
            className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-slate-100"
          />
          <input
            type="text"
            value={notionDbId}
            onChange={(e) => setNotionDbId(e.target.value)}
            placeholder="Notion Database ID"
            className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-slate-100"
          />
          <button
            type="button"
            onClick={() => void handleSaveNotion()}
            className="w-full rounded border border-slate-700 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-800"
          >
            Save Notion Config
          </button>
        </div>

        <div className="pt-2 border-t border-slate-800 space-y-1.5">
          <div className="flex gap-1.5">
            <select
              value={byokProvider}
              onChange={(e) => setByokProvider(e.target.value as ByokProvider)}
              className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-slate-200"
            >
              <option value="gemini">Gemini API</option>
              <option value="openai">OpenAI API</option>
            </select>
            <input
              type="password"
              value={byokKey}
              onChange={(e) => setByokKey(e.target.value)}
              placeholder="BYOK API Key"
              className="flex-1 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-slate-100"
            />
          </div>
          <button
            type="button"
            onClick={() => void handleSaveByok()}
            className="w-full rounded border border-slate-700 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-800"
          >
            Save BYOK Key
          </button>
          <p className="text-[10px] text-slate-400">
            Enables 1-click &quot;AI Tag&quot; inside any chat and &quot;AI Semantic&quot; search in the vault (calls your chosen API directly).
          </p>
        </div>
      </section>

      {message && (
        <p className="flex items-center gap-1 text-[11px] text-emerald-400">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> {message}
        </p>
      )}
      {error && <p className="text-[11px] text-rose-400">{error}</p>}
    </div>
  );
}
