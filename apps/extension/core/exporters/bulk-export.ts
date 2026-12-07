import JSZip from 'jszip';
import type { Conversation, Folder } from '../schema/conversation';
import {
  redactConversation,
  redactSecretsAndPii,
  type RedactionOptions,
} from '../security/redactor';
import { sanitizeArchiveFilename, sanitizeHttpUrl } from '../security/sanitize';
import { exportToMarkdown, slugifyFilename } from './markdown';

export type BulkExportMode = 'obsidian' | 'mcp-json';

export interface BulkExportOptions {
  mode?: BulkExportMode;
  folders?: Folder[];
  includeFrontmatter?: boolean;
  includeWatermark?: boolean;
  redactSecrets?: boolean;
  redactionOptions?: RedactionOptions;
  vaultTitle?: string;
}

export interface BulkExportResult {
  blob: Blob;
  filename: string;
  fileCount: number;
}

function escapeMarkdownLinkLabel(text: string): string {
  return text.replace(/[\r\n]+/g, ' ').replace(/([\[\]\\])/g, '\\$1').trim() || 'Untitled';
}

export function resolveSafeFolderName(
  folderId: string | null | undefined,
  folders: Folder[] = [],
  redactSecrets: boolean = true,
  redactionOptions?: RedactionOptions,
): string {
  if (!folderId) return 'Unfiled';
  const match = folders.find((f) => f.id === folderId);
  if (!match) return 'Unfiled';
  const rawName = redactSecrets
    ? redactSecretsAndPii(match.name, redactionOptions).text
    : match.name;
  return sanitizeArchiveFilename(rawName, 'Unfiled');
}

export function deduplicateRelativePath(
  folderDir: string,
  baseTitle: string,
  usedPathsLower: Set<string>,
): { folderDir: string; filename: string; relPath: string } {
  const safeStem = sanitizeArchiveFilename(
    slugifyFilename(baseTitle, '').replace(/\.$/, ''),
    'vaultai-conversation',
  );
  let filename = `${safeStem}.md`;
  let relPath = folderDir ? `${folderDir}/${filename}` : filename;

  let counter = 2;
  while (usedPathsLower.has(relPath.toLowerCase())) {
    filename = `${safeStem}-${counter}.md`;
    relPath = folderDir ? `${folderDir}/${filename}` : filename;
    counter += 1;
  }

  usedPathsLower.add(relPath.toLowerCase());
  return { folderDir, filename, relPath };
}

export function exportVaultMcpSnapshot(
  rawConversations: Conversation[],
  options: {
    redactSecrets?: boolean;
    redactionOptions?: RedactionOptions;
    maxConversations?: number;
  } = {},
): string {
  const shouldRedact = options.redactSecrets ?? true;
  const maxLimit = options.maxConversations;
  const sliced =
    typeof maxLimit === 'number' && Number.isFinite(maxLimit) && maxLimit >= 0
      ? rawConversations.slice(0, maxLimit)
      : rawConversations;

  const normalized = sliced.map((raw) => {
    const conv = shouldRedact
      ? redactConversation(raw, options.redactionOptions).conversation
      : raw;
    return {
      ...conv,
      url: sanitizeHttpUrl(conv.url),
    };
  });

  const payload = {
    format: 'vaultai-mcp-snapshot-v1',
    exportedAt: new Date().toISOString(),
    count: normalized.length,
    totalInVault: rawConversations.length,
    truncated: normalized.length < rawConversations.length,
    conversations: normalized,
  };

  return `${JSON.stringify(payload, null, 2)}\n`;
}

export function buildObsidianVaultEntries(
  rawConversations: Conversation[],
  options: Omit<BulkExportOptions, 'mode'> = {},
): Array<{ folderDir: string; filename: string; relPath: string; markdown: string }> {
  const shouldRedact = options.redactSecrets ?? true;
  const includeFrontmatter = options.includeFrontmatter ?? true;
  const includeWatermark = options.includeWatermark ?? true;
  const folders = options.folders ?? [];

  const usedPathsLower = new Set<string>(['readme.md']);
  const tocByFolder = new Map<
    string,
    Array<{ title: string; relPath: string; platform: string; turns: number; sourceUrl: string }>
  >();

  const noteFiles: Array<{ folderDir: string; filename: string; relPath: string; markdown: string }> = [];

  for (const raw of rawConversations) {
    const conv = shouldRedact
      ? redactConversation(raw, options.redactionOptions).conversation
      : raw;

    const folderDir = resolveSafeFolderName(
      conv.folderId,
      folders,
      shouldRedact,
      options.redactionOptions,
    );
    const { filename, relPath } = deduplicateRelativePath(
      folderDir,
      conv.title,
      usedPathsLower,
    );

    const markdown = exportToMarkdown(conv, {
      includeFrontmatter,
      includeWatermark,
      redactSecrets: shouldRedact,
      redactionOptions: options.redactionOptions,
    });

    noteFiles.push({ folderDir, filename, relPath, markdown });

    const list = tocByFolder.get(folderDir) ?? [];
    list.push({
      title: conv.title,
      relPath,
      platform: conv.platform.toUpperCase(),
      turns: conv.messages.length,
      sourceUrl: sanitizeHttpUrl(conv.url),
    });
    tocByFolder.set(folderDir, list);
  }

  const vaultTitle = options.vaultTitle?.trim() || 'VaultAI Obsidian Archive';
  const readmeSections: string[] = [
    `# ${vaultTitle}`,
    '',
    `Exported ${rawConversations.length} conversation${rawConversations.length === 1 ? '' : 's'} on ${new Date().toISOString()}.`,
    '',
  ];

  if (rawConversations.length === 0) {
    readmeSections.push('_No conversations matched the current export selection._', '');
  } else {
    const sortedFolders = Array.from(tocByFolder.keys()).sort((a, b) => a.localeCompare(b));
    for (const folder of sortedFolders) {
      readmeSections.push(`## ${folder}`, '');
      const items = tocByFolder.get(folder) ?? [];
      for (const item of items) {
        const safeLabel = escapeMarkdownLinkLabel(item.title);
        const encodedRel = item.relPath
          .split('/')
          .map((seg) => encodeURIComponent(seg))
          .join('/');
        readmeSections.push(
          `- [${safeLabel}](./${encodedRel}) — ${item.platform} (${item.turns} turns)`,
        );
      }
      readmeSections.push('');
    }
  }

  return [
    {
      folderDir: '',
      filename: 'README.md',
      relPath: 'README.md',
      markdown: `${readmeSections.join('\n').trimEnd()}\n`,
    },
    ...noteFiles,
  ];
}

export async function buildBulkVaultZip(
  conversations: Conversation[],
  options: BulkExportOptions = {},
): Promise<BulkExportResult> {
  const mode: BulkExportMode = options.mode ?? 'obsidian';
  const zip = new JSZip();
  const dateStamp = new Date().toISOString().slice(0, 10);

  if (mode === 'mcp-json') {
    const snapshot = exportVaultMcpSnapshot(conversations, {
      redactSecrets: options.redactSecrets ?? true,
      redactionOptions: options.redactionOptions,
    });
    zip.file('vaultai-mcp-export.json', snapshot);
    const blob = await zip.generateAsync({ type: 'blob' });
    return {
      blob,
      filename: `vaultai-mcp-snapshot-${dateStamp}.zip`,
      fileCount: 1,
    };
  }

  const entries = buildObsidianVaultEntries(conversations, options);
  for (const entry of entries) {
    zip.file(entry.relPath, entry.markdown);
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  return {
    blob,
    filename: `vaultai-obsidian-vault-${dateStamp}.zip`,
    fileCount: entries.length,
  };
}
