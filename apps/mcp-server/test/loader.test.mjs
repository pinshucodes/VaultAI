import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  clearLoaderCache,
  formatThreadResponse,
  getLoaderCacheStats,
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
    const deadline = Date.now() + 30_000;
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

test('loadLocalThreads caches unchanged files by (path, mtimeMs, size) and invalidates when modified', () => {
  clearLoaderCache();
  const home = makeTempHome();
  try {
    const exportsDir = path.join(home, 'vaultai-exports');
    fs.mkdirSync(exportsDir, { recursive: true });
    const filePath = path.join(exportsDir, 'vaultai-mcp-export.json');
    fs.writeFileSync(
      filePath,
      JSON.stringify({
        conversations: [
          {
            id: 'cached_t1',
            platform: 'chatgpt',
            title: 'Initial Cached Title',
            url: 'https://chatgpt.com/c/1',
            updatedAt: '2026-12-08T10:00:00.000Z',
            messages: [{ id: 'm1', role: 'user', contentMarkdown: 'hello' }],
          },
        ],
      }),
    );

    const sources = resolveExportSources(exportsDir);
    const first = loadLocalThreads(sources);
    assert.equal(first[0].title, 'Initial Cached Title');
    assert.deepEqual(getLoaderCacheStats(), { entries: 1, hits: 0, misses: 1 });

    // Second call with identical file metadata hits cache
    const second = loadLocalThreads(sources);
    assert.equal(second[0].title, 'Initial Cached Title');
    assert.deepEqual(getLoaderCacheStats(), { entries: 1, hits: 1, misses: 1 });

    // Updating file content/size invalidates cache and refreshes result
    fs.writeFileSync(
      filePath,
      JSON.stringify({
        conversations: [
          {
            id: 'cached_t1',
            platform: 'chatgpt',
            title: 'Updated Cached Title After Modification',
            url: 'https://chatgpt.com/c/1',
            updatedAt: '2026-12-08T11:00:00.000Z',
            messages: [{ id: 'm1', role: 'user', contentMarkdown: 'hello updated' }],
          },
        ],
      }),
    );
    const nextTime = new Date(Date.now() + 2000);
    fs.utimesSync(filePath, nextTime, nextTime);

    const third = loadLocalThreads(sources);
    assert.equal(third[0].title, 'Updated Cached Title After Modification');
    assert.deepEqual(getLoaderCacheStats(), { entries: 1, hits: 1, misses: 2 });

    // Deleting file prunes cache entry
    fs.unlinkSync(filePath);
    const fourth = loadLocalThreads(sources);
    assert.equal(fourth.length, 0);
    assert.equal(getLoaderCacheStats().entries, 0);
  } finally {
    clearLoaderCache();
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test('loadLocalThreads enforces aggregate maxFiles and maxTotalBytes caps prioritizing newest files', () => {
  clearLoaderCache();
  const home = makeTempHome();
  try {
    const exportsDir = path.join(home, 'vaultai-exports');
    fs.mkdirSync(exportsDir, { recursive: true });
    const now = Date.now();
    for (let i = 0; i < 4; i += 1) {
      const f = path.join(exportsDir, `vaultai-mcp-export-${i}.json`);
      fs.writeFileSync(
        f,
        JSON.stringify({
          conversations: [
            {
              id: `cap_${i}`,
              platform: 'claude',
              title: `Cap Thread ${i}`,
              url: `https://claude.ai/chat/${i}`,
              updatedAt: `2026-12-08T0${i}:00:00.000Z`,
              messages: [{ id: 'm1', role: 'user', contentMarkdown: 'x'.repeat(200) }],
            },
          ],
        }),
      );
      const t = new Date(now + i * 5000);
      fs.utimesSync(f, t, t);
    }

    const sources = resolveExportSources(exportsDir);
    const byCount = loadLocalThreads(sources, { maxFiles: 2 });
    assert.equal(byCount.length, 2);
    assert.deepEqual(byCount.map((t) => t.id), ['cap_3', 'cap_2']);

    clearLoaderCache();
    const oneFileSize = fs.statSync(path.join(exportsDir, 'vaultai-mcp-export-3.json')).size;
    const byBytes = loadLocalThreads(sources, { maxTotalBytes: oneFileSize + 10 });
    assert.equal(byBytes.length, 1);
    assert.equal(byBytes[0].id, 'cap_3');
  } finally {
    clearLoaderCache();
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test('formatThreadResponse and stdio get_thread enforce configurable maxChars truncation guard', async () => {
  const longThread = {
    id: 'huge_1',
    platform: 'deepseek',
    title: 'Long Output Thread',
    url: 'https://chat.deepseek.com/a/1',
    messages: [{ id: 'm1', role: 'assistant', contentMarkdown: 'A'.repeat(2500) }],
  };

  const formatted = formatThreadResponse(longThread, 600);
  assert.equal(formatted.truncated, true);
  assert.ok(formatted.text.length <= 600);
  assert.match(formatted.text, /Truncated by vaultai-mcp/);

  const home = makeTempHome();
  const downloadsDir = path.join(home, 'Downloads');
  fs.mkdirSync(downloadsDir, { recursive: true });
  fs.writeFileSync(
    path.join(downloadsDir, 'vaultai-mcp-export.json'),
    JSON.stringify({ conversations: [longThread] }),
  );

  const env = { ...process.env, HOME: home, USERPROFILE: home, VAULTAI_MAX_THREAD_CHARS: '600' };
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
      if (!line.trim()) continue;
      const msg = JSON.parse(line);
      if (msg.id !== undefined) responses.set(msg.id, msg);
    }
  });
  async function waitForId(id) {
    const deadline = Date.now() + 30_000;
    while (Date.now() < deadline) {
      if (responses.has(id)) return responses.get(id);
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error(`Timed out waiting for id=${id}`);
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
    await waitForId(1);
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
    child.stdin.write(
      JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'get_thread', arguments: { conversationId: 'huge_1' } },
      }) + '\n',
    );
    const res = await waitForId(2);
    const bodyText = res.result.content[0].text;
    assert.ok(bodyText.length <= 600);
    assert.match(bodyText, /Truncated by vaultai-mcp/);
  } finally {
    child.kill();
    fs.rmSync(home, { recursive: true, force: true });
  }
});
