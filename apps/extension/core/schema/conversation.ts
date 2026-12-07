import { z } from 'zod';

export const PlatformIdSchema = z.enum([
  'chatgpt',
  'claude',
  'gemini',
  'deepseek',
  'perplexity',
  'grok',
  'notebooklm',
]);

export type PlatformId = z.infer<typeof PlatformIdSchema>;

export const MessageRoleSchema = z.enum(['user', 'assistant', 'system']);
export type MessageRole = z.infer<typeof MessageRoleSchema>;

export const CodeBlockSchema = z.object({
  language: z.string().default('text'),
  code: z.string(),
  filename: z.string().optional(),
});
export type CodeBlock = z.infer<typeof CodeBlockSchema>;

export const MessageSchema = z.object({
  id: z.string().min(1),
  role: MessageRoleSchema,
  contentMarkdown: z.string(),
  timestamp: z.string().datetime(),
  codeBlocks: z.array(CodeBlockSchema).default([]),
  bookmarked: z.boolean().optional(),
});
export type Message = z.infer<typeof MessageSchema>;

export const ConversationSchema = z.object({
  id: z.string().min(1),
  platform: PlatformIdSchema,
  externalId: z.string().min(1),
  url: z
    .string()
    .url()
    .refine((val) => {
      try {
        const protocol = new URL(val).protocol;
        return protocol === 'https:' || protocol === 'http:';
      } catch {
        return false;
      }
    }, 'Conversation URL must use http or https protocol'),
  title: z.string().min(1).default('Untitled Conversation'),
  model: z.string().nullable().default(null),
  folderId: z.string().nullable().default(null),
  tags: z.array(z.string().min(1)).default([]),
  pinned: z.boolean().default(false),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  hasCode: z.boolean().default(false),
  messages: z.array(MessageSchema).min(1),
});
export type Conversation = z.infer<typeof ConversationSchema>;

export const CapturedConversationInputSchema = ConversationSchema.omit({
  id: true,
  folderId: true,
  tags: true,
  pinned: true,
  createdAt: true,
  updatedAt: true,
}).extend({
  capturedAt: z.string().datetime().optional(),
});
export type CapturedConversationInput = z.infer<typeof CapturedConversationInputSchema>;

export const FolderSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(80),
  parentId: z.string().nullable().default(null),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type Folder = z.infer<typeof FolderSchema>;

export const LicenseStateSchema = z.object({
  tier: z.enum(['free', 'pro', 'lifetime']).default('free'),
  licenseKey: z.string().nullable().default(null),
  instanceId: z.string().nullable().default(null),
  lastValidatedAt: z.string().datetime().nullable().default(null),
  graceExpiresAt: z.string().datetime().nullable().default(null),
});
export type LicenseState = z.infer<typeof LicenseStateSchema>;

export function generateUuidV7(nowMs: number = Date.now()): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);

  const ts = BigInt(nowMs);
  bytes[0] = Number((ts >> 40n) & 0xffn);
  bytes[1] = Number((ts >> 32n) & 0xffn);
  bytes[2] = Number((ts >> 24n) & 0xffn);
  bytes[3] = Number((ts >> 16n) & 0xffn);
  bytes[4] = Number((ts >> 8n) & 0xffn);
  bytes[5] = Number(ts & 0xffn);

  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x70;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;

  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function validateConversation(input: unknown): Conversation {
  return ConversationSchema.parse(input);
}
