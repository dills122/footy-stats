import type { LeagueTableEntry } from '@app/store/league.models';
import { buildTeamDeepStatsData } from './team-deep-stats';

describe('buildTeamDeepStatsData', () => {
  it('keeps the original table rows but excludes unplayed seasons from performance marks', () => {
    const idle = { ...entry(1931, 'tier3', 22, 0, 0, 0, false, false), played: 0 };
    const data = buildTeamDeepStatsData(
      [idle],
      () => 'Wigan Borough',
      () => 'Third Division North'
    );
    expect(data.seasonRows).toHaveLength(1);
    expect(data.recordMarks).toEqual([]);
  });

  it('combines parallel third divisions without changing historical table keys', () => {
    const data = buildTeamDeepStatsData(
      [
        entry(1921, 'tier4', 1, 74, 70, 21, false, true),
        entry(1922, 'tier3', 3, 70, 60, 22, false, false),
        entry(1958, 'tier4', 3, 73, 60, 24, false, false),
      ],
      () => 'Alpha',
      (key, year) => key + year
    );
    expect(data.tierRows).toMatchObject([
      { tier: 'tier3', seasons: 2, tierLabel: 'Third tier' },
      { tier: 'tier4', seasons: 1, tierLabel: 'Fourth tier' },
    ]);
    expect(data.seasonRows.at(-1)).toMatchObject({ tier: 'tier4', tierLabel: 'tier41921' });
  });

  it('compares finishes by pyramid level rather than the regional URL slot', () => {
    const data = buildTeamDeepStatsData(
      [
        entry(1955, 'tier4', 1, 66, 78, 40, false, true),
        entry(1969, 'tier3', 1, 62, 75, 44, false, true),
      ],
      () => 'Club',
      () => 'Third tier'
    );
    expect(data.recordMarks.find((mark) => mark.label === 'Best finish')?.season).toBe(1955);
  });

  it('does not reconstruct absent GD or turn a reprieve into a relegation', () => {
    const row = {
      ...entry(2016, 'tier5', 21, 45, 30, 50, true, false),
      goalDifference: null,
      wasRelegated: true,
      wasPromoted: false,
      wasReprieved: true,
      outcomeStatus: 'reprieved',
    };
    const data = buildTeamDeepStatsData(
      [row],
      () => 'Test',
      () => 'Fifth tier'
    );
    expect(data.totals.goalDifference).toBeNull();
    expect(data.recordMarks.some((x) => x.label === 'Best goal difference')).toBe(false);
    expect(data.seasonRows[0]).toMatchObject({
      position: 21,
      goalDifference: null,
      movementLabel: 'Reprieved',
    });
    expect(data.positionBands.find((x) => x.label === 'Relegated')?.count).toBe(0);
  });

  it('builds dense totals, tier rows, movement rows, and record marks', () => {
    const data = buildTeamDeepStatsData(
      [
        entry(2020, 'tier1', 2, 80, 70, 35, false, false),
        entry(2021, 'tier1', 1, 91, 86, 30, false, false),
        entry(2022, 'tier2', 3, 74, 68, 42, false, true),
      ],
      () => 'Alpha FC',
      (tier) => (tier === 'tier1' ? 'Premier League' : 'Championship')
    );

    expect(data.totals.seasons).toBe(3);
    expect(data.totals.points).toBe(245);
    expect(data.totals.averagePosition).toBe(2);
    expect(data.recordMarks.map((mark) => mark.label)).toContain('Best points per game');
    expect(data.tierRows).toEqual([
      expect.objectContaining({
        tier: 'tier1',
        seasons: 2,
        bestPosition: 1,
        points: 171,
      }),
      expect.objectContaining({
        tier: 'tier2',
        seasons: 1,
        movementEvents: 1,
      }),
    ]);
    expect(data.movementRows).toHaveLength(1);
    expect(data.movementRows[0]).toMatchObject({
      season: 2022,
      clubId: 'alpha fc',
      movementLabel: 'Promoted',
    });
    expect(data.seasonRows[0]).toMatchObject({
      season: 2022,
      teamName: 'Alpha FC',
      clubId: 'alpha fc',
    });
  });
});

function entry(
  season: number,
  tier: string,
  pos: number,
  points: number,
  goalsFor: number,
  goalsAgainst: number,
  wasRelegated: boolean,
  wasPromoted: boolean
): LeagueTableEntry {
  return {
    season,
    tier,
    teamId: 1,
    clubId: 'alpha fc',
    pos,
    played: 38,
    won: 20,
    drawn: 8,
    lost: 10,
    goalsFor,
    goalsAgainst,
    goalDifference: goalsFor - goalsAgainst,
    goalAverage: null,
    points,
    notes: null,
    wasRelegated,
    wasPromoted,
    isExpansionTeam: false,
    wasReElected: false,
    wasReprieved: false,
  };
}
