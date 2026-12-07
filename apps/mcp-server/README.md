# `vaultai-mcp` — Local MCP Bridge for Coding Agents

Expose your exported VaultAI browser chats (ChatGPT, Claude, Gemini, DeepSeek, Perplexity, Grok, NotebookLM) directly to **Claude Code**, **Cursor**, **Windsurf**, and **Gemini CLI** over local `stdio` — 100% offline.

## Quick Setup (`npx -y vaultai-mcp`)

1. Open the VaultAI Side Panel → **Settings** (or **Bulk Export**) and click **Export All Vault for MCP (`vaultai-mcp-export.json`)**.
2. Leave the downloaded `vaultai-mcp-export*.json` in `~/Downloads` (zero-config fallback), sync directly into `~/vaultai-exports`, or set a custom `VAULTAI_EXPORT_DIR`.
3. Add `vaultai` to your MCP config (`~/.claude.json`, Cursor `.cursor/mcp.json`, Windsurf, or Gemini CLI settings):

```json
{
  "mcpServers": {
    "vaultai": {
      "command": "npx",
      "args": ["-y", "vaultai-mcp"]
    }
  }
}
```

*(Optionally add `"env": { "VAULTAI_EXPORT_DIR": "/Users/you/vaultai-exports" }` if you store snapshots outside `~/Downloads` or `~/vaultai-exports`.)*

## Local Monorepo / Source Setup

If running directly from the VaultAI monorepo instead of npm:

```bash
pnpm --filter vaultai-mcp build
```

```json
{
  "mcpServers": {
    "vaultai": {
      "command": "node",
      "args": ["/path/to/vaultai/apps/mcp-server/dist/index.js"],
      "env": {
        "VAULTAI_EXPORT_DIR": "/Users/you/vaultai-exports"
      }
    }
  }
}
```

## Available Tools
- `list_threads(platform?, limit?)` — List exported conversations sorted by recency.
- `search_vault(query, platform?, hasCode?)` — Search across titles, tags, and message bodies.
- `get_thread(conversationId)` — Retrieve the full Markdown transcript of a conversation.
- `get_code_artifacts(conversationId, language?)` — Extract fenced code blocks from a conversation.
