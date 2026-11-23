# VaultAI — Weeks 1–3 Complete Local-First MVP

Cumulative codebase containing **Week 1**, **Week 2**, and **Week 3** in one unified WXT extension repository.

## What's Implemented

- **Week 1 (`W1-01`–`W1-06`):** WXT MV3 manifest (narrow host permissions), Canonical AST (`Zod` + UUIDv7), Dexie.js IndexedDB vault, ChatGPT & Claude adapters + fixtures, typed message bridge.
- **Week 2 (`W2-01`–`W2-06`):** Gemini & DeepSeek adapters (with reasoning block support), Turndown GFM + KaTeX normalizer, Markdown (Obsidian YAML), Plain Text, JSON & Rich HTML clipboard exporters, Selective Message Picker, Shadow-DOM quick-save pill & opt-in auto-indexing.
- **Week 3 (`W3-01`–`W3-05`):**
  - **W3-01 (Side Panel Workspace):** Responsive 360px–480px workspace with platform/folder/tag/code filter bar and onboarding empty state.
  - **W3-02 (Folders & Multi-Tagging):** Hierarchical folder CRUD, multi-tag chip editor, and Free-tier limit guards (3 folders, 10 unique tags).
  - **W3-03 (MiniSearch Full-Text Search):** Offline fuzzy/prefix search (`core/search/indexer.ts`) with field boosting (`title > tags > body`) and serialized index snapshots persisted in Dexie `meta`.
  - **W3-04 (Dedicated Print-Tab PDF Engine):** `entrypoints/print/` with KaTeX math rendering, 3 CSS print themes (`Minimal`, `Academic`, `Dark Dev`), optional Table of Contents, page size (`A4`/`Letter`), and page-break-per-prompt toggle.
  - **W3-05 (Manual Container Fallback Picker):** Interactive DOM container highlighter (`core/content/manual-picker.ts`) for resilience if an LLM redesigns its layout.

## Quickstart

```bash
pnpm install
pnpm test
pnpm dev
```
