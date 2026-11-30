import { defineConfig } from 'wxt';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'VaultAI — AI Chat Exporter & Organiser (ChatGPT, Claude, Gemini, DeepSeek)',
    short_name: 'VaultAI',
    description:
      'Local-first Side Panel workspace to capture, organise, search, and export conversations from ChatGPT, Claude, Gemini, and DeepSeek.',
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
    ],
    optional_host_permissions: [],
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
  },
});
