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
    category: 'env_secret',
    group: 'redactApiKeys',
    regex: /\b((?:[A-Z][A-Z0-9_]*_)?(?:API_KEY|SECRET_KEY|ACCESS_TOKEN|AUTH_TOKEN|PRIVATE_KEY|SECRET|PASSWORD|TOKEN)\s*=\s*)(?!\[REDACTED_)(?:"[^"\r\n]{8,}"|'[^'\r\n]{8,}'|[^\s"'#\r\n]{8,})/g,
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
  },
  {
    category: 'phone',
    group: 'redactPhones',
    regex: /\b(?:\+?\d{1,3}[-.\s]?)?(?:\(?\d{3}\)?[-.\s]?)\d{3}[-.\s]?\d{4}\b/g,
    replacement: '[REDACTED_PHONE]',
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

  const apply = (val: string) => {
    const res = redactSecretsAndPii(val, options);
    totalCount += res.redactionCount;
    res.categoriesFound.forEach((c) => categories.add(c));
    return res.text;
  };

  const redacted: Conversation = {
    ...conversation,
    title: apply(conversation.title),
    url: apply(conversation.url),
    model: conversation.model ? apply(conversation.model) : conversation.model,
    tags: conversation.tags.map((t) => apply(t)),
    messages: conversation.messages.map((m) => ({
      ...m,
      contentMarkdown: apply(m.contentMarkdown),
      codeBlocks: m.codeBlocks.map((b) => ({
        ...b,
        code: apply(b.code),
        filename: b.filename ? apply(b.filename) : b.filename,
      })),
    })),
  };

  return {
    conversation: redacted,
    redactionCount: totalCount,
    categoriesFound: Array.from(categories),
  };
}
