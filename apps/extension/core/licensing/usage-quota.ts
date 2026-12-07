export const DAILY_FREE_PDF_LIMIT = 2;
export const DAILY_PDF_QUOTA_KEY = 'vaultai_daily_pdf_quota_v1';

export interface DailyPdfUsage {
  date: string;
  count: number;
  remaining: number;
  limit: number;
}

export function getUtcDateKey(nowMs: number = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

export async function getDailyPdfUsage(
  nowMs: number = Date.now(),
): Promise<DailyPdfUsage> {
  const today = getUtcDateKey(nowMs);
  try {
    const stored = await chrome.storage.local.get(DAILY_PDF_QUOTA_KEY);
    const record = stored[DAILY_PDF_QUOTA_KEY] as
      | { date?: unknown; count?: unknown }
      | undefined;

    if (
      record &&
      record.date === today &&
      typeof record.count === 'number' &&
      Number.isFinite(record.count) &&
      record.count >= 0
    ) {
      const count = Math.floor(record.count);
      return {
        date: today,
        count,
        remaining: Math.max(0, DAILY_FREE_PDF_LIMIT - count),
        limit: DAILY_FREE_PDF_LIMIT,
      };
    }
  } catch {
    // Fallback to full daily allowance when storage is unavailable
  }

  return {
    date: today,
    count: 0,
    remaining: DAILY_FREE_PDF_LIMIT,
    limit: DAILY_FREE_PDF_LIMIT,
  };
}

export async function getRemainingDailyPdfQuota(
  nowMs: number = Date.now(),
): Promise<number> {
  const usage = await getDailyPdfUsage(nowMs);
  return usage.remaining;
}

export async function consumeDailyPdfQuota(
  nowMs: number = Date.now(),
): Promise<DailyPdfUsage & { allowed: boolean }> {
  const current = await getDailyPdfUsage(nowMs);
  if (current.count >= DAILY_FREE_PDF_LIMIT) {
    return {
      ...current,
      allowed: false,
      remaining: 0,
    };
  }

  const nextCount = current.count + 1;
  await chrome.storage.local.set({
    [DAILY_PDF_QUOTA_KEY]: {
      date: current.date,
      count: nextCount,
    },
  });

  return {
    date: current.date,
    count: nextCount,
    remaining: Math.max(0, DAILY_FREE_PDF_LIMIT - nextCount),
    limit: DAILY_FREE_PDF_LIMIT,
    allowed: true,
  };
}
