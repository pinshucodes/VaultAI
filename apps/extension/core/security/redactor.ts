import type { Conversation } from '../schema/conversation';

export interface RedactionOptions {
  redactApiKeys?: boolean;
  redactJwtAndTokens?: boolean;
  redactEmails?: boolean;
  redactPhones?: boolean;
}

export interface RedactionResult {
  text: string;
  redactionCount: number;
  categoriesFound: string[];
}

interface RedactionRule {
  category: string;
  group: keyof RedactionOptions;
  regex: RegExp;
  replacement: string | ((...args: string[]) => string);
  skipIf?: (match: string, fullInput: string, offset: number) => boolean;
}

const REDACTION_RULES: RedactionRule[] = [
  {
    category: 'private_key',
    group: 'redactApiKeys',
    regex: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
    replacement: '[REDACTED_PRIVATE_KEY]',
  },
  {
    category: 'anthropic_key',
    group: 'redactApiKeys',
    regex: /\bsk-ant-[a-zA-Z0-9_-]{16,}\b/g,
    replacement: '[REDACTED_ANTHROPIC_KEY]',
  },
  {
    category: 'openai_key',
    group: 'redactApiKeys',
    regex: /\bsk-(?:proj-|svcacct-|admin-|org-)?[a-zA-Z0-9_-]{20,}\b/g,
    replacement: '[REDACTED_OPENAI_KEY]',
  },
  {
    category: 'github_token',
    group: 'redactApiKeys',
    regex: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b|\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
    replacement: '[REDACTED_GITHUB_TOKEN]',
  },
  {
    category: 'aws_access_key',
    group: 'redactApiKeys',
    regex: /\b(?:AKIA|ASIA|ABIA|ACCA)[0-9A-Z]{16}\b/g,
    replacement: '[REDACTED_AWS_KEY]',
  },
  {
    category: 'google_api_key',
    group: 'redactApiKeys',
    regex: /\bAIza[0-9A-Za-z_-]{30,40}\b/g,
    replacement: '[REDACTED_GOOGLE_API_KEY]',
  },
  {
    category: 'stripe_key',
    group: 'redactApiKeys',
    regex: /\b(?:sk|rk)_(?:live|test)_[0-9a-zA-Z]{24,}\b/g,
    replacement: '[REDACTED_STRIPE_KEY]',
  },
  {
    category: 'slack_token',
    group: 'redactApiKeys',
    regex: /\bxox[baprse]-[0-9a-zA-Z-]{10,}\b/g,
    replacement: '[REDACTED_SLACK_TOKEN]',
  },
  {
    category: 'perplexity_key',
    group: 'redactApiKeys',
    regex: /\bpplx-[a-zA-Z0-9_-]{20,}\b/g,
    replacement: '[REDACTED_PERPLEXITY_KEY]',
  },
  {
    category: 'gitlab_token',
    group: 'redactApiKeys',
    regex: /\bglpat-[0-9a-zA-Z_-]{20,}\b/g,
    replacement: '[REDACTED_GITLAB_TOKEN]',
  },
  {
    category: 'huggingface_token',
    group: 'redactApiKeys',
    regex: /\bhf_[a-zA-Z0-9]{34,}\b/g,
    replacement: '[REDACTED_HUGGINGFACE_TOKEN]',
  },
  {
    category: 'xai_key',
    group: 'redactApiKeys',
    regex: /\bxai-[a-zA-Z0-9_-]{20,}\b/g,
    replacement: '[REDACTED_XAI_KEY]',
  },
  {
    category: 'notion_token',
    group: 'redactApiKeys',
    regex: /\bntn_[a-zA-Z0-9]{20,}\b/g,
    replacement: '[REDACTED_NOTION_TOKEN]',
  },
  {
    category: 'supabase_token',
    group: 'redactApiKeys',
    regex: /\bsbp_[a-zA-Z0-9]{20,}\b/g,
    replacement: '[REDACTED_SUPABASE_TOKEN]',
  },
  {
    category: 'dodo_key',
    group: 'redactApiKeys',
    regex: /\bdodo_(?:live_|test_)?[a-zA-Z0-9_-]{16,}\b/g,
    replacement: '[REDACTED_DODO_KEY]',
  },
  {
    category: 'vercel_token',
    group: 'redactApiKeys',
    regex: /\bvcp_[a-zA-Z0-9]{16,}\b/g,
    replacement: '[REDACTED_VERCEL_TOKEN]',
  },
  {
    category: 'env_secret',
    group: 'redactApiKeys',
    regex: /\b((?:[a-zA-Z][a-zA-Z0-9_]*_)?(?:api_key|apiKey|secret_key|secretKey|access_token|accessToken|auth_token|authToken|private_key|privateKey|client_secret|clientSecret|secret|password|passwd|token)\s*=\s*)(?!["']?\[REDACTED_)(?:"[^"\r\n]{8,}"|'[^'\r\n]{8,}'|[^\s"'#\r\n]{8,})/gi,
    replacement: (_m: string, prefix: string) => `${prefix}[REDACTED_ENV_SECRET]`,
  },
  {
    category: 'env_secret',
    group: 'redactApiKeys',
    regex: /((?:["'](?:[a-zA-Z][a-zA-Z0-9_]*_)?(?:api_?key|secret_?key|access_?token|auth_?token|private_?key|client_?secret|secret|password|passwd|token)["']|\b(?:[a-zA-Z][a-zA-Z0-9_]*_)?(?:api_?key|secret_?key|access_?token|auth_?token|private_?key|client_?secret|secret|password|passwd|token))\s*:\s*)(["'])(?!\[REDACTED_)[^"'\r\n]{8,}\2/gi,
    replacement: (_m: string, prefix: string, quote: string) =>
      `${prefix}${quote}[REDACTED_ENV_SECRET]${quote}`,
  },
  {
    category: 'env_secret',
    group: 'redactApiKeys',
    regex: /(^[ \t]*(?:[a-zA-Z][a-zA-Z0-9_]*_)?(?:api_?key|secret_?key|access_?token|auth_?token|private_?key|client_?secret|secret|password|passwd|token)\s*:\s+)(?!\[REDACTED_|["'{\[])[^\s"'#\r\n]{8,}/gim,
    replacement: (_m: string, prefix: string) => `${prefix}[REDACTED_ENV_SECRET]`,
  },
  {
    category: 'jwt_token',
    group: 'redactJwtAndTokens',
    regex: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
    replacement: '[REDACTED_JWT]',
  },
  {
    category: 'bearer_token',
    group: 'redactJwtAndTokens',
    regex: /\bBearer\s+[A-Za-z0-9._~+/=-]{16,}\b/gi,
    replacement: 'Bearer [REDACTED_TOKEN]',
  },
  {
    category: 'database_url',
    group: 'redactApiKeys',
    regex: /\b((?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|rediss?|amqp):\/\/[^:\s/]+:)(?!\[REDACTED_)[^\s]+(@[A-Za-z0-9._-]+(?::\d+)?(?:\/[^\s]*)?)/gi,
    replacement: (_m: string, prefix: string, suffix: string) =>
      `${prefix}[REDACTED_PASSWORD]${suffix}`,
  },
  {
    category: 'email',
    group: 'redactEmails',
    regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    replacement: '[REDACTED_EMAIL]',
    skipIf: (match: string, fullInput: string, offset: number) => {
      if (/^git@/i.test(match)) return true;
      const before = fullInput.slice(Math.max(0, offset - 16), offset);
      if (/ssh:\/\/[^\s]*$/i.test(before)) return true;
      const after = fullInput.slice(offset + match.length);
      if (/^:[A-Za-z0-9_~./-]/.test(after)) return true;
      return false;
    },
  },
  {
    category: 'phone',
    group: 'redactPhones',
    regex: /(?<!\d)(?:\+\d{1,3}[-.\s](?:\(\d{1,5}\)[-.\s]?|\d{1,5}[-.\s])(?:\d{1,5}[-.\s]?){1,4}\d{2,5}|(?:\+\d{1,3}[-.\s])?(?:\(\d{3}\)[-.\s]?|\d{3}[-.\s])\d{3}[-.\s]\d{4}|\+\d{1,3}[-.\s]?\d{7,12})(?!\d)/g,
    replacement: '[REDACTED_PHONE]',
    skipIf: (match: string, fullInput: string, offset: number) => {
      const digits = match.replace(/\D/g, '');
      if (digits.length < 7 || digits.length > 15) return true;
      const beforeChar = offset > 0 ? (fullInput[offset - 1] ?? '') : '';
      if (beforeChar === '.' || beforeChar === '/' || /[A-Za-z0-9]/.test(beforeChar)) {
        return true;
      }
      return false;
    },
  },
];

export function redactSecretsAndPii(
  input: string,
  options: RedactionOptions = {},
): RedactionResult {
  const effective: Required<RedactionOptions> = {
    redactApiKeys: options.redactApiKeys ?? true,
    redactJwtAndTokens: options.redactJwtAndTokens ?? true,
    redactEmails: options.redactEmails ?? true,
    redactPhones: options.redactPhones ?? false,
  };

  let text = input;
  let redactionCount = 0;
  const found = new Set<string>();

  for (const rule of REDACTION_RULES) {
    if (!effective[rule.group]) continue;
    text = text.replace(rule.regex, (...args: unknown[]) => {
      const fullMatch = String(args[0] ?? '');
      // args layout from String.prototype.replace: (match, ...captures, offset, fullInput)
      const fullInput = String(args[args.length - 1] ?? '');
      const offset = Number(args[args.length - 2] ?? 0);

      if (rule.skipIf?.(fullMatch, fullInput, offset)) {
        return fullMatch;
      }

      redactionCount += 1;
      found.add(rule.category);
      if (typeof rule.replacement === 'function') {
        return rule.replacement(...(args as string[]));
      }
      return rule.replacement;
    });
  }

  return {
    text,
    redactionCount,
    categoriesFound: Array.from(found),
  };
}

export function redactConversation(
  conversation: Conversation,
  options: RedactionOptions = {},
): { conversation: Conversation; redactionCount: number; categoriesFound: string[] } {
  let totalCount = 0;
  const categories = new Set<string>();

  const apply = (val: string, countFindings = true) => {
    const res = redactSecretsAndPii(val, options);
    if (countFindings) {
      totalCount += res.redactionCount;
    }
    res.categoriesFound.forEach((c) => categories.add(c));
    return res.text;
  };

  const redacted: Conversation = {
    ...conversation,
    title: apply(conversation.title),
    url: apply(conversation.url),
    model: conversation.model ? apply(conversation.model) : conversation.model,
    tags: conversation.tags.map((t) => apply(t)),
    messages: conversation.messages.map((m) => {
      const normalizedMd = m.contentMarkdown.replace(/\r\n/g, '\n');
      const redactedContent = apply(m.contentMarkdown, true);
      const redactedBlocks = m.codeBlocks.map((b) => {
        const normalizedCode = b.code.replace(/\r\n/g, '\n').trim();
        const isDuplicateOfBody =
          normalizedCode.length > 0 && normalizedMd.includes(normalizedCode);
        return {
          ...b,
          code: apply(b.code, !isDuplicateOfBody),
          filename: b.filename ? apply(b.filename) : b.filename,
        };
      });
      return {
        ...m,
        contentMarkdown: redactedContent,
        codeBlocks: redactedBlocks,
      };
    }),
  };

  return {
    conversation: redacted,
    redactionCount: totalCount,
    categoriesFound: Array.from(categories),
  };
}
