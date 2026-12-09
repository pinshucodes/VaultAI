#!/usr/bin/env node
/**
 * One-command Dodo Payments Test -> Live Mode cutover script.
 * Usage:
 *   node scripts/cutover-dodo-live.mjs \
 *     --lifetime="https://checkout.dodopayments.com/buy/pdt_..." \
 *     --annual="https://checkout.dodopayments.com/buy/pdt_..." \
 *     --monthly="https://checkout.dodopayments.com/buy/pdt_..."
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function parseArg(name) {
  const prefix = `--${name}=`;
  const hit = process.argv.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length).trim() : '';
}

function validateLiveCheckoutUrl(url, label) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`Invalid URL for --${label}: ${url}`);
  }
  if (parsed.protocol !== 'https:' || parsed.hostname !== 'checkout.dodopayments.com') {
    throw new Error(
      `--${label} must use live hostname https://checkout.dodopayments.com/... (got ${url})`,
    );
  }
  if (!/\/buy\/pdt_[a-zA-Z0-9_]+/.test(parsed.pathname)) {
    throw new Error(`--${label} path must match /buy/pdt_... (got ${parsed.pathname})`);
  }
  if (!parsed.searchParams.has('quantity')) {
    parsed.searchParams.set('quantity', '1');
  }
  if (!parsed.searchParams.has('redirect_url')) {
    parsed.searchParams.set('redirect_url', 'https://vaultai.itsstoic.online/welcome');
  }
  return parsed.toString();
}

const lifetime = validateLiveCheckoutUrl(parseArg('lifetime'), 'lifetime');
const annual = validateLiveCheckoutUrl(parseArg('annual'), 'annual');
const monthly = validateLiveCheckoutUrl(parseArg('monthly'), 'monthly');

const extEnvPath = path.join(root, 'apps', 'extension', '.env.production');
fs.writeFileSync(
  extEnvPath,
  [
    '# Live Mode production build variables for VaultAI extension',
    'VITE_SELECTOR_CONFIG_URL=https://vaultai.itsstoic.online/v1/selectors',
    'VITE_DODO_API_BASE=https://live.dodopayments.com',
    `VITE_DODO_CHECKOUT_MONTHLY=${monthly}`,
    `VITE_DODO_CHECKOUT_ANNUAL=${annual}`,
    `VITE_DODO_CHECKOUT_LIFETIME=${lifetime}`,
    '',
  ].join('\n'),
  'utf-8',
);

const dodoTsPath = path.join(root, 'apps', 'extension', 'core', 'licensing', 'dodo.ts');
let dodoTs = fs.readFileSync(dodoTsPath, 'utf-8');
dodoTs = dodoTs
  .replace(/https:\/\/test\.dodopayments\.com/g, 'https://live.dodopayments.com')
  .replace(
    /(const CHECKOUT_LIFETIME_URL =[\s\S]*?)(?:'|`)(https:\/\/(?:test\.)?checkout\.dodopayments\.com\/buy\/pdt_[^'`]+)(?:'|`)/,
    `$1'${lifetime}'`,
  )
  .replace(
    /(checkoutMonthly:[\s\S]*?)(?:'|`)(https:\/\/(?:test\.)?checkout\.dodopayments\.com\/buy\/pdt_[^'`]+)(?:'|`)/,
    `$1'${monthly}'`,
  )
  .replace(
    /(checkoutAnnual:[\s\S]*?)(?:'|`)(https:\/\/(?:test\.)?checkout\.dodopayments\.com\/buy\/pdt_[^'`]+)(?:'|`)/,
    `$1'${annual}'`,
  );
fs.writeFileSync(dodoTsPath, dodoTs, 'utf-8');

const webPagePath = path.join(root, 'apps', 'web', 'app', 'page.tsx');
let webPage = fs.readFileSync(webPagePath, 'utf-8');
webPage = webPage
  .replace(
    /(const MONTHLY_URL =[\s\S]*?)(?:'|`)(https:\/\/(?:test\.)?checkout\.dodopayments\.com\/buy\/pdt_[^'`]+)(?:'|`)/,
    `$1'${monthly}'`,
  )
  .replace(
    /(const ANNUAL_URL =[\s\S]*?)(?:'|`)(https:\/\/(?:test\.)?checkout\.dodopayments\.com\/buy\/pdt_[^'`]+)(?:'|`)/,
    `$1'${annual}'`,
  )
  .replace(
    /(const LIFETIME_URL =[\s\S]*?)(?:'|`)(https:\/\/(?:test\.)?checkout\.dodopayments\.com\/buy\/pdt_[^'`]+)(?:'|`)/,
    `$1'${lifetime}'`,
  );
fs.writeFileSync(webPagePath, webPage, 'utf-8');

const webEnvPath = path.join(root, 'apps', 'web', '.env.local');
if (fs.existsSync(webEnvPath)) {
  let webEnv = fs.readFileSync(webEnvPath, 'utf-8');
  webEnv = webEnv
    .replace(/^NEXT_PUBLIC_DODO_CHECKOUT_MONTHLY=.*?\r?$/m, `NEXT_PUBLIC_DODO_CHECKOUT_MONTHLY=${monthly}`)
    .replace(/^NEXT_PUBLIC_DODO_CHECKOUT_ANNUAL=.*?\r?$/m, `NEXT_PUBLIC_DODO_CHECKOUT_ANNUAL=${annual}`)
    .replace(/^NEXT_PUBLIC_DODO_CHECKOUT_LIFETIME=.*?\r?$/m, `NEXT_PUBLIC_DODO_CHECKOUT_LIFETIME=${lifetime}`);
  fs.writeFileSync(webEnvPath, webEnv, 'utf-8');
}

for (const [label, filePath] of [
  ['apps/extension/.env.production', extEnvPath],
  ['apps/extension/core/licensing/dodo.ts', dodoTsPath],
  ['apps/web/app/page.tsx', webPagePath],
  ...(fs.existsSync(webEnvPath) ? [['apps/web/.env.local', webEnvPath]] : []),
]) {
  const updatedText = fs.readFileSync(filePath, 'utf-8');
  if (
    updatedText.includes('test.checkout.dodopayments.com') ||
    updatedText.includes('https://test.dodopayments.com')
  ) {
    throw new Error(`Cutover assertion failed: Test Mode Dodo URL still present in ${label}`);
  }
  if (!updatedText.includes(lifetime) || !updatedText.includes(annual) || !updatedText.includes(monthly)) {
    throw new Error(`Cutover assertion failed: expected live URLs missing in ${label}`);
  }
}

console.log('✓ Updated extension & web to Dodo Payments LIVE mode.');
console.log('Verify Dodo Live Mode product settings:');
console.log('  - Redirect URL: https://vaultai.itsstoic.online/welcome');
console.log('  - Lifetime product metadata: { "tier": "lifetime" }, activation limit: 3');
console.log('Next required commands:');
console.log('  1. pnpm release:check');
console.log('  2. Update Vercel env vars (NEXT_PUBLIC_DODO_CHECKOUT_MONTHLY/ANNUAL/LIFETIME) & redeploy');
console.log('  3. Set GitHub Actions Secrets via gh secret set:');
console.log('     gh secret set VITE_SELECTOR_CONFIG_URL -b "https://vaultai.itsstoic.online/v1/selectors"');
console.log('     gh secret set VITE_DODO_API_BASE -b "https://live.dodopayments.com"');
console.log(`     gh secret set VITE_DODO_CHECKOUT_MONTHLY -b "${monthly}"`);
console.log(`     gh secret set VITE_DODO_CHECKOUT_ANNUAL -b "${annual}"`);
console.log(`     gh secret set VITE_DODO_CHECKOUT_LIFETIME -b "${lifetime}"`);
