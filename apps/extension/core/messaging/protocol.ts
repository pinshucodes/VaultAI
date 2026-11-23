import type {
  CapturedConversationInput,
  Conversation,
  PlatformId,
} from '../schema/conversation';

export type VaultMessage =
  | { type: 'GET_ACTIVE_TAB_STATUS' }
  | { type: 'CAPTURE_ACTIVE_TAB' }
  | { type: 'EXTRACT_CONVERSATION' }
  | { type: 'START_MANUAL_PICKER' }
  | { type: 'UPSERT_CONVERSATION_DIRECT'; payload: CapturedConversationInput };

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
}

export interface CaptureActiveTabResponse {
  ok: true;
  conversation: Conversation;
  isNew: boolean;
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

export function detectSupportedPlatform(url: string | undefined): PlatformId | null {
  if (!url) return null;
  if (url.startsWith('https://chatgpt.com')) return 'chatgpt';
  if (url.startsWith('https://claude.ai')) return 'claude';
  if (url.startsWith('https://gemini.google.com')) return 'gemini';
  if (url.startsWith('https://chat.deepseek.com')) return 'deepseek';
  if (url.startsWith('https://www.perplexity.ai') || url.startsWith('https://perplexity.ai')) {
    return 'perplexity';
  }
  if (url.startsWith('https://grok.com')) return 'grok';
  if (url.startsWith('https://notebooklm.google.com')) return 'notebooklm';
  return null;
}
