import { z } from 'zod';

/**
 * Allows only safe http/https URLs to prevent javascript: / data: XSS injection.
 */
export function sanitizeHttpUrl(rawUrl: string): string {
  try {
    const trimmed = (rawUrl || '').trim();
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '#';
  } catch {
    return '#';
  }
}

/**
 * Prevents ZIP Slip / path traversal by stripping directory separators,
 * control characters, and leading dots from extracted filenames,
 * and neutralizes Windows reserved device names (CON, PRN, AUX, NUL, COM1-9, LPT1-9).
 */
export function sanitizeArchiveFilename(rawName: string, fallback: string = 'snippet.txt'): string {
  const base = (rawName || '').split(/[\\/]/).pop() ?? '';
  let cleaned = base
    .replace(/^\.+/, '')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 100);

  if (/^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\..*)?$/i.test(cleaned)) {
    cleaned = `_${cleaned}`;
  }

  return cleaned || fallback;
}

const SelectorArraySchema = z.array(z.string().min(1).max(200)).max(10);

export const PlatformSelectorsSchema = z.object({
  turnContainer: SelectorArraySchema.optional(),
  userTurn: SelectorArraySchema.optional(),
  assistantTurn: SelectorArraySchema.optional(),
  messageBody: SelectorArraySchema.optional(),
  title: SelectorArraySchema.optional(),
  modelBadge: SelectorArraySchema.optional(),
});

export const RemoteSelectorResponseSchema = z.object({
  version: z.string().min(1).max(64),
  selectors: z.record(z.string(), PlatformSelectorsSchema),
});
