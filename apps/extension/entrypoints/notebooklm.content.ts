import { notebooklmAdapter } from '@/core/adapters/notebooklm';
import { registerPlatformContentScript } from '@/core/content/register-adapter';

export default defineContentScript({
  matches: ['https://notebooklm.google.com/*'],
  runAt: 'document_idle',
  main() {
    registerPlatformContentScript(notebooklmAdapter);
  },
});
