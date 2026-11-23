import type { Conversation } from '../schema/conversation';

export type DiffLineKind = 'same' | 'added' | 'removed';

export interface DiffLine {
  kind: DiffLineKind;
  text: string;
}

export interface ResponseDiffSummary {
  leftPlatform: string;
  rightPlatform: string;
  leftWordCount: number;
  rightWordCount: number;
  leftCodeLanguages: string[];
  rightCodeLanguages: string[];
  similarityRatio: number;
  lines: DiffLine[];
}

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

/**
 * Computes a clean line-level LCS diff between two LLM responses (e.g., Claude vs ChatGPT).
 */
export function diffMarkdownLines(leftText: string, rightText: string): DiffLine[] {
  const a = leftText.replace(/\r\n/g, '\n').split('\n');
  const b = rightText.replace(/\r\n/g, '\n').split('\n');
  const m = a.length;
  const n = b.length;

  // Build DP table for Longest Common Subsequence
  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    Array<number>(n + 1).fill(0),
  );

  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      if (a[i] === b[j]) {
        dp[i]![j] = (dp[i + 1]?.[j + 1] ?? 0) + 1;
      } else {
        dp[i]![j] = Math.max(dp[i + 1]?.[j] ?? 0, dp[i]?.[j + 1] ?? 0);
      }
    }
  }

  const result: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      result.push({ kind: 'same', text: a[i]! });
      i += 1;
      j += 1;
    } else if ((dp[i + 1]?.[j] ?? 0) >= (dp[i]?.[j + 1] ?? 0)) {
      result.push({ kind: 'removed', text: a[i]! });
      i += 1;
    } else {
      result.push({ kind: 'added', text: b[j]! });
      j += 1;
    }
  }
  while (i < m) {
    result.push({ kind: 'removed', text: a[i]! });
    i += 1;
  }
  while (j < n) {
    result.push({ kind: 'added', text: b[j]! });
    j += 1;
  }

  return result;
}

export function compareConversations(
  left: Conversation,
  right: Conversation,
): ResponseDiffSummary {
  const leftAssistant = left.messages
    .filter((m) => m.role === 'assistant')
    .map((m) => m.contentMarkdown)
    .join('\n\n');
  const rightAssistant = right.messages
    .filter((m) => m.role === 'assistant')
    .map((m) => m.contentMarkdown)
    .join('\n\n');

  const lines = diffMarkdownLines(leftAssistant, rightAssistant);
  const sameCount = lines.filter((l) => l.kind === 'same').length;
  const totalUniqueLines = lines.length || 1;

  const leftLangs = Array.from(
    new Set(
      left.messages.flatMap((m) => m.codeBlocks.map((b) => b.language.toLowerCase())),
    ),
  );
  const rightLangs = Array.from(
    new Set(
      right.messages.flatMap((m) => m.codeBlocks.map((b) => b.language.toLowerCase())),
    ),
  );

  return {
    leftPlatform: left.platform,
    rightPlatform: right.platform,
    leftWordCount: countWords(leftAssistant),
    rightWordCount: countWords(rightAssistant),
    leftCodeLanguages: leftLangs,
    rightCodeLanguages: rightLangs,
    similarityRatio: Number((sameCount / totalUniqueLines).toFixed(3)),
    lines,
  };
}
