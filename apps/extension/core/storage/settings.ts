export interface VaultSettings {
  autoIndexEnabled: boolean;
  showQuickSaveButton: boolean;
  defaultIncludeFrontmatter: boolean;
  slashCommandsEnabled: boolean;
  obsidianVaultName: string;
  obsidianFolderPrefix: string;
}

export const DEFAULT_SETTINGS: VaultSettings = {
  autoIndexEnabled: false,
  showQuickSaveButton: true,
  defaultIncludeFrontmatter: true,
  slashCommandsEnabled: true,
  obsidianVaultName: '',
  obsidianFolderPrefix: '',
};

export const SETTINGS_KEY = 'vaultai_settings_v1';

export async function getSettings(): Promise<VaultSettings> {
  try {
    const result = await chrome.storage.local.get(SETTINGS_KEY);
    const saved = result[SETTINGS_KEY] as Partial<VaultSettings> | undefined;
    return { ...DEFAULT_SETTINGS, ...(saved ?? {}) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

let settingsWriteChain: Promise<unknown> = Promise.resolve();
let activeSettingsWrites = 0;

export function hasPendingSettingsWrites(): boolean {
  return activeSettingsWrites > 0;
}

export async function updateSettings(
  patch: Partial<VaultSettings>,
): Promise<VaultSettings> {
  activeSettingsWrites += 1;
  const run = settingsWriteChain
    .then(async () => {
      const current = await getSettings();
      const next: VaultSettings = { ...current, ...patch };
      await chrome.storage.local.set({ [SETTINGS_KEY]: next });
      return next;
    })
    .finally(() => {
      activeSettingsWrites = Math.max(0, activeSettingsWrites - 1);
    });
  settingsWriteChain = run.catch(() => undefined);
  return run;
}
