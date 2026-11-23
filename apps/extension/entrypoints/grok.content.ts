import { grokAdapter } from '@/core/adapters/grok';
import { registerPlatformContentScript } from '@/core/content/register-adapter';

export default defineContentScript({
  matches: ['https://grok.com/*'],
  runAt: 'document_idle',
  main() {
    registerPlatformContentScript(grokAdapter);
  },
});
