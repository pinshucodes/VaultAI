#!/usr/bin/env node
/**
 * Computes SHA256SUMS.txt for built Chrome & Edge extension zips in apps/extension/.output/
 * and copies the Chrome zip, Edge zip, and SHA256SUMS.txt into apps/web/public/downloads/.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const extOutDir = path.join(root, 'apps', 'extension', '.output');
const webDownloadsDir = path.join(root, 'apps', 'web', 'public', 'downloads');

if (!fs.existsSync(extOutDir)) {
  throw new Error(`Extension output directory not found: ${extOutDir}`);
}

const zipFiles = fs
  .readdirSync(extOutDir)
  .filter((name) => /^vaultai-extension-.*-(?:chrome|edge)\.zip$/i.test(name))
  .sort();

if (zipFiles.length === 0) {
  throw new Error(`No Chrome or Edge release .zip artifacts found in ${extOutDir}`);
}

fs.mkdirSync(webDownloadsDir, { recursive: true });

const sumLines = [];
for (const fileName of zipFiles) {
  const srcPath = path.join(extOutDir, fileName);
  const buf = fs.readFileSync(srcPath);
  const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
  sumLines.push(`${sha256}  ${fileName}`);
  fs.copyFileSync(srcPath, path.join(webDownloadsDir, fileName));
}

const checksumContent = `${sumLines.join('\n')}\n`;
fs.writeFileSync(path.join(extOutDir, 'SHA256SUMS.txt'), checksumContent, 'utf-8');
fs.writeFileSync(path.join(webDownloadsDir, 'SHA256SUMS.txt'), checksumContent, 'utf-8');

console.log(`✓ Generated SHA256SUMS.txt and synced ${zipFiles.length} archive(s) to apps/web/public/downloads/`);
for (const line of sumLines) {
  console.log(`  ${line}`);
}
