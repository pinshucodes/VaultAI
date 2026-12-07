import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface VaultCodeBlock {
  language: string;
  code: string;
  filename?: string;
}

export interface VaultMessage {
  id: string;
  role: string;
  contentMarkdown: string;
  codeBlocks?: VaultCodeBlock[];
}

export interface VaultThread {
  id: string;
  platform: string;
  title: string;
  url: string;
  tags?: string[];
  updatedAt?: string;
  hasCode?: boolean;
  messages: VaultMessage[];
}

export interface ExportSourceDir {
  dir: string;
  downloadsOnly: boolean;
}

export const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB per export file cap

const DOWNLOADS_EXPORT_PATTERN = /^vaultai-mcp-export(?:[\s._-].*)?\.json$/i;

export function resolveExportDir(rawDir?: string, homeDir: string = os.homedir()): string {
  const trimmed = rawDir?.trim();
  if (!trimmed) {
    return path.join(homeDir, 'vaultai-exports');
  }
  if (trimmed === '~') {
    return homeDir;
  }
  if (trimmed.startsWith('~/') || trimmed.startsWith('~\\')) {
    return path.join(homeDir, trimmed.slice(2));
  }
  return path.resolve(trimmed);
}

export function resolveExportSources(
  rawDir?: string,
  homeDir: string = os.homedir(),
): ExportSourceDir[] {
  const trimmed = rawDir?.trim();
  if (trimmed) {
    return [{ dir: resolveExportDir(trimmed, homeDir), downloadsOnly: false }];
  }

  return [
    { dir: path.join(homeDir, 'Downloads'), downloadsOnly: true },
    { dir: path.join(homeDir, 'vaultai-exports'), downloadsOnly: false },
  ];
}

export function isExportFilename(filename: string, downloadsOnly: boolean): boolean {
  const lower = filename.toLowerCase();
  if (!lower.endsWith('.json') || lower.endsWith('.enc.json')) {
    return false;
  }
  if (downloadsOnly) {
    return DOWNLOADS_EXPORT_PATTERN.test(filename);
  }
  return true;
}

export function extractThreadsFromParsed(parsed: unknown): VaultThread[] {
  const candidates = Array.isArray(parsed)
    ? parsed
    : parsed &&
        typeof parsed === 'object' &&
        Array.isArray((parsed as { conversations?: unknown }).conversations)
      ? (parsed as { conversations: unknown[] }).conversations
      : [parsed];

  const valid: VaultThread[] = [];
  for (const item of candidates) {
    if (!item || typeof item !== 'object') continue;
    const t = item as Partial<VaultThread>;
    if (
      typeof t.id === 'string' &&
      t.id &&
      typeof t.title === 'string' &&
      t.title &&
      Array.isArray(t.messages)
    ) {
      valid.push(t as VaultThread);
    }
  }
  return valid;
}

export function toTimestampMs(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

export function loadLocalThreads(sources: ExportSourceDir[]): VaultThread[] {
  const candidateFiles: Array<{ fullPath: string; mtimeMs: number }> = [];
  const seenRealPaths = new Set<string>();

  for (const source of sources) {
    try {
      if (!fs.existsSync(source.dir)) continue;
      const realBaseDir = fs.realpathSync(source.dir);
      const dirStat = fs.statSync(realBaseDir);
      if (!dirStat.isDirectory()) continue;

      const basePrefix = realBaseDir.endsWith(path.sep)
        ? realBaseDir
        : realBaseDir + path.sep;

      for (const entry of fs.readdirSync(realBaseDir)) {
        if (!isExportFilename(entry, source.downloadsOnly)) continue;
        const fullPath = path.resolve(realBaseDir, entry);
        // Path traversal prevention: verify strictly contained within realBaseDir
        if (!fullPath.startsWith(basePrefix)) continue;
        if (seenRealPaths.has(fullPath)) continue;

        try {
          const stat = fs.lstatSync(fullPath);
          if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_FILE_BYTES) {
            continue;
          }
          seenRealPaths.add(fullPath);
          candidateFiles.push({ fullPath, mtimeMs: stat.mtimeMs });
        } catch {
          // Ignore unreadable entries
        }
      }
    } catch {
      // Ignore missing/unreadable directories
    }
  }

  candidateFiles.sort((a, b) => a.mtimeMs - b.mtimeMs);

  const threadsById = new Map<string, { thread: VaultThread; fileMtimeMs: number }>();

  for (const file of candidateFiles) {
    try {
      const parsed: unknown = JSON.parse(fs.readFileSync(file.fullPath, 'utf-8'));
      for (const t of extractThreadsFromParsed(parsed)) {
        const existing = threadsById.get(t.id);
        if (!existing) {
          threadsById.set(t.id, { thread: t, fileMtimeMs: file.mtimeMs });
          continue;
        }
        const incomingTs = toTimestampMs(t.updatedAt);
        const existingTs = toTimestampMs(existing.thread.updatedAt);
        if (
          incomingTs > existingTs ||
          (incomingTs === existingTs && file.mtimeMs >= existing.fileMtimeMs)
        ) {
          threadsById.set(t.id, { thread: t, fileMtimeMs: file.mtimeMs });
        }
      }
    } catch {
      // Ignore non-VaultAI or malformed JSON files
    }
  }

  return Array.from(threadsById.values())
    .map((entry) => entry.thread)
    .sort((a, b) => toTimestampMs(b.updatedAt) - toTimestampMs(a.updatedAt));
}

export function extractCodeBlocksFromMarkdown(md: string): VaultCodeBlock[] {
  const blocks: VaultCodeBlock[] = [];
  const normalized = md.replace(/\r\n/g, '\n');
  const regex = /^(`{3,})([a-z0-9_+#.-]*)[^\n`]*\n([\s\S]*?)^\1[ \t]*$/gim;
  for (const match of normalized.matchAll(regex)) {
    const code = (match[3] ?? '').trimEnd();
    if (!code) continue;
    blocks.push({
      language: (match[2] || 'text').toLowerCase(),
      code,
    });
  }
  return blocks;
}

export function threadHasCode(t: VaultThread): boolean {
  if (t.hasCode) return true;
  if (!Array.isArray(t.messages)) return false;
  return t.messages.some(
    (m) =>
      (Array.isArray(m?.codeBlocks) && m.codeBlocks.length > 0) ||
      (typeof m?.contentMarkdown === 'string' &&
        extractCodeBlocksFromMarkdown(m.contentMarkdown).length > 0),
  );
}
