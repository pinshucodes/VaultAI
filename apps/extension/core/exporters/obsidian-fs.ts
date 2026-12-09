import type { Conversation, Folder } from '../schema/conversation';
import { redactConversation, type RedactionOptions } from '../security/redactor';
import { sanitizeArchiveFilename } from '../security/sanitize';
import {
  buildObsidianVaultEntries,
  exportVaultMcpSnapshot,
  resolveSafeFolderName,
} from './bulk-export';
import { exportToMarkdown, slugifyFilename, type ExportOptions } from './markdown';

export interface FileSystemWritableLike {
  write(data: string | Blob | ArrayBuffer | Uint8Array): Promise<void>;
  close(): Promise<void>;
}

export interface FileSystemFileHandleLike {
  readonly kind?: 'file';
  readonly name: string;
  createWritable(): Promise<FileSystemWritableLike>;
}

export interface FileSystemDirectoryHandleLike {
  readonly kind?: 'directory';
  readonly name: string;
  queryPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
  requestPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
  getDirectoryHandle(
    name: string,
    options?: { create?: boolean },
  ): Promise<FileSystemDirectoryHandleLike>;
  getFileHandle(
    name: string,
    options?: { create?: boolean },
  ): Promise<FileSystemFileHandleLike>;
}

const FS_HANDLE_DB_NAME = 'vaultai_fs_handles_v1';
const FS_HANDLE_STORE = 'handles';
export const OBSIDIAN_DIR_HANDLE_KEY = 'obsidian_sync_dir';
export const MCP_DIR_HANDLE_KEY = 'mcp_sync_dir';

const verifiedHandleCache = new Map<string, FileSystemDirectoryHandleLike>();

export function getCachedSyncDirectory(
  key: string = OBSIDIAN_DIR_HANDLE_KEY,
): FileSystemDirectoryHandleLike | null {
  return verifiedHandleCache.get(key) ?? null;
}

function openFsHandleDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(FS_HANDLE_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(FS_HANDLE_STORE)) {
        db.createObjectStore(FS_HANDLE_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open handle store'));
  });
}

export async function savePersistedSyncDirectory(
  handle: FileSystemDirectoryHandleLike,
  key: string = OBSIDIAN_DIR_HANDLE_KEY,
): Promise<void> {
  verifiedHandleCache.set(key, handle);
  try {
    const db = await openFsHandleDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(FS_HANDLE_STORE, 'readwrite');
      tx.objectStore(FS_HANDLE_STORE).put(handle, key);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error ?? new Error('Failed to store directory handle'));
      };
    });
  } catch {
    // Ignore when IDB cannot serialize mock objects in unit tests
  }
}

export async function clearPersistedSyncDirectory(
  key: string = OBSIDIAN_DIR_HANDLE_KEY,
): Promise<void> {
  verifiedHandleCache.delete(key);
  try {
    const db = await openFsHandleDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(FS_HANDLE_STORE, 'readwrite');
      tx.objectStore(FS_HANDLE_STORE).delete(key);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // Ignore
  }
}

export async function ensureDirectoryReadWritePermission(
  handle: FileSystemDirectoryHandleLike,
  promptUser: boolean = true,
): Promise<boolean> {
  if (typeof handle.queryPermission === 'function') {
    const state = await handle.queryPermission({ mode: 'readwrite' });
    if (state === 'granted') return true;
    if (state === 'denied') return false;
  } else {
    return true;
  }

  if (promptUser && typeof handle.requestPermission === 'function') {
    const requested = await handle.requestPermission({ mode: 'readwrite' });
    return requested === 'granted';
  }

  return false;
}

export async function getPersistedSyncDirectory(
  options: { promptIfNeeded?: boolean; key?: string } = {},
): Promise<FileSystemDirectoryHandleLike | null> {
  const key = options.key ?? OBSIDIAN_DIR_HANDLE_KEY;
  try {
    const db = await openFsHandleDb();
    const handle = await new Promise<FileSystemDirectoryHandleLike | null>((resolve) => {
      const tx = db.transaction(FS_HANDLE_STORE, 'readonly');
      const req = tx.objectStore(FS_HANDLE_STORE).get(key);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as FileSystemDirectoryHandleLike | undefined) ?? null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    });
    if (!handle) {
      verifiedHandleCache.delete(key);
      return null;
    }
    const granted = await ensureDirectoryReadWritePermission(
      handle,
      options.promptIfNeeded ?? true,
    );
    if (granted) {
      verifiedHandleCache.set(key, handle);
      return handle;
    }
    verifiedHandleCache.delete(key);
    return null;
  } catch {
    return null;
  }
}

/**
 * Picks a new local directory directly inside the user click gesture (no preceding
 * IndexedDB awaits) and persists the handle to memory + IndexedDB.
 */
export async function pickAndSaveSyncDirectory(
  key: string = OBSIDIAN_DIR_HANDLE_KEY,
): Promise<FileSystemDirectoryHandleLike> {
  const picked = await pickLocalSyncDirectory();
  await savePersistedSyncDirectory(picked, key);
  return picked;
}

/**
 * Reuses an already-verified handle cached in memory when `!forceRepick`;
 * otherwise invokes `window.showDirectoryPicker()` immediately from the click
 * handler without preceding IndexedDB awaits that would consume user activation.
 */
export async function getOrPickSyncDirectory(
  options: { forceRepick?: boolean; key?: string } = {},
): Promise<FileSystemDirectoryHandleLike> {
  const storageKey = options.key ?? OBSIDIAN_DIR_HANDLE_KEY;
  if (!options.forceRepick) {
    const cached = verifiedHandleCache.get(storageKey);
    if (cached) {
      const granted = await ensureDirectoryReadWritePermission(cached, true);
      if (granted) return cached;
      verifiedHandleCache.delete(storageKey);
      throw new Error(
        'Folder write permission was revoked. Click "Change folder" to re-select your Obsidian vault.',
      );
    }
  }
  return pickAndSaveSyncDirectory(storageKey);
}

export interface DirectFolderWriteOptions extends ExportOptions {
  folders?: Folder[];
  folderName?: string;
  filenameOverride?: string;
}

export interface SyncVaultDirectoryOptions {
  mode?: 'obsidian' | 'mcp-json' | 'both';
  folders?: Folder[];
  includeFrontmatter?: boolean;
  includeWatermark?: boolean;
  redactSecrets?: boolean;
  redactionOptions?: RedactionOptions;
  vaultTitle?: string;
  maxConversations?: number;
}

export function isFileSystemAccessSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker ===
      'function'
  );
}

export async function pickLocalSyncDirectory(): Promise<FileSystemDirectoryHandleLike> {
  if (!isFileSystemAccessSupported()) {
    throw new Error(
      'Direct local folder sync (File System Access API) is not supported in this browser. Use Obsidian Vault ZIP or single-chat .md download instead.',
    );
  }
  const picker = (
    window as unknown as {
      showDirectoryPicker: (options?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandleLike>;
    }
  ).showDirectoryPicker;
  return picker({ mode: 'readwrite' });
}

async function writeTextFileToDir(
  dirHandle: FileSystemDirectoryHandleLike,
  subDirName: string,
  fileName: string,
  content: string,
): Promise<string> {
  const safeFile = sanitizeArchiveFilename(fileName, 'vaultai-note.md');
  let targetDir = dirHandle;
  let relPath = safeFile;

  if (subDirName) {
    const safeDir = sanitizeArchiveFilename(subDirName, 'Unfiled');
    targetDir = await dirHandle.getDirectoryHandle(safeDir, { create: true });
    relPath = `${safeDir}/${safeFile}`;
  }

  const fileHandle = await targetDir.getFileHandle(safeFile, { create: true });
  const writable = await fileHandle.createWritable();
  try {
    await writable.write(content);
  } finally {
    await writable.close();
  }
  return relPath;
}

export async function writeConversationToDirectory(
  dirHandle: FileSystemDirectoryHandleLike,
  rawConversation: Conversation,
  options: DirectFolderWriteOptions = {},
): Promise<{ filename: string; path: string; bytesWritten: number }> {
  const shouldRedact = options.redactSecrets ?? true;
  const conversation = shouldRedact
    ? redactConversation(rawConversation, options.redactionOptions).conversation
    : rawConversation;

  const markdown = exportToMarkdown(conversation, {
    selectedMessageIds: options.selectedMessageIds,
    includeFrontmatter: options.includeFrontmatter ?? true,
    includeWatermark: options.includeWatermark ?? true,
    includeTimestamps: options.includeTimestamps,
    redactSecrets: false,
  });

  const subDir = options.folderName
    ? sanitizeArchiveFilename(options.folderName, 'Unfiled')
    : resolveSafeFolderName(
        conversation.folderId,
        options.folders,
        shouldRedact,
        options.redactionOptions,
      );

  const fileName = options.filenameOverride
    ? sanitizeArchiveFilename(options.filenameOverride, 'vaultai-conversation.md')
    : sanitizeArchiveFilename(
        slugifyFilename(conversation.title, 'md'),
        'vaultai-conversation.md',
      );

  const path = await writeTextFileToDir(dirHandle, subDir, fileName, markdown);
  return {
    filename: fileName,
    path,
    bytesWritten: new TextEncoder().encode(markdown).byteLength,
  };
}

export async function syncVaultToDirectory(
  dirHandle: FileSystemDirectoryHandleLike,
  conversations: Conversation[],
  options: SyncVaultDirectoryOptions = {},
): Promise<{ writtenFiles: string[]; count: number }> {
  const mode = options.mode ?? 'obsidian';
  const shouldRedact = options.redactSecrets ?? true;
  const writtenFiles: string[] = [];

  if (mode === 'obsidian' || mode === 'both') {
    const entries = buildObsidianVaultEntries(conversations, {
      folders: options.folders,
      includeFrontmatter: options.includeFrontmatter ?? true,
      includeWatermark: options.includeWatermark ?? true,
      redactSecrets: shouldRedact,
      redactionOptions: options.redactionOptions,
      vaultTitle: options.vaultTitle,
    });

    for (const entry of entries) {
      const path = await writeTextFileToDir(
        dirHandle,
        entry.folderDir,
        entry.filename,
        entry.markdown,
      );
      writtenFiles.push(path);
    }
  }

  if (mode === 'mcp-json' || mode === 'both') {
    const snapshotJson = exportVaultMcpSnapshot(conversations, {
      redactSecrets: shouldRedact,
      redactionOptions: options.redactionOptions,
      maxConversations: options.maxConversations,
    });
    const path = await writeTextFileToDir(
      dirHandle,
      '',
      'vaultai-mcp-export.json',
      snapshotJson,
    );
    writtenFiles.push(path);
  }

  return {
    writtenFiles,
    count: writtenFiles.length,
  };
}
