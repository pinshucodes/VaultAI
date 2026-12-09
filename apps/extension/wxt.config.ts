import { defineConfig } from 'wxt';

function katexWoff2OnlyPlugin() {
  return {
    name: 'vaultai-katex-woff2-only',
    enforce: 'pre' as const,
    transform(code: string, id: string) {
      if (id.includes('katex') && id.endsWith('.css')) {
        const stripped = code
          .replace(/,?\s*url\([^)]+\.(?:woff|ttf)(?:\?[^)]*)?\)\s*format\([^)]*\)/gi, '')
          .replace(/src:\s*,/gi, 'src:');
        return { code: stripped, map: null };
      }
      return null;
    },
    generateBundle(_options: unknown, bundle: Record<string, unknown>) {
      for (const fileName of Object.keys(bundle)) {
        if (/KaTeX_.*\.(?:woff|ttf)$/i.test(fileName)) {
          delete bundle[fileName];
        }
      }
    },
  };
}

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  vite: () => ({
    plugins: [katexWoff2OnlyPlugin()],
  }),
  manifest: {
    name: 'VaultAI — Multi-LLM Chat Exporter & Organiser',
    short_name: 'VaultAI',
    description:
      'Local-first Side Panel workspace to capture, search, and export ChatGPT, Claude, Gemini, DeepSeek, Perplexity, Grok & NotebookLM.',
    version: '1.0.0',
    icons: {
      16: 'icon/16.png',
      32: 'icon/32.png',
      48: 'icon/48.png',
      128: 'icon/128.png',
    },
    permissions: ['storage', 'sidePanel', 'activeTab', 'alarms'],
    host_permissions: [
      'https://chatgpt.com/*',
      'https://claude.ai/*',
      'https://gemini.google.com/*',
      'https://chat.deepseek.com/*',
      'https://www.perplexity.ai/*',
      'https://perplexity.ai/*',
      'https://grok.com/*',
      'https://notebooklm.google.com/*',
      'https://live.dodopayments.com/*',
    ],
    optional_host_permissions: [
      'https://api.notion.com/*',
      'https://api.openai.com/*',
      'https://generativelanguage.googleapis.com/*',
    ],
    action: {
      default_title: 'Open VaultAI Side Panel',
      default_icon: {
        16: 'icon/16.png',
        32: 'icon/32.png',
        48: 'icon/48.png',
        128: 'icon/128.png',
      },
    },
    side_panel: {
      default_path: 'sidepanel.html',
    },
    commands: {
      'capture-current-chat': {
        suggested_key: {
          default: 'Alt+S',
        },
        description: 'Capture the active AI conversation into VaultAI',
      },
    },
  },
});
