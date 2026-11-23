import { deepseekAdapter } from '@/core/adapters/deepseek';
import { registerPlatformContentScript } from '@/core/content/register-adapter';

export default defineContentScript({
  matches: ['https://chat.deepseek.com/*'],
  runAt: 'document_idle',
  main() {
    registerPlatformContentScript(deepseekAdapter);
  },
});
