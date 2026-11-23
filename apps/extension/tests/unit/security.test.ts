import { describe, expect, it } from 'vitest';
import { extractConversationArtifacts } from '@/core/exporters/code-extractor';
import { generateContextHandoff } from '@/core/exporters/context-handoff';
import {
  exportToJson,
  exportToPlainText,
  exportToRichHtml,
} from '@/core/exporters/formats';
import { exportToMarkdown } from '@/core/exporters/markdown';
import type { Conversation } from '@/core/schema/conversation';
import {
  RemoteSelectorResponseSchema,
  sanitizeArchiveFilename,
  sanitizeHttpUrl,
} from '@/core/security/sanitize';
import { renderMarkdownWithKatex } from '@/entrypoints/print/PrintView';

describe('Security Hardening Regression Tests', () => {
  it('blocks javascript: and data: URLs in sanitizeHttpUrl and Rich HTML export', () => {
    expect(sanitizeHttpUrl('javascript:alert(1)')).toBe('#');
    expect(sanitizeHttpUrl('data:text/html,<script>alert(1)</script>')).toBe('#');
    expect(sanitizeHttpUrl('https://claude.ai/chat/123')).toBe(
      'https://claude.ai/chat/123',
    );

    const maliciousConv: Conversation = {
      id: 'conv_xss',
      platform: 'chatgpt',
      externalId: 'xss_1',
      url: 'javascript:alert(document.cookie)',
      title: '<img src=x onerror=alert(1)>',
      model: null,
      folderId: null,
      tags: [],
      pinned: false,
      createdAt: '2026-11-21T10:00:00.000Z',
      updatedAt: '2026-11-21T10:00:00.000Z',
      hasCode: false,
      messages: [
        {
          id: 'm1',
          role: 'user',
          contentMarkdown: '<script>alert("xss")</script>',
          timestamp: '2026-11-21T10:00:00.000Z',
          codeBlocks: [],
        },
      ],
    };

    const html = exportToRichHtml(maliciousConv);
    expect(html).toContain('href="#"');
    expect(html).not.toContain('javascript:');
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img ');
  });

  it('prevents YAML frontmatter newline injection and redacts secrets across ALL export formats', () => {
    const mockAwsKey = ['AKIA', 'IOSFODNN7EXAMPLE'].join('');
    const conv: Conversation = {
      id: 'conv_yaml',
      platform: 'claude',
      externalId: 'y1',
      url: 'https://claude.ai/chat/y1',
      title: 'Safe Title\nevil_key: true',
      model: null,
      folderId: null,
      tags: [],
      pinned: false,
      createdAt: '2026-11-21T10:00:00.000Z',
      updatedAt: '2026-11-21T10:00:00.000Z',
      hasCode: false,
      messages: [
        {
          id: 'm1',
          role: 'user',
          contentMarkdown: `Key is ${mockAwsKey} and email is root@corp.io`,
          timestamp: '2026-11-21T10:00:00.000Z',
          codeBlocks: [],
        },
      ],
    };

    const md = exportToMarkdown(conv, { includeFrontmatter: true, redactSecrets: true });
    expect(md).toContain('title: "Safe Title evil_key: true"');
    expect(md).not.toContain('\nevil_key: true');
    expect(md).not.toContain(mockAwsKey);

    const txt = exportToPlainText(conv, { redactSecrets: true });
    expect(txt).not.toContain(mockAwsKey);
    expect(txt).not.toContain('root@corp.io');

    const json = exportToJson(conv, { redactSecrets: true });
    expect(json).not.toContain(mockAwsKey);

    const html = exportToRichHtml(conv, { redactSecrets: true });
    expect(html).not.toContain(mockAwsKey);

    const handoff = generateContextHandoff(conv, { redactSecrets: true });
    expect(handoff).not.toContain(mockAwsKey);
  });

  it('prevents ZIP Slip path traversal in extracted artifact filenames', () => {
    expect(sanitizeArchiveFilename('../../etc/passwd')).toBe('passwd');
    expect(sanitizeArchiveFilename('..\\..\\evil.sh')).toBe('evil.sh');
    expect(sanitizeArchiveFilename('...hidden.ts')).toBe('hidden.ts');

    const conv: Conversation = {
      id: 'conv_zip',
      platform: 'claude',
      externalId: 'z1',
      url: 'https://claude.ai/chat/z1',
      title: 'Zip Slip Check',
      model: null,
      folderId: null,
      tags: [],
      pinned: false,
      createdAt: '2026-11-21T10:00:00.000Z',
      updatedAt: '2026-11-21T10:00:00.000Z',
      hasCode: true,
      messages: [
        {
          id: 'm1',
          role: 'assistant',
          contentMarkdown: '```sh\necho hi\n```',
          timestamp: '2026-11-21T10:00:00.000Z',
          codeBlocks: [
            { language: 'sh', code: 'echo hi', filename: '../../malicious.sh' },
          ],
        },
      ],
    };

    const artifacts = extractConversationArtifacts(conv);
    expect(artifacts[0]?.filename).toBe('malicious.sh');

    // Windows reserved device names must be safely prefixed with _
    expect(sanitizeArchiveFilename('CON.txt')).toBe('_CON.txt');
    expect(sanitizeArchiveFilename('nul')).toBe('_nul');
    expect(sanitizeArchiveFilename('com1.log')).toBe('_com1.log');
  });

  it('redacts modern secret formats (Stripe, Slack, HuggingFace) and conversation tags', () => {
    const mockStripeKey = ['sk', 'live', '51M0abcdefghijklmnopqrstuvwxyz1234'].join('_');
    const mockSlackToken = ['xoxb', '1234567890', '1234567890123', 'abcdef'].join('-');
    const mockHfKey = ['hf', '0123456789abcdef0123456789abcdef01'].join('_');
    const conv: Conversation = {
      id: 'conv_sec_expanded',
      platform: 'chatgpt',
      externalId: 'sec_exp_1',
      url: 'https://chatgpt.com/c/sec_exp_1',
      title: 'Stripe Integration with Slack Webhooks',
      model: 'GPT-4o',
      folderId: null,
      tags: ['stripe', mockStripeKey, 'user@company.internal'],
      pinned: false,
      createdAt: '2026-11-21T10:00:00.000Z',
      updatedAt: '2026-11-21T10:00:00.000Z',
      hasCode: true,
      messages: [
        {
          id: 'm1',
          role: 'assistant',
          contentMarkdown: `Use Stripe key ${mockStripeKey}, Slack ${mockSlackToken}, and HuggingFace ${mockHfKey}.`,
          timestamp: '2026-11-21T10:00:00.000Z',
          codeBlocks: [
            {
              language: 'ts',
              code: `const slack = "${mockSlackToken}";`,
              filename: 'slack-bot.ts',
            },
          ],
        },
      ],
    };

    const md = exportToMarkdown(conv, { redactSecrets: true, includeFrontmatter: true });
    expect(md).not.toContain(mockStripeKey);
    expect(md).not.toContain(mockSlackToken);
    expect(md).not.toContain(mockHfKey);
    expect(md).not.toContain('user@company.internal');
    expect(md).toContain('[REDACTED_STRIPE_KEY]');
    expect(md).toContain('[REDACTED_SLACK_TOKEN]');
    expect(md).toContain('[REDACTED_HUGGINGFACE_TOKEN]');
    expect(md).toContain('[REDACTED_EMAIL]');
  });

  it('escapes raw HTML in PrintView Markdown/KaTeX renderer', () => {
    const rendered = renderMarkdownWithKatex(
      'Normal text <script>alert(1)</script> and $x^2$',
    );
    expect(rendered).not.toContain('<script>');
    expect(rendered).toContain('&lt;script&gt;');
  });

  it('rejects oversized or malformed remote selector payloads', () => {
    const invalid = RemoteSelectorResponseSchema.safeParse({
      version: '1.0',
      selectors: {
        chatgpt: {
          userTurn: ['a'.repeat(300)],
        },
      },
    });
    expect(invalid.success).toBe(false);
  });

  it('redacts Google AI keys, Slack enterprise tokens (xoxe-), and GitLab PATs (glpat-), plus URL query and model', () => {
    const googleKey = ['AIza', 'SyA_1234567890abcdefghijklmnopqrst'].join('');
    const slackEnterprise = ['xoxe', '1234567890', 'abcdefghij'].join('-');
    const gitlabPat = ['glpat', '1234567890abcdefghij'].join('-');

    const conv: Conversation = {
      id: 'conv_sec_tokens',
      platform: 'chatgpt',
      externalId: 'tokens_1',
      url: `https://chatgpt.com/c/tokens_1?token=${googleKey}`,
      title: 'Tokens Test',
      model: `Custom-FineTune-${googleKey}`,
      folderId: null,
      tags: ['test', gitlabPat],
      pinned: false,
      createdAt: '2026-11-21T10:00:00.000Z',
      updatedAt: '2026-11-21T10:00:00.000Z',
      hasCode: false,
      messages: [
        {
          id: 'm1',
          role: 'user',
          contentMarkdown: `Google: ${googleKey}, Slack enterprise: ${slackEnterprise}, GitLab: ${gitlabPat}`,
          timestamp: '2026-11-21T10:00:00.000Z',
          codeBlocks: [],
        },
      ],
    };

    const md = exportToMarkdown(conv, { redactSecrets: true, includeFrontmatter: true });
    expect(md).not.toContain(googleKey);
    expect(md).not.toContain(slackEnterprise);
    expect(md).not.toContain(gitlabPat);
    expect(md).toContain('[REDACTED_GOOGLE_API_KEY]');
    expect(md).toContain('[REDACTED_SLACK_TOKEN]');
    expect(md).toContain('[REDACTED_GITLAB_TOKEN]');
  });

  it('sanitizes source_url in YAML frontmatter to prevent javascript: or data: injection', () => {
    const maliciousConv: Conversation = {
      id: 'conv_yaml_url',
      platform: 'claude',
      externalId: 'yaml_url_1',
      url: 'javascript:alert("pwned")',
      title: 'XSS in URL',
      model: null,
      folderId: null,
      tags: [],
      pinned: false,
      createdAt: '2026-11-21T10:00:00.000Z',
      updatedAt: '2026-11-21T10:00:00.000Z',
      hasCode: false,
      messages: [],
    };

    const md = exportToMarkdown(maliciousConv, { includeFrontmatter: true });
    expect(md).toContain('source_url: "#"');
    expect(md).not.toContain('javascript:alert');
  });

  it('redacts Perplexity API keys (pplx-...) in message body and title', () => {
    const pplxKey = ['pplx', '1234567890abcdef1234567890abcdef1234'].join('-');
    const conv: Conversation = {
      id: 'conv_pplx_key',
      platform: 'perplexity',
      externalId: 'pplx_1',
      url: 'https://www.perplexity.ai/search/pplx_1',
      title: `Perplexity Key ${pplxKey}`,
      model: 'sonar-reasoning',
      folderId: null,
      tags: ['perplexity'],
      pinned: false,
      createdAt: '2026-11-21T10:00:00.000Z',
      updatedAt: '2026-11-21T10:00:00.000Z',
      hasCode: false,
      messages: [
        {
          id: 'm1',
          role: 'user',
          contentMarkdown: `My key is ${pplxKey} please verify`,
          timestamp: '2026-11-21T10:00:00.000Z',
          codeBlocks: [],
        },
      ],
    };

    const md = exportToMarkdown(conv, { redactSecrets: true, includeFrontmatter: true });
    expect(md).not.toContain(pplxKey);
    expect(md).toContain('[REDACTED_PERPLEXITY_KEY]');
  });
});
