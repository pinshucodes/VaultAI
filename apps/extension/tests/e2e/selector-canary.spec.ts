import { expect, test } from '@playwright/test';

const TARGETS = [
  { name: 'ChatGPT', url: 'https://chatgpt.com/' },
  { name: 'Claude', url: 'https://claude.ai/' },
  { name: 'Gemini', url: 'https://gemini.google.com/' },
  { name: 'DeepSeek', url: 'https://chat.deepseek.com/' },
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
    const title = await page.title();
    expect(title.length).toBeGreaterThan(0);
  });
}
