import { z } from 'zod';
import { generateUuidV7 } from '../schema/conversation';

export const PromptTemplateSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1).max(100),
  shortcut: z.string().regex(/^[a-z0-9_-]{2,32}$/),
  body: z.string().min(1).max(10_000),
  tags: z.array(z.string().min(1)).default([]),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export type PromptTemplate = z.infer<typeof PromptTemplateSchema>;

const PROMPTS_STORAGE_KEY = 'vaultai_prompt_library_v1';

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
    const parsed = z.array(PromptTemplateSchema).safeParse(list);
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

export async function savePrompt(
  input: {
    title: string;
    shortcut: string;
    body: string;
    tags?: string[];
  },
  _options: { isPro?: boolean } = {},
): Promise<PromptTemplate> {
  const existing = await listPrompts();
  const normalizedShortcut = input.shortcut.trim().toLowerCase().replace(/^\/+/, '');

  const now = new Date().toISOString();
  const created = PromptTemplateSchema.parse({
    id: `prm_${generateUuidV7()}`,
    title: input.title.trim(),
    shortcut: normalizedShortcut,
    body: input.body,
    tags: input.tags ?? [],
    createdAt: now,
    updatedAt: now,
  });

  const deduped = existing.filter((p) => p.shortcut !== normalizedShortcut);
  await chrome.storage.local.set({
    [PROMPTS_STORAGE_KEY]: [created, ...deduped],
  });
  return created;
}

export async function deletePrompt(id: string): Promise<void> {
  const existing = await listPrompts();
  await chrome.storage.local.set({
    [PROMPTS_STORAGE_KEY]: existing.filter((p) => p.id !== id),
  });
}
