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

export function normalizeVaultSettings(raw: unknown): VaultSettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_SETTINGS };
  }
  const obj = raw as Record<string, unknown>;
  return {
    autoIndexEnabled:
      typeof obj.autoIndexEnabled === 'boolean'
        ? obj.autoIndexEnabled
        : DEFAULT_SETTINGS.autoIndexEnabled,
    showQuickSaveButton:
      typeof obj.showQuickSaveButton === 'boolean'
        ? obj.showQuickSaveButton
        : DEFAULT_SETTINGS.showQuickSaveButton,
    defaultIncludeFrontmatter:
      typeof obj.defaultIncludeFrontmatter === 'boolean'
        ? obj.defaultIncludeFrontmatter
        : DEFAULT_SETTINGS.defaultIncludeFrontmatter,
    slashCommandsEnabled:
      typeof obj.slashCommandsEnabled === 'boolean'
        ? obj.slashCommandsEnabled
        : DEFAULT_SETTINGS.slashCommandsEnabled,
    obsidianVaultName:
      typeof obj.obsidianVaultName === 'string'
        ? obj.obsidianVaultName
        : DEFAULT_SETTINGS.obsidianVaultName,
    obsidianFolderPrefix:
      typeof obj.obsidianFolderPrefix === 'string'
        ? obj.obsidianFolderPrefix
        : DEFAULT_SETTINGS.obsidianFolderPrefix,
  };
}

export async function getSettings(): Promise<VaultSettings> {
  try {
    const result = await chrome.storage.local.get(SETTINGS_KEY);
    return normalizeVaultSettings(result[SETTINGS_KEY]);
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
