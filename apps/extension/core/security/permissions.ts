import type { ByokProvider } from '../ai/byok';

export const NOTION_HOST_ORIGIN = 'https://api.notion.com/*';
export const OPENAI_HOST_ORIGIN = 'https://api.openai.com/*';
export const GEMINI_HOST_ORIGIN = 'https://generativelanguage.googleapis.com/*';

export function getByokHostOrigin(provider: ByokProvider): string {
  return provider === 'gemini' ? GEMINI_HOST_ORIGIN : OPENAI_HOST_ORIGIN;
}

/**
 * Checks whether an optional host permission is already granted and requests it
 * on-demand via chrome.permissions.request(). Throws a clean error if declined.
 */
export async function ensureOptionalHostPermission(
  origin: string,
  featureLabel: string,
): Promise<void> {
  if (
    typeof chrome === 'undefined' ||
    !chrome.permissions?.contains ||
    !chrome.permissions?.request
  ) {
    return;
  }

  const alreadyGranted = await chrome.permissions.contains({ origins: [origin] });
  if (alreadyGranted) {
    return;
  }

  const granted = await chrome.permissions.request({ origins: [origin] });
  if (!granted) {
    throw new Error(
      `Host permission for ${origin} was declined. Allow access when prompted to use ${featureLabel}.`,
    );
  }
}
