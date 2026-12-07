export interface SeoGuide {
  slug: string;
  title: string;
  metaDescription: string;
  headline: string;
  intro: string;
  steps: string[];
  whyVaultAi: string[];
}

export const SEO_GUIDES: SeoGuide[] = [
  {
    slug: 'export-claude-to-obsidian',
    title: 'Export Claude Chats to Obsidian with YAML Frontmatter — VaultAI',
    metaDescription:
      'Save Claude conversations directly to Obsidian Markdown with clean YAML frontmatter, intact code fences, and zero login required.',
    headline: 'Export Claude Chats to Obsidian (With Clean YAML Frontmatter)',
    intro:
      'Copying long Claude threads into Obsidian manually breaks fenced code blocks, strips language tags, and forces you to type metadata properties by hand. VaultAI captures any claude.ai thread in one click and exports Obsidian-ready Markdown.',
    steps: [
      'Open any conversation on claude.ai and click the VaultAI icon to open the Chrome Side Panel.',
      'Click Capture Current Chat — zero account creation or login required.',
      'Use the Selective Message Picker to keep only high-signal turns and strip out failed prompts.',
      'Enable "Include Obsidian YAML frontmatter" and click .md to download a clean file with title, platform, model, tags, and source_url.',
    ],
    whyVaultAi: [
      'Preserves syntax-highlighted code fences (including nested Markdown fences).',
      'Generates valid Obsidian YAML properties automatically.',
      'Stores your entire multi-LLM library locally in IndexedDB with sub-50ms offline search.',
    ],
  },
  {
    slug: 'export-chatgpt-to-pdf',
    title: 'Export ChatGPT Conversations to Styled PDF with KaTeX Math — VaultAI',
    metaDescription:
      'Convert ChatGPT chats into print-ready PDFs with rendered KaTeX equations, GFM tables, and Minimal, Academic, or Dark Dev themes.',
    headline: 'Export ChatGPT to Print-Ready PDF (With Rendered KaTeX Math)',
    intro:
      'Browser print on chatgpt.com clips sidebars, splits code blocks awkwardly, and mangles LaTeX equations. VaultAI opens a dedicated print-ready studio tab with vector KaTeX math rendering and three clean themes.',
    steps: [
      'Capture your active chatgpt.com conversation in VaultAI.',
      'Uncheck any chitchat turns you want excluded from the final document.',
      'Choose Minimal, Academic, or Dark Dev theme and click Styled PDF.',
      'Toggle Table of Contents or Page Break Per Prompt in the preview bar and save as PDF.',
    ],
    whyVaultAi: [
      '100% client-side KaTeX rendering — zero server uploads of private research or notes.',
      'Clean vector text, crisp tables, and readable code blocks.',
      'Works identically across ChatGPT, Claude, Google Gemini, DeepSeek, Perplexity, Grok, and NotebookLM.',
    ],
  },
  {
    slug: 'deepseek-to-markdown',
    title: 'Export DeepSeek-R1 Reasoning & Code to Markdown — VaultAI',
    metaDescription:
      'Save DeepSeek-R1 chats including reasoning/thinking blocks, math formulas, and fenced code cleanly to Markdown.',
    headline: 'Export DeepSeek-R1 Chats & Reasoning Blocks to Clean Markdown',
    intro:
      'DeepSeek-R1 produces valuable chain-of-thought reasoning alongside final code and math answers. Standard copy-paste either drops the reasoning block or merges it into a wall of unformatted text.',
    steps: [
      'Open your thread on chat.deepseek.com and click Capture Current Chat in VaultAI.',
      'VaultAI automatically separates DeepSeek thinking blocks into clean Reasoning blockquotes.',
      'Export to .md, .txt, .json, or extract every code block into a ZIP archive in one click.',
    ],
    whyVaultAi: [
      'Preserves DeepSeek reasoning blocks cleanly without polluting final code snippets.',
      'Keeps inline and display LaTeX delimiters intact for Obsidian and GitHub.',
      'Narrow host permissions — never asks for broad all-website access.',
    ],
  },
  {
    slug: 'move-chatgpt-context-to-claude',
    title: 'Move ChatGPT Context to Claude with CONTEXT.md Handoff — VaultAI',
    metaDescription:
      'Hit a rate limit or switching models? Compress any ChatGPT thread into a token-efficient CONTEXT.md handoff block for Claude or Gemini.',
    headline: 'Move ChatGPT Context to Claude Seamlessly (CONTEXT.md)',
    intro:
      'When you hit a usage cap or want Claude to review an architecture you started in ChatGPT, pasting a 50-turn transcript wastes context tokens. VaultAI compresses your thread into a structured CONTEXT.md handoff block.',
    steps: [
      'Capture the active thread from ChatGPT, Gemini, or DeepSeek in VaultAI.',
      'Open the Handoff tab inside the Side Panel.',
      'Click Copy Handoff or Save CONTEXT.md and paste directly into Claude to continue without re-explaining.',
    ],
    whyVaultAi: [
      'Extracts primary objective, follow-up constraints, latest state, and latest code artifacts automatically.',
      'Works across all 7 platforms: ChatGPT, Claude, Google Gemini, DeepSeek, Perplexity, Grok, and NotebookLM.',
      'Runs 100% locally in your browser with zero third-party AI inference cost.',
    ],
  },
];

export function getGuideBySlug(slug: string): SeoGuide | undefined {
  return SEO_GUIDES.find((g) => g.slug === slug);
}
