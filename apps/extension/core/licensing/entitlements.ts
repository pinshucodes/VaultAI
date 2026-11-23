import type { LicenseState } from '../schema/conversation';
import { isWithinOfflineGrace } from './dodo';

export interface VaultEntitlements {
  isPro: boolean;
  tier: LicenseState['tier'];
  maxActivePlatforms: number;
  maxFolders: number;
  maxUniqueTags: number;
  canExportStyledPdf: boolean;
  canUseSelectivePicker: boolean;
  canUseCodeExtractorZip: boolean;
  canUseContextHandoff: boolean;
  canRemoveWatermark: boolean;
}

export function getEntitlements(
  state: LicenseState,
  nowMs: number = Date.now(),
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
      canExportStyledPdf: true,
      canUseSelectivePicker: true,
      canUseCodeExtractorZip: true,
      canUseContextHandoff: true,
      canRemoveWatermark: true,
    };
  }

  return {
    isPro: false,
    tier: 'free',
    maxActivePlatforms: 2,
    maxFolders: 3,
    maxUniqueTags: 10,
    canExportStyledPdf: false,
    canUseSelectivePicker: false,
    canUseCodeExtractorZip: false,
    canUseContextHandoff: false,
    canRemoveWatermark: false,
  };
}
