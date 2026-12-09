# VaultAI v1.0.0 — Chrome Web Store & Edge Add-ons Submission Kit (W6-02)

## 1. Store Listing Copy

- **Title (44 chars):** `VaultAI — Multi-LLM Chat Exporter & Organiser`
- **Short Summary (131 chars):** `Local-first Side Panel workspace to capture, search, and export ChatGPT, Claude, Gemini, DeepSeek, Perplexity, Grok & NotebookLM.`
- **Category:** Productivity / Developer Tools

### Full Description
Stop losing your best debugging threads, prompts, and research across AI tabs. **VaultAI** is a 100% local-first Chrome & Edge Side Panel workspace that captures, searches, organises, and exports conversations across **ChatGPT**, **Claude**, **Google Gemini**, **DeepSeek**, **Perplexity**, **Grok**, and **NotebookLM**—with **zero mandatory login** and **narrow host permissions**.

**Key Features:**
- **1-Click Multi-LLM Capture:** Snapshot any active thread from ChatGPT, Claude, Gemini, DeepSeek (including DeepSeek-R1 reasoning blocks), Perplexity, Grok, or NotebookLM, with scroll-assisted full-history capture for virtualized threads.
- **Obsidian-Ready Markdown & Direct Folder Sync:** Clean GFM tables, properly fenced code blocks with inferred filenames/language tags, preserved LaTeX math, toggleable YAML frontmatter, `obsidian://` URI launcher, plus persisted Direct Local Obsidian Folder Sync (File System Access API, bypassing the 14 KB URI limit) and Bulk Vault ZIP export (Pro).
- **Word (`.docx`) & Styled KaTeX PDF Exports:** Client-side `.docx` generation (Pro) and crisp KaTeX math PDF Print Studio with Table of Contents and 3 themes (Minimal free taste-test, Academic & Dark Dev in Pro).
- **Selective Message Picker & Secret Redactor:** Uncheck noisy prompts before exporting, and automatically redact API keys (`sk-`, `sk-ant-`, `xai-`, `ntn_`, `AIza`, `ghp_`, `AKIA`), `.env` secrets, database connection passwords, JWTs, and emails client-side.
- **Sub-50ms Offline Search & Zero-Knowledge Backups:** Instant MiniSearch full-text + boolean operator (`platform:`, `lang:`, `has:bookmark`) search across all saved chats, plus AES-256-GCM `.enc.json` encrypted vault backups and official ChatGPT/Claude archive import.
- **Developer Power Tools:** Code & Artifact ZIP Extractor, `CONTEXT.md` cross-LLM handoff generator, Side-by-Side Cross-Model Diff, and 1-click `vaultai-mcp` snapshot export (`npx -y vaultai-mcp` for Cursor, Claude Code, Windsurf, and Gemini CLI).

## 2. Single-Purpose & Permission Justifications (For CWS Reviewers)

- **Single Purpose:** Capture, locally organise, search, and export the user's own AI chat conversations from supported AI web apps inside Chrome's native Side Panel.
- **`sidePanel`:** Renders VaultAI's primary local organiser and export interface natively without injecting heavy sidebars into third-party pages.
- **`storage`:** Stores user preferences (auto-index toggle, frontmatter/Obsidian URI defaults), cached passive selector config, BYOK/Notion local config, and optional Pro license validation state locally.
- **`activeTab`:** Identifies the active AI tab URL when the user clicks "Capture Current Chat".
- **`alarms`:** Triggers a 24-hour background refresh of passive CSS selector strings (`selector-map.json`, zero executable code) and Pro license grace validation.
- **Explicit `host_permissions` (`chatgpt.com`, `claude.ai`, `gemini.google.com`, `chat.deepseek.com`, `www.perplexity.ai`, `perplexity.ai`, `grok.com`, `notebooklm.google.com`, and `https://live.dodopayments.com/*`):** Strictly scoped to extract conversation DOM turns and render the optional Quick-Save / Slash Palette helpers on the 7 supported AI platforms, plus background/UI Dodo Payments license activation, deactivation, and 24-hour alarm validation without failing on CORS or requiring non-interactive alarm prompts. VaultAI never requests `<all_urls>`.
- **Optional User-Triggered `optional_host_permissions` (`https://api.notion.com/*`, `https://api.openai.com/*`, `https://generativelanguage.googleapis.com/*`):** Not requested at install time. Requested on-demand via `chrome.permissions.request()` only if the user explicitly configures Notion Direct Push or BYOK Gemini/OpenAI AI features.
- **Data Usage Disclosure:** VaultAI collects zero conversation content and requires no account or OAuth login. All chats stay in the user's local browser IndexedDB. Optional Pro license activation/validation connects directly to `live.dodopayments.com` only when a user activates a key or refreshes their cached Pro grace window in the background, transmitting only the license key and random browser instance ID.

## 3. Promotional Screenshot Storyboard (1280×800)
1. **Slide 1 (Hero):** Chrome Side Panel open beside Claude & ChatGPT showing unified vault + platform badges + "Zero Login · 100% Local".
2. **Slide 2 (Obsidian Markdown & Folder Sync):** Selective Turn Picker + Direct Local Obsidian Folder Sync & exported `.md` with YAML frontmatter, syntax-highlighted code, and Word `.docx` option.
3. **Slide 3 (Styled KaTeX PDF):** Print Studio preview in Academic & Dark Dev themes with crisp rendered math equations and GFM tables.
4. **Slide 4 (Dev Toolkit & MCP Bridge):** Code & Artifact ZIP Extractor, `CONTEXT.md` Handoff preview, Cross-Model Split Diff, and `npx -y vaultai-mcp` snapshot export.
5. **Slide 5 (Secret Redactor, Search & Privacy):** Instant offline search + Secret & PII Redactor preview + AES-256-GCM `.enc.json` backup + narrow permissions badge.

## 4. 45-Second Walkthrough Video Script
- **0:00–0:08:** Open ChatGPT & Claude tabs; click VaultAI toolbar icon -> Side Panel opens instantly with zero signup wall.
- **0:08–0:18:** Click **Capture Current Chat**; show instant save into local vault with code & platform badges.
- **0:18–0:30:** Uncheck 1 noisy turn, export Obsidian `.md` / `.docx` or sync directly to a local Obsidian folder with Secret Redaction enabled, and open the **Styled KaTeX PDF** Print Studio tab.
- **0:30–0:45:** Switch to **Code** tab -> Download All as ZIP, **Handoff** tab -> Copy `CONTEXT.md`, and show **Compare** split diff + `npx -y vaultai-mcp` export.

## 5. Worker Proxy & Deployment Checklist (`https://vaultai.itsstoic.online/v1/*`)
Keep Hostinger DNS (`ns1.dns-parking.com` / `ns2.dns-parking.com`) with `vaultai.itsstoic.online` pointing to Vercel, and proxy `/v1/*` Worker endpoints through Vercel rewrites (`apps/web/next.config.ts`) instead of exposing a personal `workers.dev` URL in client bundles:
1. Ensure `apps/web/next.config.ts` rewrites `/v1/:path*` to `WORKER_ORIGIN` (`https://vaultai-worker-prod.contact-priyanshushekhar.workers.dev`).
2. Deploy the worker: `pnpm --filter vaultai-worker run deploy:prod` and verify via the `vaultai.itsstoic.online` proxy after deploying `apps/web`:
   - `GET https://vaultai.itsstoic.online/v1/selectors` returns `200 OK` JSON with `Access-Control-Allow-Origin: *`.
   - `POST https://vaultai.itsstoic.online/v1/report-broken` rejects disallowed `Origin` headers with `403`, enforces Edge Rate Limiting (`REPORT_RATE_LIMITER`), and returns `503` if `SELECTOR_KV` is ever unbound.
3. Set `NEXT_PUBLIC_WORKER_API_BASE=https://vaultai.itsstoic.online` and `NEXT_PUBLIC_SUPPORT_EMAIL=amartyaanand94@gmail.com` in Vercel Production env vars, and `VITE_SELECTOR_CONFIG_URL=https://vaultai.itsstoic.online/v1/selectors` in `apps/extension/.env.production` (plus GitHub Actions secret `VITE_SELECTOR_CONFIG_URL`).
