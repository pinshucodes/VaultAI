import {
  LicenseStateSchema,
  generateUuidV7,
  type LicenseState,
} from '../schema/conversation';

const LICENSE_STORAGE_KEY = 'vaultai_license_state_v1';
const DEVICE_ID_STORAGE_KEY = 'vaultai_device_instance_id_v1';
const OFFLINE_GRACE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export const DODO_CONFIG = {
  apiBase:
    import.meta.env.VITE_DODO_API_BASE || 'https://test.dodopayments.com',
  checkoutMonthly:
    import.meta.env.VITE_DODO_CHECKOUT_MONTHLY ||
    'https://test.checkout.dodopayments.com/buy/pdt_0NtRKIZLEKE7jfPfvf68X?quantity=1',
  checkoutAnnual:
    import.meta.env.VITE_DODO_CHECKOUT_ANNUAL ||
    'https://test.checkout.dodopayments.com/buy/pdt_0NtRJacvk2h95WZSBwfA2?quantity=1',
  checkoutLifetime:
    import.meta.env.VITE_DODO_CHECKOUT_LIFETIME ||
    'https://test.checkout.dodopayments.com/buy/pdt_0NtRIkadCwei859m8PC0X?quantity=1',
} as const;

export const DEFAULT_LICENSE_STATE: LicenseState = {
  tier: 'free',
  licenseKey: null,
  instanceId: null,
  lastValidatedAt: null,
  graceExpiresAt: null,
};

export async function getOrCreateDeviceName(): Promise<string> {
  try {
    const res = await chrome.storage.local.get(DEVICE_ID_STORAGE_KEY);
    const existing = res[DEVICE_ID_STORAGE_KEY] as string | undefined;
    if (existing) return existing;
    const generated = `vaultai-browser-${generateUuidV7().slice(0, 8)}`;
    await chrome.storage.local.set({ [DEVICE_ID_STORAGE_KEY]: generated });
    return generated;
  } catch {
    return 'vaultai-browser-default';
  }
}

export async function getCachedLicenseState(): Promise<LicenseState> {
  try {
    const res = await chrome.storage.local.get(LICENSE_STORAGE_KEY);
    const parsed = LicenseStateSchema.safeParse(res[LICENSE_STORAGE_KEY]);
    return parsed.success ? parsed.data : DEFAULT_LICENSE_STATE;
  } catch {
    return DEFAULT_LICENSE_STATE;
  }
}

export async function saveLicenseState(state: LicenseState): Promise<void> {
  const validated = LicenseStateSchema.parse(state);
  await chrome.storage.local.set({ [LICENSE_STORAGE_KEY]: validated });
}

export function isWithinOfflineGrace(
  state: LicenseState,
  nowMs: number = Date.now(),
): boolean {
  if (state.tier === 'free' || !state.graceExpiresAt) return false;
  return Date.parse(state.graceExpiresAt) > nowMs;
}

export async function activateLicenseKey(
  rawKey: string,
  fetchImpl: typeof fetch = fetch,
): Promise<LicenseState> {
  const licenseKey = rawKey.trim();
  if (!licenseKey) {
    throw new Error('Please enter a valid Dodo Payments license key.');
  }

  const deviceName = await getOrCreateDeviceName();
  const response = await fetchImpl(`${DODO_CONFIG.apiBase}/licenses/activate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      license_key: licenseKey,
      name: deviceName,
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(
      errText || `License activation failed (HTTP ${response.status}). Check key or 3-device limit.`,
    );
  }

  const data = (await response.json()) as {
    id?: string;
    instance_id?: string;
    product_id?: string;
    metadata?: { tier?: 'pro' | 'lifetime' };
  };

  const now = Date.now();
  const tier: 'pro' | 'lifetime' =
    data.metadata?.tier === 'lifetime' ? 'lifetime' : 'pro';

  const nextState: LicenseState = {
    tier,
    licenseKey,
    instanceId: data.instance_id ?? data.id ?? deviceName,
    lastValidatedAt: new Date(now).toISOString(),
    graceExpiresAt: new Date(now + OFFLINE_GRACE_MS).toISOString(),
  };

  await saveLicenseState(nextState);
  return nextState;
}

export async function validateCachedLicense(
  fetchImpl: typeof fetch = fetch,
): Promise<LicenseState> {
  const current = await getCachedLicenseState();
  if (current.tier === 'free' || !current.licenseKey) {
    return DEFAULT_LICENSE_STATE;
  }

  try {
    const response = await fetchImpl(`${DODO_CONFIG.apiBase}/licenses/validate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        license_key: current.licenseKey,
        license_key_instance_id: current.instanceId,
      }),
    });

    if (response.ok) {
      const data = (await response.json()) as { valid?: boolean };
      if (data.valid === false) {
        await saveLicenseState(DEFAULT_LICENSE_STATE);
        return DEFAULT_LICENSE_STATE;
      }

      const now = Date.now();
      const refreshed: LicenseState = {
        ...current,
        lastValidatedAt: new Date(now).toISOString(),
        graceExpiresAt: new Date(now + OFFLINE_GRACE_MS).toISOString(),
      };
      await saveLicenseState(refreshed);
      return refreshed;
    }
  } catch {
    // Offline: honor cached 7-day grace period
  }

  if (isWithinOfflineGrace(current)) {
    return current;
  }

  await saveLicenseState(DEFAULT_LICENSE_STATE);
  return DEFAULT_LICENSE_STATE;
}

export async function deactivateLicenseKey(
  fetchImpl: typeof fetch = fetch,
): Promise<LicenseState> {
  const current = await getCachedLicenseState();
  if (current.licenseKey && current.instanceId) {
    await fetchImpl(`${DODO_CONFIG.apiBase}/licenses/deactivate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        license_key: current.licenseKey,
        license_key_instance_id: current.instanceId,
      }),
    }).catch(() => {
      // Clear local state even if offline
    });
  }

  await saveLicenseState(DEFAULT_LICENSE_STATE);
  return DEFAULT_LICENSE_STATE;
}
