import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractIncompleteGames,
  extractLastPlayedGame,
  extractRecentAchievements,
  extractUserProfile,
  mapUserCompletionAwards,
} from '../dist-electron/electron/services/raMappers.js';

test('extractUserProfile builds avatar fallback and attaches awards', () => {
  const profile = extractUserProfile(
    'Player One',
    {
      userPic: '',
      totalPoints: 1250,
      totalSoftcorePoints: 40,
      rank: 300,
      totalRanked: 50000,
      motto: '  Hardcore only  ',
    },
    2,
    [{ id: '1', title: 'Mastered', awardType: 'Mastery', iconUrl: 'https://example.com/a.png' }]
  );

  assert.equal(profile.username, 'Player One');
  assert.equal(
    profile.avatarUrl,
    'https://media.retroachievements.org/UserPic/Player%20One.png'
  );
  assert.equal(profile.totalPoints, 1250);
  assert.equal(profile.motto, 'Hardcore only');
  assert.equal(profile.awardsCount, 2);
  assert.equal(profile.awards.length, 1);
});

test('extractIncompleteGames keeps only started games below 100% total earned', () => {
  const nowIso = new Date().toISOString();
  const list = extractIncompleteGames({
    recentlyPlayed: [
      { gameId: 1, title: 'Mastered', consoleName: 'SNES', imageIcon: '/Images/1.png', lastPlayed: nowIso },
      { gameId: 2, title: 'Unstarted', consoleName: 'GBA', imageIcon: '/Images/2.png', lastPlayed: nowIso },
      { gameId: 3, title: 'In Progress', consoleName: 'PS1', imageIcon: '/Images/3.png', lastPlayed: nowIso },
    ],
    awarded: {
      1: { numAchieved: 10, numAchievedHardcore: 10, numPossibleAchievements: 10 },
      2: { numAchieved: 0, numAchievedHardcore: 0, numPossibleAchievements: 20 },
      3: { numAchieved: 6, numAchievedHardcore: 4, numPossibleAchievements: 10 },
    },
  });

  assert.equal(list.length, 1);
  assert.equal(list[0].gameId, 3);
  assert.equal(list[0].earnedHardcore, 4);
  assert.equal(list[0].masteryPct, 40);
  assert.equal(list[0].remainingCount, 6);
});

test('extractRecentAchievements sorts newest first and caps at 6 items', () => {
  const recentAchievements = {
    10: {},
  };
  for (let i = 1; i <= 8; i++) {
    recentAchievements[10][String(i)] = {
      id: i,
      title: `Ach ${i}`,
      description: `Desc ${i}`,
      points: 10,
      badgeName: `b${i}`,
      dateAwarded: `2026-12-0${i} 12:00:00`,
      hardcoreAchieved: i % 2,
    };
  }

  const items = extractRecentAchievements({
    recentlyPlayed: [{ gameId: 10, title: 'Super Metroid', consoleName: 'SNES' }],
    recentAchievements,
  });

  assert.equal(items.length, 6);
  assert.equal(items[0].id, 8);
  assert.equal(items[5].id, 3);
  assert.equal(items[0].consoleName, 'SNES');
});

test('extractLastPlayedGame returns null when no gameId is present', () => {
  assert.equal(extractLastPlayedGame({ recentlyPlayed: [] }), null);
});

test('mapUserCompletionAwards includes both Hardcore Mastered and Softcore/Mixed Completed badges and deduplicates upgrades', () => {
  const mapped = mapUserCompletionAwards([
    {
      awardType: 'Mastery/Completion',
      awardData: 100,
      awardDataExtra: 0,
      title: 'Mixed Completion Game',
      consoleName: 'PS1',
      imageIcon: '/Images/100.png',
      awardedAt: '2026-12-10 12:00:00',
    },
    {
      awardType: 'Mastery/Completion',
      awardData: 200,
      awardDataExtra: 0,
      title: 'Upgraded Game',
      consoleName: 'SNES',
      imageIcon: '/Images/200.png',
      awardedAt: '2026-12-01 12:00:00',
    },
    {
      awardType: 'Mastery/Completion',
      awardData: 200,
      awardDataExtra: 1,
      title: 'Upgraded Game',
      consoleName: 'SNES',
      imageIcon: '/Images/200.png',
      awardedAt: '2026-12-12 12:00:00',
    },
    {
      awardType: 'Game Beaten',
      awardData: 300,
      awardDataExtra: 1,
      title: 'Story Only Beaten',
      consoleName: 'GBA',
      imageIcon: '/Images/300.png',
      awardedAt: '2026-12-11 12:00:00',
    },
  ]);

  assert.equal(mapped.awardsCount, 2);
  const mixed = mapped.awards.find((a) => a.title === 'Mixed Completion Game');
  const mastered = mapped.awards.find((a) => a.title === 'Upgraded Game');
  assert.equal(mixed?.isHardcore, false);
  assert.equal(mixed?.awardType, 'Concluído (Softcore)');
  assert.equal(mastered?.isHardcore, true);
  assert.equal(mastered?.awardType, 'Mastered (Hardcore)');
  // Game Beaten is excluded from Profile Badges but tracked in playedGameIds for revision alerts
  assert.equal(mapped.playedGameIds.has(300), true);
});
