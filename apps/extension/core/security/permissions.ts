import type { ByokProvider } from '../ai/byok';

export const NOTION_HOST_ORIGIN = 'https://api.notion.com/*';
export const OPENAI_HOST_ORIGIN = 'https://api.openai.com/*';
export const GEMINI_HOST_ORIGIN = 'https://generativelanguage.googleapis.com/*';
export const DODO_HOST_ORIGIN = 'https://live.dodopayments.com/*';

export function getByokHostOrigin(provider: ByokProvider): string {
  return provider === 'gemini' ? GEMINI_HOST_ORIGIN : OPENAI_HOST_ORIGIN;
}

/**
 * Read-only optional host permission check (safe outside user click gestures).
 */
export async function hasOptionalHostPermission(origin: string): Promise<boolean> {
  if (typeof chrome === 'undefined' || !chrome.permissions?.contains) {
    return true;
  }
  try {
    return await chrome.permissions.contains({ origins: [origin] });
  } catch {
    return false;
  }
}

/**
 * Requests an optional host permission directly from a synchronous user click
 * handler WITHOUT a preceding `chrome.permissions.contains()` await so Chrome's
 * transient user activation gesture is preserved. Chrome returns `true`
 * immediately without prompting if already granted.
 */
export async function requestOptionalHostPermission(
  origin: string,
  featureLabel: string,
): Promise<void> {
  if (typeof chrome === 'undefined' || !chrome.permissions?.request) {
    return;
  }

  const granted = await chrome.permissions.request({ origins: [origin] });
  if (!granted) {
    throw new Error(
      `Host permission for ${origin} was declined. Allow access when prompted to use ${featureLabel}.`,
    );
  }
}

/**
 * Best-effort synchronous-gesture optional permission request for CORS-capable
 * origins (e.g. Dodo Payments license endpoints). Returns whether permission
 * was granted without throwing if declined or unsupported in test environments.
 */
export async function tryRequestOptionalHostPermission(origin: string): Promise<boolean> {
  if (typeof chrome === 'undefined' || !chrome.permissions?.request) {
    return true;
  }
  try {
    return await chrome.permissions.request({ origins: [origin] });
  } catch {
    return false;
  }
}

/**
 * Backwards-compatible alias for `requestOptionalHostPermission`.
 */
export const ensureOptionalHostPermission = requestOptionalHostPermission;
