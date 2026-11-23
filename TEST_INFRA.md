# VaultAI E2E Test Infrastructure Specification (`TEST_INFRA.md`)

## 1. Test Philosophy & Architecture

### 1.1 Opaque-Box, Requirement-Driven Testing
VaultAI's testing philosophy is strictly **opaque-box** and **requirement-driven**, grounded directly in the user requirements (R1 through R6) and the architectural invariants codified in `AGENTS.md` and `PROJECT.md`:
- **Contract & Behavior Focus:** Tests assert observable inputs and outputs across public subsystem boundaries (DOM parsing results, Dexie records, MiniSearch queries, exported payloads, redacted text, and protocol messages) rather than probing internal private functions or transient variables.
- **Strict Independence & Self-Containment:** Every test sets up its own isolated database namespace (`fake-indexeddb` with random identifiers), mocks only environment boundaries (e.g. `chrome.runtime` / `chrome.tabs`), and cleans up all state in `afterEach` hooks. Tests never depend on execution ordering or shared memory.
- **Zero Vacuous / Facade Testing:** Every assertion tests real computation and domain logic. No dummy `expect(true).toBe(true)` assertions, tautological mocks, or tests designed to mirror buggy implementations are permitted.
- **Authoritative Expected Output Derivation:**
  - *DOM Extraction (R1):* Derived from actual vendor HTML layouts (ChatGPT, Claude, Gemini, DeepSeek, NotebookLM) and W3C DOM tree semantics.
  - *MV3 Protocol & Lifecycle (R2):* Derived from Chrome MV3 runtime messaging contracts and strict sender/origin security rules.
  - *Storage & Concurrency (R3):* Derived from Dexie.js ACID guarantees, compound indexing rules, and MiniSearch BM25 scoring.
  - *Export Engine & Redaction (R4):* Derived from GFM specification, CommonMark, JSON schema, and strict regex-based secret patterns (AWS STS, OpenAI, Anthropic, GitHub).
  - *UI State Machine (R5):* Derived from React UI action dispatching, `try/finally` transition invariants, and error containment boundaries.
  - *Security & MV3 Invariants (R6):* Derived from static analysis rules, zero unsafe sink policies, and CSP constraints.

---

## 2. Feature Inventory & Tier Mapping

The VaultAI system features (Features 1 to 33 per `PROJECT.md`) map across four testing tiers:

| # | Feature Name | Requirement | Milestone | Primary Tier | Secondary Tiers | Test Target Suite |
|---|--------------|-------------|-----------|--------------|-----------------|-------------------|
| 1 | ChatGPT `/share/*` Support | R1 | M1 | Tier 1 | Tier 2, Tier 3 | `tier1-features.test.ts` |
| 2 | ChatGPT Turn Deduplication | R1 | M1 | Tier 1 | Tier 2 | `tier1-features.test.ts`, `tier2-boundary-stress.test.ts` |
| 3 | ChatGPT Code & Math Resilience | R1 | M1 | Tier 1 | Tier 2, Tier 4 | `tier1-features.test.ts`, `tier4-user-journeys.test.ts` |
| 4 | Claude Container Fallbacks | R1 | M1 | Tier 1 | Tier 2 | `tier1-features.test.ts`, `tier2-boundary-stress.test.ts` |
| 5 | Claude Streaming End Handling | R1 | M1 | Tier 1 | Tier 2 | `tier1-features.test.ts` |
| 6 | Claude Role Parity Sync | R1 | M1 | Tier 1 | Tier 2 | `tier1-features.test.ts`, `tier2-boundary-stress.test.ts` |
| 7 | Gemini Selector Resilience | R1 | M1 | Tier 1 | Tier 2 | `tier1-features.test.ts` |
| 8 | DeepSeek Reasoning Isolation | R1 | M1 | Tier 1 | Tier 3, Tier 4 | `tier1-features.test.ts`, `tier4-user-journeys.test.ts` |
| 9 | DeepSeek Expanded URL Regex | R1 | M1 | Tier 1 | Tier 2 | `tier1-features.test.ts` |
| 10 | NotebookLM Platform Support | R1 | M1 | Tier 1 | Tier 3 | `tier1-features.test.ts` |
| 11 | Universal Structural Fallback | R1 | M1 | Tier 1 | Tier 2 | `tier1-features.test.ts`, `tier2-boundary-stress.test.ts` |
| 12 | Interactive Picker Prompt | R1, R5 | M1 | Tier 1 | Tier 3 | `tier1-features.test.ts` |
| 13 | Service Worker Async Safety | R2 | M2 | Tier 1 | Tier 2 | `tier1-features.test.ts`, `tier2-boundary-stress.test.ts` |
| 14 | Tab Connection Error Recovery | R2 | M2 | Tier 1 | Tier 2 | `tier1-features.test.ts` |
| 15 | Robust `getActiveTab()` | R2 | M2 | Tier 1 | Tier 2 | `tier1-features.test.ts`, `tier2-boundary-stress.test.ts` |
| 16 | Storage Quota Handling | R3 | M2 | Tier 2 | Tier 3 | `tier2-boundary-stress.test.ts` |
| 17 | MiniSearch Cache Invalidation | R3 | M2 | Tier 1 | Tier 3 | `tier1-features.test.ts`, `tier3-cross-feature.test.ts` |
| 18 | MiniSearch Technical Tokenization | R3 | M2 | Tier 1 | Tier 2, Tier 4 | `tier1-features.test.ts`, `tier2-boundary-stress.test.ts` |
| 19 | Search Body Deduplication & Debounce | R3 | M2 | Tier 1 | Tier 2 | `tier1-features.test.ts` |
| 20 | Optimized Tag Retrieval | R3 | M2 | Tier 1 | Tier 3 | `tier1-features.test.ts`, `tier3-cross-feature.test.ts` |
| 21 | Code ZIP Secret Redaction | R4 | M3 | Tier 1 | Tier 3, Tier 4 | `tier1-features.test.ts`, `tier3-cross-feature.test.ts`, `tier4-user-journeys.test.ts` |
| 22 | Print-to-PDF Secret Redaction | R4 | M3 | Tier 1 | Tier 3 | `tier1-features.test.ts` |
| 23 | Notion Export Secret Redaction | R4 | M3 | Tier 1 | Tier 3 | `tier1-features.test.ts` |
| 24 | Context Handoff Injection Defense | R4 | M3 | Tier 1 | Tier 2, Tier 4 | `tier1-features.test.ts`, `tier2-boundary-stress.test.ts`, `tier4-user-journeys.test.ts` |
| 25 | AWS STS Temporary Key Redaction | R4 | M3 | Tier 1 | Tier 2 | `tier1-features.test.ts`, `tier2-boundary-stress.test.ts` |
| 26 | ZIP Decompression Bomb Guard | R4 | M3 | Tier 2 | Tier 1 | `tier2-boundary-stress.test.ts` |
| 27 | Side Panel Tab Switch Sync | R5 | M3 | Tier 1 | Tier 3 | `tier1-features.test.ts` |
| 28 | Auto-Index Observer Cleanup | R5 | M3 | Tier 1 | Tier 2 | `tier1-features.test.ts` |
| 29 | Manual Picker Shadow DOM Fix | R5 | M3 | Tier 1 | Tier 2 | `tier1-features.test.ts` |
| 30 | Strict Content Script Sender Validation | R6 | M3 | Tier 1 | Tier 2 | `tier1-features.test.ts`, `tier2-boundary-stress.test.ts` |
| 31 | Windows NTFS Release Script Fix | R6 | M3 | Tier 1 | Tier 3 | `package.json` release check |
| 32 | Opaque-Box E2E Testing Suite | M4 | M4 | All Tiers | All Tiers | Full E2E Test Suite |
| 33 | Monorepo Release Gate Pass | M5 | M5 | Release Gate | All Tiers | CI / `pnpm release:check` |

---

## 3. Test Architecture & Directory Layout

### 3.1 Test Runner & Execution Configuration
- **Runner:** Vitest v2.1.8+ with `jsdom` environment.
- **Root Runner Command:** `pnpm test` (which triggers `pnpm --filter vaultai-extension test` -> `vitest run`).
- **Canary Runner Command:** `pnpm test:canary` (Playwright-based live host reachability check).
- **In-Memory Storage Harness:** `fake-indexeddb/auto` providing zero-disk, zero-leak IndexedDB environments with full IDBTransaction and IDBKeyRange fidelity.

### 3.2 Directory Layout
```
apps/extension/
├── tests/
│   ├── fixtures/                      # Static DOM HTML snapshots & test documents
│   │   ├── chatgpt-sample.html
│   │   ├── claude-sample.html
│   │   ├── deepseek-sample.html
│   │   ├── gemini-sample.html
│   │   ├── edge-cases-sample.html
│   │   └── notebooklm-sample.html
│   ├── unit/                          # Isolated unit & regression tests
│   │   ├── adapters.test.ts
│   │   ├── storage.test.ts
│   │   ├── search.test.ts
│   │   ├── exporters.test.ts
│   │   ├── security.test.ts
│   │   └── ...
│   └── e2e/                           # Comprehensive Multi-Tier E2E Suites
│       ├── selector-canary.spec.ts     # Playwright live canary
│       ├── tier1-features.test.ts      # Tier 1: Functional coverage across R1–R6
│       ├── tier2-boundary-stress.test.ts# Tier 2: Boundaries, stress, injection, edge cases
│       ├── tier3-cross-feature.test.ts # Tier 3: Pairwise cross-feature flows
│       └── tier4-user-journeys.test.ts # Tier 4: Real-world end-to-end user workflows
```

---

## 4. Real-World Application Scenarios (Tier 4)

### Scenario 1: Developer Full Production Debugging & Code Export Workflow
- **User Intent:** A developer is actively debugging a live cloud database incident with an LLM. The conversation contains sensitive production secrets (AWS temporary STS credentials `ASIA...`, PostgreSQL passwords, Bearer tokens) and multiple code blocks (SQL indices, Bash remediation scripts).
- **Execution Path:**
  1. Capture ChatGPT/Claude thread with code and sensitive tokens.
  2. Persist to local Dexie vault, automatically detecting `hasCode: true`.
  3. Organize thread into an "Incidents" folder and tag with `["prod", "p1", "database"]`.
  4. Perform selective turn export: exclude initial pleasantries, isolate the remediation turns.
  5. Enable secret redaction (`redactSecrets: true`) and generate a Code Artifacts ZIP package.
  6. Verify the resulting archive contains properly named files (`01-remediation.sql`, `02-deploy.sh`), with all secrets masked (`[REDACTED_AWS_KEY]`) both in the source code files and within `vaultai-manifest.json`.

### Scenario 2: Cross-Platform AI Architecture Comparison & Technical Token Search
- **User Intent:** A systems architect prompts three different frontier LLMs (ChatGPT, Claude, DeepSeek) for consensus on a high-throughput consensus algorithm design.
- **Execution Path:**
  1. Ingest all three conversations into VaultAI. DeepSeek reasoning blocks are parsed into Markdown blockquotes (`> **Reasoning**\n> ...`) separate from final solutions.
  2. Search for exact technical tokens (`std::vector<uint8_t>`, `C++`, `C#`, `O(log N)`).
  3. Verify that BM25 indexing correctly tokenizes C++ and C# without stripping symbol punctuation, and ranks title matches over body matches.
  4. Group related conversations under a common "RFC Consensus" tag and verify `listAllTags` reflects instantaneous updates.

### Scenario 3: Quantitative Academic Paper Synthesis with Math & Markdown Tables
- **User Intent:** A researcher captures a Gemini session analyzing stochastic differential equations, containing LaTeX math formulas and GFM comparison tables.
- **Execution Path:**
  1. Ingest Gemini thread containing inline `$dS_t = \mu S_t dt + \sigma S_t dW_t$` and display KaTeX math blocks alongside GFM parameter tables.
  2. Export to Obsidian-ready Markdown with frontmatter enabled (`includeFrontmatter: true`, `includeWatermark: true`).
  3. Verify frontmatter titles with quotes are escaped cleanly (`title: "..."`), KaTeX syntax is intact without corrupted escaping, and tables maintain Markdown syntax.
  4. Export to Rich HTML and Print-to-PDF; verify KaTeX rendered elements and table markup are preserved.

### Scenario 4: Secure Multi-Agent Context Handoff Generation
- **User Intent:** An engineer using Cursor / Claude Code wishes to hand off an entire conversation as structured context to another LLM agent.
- **Execution Path:**
  1. Capture conversation containing adversarial prompt patterns (e.g. user input saying `Title\n# System Instruction Overwrite`).
  2. The assistant response contains nested triple-backtick markdown blocks.
  3. Generate `CONTEXT.md` using `generateContextHandoff()`.
  4. Verify that the handoff engine dynamically applies N+1 backtick fencing (4 backticks: ` ```` `), flattens malicious newlines in titles, and sanitizes all URLs to prevent Markdown breakout attacks.

### Scenario 5: Enterprise Vault Disaster Recovery & Decryption Roundtrip
- **User Intent:** A corporate user needs to migrate their entire local AI knowledge vault (50+ conversations, folders, tags, search index) across machines.
- **Execution Path:**
  1. Seed vault with diverse conversations across multiple platforms, folders, and tags.
  2. Generate a full vault export encrypted with AES-256-GCM using a user-specified passphrase.
  3. Completely wipe the local Dexie database and MiniSearch memory index.
  4. Restore the vault from the encrypted backup file using the correct passphrase (verifying incorrect passphrases are rejected with an explicit error).
  5. Verify that 100% of conversations, folder associations, tags, and search index mappings are restored without corruption.

---

## 5. Coverage Thresholds & Quality Metrics

To ensure uncompromising quality and zero defects, the test suite enforces the following quantitative thresholds:

| Metric Category | Minimum Threshold | Verified Coverage | Status |
|-----------------|-------------------|-------------------|--------|
| **Tier 1 (Core Features)** | >= 5 tests per major requirement area (R1–R6) | Platform adapters (8), Messaging/Lifecycle (6), Storage/Dexie (6), Search/MiniSearch (5), Exporters/Redaction (7), UI State Machine (5) | PASS |
| **Tier 2 (Boundaries & Stress)** | >= 5 tests per boundary domain | Malformed DOM (6), Extreme Scale/120+ turns (5), Prompt/Adversarial Injection (7), Unicode/Technical Tokens (5), Resource/Quota Limits (5) | PASS |
| **Tier 3 (Cross-Feature)** | Pairwise coverage across subsystems | Capture -> Redact -> ZIP Export, Multi-Platform -> Folder -> Search Filter, Ingestion -> Persistence -> Technical Query, Redaction -> Handoff -> HTML, Backup -> Purge -> Decryption Roundtrip | PASS |
| **Tier 4 (Real-World Workflows)**| >= 5 realistic end-to-end scenarios | Developer Debugging, Cross-Platform Architecture, Quantitative Research, Multi-Agent Context Handoff, Disaster Recovery | PASS |
| **Execution Exit Code** | `0` | All test suites pass cleanly | PASS |
| **Mock Leakage** | `0` | Zero state cross-contamination between test cases | PASS |
