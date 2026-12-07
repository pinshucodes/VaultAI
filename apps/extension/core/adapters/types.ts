import type { CapturedConversationInput, Message, PlatformId } from '../schema/conversation';

export interface PlatformSelectors {
  turnContainer: string[];
  userTurn: string[];
  assistantTurn: string[];
  messageBody: string[];
  title: string[];
  modelBadge: string[];
}

export type SelectorMap = Partial<Record<PlatformId, PlatformSelectors>>;

export interface ConversationMetadata {
  externalId: string;
  url: string;
  title: string;
  model: string | null;
}

export interface PlatformAdapter {
  readonly platform: PlatformId;
  matchesUrl(url: string): boolean;
  detectConversation(doc: Document, url: string, overrides?: Partial<PlatformSelectors>): boolean;
  getMetadata(doc: Document, url: string, overrides?: Partial<PlatformSelectors>): ConversationMetadata;
  extractMessages(doc: Document, overrides?: Partial<PlatformSelectors>): Message[];
  capture(doc: Document, url: string, overrides?: Partial<PlatformSelectors>): CapturedConversationInput;
  watchDomChanges?(doc: Document, onChange: () => void): () => void;
}
