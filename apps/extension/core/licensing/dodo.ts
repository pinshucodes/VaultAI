import { z } from 'zod';
import {
  LicenseStateSchema,
  generateUuidV7,
  type LicenseState,
} from '../schema/conversation';

const LICENSE_STORAGE_KEY = 'vaultai_license_state_v1';
const DEVICE_ID_STORAGE_KEY = 'vaultai_device_instance_id_v1';
const OFFLINE_GRACE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const WELCOME_REDIRECT_URL = encodeURIComponent('https://vaultai.itsstoic.online/welcome');

function extractProductIdFromCheckoutUrl(url: string): string | null {
  const match = url.match(/\/buy\/(pdt_[a-zA-Z0-9_]+)/);
  return match?.[1] ?? null;
}

const CHECKOUT_LIFETIME_URL =
  import.meta.env.VITE_DODO_CHECKOUT_LIFETIME ||
  `https://checkout.dodopayments.com/buy/pdt_0NtZEPZ6YLvLYryC0LZv8?quantity=1&redirect_url=${WELCOME_REDIRECT_URL}`;

export const DODO_CONFIG = {
  apiBase: (
    import.meta.env.VITE_DODO_API_BASE || 'https://live.dodopayments.com'
  ).replace(/\/+$/, ''),
  checkoutMonthly:
    import.meta.env.VITE_DODO_CHECKOUT_MONTHLY ||
    `https://checkout.dodopayments.com/buy/pdt_0NtZEPO2caKoPTI0BchLW?quantity=1&redirect_url=${WELCOME_REDIRECT_URL}`,
  checkoutAnnual:
    import.meta.env.VITE_DODO_CHECKOUT_ANNUAL ||
    `https://checkout.dodopayments.com/buy/pdt_0NtZEPCsaoJMozXd3O3to?quantity=1&redirect_url=${WELCOME_REDIRECT_URL}`,
  checkoutLifetime: CHECKOUT_LIFETIME_URL,
  lifetimeProductId:
    import.meta.env.VITE_DODO_LIFETIME_PRODUCT_ID ||
    extractProductIdFromCheckoutUrl(CHECKOUT_LIFETIME_URL),
} as const;

export const DodoActivateResponseSchema = z
  .object({
    id: z.string().min(1).nullish(),
    license_key_instance_id: z.string().min(1).nullish(),
    instance_id: z.string().min(1).nullish(),
    license_key_id: z.string().min(1).nullish(),
    product_id: z.string().min(1).nullish(),
    product: z
      .object({
        product_id: z.string().min(1).nullish(),
        name: z.string().nullish(),
      })
      .nullish(),
    metadata: z
      .object({
        tier: z.string().nullish(),
      })
      .nullish(),
  })
  .refine(
    (data) => Boolean(data.id || data.license_key_instance_id || data.instance_id),
    { message: 'Dodo license activation response missing instance ID.' },
  );

export const DodoValidateResponseSchema = z.object({
  valid: z.boolean(),
});

export const DodoDeactivateResponseSchema = z
  .object({
    success: z.boolean().nullish(),
    deactivated: z.boolean().nullish(),
    deleted: z.boolean().nullish(),
    status: z.string().nullish(),
    id: z.string().min(1).nullish(),
    message: z.string().nullish(),
    error: z.unknown().optional(),
  })
  .passthrough()
  .refine(
    (data) => {
      if (data.error !== undefined && data.error !== null) return false;
      if (
        data.success === false ||
        data.deactivated === false ||
        data.deleted === false
      ) {
        return false;
      }
      if (
        typeof data.message === 'string' &&
        /\b(?:fail(?:ed)?|error|reject(?:ed)?|invalid|not found)\b/i.test(
          data.message,
        )
      ) {
        return false;
      }
      if (Object.keys(data).length === 0) return true;
      return Boolean(
        data.success === true ||
          data.deactivated === true ||
          data.deleted === true ||
          data.id ||
          (typeof data.status === 'string' &&
            /^(?:deactivated|deleted|inactive|ok|success)$/i.test(data.status)) ||
          (typeof data.message === 'string' && data.message.trim().length > 0),
      );
    },
    {
      message: 'License server did not confirm deactivation.',
    },
  );

export function isDodoTestMode(): boolean {
  return Boolean(import.meta.env.DEV) && DODO_CONFIG.apiBase.includes('test.dodopayments.com');
}

function formatDodoActivationError(status: number, rawBody: string): string {
  let apiMessage = '';
  let apiCode = '';
  try {
    const parsed = JSON.parse(rawBody) as { message?: string; code?: string };
    apiMessage = parsed.message ?? '';
    apiCode = parsed.code ?? '';
  } catch {
    apiMessage = rawBody.trim();
  }

  if (status === 404 || apiCode === 'NOT_FOUND') {
    return 'License key not found. Verify you pasted the complete key from your Dodo Payments receipt email.';
  }
  if (
    status === 400 ||
    status === 403 ||
    status === 422 ||
    /limit|exceeded|activation/i.test(apiMessage)
  ) {
    if (/limit|exceeded|activation/i.test(apiMessage)) {
      return 'Activation limit reached (max 3 browsers per key). Deactivate an old browser in Settings first.';
    }
    return apiMessage || `License activation rejected (HTTP ${status}). Check that your key is active.`;
  }
  return apiMessage || `License server error (HTTP ${status}). Please retry in a moment.`;
}

function formatDodoDeactivationError(status: number, rawBody: string): string {
  let apiMessage = '';
  try {
    const parsed = JSON.parse(rawBody) as { message?: string };
    apiMessage = parsed.message ?? '';
  } catch {
    apiMessage = rawBody.trim();
  }
  return (
    apiMessage ||
    `Could not deactivate license on server (HTTP ${status}). Your device slot may still be active.`
  );
}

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
    throw new Error(formatDodoActivationError(response.status, errText));
  }

  let rawJson: unknown;
  try {
    rawJson = await response.json();
  } catch {
    throw new Error('License server returned an unreadable activation response.');
  }

  const parsed = DodoActivateResponseSchema.safeParse(rawJson);
  if (!parsed.success) {
    throw new Error('License server returned an invalid activation payload.');
  }

  const data = parsed.data;
  const now = Date.now();
  const resolvedProductId = data.product?.product_id ?? data.product_id ?? null;
  const resolvedProductName = data.product?.name ?? '';
  const tier: 'pro' | 'lifetime' =
    data.metadata?.tier === 'lifetime' ||
    (DODO_CONFIG.lifetimeProductId !== null &&
      resolvedProductId === DODO_CONFIG.lifetimeProductId) ||
    /lifetime/i.test(resolvedProductName)
      ? 'lifetime'
      : 'pro';

  const nextState: LicenseState = {
    tier,
    licenseKey,
    instanceId:
      data.id ?? data.license_key_instance_id ?? data.instance_id ?? null,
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
        ...(current.instanceId ? { license_key_instance_id: current.instanceId } : {}),
      }),
    });

    if (response.ok) {
      const rawJson: unknown = await response.json();
      const parsed = DodoValidateResponseSchema.safeParse(rawJson);
      if (!parsed.success) {
        // Malformed 200 OK payload: treat as transient without extending grace window
        if (isWithinOfflineGrace(current)) {
          return current;
        }
        await saveLicenseState(DEFAULT_LICENSE_STATE);
        return DEFAULT_LICENSE_STATE;
      }

      if (parsed.data.valid !== true) {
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

    // Client errors (400/401/403/404/422) indicate revoked/expired/invalid license — revoke immediately
    if (
      response.status >= 400 &&
      response.status < 500 &&
      response.status !== 429
    ) {
      await saveLicenseState(DEFAULT_LICENSE_STATE);
      return DEFAULT_LICENSE_STATE;
    }
  } catch {
    // Offline or malformed JSON: honor cached 7-day grace period without extending it
  }

  if (isWithinOfflineGrace(current)) {
    return current;
  }

  await saveLicenseState(DEFAULT_LICENSE_STATE);
  return DEFAULT_LICENSE_STATE;
}

export async function forceClearLocalLicenseState(): Promise<LicenseState> {
  await saveLicenseState(DEFAULT_LICENSE_STATE);
  return DEFAULT_LICENSE_STATE;
}

export async function deactivateLicenseKey(
  fetchImpl: typeof fetch = fetch,
): Promise<LicenseState> {
  const current = await getCachedLicenseState();
  if (!current.licenseKey) {
    return forceClearLocalLicenseState();
  }
  if (!current.instanceId) {
    throw new Error(
      'Missing browser instance ID for server deactivation. Use "Force clear local state anyway" if you want to reset this browser locally.',
    );
  }

  const response = await fetchImpl(`${DODO_CONFIG.apiBase}/licenses/deactivate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      license_key: current.licenseKey,
      license_key_instance_id: current.instanceId,
    }),
  });

  const rawText = await response.text().catch(() => '');
  if (!response.ok) {
    throw new Error(formatDodoDeactivationError(response.status, rawText));
  }

  if (rawText.trim().length > 0) {
    let rawJson: unknown;
    try {
      rawJson = JSON.parse(rawText);
    } catch {
      throw new Error('License server returned an invalid deactivation response.');
    }
    const parsed = DodoDeactivateResponseSchema.safeParse(rawJson);
    if (!parsed.success) {
      throw new Error(
        parsed.error.issues[0]?.message ??
          'License server did not confirm deactivation.',
      );
    }
  }

  return forceClearLocalLicenseState();
}
