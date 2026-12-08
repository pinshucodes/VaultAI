import { z } from 'zod';
import { generateUuidV7 } from '../schema/conversation';
import {
  PROMPTS_STORAGE_KEY,
  listPrompts,
  type PromptTemplate,
} from './template';

export {
  extractTemplateVariables,
  listPrompts,
  renderPromptTemplate,
  type PromptTemplate,
} from './template';

export const PromptTemplateSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1).max(100),
  shortcut: z.string().regex(/^[a-z0-9_-]{2,32}$/),
  body: z.string().min(1).max(10_000),
  tags: z.array(z.string().min(1)).default([]),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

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
