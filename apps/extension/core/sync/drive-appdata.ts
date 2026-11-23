import {
  decryptVaultBackup,
  encryptVaultBackup,
  type VaultBackupPayload,
} from '../crypto/encrypted-backup';
import type { Conversation, Folder } from '../schema/conversation';

const BACKUP_FILENAME = 'vaultai-encrypted-vault-v1.json';

async function findExistingBackupFileId(
  accessToken: string,
  fetchImpl: typeof fetch,
): Promise<string | null> {
  const query = encodeURIComponent(`name='${BACKUP_FILENAME}' and trashed=false`);
  const url = `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${query}&fields=files(id,modifiedTime)`;
  const res = await fetchImpl(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) throw new Error(`Drive lookup failed (HTTP ${res.status}).`);
  const data = (await res.json()) as { files?: Array<{ id: string }> };
  return data.files?.[0]?.id ?? null;
}

/**
 * Encrypts the local vault client-side with AES-256-GCM and uploads only the
 * ciphertext envelope to the user's hidden Google Drive appDataFolder.
 */
export async function uploadEncryptedVaultToDrive(
  payload: { conversations: Conversation[]; folders: Folder[] },
  passphrase: string,
  accessToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ fileId: string; uploadedAt: string }> {
  const envelope = await encryptVaultBackup(payload, passphrase);
  const existingId = await findExistingBackupFileId(accessToken, fetchImpl);

  const boundary = `vaultai_sync_${Math.random().toString(36).slice(2, 10)}`;
  const metadata = existingId
    ? { name: BACKUP_FILENAME }
    : { name: BACKUP_FILENAME, parents: ['appDataFolder'] };

  const multipartBody = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(metadata),
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(envelope),
    `--${boundary}--`,
  ].join('\r\n');

  const uploadUrl = existingId
    ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existingId)}?uploadType=multipart`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart';

  const res = await fetchImpl(uploadUrl, {
    method: existingId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body: multipartBody,
  });

  if (!res.ok) throw new Error(`Drive encrypted upload failed (HTTP ${res.status}).`);
  const created = (await res.json()) as { id: string };
  return { fileId: created.id, uploadedAt: envelope.createdAt };
}

export async function downloadEncryptedVaultFromDrive(
  passphrase: string,
  accessToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<VaultBackupPayload | null> {
  const fileId = await findExistingBackupFileId(accessToken, fetchImpl);
  if (!fileId) return null;

  const res = await fetchImpl(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  );
  if (!res.ok) throw new Error(`Drive download failed (HTTP ${res.status}).`);

  const envelope: unknown = await res.json();
  return decryptVaultBackup(envelope, passphrase);
}
