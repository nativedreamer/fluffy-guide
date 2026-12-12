import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { discoverFootballCompetitions } from '../api/lib/competitions.js';
import { isLeagueOnlyFootball } from '../api/lib/pipeline.js';

describe('football coverage', () => {
  test('discovers every league code from the ESPN core catalog refs', async () => {
    const competitions = await discoverFootballCompetitions(async () => ({
      items: [
        { $ref: 'http://sports.core.api.espn.com/v2/sports/soccer/leagues/eng.4?lang=en' },
        { $ref: 'http://sports.core.api.espn.com/v2/sports/soccer/leagues/usa.nwsl?lang=en' },
        { $ref: 'http://sports.core.api.espn.com/v2/sports/soccer/leagues/eng.4?lang=en' },
        { $ref: 'http://sports.core.api.espn.com/v2/sports/soccer/leagues/youth.u19?lang=en' }
      ]
    }));

    assert.deepEqual(competitions.map(({ league }) => league), ['eng.4', 'usa.nwsl', 'youth.u19']);
    assert.ok(competitions.every((competition) => competition.sport === 'soccer'));
  });

  test('accepts women’s and youth leagues but not cups or playoffs', () => {
    const base = { sport: 'Football', lowStakes: false };
    assert.equal(isLeagueOnlyFootball({ ...base, league: 'NWSL', country: 'USA' }), true);
    assert.equal(isLeagueOnlyFootball({ ...base, league: 'U19 Youth League', country: 'England' }), true);
    assert.equal(isLeagueOnlyFootball({ ...base, league: 'National Cup', country: 'Country' }), false);
    assert.equal(isLeagueOnlyFootball({ ...base, league: 'Premier League Playoffs', country: 'Country' }), false);
    assert.equal(isLeagueOnlyFootball({ ...base, league: 'Premier League', country: 'England', lowStakes: true }), false);
  });
});
