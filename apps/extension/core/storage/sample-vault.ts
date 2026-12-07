import type { Conversation } from '../schema/conversation';
import { VaultSearchEngine, vaultSearch } from '../search/indexer';
import { VaultDatabase, db, upsertConversation } from './db';

const SAMPLE_SYNTHETIC_ANTHROPIC_KEY = [
  'sk',
  'ant',
  'api03',
  'sampleDemoKey9988776655',
].join('-');

export async function seedSampleVault(
  database: VaultDatabase = db,
  searchEngine: VaultSearchEngine = vaultSearch,
): Promise<Conversation[]> {
  const now = new Date().toISOString();

  const claudeSample = await upsertConversation(
    {
      platform: 'claude',
      externalId: 'sample-claude-jwt-redis',
      url: 'https://claude.ai/chat/sample-claude-jwt-redis',
      title: 'JWT Refresh Token Rotation with Redis',
      model: 'Claude 3.7 Sonnet',
      hasCode: true,
      capturedAt: now,
      messages: [
        {
          id: 'sample_cl_u1',
          role: 'user',
          contentMarkdown:
            'How do I implement rotating JWT refresh tokens with Redis replay detection? Here is our staging webhook key for context: `' +
            SAMPLE_SYNTHETIC_ANTHROPIC_KEY +
            '`.',
          timestamp: now,
          codeBlocks: [],
        },
        {
          id: 'sample_cl_a1',
          role: 'assistant',
          contentMarkdown:
            'Track each token family in Redis. When a revoked refresh token is replayed, invalidate the whole family immediately:\n\n```typescript\nexport async function rotateToken(familyId: string, tokenHash: string) {\n  const apiKey = "' +
            SAMPLE_SYNTHETIC_ANTHROPIC_KEY +
            '";\n  return { familyId, tokenHash, apiKeySet: Boolean(apiKey) };\n}\n```\n\n```sql\nCREATE INDEX idx_refresh_family ON sessions(family_id);\n```',
          timestamp: now,
          codeBlocks: [
            {
              language: 'typescript',
              filename: 'rotate-token.ts',
              code:
                'export async function rotateToken(familyId: string, tokenHash: string) {\n  const apiKey = "' +
                SAMPLE_SYNTHETIC_ANTHROPIC_KEY +
                '";\n  return { familyId, tokenHash, apiKeySet: Boolean(apiKey) };\n}',
            },
            {
              language: 'sql',
              filename: 'sessions-index.sql',
              code: 'CREATE INDEX idx_refresh_family ON sessions(family_id);',
            },
          ],
          bookmarked: true,
        },
      ],
    },
    database,
  );

  const deepseekSample = await upsertConversation(
    {
      platform: 'deepseek',
      externalId: 'sample-deepseek-katex-proof',
      url: 'https://chat.deepseek.com/chat/sample-deepseek-katex-proof',
      title: 'Cauchy Residue Theorem & KaTeX Proof',
      model: 'DeepSeek-R1',
      hasCode: true,
      capturedAt: now,
      messages: [
        {
          id: 'sample_ds_u1',
          role: 'user',
          contentMarkdown:
            'Prove that $\\oint_{|z|=1} \\frac{1}{z}\\,dz = 2\\pi i$ and verify symbolically in Python.',
          timestamp: now,
          codeBlocks: [],
        },
        {
          id: 'sample_ds_a1',
          role: 'assistant',
          contentMarkdown:
            '> **Reasoning**\n> Parameterize the unit circle $z = e^{i\\theta}$ for $\\theta \\in [0, 2\\pi]$.\n\nSubstituting $dz = i e^{i\\theta}\\,d\\theta$ gives:\n\n$$\\oint_{|z|=1} \\frac{1}{z}\\,dz = \\int_0^{2\\pi} \\frac{i e^{i\\theta}}{e^{i\\theta}}\\,d\\theta = \\int_0^{2\\pi} i\\,d\\theta = 2\\pi i$$\n\n```python\nimport sympy as sp\ntheta = sp.Symbol("theta", real=True)\nres = sp.integrate(sp.I, (theta, 0, 2 * sp.pi))\nprint(res)\n```',
          timestamp: now,
          codeBlocks: [
            {
              language: 'python',
              filename: 'contour_proof.py',
              code: 'import sympy as sp\ntheta = sp.Symbol("theta", real=True)\nres = sp.integrate(sp.I, (theta, 0, 2 * sp.pi))\nprint(res)',
            },
          ],
        },
      ],
    },
    database,
  );

  const seeded: Conversation[] = [];
  const pairs: Array<[Conversation, string[], boolean]> = [
    [claudeSample.conversation, ['auth', 'redis', 'sample'], claudeSample.isNew],
    [deepseekSample.conversation, ['math', 'katex', 'sample'], deepseekSample.isNew],
  ];

  for (const [conv, defaultTags, isNew] of pairs) {
    let finalConv = conv;
    if (isNew && conv.tags.length === 0) {
      finalConv = { ...conv, tags: defaultTags };
      await database.conversations.put(finalConv);
    }
    await searchEngine.upsertDocument(finalConv);
    seeded.push(finalConv);
  }

  await searchEngine.flush();
  return seeded;
}
