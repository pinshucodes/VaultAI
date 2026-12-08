import fs from 'node:fs';
import path from 'node:path';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import ts from 'typescript';
import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { App } from '@/entrypoints/sidepanel/App';

const EXT_ROOT = path.resolve(__dirname, '../..');

function walkTsFiles(dir: string, acc: string[] = []): string[] {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkTsFiles(full, acc);
    else if (/\.(ts|tsx)$/.test(entry.name)) acc.push(full);
  }
  return acc;
}

describe('MV3 Permission Minimization & Security Compliance (W5-03)', () => {
  it('declares zero broad host permissions in wxt.config.ts', () => {
    const config = fs.readFileSync(path.join(EXT_ROOT, 'wxt.config.ts'), 'utf-8');
    expect(config).not.toContain('<all_urls>');
    expect(config).not.toContain('*://*/*');
    expect(config).not.toContain('https://*/*');
    expect(config).not.toContain('http://*/*');
    expect(config).toContain('https://chatgpt.com/*');
    expect(config).toContain('https://claude.ai/*');
    expect(config).toContain('https://gemini.google.com/*');
    expect(config).toContain('https://chat.deepseek.com/*');
    expect(config).toContain('https://api.notion.com/*');
    expect(config).toContain('https://api.openai.com/*');
    expect(config).toContain('https://generativelanguage.googleapis.com/*');
  });

  it('contains zero eval or remote script execution patterns in core/', () => {
    const files = walkTsFiles(path.join(EXT_ROOT, 'core'));
    expect(files.length).toBeGreaterThan(5);
    for (const file of files) {
      const src = fs.readFileSync(file, 'utf-8');
      expect(src).not.toMatch(/\beval\s*\(/);
      expect(src).not.toMatch(/\bnew\s+Function\s*\(/);
    }
  });

  it('enforces sender.id === chrome.runtime.id on every chrome.runtime.onMessage listener across core/ and entrypoints/', () => {
    const files = [
      ...walkTsFiles(path.join(EXT_ROOT, 'core')),
      ...walkTsFiles(path.join(EXT_ROOT, 'entrypoints')),
    ];

    let listenerCount = 0;

    const unwrap = (expr: ts.Expression): ts.Expression => {
      let cur = expr;
      while (ts.isParenthesizedExpression(cur) || ts.isAsExpression(cur)) {
        cur = cur.expression;
      }
      return cur;
    };

    const findNamedFn = (
      sf: ts.SourceFile,
      name: string,
    ): ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression | null => {
      let hit: ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression | null = null;
      const visit = (n: ts.Node) => {
        if (hit) return;
        if (ts.isFunctionDeclaration(n) && n.name?.text === name) {
          hit = n;
          return;
        }
        if (
          ts.isVariableDeclaration(n) &&
          ts.isIdentifier(n.name) &&
          n.name.text === name &&
          n.initializer &&
          (ts.isArrowFunction(n.initializer) || ts.isFunctionExpression(n.initializer))
        ) {
          hit = n.initializer;
          return;
        }
        ts.forEachChild(n, visit);
      };
      visit(sf);
      return hit;
    };

    for (const file of files) {
      const src = fs.readFileSync(file, 'utf-8');
      if (!src.includes('onMessage')) continue;
      const sf = ts.createSourceFile(
        file,
        src,
        ts.ScriptTarget.Latest,
        true,
        file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
      );

      const visit = (node: ts.Node) => {
        if (ts.isCallExpression(node)) {
          const callee = unwrap(node.expression);
          if (ts.isPropertyAccessExpression(callee) && callee.name.text === 'addListener') {
            const target = unwrap(callee.expression);
            if (ts.isPropertyAccessExpression(target) && target.name.text === 'onMessage') {
              listenerCount += 1;
              const arg = node.arguments[0] ? unwrap(node.arguments[0]) : null;
              const fn =
                arg && (ts.isArrowFunction(arg) || ts.isFunctionExpression(arg))
                  ? arg
                  : arg && ts.isIdentifier(arg)
                    ? findNamedFn(sf, arg.text)
                    : null;

              expect(fn, `Unresolved onMessage listener in ${file}`).not.toBeNull();
              expect(
                fn!.parameters.length,
                `Missing sender parameter in ${file}`,
              ).toBeGreaterThanOrEqual(2);
              const senderName = ts.isIdentifier(fn!.parameters[1]!.name)
                ? fn!.parameters[1]!.name.text
                : '';
              expect(senderName, `Unnamed sender parameter in ${file}`).not.toBe('');
              const bodyText = fn!.body?.getText(sf) ?? '';
              const escaped = senderName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
              const forward = new RegExp(
                `\\b${escaped}(?:\\?\\.)?\\.id\\s*(?:!==|===)\\s*chrome(?:\\?\\.)?\\.runtime(?:\\?\\.)?\\.id\\b`,
              );
              const reverse = new RegExp(
                `\\bchrome(?:\\?\\.)?\\.runtime(?:\\?\\.)?\\.id\\s*(?:!==|===)\\s*${escaped}(?:\\?\\.)?\\.id\\b`,
              );
              expect(
                forward.test(bodyText) || reverse.test(bodyText),
                `onMessage listener in ${file} must verify ${senderName}.id === chrome.runtime.id`,
              ).toBe(true);
            }
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(sf);
    }

    expect(listenerCount).toBeGreaterThanOrEqual(4);
  });

  it('SidePanel App runtime listener rejects external or missing sender.id and accepts own runtime.id', async () => {
    const listeners: Array<
      (msg: unknown, sender: chrome.runtime.MessageSender) => void
    > = [];
    const tabUpdatedListeners: Array<
      (tabId: number, changeInfo: chrome.tabs.TabChangeInfo, tab?: chrome.tabs.Tab) => void
    > = [];
    const origChrome = (globalThis as { chrome?: unknown }).chrome;
    const origActEnv = (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean })
      .IS_REACT_ACT_ENVIRONMENT;
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true;

    (globalThis as { chrome: unknown }).chrome = {
      runtime: {
        id: 'vaultai-real-extension-id',
        sendMessage: vi.fn().mockResolvedValue({ ok: true, supported: false, platform: null, url: null, title: null }),
        onMessage: {
          addListener: vi.fn((fn) => {
            listeners.push(fn);
          }),
          removeListener: vi.fn(),
        },
      },
      tabs: {
        onActivated: { addListener: vi.fn(), removeListener: vi.fn() },
        onUpdated: { addListener: vi.fn((fn) => tabUpdatedListeners.push(fn)), removeListener: vi.fn() },
      },
      storage: {
        local: {
          get: vi.fn().mockResolvedValue({}),
          set: vi.fn().mockResolvedValue(undefined),
        },
      },
    };

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    try {
      await act(async () => {
        root.render(React.createElement(App));
      });

      expect(listeners).toHaveLength(1);
      const listener = listeners[0]!;

      const validPayload = {
        type: 'VAULT_CONVERSATION_SAVED',
        isNew: true,
        conversation: {
          id: 'conv_runtime_test',
          platform: 'claude',
          externalId: 'rt1',
          url: 'https://claude.ai/chat/rt1',
          title: 'Trusted Capture Title',
          model: null,
          folderId: null,
          tags: [],
          pinned: false,
          createdAt: '2026-11-21T10:00:00.000Z',
          updatedAt: '2026-11-21T10:00:00.000Z',
          hasCode: false,
          messages: [
            {
              id: 'm1',
              role: 'user',
              contentMarkdown: 'hello',
              timestamp: '2026-11-21T10:00:00.000Z',
              codeBlocks: [],
            },
          ],
        },
      };

      // Spoofed external extension sender must be rejected
      await act(async () => {
        listener(validPayload, { id: 'spoofed-evil-extension-id' } as chrome.runtime.MessageSender);
      });
      expect(container.textContent).not.toContain('Trusted Capture Title');

      // Missing sender.id must be rejected
      await act(async () => {
        listener(validPayload, {} as chrome.runtime.MessageSender);
      });
      expect(container.textContent).not.toContain('Trusted Capture Title');

      // Malformed payload from valid sender must not crash
      await act(async () => {
        listener(
          { type: 'VAULT_CONVERSATION_SAVED', conversation: null, isNew: true },
          { id: 'vaultai-real-extension-id' } as chrome.runtime.MessageSender,
        );
      });

      // Valid own-extension sender must be accepted
      await act(async () => {
        listener(validPayload, { id: 'vaultai-real-extension-id' } as chrome.runtime.MessageSender);
      });
      expect(container.textContent).toContain('Captured "Trusted Capture Title" (1 turns).');

      // Background tab completion (tab.active === false) must NOT clear status banner
      expect(tabUpdatedListeners).toHaveLength(1);
      await act(async () => {
        tabUpdatedListeners[0]!(99, { status: 'complete' }, { active: false } as chrome.tabs.Tab);
      });
      expect(container.textContent).toContain('Captured "Trusted Capture Title" (1 turns).');

      // Spoofed VAULT_CAPTURE_ERROR must be rejected; own-extension VAULT_CAPTURE_ERROR must display
      await act(async () => {
        listener(
          { type: 'VAULT_CAPTURE_ERROR', error: 'Spoofed error' },
          { id: 'evil-ext' } as chrome.runtime.MessageSender,
        );
      });
      expect(container.textContent).not.toContain('Spoofed error');

      await act(async () => {
        listener(
          { type: 'VAULT_CAPTURE_ERROR', error: 'Refresh tab before capture.' },
          { id: 'vaultai-real-extension-id' } as chrome.runtime.MessageSender,
        );
      });
      expect(container.textContent).toContain('Refresh tab before capture.');
    } finally {
      await act(async () => {
        root.unmount();
      });
      container.remove();
      (globalThis as { chrome?: unknown }).chrome = origChrome;
      (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
        origActEnv;
    }
  });
});
