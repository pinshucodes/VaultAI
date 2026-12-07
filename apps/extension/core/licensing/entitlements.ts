import type { LicenseState } from '../schema/conversation';
import { isWithinOfflineGrace } from './dodo';
import { DAILY_FREE_PDF_LIMIT } from './usage-quota';

export interface VaultEntitlements {
  isPro: boolean;
  tier: LicenseState['tier'];
  maxActivePlatforms: number;
  maxFolders: number;
  maxUniqueTags: number;
  maxPrompts: number;
  maxMcpSnapshotConversations: number;
  dailyPdfLimit: number;
  canUsePremiumPdfThemes: boolean;
  canExportStyledPdf: boolean;
  canExportDocx: boolean;
  canUseSelectivePicker: boolean;
  canUseCodeExtractorZip: boolean;
  canUseContextHandoff: boolean;
  canUseBulkExport: boolean;
  canUseDirectFolderSync: boolean;
  canPushToNotion: boolean;
  canUseByokAiTag: boolean;
  canUseCrossModelDiff: boolean;
  canRemoveWatermark: boolean;
}

export function getEntitlements(
  state: LicenseState,
  nowMs: number = Date.now(),
  remainingDailyPdfQuota: number = DAILY_FREE_PDF_LIMIT,
): VaultEntitlements {
  const isPro =
    (state.tier === 'pro' || state.tier === 'lifetime') &&
    isWithinOfflineGrace(state, nowMs);

  if (isPro) {
    return {
      isPro: true,
      tier: state.tier,
      maxActivePlatforms: Number.POSITIVE_INFINITY,
      maxFolders: Number.POSITIVE_INFINITY,
      maxUniqueTags: Number.POSITIVE_INFINITY,
      maxPrompts: Number.POSITIVE_INFINITY,
      maxMcpSnapshotConversations: Number.POSITIVE_INFINITY,
      dailyPdfLimit: Number.POSITIVE_INFINITY,
      canUsePremiumPdfThemes: true,
      canExportStyledPdf: true,
      canExportDocx: true,
      canUseSelectivePicker: true,
      canUseCodeExtractorZip: true,
      canUseContextHandoff: true,
      canUseBulkExport: true,
      canUseDirectFolderSync: true,
      canPushToNotion: true,
      canUseByokAiTag: true,
      canUseCrossModelDiff: true,
      canRemoveWatermark: true,
    };
  }

  return {
    isPro: false,
    tier: 'free',
    maxActivePlatforms: Number.POSITIVE_INFINITY,
    maxFolders: Number.POSITIVE_INFINITY,
    maxUniqueTags: Number.POSITIVE_INFINITY,
    maxPrompts: Number.POSITIVE_INFINITY,
    maxMcpSnapshotConversations: 3,
    dailyPdfLimit: DAILY_FREE_PDF_LIMIT,
    canUsePremiumPdfThemes: false,
    canExportStyledPdf: remainingDailyPdfQuota > 0,
    canExportDocx: false,
    canUseSelectivePicker: true,
    canUseCodeExtractorZip: false,
    canUseContextHandoff: false,
    canUseBulkExport: false,
    canUseDirectFolderSync: false,
    canPushToNotion: false,
    canUseByokAiTag: true,
    canUseCrossModelDiff: false,
    canRemoveWatermark: false,
  };
}
