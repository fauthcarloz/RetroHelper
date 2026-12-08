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
