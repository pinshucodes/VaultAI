import { expect, test } from '@playwright/test';

const TARGETS = [
  { name: 'ChatGPT', url: 'https://chatgpt.com/' },
  { name: 'Claude', url: 'https://claude.ai/' },
  { name: 'Gemini', url: 'https://gemini.google.com/' },
  { name: 'DeepSeek', url: 'https://chat.deepseek.com/' },
  { name: 'Perplexity', url: 'https://www.perplexity.ai/' },
  { name: 'Grok', url: 'https://grok.com/' },
  { name: 'NotebookLM', url: 'https://notebooklm.google.com/' },
];

for (const target of TARGETS) {
  test(`Canary reachability & root landmark: ${target.name}`, async ({ page }) => {
    const response = await page.goto(target.url, {
      waitUntil: 'domcontentloaded',
      timeout: 25_000,
    });
    // Allow 200 or auth redirect/bot challenge status without DNS/TLS failure
    expect(response).not.toBeNull();
    expect(response!.status()).toBeLessThan(500);

    // Wait briefly for title/DOM to populate across SPAs or challenge redirects
    let title = await page.title();
    if (title.length === 0) {
      await page.waitForTimeout(2000);
      title = await page.title();
    }
    const content = await page.content();
    expect(title.length > 0 || content.length > 0).toBe(true);
  });
}
