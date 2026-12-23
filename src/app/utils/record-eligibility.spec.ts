import type { LeagueTableEntry } from '@app/store/league.models';
import { buildTierProfileData } from './tier-profile';

describe('Tier performance records', () => {
  const row = (id: number, played: number, goalsAgainst: number): LeagueTableEntry => ({
    tier: 'tier3',
    season: 1931,
    teamId: id,
    clubId: null,
    pos: id,
    played,
    won: 0,
    drawn: 0,
    lost: played,
    goalsAgainst,
    goalsFor: 0,
    goalDifference: -goalsAgainst,
    goalAverage: null,
    points: 0,
    notes: null,
    wasPromoted: false,
    wasRelegated: false,
    wasReprieved: false,
    isExpansionTeam: false,
    wasReElected: false,
  });
  const profile = (rows: LeagueTableEntry[]) =>
    buildTierProfileData(rows, 'tier3', (id) => ({ id, name: 'Club ' + id, clubIds: [] }));

  it('excludes inactive clubs from records while preserving the table and joint leaders', () => {
    const data = profile([row(1, 40, 21), row(2, 40, 21), row(3, 0, 0)]);
    expect(data.totalRows).toBe(3);
    expect(data.seasonCompetitiveness).toMatchObject([{ teamCount: 3, lastName: 'Club 3' }]);
    expect(
      data.notableSeasons.filter((m) => m.label === 'Fewest goals against').map((m) => m.teamName)
    ).toEqual(['Club 1', 'Club 2']);
    expect(data.notableSeasons.some((m) => m.teamName === 'Club 3')).toBe(false);
    expect(profile([row(1, 0, 0)]).notableSeasons).toEqual([]);
  });
});
