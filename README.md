# VaultAI — Local-First Multi-LLM Chat Vault & Exporter

Monorepo containing the Chrome/Edge Manifest V3 Side Panel extension (`apps/extension`), passive remote selector Cloudflare Worker (`apps/worker`), Next.js marketing & SEO site (`apps/web`), and local MCP server bridge (`apps/mcp-server`).

## Quickstart

```bash
pnpm install
pnpm release:check
pnpm dev:ext
```

## Documentation Map
- **[`AGENTS.md`](./AGENTS.md)** — Onboarding, commands, and non-negotiable security/architecture invariants for continuing development in Antigravity or any coding agent.
- **[`docs/INDEX.md`](./docs/INDEX.md)** — Master index of all technical reports, architecture specs, test inventories, and launch kits.
- **[`docs/reports/IMPLEMENTATION_PROOF_REPORT.md`](./docs/reports/IMPLEMENTATION_PROOF_REPORT.md)** — Proof-based inventory mapping every implemented feature to exact file paths, line counts, exported symbols, and tests.
- **[`docs/reports/SECURITY_AUDIT_REPORT.md`](./docs/reports/SECURITY_AUDIT_REPORT.md)** — Evidence-based security review and verified mitigations.
- **[`docs/architecture/SYSTEM_ARCHITECTURE.md`](./docs/architecture/SYSTEM_ARCHITECTURE.md)** — End-to-end MV3, storage, search, worker, and MCP architecture.
- **[`docs/architecture/TESTING_AND_CI.md`](./docs/architecture/TESTING_AND_CI.md)** — Inventory of all 12 Vitest suites (38 test cases), Playwright canary, and GitHub Actions pipelines.
- **[`docs/launch/`](./docs/launch/)** — Beta QA playbook, Chrome Web Store / Edge submission kit, and public launch copy.
- **[`docs/roadmap/V1_1_ROADMAP.md`](./docs/roadmap/V1_1_ROADMAP.md)** — Post-launch roadmap and historical security log.
