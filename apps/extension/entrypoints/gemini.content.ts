import { geminiAdapter } from '@/core/adapters/gemini';
import { registerPlatformContentScript } from '@/core/content/register-adapter';

export default defineContentScript({
  matches: ['https://gemini.google.com/*'],
  runAt: 'document_idle',
  main() {
    registerPlatformContentScript(geminiAdapter);
  },
});
