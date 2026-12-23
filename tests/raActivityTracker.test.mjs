import test from 'node:test';
import assert from 'node:assert/strict';
import { RaActivityTracker } from '../dist-electron/electron/services/raActivityTracker.js';

function makeMockDb(initialSeeded = true) {
  const seen = new Set();
  const createdSessions = [];
  const updatedSessions = [];
  let seeded = initialSeeded;

  return {
    seen,
    createdSessions,
    updatedSessions,
    isGameSeeded: () => seeded,
    markGameSeeded: () => {
      seeded = true;
    },
    getSeenAchievements: () => seen,
    markAchievementSeen: (_gameId, id) => {
      seen.add(id);
    },
    createPlaySession: (payload) => {
      createdSessions.push(payload);
      return createdSessions.length;
    },
    updatePlaySession: (id, endedAt, durationMinutes, earnedDelta) => {
      updatedSessions.push({ id, endedAt, durationMinutes, earnedDelta });
    },
  };
}

function makeGameProgress(achOverrides = {}) {
  return {
    id: 505,
    title: 'Castlevania: Aria of Sorrow',
    consoleName: 'GBA',
    imageIcon: '/Images/000505.png',
    numAchievements: 2,
    numDistinctPlayersCasual: 1000,
    numDistinctPlayersHardcore: 800,
    achievements: {
      10: {
        id: 10,
        title: 'Castle Entrance',
        description: 'Enter the castle',
        points: 5,
        badgeName: '10010',
        type: 'progression',
        displayOrder: 1,
        numAwardedHardcore: 500,
        ...achOverrides[10],
      },
      20: {
        id: 20,
        title: 'True Ending',
        description: 'Defeat Chaos in Hardcore',
        points: 25,
        badgeName: '10020',
        type: 'win_condition',
        displayOrder: 2,
        numAwardedHardcore: 200,
        ...achOverrides[20],
      },
    },
  };
}

test('evaluateSession does not mark In-Game when local emulator is open without recent RA activity', () => {
  const db = makeMockDb();
  const tracker = new RaActivityTracker(db, () => {});
  const oldIso = new Date(Date.now() - 60 * 60 * 1000).toISOString();

  const summary = {
    lastGameId: 505,
    status: 'Offline',
    richPresenceMsg: '',
    recentlyPlayed: [{ gameId: 505, lastPlayed: oldIso }],
    lastActivity: { lastupdate: oldIso },
  };
  const localEmulator = {
    processName: 'retroarch.exe',
    displayName: 'RetroArch',
    sessionMinutes: 12,
  };

  const result = tracker.evaluateSession(summary, localEmulator);
  assert.deepEqual(result, { isPlaying: false, isRemote: false, sessionMinutes: 0 });
});

test('evaluateSession confirms local session when API reports InGame and detects remote session without emulator', () => {
  const db = makeMockDb();
  const tracker = new RaActivityTracker(db, () => {});
  const nowIso = new Date().toISOString();

  const summary = {
    lastGameId: 505,
    status: 'InGame',
    richPresenceMsg: 'Castle Corridor · Lv 4',
    recentlyPlayed: [{ gameId: 505, lastPlayed: nowIso }],
    lastActivity: { lastupdate: nowIso },
  };

  const localRes = tracker.evaluateSession(summary, {
    processName: 'mgba.exe',
    displayName: 'mGBA',
    sessionMinutes: 8,
  });
  assert.equal(localRes.isPlaying, true);
  assert.equal(localRes.isRemote, false);

  const remoteRes = tracker.evaluateSession(summary, null);
  assert.equal(remoteRes.isPlaying, true);
  assert.equal(remoteRes.isRemote, true);
});

test('Softcore unlock uses negative seen ID, stays pending with SC flag, and fires Hardcore toast on reconquest', () => {
  const events = [];
  const db = makeMockDb(true);
  const tracker = new RaActivityTracker(db, (ev) => events.push(ev));
  const meta = { emulatorName: 'mGBA', isRemoteSession: false, sessionMinutes: 5 };

  // 1. Unlocked in Softcore only
  const scProgress = makeGameProgress({
    10: { dateEarned: '2026-12-08 10:00:00', dateEarnedHardcore: undefined },
  });
  const state1 = tracker.processGameProgress(scProgress, 'Playing', true, meta);

  assert.equal(db.seen.has(-10), true);
  assert.equal(db.seen.has(10), false);
  assert.equal(state1.earnedHardcore, 0);
  assert.equal(state1.nextAchievements.length, 2);
  assert.equal(state1.nextAchievements[0].id, 10);
  assert.equal(state1.nextAchievements[0].unlockedSoftcoreOnly, true);
  assert.equal(events.length, 1);
  assert.match(events[0].title, /\(Softcore\)$/);

  // 2. Same achievement reconquered in Hardcore
  const hcProgress = makeGameProgress({
    10: {
      dateEarned: '2026-12-08 10:00:00',
      dateEarnedHardcore: '2026-12-08 10:15:00',
    },
  });
  const state2 = tracker.processGameProgress(hcProgress, 'Playing', true, meta);

  assert.equal(db.seen.has(10), true);
  assert.equal(state2.earnedHardcore, 1);
  assert.equal(state2.nextAchievements.length, 1);
  assert.equal(state2.nextAchievements[0].id, 20);
  assert.equal(events.length, 2);
  assert.equal(events[1].title, 'Castle Entrance');
});

test('Initial seeding marks existing unlocks without emitting flood of toasts', () => {
  const events = [];
  const db = makeMockDb(false);
  const tracker = new RaActivityTracker(db, (ev) => events.push(ev));
  const meta = { emulatorName: 'mGBA', isRemoteSession: false, sessionMinutes: 3 };

  const progress = makeGameProgress({
    10: { dateEarned: '2026-12-01 10:00:00', dateEarnedHardcore: '2026-12-01 10:00:00' },
    20: { dateEarned: '2026-12-01 11:00:00', dateEarnedHardcore: undefined },
  });

  tracker.processGameProgress(progress, 'Playing', true, meta);
  assert.equal(events.length, 0);
  assert.equal(db.seen.has(10), true);
  assert.equal(db.seen.has(-20), true);
  assert.equal(db.isGameSeeded(505), true);
});

test('syncPlaySession ignores micro-sessions shorter than 2 minutes', () => {
  const db = makeMockDb(true);
  const tracker = new RaActivityTracker(db, () => {});
  const game = {
    gameId: 505,
    title: 'Aria of Sorrow',
    consoleName: 'GBA',
    coverUrl: '',
    richPresence: 'Playing',
    emulatorName: 'mGBA',
    sessionMinutes: 1,
    earnedHardcore: 0,
    totalAchievements: 2,
    masteryPct: 0,
    pointsEarned: 0,
    pointsTotal: 30,
    pointsPct: 0,
    missablesRemaining: 0,
    nextAchievements: [],
  };

  tracker.syncPlaySession(game, 'local');
  tracker.syncPlaySession(null, null);
  assert.equal(db.createdSessions.length, 0);
});

test('notifyLocalSessionClosed ends local session immediately and prevents stale API echoes from reopening as fake Remote Session', () => {
  const db = makeMockDb(true);
  const tracker = new RaActivityTracker(db, () => {});
  const tStart = 1_700_000_000_000;
  const startIso = new Date(tStart).toISOString();

  const summaryInGame = {
    lastGameId: 505,
    status: 'InGame',
    richPresenceMsg: 'Castle Corridor · Lv 10',
    recentlyPlayed: [{ gameId: 505, lastPlayed: startIso }],
    lastActivity: { lastupdate: startIso },
  };
  const emu = {
    processName: 'mgba.exe',
    displayName: 'mGBA',
    sessionMinutes: 10,
    detectedGameTitle: 'Aria of Sorrow',
  };
  const gameObj = {
    gameId: 505,
    title: 'Aria of Sorrow',
    consoleName: 'GBA',
    coverUrl: '',
    richPresence: 'Castle Corridor · Lv 10',
    emulatorName: 'mGBA',
    sessionMinutes: 10,
    earnedHardcore: 2,
    totalAchievements: 10,
    masteryPct: 20,
    pointsEarned: 15,
    pointsTotal: 100,
    pointsPct: 15,
    missablesRemaining: 0,
    nextAchievements: [],
  };

  // Start local session and play 5 minutes
  const s1 = tracker.evaluateSession(summaryInGame, emu, tStart);
  assert.equal(s1.isPlaying, true);
  assert.equal(s1.isRemote, false);
  tracker.syncPlaySession(gameObj, 'local', tStart);
  tracker.syncPlaySession(gameObj, 'local', tStart + 5 * 60_000);

  // User closes local emulator at +5m
  const tClose = tStart + 5 * 60_000;
  tracker.notifyLocalSessionClosed(tClose);
  assert.equal(db.createdSessions.length, 1);
  assert.equal(db.updatedSessions.at(-1)?.durationMinutes, 5);

  // 5 seconds later, RA API still reports stale status="InGame" and a 3s-skewed timestamp -> MUST NOT reopen as Remote!
  const skewedIso = new Date(tClose + 3_000).toISOString();
  const postClosePoll = tracker.evaluateSession(
    {
      ...summaryInGame,
      recentlyPlayed: [{ gameId: 505, lastPlayed: skewedIso }],
      lastActivity: { lastupdate: skewedIso },
    },
    null,
    tClose + 5_000
  );
  assert.deepEqual(postClosePoll, { isPlaying: false, isRemote: false, sessionMinutes: 0 });

  // 2 minutes later, user starts playing on a real remote device (new lastPlayed + new RP) -> activates Remote!
  const tRemote = tClose + 2 * 60_000;
  const remoteIso = new Date(tRemote).toISOString();
  const remotePoll = tracker.evaluateSession(
    {
      ...summaryInGame,
      richPresenceMsg: 'Chapel · Lv 11',
      recentlyPlayed: [{ gameId: 505, lastPlayed: remoteIso }],
      lastActivity: { lastupdate: remoteIso },
    },
    null,
    tRemote
  );
  assert.equal(remotePoll.isPlaying, true);
  assert.equal(remotePoll.isRemote, true);
});

test('remote inactivity timeout and handleSystemSuspend discard idle tail and sleep duration', () => {
  const db = makeMockDb(true);
  const tracker = new RaActivityTracker(db, () => {});
  const t0 = 1_700_100_000_000;

  const gameObj = {
    gameId: 505,
    title: 'Aria of Sorrow',
    consoleName: 'GBA',
    coverUrl: '',
    richPresence: 'Stage 1',
    emulatorName: 'Sessão Remota',
    sessionMinutes: 1,
    earnedHardcore: 0,
    totalAchievements: 10,
    masteryPct: 0,
    pointsEarned: 0,
    pointsTotal: 100,
    pointsPct: 0,
    missablesRemaining: 0,
    nextAchievements: [],
  };

  // Remote session active from t0 to t0 + 12m
  tracker.evaluateSession(
    {
      lastGameId: 505,
      status: 'InGame',
      richPresenceMsg: 'Stage 1',
      recentlyPlayed: [{ gameId: 505, lastPlayed: new Date(t0).toISOString() }],
      lastActivity: { lastupdate: new Date(t0).toISOString() },
    },
    null,
    t0
  );
  tracker.syncPlaySession(gameObj, 'remote', t0);

  const t12m = t0 + 12 * 60_000;
  tracker.evaluateSession(
    {
      lastGameId: 505,
      status: 'InGame',
      richPresenceMsg: 'Stage 2',
      recentlyPlayed: [{ gameId: 505, lastPlayed: new Date(t12m).toISOString() }],
      lastActivity: { lastupdate: new Date(t12m).toISOString() },
    },
    null,
    t12m
  );
  tracker.syncPlaySession(gameObj, 'remote', t12m);

  // At t0 + 18m, API status dropped to Offline (still within 10m window of t12m, no new signal)
  const t18m = t0 + 18 * 60_000;
  const cooling = tracker.evaluateSession(
    {
      lastGameId: 505,
      status: 'Offline',
      richPresenceMsg: 'Stage 2',
      recentlyPlayed: [{ gameId: 505, lastPlayed: new Date(t12m).toISOString() }],
      lastActivity: { lastupdate: new Date(t12m).toISOString() },
    },
    null,
    t18m
  );
  assert.equal(cooling.isPlaying, true);
  tracker.syncPlaySession(gameObj, 'remote', t18m);

  // At t0 + 23m (> 10m after t12m), session times out -> recorded duration must be 12m (not 23m!)
  const t23m = t0 + 23 * 60_000;
  const expired = tracker.evaluateSession(
    {
      lastGameId: 505,
      status: 'Offline',
      richPresenceMsg: 'Stage 2',
      recentlyPlayed: [{ gameId: 505, lastPlayed: new Date(t12m).toISOString() }],
      lastActivity: { lastupdate: new Date(t12m).toISOString() },
    },
    null,
    t23m
  );
  assert.equal(expired.isPlaying, false);
  tracker.syncPlaySession(null, null, t23m);
  assert.equal(db.updatedSessions.at(-1)?.durationMinutes, 12);

  // Local session suspended at +4m and woken up 8 hours later -> records 4m (not 484m!)
  const tLocalStart = t23m + 60_000;
  tracker.syncPlaySession({ ...gameObj, emulatorName: 'mGBA' }, 'local', tLocalStart);
  tracker.handleSystemSuspend(tLocalStart + 4 * 60_000);
  assert.equal(db.createdSessions.length, 2);
  assert.equal(db.updatedSessions.at(-1)?.durationMinutes, 4);
});
