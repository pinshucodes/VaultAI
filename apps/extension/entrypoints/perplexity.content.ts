import { perplexityAdapter } from '@/core/adapters/perplexity';
import { registerPlatformContentScript } from '@/core/content/register-adapter';

export default defineContentScript({
  matches: ['https://www.perplexity.ai/*', 'https://perplexity.ai/*'],
  runAt: 'document_idle',
  main() {
    registerPlatformContentScript(perplexityAdapter);
  },
});
