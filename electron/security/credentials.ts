import { safeStorage } from 'electron';
import type { LocalDatabase } from '../db/database';

const KEY_USERNAME = 'ra_username';
const KEY_API_SECRET = 'ra_web_api_key_enc';

export interface StoredCredentials {
  username: string;
  webApiKey: string;
}

const USERNAME_PATTERN = /^[A-Za-z0-9_-]{2,40}$/;
const API_KEY_PATTERN = /^[A-Za-z0-9]{16,64}$/;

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
  webApiKey: string
): Promise<void> {
  db.setSetting(KEY_USERNAME, username);

  const canEncrypt = await safeStorage.isAsyncEncryptionAvailable();
  if (canEncrypt) {
    const encrypted = safeStorage.encryptString(webApiKey).toString('base64');
    db.setSetting(KEY_API_SECRET, `dpapi:${encrypted}`);
  } else {
    const fallback = Buffer.from(webApiKey, 'utf8').toString('base64');
    db.setSetting(KEY_API_SECRET, `b64:${fallback}`);
  }
}

export async function loadCredentials(db: LocalDatabase): Promise<StoredCredentials | null> {
  const username = db.getSetting(KEY_USERNAME);
  const storedSecret = db.getSetting(KEY_API_SECRET);

  if (!username || !storedSecret) {
    return null;
  }

  try {
    if (storedSecret.startsWith('dpapi:')) {
      const canDecrypt = await safeStorage.isAsyncEncryptionAvailable();
      if (!canDecrypt) {
        return null;
      }
      const buf = Buffer.from(storedSecret.slice('dpapi:'.length), 'base64');
      const decrypted = await safeStorage.decryptStringAsync(buf);
      if (decrypted.shouldReEncrypt) {
        try {
          const reEncrypted = safeStorage.encryptString(decrypted.result).toString('base64');
          db.setSetting(KEY_API_SECRET, `dpapi:${reEncrypted}`);
        } catch {
          // Non-fatal: still return the decrypted key for this session
        }
      }
      return { username, webApiKey: decrypted.result };
    }

    if (storedSecret.startsWith('b64:')) {
      const webApiKey = Buffer.from(storedSecret.slice('b64:'.length), 'base64').toString('utf8');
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
