import { z } from 'zod';
import type { Conversation } from '../schema/conversation';
import { redactSecretsAndPii } from '../security/redactor';

export type ByokProvider = 'gemini' | 'openai';

export interface ByokConfig {
  provider: ByokProvider;
  apiKey: string;
}

const BYOK_STORAGE_KEY = 'vaultai_byok_config_v1';

const AutoTagResponseSchema = z.object({
  suggestedTitle: z.string().min(1).max(120),
  suggestedTags: z.array(z.string().min(1).max(32)).max(6),
});

export type AutoTagSuggestion = z.infer<typeof AutoTagResponseSchema>;

export async function getByokConfig(): Promise<ByokConfig | null> {
  try {
    const stored = await chrome.storage.local.get(BYOK_STORAGE_KEY);
    const cfg = stored[BYOK_STORAGE_KEY] as Partial<ByokConfig> | undefined;
    if ((cfg?.provider === 'gemini' || cfg?.provider === 'openai') && cfg?.apiKey) {
      return { provider: cfg.provider, apiKey: cfg.apiKey };
    }
    return null;
  } catch {
    return null;
  }
}

export async function saveByokConfig(config: ByokConfig): Promise<void> {
  await chrome.storage.local.set({
    [BYOK_STORAGE_KEY]: {
      provider: config.provider,
      apiKey: config.apiKey.trim(),
    },
  });
}

export async function clearByokConfig(): Promise<void> {
  await chrome.storage.local.remove(BYOK_STORAGE_KEY);
}

export function computeCosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    const va = a[i] ?? 0;
    const vb = b[i] ?? 0;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

export function rankBySemanticSimilarity(
  queryVector: number[],
  candidates: Array<{ conversationId: string; vector: number[] }>,
  topK: number = 10,
): Array<{ conversationId: string; score: number }> {
  return candidates
    .map((item) => ({
      conversationId: item.conversationId,
      score: computeCosineSimilarity(queryVector, item.vector),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

function parseAutoTagJson(rawText: string): AutoTagSuggestion {
  const unwrapped = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const parsed = JSON.parse(unwrapped || '{}') as {
    suggestedTitle?: unknown;
    suggestedTags?: unknown;
  };
  const title =
    typeof parsed.suggestedTitle === 'string' && parsed.suggestedTitle.trim()
      ? parsed.suggestedTitle.trim().slice(0, 120)
      : 'AI Tagged Conversation';
  const tags = Array.isArray(parsed.suggestedTags)
    ? parsed.suggestedTags
        .filter((t): t is string => typeof t === 'string')
        .map((t) => t.trim().toLowerCase().slice(0, 32))
        .filter(Boolean)
        .slice(0, 6)
    : [];
  return AutoTagResponseSchema.parse({
    suggestedTitle: title,
    suggestedTags: tags,
  });
}

/**
 * Calls the user's own Gemini or OpenAI API key directly from the browser
 * (zero VaultAI backend inference cost) to suggest a concise title and tags.
 */
export async function suggestTitleAndTags(
  conversation: Conversation,
  config: ByokConfig,
  fetchImpl: typeof fetch = fetch,
): Promise<AutoTagSuggestion> {
  const rawExcerpt = conversation.messages
    .slice(0, 6)
    .map((m) => `[${m.role}]: ${m.contentMarkdown.slice(0, 400)}`)
    .join('\n\n');
  const excerpt = redactSecretsAndPii(rawExcerpt).text;

  const prompt = [
    'Return ONLY valid JSON with keys "suggestedTitle" (concise, max 60 chars) and "suggestedTags" (array of 2-5 lowercase kebab-case tags).',
    'Conversation excerpt:',
    excerpt,
  ].join('\n\n');

  if (config.provider === 'gemini') {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(config.apiKey)}`;
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json' },
      }),
    });
    if (!res.ok) throw new Error(`Gemini BYOK request failed (HTTP ${res.status}).`);
    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}';
    return parseAutoTagJson(rawText);
  }

  const res = await fetchImpl('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'gpt-4o-mini',
      response_format: { type: 'json_object' },
      messages: [{ role: 'user', content: prompt }],
    }),
  });
  if (!res.ok) throw new Error(`OpenAI BYOK request failed (HTTP ${res.status}).`);
  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const rawText = json.choices?.[0]?.message?.content ?? '{}';
  return parseAutoTagJson(rawText);
}
