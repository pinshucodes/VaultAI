# AGENTS.md — Antigravity Coding Agent Handoff & Guardrails

This file is the authoritative context for continuing **VaultAI** development in **Antigravity** (or any AI coding agent). Read `docs/INDEX.md` and `docs/reports/IMPLEMENTATION_PROOF_REPORT.md` for full code-level proof.

## 1. Workspace Overview (`pnpm` Monorepo)
- `apps/extension` (`vaultai-extension`) — Chrome & Edge Manifest V3 extension built with WXT, React 19, TypeScript (strict), Tailwind CSS, Dexie.js, MiniSearch, Turndown, KaTeX, JSZip, and Zod.
- `apps/worker` (`vaultai-worker`) — Cloudflare Worker serving passive MV3 `selector-map.json` (`GET /v1/selectors`) and rate-limited broken-platform reporting (`POST /v1/report-broken`).
- `apps/web` (`vaultai-web`) — Next.js 15 App Router marketing site, Dodo Payments pricing, `/privacy`, `/report`, dynamic `sitemap.xml`, and 4 static SEO guides (`/guides/*`).
- `apps/mcp-server` (`vaultai-mcp`) — Local `stdio` MCP server (`@modelcontextprotocol/sdk`) exposing `search_vault`, `get_thread`, and `get_code_artifacts` to Claude Code, Cursor, Windsurf, and Gemini CLI.

## 2. Core Commands (Run From Repo Root)
```bash
pnpm install                  # Install all workspace dependencies
pnpm typecheck                # Strict TypeScript check on apps/extension
pnpm test                     # Run all 22 Vitest suites (226 unit/security/regression cases)
pnpm audit:mv3                # Run static MV3 security & permission scanner
pnpm release:check            # Full gate: typecheck + test + build:ext + audit:mv3 + Chrome & Edge zips
pnpm dev:ext                  # Launch Chrome with live VaultAI Side Panel HMR
pnpm --filter vaultai-mcp build
pnpm dev:worker               # Run Cloudflare Worker locally via Wrangler
pnpm dev:web                  # Run Next.js site locally
```

## 3. Non-Negotiable Architecture & Security Invariants
When modifying or extending VaultAI, preserve every invariant below:
1. **Zero Broad Permissions:** Never add `<all_urls>`, `*://*/*`, `http://*/*`, or `https://*/*` to `apps/extension/wxt.config.ts`. Only the 8 explicit AI platform origins (`chatgpt.com`, `claude.ai`, `gemini.google.com`, `chat.deepseek.com`, `www.perplexity.ai`, `perplexity.ai`, `grok.com`, `notebooklm.google.com`) plus `https://live.dodopayments.com/*` (strictly for Pro license activation & 24h background validation) belong in `host_permissions`; optional user-configured integrations (`api.notion.com`, `api.openai.com`, `generativelanguage.googleapis.com`) and future optional platforms belong in `optional_host_permissions`.
2. **Zero Unsafe DOM Sinks:** Never introduce `.innerHTML =`, `eval()`, `new Function()`, `document.write()`, or remote `<script src="http...">`. `apps/extension/scripts/audit-mv3.mjs` fails CI if any appear.
3. **Strict Sender & Origin Validation:** Every `chrome.runtime.onMessage` listener must reject `sender.id !== chrome.runtime.id`, and `UPSERT_CONVERSATION_DIRECT` in `apps/extension/entrypoints/background.ts` must verify `detectSupportedPlatform(sender.tab?.url) === message.payload.platform`.
4. **Remote Selectors Must Always Be Wired & Zod-Validated:** All platform content scripts must register through `registerPlatformContentScript()` (`core/content/register-adapter.ts`), and `core/content/quick-save.ts` must always load `getEffectiveSelectorMap()` before `adapter.capture()`.
5. **All Exporters Must Honor `redactSecrets`:** Any new exporter must pass conversations through `redactConversation()` (`core/security/redactor.ts`) when `options.redactSecrets` is true, and sanitize external links via `sanitizeHttpUrl()` (`core/security/sanitize.ts`).
6. **Zero Hardcoded Secrets:** Keep all private API keys, webhook signing secrets, Cloudflare API tokens, and personal credentials strictly in `.env.local` / GitHub Secrets (never commit secrets to source or `.env.production`). Only public client identifiers (public Dodo checkout URLs with encoded `redirect_url` and Worker KV namespace IDs in `wrangler.toml`) may carry non-secret defaults or overrides via env vars.

## 4. Immediate Next Tasks for Antigravity (Local Execution)
1. **Run the full verification gate:** Execute `pnpm install && pnpm release:check` and fix any environment-specific TypeScript or Vite bundling warnings.
2. **Verify live DOM selectors in Chrome:** Run `pnpm dev:ext` and test live 1-click capture against real `chatgpt.com`, `claude.ai`, `gemini.google.com`, and `chat.deepseek.com` threads; update `apps/extension/core/adapters/selectors.ts` and `tests/fixtures/` if any live platform changed markup.
3. **Local Folder Sync & Encrypted Backup (OAuth-Free):** VaultAI ships Direct Local Obsidian Folder Sync (`apps/extension/core/exporters/obsidian-fs.ts` via File System Access API) and AES-256-GCM Encrypted `.enc.json` Backup (`apps/extension/core/crypto/encrypted-backup.ts`) so v1.0 remains 100% OAuth-free with zero `identity` permission in `manifest.json`.
4. **Deploy infrastructure:** Configure Dodo Payments live products, Cloudflare KV IDs in `apps/worker/wrangler.toml`, and Vercel production env vars for `apps/web`.
