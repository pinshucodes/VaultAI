import 'fake-indexeddb/auto';
import JSZip from 'jszip';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  findScrollableChatContainer,
  isThreadPotentiallyTruncated,
  scrollAndStabilizeContainer,
} from '@/core/adapters/dom-utils';
import {
  buildBulkVaultZip,
  exportVaultMcpSnapshot,
} from '@/core/exporters/bulk-export';
import {
  isFileSystemAccessSupported,
  pickLocalSyncDirectory,
  syncVaultToDirectory,
  writeConversationToDirectory,
  type FileSystemDirectoryHandleLike,
} from '@/core/exporters/obsidian-fs';
import type { Conversation, Folder } from '@/core/schema/conversation';
import { VaultSearchEngine } from '@/core/search/indexer';
import { VaultDatabase } from '@/core/storage/db';
import { seedSampleVault } from '@/core/storage/sample-vault';

function createMemoryDirHandle(name = 'ObsidianVault') {
  const files = new Map<string, string>();
  const subDirs = new Map<string, ReturnType<typeof createMemoryDirHandle>>();

  const handle: FileSystemDirectoryHandleLike & {
    files: Map<string, string>;
    subDirs: Map<string, ReturnType<typeof createMemoryDirHandle>>;
  } = {
    kind: 'directory',
    name,
    files,
    subDirs,
    async getDirectoryHandle(subName: string, options?: { create?: boolean }) {
      let existing = subDirs.get(subName);
      if (!existing) {
        if (!options?.create) throw new Error(`Directory not found: ${subName}`);
        existing = createMemoryDirHandle(subName);
        subDirs.set(subName, existing);
      }
      return existing;
    },
    async getFileHandle(fileName: string, options?: { create?: boolean }) {
      if (!files.has(fileName) && !options?.create) {
        throw new Error(`File not found: ${fileName}`);
      }
      return {
        kind: 'file' as const,
        name: fileName,
        async createWritable() {
          let buf = '';
          return {
            async write(data: string | Blob | ArrayBuffer | Uint8Array) {
              buf += typeof data === 'string' ? data : String(data);
            },
            async close() {
              files.set(fileName, buf);
            },
          };
        },
      };
    },
  };

  return handle;
}

describe('Bulk Vault Export, Direct Obsidian Folder Sync, Sample Vault & Scroll Guard', () => {
  let testDb: VaultDatabase;

  beforeEach(() => {
    testDb = new VaultDatabase(`vaultai_bulk_${Math.random().toString(36).slice(2)}`);
  });

  afterEach(async () => {
    await testDb.delete();
  });

  const mockOpenAi = ['sk', 'proj', 'abcdefghijklmnopqrstuvwxyz123456'].join('-');
  const folders: Folder[] = [
    {
      id: 'fld_1',
      name: '../../Backend/API',
      parentId: null,
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
    {
      id: 'fld_win',
      name: 'CON',
      parentId: null,
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
  ];

  const conversations: Conversation[] = [
    {
      id: 'conv_b1',
      platform: 'claude',
      externalId: 'b1',
      url: 'https://claude.ai/chat/b1',
      title: `Auth Debug ${mockOpenAi}`,
      model: 'Claude 3.7 Sonnet',
      folderId: 'fld_1',
      tags: ['auth'],
      pinned: false,
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
      hasCode: true,
      messages: [
        {
          id: 'm1',
          role: 'user',
          contentMarkdown: `Key is ${mockOpenAi} and email dev@example.com`,
          timestamp: '2026-12-01T10:00:00.000Z',
          codeBlocks: [{ language: 'ts', code: `const k = "${mockOpenAi}";` }],
        },
      ],
    },
    {
      id: 'conv_b2',
      platform: 'chatgpt',
      externalId: 'b2',
      url: 'javascript:alert(1)' as unknown as string,
      title: 'Duplicate Note Title',
      model: 'GPT-4o',
      folderId: 'fld_win',
      tags: [],
      pinned: false,
      createdAt: '2026-12-01T10:05:00.000Z',
      updatedAt: '2026-12-01T10:05:00.000Z',
      hasCode: false,
      messages: [
        {
          id: 'm2',
          role: 'assistant',
          contentMarkdown: 'First duplicate note.',
          timestamp: '2026-12-01T10:05:00.000Z',
          codeBlocks: [],
        },
      ],
    },
    {
      id: 'conv_b3',
      platform: 'gemini',
      externalId: 'b3',
      url: 'https://gemini.google.com/app/b3',
      title: 'Duplicate Note Title',
      model: 'Gemini 2.5 Pro',
      folderId: 'fld_win',
      tags: [],
      pinned: false,
      createdAt: '2026-12-01T10:06:00.000Z',
      updatedAt: '2026-12-01T10:06:00.000Z',
      hasCode: false,
      messages: [
        {
          id: 'm3',
          role: 'assistant',
          contentMarkdown: 'Second duplicate note.',
          timestamp: '2026-12-01T10:06:00.000Z',
          codeBlocks: [],
        },
      ],
    },
  ];

  it('builds Obsidian bulk ZIP with sanitized paths, deduplicated slugs, README TOC, and redacted secrets', async () => {
    const { blob, filename, fileCount } = await buildBulkVaultZip(conversations, {
      mode: 'obsidian',
      folders,
      redactSecrets: true,
      includeFrontmatter: true,
      includeWatermark: false,
    });

    expect(filename).toMatch(/^vaultai-obsidian-vault-\d{4}-\d{2}-\d{2}\.zip$/);
    expect(fileCount).toBe(4); // README.md + 3 conversations

    const zip = await JSZip.loadAsync(blob);
    const paths = Object.keys(zip.files).filter((p) => !zip.files[p]?.dir);
    expect(paths).toContain('README.md');

    // No path traversal or unprefixed Windows reserved device names
    for (const p of paths) {
      expect(p).not.toContain('..');
      expect(p.startsWith('/')).toBe(false);
    }
    expect(paths.some((p) => p.startsWith('_CON/duplicate-note-title.md'))).toBe(true);
    expect(paths.some((p) => p.startsWith('_CON/duplicate-note-title-2.md'))).toBe(true);

    const readme = await zip.file('README.md')!.async('string');
    expect(readme).not.toContain(mockOpenAi);
    expect(readme).toContain('\\[REDACTED_OPENAI_KEY\\]');
    expect(readme).toContain('API/auth-debug');

    const authFile = paths.find((p) => p.startsWith('API/'));
    expect(authFile).toBeDefined();
    const authMd = await zip.file(authFile!)!.async('string');
    expect(authMd).not.toContain(mockOpenAi);
    expect(authMd).not.toContain('dev@example.com');
    expect(authMd).toContain('[REDACTED_OPENAI_KEY]');
    expect(authMd).not.toContain('*Exported with VaultAI*');

    const badUrlMd = await zip.file('_CON/duplicate-note-title.md')!.async('string');
    expect(badUrlMd).toContain('source_url: "#"');
    expect(badUrlMd).not.toContain('javascript:');
  });

  it('handles empty vault in buildBulkVaultZip cleanly', async () => {
    const { blob, fileCount } = await buildBulkVaultZip([], { mode: 'obsidian' });
    expect(fileCount).toBe(1);
    const zip = await JSZip.loadAsync(blob);
    const readme = await zip.file('README.md')!.async('string');
    expect(readme).toContain('Exported 0 conversations');
  });

  it('exports MCP snapshot JSON with secret redaction and URL sanitization compatible with mcp-server', async () => {
    const snapshotStr = exportVaultMcpSnapshot(conversations, { redactSecrets: true });
    const parsed = JSON.parse(snapshotStr) as {
      format: string;
      count: number;
      conversations: Conversation[];
    };

    expect(parsed.format).toBe('vaultai-mcp-snapshot-v1');
    expect(parsed.count).toBe(3);
    expect(parsed.conversations).toHaveLength(3);
    expect(snapshotStr).not.toContain(mockOpenAi);
    expect(parsed.conversations[1]?.url).toBe('#');

    const { blob } = await buildBulkVaultZip(conversations, {
      mode: 'mcp-json',
      redactSecrets: true,
    });
    const zip = await JSZip.loadAsync(blob);
    const zippedJson = await zip.file('vaultai-mcp-export.json')!.async('string');
    expect(zippedJson).not.toContain(mockOpenAi);
  });

  it('writes single notes and full vault snapshots directly into local directory handles via obsidian-fs', async () => {
    expect(isFileSystemAccessSupported()).toBe(false);
    await expect(pickLocalSyncDirectory()).rejects.toThrow(/not supported/i);

    const dir = createMemoryDirHandle('MyObsidianVault');
    const single = await writeConversationToDirectory(dir, conversations[0]!, {
      folders,
      redactSecrets: true,
    });
    expect(single.path).toMatch(/^API\/auth-debug/);
    expect(single.bytesWritten).toBeGreaterThan(20);
    const writtenContent = dir.subDirs.get('API')!.files.get(single.filename)!;
    expect(writtenContent).not.toContain(mockOpenAi);
    expect(writtenContent).toContain('[REDACTED_OPENAI_KEY]');

    const syncDir = createMemoryDirHandle('SyncTarget');
    const syncRes = await syncVaultToDirectory(syncDir, conversations, {
      mode: 'both',
      folders,
      redactSecrets: true,
    });
    expect(syncRes.count).toBe(5); // README.md + 3 md notes + vaultai-mcp-export.json
    expect(syncDir.files.has('README.md')).toBe(true);
    expect(syncDir.files.has('vaultai-mcp-export.json')).toBe(true);
    expect(syncDir.subDirs.get('_CON')?.files.size).toBe(2);
    expect(syncDir.files.get('vaultai-mcp-export.json')).not.toContain(mockOpenAi);
  });

  it('seeds 2 sample threads idempotently and indexes them in MiniSearch', async () => {
    const engine = new VaultSearchEngine(testDb);
    const first = await seedSampleVault(testDb, engine);
    expect(first).toHaveLength(2);
    expect(await testDb.conversations.count()).toBe(2);

    // Clicking twice does not duplicate records
    const second = await seedSampleVault(testDb, engine);
    expect(second).toHaveLength(2);
    expect(await testDb.conversations.count()).toBe(2);

    const redisHits = await engine.search('Redis');
    expect(redisHits.length).toBeGreaterThanOrEqual(1);
    const katexHits = await engine.search('Cauchy');
    expect(katexHits.length).toBeGreaterThanOrEqual(1);
  });

  it('detects potentially truncated scrolled containers and stabilizes scroll within bounded steps', async () => {
    const doc = new DOMParser().parseFromString(
      '<html><body><main><div class="overflow-y-auto"><p>Turn 1</p><p>Turn 2</p></div></main></body></html>',
      'text/html',
    );
    const scroller = doc.querySelector('div.overflow-y-auto') as HTMLElement;
    Object.defineProperty(scroller, 'clientHeight', { value: 500, configurable: true });
    Object.defineProperty(scroller, 'scrollHeight', { value: 2400, configurable: true });
    scroller.scrollTop = 1400;

    expect(isThreadPotentiallyTruncated(doc)).toBe(true);

    const res = await scrollAndStabilizeContainer(doc, {
      maxSteps: 10,
      stepWaitMs: 0,
      maxDurationMs: 1000,
    });
    expect(res.scrolled).toBe(true);
    expect(res.reachedTop).toBe(true);
    expect(res.originalScrollTop).toBe(1400);
    expect(scroller.scrollTop).toBe(0);

    res.restore();
    expect(scroller.scrollTop).toBe(1400);
  });

  it('prefers inner scrollable chat container over outer <main> ancestor in findScrollableChatContainer', () => {
    const doc = new DOMParser().parseFromString(
      '<html><body><main><div class="overflow-y-auto"><p>Turn 1</p><p>Turn 2</p></div></main></body></html>',
      'text/html',
    );
    const main = doc.querySelector('main') as HTMLElement;
    const scroller = doc.querySelector('div.overflow-y-auto') as HTMLElement;
    Object.defineProperty(main, 'clientHeight', { value: 600, configurable: true });
    Object.defineProperty(main, 'scrollHeight', { value: 2400, configurable: true });
    main.scrollTop = 0;

    Object.defineProperty(scroller, 'clientHeight', { value: 500, configurable: true });
    Object.defineProperty(scroller, 'scrollHeight', { value: 2400, configurable: true });
    scroller.scrollTop = 1400;

    const found = findScrollableChatContainer(doc);
    expect(found).toBe(scroller);
    expect(isThreadPotentiallyTruncated(doc)).toBe(true);
  });
});
