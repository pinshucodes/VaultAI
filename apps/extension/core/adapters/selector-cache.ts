import { DEFAULT_SELECTOR_MAP, mergeRemoteSelectorMap } from './selectors';
import type { SelectorMap } from './types';

export const REMOTE_SELECTORS_KEY = 'vaultai_remote_selectors_v1';

export interface CachedSelectorConfig {
  version: string;
  fetchedAt: string;
  selectors: SelectorMap;
}

export async function getEffectiveSelectorMap(): Promise<SelectorMap> {
  try {
    const stored = await chrome.storage.local.get(REMOTE_SELECTORS_KEY);
    const cached = stored[REMOTE_SELECTORS_KEY] as CachedSelectorConfig | undefined;
    return mergeRemoteSelectorMap(DEFAULT_SELECTOR_MAP, cached?.selectors);
  } catch {
    return DEFAULT_SELECTOR_MAP;
  }
}
