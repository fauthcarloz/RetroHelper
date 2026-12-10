import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isAllowedExternalRaUrl,
  sanitizeExternalImageUrl,
} from '../dist-electron/electron/security/urlSafety.js';

test('isAllowedExternalRaUrl accepts only official HTTPS RetroAchievements hosts', () => {
  assert.equal(isAllowedExternalRaUrl('https://retroachievements.org/game/123'), true);
  assert.equal(isAllowedExternalRaUrl('https://www.retroachievements.org/user/Max'), true);
  assert.equal(isAllowedExternalRaUrl('https://docs.retroachievements.org/Emulator-Support-and-Issues/'), true);

  assert.equal(isAllowedExternalRaUrl('https://retroachievements.org.evil.com/phish'), false);
  assert.equal(isAllowedExternalRaUrl('http://retroachievements.org/game/1'), false);
  assert.equal(isAllowedExternalRaUrl('javascript:alert(1)'), false);
  assert.equal(isAllowedExternalRaUrl('file:///C:/Windows/win.ini'), false);
  assert.equal(isAllowedExternalRaUrl(''), false);
  assert.equal(isAllowedExternalRaUrl(null), false);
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
