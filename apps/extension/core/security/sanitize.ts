import { z } from 'zod';
export { sanitizeArchiveFilename, sanitizeHttpUrl } from './url-filename';

const SelectorArraySchema = z.array(z.string().min(1).max(200)).max(10);

export const PlatformSelectorsSchema = z.object({
  turnContainer: SelectorArraySchema.optional(),
  userTurn: SelectorArraySchema.optional(),
  assistantTurn: SelectorArraySchema.optional(),
  messageBody: SelectorArraySchema.optional(),
  title: SelectorArraySchema.optional(),
  modelBadge: SelectorArraySchema.optional(),
});

export const RemoteSelectorResponseSchema = z.object({
  version: z.string().min(1).max(64),
  selectors: z.record(z.string(), PlatformSelectorsSchema),
});
