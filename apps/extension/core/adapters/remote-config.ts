import { RemoteSelectorResponseSchema } from '../security/sanitize';
import {
  REMOTE_SELECTORS_KEY,
  type CachedSelectorConfig,
} from './selector-cache';
import type { SelectorMap } from './types';

export { getEffectiveSelectorMap, type CachedSelectorConfig } from './selector-cache';

const DEFAULT_ENDPOINT =
  import.meta.env.VITE_SELECTOR_CONFIG_URL ||
  'https://vaultai-worker-prod.contact-priyanshushekhar.workers.dev/v1/selectors';

/**
 * Fetches passive CSS selector JSON from Cloudflare Worker (zero executable code,
 * MV3 compliant), validates strictly with Zod, and caches in chrome.storage.local.
 */
export async function syncRemoteSelectorConfig(
  endpoint: string = DEFAULT_ENDPOINT,
): Promise<CachedSelectorConfig | null> {
  try {
    const res = await fetch(endpoint, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;

    const rawJson: unknown = await res.json();
    const parsed = RemoteSelectorResponseSchema.safeParse(rawJson);
    if (!parsed.success) {
      return null;
    }

    const cached: CachedSelectorConfig = {
      version: parsed.data.version,
      fetchedAt: new Date().toISOString(),
      selectors: parsed.data.selectors as SelectorMap,
    };
    await chrome.storage.local.set({ [REMOTE_SELECTORS_KEY]: cached });
    return cached;
  } catch {
    return null;
  }
}
