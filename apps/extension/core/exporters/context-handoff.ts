import type { Conversation } from '../schema/conversation';
import { redactConversation, type RedactionOptions } from '../security/redactor';
import { sanitizeHttpUrl } from '../security/sanitize';
import { extractConversationArtifacts } from './code-extractor';
import { filterSelectedMessages } from './markdown';

export interface ContextHandoffOptions {
  selectedMessageIds?: string[];
  maxRecentCodeBlocks?: number;
  targetModelHint?: string;
  redactSecrets?: boolean;
  redactionOptions?: RedactionOptions;
}

export function generateContextHandoff(
  rawConversation: Conversation,
  options: ContextHandoffOptions = {},
): string {
  const {
    selectedMessageIds,
    maxRecentCodeBlocks = 3,
    targetModelHint = 'the next assistant',
    redactSecrets = false,
    redactionOptions,
  } = options;

  const conversation = redactSecrets
    ? redactConversation(rawConversation, redactionOptions).conversation
    : rawConversation;

  const messages = filterSelectedMessages(conversation, selectedMessageIds);
  const userTurns = messages.filter((m) => m.role === 'user');
  const assistantTurns = messages.filter((m) => m.role === 'assistant');

  const initialGoal =
    userTurns[0]?.contentMarkdown.trim().slice(0, 500) ??
    'Continue working on the topic below.';

  const userConstraints = userTurns
    .slice(1)
    .map((m, idx) => `${idx + 1}. ${m.contentMarkdown.replace(/\s+/g, ' ').trim().slice(0, 240)}`);

  const latestAssistantSummary =
    assistantTurns[assistantTurns.length - 1]?.contentMarkdown
      .replace(/```[\s\S]*?```/g, '[code block included below]')
      .trim()
      .slice(0, 900) ?? 'No assistant response captured yet.';

  const filteredConv: Conversation = { ...conversation, messages };
  const recentArtifacts = extractConversationArtifacts(filteredConv).slice(
    -maxRecentCodeBlocks,
  );

  const safeTitle = conversation.title.replace(/[\r\n]+/g, ' ').trim() || 'Untitled Session';
  const safeUrl = sanitizeHttpUrl(conversation.url);

  const lines: string[] = [
    `# CONTEXT.md — ${safeTitle}`,
    '',
    '## Session Metadata',
    `- **Origin Platform:** ${conversation.platform.toUpperCase()}${conversation.model ? ` (${conversation.model})` : ''}`,
    `- **Captured Turns:** ${messages.length} (${userTurns.length} user / ${assistantTurns.length} assistant)`,
    `- **Source Thread:** ${safeUrl}`,
    ...(conversation.tags.length > 0
      ? [`- **Tags:** ${conversation.tags.map((t) => `#${t}`).join(', ')}`]
      : []),
    '',
    '## Primary Objective',
    initialGoal,
    '',
  ];

  if (userConstraints.length > 0) {
    lines.push('## Follow-Up Constraints & Decisions', ...userConstraints, '');
  }

  lines.push('## Latest State & Decisions', latestAssistantSummary, '');

  if (recentArtifacts.length > 0) {
    lines.push('## Latest Code / Artifacts');
    for (const art of recentArtifacts) {
      const match = art.code.match(/`{3,}/g);
      const maxBackticks = match ? Math.max(...match.map((m) => m.length)) : 2;
      const fence = '`'.repeat(Math.max(3, maxBackticks + 1));
      lines.push(
        `### ${art.filename} (${art.language})`,
        `${fence}${art.language}`,
        art.code,
        fence,
        '',
      );
    }
  }

  lines.push(
    '## Continuation Instruction',
    `You are ${targetModelHint} picking up this session seamlessly. Do not repeat solved steps—confirm your understanding briefly and continue directly from the latest state above.`,
    '',
  );

  return lines.join('\n');
}
