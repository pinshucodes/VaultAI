import { z } from 'zod';
import {
  ConversationSchema,
  FolderSchema,
  type Conversation,
  type Folder,
} from '../schema/conversation';

const PBKDF2_ITERATIONS = 210_000;

export const EncryptedVaultEnvelopeSchema = z.object({
  format: z.literal('vaultai-encrypted-backup-v1'),
  kdf: z.literal('PBKDF2-SHA256'),
  iterations: z.number().int().min(100_000).max(2_000_000),
  cipher: z.literal('AES-256-GCM'),
  saltBase64: z.string().min(16),
  ivBase64: z.string().min(12),
  ciphertextBase64: z.string().min(16),
  createdAt: z.string().datetime(),
});

export type EncryptedVaultEnvelope = z.infer<typeof EncryptedVaultEnvelopeSchema>;

const VaultPayloadSchema = z.object({
  conversations: z.array(ConversationSchema),
  folders: z.array(FolderSchema),
});

export type VaultBackupPayload = z.infer<typeof VaultPayloadSchema>;

function toBase64(bytes: Uint8Array): string {
  const CHUNK_SIZE = 0x8000;
  const chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += CHUNK_SIZE) {
    chunks.push(
      String.fromCharCode.apply(
        null,
        bytes.subarray(i, i + CHUNK_SIZE) as unknown as number[],
      ),
    );
  }
  return btoa(chunks.join(''));
}

function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function deriveAesKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number,
): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

/**
 * Encrypts the user's entire local vault client-side using PBKDF2-SHA256 (210k
 * iterations) + AES-256-GCM before local download or future Drive AppData sync.
 */
export async function encryptVaultBackup(
  payload: { conversations: Conversation[]; folders: Folder[] },
  passphrase: string,
): Promise<EncryptedVaultEnvelope> {
  if (passphrase.length < 8) {
    throw new Error('Passphrase must be at least 8 characters long.');
  }

  const validated = VaultPayloadSchema.parse(payload);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(passphrase, salt, PBKDF2_ITERATIONS);

  const plaintext = new TextEncoder().encode(JSON.stringify(validated));
  const cipherBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    plaintext,
  );

  return EncryptedVaultEnvelopeSchema.parse({
    format: 'vaultai-encrypted-backup-v1',
    kdf: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    cipher: 'AES-256-GCM',
    saltBase64: toBase64(salt),
    ivBase64: toBase64(iv),
    ciphertextBase64: toBase64(new Uint8Array(cipherBuffer)),
    createdAt: new Date().toISOString(),
  });
}

export async function decryptVaultBackup(
  rawEnvelope: unknown,
  passphrase: string,
): Promise<VaultBackupPayload> {
  const envelope = EncryptedVaultEnvelopeSchema.parse(rawEnvelope);
  const salt = fromBase64(envelope.saltBase64);
  const iv = fromBase64(envelope.ivBase64);
  const ciphertext = fromBase64(envelope.ciphertextBase64);

  const key = await deriveAesKey(passphrase, salt, envelope.iterations);
  let decryptedBuffer: ArrayBuffer;
  try {
    decryptedBuffer = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      ciphertext as BufferSource,
    );
  } catch {
    throw new Error('Decryption failed. Incorrect passphrase or corrupted backup file.');
  }

  const decoded = new TextDecoder().decode(decryptedBuffer);
  return VaultPayloadSchema.parse(JSON.parse(decoded));
}
