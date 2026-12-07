export interface VaultSettings {
  autoIndexEnabled: boolean;
  showQuickSaveButton: boolean;
  defaultIncludeFrontmatter: boolean;
  slashCommandsEnabled: boolean;
}

export const DEFAULT_SETTINGS: VaultSettings = {
  autoIndexEnabled: false,
  showQuickSaveButton: true,
  defaultIncludeFrontmatter: true,
  slashCommandsEnabled: true,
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

export async function updateSettings(
  patch: Partial<VaultSettings>,
): Promise<VaultSettings> {
  const current = await getSettings();
  const next: VaultSettings = { ...current, ...patch };
  await chrome.storage.local.set({ [SETTINGS_KEY]: next });
  return next;
}
