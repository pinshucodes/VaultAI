import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  ExternalLink,
  KeyRound,
  Lock,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import {
  getByokConfig,
  saveByokConfig,
  type ByokProvider,
} from '@/core/ai/byok';
import {
  decryptVaultBackup,
  encryptVaultBackup,
} from '@/core/crypto/encrypted-backup';
import { triggerFileDownload } from '@/core/exporters/formats';
import { importOfficialExport } from '@/core/importers/official-export';
import {
  getNotionConfig,
  saveNotionConfig,
} from '@/core/integrations/notion';
import {
  DODO_CONFIG,
  activateLicenseKey,
  deactivateLicenseKey,
} from '@/core/licensing/dodo';
import type { VaultEntitlements } from '@/core/licensing/entitlements';
import type { LicenseState } from '@/core/schema/conversation';
import { vaultSearch } from '@/core/search/indexer';
import { db } from '@/core/storage/db';

interface SettingsModalProps {
  license: LicenseState;
  entitlements: VaultEntitlements;
  onLicenseChanged: (next: LicenseState) => void;
  onVaultImported: () => void;
  onClose: () => void;
}

export function SettingsModal({
  license,
  entitlements,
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
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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
  }, []);

  const handleActivate = async () => {
    setBusy(true);
    setError(null);
    setMessage(null);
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
    try {
      const next = await deactivateLicenseKey();
      onLicenseChanged(next);
      setKeyInput('');
      setMessage('Device deactivated. You can now activate another browser.');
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

  const handleSaveNotion = async () => {
    await saveNotionConfig({ token: notionToken, databaseId: notionDbId });
    setMessage('Saved Notion integration settings locally.');
  };

  const handleSaveByok = async () => {
    await saveByokConfig({ provider: byokProvider, apiKey: byokKey });
    setMessage(`Saved ${byokProvider.toUpperCase()} BYOK key locally.`);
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

      {!entitlements.isPro && (
        <section className="rounded-lg border border-blue-500/30 bg-blue-950/20 p-3 space-y-2.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-200">
            <Sparkles className="h-3.5 w-3.5 text-blue-400" />
            Upgrade to VaultAI Pro
          </div>
          <p className="text-[11px] leading-relaxed text-slate-300">
            Unlock Styled KaTeX PDFs, Code &amp; Artifact ZIP Extractor, Context Handoff,
            Notion Push, Encrypted Backup, and unlimited folders &amp; tags.
          </p>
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
                $69 / yr <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>
        </section>
      )}

      {/* Official ChatGPT / Claude Archive Importer */}
      <section className="rounded-lg border border-slate-800 bg-slate-900/70 p-3 space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
          <Upload className="h-3.5 w-3.5 text-emerald-400" />
          Import ChatGPT / Claude Archive
        </div>
        <p className="text-[10px] text-slate-400">
          Drop your official OpenAI or Anthropic data export <code>.zip</code> or{' '}
          <code>conversations.json</code> to index locally offline.
        </p>
        <input
          type="file"
          accept=".zip,.json"
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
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
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleDeactivate()}
            className="w-full rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300"
          >
            Deactivate This Browser
          </button>
        )}
        {license.graceExpiresAt && entitlements.isPro && (
          <p className="flex items-center gap-1 text-[10px] text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            Offline grace valid until {new Date(license.graceExpiresAt).toLocaleDateString()}
          </p>
        )}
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
              if (f) void handleRestoreEncrypted(f);
            }}
            className="mt-1 block w-full text-[11px] text-slate-300 file:mr-2 file:rounded file:border-0 file:bg-slate-800 file:px-2 file:py-0.5 file:text-[10px] file:text-slate-100"
          />
        </label>
      </section>

      {/* Notion & BYOK Local Config */}
      <section className="rounded-lg border border-slate-800 bg-slate-900/70 p-3 space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
          <Database className="h-3.5 w-3.5 text-slate-400" />
          Notion &amp; BYOK AI Keys (Stored Locally Only)
        </div>
        <div className="space-y-1.5">
          <input
            type="password"
            value={notionToken}
            onChange={(e) => setNotionToken(e.target.value)}
            placeholder="Notion Integration Token (secret_…)"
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
