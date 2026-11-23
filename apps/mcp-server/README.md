# `vaultai-mcp` — Local MCP Bridge for Coding Agents

Expose your exported VaultAI browser chats (ChatGPT, Claude, Gemini, DeepSeek, Perplexity, Grok) directly to **Claude Code**, **Cursor**, **Windsurf**, and **Gemini CLI** over local `stdio` — 100% offline.

## Setup

```bash
pnpm --filter vaultai-mcp build
```

Add to your MCP config (`~/.claude.json`, Cursor MCP settings, or Gemini CLI settings):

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
- `search_vault(query, platform?, hasCode?)`
- `get_thread(conversationId)`
- `get_code_artifacts(conversationId, language?)`
