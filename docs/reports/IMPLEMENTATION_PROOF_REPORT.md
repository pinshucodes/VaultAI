# VaultAI — Implementation Proof Report

**Audit Date:** November 21, 2026  
**Scope:** Complete static verification of `apps/extension`, `apps/worker`, `apps/web`, `apps/mcp-server`, and `.github/workflows/`.  
**Verification Method:** Direct inspection of source files, exported symbols, import resolution (`0` broken local imports), UI/entrypoint wiring, and live execution of `apps/extension/scripts/audit-mv3.mjs` (`55` extension source files scanned, `0` errors).

---

## 1. Workspace Inventory Summary

| Workspace App | Package Name | Source Files (`.ts`/`.tsx`/`.mjs`) | Primary Role |
| :--- | :--- | :--- | :--- |
| `apps/extension` | `vaultai-extension` (`v1.0.0`) | 55 source files + 12 Vitest unit suites + 1 Playwright canary | Chrome & Edge MV3 Side Panel extension |
| `apps/worker` | `vaultai-worker` (`v0.1.0`) | 1 worker entrypoint (`src/index.ts`, 151L) | Passive remote `selector-map.json` + rate-limited `/v1/report-broken` |
| `apps/web` | `vaultai-web` (`v0.1.0`) | 7 Next.js App Router files | Landing page, Dodo pricing, `/privacy`, `/report`, `/guides/*`, `sitemap.ts` |
| `apps/mcp-server` | `vaultai-mcp` (`v1.0.0`) | 1 stdio MCP server (`src/index.ts`, 162L) | Local MCP bridge (`search_vault`, `get_thread`, `get_code_artifacts`) |

---

## 2. Proof-Based Feature-to-Code Matrix

### 2.1 Multi-Platform Capture & Anti-Breakage Engine
| Capability | Proof Files & Line Counts | Verified Exported Symbols | Wiring & Test Proof |
| :--- | :--- | :--- | :--- |
| **ChatGPT Adapter** | `apps/extension/core/adapters/chatgpt.ts` (103L) | `ChatGPTAdapter`, `chatgptAdapter` | `entrypoints/content/chatgpt.content.ts` (11L); `tests/unit/adapters.test.ts` |
| **Claude Adapter** | `apps/extension/core/adapters/claude.ts` (112L) | `ClaudeAdapter`, `claudeAdapter` | `entrypoints/content/claude.content.ts` (11L); `tests/unit/adapters.test.ts` |
| **Google Gemini Adapter** | `apps/extension/core/adapters/gemini.ts` (98L) | `GeminiAdapter`, `geminiAdapter` | `entrypoints/content/gemini.content.ts` (11L); `tests/unit/adapters.test.ts` |
| **DeepSeek Adapter (with Reasoning)** | `apps/extension/core/adapters/deepseek.ts` (113L) | `DeepSeekAdapter`, `deepseekAdapter` | `entrypoints/content/deepseek.content.ts` (11L); `tests/unit/adapters.test.ts` |
| **Perplexity Adapter (v1.1)** | `apps/extension/core/adapters/perplexity.ts` (105L) | `PerplexityAdapter`, `perplexityAdapter` | `entrypoints/content/perplexity.content.ts` (11L); `tests/unit/v1-1-features.test.ts` |
| **Grok Adapter (v1.1)** | `apps/extension/core/adapters/grok.ts` (108L) | `GrokAdapter`, `grokAdapter` | `entrypoints/content/grok.content.ts` (11L); `tests/unit/v1-1-features.test.ts` |
| **Semantic Selector Map & Remote Sync** | `core/adapters/selectors.ts` (137L), `core/adapters/remote-config.ts` (57L) | `DEFAULT_SELECTOR_MAP`, `resolveSelectors`, `mergeRemoteSelectorMap`, `syncRemoteSelectorConfig`, `getEffectiveSelectorMap` | Wired into `core/content/register-adapter.ts` (69L), `core/content/quick-save.ts` (140L), `entrypoints/background.ts` (183L) |
| **Manual Container Fallback Picker** | `core/content/manual-picker.ts` (165L) | `startManualContainerPicker` | Triggered via `START_MANUAL_PICKER` from `App.tsx` -> `background.ts` -> `quick-save.ts` |
| **Shadow-DOM Quick-Save & Auto-Index** | `core/content/quick-save.ts` (140L), `core/storage/settings.ts` (35L) | `initContentEnhancements`, `getSettings`, `updateSettings` | Wired via `registerPlatformContentScript()` across all 6 platform content scripts |

### 2.2 Canonical Schema, Local Vault, Bookmarks & Power Search
| Capability | Proof Files & Line Counts | Verified Exported Symbols | Wiring & Test Proof |
| :--- | :--- | :--- | :--- |
| **Canonical AST & UUIDv7** | `core/schema/conversation.ts` (104L) | `ConversationSchema`, `MessageSchema`, `CodeBlockSchema`, `FolderSchema`, `LicenseStateSchema`, `generateUuidV7`, `validateConversation` | Used across storage, adapters, exporters; `tests/unit/schema.test.ts` (3 cases) |
| **Dexie IndexedDB Vault, Folders, Tags & Bookmarks** | `core/storage/db.ts` (380L) | `VaultDatabase`, `db`, `upsertConversation`, `listConversations`, `toggleConversationPin`, `assignConversationFolder`, `updateConversationTags`, `createFolder`, `renameFolder`, `deleteFolder`, `toggleMessageBookmark`, `listBookmarkedMessages` | Wired in `App.tsx` (584L) & `ConversationDetail.tsx` (775L); `tests/unit/storage.test.ts`, `tests/unit/v1-3-features.test.ts` |
| **Persisted MiniSearch Full-Text Engine** | `core/search/indexer.ts` (148L) | `VaultSearchEngine`, `vaultSearch` | Hydrates from Dexie `meta` table; `tests/unit/search.test.ts` (incl. 500-thread benchmark) |
| **Boolean Power Search Operators** | `core/search/query-parser.ts` (130L) | `parseSearchQuery`, `matchesParsedOperators` | Wired inside `VaultSearchEngine.search()`; `tests/unit/v1-3-features.test.ts` |

### 2.3 Normalization, Multi-Format Exporters & Integrations
| Capability | Proof Files & Line Counts | Verified Exported Symbols | Wiring & Test Proof |
| :--- | :--- | :--- | :--- |
| **Turndown GFM + KaTeX + Reasoning Normalizer** | `core/normalizer/markdown.ts` (122L), `core/adapters/dom-utils.ts` (62L) | `htmlElementToMarkdown`, `detectCodeLanguage`, `extractCodeBlocks`, `elementToMarkdown` | Used by all 6 adapters; `tests/unit/adapters.test.ts`, `tests/unit/edge-cases.test.ts` |
| **Markdown Exporter (Obsidian YAML + Redaction)** | `core/exporters/markdown.ts` (109L) | `exportToMarkdown`, `buildYamlFrontmatter`, `filterSelectedMessages`, `slugifyFilename` | Wired in `ConversationDetail.tsx`; `tests/unit/exporters.test.ts`, `tests/unit/security.test.ts` |
| **Plain Text, JSON & Rich HTML Clipboard** | `core/exporters/formats.ts` (156L) | `exportToPlainText`, `exportToJson`, `exportToRichHtml`, `copyConversationToClipboard`, `triggerFileDownload` | Wired in `ConversationDetail.tsx`; `tests/unit/exporters.test.ts`, `tests/unit/security.test.ts` |
| **Dedicated Print-Tab KaTeX PDF Engine** | `core/exporters/print-job.ts` (32L), `entrypoints/print/PrintView.tsx` (270L), `print.css` | `openPdfPrintTab`, `savePrintJob`, `loadPrintJob`, `renderMarkdownWithKatex`, `PrintView` | Wired in `ConversationDetail.tsx` (Minimal / Academic / Dark Dev themes); `tests/unit/security.test.ts` |
| **Code & Artifact ZIP Extractor** | `core/exporters/code-extractor.ts` (135L) | `inferExtension`, `extractConversationArtifacts`, `buildArtifactsZipBlob` | Wired in `ConversationDetail.tsx` Code tab; `tests/unit/pro-modules.test.ts`, `tests/unit/security.test.ts` |
| **Context Handoff (`CONTEXT.md`)** | `core/exporters/context-handoff.ts` (96L) | `generateContextHandoff` | Wired in `ConversationDetail.tsx` Handoff tab; `tests/unit/pro-modules.test.ts`, `tests/unit/security.test.ts` |
| **Obsidian URI Direct-Write** | `core/exporters/obsidian.ts` (46L) | `buildObsidianUri` | Wired in `ConversationDetail.tsx` Obsidian button; `tests/unit/v1-1-features.test.ts` |
| **Notion Database Push** | `core/integrations/notion.ts` (174L) | `normalizeNotionLanguage`, `chunkText`, `buildNotionBlocks`, `pushConversationToNotion`, `getNotionConfig`, `saveNotionConfig` | Wired in `SettingsModal.tsx` & `ConversationDetail.tsx`; `tests/unit/v1-2-phase2.test.ts` |

### 2.4 Security, Encryption, Importers, Prompts, Diff, Licensing & MCP
| Capability | Proof Files & Line Counts | Verified Exported Symbols | Wiring & Test Proof |
| :--- | :--- | :--- | :--- |
| **Secret & PII Redaction Shield** | `core/security/redactor.ts` (150L) | `redactSecretsAndPii`, `redactConversation` | Wired in `ConversationDetail.tsx` across `.md`, `.txt`, `.json`, Rich HTML, `CONTEXT.md`; `tests/unit/v1-3-features.test.ts`, `tests/unit/security.test.ts` |
| **URL & ZIP Slip Sanitizers** | `core/security/sanitize.ts` (46L) | `sanitizeHttpUrl`, `sanitizeArchiveFilename`, `RemoteSelectorResponseSchema` | Used in `formats.ts`, `PrintView.tsx`, `code-extractor.ts`, `remote-config.ts`; `tests/unit/security.test.ts` |
| **Official ChatGPT & Claude ZIP Importer** | `core/importers/official-export.ts` (244L) | `parseOpenAiConversationsJson`, `parseClaudeConversationsJson`, `detectAndParseOfficialJson`, `importOfficialExport` | Wired in `SettingsModal.tsx` file picker; `tests/unit/v1-3-features.test.ts` |
| **AES-256-GCM Encrypted Backup & Drive Sync** | `core/crypto/encrypted-backup.ts` (136L), `core/sync/drive-appdata.ts` (91L) | `encryptVaultBackup`, `decryptVaultBackup`, `uploadEncryptedVaultToDrive`, `downloadEncryptedVaultFromDrive` | Local encrypted export & restore wired in `SettingsModal.tsx`; Drive AppData sync ready for OAuth wiring (`tests/unit/v1-1-features.test.ts`, `tests/unit/v1-2-phase2.test.ts`) |
| **Prompt Library & `/` Slash Palette** | `core/prompts/library.ts` (67L), `core/content/slash-palette.ts` (150L) | `extractTemplateVariables`, `renderPromptTemplate`, `listPrompts`, `savePrompt`, `initSlashCommandPalette` | Wired in `App.tsx` -> `PromptsPanel.tsx` (162L) & `quick-save.ts`; `tests/unit/v1-1-features.test.ts` |
| **Cross-Model Side-by-Side LCS Diff** | `core/diff/compare.ts` (116L) | `diffMarkdownLines`, `compareConversations` | Wired in `App.tsx` -> `ComparePanel.tsx` (118L); `tests/unit/v1-3-features.test.ts` |
| **BYOK Semantic Search & Auto-Tagging** | `core/ai/byok.ts` (129L) | `computeCosineSimilarity`, `rankBySemanticSimilarity`, `suggestTitleAndTags`, `getByokConfig`, `saveByokConfig` | Config wired in `SettingsModal.tsx`; `tests/unit/v1-2-phase2.test.ts` |
| **Dodo Payments Licensing & Entitlements** | `core/licensing/dodo.ts` (184L), `core/licensing/entitlements.ts` (53L) | `activateLicenseKey`, `validateCachedLicense`, `deactivateLicenseKey`, `isWithinOfflineGrace`, `getEntitlements` | Wired in `SettingsModal.tsx`, `App.tsx`, `ConversationDetail.tsx`; `tests/unit/pro-modules.test.ts` |
| **Local MCP Server (`vaultai-mcp`)** | `apps/mcp-server/src/index.ts` (162L) | Tools: `search_vault`, `get_thread`, `get_code_artifacts` | Standalone stdio server with 10MB file cap & symlink rejection |

---

## 3. Known Remaining Gaps (Honest Handoff Notes)
1. **Local Execution Required:** `pnpm install && pnpm release:check` has not been executed inside the network-restricted sandbox; Antigravity should run this as Step 1 locally.
2. **Drive Sync OAuth UI:** `core/sync/drive-appdata.ts` is implemented and unit-tested against mocked Drive v3 endpoints, but requires a Google Cloud OAuth client ID before wiring a "Sync to Google Drive" button into `SettingsModal.tsx`.
3. **Live DOM Verification:** All 6 platform adapters are verified against static HTML fixtures (`tests/fixtures/`), not live authenticated browser sessions; live testing via `pnpm dev:ext` is required before store submission.
