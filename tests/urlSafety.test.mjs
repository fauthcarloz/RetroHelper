import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isAllowedExternalRaUrl,
  isAllowedOfficialNewsUrl,
  sanitizeExternalImageUrl,
} from '../dist-electron/electron/security/urlSafety.js';

test('isAllowedExternalRaUrl accepts official HTTPS RetroAchievements root and subdomains only', () => {
  assert.equal(isAllowedExternalRaUrl('https://retroachievements.org/game/123'), true);
  assert.equal(isAllowedExternalRaUrl('https://www.retroachievements.org/user/Max'), true);
  assert.equal(isAllowedExternalRaUrl('https://docs.retroachievements.org/Emulator-Support-and-Issues/'), true);
  assert.equal(isAllowedExternalRaUrl('https://news.retroachievements.org/post/1'), true);

  assert.equal(isAllowedExternalRaUrl('https://retroachievements.org.evil.com/phish'), false);
  assert.equal(isAllowedExternalRaUrl('https://evilretroachievements.org/phish'), false);
  assert.equal(isAllowedExternalRaUrl('https://user:pass@retroachievements.org/game/1'), false);
  assert.equal(isAllowedExternalRaUrl('http://retroachievements.org/game/1'), false);
  assert.equal(isAllowedExternalRaUrl('javascript:alert(1)'), false);
  assert.equal(isAllowedExternalRaUrl('file:///C:/Windows/win.ini'), false);
  assert.equal(isAllowedExternalRaUrl(''), false);
  assert.equal(isAllowedExternalRaUrl(null), false);
});

test('isAllowedOfficialNewsUrl accepts clean HTTPS links for official RSS posts and rejects unsafe schemes', () => {
  assert.equal(isAllowedOfficialNewsUrl('https://github.com/RetroAchievements/RALibretro/releases'), true);
  assert.equal(isAllowedOfficialNewsUrl('https://www.youtube.com/watch?v=12345'), true);
  assert.equal(isAllowedOfficialNewsUrl('http://github.com/RetroAchievements'), false);
  assert.equal(isAllowedOfficialNewsUrl('https://token@evil.example.com/path'), false);
  assert.equal(isAllowedOfficialNewsUrl('javascript:alert(1)'), false);
  assert.equal(isAllowedOfficialNewsUrl('file:///C:/Windows/system32/cmd.exe'), false);
});

test('sanitizeExternalImageUrl promotes RA HTTP URLs, strips CSS-breaking chars, and blocks unsafe schemes', () => {
  assert.equal(
    sanitizeExternalImageUrl('http://media.retroachievements.org/Images/1.png'),
    'https://media.retroachievements.org/Images/1.png'
  );
  assert.equal(
    sanitizeExternalImageUrl('/Images/000505.png'),
    'https://retroachievements.org/Images/000505.png'
  );
  assert.equal(
    sanitizeExternalImageUrl('//media.retroachievements.org/Badge/123.png'),
    'https://media.retroachievements.org/Badge/123.png'
  );
  assert.equal(
    sanitizeExternalImageUrl('https://media.retroachievements.org/Images/1.png")'),
    'https://media.retroachievements.org/Images/1.png'
  );
  assert.equal(sanitizeExternalImageUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeExternalImageUrl('file:///C:/secret.png'), '');
});
