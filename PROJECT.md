# Project: VaultAI Production Resilience & Hardening
# Scope: Full Codebase (apps/extension, apps/worker, apps/web, apps/mcp-server)

## Architecture
- `apps/extension` (`vaultai-extension`): Chrome & Edge Manifest V3 extension built with WXT, React 19, TypeScript (strict), Tailwind CSS, Dexie.js, MiniSearch, Turndown, KaTeX, JSZip, and Zod.
  - `core/adapters/`: Platform-specific conversation capture adapters (ChatGPT, Claude, Gemini, DeepSeek, Perplexity, Grok, NotebookLM, and Universal Structural Fallback).
  - `core/content/`: Content scripts, registration runtime, auto-index MutationObserver, and manual container picker.
  - `core/storage/`: Local Dexie.js database (`VaultDatabase`), schema migrations, atomic transactions, and repositories.
  - `core/search/`: MiniSearch in-memory search indexer (`VaultSearchEngine`) with IndexedDB persistence snapshot.
  - `core/exporters/`: Multi-format conversation export engine (Markdown, JSON, HTML, Context Handoff, Code ZIP, Print-to-PDF).
  - `core/security/`: Secret masking (`redactor.ts`), URL sanitization (`sanitize.ts`), and vault AES-256-GCM encryption.
  - `entrypoints/background.ts`: MV3 background service worker, messaging router, and active tab status coordinator.
  - `entrypoints/sidepanel/`: React 19 side panel UI application and state machine.
- `apps/worker` (`vaultai-worker`): Cloudflare Worker serving passive MV3 `selector-map.json` (`GET /v1/selectors`) and broken platform reporting.
- `apps/web` (`vaultai-web`): Next.js 15 marketing site, pricing, privacy, and guides.
- `apps/mcp-server` (`vaultai-mcp`): Local stdio Model Context Protocol server exposing `search_vault`, `get_thread`, and `get_code_artifacts`.

## Code Layout & Exclusive File Ownership
- **Milestone 1 (M1 - Adapters & DOM Extraction)**:
  - `apps/extension/core/adapters/chatgpt.ts`
  - `apps/extension/core/adapters/claude.ts`
  - `apps/extension/core/adapters/gemini.ts`
  - `apps/extension/core/adapters/deepseek.ts`
  - `apps/extension/core/adapters/notebooklm.ts` (new)
  - `apps/extension/core/adapters/selectors.ts`
  - `apps/extension/core/adapters/dom-utils.ts`
  - `apps/extension/core/normalizer/markdown.ts`
  - `apps/extension/core/content/register-adapter.ts`
  - `apps/extension/entrypoints/notebooklm.content.ts` (new)
  - `apps/extension/tests/fixtures/*` (new sample fixtures)
  - `apps/extension/tests/unit/adapters.test.ts`
- **Milestone 2 (M2 - MV3 Lifecycle, Storage & MiniSearch)**:
  - `apps/extension/entrypoints/background.ts`
  - `apps/extension/core/storage/db.ts`
  - `apps/extension/core/search/indexer.ts`
  - `apps/extension/core/importers/official-export.ts`
  - `apps/extension/tests/unit/storage.test.ts`
  - `apps/extension/tests/unit/search.test.ts`
- **Milestone 3 (M3 - Exporters, Security, UI & MV3 Invariants)**:
  - `apps/extension/core/exporters/code-extractor.ts`
  - `apps/extension/core/exporters/print-job.ts`
  - `apps/extension/entrypoints/print/PrintView.tsx`
  - `apps/extension/core/integrations/notion.ts`
  - `apps/extension/core/exporters/context-handoff.ts`
  - `apps/extension/core/security/redactor.ts`
  - `apps/extension/entrypoints/sidepanel/App.tsx`
  - `apps/extension/core/content/quick-save.ts`
  - `apps/extension/core/content/manual-picker.ts`
  - `apps/extension/scripts/audit-mv3.mjs`
  - `package.json`
  - `apps/extension/tests/unit/security.test.ts`
  - `apps/extension/tests/unit/export.test.ts`
- **Milestone 4 (M4 - E2E Testing Track)**:
  - `TEST_INFRA.md`
  - `TEST_READY.md`
  - `apps/extension/tests/e2e/*`
- **Milestone 5 (M5 - Release Gate)**:
  - Release check verification across all monorepo packages.

## Feature Inventory
| # | Feature | Description | Milestone | Source |
|---|---------|-------------|-----------|--------|
| 1 | ChatGPT `/share/*` Support | Extract canonical IDs from `/share/*` in `chatgpt.ts` to prevent duplicate/fragmented records | M1 | R1 Survey |
| 2 | ChatGPT Turn Deduplication | Deduplicate nested role containers in `extractMessages` across modern DOM layouts | M1 | R1 Survey |
| 3 | ChatGPT Code & Math Resilience | Filter UI copy buttons from code snippets; preserve inline/display KaTeX and tables | M1 | R1 Survey |
| 4 | Claude Container Fallbacks | Query `turnContainer` to preserve document sequence when assistant Tailwind classes are obfuscated | M1 | R1 Survey |
| 5 | Claude Streaming End Handling | Detect turns after `[data-is-streaming]` is stripped using permanent turn containers | M1 | R1 Survey |
| 6 | Claude Role Parity Synchronization | Use `messages.length % 2 === 0` instead of element index to prevent inverted user/assistant roles | M1 | R1 Survey |
| 7 | Gemini Selector Resilience | Elevate `.query-text`, `message-content`, `.response-content` to `userTurn`/`assistantTurn` | M1 | R1 Survey |
| 8 | DeepSeek Reasoning Isolation | Support `div[class*="reasoning"]`; clone and isolate reasoning blocks from response body | M1 | R1 Survey |
| 9 | DeepSeek Expanded URL Regex | Support direct `/chat/<id>` routes alongside `/a/chat/s/<id>` in `deepseek.ts` | M1 | R1 Survey |
| 10 | NotebookLM Platform Support | Implement `NotebookLMAdapter`, selectors, content script entrypoint, and UI badge | M1 | R1 Survey |
| 11 | Universal Structural Fallback | Implement `extractStructuralFallback` (`<article>`, `<section>`, `<ol>`, body text) in `dom-utils.ts` | M1 | R1 Survey |
| 12 | Interactive Picker Prompt | Display actionable `Pick ⌖` button inside side panel error banner when turn detection fails | M1 | R1 Survey |
| 13 | Service Worker Async Safety | Wrap `GET_ACTIVE_TAB_STATUS` in `try / catch` to ensure `sendResponse` is always invoked | M2 | R2 Survey |
| 14 | Tab Connection Error Recovery | Intercept `"Could not establish connection"` and provide actionable refresh guidance | M2 | R2 Survey |
| 15 | Robust `getActiveTab()` | Query `{ active: true, lastFocusedWindow: true }` first with `try / catch` returning `null` on failure | M2 | R2 Survey |
| 16 | Storage Quota Handling | Wrap Dexie/MiniSearch writes with graceful `QuotaExceededError` detection and user alert | M2 | R3 Survey |
| 17 | MiniSearch Cache Invalidation | Check `database.meta` `updatedAt` in `ensureLoaded()` to invalidate stale cache across contexts | M2 | R3 Survey |
| 18 | MiniSearch Technical Tokenization | Custom tokenizer preserving `C++`, `C#`, `\frac`, LaTeX commands, and code operators | M2 | R3 Survey |
| 19 | Search Body Deduplication & Debounced Persist | Prevent duplicate code text in `toIndexedDoc`; debounce `persist()` by 1000ms | M2 | R3 Survey |
| 20 | Optimized Tag Retrieval | Use `database.conversations.orderBy('tags').uniqueKeys()` in `listAllTags` | M2 | R3 Survey |
| 21 | Code ZIP Secret Redaction | Honor `redactSecrets: true` in `code-extractor.ts` and `vaultai-manifest.json` | M3 | R4 Survey |
| 22 | Print-to-PDF Secret Redaction | Pass `redactSecrets` through `PdfPrintJob` and mask secrets in `PrintView.tsx` | M3 | R4 Survey |
| 23 | Notion Export Secret Redaction | Pass conversation through `redactConversation()` when `redactSecrets: true` in `notion.ts` | M3 | R4 Survey |
| 24 | Context Handoff Injection Defense | Dynamic N+1 backtick fencing, sanitize title newlines, sanitize URLs with `sanitizeHttpUrl` | M3 | R4 Survey |
| 25 | AWS STS Temporary Key Redaction | Expand AWS key regex in `redactor.ts` to include `ASIA...`, `ABIA`, `ACCA` | M3 | R4 Survey |
| 26 | ZIP Decompression Bomb Guard | Verify total uncompressed entry size before extracting archives in `official-export.ts` | M3 | R4 Survey |
| 27 | Side Panel Tab Switch Sync | Add `chrome.tabs.onActivated` and `onUpdated` listeners to clear stale errors and refresh status | M3 | R5 Survey |
| 28 | Auto-Index Observer Cleanup | Add `pagehide`, `beforeunload`, and SPA route navigation cleanup in `quick-save.ts` | M3 | R5 Survey |
| 29 | Manual Picker Shadow DOM Fix | Use `event.composedPath()` in `manual-picker.ts` so Cancel button dismisses without capture | M3 | R5 Survey |
| 30 | Strict Content Script Sender Validation | Check `sender.id !== chrome.runtime.id` (rejecting undefined/null) in content scripts | M3 | R6 Survey |
| 31 | Windows NTFS Release Script Fix | Streamline `release:check` in `package.json` to avoid back-to-back build/zip font asset lock | M3 | R6 Survey |
| 32 | Opaque-Box E2E Testing Suite | Multi-tier test suite (Tiers 1-4) published via `TEST_READY.md` covering all features | M4 | Dual Track |
| 33 | Monorepo Release Gate Pass | Full automated verification (`typecheck`, `test`, `audit:mv3`, `zip:ext`, `zip:edge`) | M5 | Verification |

## Milestones
| # | Name | Scope | Dependencies | Status |
|---|------|-------|-------------|--------|
| M1 | Platform Adapters & Universal Fallback | Features 1–12 (R1) | none | DONE |
| M2 | MV3 Lifecycle, Storage & Search Concurrency | Features 13–20 (R2, R3) | none | DONE |
| M3 | Exporters, Security, UI & MV3 Invariants | Features 21–31 (R4, R5, R6) | none | DONE |
| M4 | Comprehensive E2E Testing Track | Feature 32 (Tiers 1–4, TEST_READY.md) | none | DONE |
| M5 | Release Verification & Gate Validation | Feature 33 (Full Gate) | M1, M2, M3, M4 | DONE |

## Interface Contracts
### `apps/extension/core/adapters/dom-utils.ts` ↔ Adapters & Content Scripts
```typescript
export function extractStructuralFallback(doc: Document): Message[];
export function extractCodeBlocks(container: Element): CodeBlock[];
export function elementToMarkdown(element: Element): string;
```

### `apps/extension/core/exporters/code-extractor.ts` ↔ UI Components
```typescript
export interface ExtractArtifactsOptions {
  redactSecrets?: boolean;
  redactionOptions?: RedactionOptions;
}
export function extractConversationArtifacts(
  conversation: Conversation,
  options?: ExtractArtifactsOptions,
): ExtractedArtifact[];
export function buildArtifactsZipBlob(
  conversation: Conversation,
  artifacts: ExtractedArtifact[],
  options?: ExtractArtifactsOptions,
): Promise<{ blob: Blob; filename: string }>;
```

### `apps/extension/core/exporters/print-job.ts` ↔ Print View
```typescript
export interface PdfPrintJob {
  conversationId: string;
  selectedMessageIds: string[];
  theme: PdfTheme;
  pageSize: PdfPageSize;
  includeToc: boolean;
  pageBreakPerPrompt: boolean;
  includeWatermark: boolean;
  redactSecrets?: boolean;
  createdAt: string;
}
```

### `apps/extension/core/search/indexer.ts` ↔ Dexie & Background
```typescript
export class VaultSearchEngine {
  constructor(database?: VaultDatabase);
  ensureLoaded(): Promise<MiniSearch<IndexedDocument>>;
  upsertDocument(conversation: Conversation): Promise<void>;
  removeDocument(id: string): Promise<void>;
  search(query: string, options?: VaultSearchOptions): Promise<SearchResultItem[]>;
}
```
