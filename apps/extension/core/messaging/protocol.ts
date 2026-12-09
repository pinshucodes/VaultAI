import type {
  CapturedConversationInput,
  Conversation,
  PlatformId,
} from '../schema/conversation';

export type VaultMessage =
  | { type: 'GET_ACTIVE_TAB_STATUS' }
  | { type: 'CAPTURE_ACTIVE_TAB' }
  | { type: 'CAPTURE_CONVERSATION_FULL_SCROLL' }
  | { type: 'EXTRACT_CONVERSATION'; fullScroll?: boolean }
  | { type: 'START_MANUAL_PICKER' }
  | { type: 'SHOW_CAPTURE_TOAST'; ok: boolean; message: string }
  | { type: 'UPSERT_CONVERSATION_DIRECT'; payload: CapturedConversationInput; isPartial?: boolean };

export interface ActiveTabStatusResponse {
  ok: true;
  supported: boolean;
  platform: PlatformId | null;
  url: string | null;
  title: string | null;
}

export interface ExtractConversationResponse {
  ok: true;
  payload: CapturedConversationInput;
  potentiallyTruncated?: boolean;
  isPartial?: boolean;
}

export interface CaptureActiveTabResponse {
  ok: true;
  conversation: Conversation;
  isNew: boolean;
  potentiallyTruncated?: boolean;
  isPartial?: boolean;
}

export interface AckResponse {
  ok: true;
}

export interface ErrorResponse {
  ok: false;
  error: string;
}

export type VaultResponse =
  | ActiveTabStatusResponse
  | ExtractConversationResponse
  | CaptureActiveTabResponse
  | AckResponse
  | ErrorResponse;

const PLATFORM_HOSTNAME_MAP: ReadonlyMap<string, PlatformId> = new Map([
  ['chatgpt.com', 'chatgpt'],
  ['claude.ai', 'claude'],
  ['gemini.google.com', 'gemini'],
  ['chat.deepseek.com', 'deepseek'],
  ['www.perplexity.ai', 'perplexity'],
  ['perplexity.ai', 'perplexity'],
  ['grok.com', 'grok'],
  ['notebooklm.google.com', 'notebooklm'],
]);

export function detectSupportedPlatform(url: string | undefined): PlatformId | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return null;
    return PLATFORM_HOSTNAME_MAP.get(parsed.hostname.toLowerCase()) ?? null;
  } catch {
    return null;
  }
}
