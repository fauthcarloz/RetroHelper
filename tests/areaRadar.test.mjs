import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RaActivityTracker,
  findAreaMatch,
  hasAreaContextInRichPresence,
  normalizeAreaText,
} from '../dist-electron/electron/services/raActivityTracker.js';
import { parseRetroArchUnlockLine } from '../dist-electron/electron/services/retroArchLogWatcher.js';

function makeTarget(title, description) {
  return `${normalizeAreaText(title)} ${normalizeAreaText(description)}`;
}

test('matches short 4-letter area names like Town, Cave, Keep without substring noise', () => {
  assert.ok(findAreaMatch('Exploring Town Square', makeTarget('Town Secret', 'Find the chest in Town')));
  assert.ok(findAreaMatch('In Dark Cave - HP 100', makeTarget('Bat Hunter', 'Defeat the boss inside the Cave')));
  assert.equal(findAreaMatch('In Grand Hall', makeTarget('Persistence', 'You shall not pass')), null);
  assert.equal(findAreaMatch('Gold Mine B1', makeTarget('Decision', 'Determine your fate')), null);
});

test('matches stage/world codes like World 3-2, Stage 4, and B2F', () => {
  assert.ok(findAreaMatch('World 3-2 · Mario', makeTarget('Secret Pipe', 'Find the warp in World 3-2')));
  assert.ok(findAreaMatch('Stage 4 | Score 12000', makeTarget('No Damage', 'Clear Stage 4 without taking damage')));
  assert.ok(findAreaMatch('Dungeon B2F · HP 40/40', makeTarget('Hidden Key', 'Grab the key on B2F')));
  assert.equal(findAreaMatch('Stage 1-1', makeTarget('Late Game', 'Clear Stage 11-1')), null);
});

test('expands common abbreviations like Mt. and St.', () => {
  assert.ok(findAreaMatch('Mt. Moon · Lv 12', makeTarget('Moon Stone', 'Collect the Moon Stone in Mount Moon')));
  assert.ok(findAreaMatch('St. Helena', makeTarget('Harbor', 'Visit Saint Helena')));
});

test('RaActivityTracker re-arms area alert after leaving area and returning', () => {
  const events = [];
  const seen = new Set();
  const mockDb = {
    isGameSeeded: () => true,
    markGameSeeded: () => {},
    getSeenAchievements: () => seen,
    markAchievementSeen: (_g, id) => seen.add(id),
    createPlaySession: () => 1,
    updatePlaySession: () => {},
  };

  const tracker = new RaActivityTracker(mockDb, (ev) => events.push(ev));
  const gameProgress = {
    id: 101,
    title: 'Test RPG',
    consoleName: 'SNES',
    imageIcon: '',
    numAchievements: 1,
    numDistinctPlayersCasual: 100,
    numDistinctPlayersHardcore: 100,
    achievements: {
      1: {
        id: 1,
        title: 'Clock Tower Secret',
        description: 'Open the chest in the Clock Tower before fighting the boss',
        points: 10,
        badgeName: '00001',
        type: 'missable',
        displayOrder: 1,
        numAwardedHardcore: 25,
      },
    },
  };
  const meta = { emulatorName: 'RetroArch', isRemoteSession: false, sessionMinutes: 5 };

  // Enter Clock Tower -> emits 1 alert
  tracker.processGameProgress(gameProgress, 'Clock Tower · Lv 10', true, meta);
  assert.equal(events.length, 1);
  assert.equal(events[0].kind, 'missable');

  // Stay in Clock Tower -> no duplicate alert
  tracker.processGameProgress(gameProgress, 'Clock Tower · Lv 11', true, meta);
  assert.equal(events.length, 1);

  // Leave to Town for 2 ticks -> re-arms
  tracker.processGameProgress(gameProgress, 'Town Square · Lv 11', true, meta);
  tracker.processGameProgress(gameProgress, 'Town Shop · Lv 11', true, meta);

  // Return to Clock Tower -> alerts again
  tracker.processGameProgress(gameProgress, 'Clock Tower · Lv 12', true, meta);
  assert.equal(events.length, 2);
});

test('hasAreaContextInRichPresence distinguishes generic RP from area-rich RP', () => {
  assert.equal(hasAreaContextInRichPresence('', 'Resident Evil 4'), false);
  assert.equal(hasAreaContextInRichPresence('Playing Resident Evil 4 · HP 100', 'Resident Evil 4'), false);
  assert.equal(hasAreaContextInRichPresence('Title Screen · Score 0', 'Sonic'), false);
  assert.equal(hasAreaContextInRichPresence('Stage 4 · Score 12000', 'Castlevania'), true);
  assert.equal(hasAreaContextInRichPresence('Clock Tower · Lv 12', 'Test RPG'), true);
});

test('RaActivityTracker emits one-time radar_unavailable notification after 2 generic ticks when missables remain', () => {
  const events = [];
  const seen = new Set();
  const mockDb = {
    isGameSeeded: () => true,
    markGameSeeded: () => {},
    getSeenAchievements: () => seen,
    markAchievementSeen: (_g, id) => seen.add(id),
    createPlaySession: () => 1,
    updatePlaySession: () => {},
  };

  const tracker = new RaActivityTracker(mockDb, (ev) => events.push(ev));
  const gameProgress = {
    id: 202,
    title: 'Classic Action',
    consoleName: 'PS2',
    imageIcon: '',
    numAchievements: 1,
    numDistinctPlayersCasual: 100,
    numDistinctPlayersHardcore: 100,
    achievements: {
      5: {
        id: 5,
        title: 'Secret Boss',
        description: 'Defeat the secret boss',
        points: 25,
        badgeName: '00005',
        type: 'missable',
        displayOrder: 1,
        numAwardedHardcore: 20,
      },
    },
  };
  const meta = { emulatorName: 'PCSX2', isRemoteSession: false, sessionMinutes: 3 };

  // Tick 1 generic RP -> waits before notifying
  tracker.processGameProgress(gameProgress, 'Playing Classic Action · HP 100', true, meta);
  assert.equal(events.length, 0);

  // Tick 2 generic RP -> emits 1 radar_unavailable event
  tracker.processGameProgress(gameProgress, 'Playing Classic Action · HP 95', true, meta);
  assert.equal(events.length, 1);
  assert.equal(events[0].kind, 'radar_unavailable');

  // Tick 3 generic RP -> does not spam
  tracker.processGameProgress(gameProgress, 'Playing Classic Action · HP 80', true, meta);
  assert.equal(events.length, 1);
});

test('RaActivityTracker emits one-time session missable warning when starting a game with area-rich RP that does not match a missable yet', () => {
  const events = [];
  const seen = new Set();
  const mockDb = {
    isGameSeeded: () => true,
    markGameSeeded: () => {},
    getSeenAchievements: () => seen,
    markAchievementSeen: (_g, id) => seen.add(id),
    createPlaySession: () => 1,
    updatePlaySession: () => {},
  };

  const tracker = new RaActivityTracker(mockDb, (ev) => events.push(ev));
  const gameProgress = {
    id: 777,
    title: 'Mystery Mansion',
    consoleName: 'PS1',
    imageIcon: '/Images/000777.png',
    numAwardedToUserHardcore: 0,
    achievements: {
      10: {
        id: 10,
        title: 'Picture Secret',
        description: 'Interact with every stage of the picture',
        points: 5,
        badgeName: '00010',
        type: 'missable',
        displayOrder: 1,
        numAwardedHardcore: 15,
      },
    },
  };
  const meta = { emulatorName: 'RetroArch', isRemoteSession: false, sessionMinutes: 1 };

  tracker.processGameProgress(gameProgress, 'Courtyard', true, meta);
  assert.equal(events.length, 1);
  assert.equal(events[0].kind, 'missable');
  assert.match(events[0].title, /1 conquista perdível/);

  // Subsequent ticks in another non-matching area do not repeat the session summary
  tracker.processGameProgress(gameProgress, 'Garage', true, meta);
  assert.equal(events.length, 1);
});

test('normalizes Roman numerals, chapters, floors, and boss contexts', () => {
  assert.ok(findAreaMatch('Chapter IV · Castle', makeTarget('Secret', 'Complete Chapter 4 without healing')));
  assert.ok(findAreaMatch('Tower 3F · HP 90', makeTarget('Floor Treasure', 'Open chest on 3rd Floor')));
  assert.ok(findAreaMatch('Dungeon Basement 2', makeTarget('Hidden Key', 'Grab key in B2F')));
  assert.equal(hasAreaContextInRichPresence('Boss: Sephiroth', 'Final Fantasy VII'), true);
  assert.equal(hasAreaContextInRichPresence('Day 2 · Morning', 'Persona 4'), true);
});

test('blocks false positives from filler words, title words, and partial word prefixes', () => {
  assert.equal(
    findAreaMatch('In Dark Cave · HP 100', makeTarget('Dark Knight', 'Defeat the Dark Knight')),
    null
  );
  assert.equal(
    findAreaMatch('Gold Mine B1', makeTarget('Rich Hero', 'Collect 500 Gold')),
    null
  );
  assert.equal(
    findAreaMatch('Port Town · Lv 5', makeTarget('Magic Portal', 'Enter the Portal')),
    null
  );
  assert.equal(
    findAreaMatch(
      'Playing Symphony of the Night · Castle',
      makeTarget('Night Owl', 'Finish the run in one night'),
      'Symphony of the Night'
    ),
    null
  );
  assert.ok(findAreaMatch('Exploring Dark Cave', makeTarget('Bat', 'Defeat the boss in Dark Cave')));
});

test('parseRetroArchUnlockLine extracts rcheevos achievement IDs and ignores noise', () => {
  assert.equal(
    parseRetroArchUnlockLine('[INFO] [RCHEEVOS]: Awarding achievement 12345 (First Step)'),
    12345
  );
  assert.equal(
    parseRetroArchUnlockLine('[INFO] [RCHEEVOS] Achievement #9876 unlocked'),
    9876
  );
  assert.equal(parseRetroArchUnlockLine('[INFO] [Video]: Set frame rate to 60fps'), null);
});
