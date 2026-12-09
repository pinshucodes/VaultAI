import { z } from 'zod';
import type { Conversation } from '../schema/conversation';
import { redactSecretsAndPii } from '../security/redactor';
import { db, type VaultDatabase } from '../storage/db';

export type ByokProvider = 'gemini' | 'openai';

export interface ByokConfig {
  provider: ByokProvider;
  apiKey: string;
  embeddingModel?: string;
}

export const BYOK_STORAGE_KEY = 'vaultai_byok_config_v1';
export const GEMINI_EMBEDDING_MODEL = 'gemini-embedding-001';
export const GEMINI_TEXT_MODEL = 'gemini-3.5-flash-lite';
export const OPENAI_EMBEDDING_MODEL = 'text-embedding-3-small';
const EMBEDDING_META_PREFIX = 'byok_emb_v1:';
export const MAX_SEMANTIC_CANDIDATES = 50;
const MAX_NEW_EMBEDDINGS_PER_SEARCH = 50;
const EMBEDDING_CONCURRENCY = 4;

function resolveGeminiEmbeddingModel(config: ByokConfig): string {
  const override = config.embeddingModel?.trim().replace(/^models\//, '');
  return override || GEMINI_EMBEDDING_MODEL;
}

const ByokConfigSchema = z.object({
  provider: z.enum(['gemini', 'openai']),
  apiKey: z.string().trim().min(1),
  embeddingModel: z.string().trim().min(1).optional(),
});

const AutoTagResponseSchema = z.object({
  suggestedTitle: z.string().min(1).max(120),
  suggestedTags: z.array(z.string().min(1).max(32)).max(6),
});

export type AutoTagSuggestion = z.infer<typeof AutoTagResponseSchema>;

export async function getByokConfig(): Promise<ByokConfig | null> {
  try {
    const stored = await chrome.storage.local.get(BYOK_STORAGE_KEY);
    const parsed = ByokConfigSchema.safeParse(stored[BYOK_STORAGE_KEY]);
    if (!parsed.success) return null;
    const { provider, apiKey, embeddingModel } = parsed.data;
    return embeddingModel ? { provider, apiKey, embeddingModel } : { provider, apiKey };
  } catch {
    return null;
  }
}

export async function saveByokConfig(config: ByokConfig): Promise<void> {
  const embeddingModel = config.embeddingModel?.trim();
  await chrome.storage.local.set({
    [BYOK_STORAGE_KEY]: {
      provider: config.provider,
      apiKey: config.apiKey.trim(),
      ...(embeddingModel ? { embeddingModel } : {}),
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

export function buildEmbeddingInput(conversation: Conversation): string {
  const tagsLine = conversation.tags.length > 0 ? `Tags: ${conversation.tags.join(', ')}` : '';
  const bodyExcerpt = conversation.messages
    .slice(0, 8)
    .map((m) => `[${m.role}]: ${m.contentMarkdown.slice(0, 500)}`)
    .join('\n\n');
  const raw = [conversation.title, tagsLine, bodyExcerpt].filter(Boolean).join('\n');
  return redactSecretsAndPii(raw).text.slice(0, 4000);
}

/**
 * Generates an embedding vector using the user's own Gemini or OpenAI API key.
 * Secrets & PII are redacted before sending any text externally.
 */
export async function embedText(
  rawText: string,
  config: ByokConfig,
  fetchImpl: typeof fetch = fetch,
): Promise<number[]> {
  const safeText = redactSecretsAndPii(rawText).text.trim().slice(0, 6000);
  if (!safeText) {
    throw new Error('Cannot embed empty text.');
  }

  if (config.provider === 'gemini') {
    const modelId = resolveGeminiEmbeddingModel(config);
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:embedContent`;
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': config.apiKey,
      },
      body: JSON.stringify({
        model: `models/${modelId}`,
        content: { parts: [{ text: safeText }] },
      }),
    });
    if (!res.ok) throw new Error(`Gemini embedding request failed (HTTP ${res.status}).`);
    const json = (await res.json()) as { embedding?: { values?: unknown } };
    const values = json.embedding?.values;
    if (!Array.isArray(values) || values.length === 0) {
      throw new Error('Gemini returned an empty embedding vector.');
    }
    return values.map((v) => Number(v) || 0);
  }

  const res = await fetchImpl('https://api.openai.com/v1/embeddings', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: OPENAI_EMBEDDING_MODEL,
      input: safeText,
    }),
  });
  if (!res.ok) throw new Error(`OpenAI embedding request failed (HTTP ${res.status}).`);
  const json = (await res.json()) as { data?: Array<{ embedding?: unknown }> };
  const values = json.data?.[0]?.embedding;
  if (!Array.isArray(values) || values.length === 0) {
    throw new Error('OpenAI returned an empty embedding vector.');
  }
  return values.map((v) => Number(v) || 0);
}

const CachedEmbeddingRecordSchema = z.object({
  updatedAt: z.string().min(1),
  vector: z.array(z.number().finite()).min(1),
});

type CachedEmbeddingRecord = z.infer<typeof CachedEmbeddingRecordSchema>;

/**
 * Ranks conversations semantically against a natural-language query using
 * cached per-conversation embeddings in IndexedDB `meta` + BYOK embeddings.
 */
export async function semanticSearchConversations(
  query: string,
  candidates: Conversation[],
  config: ByokConfig,
  options: {
    fetchImpl?: typeof fetch;
    database?: VaultDatabase;
    topK?: number;
    onTruncated?: (info: { scanned: number; total: number }) => void;
  } = {},
): Promise<Array<{ conversation: Conversation; score: number }>> {
  const trimmedQuery = query.trim();
  if (!trimmedQuery || candidates.length === 0) return [];

  const fetchImpl = options.fetchImpl ?? fetch;
  const database = options.database ?? db;
  const topK = options.topK ?? 15;

  const queryVector = await embedText(trimmedQuery, config, fetchImpl);
  const modelId =
    config.provider === 'gemini'
      ? resolveGeminiEmbeddingModel(config)
      : OPENAI_EMBEDDING_MODEL;
  const scoped = candidates.slice(0, MAX_SEMANTIC_CANDIDATES);
  if (candidates.length > MAX_SEMANTIC_CANDIDATES) {
    options.onTruncated?.({
      scanned: MAX_SEMANTIC_CANDIDATES,
      total: candidates.length,
    });
  }
  const vectors: Array<{ conversationId: string; vector: number[] }> = [];
  const uncached: Array<{ conv: Conversation; metaKey: string; input: string }> = [];

  for (const conv of scoped) {
    const metaKey = `${EMBEDDING_META_PREFIX}${config.provider}:${modelId}:${conv.id}`;
    let vector: number[] | null = null;

    try {
      const cached = await database.meta.get(metaKey);
      const parsedCache = CachedEmbeddingRecordSchema.safeParse(cached?.value);
      if (
        parsedCache.success &&
        parsedCache.data.updatedAt === conv.updatedAt &&
        parsedCache.data.vector.length === queryVector.length
      ) {
        vector = parsedCache.data.vector;
      }
    } catch {
      // Fall back to fresh embedding if meta read fails
    }

    if (vector) {
      vectors.push({ conversationId: conv.id, vector });
    } else if (uncached.length < MAX_NEW_EMBEDDINGS_PER_SEARCH) {
      const input = buildEmbeddingInput(conv).trim();
      if (input) {
        uncached.push({ conv, metaKey, input });
      }
    }
  }

  let cursor = 0;
  const workerCount = Math.min(EMBEDDING_CONCURRENCY, uncached.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (cursor < uncached.length) {
        const idx = cursor;
        cursor += 1;
        const item = uncached[idx]!;
        const vector = await embedText(item.input, config, fetchImpl);
        vectors.push({ conversationId: item.conv.id, vector });
        try {
          await database.meta.put({
            key: item.metaKey,
            value: { updatedAt: item.conv.updatedAt, vector } satisfies CachedEmbeddingRecord,
            updatedAt: new Date().toISOString(),
          });
        } catch {
          // Non-fatal if cache write fails
        }
      }
    }),
  );

  const byId = new Map(scoped.map((c) => [c.id, c]));
  return rankBySemanticSimilarity(queryVector, vectors, topK)
    .filter((hit) => hit.score > 0)
    .map((hit) => ({
      conversation: byId.get(hit.conversationId)!,
      score: hit.score,
    }))
    .filter((entry) => Boolean(entry.conversation));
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
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_TEXT_MODEL}:generateContent`;
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': config.apiKey,
      },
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
