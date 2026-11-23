# VaultAI — Security Audit Report

**Audit Date:** November 21, 2026  
**Automated Gate Result:** `node apps/extension/scripts/audit-mv3.mjs` **PASSED** (`55` extension source files scanned, `0` forbidden patterns, `0` `.innerHTML` sinks, `0` broad host permissions).

---

## 1. Threat Model & Privacy Boundary
- **Local-First Principle:** Conversation content is stored exclusively in browser IndexedDB (`VaultDatabase` in `apps/extension/core/storage/db.ts`). Zero conversation telemetry is sent to any VaultAI server.
- **Minimal MV3 Permissions (`apps/extension/wxt.config.ts`):**
  - `permissions`: `['storage', 'sidePanel', 'activeTab', 'alarms']`
  - `host_permissions`: Explicitly restricted to `chatgpt.com`, `claude.ai`, `gemini.google.com`, `chat.deepseek.com` (zero `<all_urls>`).
  - `optional_host_permissions`: `perplexity.ai`, `grok.com`, `notebooklm.google.com`.

---

## 2. Verified Security Mitigations (Code Proof)

| ID | Vulnerability Class | Affected Files | Implemented Mitigation | Regression Test Proof |
| :--- | :--- | :--- | :--- | :--- |
| **SEC-01** | **Extension Message Spoofing** | `entrypoints/background.ts`, `core/content/register-adapter.ts`, `core/content/quick-save.ts` | Rejects messages where `sender.id !== chrome.runtime.id`. `UPSERT_CONVERSATION_DIRECT` verifies `detectSupportedPlatform(sender.tab?.url) === message.payload?.platform`. | Static audit + protocol enforcement |
| **SEC-02** | **XSS & `javascript:` URL Injection** | `core/security/sanitize.ts`, `core/exporters/formats.ts`, `entrypoints/print/PrintView.tsx` | `sanitizeHttpUrl()` restricts `<a href>` schemes to `http:`/`https:`. `PrintView.tsx` uses per-call random nonces (`@@VAULT_${nonce}_${idx}@@`) and escapes all non-stashed HTML. | `tests/unit/security.test.ts` (Case 1 & Case 4) |
| **SEC-03** | **KaTeX Macro DoS & Unsafe Links** | `entrypoints/print/PrintView.tsx` | `renderKatexSafe()` enforces `{ trust: false, strict: 'ignore', maxExpand: 200 }` on every formula render. | `tests/unit/security.test.ts` (Case 4) |
| **SEC-04** | **Unsafe `.innerHTML` Sinks in Content Scripts** | `core/content/manual-picker.ts`, `core/content/slash-palette.ts`, `scripts/audit-mv3.mjs` | All Shadow-DOM overlays use `document.createElement` + `textContent` exclusively. `audit-mv3.mjs` blocks `.innerHTML =` in CI. | Live `audit-mv3.mjs` pass (55 files) |
| **SEC-05** | **ZIP Slip Path Traversal** | `core/security/sanitize.ts`, `core/exporters/code-extractor.ts` | `sanitizeArchiveFilename()` strips `/`, `\`, leading `.`, and unsafe characters before calling `JSZip.file()`. | `tests/unit/security.test.ts` (Case 3) |
| **SEC-06** | **YAML Frontmatter Newline Injection** | `core/exporters/markdown.ts` | `escapeYamlString()` collapses `\r`/`\n` to spaces and escapes `\` and `"` before quoting YAML scalars. | `tests/unit/security.test.ts` (Case 2) |
| **SEC-07** | **Secret & PII Leakage on Export** | `core/security/redactor.ts`, `core/exporters/{markdown,formats,context-handoff}.ts` | `redactSecretsAndPii()` masks PEM private keys, Anthropic/OpenAI/AWS/GitHub/Google keys, JWTs, Bearer tokens, and emails across **all** export formats when `redactSecrets: true`. | `tests/unit/security.test.ts` (Case 2), `tests/unit/v1-3-features.test.ts` (Case 2) |
| **SEC-08** | **Unvalidated Remote Config** | `core/adapters/remote-config.ts`, `core/security/sanitize.ts` | `RemoteSelectorResponseSchema` (Zod) bounds selector string lengths (`<= 200` chars) and array counts (`<= 10`) before caching. Passive CSS strings only (zero executable code). | `tests/unit/security.test.ts` (Case 5) |
| **SEC-09** | **Cloudflare Worker KV Abuse** | `apps/worker/src/index.ts` | Enforces `ALLOWED_PLATFORMS` allowlist, `MAX_REPORT_BODY_BYTES = 2048` (`413`), `X-Content-Type-Options: nosniff`, and per-IP KV rate limit (`5` reports/hour, `429`). | Static code verification (`apps/worker/src/index.ts`) |
| **SEC-10** | **Local MCP Symlink / OOM Risk** | `apps/mcp-server/src/index.ts` | `loadLocalThreads()` calls `fs.lstatSync()`, skips symlinks, skips `.enc.json` encrypted files, and caps file reads at `10 MB`. | Static code verification (`apps/mcp-server/src/index.ts`) |
| **SEC-11** | **Client-Side Backup Cryptography** | `core/crypto/encrypted-backup.ts` | Uses Web Crypto API `PBKDF2-SHA256` (`210,000` iterations, random 16-byte salt) + `AES-256-GCM` (random 12-byte IV), minimum 8-char passphrase. | `tests/unit/v1-1-features.test.ts` (Case 4), `tests/unit/v1-2-phase2.test.ts` (Case 3) |
| **SEC-12** | **Tabnabbing on External Checkout Links** | `entrypoints/sidepanel/components/SettingsModal.tsx` | All external `target="_blank"` Dodo Payments links carry `rel="noopener noreferrer"`. | Static code verification |
