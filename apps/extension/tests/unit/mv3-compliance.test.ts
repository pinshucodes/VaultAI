import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const EXT_ROOT = path.resolve(__dirname, '../..');

describe('MV3 Permission Minimization & Security Compliance (W5-03)', () => {
  it('declares zero broad host permissions in wxt.config.ts', () => {
    const config = fs.readFileSync(path.join(EXT_ROOT, 'wxt.config.ts'), 'utf-8');
    expect(config).not.toContain('<all_urls>');
    expect(config).not.toContain('*://*/*');
    expect(config).not.toContain('https://*/*');
    expect(config).toContain('https://chatgpt.com/*');
    expect(config).toContain('https://claude.ai/*');
    expect(config).toContain('https://gemini.google.com/*');
    expect(config).toContain('https://chat.deepseek.com/*');
  });

  it('contains zero eval or remote script execution patterns in core/', () => {
    const walk = (dir: string, acc: string[] = []): string[] => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full, acc);
        else if (/\.(ts|tsx)$/.test(entry.name)) acc.push(full);
      }
      return acc;
    };

    const files = walk(path.join(EXT_ROOT, 'core'));
    expect(files.length).toBeGreaterThan(5);
    for (const file of files) {
      const src = fs.readFileSync(file, 'utf-8');
      expect(src).not.toMatch(/\beval\s*\(/);
      expect(src).not.toMatch(/\bnew\s+Function\s*\(/);
    }
  });
});
