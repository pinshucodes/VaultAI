import { z } from 'zod';
import { generateUuidV7 } from '../schema/conversation';

export const PdfThemeSchema = z.enum(['minimal', 'academic', 'dark-dev']);
export type PdfTheme = z.infer<typeof PdfThemeSchema>;

export const PdfPageSizeSchema = z.enum(['A4', 'Letter']);
export type PdfPageSize = z.infer<typeof PdfPageSizeSchema>;

export const PdfPrintJobSchema = z.object({
  conversationId: z.string().min(1),
  selectedMessageIds: z.array(z.string()),
  theme: PdfThemeSchema,
  pageSize: PdfPageSizeSchema,
  includeToc: z.boolean(),
  pageBreakPerPrompt: z.boolean(),
  includeWatermark: z.boolean(),
  redactSecrets: z.boolean().optional(),
  createdAt: z.string().min(1),
});

export type PdfPrintJob = z.infer<typeof PdfPrintJobSchema>;

const PRINT_JOB_KEY = 'vaultai_active_print_job';
const PRINT_JOB_PREFIX = 'vaultai_print_job_';
const PRINT_JOB_INDEX_KEY = 'vaultai_print_job_index';
const MAX_STORED_PRINT_JOBS = 10;
const PRINT_JOB_TTL_MS = 24 * 60 * 60 * 1000;

interface PrintJobIndexEntry {
  id: string;
  createdAtMs: number;
}

const PrintJobIndexSchema = z.array(
  z.object({
    id: z.string().min(1),
    createdAtMs: z.number().finite(),
  }),
);

function jobStorageKey(jobId: string): string {
  return `${PRINT_JOB_PREFIX}${jobId}`;
}

export async function savePrintJob(job: PdfPrintJob, jobId?: string): Promise<string | null> {
  const validated = PdfPrintJobSchema.parse(job);

  if (!jobId) {
    await chrome.storage.local.set({ [PRINT_JOB_KEY]: validated });
    return null;
  }

  const now = Date.now();
  let existingIndex: PrintJobIndexEntry[] = [];
  try {
    const idxRes = await chrome.storage.local.get(PRINT_JOB_INDEX_KEY);
    const parsedIdx = PrintJobIndexSchema.safeParse(idxRes[PRINT_JOB_INDEX_KEY]);
    if (parsedIdx.success) {
      existingIndex = parsedIdx.data;
    }
  } catch {
    existingIndex = [];
  }

  const freshEntries: PrintJobIndexEntry[] = [];
  const staleKeys: string[] = [];

  for (const entry of existingIndex) {
    if (entry.id === jobId) continue;
    if (now - entry.createdAtMs > PRINT_JOB_TTL_MS) {
      staleKeys.push(jobStorageKey(entry.id));
    } else {
      freshEntries.push(entry);
    }
  }

  freshEntries.push({ id: jobId, createdAtMs: now });
  while (freshEntries.length > MAX_STORED_PRINT_JOBS) {
    const oldest = freshEntries.shift();
    if (oldest) {
      staleKeys.push(jobStorageKey(oldest.id));
    }
  }

  await chrome.storage.local.set({
    [jobStorageKey(jobId)]: validated,
    [PRINT_JOB_INDEX_KEY]: freshEntries,
  });

  if (staleKeys.length > 0 && typeof chrome.storage.local.remove === 'function') {
    await chrome.storage.local.remove(staleKeys).catch(() => {});
  }

  return jobId;
}

export async function loadPrintJob(jobId?: string): Promise<PdfPrintJob | null> {
  try {
    const key = jobId ? jobStorageKey(jobId) : PRINT_JOB_KEY;
    const result = await chrome.storage.local.get(key);
    const parsed = PdfPrintJobSchema.safeParse(result[key]);
    if (parsed.success) {
      return parsed.data;
    }
    return null;
  } catch {
    return null;
  }
}

export async function openPdfPrintTab(job: PdfPrintJob): Promise<string> {
  const jobId = generateUuidV7();
  await savePrintJob(job, jobId);
  const baseUrl = chrome.runtime.getURL('/print.html');
  const printUrl = `${baseUrl}?jobId=${encodeURIComponent(jobId)}`;
  await chrome.tabs.create({ url: printUrl });
  return jobId;
}
