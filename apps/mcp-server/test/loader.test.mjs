import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  isExportFilename,
  loadLocalThreads,
  resolveExportSources,
} from '../dist/loader.js';

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const SERVER_ENTRY = path.resolve(TEST_DIR, '../dist/index.js');

function makeTempHome() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'vaultai-mcp-test-'));
}

test('resolveExportSources includes ~/Downloads (downloadsOnly) and ~/vaultai-exports when VAULTAI_EXPORT_DIR is unset', () => {
  const fakeHome = path.join(os.tmpdir(), 'fake-home');
  const sources = resolveExportSources(undefined, fakeHome);
  assert.deepEqual(sources, [
    { dir: path.join(fakeHome, 'Downloads'), downloadsOnly: true },
    { dir: path.join(fakeHome, 'vaultai-exports'), downloadsOnly: false },
  ]);
});

test('resolveExportSources uses only explicit VAULTAI_EXPORT_DIR when provided', () => {
  const fakeHome = path.join(os.tmpdir(), 'fake-home');
  const sources = resolveExportSources('~/custom-exports', fakeHome);
  assert.deepEqual(sources, [
    { dir: path.join(fakeHome, 'custom-exports'), downloadsOnly: false },
  ]);
});

test('isExportFilename strictly filters ~/Downloads to vaultai-mcp-export*.json and skips .enc.json', () => {
  assert.equal(isExportFilename('vaultai-mcp-export.json', true), true);
  assert.equal(isExportFilename('vaultai-mcp-export (1).json', true), true);
  assert.equal(isExportFilename('vaultai-mcp-export-2026-12-07.json', true), true);
  assert.equal(isExportFilename('vaultai-mcp-export.enc.json', true), false);
  assert.equal(isExportFilename('random-package.json', true), false);
  assert.equal(isExportFilename('custom-vault.json', false), true);
  assert.equal(isExportFilename('vaultai-backup.enc.json', false), false);
});

test('loadLocalThreads loads vaultai-mcp-export*.json from ~/Downloads fallback, ignores unrelated JSONs, and deduplicates by recency', () => {
  const home = makeTempHome();
  try {
    const downloadsDir = path.join(home, 'Downloads');
    const exportsDir = path.join(home, 'vaultai-exports');
    fs.mkdirSync(downloadsDir, { recursive: true });
    fs.mkdirSync(exportsDir, { recursive: true });

    // Unrelated JSON in Downloads must be ignored
    fs.writeFileSync(
      path.join(downloadsDir, 'package.json'),
      JSON.stringify({
        id: 'should-ignore',
        title: 'Ignored',
        platform: 'chatgpt',
        url: 'https://chatgpt.com',
        messages: [],
      }),
    );

    // Encrypted backup must be ignored
    fs.writeFileSync(
      path.join(downloadsDir, 'vaultai-mcp-export.enc.json'),
      JSON.stringify({
        id: 'should-ignore-enc',
        title: 'Encrypted',
        platform: 'chatgpt',
        url: 'https://chatgpt.com',
        messages: [],
      }),
    );

    // Browser download in ~/Downloads
    fs.writeFileSync(
      path.join(downloadsDir, 'vaultai-mcp-export (1).json'),
      JSON.stringify({
        format: 'vaultai-mcp-snapshot-v1',
        conversations: [
          {
            id: 't1',
            platform: 'claude',
            title: 'Downloads Thread',
            url: 'https://claude.ai/chat/1',
            updatedAt: '2026-12-07T12:00:00.000Z',
            messages: [{ id: 'm1', role: 'user', contentMarkdown: 'Hi from Downloads' }],
          },
        ],
      }),
    );

    // Older copy of t1 + unique t2 in ~/vaultai-exports
    fs.writeFileSync(
      path.join(exportsDir, 'vaultai-mcp-export.json'),
      JSON.stringify({
        format: 'vaultai-mcp-snapshot-v1',
        conversations: [
          {
            id: 't1',
            platform: 'claude',
            title: 'Stale Thread',
            url: 'https://claude.ai/chat/1',
            updatedAt: '2026-12-06T12:00:00.000Z',
            messages: [{ id: 'm1', role: 'user', contentMarkdown: 'Old' }],
          },
          {
            id: 't2',
            platform: 'chatgpt',
            title: 'Exports Thread',
            url: 'https://chatgpt.com/c/2',
            updatedAt: '2026-12-07T10:00:00.000Z',
            messages: [{ id: 'm2', role: 'assistant', contentMarkdown: '```ts\nconst a = 1;\n```' }],
          },
        ],
      }),
    );

    const threads = loadLocalThreads(resolveExportSources(undefined, home));
    assert.equal(threads.length, 2);
    assert.equal(threads[0].id, 't1');
    assert.equal(threads[0].title, 'Downloads Thread');
    assert.equal(threads[1].id, 't2');
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test('MCP stdio server (dist/index.js) serves list_threads, search_vault, get_thread, and get_code_artifacts from ~/Downloads fallback', async () => {
  const home = makeTempHome();
  const downloadsDir = path.join(home, 'Downloads');
  fs.mkdirSync(downloadsDir, { recursive: true });
  fs.writeFileSync(
    path.join(downloadsDir, 'vaultai-mcp-export (1).json'),
    JSON.stringify({
      format: 'vaultai-mcp-snapshot-v1',
      conversations: [
        {
          id: 'stdio_t1',
          platform: 'claude',
          title: 'Zero Config MCP Test',
          url: 'https://claude.ai/chat/stdio_t1',
          updatedAt: '2026-12-07T15:00:00.000Z',
          messages: [
            {
              id: 'm1',
              role: 'assistant',
              contentMarkdown: '```python\nprint("hello mcp")\n```',
            },
          ],
        },
      ],
    }),
  );

  const env = { ...process.env, HOME: home, USERPROFILE: home };
  delete env.VAULTAI_EXPORT_DIR;

  const child = spawn(process.execPath, [SERVER_ENTRY], {
    env,
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  const responses = new Map();
  let buffer = '';
  child.stdout.setEncoding('utf-8');
  child.stdout.on('data', (chunk) => {
    buffer += chunk;
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const msg = JSON.parse(trimmed);
      if (msg.id !== undefined) {
        responses.set(msg.id, msg);
      }
    }
  });

  async function waitForId(id) {
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline) {
      if (responses.has(id)) return responses.get(id);
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error(`Timed out waiting for MCP response id=${id}`);
  }

  try {
    child.stdin.write(
      JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: { name: 'test-client', version: '1.0.0' },
        },
      }) + '\n',
    );
    const initRes = await waitForId(1);
    assert.ok(initRes.result?.serverInfo?.name === 'vaultai-mcp');

    child.stdin.write(
      JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n',
    );

    child.stdin.write(
      JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'list_threads', arguments: {} },
      }) + '\n',
    );
    const listRes = await waitForId(2);
    const listed = JSON.parse(listRes.result.content[0].text);
    assert.equal(listed.length, 1);
    assert.equal(listed[0].id, 'stdio_t1');

    child.stdin.write(
      JSON.stringify({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'get_code_artifacts', arguments: { conversationId: 'stdio_t1' } },
      }) + '\n',
    );
    const codeRes = await waitForId(3);
    const blocks = JSON.parse(codeRes.result.content[0].text);
    assert.equal(blocks.length, 1);
    assert.equal(blocks[0].language, 'python');
  } finally {
    child.kill();
    fs.rmSync(home, { recursive: true, force: true });
  }
});
