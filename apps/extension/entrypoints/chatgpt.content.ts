import { chatgptAdapter } from '@/core/adapters/chatgpt';
import { registerPlatformContentScript } from '@/core/content/register-adapter';

export default defineContentScript({
  matches: ['https://chatgpt.com/*'],
  runAt: 'document_idle',
  main() {
    registerPlatformContentScript(chatgptAdapter);
  },
});
