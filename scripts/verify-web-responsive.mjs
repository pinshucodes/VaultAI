#!/usr/bin/env node
import { execSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require(
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../apps/extension/node_modules/@playwright/test'),
);

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const webDir = path.join(root, 'apps', 'web');
const PORT = 3199;
const BASE_URL = `http://127.0.0.1:${PORT}`;

async function waitForServer(url, timeoutMs = 25_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Server at ${url} did not become ready within ${timeoutMs}ms`);
}

const server = spawn(
  process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm',
  ['--filter', 'vaultai-web', 'exec', 'next', 'start', '-p', String(PORT), '-H', '127.0.0.1'],
  { cwd: root, stdio: 'pipe', shell: process.platform === 'win32' },
);

let browser;
try {
  await waitForServer(`${BASE_URL}/`);

  // Verify static download artifacts & pages return HTTP 200
  for (const route of [
    '/',
    '/welcome',
    '/privacy',
    '/report',
    '/downloads/vaultai-extension-1.0.0-chrome.zip',
    '/downloads/vaultai-extension-1.0.0-edge.zip',
    '/downloads/SHA256SUMS.txt',
  ]) {
    const res = await fetch(`${BASE_URL}${route}`);
    if (res.status !== 200) {
      throw new Error(`Expected HTTP 200 for ${route}, got ${res.status}`);
    }
    console.log(`✓ HTTP 200 ${route}`);
  }

  browser = await chromium.launch({ headless: true });
  const viewports = [
    { name: 'mobile', width: 375, height: 812 },
    { name: 'tablet', width: 768, height: 1024 },
    { name: 'desktop', width: 1440, height: 900 },
  ];

  const errors = [];
  for (const vp of viewports) {
    const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    const page = await context.newPage();
    page.on('pageerror', (err) => errors.push(`${vp.name} pageerror: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`${vp.name} console.error: ${msg.text()}`);
    });

    for (const p of ['/', '/welcome', '/privacy', '/report']) {
      await page.goto(`${BASE_URL}${p}`, { waitUntil: 'networkidle' });
      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      if (overflow.scrollWidth > overflow.clientWidth) {
        throw new Error(
          `Horizontal overflow on ${p} at ${vp.name} (${vp.width}x${vp.height}): scrollWidth=${overflow.scrollWidth} > clientWidth=${overflow.clientWidth}`,
        );
      }
      console.log(`✓ ${vp.name} (${vp.width}x${vp.height}) ${p}: 0 overflow`);
    }

    await context.close();
  }

  if (errors.length > 0) {
    throw new Error(`Console/page errors detected:\n${errors.join('\n')}`);
  }

  console.log('✓ All responsive web & download checks passed with 0 overflow and 0 console/page errors.');
} finally {
  if (browser) await browser.close();
  if (server.pid) {
    if (process.platform === 'win32') {
      try {
        execSync(`taskkill /pid ${server.pid} /T /F`, { stdio: 'ignore' });
      } catch {
        // ignore
      }
    } else {
      server.kill();
    }
  }
}
