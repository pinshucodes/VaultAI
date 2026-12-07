import JSZip from 'jszip';
import { inferFilenameFromCodeAndInfo } from '../adapters/dom-utils';
import type { Conversation } from '../schema/conversation';
import { redactConversation, type RedactionOptions } from '../security/redactor';
import { sanitizeArchiveFilename, sanitizeHttpUrl } from '../security/sanitize';
import { slugifyFilename } from './markdown';

export interface ExtractArtifactsOptions {
  redactSecrets?: boolean;
  redactionOptions?: RedactionOptions;
}

export interface ExtractedArtifact {
  id: string;
  index: number;
  messageId: string;
  role: 'user' | 'assistant' | 'system';
  language: string;
  extension: string;
  filename: string;
  code: string;
  lineCount: number;
}

const LANGUAGE_EXTENSION_MAP: Record<string, string> = {
  typescript: 'ts',
  ts: 'ts',
  tsx: 'tsx',
  javascript: 'js',
  js: 'js',
  jsx: 'jsx',
  python: 'py',
  py: 'py',
  sql: 'sql',
  json: 'json',
  yaml: 'yml',
  yml: 'yml',
  toml: 'toml',
  html: 'html',
  css: 'css',
  scss: 'scss',
  svg: 'svg',
  mermaid: 'mmd',
  bash: 'sh',
  sh: 'sh',
  shell: 'sh',
  zsh: 'sh',
  go: 'go',
  rust: 'rs',
  rs: 'rs',
  java: 'java',
  cpp: 'cpp',
  c: 'c',
  csharp: 'cs',
  cs: 'cs',
  lua: 'lua',
  markdown: 'md',
  md: 'md',
  dockerfile: 'Dockerfile',
  xml: 'xml',
  graphql: 'graphql',
};

export function inferExtension(language: string): string {
  const key = language.trim().toLowerCase();
  return LANGUAGE_EXTENSION_MAP[key] ?? 'txt';
}

function extractFenceInfoMap(markdown: string): Map<string, string> {
  const map = new Map<string, string>();
  const normalized = markdown.replace(/\r\n/g, '\n');
  const fenceRegex = /^(`{3,})([^\n`]*)\n([\s\S]*?)^\1[ \t]*$/gim;
  for (const match of normalized.matchAll(fenceRegex)) {
    const info = (match[2] ?? '').trim();
    const body = (match[3] ?? '').trim();
    if (info && body && !map.has(body)) {
      map.set(body, info);
    }
  }
  return map;
}

export function extractConversationArtifacts(
  rawConversation: Conversation,
  options?: ExtractArtifactsOptions,
): ExtractedArtifact[] {
  const conversation = options?.redactSecrets
    ? redactConversation(rawConversation, options.redactionOptions).conversation
    : rawConversation;
  const artifacts: ExtractedArtifact[] = [];
  let counter = 1;

  for (const msg of conversation.messages) {
    const fenceInfoByCode = extractFenceInfoMap(msg.contentMarkdown);
    for (const block of msg.codeBlocks) {
      const code = block.code.trim();
      if (!code) continue;

      const lang = (block.language || 'text').toLowerCase().replace(/[^a-z0-9_+#-]/g, '');
      const ext = inferExtension(lang);
      const pad = String(counter).padStart(2, '0');
      const defaultName =
        ext === 'Dockerfile' ? `${pad}-Dockerfile` : `${pad}-snippet-${lang || 'text'}.${ext}`;
      const inferredName =
        block.filename ||
        inferFilenameFromCodeAndInfo(code, fenceInfoByCode.get(code));
      const filename = inferredName
        ? sanitizeArchiveFilename(inferredName, defaultName)
        : defaultName;

      artifacts.push({
        id: `${msg.id}_code_${counter}`,
        index: counter,
        messageId: msg.id,
        role: msg.role,
        language: lang || 'text',
        extension: ext,
        filename,
        code,
        lineCount: code.split('\n').length,
      });
      counter += 1;
    }
  }

  return artifacts;
}

export async function buildArtifactsZipBlob(
  rawConversation: Conversation,
  artifacts?: ExtractedArtifact[],
  options?: ExtractArtifactsOptions,
): Promise<{ blob: Blob; filename: string }> {
  const conversation = options?.redactSecrets
    ? redactConversation(rawConversation, options?.redactionOptions).conversation
    : rawConversation;
  // If redaction is requested, always re-extract from the redacted conversation to guarantee zero leaked secrets
  const items = options?.redactSecrets
    ? extractConversationArtifacts(conversation, options)
    : (artifacts ?? extractConversationArtifacts(conversation, options));
  const zip = new JSZip();
  const folderName = sanitizeArchiveFilename(
    slugifyFilename(conversation.title, '').replace(/\.$/, ''),
    'vaultai-code',
  );
  const root = zip.folder(folderName) ?? zip;

  const usedNames = new Set<string>();
  const exportedFiles: Array<{ filename: string; language: string; lineCount: number }> = [];

  for (const item of items) {
    let safeName = sanitizeArchiveFilename(item.filename, `snippet-${item.index}.txt`);
    if (usedNames.has(safeName)) {
      const dotIdx = safeName.lastIndexOf('.');
      const stem = dotIdx > 0 ? safeName.slice(0, dotIdx) : safeName;
      const ext = dotIdx > 0 ? safeName.slice(dotIdx) : '';
      let suffix = item.index;
      while (usedNames.has(`${stem}-${suffix}${ext}`)) {
        suffix += 1;
      }
      safeName = `${stem}-${suffix}${ext}`;
    }
    usedNames.add(safeName);
    root.file(safeName, `${item.code}\n`);
    exportedFiles.push({
      filename: safeName,
      language: item.language,
      lineCount: item.lineCount,
    });
  }

  const manifest = {
    title: conversation.title,
    platform: conversation.platform,
    sourceUrl: sanitizeHttpUrl(conversation.url),
    extractedAt: new Date().toISOString(),
    files: exportedFiles,
  };
  root.file('vaultai-manifest.json', `${JSON.stringify(manifest, null, 2)}\n`);

  const blob = await zip.generateAsync({ type: 'blob' });
  return {
    blob,
    filename: slugifyFilename(`${conversation.title}-code`, 'zip'),
  };
}
