export interface PromptTemplate {
  id: string;
  title: string;
  shortcut: string;
  body: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export const PROMPTS_STORAGE_KEY = 'vaultai_prompt_library_v1';

const SHORTCUT_REGEX = /^[a-z0-9_-]{2,32}$/;

function isIsoDateString(value: unknown): value is string {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value));
}

function normalizePromptTemplate(raw: unknown): PromptTemplate | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.id !== 'string' || obj.id.length < 1) return null;
  if (typeof obj.title !== 'string' || obj.title.length < 1 || obj.title.length > 100) return null;
  if (typeof obj.shortcut !== 'string' || !SHORTCUT_REGEX.test(obj.shortcut)) return null;
  if (typeof obj.body !== 'string' || obj.body.length < 1 || obj.body.length > 10_000) return null;
  if (!isIsoDateString(obj.createdAt) || !isIsoDateString(obj.updatedAt)) return null;

  let tags: string[] = [];
  if (obj.tags !== undefined) {
    if (!Array.isArray(obj.tags) || !obj.tags.every((t) => typeof t === 'string' && t.length >= 1)) {
      return null;
    }
    tags = obj.tags;
  }

  return {
    id: obj.id,
    title: obj.title,
    shortcut: obj.shortcut,
    body: obj.body,
    tags,
    createdAt: obj.createdAt,
    updatedAt: obj.updatedAt,
  };
}

export function extractTemplateVariables(template: string): string[] {
  const matches = template.matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g);
  return Array.from(new Set(Array.from(matches, (m) => m[1]!).filter(Boolean)));
}

export function renderPromptTemplate(
  template: string,
  values: Record<string, string>,
): string {
  return template.replace(
    /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g,
    (_match, key: string) => values[key] ?? `{{${key}}}`,
  );
}

export async function listPrompts(): Promise<PromptTemplate[]> {
  try {
    const stored = await chrome.storage.local.get(PROMPTS_STORAGE_KEY);
    const list = stored[PROMPTS_STORAGE_KEY];
    if (!Array.isArray(list)) return [];
    const normalized: PromptTemplate[] = [];
    for (const item of list) {
      const valid = normalizePromptTemplate(item);
      if (!valid) return [];
      normalized.push(valid);
    }
    return normalized;
  } catch {
    return [];
  }
}
