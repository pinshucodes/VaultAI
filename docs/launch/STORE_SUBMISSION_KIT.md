# VaultAI v1.0.0 — Chrome Web Store & Edge Add-ons Submission Kit (W6-02)

## 1. Store Listing Copy

- **Title (44 chars):** `VaultAI — Multi-LLM Chat Exporter & Organiser`
- **Short Summary (131 chars):** `Local-first Side Panel workspace to capture, search, and export ChatGPT, Claude, Gemini, DeepSeek, Perplexity, Grok & NotebookLM.`
- **Category:** Productivity / Developer Tools

### Full Description
Stop losing your best debugging threads, prompts, and research across AI tabs. **VaultAI** is a 100% local-first Chrome & Edge Side Panel workspace that captures, searches, organises, and exports conversations across **ChatGPT**, **Claude**, **Google Gemini**, **DeepSeek**, **Perplexity**, **Grok**, and **NotebookLM**—with **zero mandatory login** and **narrow host permissions**.

**Key Features:**
- **1-Click Multi-LLM Capture:** Snapshot any active thread from ChatGPT, Claude, Gemini, DeepSeek (including DeepSeek-R1 reasoning blocks), Perplexity, Grok, or NotebookLM.
- **Obsidian-Ready Markdown:** Clean GFM tables, properly fenced code blocks with language tags, preserved LaTeX math, and toggleable YAML frontmatter.
- **Selective Message Picker:** Uncheck failed prompts or chitchat and export only the high-signal turns.
- **Styled Print-to-PDF Engine:** Render crisp KaTeX math equations, Table of Contents, and 3 themes (Minimal, Academic, Dark Dev) client-side.
- **Sub-50ms Offline Search:** Find any prompt, tag, or code snippet across all your AI tools instantly—even with Wi-Fi off.
- **Developer Power Tools (Pro):** Code & Artifact ZIP Extractor and `CONTEXT.md` Context Handoff to continue any thread in another LLM seamlessly.

## 2. Single-Purpose & Permission Justifications (For CWS Reviewers)

- **Single Purpose:** Capture, locally organise, search, and export the user's own AI chat conversations from supported AI web apps inside Chrome's native Side Panel.
- **`sidePanel`:** Renders VaultAI's primary local organiser and export interface natively without injecting heavy sidebars into third-party pages.
- **`storage`:** Stores user preferences (auto-index toggle, frontmatter defaults), cached passive selector config, and optional Pro license validation state locally.
- **`activeTab`:** Identifies the active AI tab URL when the user clicks "Capture Current Chat".
- **`alarms`:** Triggers a 24-hour background refresh of passive CSS selector strings (`selector-map.json`, zero executable code) and Pro license grace validation.
- **Explicit `host_permissions` (`chatgpt.com`, `claude.ai`, `gemini.google.com`, `chat.deepseek.com`, `www.perplexity.ai`, `perplexity.ai`, `grok.com`, `notebooklm.google.com`):** Strictly scoped to extract conversation DOM turns and render the optional Quick-Save / Slash Palette helpers solely on these 7 supported AI platforms. VaultAI never requests `<all_urls>`.
- **Data Usage Disclosure:** VaultAI collects zero conversation content. All chats stay in the user's local browser IndexedDB.

## 3. Promotional Screenshot Storyboard (1280×800)
1. **Slide 1 (Hero):** Chrome Side Panel open beside Claude & ChatGPT showing unified vault + platform badges + "Zero Login · 100% Local".
2. **Slide 2 (Obsidian Markdown):** Side-by-side Selective Turn Picker + exported `.md` with YAML frontmatter & syntax-highlighted code.
3. **Slide 3 (Styled KaTeX PDF):** Print Studio preview in Academic & Dark Dev themes with crisp rendered math equations and GFM tables.
4. **Slide 4 (Dev Toolkit):** Code & Artifact Extractor tab ("Download All as ZIP") + `CONTEXT.md` Handoff preview.
5. **Slide 5 (Offline Search & Privacy):** Instant search bar with platform/tag/code filters + narrow permissions badge.

## 4. 45-Second Walkthrough Video Script
- **0:00–0:08:** Open ChatGPT & Claude tabs; click VaultAI toolbar icon -> Side Panel opens instantly with zero signup wall.
- **0:08–0:18:** Click **Capture Current Chat**; show instant save into local vault with code & platform badges.
- **0:18–0:30:** Uncheck 1 noisy turn, export Obsidian `.md` with YAML frontmatter, and open the **Styled KaTeX PDF** Print Studio tab.
- **0:30–0:45:** Switch to **Code** tab -> Download All as ZIP, then **Handoff** tab -> Copy `CONTEXT.md` and paste straight into another LLM.
