import { safeStorage } from 'electron';
import type { LocalDatabase } from '../db/database';

const KEY_USERNAME = 'ra_username';
const KEY_API_SECRET = 'ra_web_api_key_enc';

export interface StoredCredentials {
  username: string;
  webApiKey: string;
}

export interface SafeStorageProvider {
  isAsyncEncryptionAvailable: () => Promise<boolean>;
  encryptString: (plainText: string) => Buffer;
  decryptStringAsync: (
    encrypted: Buffer
  ) => Promise<{ result: string; shouldReEncrypt: boolean }>;
}

const USERNAME_PATTERN = /^[A-Za-z0-9_-]{2,40}$/;
const API_KEY_PATTERN = /^[A-Za-z0-9]{16,64}$/;

export const DPAPI_UNAVAILABLE_MESSAGE =
  'Criptografia segura do Windows (DPAPI) indisponível neste ambiente. Por segurança, a Web API Key não foi salva sem criptografia.';

export class DpapiUnavailableError extends Error {
  constructor(message = DPAPI_UNAVAILABLE_MESSAGE) {
    super(message);
    this.name = 'DpapiUnavailableError';
  }
}

export function validateCredentialsInput(
  usernameRaw: string,
  apiKeyRaw: string
): { valid: true; username: string; webApiKey: string } | { valid: false; error: string } {
  const username = usernameRaw.trim();
  const webApiKey = apiKeyRaw.trim();

  if (!USERNAME_PATTERN.test(username)) {
    return {
      valid: false,
      error:
        'Informe um usuário válido do RetroAchievements (2 a 40 caracteres, letras, números, _ ou -).',
    };
  }

  if (!API_KEY_PATTERN.test(webApiKey)) {
    return {
      valid: false,
      error:
        'A Web API Key deve conter entre 16 e 64 caracteres alfanuméricos (copie em Settings no site do RA).',
    };
  }

  return { valid: true, username, webApiKey };
}

export async function saveCredentials(
  db: LocalDatabase,
  username: string,
  webApiKey: string,
  storage: SafeStorageProvider = safeStorage
): Promise<void> {
  const canEncrypt = await storage.isAsyncEncryptionAvailable();
  if (!canEncrypt) {
    throw new DpapiUnavailableError();
  }

  const encrypted = storage.encryptString(webApiKey).toString('base64');
  db.setSetting(KEY_USERNAME, username);
  db.setSetting(KEY_API_SECRET, `dpapi:${encrypted}`);
}

export async function loadCredentials(
  db: LocalDatabase,
  storage: SafeStorageProvider = safeStorage
): Promise<StoredCredentials | null> {
  const username = db.getSetting(KEY_USERNAME);
  const storedSecret = db.getSetting(KEY_API_SECRET);

  if (!username || !storedSecret) {
    return null;
  }

  try {
    const canEncrypt = await storage.isAsyncEncryptionAvailable();
    if (!canEncrypt) {
      if (storedSecret.startsWith('b64:')) {
        db.deleteSetting(KEY_API_SECRET);
      }
      return null;
    }

    if (storedSecret.startsWith('dpapi:')) {
      const buf = Buffer.from(storedSecret.slice('dpapi:'.length), 'base64');
      const decrypted = await storage.decryptStringAsync(buf);
      if (decrypted.shouldReEncrypt) {
        try {
          const reEncrypted = storage.encryptString(decrypted.result).toString('base64');
          db.setSetting(KEY_API_SECRET, `dpapi:${reEncrypted}`);
        } catch {
          // Non-fatal: still return the decrypted key for this session
        }
      }
      return { username, webApiKey: decrypted.result };
    }

    // One-time upgrade of legacy b64: secrets to mandatory DPAPI
    if (storedSecret.startsWith('b64:')) {
      const webApiKey = Buffer.from(storedSecret.slice('b64:'.length), 'base64').toString('utf8');
      if (!API_KEY_PATTERN.test(webApiKey)) {
        db.deleteSetting(KEY_API_SECRET);
        return null;
      }
      const upgraded = storage.encryptString(webApiKey).toString('base64');
      db.setSetting(KEY_API_SECRET, `dpapi:${upgraded}`);
      return { username, webApiKey };
    }

    return null;
  } catch {
    return null;
  }
}

export function clearCredentials(db: LocalDatabase): void {
  db.deleteSetting(KEY_USERNAME);
  db.deleteSetting(KEY_API_SECRET);
}
