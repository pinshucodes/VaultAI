# VaultAI — System Architecture

## 1. End-to-End Extension Data Flow (Manifest V3)
1. **Host-Scoped Content Scripts (`apps/extension/entrypoints/content/*.content.ts`):** Six lightweight entrypoints (`chatgpt`, `claude`, `gemini`, `deepseek`, `perplexity`, `grok`) delegate to `registerPlatformContentScript()` (`core/content/register-adapter.ts`).
2. **Adapter + Normalization Layer (`core/adapters/*` + `core/normalizer/markdown.ts`):** Each `PlatformAdapter` extracts turns using semantic selectors (`core/adapters/selectors.ts`) merged with cached passive remote overrides (`core/adapters/remote-config.ts`). `htmlElementToMarkdown()` runs Turndown with GFM tables, KaTeX math annotations, DeepSeek reasoning blockquotes, and 4-backtick nested fence escaping.
3. **Canonical AST (`core/schema/conversation.ts`):** All captured conversations validate against `ConversationSchema` (Zod) with RFC 9562 time-ordered UUIDv7 IDs (`generateUuidV7()`).
4. **Background Service Worker (`entrypoints/background.ts`):**
   - Sets `chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })`.
   - Schedules 24-hour `chrome.alarms` for `syncRemoteSelectorConfig()` and `validateCachedLicense()`.
   - Routes `GET_ACTIVE_TAB_STATUS`, `CAPTURE_ACTIVE_TAB`, `UPSERT_CONVERSATION_DIRECT`, and `START_MANUAL_PICKER` with strict `sender.id` and tab-origin validation.
5. **Local Storage & Search (`core/storage/db.ts`, `core/search/indexer.ts`, `core/search/query-parser.ts`):**
   - **Dexie.js (`vaultai_local_db`):** Stores `conversations` (unique compound index `&[platform+externalId]`, multi-entry `*tags`, `folderId`, `updatedAt`, `pinned`, `hasCode`), `folders`, and `meta`. Re-capturing a thread updates messages while preserving user `folderId`, `tags`, `pinned`, and `createdAt`.
   - **MiniSearch (`VaultSearchEngine`):** Persists serialized JSON index snapshots inside Dexie `meta` (`minisearch_index_v1`), applies incremental `add()`/`replace()`/`discard()` mutations, and supports boolean operators (`platform:`, `tag:`, `lang:`, `has:code`, `has:bookmark`, `"exact phrase"`, `-exclude`).
6. **Side Panel UI & Print-Tab PDF Engine (`entrypoints/sidepanel/`, `entrypoints/print/`):**
   - `App.tsx` switches cleanly between the Vault List, `ConversationDetail.tsx`, `PromptsPanel.tsx`, `ComparePanel.tsx`, and `SettingsModal.tsx`.
   - PDF export writes a `PdfPrintJob` to `chrome.storage.local` (`core/exporters/print-job.ts`) and opens `print.html` (`entrypoints/print/PrintView.tsx`) in a full browser tab to avoid Side Panel print clipping, rendering KaTeX math across 3 CSS themes (`minimal`, `academic`, `dark-dev`).

## 2. Companion Workspace Apps
- **Cloudflare Worker (`apps/worker/src/index.ts`):** Stateless edge service with `staging` and `production` Wrangler environments (`wrangler.toml`) serving passive CSS selector JSON (`GET /v1/selectors`) and rate-limited issue reports (`POST /v1/report-broken`).
- **Next.js Marketing & SEO Site (`apps/web/`):** App Router site with Dodo Payments pricing (`app/page.tsx`), zero-telemetry Privacy Policy (`app/privacy/page.tsx`), Broken-Platform Reporter (`app/report/page.tsx`), dynamic `sitemap.ts`, and 4 static SEO guide pages (`app/guides/[slug]/page.tsx`).
- **Local MCP Server (`apps/mcp-server/src/index.ts`):** Standalone `stdio` MCP server reading exported VaultAI JSON files from `VAULTAI_EXPORT_DIR` (default `~/vaultai-exports`) and exposing `search_vault`, `get_thread`, and `get_code_artifacts` to local coding agents.
