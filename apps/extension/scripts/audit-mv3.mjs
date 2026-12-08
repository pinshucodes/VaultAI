#!/usr/bin/env node
/**
 * VaultAI MV3 Compliance & Security Audit Script
 * Verifies minimal permissions, zero broad host permissions, zero remote code execution,
 * and zero raw .innerHTML sinks across all extension source files.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const extRoot = path.resolve(__dirname, '..');

const ALLOWED_PERMISSIONS = new Set(['storage', 'sidePanel', 'activeTab', 'alarms']);
const FORBIDDEN_HOST_PATTERNS = ['<all_urls>', '*://*/*', 'http://*/*', 'https://*/*'];
const FORBIDDEN_CODE_PATTERNS = [
  { name: 'eval()', regex: /\beval\s*\(/ },
  { name: 'new Function()', regex: /\bnew\s+Function\s*\(/ },
  { name: 'document.write()', regex: /\bdocument\.write\s*\(/ },
  { name: 'Unsafe .innerHTML assignment', regex: /\.innerHTML\s*=/ },
  {
    name: 'Unsafe dangerouslySetInnerHTML (outside audited PrintView.tsx)',
    regex: /dangerouslySetInnerHTML\s*=/,
    isAllowed: (filePath) => filePath.endsWith('PrintView.tsx'),
  },
  { name: 'Remote external <script>', regex: /<script[^>]+src=["']https?:\/\//i },
];

const errors = [];

function walkFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, out);
    } else if (/\.(ts|tsx|js|mjs|html)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

const sourceFiles = [
  ...walkFiles(path.join(extRoot, 'core')),
  ...walkFiles(path.join(extRoot, 'entrypoints')),
];

let onMessageListenerCount = 0;

function findNamedListenerFn(sourceFile, fnName) {
  let found = null;
  function visit(node) {
    if (found) return;
    if (ts.isFunctionDeclaration(node) && node.name?.text === fnName) {
      found = node;
      return;
    }
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === fnName &&
      node.initializer &&
      (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer))
    ) {
      found = node.initializer;
      return;
    }
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);
  return found;
}

function unwrapExpr(expr) {
  let cur = expr;
  while (cur && (ts.isParenthesizedExpression(cur) || ts.isAsExpression(cur))) {
    cur = cur.expression;
  }
  return cur;
}

function checkOnMessageListeners(filePath, content) {
  if (!content.includes('onMessage')) return;
  const scriptKind = filePath.endsWith('.tsx')
    ? ts.ScriptKind.TSX
    : filePath.endsWith('.ts')
      ? ts.ScriptKind.TS
      : ts.ScriptKind.JS;
  const sf = ts.createSourceFile(filePath, content, ts.ScriptTarget.Latest, true, scriptKind);
  const relPath = path.relative(extRoot, filePath);

  function visit(node) {
    if (ts.isCallExpression(node)) {
      const callee = unwrapExpr(node.expression);
      if (ts.isPropertyAccessExpression(callee) && callee.name.text === 'addListener') {
        const target = unwrapExpr(callee.expression);
        if (ts.isPropertyAccessExpression(target) && target.name.text === 'onMessage') {
          onMessageListenerCount += 1;
          const arg = node.arguments[0] ? unwrapExpr(node.arguments[0]) : null;
          let listenerFn = null;
          if (arg && (ts.isArrowFunction(arg) || ts.isFunctionExpression(arg))) {
            listenerFn = arg;
          } else if (arg && ts.isIdentifier(arg)) {
            listenerFn = findNamedListenerFn(sf, arg.text);
          }

          if (!listenerFn) {
            errors.push(`Unresolved onMessage.addListener callback in ${relPath}`);
          } else if (listenerFn.parameters.length < 2) {
            errors.push(
              `onMessage listener in ${relPath} is missing the sender parameter required to verify chrome.runtime.id`,
            );
          } else {
            const senderParam = listenerFn.parameters[1].name;
            const senderName = ts.isIdentifier(senderParam) ? senderParam.text : '';
            const bodyText = listenerFn.body ? listenerFn.body.getText(sf) : '';
            const escapedSender = senderName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const hasForwardCheck =
              Boolean(senderName) &&
              new RegExp(
                `\\b${escapedSender}(?:\\?\\.)?\\.id\\s*(?:!==|===)\\s*chrome(?:\\?\\.)?\\.runtime(?:\\?\\.)?\\.id\\b`,
              ).test(bodyText);
            const hasReverseCheck =
              Boolean(senderName) &&
              new RegExp(
                `\\bchrome(?:\\?\\.)?\\.runtime(?:\\?\\.)?\\.id\\s*(?:!==|===)\\s*${escapedSender}(?:\\?\\.)?\\.id\\b`,
              ).test(bodyText);
            if (!senderName || (!hasForwardCheck && !hasReverseCheck)) {
              errors.push(
                `onMessage listener in ${relPath} must verify ${senderName || 'sender'}.id === chrome.runtime.id`,
              );
            }
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);
}

for (const file of sourceFiles) {
  const content = fs.readFileSync(file, 'utf-8');
  for (const rule of FORBIDDEN_CODE_PATTERNS) {
    if (rule.regex.test(content) && !rule.isAllowed?.(file)) {
      errors.push(`Forbidden pattern [${rule.name}] found in ${path.relative(extRoot, file)}`);
    }
  }
  checkOnMessageListeners(file, content);
}

if (onMessageListenerCount === 0) {
  errors.push('Expected at least one chrome.runtime.onMessage.addListener in extension source.');
}

const wxtConfigPath = path.join(extRoot, 'wxt.config.ts');
const wxtConfig = fs.readFileSync(wxtConfigPath, 'utf-8');
for (const pattern of FORBIDDEN_HOST_PATTERNS) {
  if (wxtConfig.includes(pattern)) {
    errors.push(`Forbidden broad host permission "${pattern}" found in wxt.config.ts`);
  }
}

const builtManifestPath = path.join(extRoot, '.output', 'chrome-mv3', 'manifest.json');
if (fs.existsSync(builtManifestPath)) {
  const manifest = JSON.parse(fs.readFileSync(builtManifestPath, 'utf-8'));
  if (manifest.manifest_version !== 3) {
    errors.push(`Expected manifest_version 3, got ${manifest.manifest_version}`);
  }
  for (const perm of manifest.permissions ?? []) {
    if (!ALLOWED_PERMISSIONS.has(perm)) {
      errors.push(`Unapproved permission "${perm}" in built manifest.json`);
    }
  }
  for (const host of [
    ...(manifest.host_permissions ?? []),
    ...(manifest.optional_host_permissions ?? []),
  ]) {
    if (FORBIDDEN_HOST_PATTERNS.includes(host)) {
      errors.push(`Forbidden broad host permission "${host}" in built manifest.json`);
    }
  }
}

if (errors.length > 0) {
  console.error('VaultAI MV3 Security Audit FAILED:');
  for (const err of errors) {
    console.error('  ✗', err);
  }
  process.exit(1);
}

console.log(
  `✓ VaultAI MV3 Security Audit passed (${sourceFiles.length} source files scanned, ${onMessageListenerCount} onMessage listeners verified, zero forbidden patterns, innerHTML sinks, or broad permissions).`,
);
