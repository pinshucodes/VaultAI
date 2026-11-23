import { PlatformIdSchema, type Conversation, type PlatformId } from '../schema/conversation';

export interface ParsedSearchQuery {
  freeText: string;
  platform?: PlatformId;
  tag?: string;
  language?: string;
  hasCode?: boolean;
  hasBookmark?: boolean;
  exactPhrases: string[];
  excludedTerms: string[];
}

/**
 * Parses power-user boolean search operators:
 *   platform:claude tag:postgres lang:sql has:code has:bookmark "exact phrase" -excluded
 */
export function parseSearchQuery(rawQuery: string): ParsedSearchQuery {
  const result: ParsedSearchQuery = {
    freeText: '',
    exactPhrases: [],
    excludedTerms: [],
  };

  // 1. Extract quoted "exact phrases"
  let remaining = rawQuery.replace(/"([^"]+)"/g, (_m, phrase: string) => {
    const cleaned = phrase.trim();
    if (cleaned) result.exactPhrases.push(cleaned);
    return ' ';
  });

  // 2. Tokenize remaining terms & operators
  const freeTokens: string[] = [];
  for (const token of remaining.split(/\s+/).filter(Boolean)) {
    const lower = token.toLowerCase();

    if (lower.startsWith('platform:')) {
      const val = lower.slice('platform:'.length);
      const parsed = PlatformIdSchema.safeParse(val);
      if (parsed.success) {
        result.platform = parsed.data;
        continue;
      }
    }

    if (lower.startsWith('tag:')) {
      const val = lower.slice('tag:'.length).replace(/^#/, '');
      if (val) {
        result.tag = val;
        continue;
      }
    }

    if (lower.startsWith('lang:')) {
      const val = lower.slice('lang:'.length);
      if (val) {
        result.language = val;
        continue;
      }
    }

    if (lower === 'has:code') {
      result.hasCode = true;
      continue;
    }

    if (lower === 'has:bookmark' || lower === 'has:star') {
      result.hasBookmark = true;
      continue;
    }

    // Distinguish negative exclusions (-term, -unwanted) from code operators (->, --, -=),
    // negative numbers (-42, -1), or CLI flags (--help).
    // An exclusion term must begin with a hyphen followed immediately by an alphabetic/Unicode letter.
    if (/^-[a-zA-Z\p{L}]/u.test(token)) {
      result.excludedTerms.push(lower.slice(1));
      continue;
    }

    freeTokens.push(token);
  }

  result.freeText = freeTokens.join(' ').trim();
  return result;
}

export function matchesParsedOperators(
  conversation: Conversation,
  parsed: ParsedSearchQuery,
): boolean {
  if (parsed.platform && conversation.platform !== parsed.platform) {
    return false;
  }

  if (
    parsed.tag &&
    !conversation.tags.some((t) => t.toLowerCase() === parsed.tag)
  ) {
    return false;
  }

  if (parsed.hasCode && !conversation.hasCode) {
    return false;
  }

  if (
    parsed.hasBookmark &&
    !conversation.messages.some((m) => m.bookmarked === true)
  ) {
    return false;
  }

  if (parsed.language) {
    const hasLang = conversation.messages.some((m) =>
      m.codeBlocks.some((b) => b.language.toLowerCase() === parsed.language),
    );
    if (!hasLang) return false;
  }

  if (parsed.exactPhrases.length > 0 || parsed.excludedTerms.length > 0) {
    const haystack = [
      conversation.title,
      conversation.model ?? '',
      conversation.tags.join(' '),
      ...conversation.messages.map((m) => m.contentMarkdown),
      ...conversation.messages.flatMap((m) =>
        m.codeBlocks.map((b) => [b.filename, b.code].filter(Boolean).join(' ')),
      ),
    ]
      .join('\n')
      .toLowerCase();

    for (const phrase of parsed.exactPhrases) {
      if (!haystack.includes(phrase.toLowerCase())) return false;
    }
    for (const excluded of parsed.excludedTerms) {
      if (haystack.includes(excluded)) return false;
    }
  }

  return true;
}
