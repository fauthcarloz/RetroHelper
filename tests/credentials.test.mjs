import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { LocalDatabase } from '../dist-electron/electron/db/database.js';
import {
  DpapiUnavailableError,
  clearCredentials,
  loadCredentials,
  saveCredentials,
  validateCredentialsInput,
} from '../dist-electron/electron/security/credentials.js';

function createTempDb(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'retrohelper-cred-test-'));
  const dbPath = path.join(dir, 'cred.sqlite');
  const db = new LocalDatabase(dbPath);
  t.after(() => {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return db;
}

function makeMockSafeStorage({ available = true, shouldReEncrypt = false } = {}) {
  return {
    isAsyncEncryptionAvailable: async () => available,
    encryptString: (plain) => Buffer.from(`enc:${plain}`, 'utf8'),
    decryptStringAsync: async (buf) => {
      const str = buf.toString('utf8');
      if (!str.startsWith('enc:')) {
        throw new Error('Invalid ciphertext');
      }
      return {
        result: str.slice(4),
        shouldReEncrypt,
      };
    },
  };
}

test('validateCredentialsInput validates username and API key boundaries', () => {
  assert.equal(validateCredentialsInput('a', '1234567890123456').valid, false);
  assert.equal(validateCredentialsInput('valid_user', 'shortkey').valid, false);
  const ok = validateCredentialsInput('  carlosmand  ', '  AbCdEf1234567890XyZ  ');
  assert.equal(ok.valid, true);
  if (ok.valid) {
    assert.equal(ok.username, 'carlosmand');
    assert.equal(ok.webApiKey, 'AbCdEf1234567890XyZ');
  }
});

test('saveCredentials rejects saving when DPAPI is unavailable without writing b64 fallback', async (t) => {
  const db = createTempDb(t);
  const unavailableStorage = makeMockSafeStorage({ available: false });

  await assert.rejects(
    () => saveCredentials(db, 'carlosmand', 'AbCdEf1234567890XyZ', unavailableStorage),
    DpapiUnavailableError
  );
  assert.equal(db.getSetting('ra_username'), null);
  assert.equal(db.getSetting('ra_web_api_key_enc'), null);
});

test('saveCredentials and loadCredentials round-trip via dpapi and upgrade legacy b64 secrets', async (t) => {
  const db = createTempDb(t);
  const storage = makeMockSafeStorage({ available: true });

  await saveCredentials(db, 'carlosmand', 'AbCdEf1234567890XyZ', storage);
  assert.match(db.getSetting('ra_web_api_key_enc') ?? '', /^dpapi:/);

  const loaded = await loadCredentials(db, storage);
  assert.deepEqual(loaded, {
    username: 'carlosmand',
    webApiKey: 'AbCdEf1234567890XyZ',
  });

  // Simulate legacy b64 secret and verify automatic upgrade to dpapi:
  const legacyB64 = Buffer.from('LegacyKey1234567890', 'utf8').toString('base64');
  db.setSetting('ra_web_api_key_enc', `b64:${legacyB64}`);
  const upgraded = await loadCredentials(db, storage);
  assert.equal(upgraded?.webApiKey, 'LegacyKey1234567890');
  assert.match(db.getSetting('ra_web_api_key_enc') ?? '', /^dpapi:/);

  // If DPAPI becomes unavailable while a legacy b64 exists, delete b64 and fail closed
  db.setSetting('ra_web_api_key_enc', `b64:${legacyB64}`);
  const unavailableStorage = makeMockSafeStorage({ available: false });
  const denied = await loadCredentials(db, unavailableStorage);
  assert.equal(denied, null);
  assert.equal(db.getSetting('ra_web_api_key_enc'), null);

  clearCredentials(db);
  assert.equal(db.getSetting('ra_username'), null);
});
