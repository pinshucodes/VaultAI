import { claudeAdapter } from '@/core/adapters/claude';
import { registerPlatformContentScript } from '@/core/content/register-adapter';

export default defineContentScript({
  matches: ['https://claude.ai/*'],
  runAt: 'document_idle',
  main() {
    registerPlatformContentScript(claudeAdapter);
  },
});
