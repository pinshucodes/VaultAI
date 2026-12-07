import type { Conversation } from '../schema/conversation';
import { exportToMarkdown, slugifyFilename, type ExportOptions } from './markdown';

export interface ObsidianExportOptions extends ExportOptions {
  vaultName?: string;
  folderPrefix?: string;
}

const MAX_SAFE_URI_LENGTH = 14_000;

/**
 * Builds an obsidian://new URI for 1-click note creation in Obsidian.
 * Returns `truncated: true` if the note exceeds safe OS URI length limits so
 * the caller can fall back to File System Access API or .md download.
 */
export function buildObsidianUri(
  conversation: Conversation,
  options: ObsidianExportOptions = {},
): { uri: string; filename: string; markdown: string; exceedsUriLimit: boolean } {
  const markdown = exportToMarkdown(conversation, {
    ...options,
    includeFrontmatter: options.includeFrontmatter ?? true,
  });

  const baseName = slugifyFilename(conversation.title, '').replace(/\.$/, '');
  const cleanPrefix = (options.folderPrefix ?? '')
    .replace(/\\/g, '/')
    .split('/')
    .map((seg) => seg.trim())
    .filter((seg) => seg.length > 0 && seg !== '.' && seg !== '..')
    .join('/');
  const notePath = cleanPrefix ? `${cleanPrefix}/${baseName}` : baseName;

  const queryParts: string[] = [];
  if (options.vaultName?.trim()) {
    queryParts.push(`vault=${encodeURIComponent(options.vaultName.trim())}`);
  }
  queryParts.push(`file=${encodeURIComponent(notePath)}`);
  queryParts.push(`content=${encodeURIComponent(markdown)}`);

  const uri = `obsidian://new?${queryParts.join('&')}`;
  return {
    uri,
    filename: `${baseName}.md`,
    markdown,
    exceedsUriLimit: uri.length > MAX_SAFE_URI_LENGTH,
  };
}
