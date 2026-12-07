# VaultAI v1.0.0 — Public Launch Copy Kit (W6-04)

## 1. Hacker News (Show HN)
**Title:** `Show HN: VaultAI – Local-first Chrome Side Panel vault & exporter for ChatGPT, Claude, Gemini, DeepSeek & more`

**Comment:**
Hi HN — I built VaultAI because I constantly jump between Claude, ChatGPT, Gemini, DeepSeek, Perplexity, Grok, and NotebookLM for debugging and research, and every existing extension either locked me to one platform, forced an account wall before first use, or asked for `<all_urls>`.

VaultAI is a Manifest V3 Chrome/Edge Side Panel extension built with WXT, React 19, Dexie (IndexedDB), MiniSearch, Turndown, and KaTeX:
- **Zero login, 100% local:** Everything lives in your browser's IndexedDB. No conversation data ever hits a server.
- **Narrow permissions:** Explicit host permissions only for the 7 supported AI domains (`chatgpt.com`, `claude.ai`, `gemini.google.com`, `chat.deepseek.com`, `perplexity.ai`, `grok.com`, `notebooklm.google.com`).
- **Canonical AST:** All adapters normalize to one JSON schema, so Markdown (with Obsidian YAML frontmatter), Print-Tab KaTeX PDFs, Code ZIP extraction, and `CONTEXT.md` cross-LLM handoffs work uniformly across every platform.
- **Anti-breakage:** Semantic ARIA/`data-testid` selectors first, plus a passive 24h `selector-map.json` refresh (zero remote code) and a manual container fallback picker.

Free tier works with zero signup (Markdown/Text export, offline search, folders & tags). Would love technical feedback on the adapter architecture and formatting fidelity!

---

## 2. Reddit (`r/ObsidianMD`)
**Title:** `I built a local-first Chrome Side Panel extension to export Claude, ChatGPT, Gemini & DeepSeek chats to Obsidian with clean YAML frontmatter (no login required)`

**Body:**
I got tired of copy-pasting AI debugging/research threads into Obsidian only to fix broken code fences, mangled tables, and missing frontmatter every time.

So I built **VaultAI**:
- Captures chats from **Claude, ChatGPT, Gemini, DeepSeek, Perplexity, Grok, and NotebookLM** (including DeepSeek-R1 reasoning blocks).
- **Selective Message Picker:** Uncheck the failed prompts and export only the turns worth keeping in your vault.
- **1-click Obsidian `.md`:** Includes escaped YAML frontmatter (`title`, `platform`, `model`, `created_at`, `tags`, `source_url`), intact GFM tables, and preserved `$...$` / `$$...$$` LaTeX math.
- **100% local IndexedDB storage** with instant offline search and zero account creation.

Now includes Direct Local Obsidian Folder Sync (no 14 KB URI limit), AES-256-GCM `.enc.json` backups, and 1-click Bulk MCP Vault export (`npx -y vaultai-mcp`) — 100% OAuth-free.

---

## 3. Product Hunt
**Tagline (58 chars):** `Local-first AI chat vault & exporter for 7+ LLMs. Zero login.`

**First Maker Comment:**
Hey Product Hunt! Power users don't live in one AI tab anymore—we debug in Claude, brainstorm in ChatGPT, check docs in Gemini, test reasoning in DeepSeek, and research in Perplexity & NotebookLM. VaultAI brings all 7 platforms into one fast, local-first Chrome Side Panel with zero signup friction, clean Obsidian Markdown & KaTeX PDF exports, 1-click Code ZIP extraction, and `CONTEXT.md` handoffs when you hit rate limits. Early Lifetime Pro is $39 during launch week!

---

## 4. X / Twitter Launch Thread (3-Post Core)
1. **Hook:** I got tired of losing my best Claude, ChatGPT, Gemini, DeepSeek, Perplexity, and Grok threads across tabs—and tired of extensions demanding login + `<all_urls>` just to export Markdown. So I shipped **VaultAI v1.0**: a 100% local-first Chrome Side Panel vault. [45s demo video]
2. **Value:** In 1 click you get:
   - Offline full-text search across all 7 LLMs (<50ms)
   - Selective turn export to Obsidian Markdown (YAML frontmatter + math + tables)
   - Print-ready KaTeX PDFs (Minimal, Academic, Dark Dev)
   - Code & Artifact ZIP extractor + `CONTEXT.md` cross-LLM handoff
3. **CTA:** Free tier works immediately with zero account required. Grab it on Chrome Web Store / Edge Add-ons here: [link]
