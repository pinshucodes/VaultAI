export type PdfTheme = 'minimal' | 'academic' | 'dark-dev';
export type PdfPageSize = 'A4' | 'Letter';

export interface PdfPrintJob {
  conversationId: string;
  selectedMessageIds: string[];
  theme: PdfTheme;
  pageSize: PdfPageSize;
  includeToc: boolean;
  pageBreakPerPrompt: boolean;
  includeWatermark: boolean;
  redactSecrets?: boolean;
  createdAt: string;
}

const PRINT_JOB_KEY = 'vaultai_active_print_job';

export async function savePrintJob(job: PdfPrintJob): Promise<void> {
  await chrome.storage.local.set({ [PRINT_JOB_KEY]: job });
}

export async function loadPrintJob(): Promise<PdfPrintJob | null> {
  const result = await chrome.storage.local.get(PRINT_JOB_KEY);
  const job = result[PRINT_JOB_KEY] as PdfPrintJob | undefined;
  return job ?? null;
}

export async function openPdfPrintTab(job: PdfPrintJob): Promise<void> {
  await savePrintJob(job);
  const printUrl = chrome.runtime.getURL('/print.html');
  await chrome.tabs.create({ url: printUrl });
}
