# VaultAI — Testing & CI Verification Inventory

All unit tests run via **Vitest** (`apps/extension/vitest.config.ts`) in `jsdom` with `fake-indexeddb` for IndexedDB tests.

## 1. Unit & Regression Test Suites (12 Files · 38 Test Cases)

| Test File | Cases | Verified Coverage |
| :--- | :---: | :--- |
| `tests/unit/schema.test.ts` | 3 | UUIDv7 format & monotonic ordering, valid Conversation AST parsing, rejection of empty messages / invalid URLs |
| `tests/unit/storage.test.ts` | 2 | `(platform, externalId)` upsert deduplication preserving tags/folder/pin, folder rename/delete, Free-tier 3-folder & 10-tag caps |
| `tests/unit/adapters.test.ts` | 4 | Fixture extraction for ChatGPT (code, KaTeX, GFM table), Claude (TS code), Gemini (display math), DeepSeek (R1 reasoning block + Lua) |
| `tests/unit/exporters.test.ts` | 4 | Escaped Obsidian YAML frontmatter, selective turn filtering, watermark toggle, Plain Text / JSON / Rich HTML, filename slugifier |
| `tests/unit/search.test.ts` | 2 | Title > body boosting, Dexie `meta` snapshot cold hydration, 500-conversation seeded search benchmark |
| `tests/unit/pro-modules.test.ts` | 3 | Code/Artifact extension inference & sequential naming, `CONTEXT.md` handoff generation, Free vs Pro entitlements & 7-day Dodo grace |
| `tests/unit/edge-cases.test.ts` | 2 | Nested triple-backtick 4-backtick escaping, empty mid-stream turn skipping, 120-turn thread Dexie/MiniSearch/Markdown stress test |
| `tests/unit/mv3-compliance.test.ts` | 2 | Zero broad host permissions in `wxt.config.ts`, zero `eval`/`new Function` in `core/` |
| `tests/unit/security.test.ts` | 5 | `javascript:`/`data:` URL blocking, YAML newline injection fix + multi-format secret redaction, ZIP Slip prevention, PrintView HTML escaping, remote selector Zod rejection |
| `tests/unit/v1-1-features.test.ts` | 4 | Perplexity & Grok adapters, Obsidian URI builder, Prompt Library `{{variable}}` interpolation, AES-256-GCM encrypt/decrypt + wrong-passphrase rejection |
| `tests/unit/v1-2-phase2.test.ts` | 3 | Notion 2,000-char chunking + mocked API push, cosine similarity + mocked Gemini BYOK auto-tagger, mocked Drive `appDataFolder` encrypted sync |
| `tests/unit/v1-3-features.test.ts` | 4 | Official OpenAI ZIP & Claude JSON importers, Secret & PII Redactor (5 token classes), message-level Golden Answer bookmarks + boolean search operators, Cross-Model LCS Diff |

## 2. Static DOM Fixtures (`apps/extension/tests/fixtures/`)
- `chatgpt-sample.html`
- `claude-sample.html`
- `gemini-sample.html`
- `deepseek-sample.html`
- `edge-cases-sample.html`

## 3. E2E & GitHub Actions Workflows (`.github/workflows/`)
- **`ci.yml`:** Runs on push/PR to `main` — `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm test`, `pnpm build:ext`, `pnpm audit:mv3`.
- **`selector-canary.yml`:** Runs nightly (`0 3 * * *` UTC) and on `workflow_dispatch` — installs Chromium and runs `apps/extension/tests/e2e/selector-canary.spec.ts` against ChatGPT, Claude, Gemini, and DeepSeek.
- **`release.yml`:** Runs on `v*` git tags — executes `pnpm release:check` with injected `VITE_*` production secrets and uploads Chrome + Edge store `.zip` builds to GitHub Releases.
