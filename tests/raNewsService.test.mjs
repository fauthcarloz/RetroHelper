import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RaNewsService,
  formatRelativeRaDate,
  parseRaTimestamp,
} from '../dist-electron/electron/services/raNewsService.js';

function makeNewsDb(readIds = []) {
  const read = new Set(readIds);
  return {
    isNewsRead: (id) => read.has(id),
  };
}

test('parseRaTimestamp handles SQL timestamps as UTC and invalid inputs safely', () => {
  assert.equal(parseRaTimestamp('2026-12-01 12:30:00'), Date.parse('2026-12-01T12:30:00Z'));
  assert.equal(parseRaTimestamp(''), 0);
  assert.equal(parseRaTimestamp(undefined), 0);
  assert.equal(parseRaTimestamp('not-a-date'), 0);
  assert.equal(formatRelativeRaDate(undefined), 'Recente');
});

test('mapPlayedRevisionNews filters strictly to revisions (setType === 1) on played games', () => {
  const service = new RaNewsService(makeNewsDb(['played-rev-done-1-2026-12-01 10:00:00']));
  const playedGameIds = new Set([100, 200]);

  const completedClaims = [
    {
      id: 1,
      gameId: 100,
      gameTitle: 'Played Game Rev Done',
      consoleName: 'SNES',
      setType: 1,
      user: 'DevA',
      created: '2026-12-01 09:00:00',
      updated: '2026-12-01 10:00:00',
      gameIcon: '/Images/100.png',
    },
    {
      id: 2,
      gameId: 100,
      gameTitle: 'Not A Revision',
      consoleName: 'SNES',
      setType: 0,
      user: 'DevB',
      created: '2026-12-02 10:00:00',
      updated: '2026-12-02 10:00:00',
    },
    {
      id: 3,
      gameId: 999,
      gameTitle: 'Unplayed Game Rev',
      consoleName: 'PS1',
      setType: 1,
      user: 'DevC',
      created: '2026-12-03 10:00:00',
      updated: '2026-12-03 10:00:00',
    },
  ];

  const activeClaims = [
    {
      id: 4,
      gameId: 200,
      gameTitle: 'Played Game Rev WIP',
      consoleName: 'GBA',
      setType: 1,
      user: 'DevD',
      created: '2026-12-05 10:00:00',
    },
  ];

  const items = service.mapPlayedRevisionNews(completedClaims, activeClaims, playedGameIds);
  assert.equal(items.length, 2);
  assert.equal(items[0].title, 'Played Game Rev WIP');
  assert.equal(items[0].tag, 'Em revisão');
  assert.equal(items[0].unread, true);
  assert.equal(items[1].title, 'Played Game Rev Done');
  assert.equal(items[1].tag, 'Revisado');
  assert.equal(items[1].unread, false);
});

test('mapFavoriteWipNews maps active claims for favorites and enriches counts from favorite metadata', () => {
  const service = new RaNewsService(makeNewsDb());
  const favoritesById = new Map([
    [
      300,
      {
        gameId: 300,
        title: 'Chrono Trigger',
        consoleName: 'SNES',
        iconUrl: 'https://example.com/ct.png',
        totalAchievements: 64,
        pointsTotal: 520,
      },
    ],
  ]);

  const activeClaims = [
    {
      id: 11,
      gameId: 300,
      gameTitle: 'Chrono Trigger',
      consoleName: 'SNES',
      setType: 1,
      user: 'RevAuthor',
      created: '2026-12-06 10:00:00',
    },
    {
      id: 12,
      gameId: 404,
      gameTitle: 'Not Favorite',
      consoleName: 'NES',
      setType: 0,
      user: 'OtherDev',
      created: '2026-12-07 10:00:00',
    },
  ];

  const items = service.mapFavoriteWipNews(activeClaims, favoritesById);
  assert.equal(items.length, 1);
  assert.equal(items[0].section, 'favorite_wip');
  assert.equal(items[0].tag, 'Revisão');
  assert.equal(items[0].isRevision, true);
  assert.equal(items[0].achievementsCount, 64);
  assert.equal(items[0].pointsTotal, 520);
});
