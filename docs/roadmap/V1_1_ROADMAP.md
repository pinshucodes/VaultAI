# VaultAI v1.1 & v1.2 — Next-Version Engineering Plan & Security Audit Log

## 1. Security Audit Findings & Fixes Applied (v1.0.1 Hardening)
1. **Sender & Origin Verification (`entrypoints/background.ts` & `core/content/register-adapter.ts`):** Added strict `sender.id === chrome.runtime.id` checks and verified `sender.tab.url` matches `payload.platform` on `UPSERT_CONVERSATION_DIRECT` to block spoofed platform upserts.
2. **XSS & KaTeX DoS Hardening (`entrypoints/print/PrintView.tsx`, `core/exporters/formats.ts`, `core/content/manual-picker.ts`):**
   - Replaced static `@@VAULT_BLOCK_N@@` tokens with per-call random nonces to eliminate placeholder collision attacks.
   - Enforced `trust: false, maxExpand: 200` in KaTeX rendering.
   - Added `sanitizeHttpUrl()` (`http:`/`https:` allowlist) for all `<a href>` attributes in Rich HTML & PrintView.
   - Removed all `.innerHTML` usage from `manual-picker.ts` and added an automated `.innerHTML` check to `scripts/audit-mv3.mjs`.
3. **ZIP Slip Prevention (`core/exporters/code-extractor.ts`):** Added `sanitizeArchiveFilename()` to strip path separators (`../`, `\`) and leading dots before writing files into JSZip archives.
4. **Remote Selector Zod Validation & Wiring (`core/adapters/remote-config.ts` & `core/content/register-adapter.ts`):** Validated remote `selector-map.json` strictly with Zod and wired `getEffectiveSelectorMap()` into all 4 content scripts so remote selector fixes actually take effect.
5. **Cloudflare Worker Abuse Protection (`apps/worker/src/index.ts`):** Enforced platform allowlist, 2KB body size limit (`413`), `X-Content-Type-Options: nosniff`, and per-IP KV rate limiting (5 reports/hour, `429`).

## 2. VaultAI v1.1 Scope (Already Implemented Client-Side in This Release)
- **Perplexity & Grok Adapters (`core/adapters/perplexity.ts`, `core/adapters/grok.ts`):** Ready to activate via `optional_host_permissions` without disabling existing Chrome Web Store users on update.
- **Obsidian URI Direct-Write (`core/exporters/obsidian.ts`):** 1-click `obsidian://new` launch with safe 14KB URI-length guard.
- **Prompt Library (`core/prompts/library.ts`):** Reusable prompt templates with `{{variable}}` extraction and interpolation.
- **Zero-Knowledge Encrypted Vault Backup (`core/crypto/encrypted-backup.ts`):** PBKDF2-SHA256 (210,000 iterations) + AES-256-GCM full-vault local backup and restore.

## 3. VaultAI v1.2 Planned Scope (Post-Traction)
- **Notion Database Push & Google Docs Export:** OAuth PKCE flow via `chrome.identity.launchWebAuthFlow` with user-scoped tokens (no backend token storage).
- **BYOK Semantic Search & Auto-Tagging:** Optional Gemini/OpenAI/Anthropic API key stored in `chrome.storage.local` or local WebGPU embeddings (`Transformers.js`).
- **Encrypted Google Drive AppData Sync:** Push `EncryptedVaultEnvelope` directly to the user's hidden Drive `appDataFolder` for zero-knowledge multi-device sync.
- **Cross-LLM `/` Slash Trigger:** Inject prompt-picker palette on `/` inside ChatGPT, Claude, Gemini, and DeepSeek composers.
