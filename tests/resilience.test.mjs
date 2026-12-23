import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EmulatorWatcher,
  detectWindowsExclusiveFullscreen,
  ensureWinProbeExe,
  extractEmulatorGameTitle,
  isExclusiveFullscreenNotificationState,
  matchKnownEmulator,
  parseTasklistCsv,
} from '../dist-electron/electron/services/emulatorWatcher.js';
import {
  classifyApiError,
  computeBackoffDelayMs,
} from '../dist-electron/electron/services/raService.js';

test('parseTasklistCsv extracts Windows process names and ignores malformed lines', () => {
  const sample = [
    '"System Idle Process","0","Services","0","8 K"',
    '"retroarch.exe","14200","Console","1","250,120 K"',
    '"pcsx2-qt.exe","8812","Console","1","410,000 K"',
    'INFO: No tasks are running which match the specified criteria.',
  ].join('\r\n');

  assert.deepEqual(parseTasklistCsv(sample), [
    'System Idle Process',
    'retroarch.exe',
    'pcsx2-qt.exe',
  ]);
  assert.deepEqual(parseTasklistCsv(''), []);
});

test('matchKnownEmulator identifies known emulators and returns null for unrelated apps', () => {
  assert.deepEqual(matchKnownEmulator(['explorer.exe', 'pcsx2-qt.exe']), {
    processName: 'pcsx2-qt.exe',
    displayName: 'PCSX2',
  });
  assert.deepEqual(matchKnownEmulator(['PPSSPPWindows64.exe']), {
    processName: 'PPSSPPWindows64.exe',
    displayName: 'PPSSPP',
  });
  assert.deepEqual(matchKnownEmulator(['ares.exe']), {
    processName: 'ares.exe',
    displayName: 'Ares',
  });
  assert.equal(
    matchKnownEmulator(['XKWHardwareServices.exe', 'explorer.exe', 'chrome.exe', 'code.exe']),
    null
  );
});

test('extractEmulatorGameTitle parses emulator window titles and ignores idle emulator headers', () => {
  assert.equal(
    extractEmulatorGameTitle('God of War (USA) | PCSX2 v2.0.0', 'PCSX2'),
    'God of War (USA)'
  );
  assert.equal(
    extractEmulatorGameTitle('RetroArch Beetle PSX HW 1.32.0 - Castlevania - Symphony of the Night', 'RetroArch'),
    'Castlevania - Symphony of the Night'
  );
  assert.equal(
    extractEmulatorGameTitle('PPSSPP v1.17.1 - Crisis Core: Final Fantasy VII', 'PPSSPP'),
    'Crisis Core: Final Fantasy VII'
  );
  assert.equal(extractEmulatorGameTitle('PCSX2 v2.0.0', 'PCSX2'), null);
  assert.equal(extractEmulatorGameTitle('RetroArch', 'RetroArch'), null);
});

test('isExclusiveFullscreenNotificationState detects QUNS_BUSY and QUNS_RUNNING_D3D_FULL_SCREEN only', () => {
  assert.equal(isExclusiveFullscreenNotificationState(2), true);
  assert.equal(isExclusiveFullscreenNotificationState(3), true);
  assert.equal(isExclusiveFullscreenNotificationState(5), false);
  assert.equal(isExclusiveFullscreenNotificationState(1), false);
});

test('classifyApiError classifies 429, auth, and transient network errors while redacting API key', () => {
  const rateLimit = classifyApiError(new Error('HTTP 429 Too Many Requests ?y=secret123'));
  assert.equal(rateLimit.category, 'rate_limit');
  assert.doesNotMatch(rateLimit.message, /secret123/);

  const auth = classifyApiError(new Error('401 Unauthorized'));
  assert.equal(auth.category, 'auth');

  const net = classifyApiError(new Error('fetch failed: ECONNRESET'));
  assert.equal(net.category, 'transient');
});

test('computeBackoffDelayMs scales exponentially and respects category caps', () => {
  assert.equal(computeBackoffDelayMs(1, 'rate_limit'), 30_000);
  assert.equal(computeBackoffDelayMs(2, 'rate_limit'), 60_000);
  assert.equal(computeBackoffDelayMs(10, 'rate_limit'), 300_000);

  assert.equal(computeBackoffDelayMs(1, 'transient'), 15_000);
  assert.equal(computeBackoffDelayMs(3, 'transient'), 60_000);
  assert.equal(computeBackoffDelayMs(10, 'transient'), 180_000);

  assert.equal(computeBackoffDelayMs(1, 'auth'), 60_000);
  assert.equal(computeBackoffDelayMs(10, 'auth'), 300_000);
});

test('EmulatorWatcher.scanOnce reuses the same in-flight promise for concurrent calls', () => {
  const watcher = new EmulatorWatcher();
  const p1 = watcher.scanOnce();
  const p2 = watcher.scanOnce();
  assert.equal(p1, p2);
  return p1;
});

test('detectWindowsExclusiveFullscreen uses precompiled probe exe cleanly and fast on subsequent calls', async () => {
  const probeExe = await ensureWinProbeExe();
  if (process.platform === 'win32') {
    assert.ok(probeExe, 'Expected precompiled Windows probe exe path');
  }
  const t0 = performance.now();
  const first = await detectWindowsExclusiveFullscreen();
  const second = await detectWindowsExclusiveFullscreen();
  const elapsedMs = performance.now() - t0;

  assert.equal(typeof first, 'boolean');
  assert.equal(typeof second, 'boolean');
  assert.ok(elapsedMs < 5000, `Expected fast native probe execution, got ${elapsedMs}ms`);
});
