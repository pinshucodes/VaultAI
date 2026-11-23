# VaultAI — Week 5 Closed Beta & Pre-Submission QA Playbook

## 1. Automated Gate Before Distributing Beta Zip
Run from workspace root:
```bash
pnpm install
pnpm typecheck
pnpm test
pnpm build:ext
pnpm audit:mv3
pnpm zip:ext
```

## 2. 10-Point Manual Cross-Platform QA Matrix
Verify each check across **ChatGPT**, **Claude**, **Google Gemini**, and **DeepSeek**:
1. **Zero-Login First Capture (< 30s):** Install unpacked build, open an existing thread, click **Capture Current Chat** — verify zero signup wall and clean save.
2. **Code Block Fidelity:** Confirm language tags (`ts`, `py`, `sql`, `lua`) and nested triple-backtick fences export cleanly to `.md`.
3. **Math & Tables:** Confirm inline `$...$`, display `$$...$$`, and GFM tables render properly in Obsidian and in the Print-Tab PDF preview.
4. **DeepSeek Reasoning Blocks:** Confirm DeepSeek-R1 thinking blocks are preserved cleanly as `> **Reasoning**` quotes.
5. **Non-Destructive Re-Capture:** Assign a folder + tags + pin, add a new turn in the LLM, re-capture — verify folder, tags, and pin remain intact.
6. **Selective Turn Export:** Uncheck chitchat turns and export `.md`, `.txt`, `.json`, and Styled PDF — verify excluded turns never appear.
7. **Offline Search:** Toggle browser DevTools to Offline mode; verify instant fuzzy search across title, tags, and body.
8. **Code Extractor ZIP (Pro):** Verify single-file download and **Download All as ZIP** produce valid files + `vaultai-manifest.json`.
9. **Context Handoff (Pro):** Copy `CONTEXT.md` from a Claude thread and paste into ChatGPT/Gemini — verify immediate continuation without re-explaining.
10. **Manual Container Fallback:** Trigger **Manual Pick**, click a thread container, and confirm clean Markdown capture.

## 3. Closed Beta Recruitment (Target: 25–50 Testers)
- **Communities:** `r/ObsidianMD` (angle: 1-click YAML frontmatter from Claude/ChatGPT/Gemini), `r/ClaudeAI`, `r/ChatGPT`, developer Discords, and X/Twitter build-in-public thread.
- **Feedback Channel:** Direct testers to `/report` for broken selectors or layout bugs.
- **Exit Gate for Week 6 CWS Submission:** Zero P0 extraction bugs across all 4 platforms, clean `pnpm audit:mv3` pass, and live `/privacy` URL verified.
