import type { LeagueTableEntry, Team } from '@app/store/league.models';
import { buildTierProfileData } from './tier-profile';

describe('buildTierProfileData', () => {
  const teams: Record<number, Team> = {
    1: { id: 1, name: 'Alpha FC', clubIds: ['alpha fc'] },
    2: { id: 2, name: 'Bravo Town', clubIds: ['bravo town'] },
    3: { id: 3, name: 'Charlie City', clubIds: ['charlie city'] },
    4: { id: 4, name: 'Delta United', clubIds: ['delta united'] },
    5: { id: 5, name: 'Echo Rovers', clubIds: ['echo rovers'] },
  };

  it.each([
    [2025, 'tier5', 'tier6', 'tier7'],
    [1921, 'tier2', 'tier3', 'tier4'],
    [1979, 'tier5', 'tier6-northern-premier', 'tier6-southern-midland'],
  ] as const)(
    'counts parallel promotions into the parent and keeps races distinct in %i',
    (year, parent, a, b) => {
      const entries = [
        row(year, parent, 5, 1, 90, 80, 30, false, false),
        row(year, a, 1, 1, 74, 80, 30, false, true),
        row(year, a, 2, 2, 72, 70, 35, false, false),
        row(year, b, 3, 1, 86, 80, 30, false, true),
        row(year, b, 4, 2, 85, 70, 35, false, false),
      ];
      const profile = (tier: string) => buildTierProfileData(entries, tier, (id) => teams[id]);
      expect(profile(parent).promotionInCount).toBe(2);
      expect(profile(parent).closePromotionRaces).toMatchObject([
        { tier: b, gap: 1, primaryName: 'Charlie City' },
        { tier: a, gap: 2, primaryName: 'Alpha FC' },
      ]);
      expect(profile(a).promotionInCount).toBe(0);
      expect(profile(b).promotionInCount).toBe(0);
    }
  );

  it('combines regional stays and totals while comparing each table separately', () => {
    const entries = [
      row(1957, 'tier3', 1, 1, 74, 80, 30, false, true),
      row(1957, 'tier3', 2, 2, 72, 70, 35, true, false),
      row(1957, 'tier4', 3, 1, 86, 90, 30, false, true),
      row(1957, 'tier4', 4, 2, 85, 70, 35, true, false),
      row(1958, 'tier3', 4, 1, 75, 74, 35, false, true),
      row(1958, 'tier4', 2, 1, 70, 60, 35, false, true),
    ];
    const third = buildTierProfileData(entries, 'tier3', (id) => teams[id]);
    expect(third.seasons).toEqual([1957, 1958]);
    expect(third.totalRows).toBe(5);
    expect(third.longestStays[0]).toMatchObject({ name: 'Delta United', count: 2 });
    expect(third.mostTitles.map((row) => row.name)).toEqual([
      'Alpha FC',
      'Charlie City',
      'Delta United',
    ]);
    expect(third.closeTitleRaces).toMatchObject([
      { tier: 'tier4', gap: 1, secondaryName: 'Delta United' },
      { tier: 'tier3', gap: 2, secondaryName: 'Bravo Town' },
    ]);
    expect(third.closeSurvivalRaces).toMatchObject([
      { tier: 'tier4', gap: 1 },
      { tier: 'tier3', gap: 2 },
    ]);
    expect(third.seasonCompetitiveness).toMatchObject([
      { tier: 'tier3', teamCount: 2, titleGap: 2 },
      { tier: 'tier4', teamCount: 2, titleGap: 1 },
    ]);
    expect(third.notableSeasons).toContainEqual(
      expect.objectContaining({ tier: 'tier4', value: '90' })
    );
    expect(third.promotionInCount).toBe(1);
    expect(third.churnSeasons[0]).toMatchObject({
      season: 1957,
      relegatedOut: 2,
      promotedIn: null,
    });
    const fourth = buildTierProfileData(entries, 'tier4', (id) => teams[id]);
    expect(fourth.seasons).toEqual([1958]);
    expect(fourth.totalRows).toBe(1);
    expect(fourth.mostTitles.map((row) => row.name)).toEqual(['Bravo Town']);
  });

  it('excludes unplayed rows from title and podium records', () => {
    const entries = [{ ...row(2020, 'tier1', 1, 1, 0, 0, 0, false, false), played: 0 }];
    const profile = buildTierProfileData(entries, 'tier1', (id) => teams[id]);
    expect(profile.mostTitles).toEqual([]);
    expect(profile.mostTopThreeFinishes).toEqual([]);
  });

  it('counts promotions into the target tier from the tier below', () => {
    const profile = buildTierProfileData(fixtureEntries(), 'tier1', (teamId) => teams[teamId]);

    expect(profile.promotionInCount).toBe(3);
    expect(profile.relegationOutCount).toBe(1);
    expect(profile.mostPromotionsIn.map((row) => [row.name, row.count])).toEqual([
      ['Charlie City', 2],
      ['Delta United', 1],
    ]);
    expect(profile.mostRelegationsOut.map((row) => [row.name, row.count])).toEqual([
      ['Echo Rovers', 1],
    ]);
  });

  it('builds close title, survival, and promotion races for table links', () => {
    const profile = buildTierProfileData(fixtureEntries(), 'tier1', (teamId) => teams[teamId]);

    expect(profile.closeTitleRaces.find((race) => race.season === 2020)).toMatchObject({
      season: 2020,
      gap: 0,
      tieBreakerGap: null,
      primaryName: 'Alpha FC',
      secondaryName: 'Bravo Town',
      detail: 'level on points',
    });
    expect(profile.closeTitleRaces.find((race) => race.season === 1975)).toMatchObject({
      season: 1975,
      gap: 0,
      tieBreakerGap: null,
      primaryName: 'Alpha FC',
      secondaryName: 'Bravo Town',
      detail: 'level on points',
    });
    expect(profile.closeTitleRaces.find((race) => race.season === 2022)).toMatchObject({
      season: 2022,
      gap: 0,
      tieBreakerGap: null,
      primaryName: 'Alpha FC',
      secondaryName: 'Bravo Town',
      detail: 'level on points',
    });
    expect(profile.closeSurvivalRaces[0]).toMatchObject({
      season: 2020,
      gap: 0,
      tieBreakerGap: null,
      primaryName: 'Delta United',
      secondaryName: 'Echo Rovers',
      detail: 'level on points',
    });
    expect(profile.closePromotionRaces[0]).toMatchObject({
      season: 2020,
      gap: 0,
      tieBreakerGap: null,
      primaryName: 'Delta United',
      secondaryName: 'Echo Rovers',
      detail: 'level on points',
    });
  });

  it.each([
    [1963, 60, 29, 55],
    [1996, 87, 33, 34],
    [2019, 69, 23, 24],
  ])(
    'uses archived rank without guessing the %i tie-break rule',
    (season, points, first, second) => {
      const entries = [
        row(season, 'tier4', 2, 2, points, second + 30, 30, false, false),
        row(season, 'tier4', 1, 1, points, first + 30, 30, false, false),
      ];
      const profile = buildTierProfileData(entries, 'tier4', (id) => teams[id]);
      expect(profile.closeTitleRaces).toMatchObject([
        {
          primaryName: 'Alpha FC',
          secondaryName: 'Bravo Town',
          detail: 'level on points',
          tieBreakerGap: null,
        },
      ]);
    }
  );

  it('preserves signed deficits and ranks close races by distance, including fewer games played', () => {
    const entries = [
      { ...row(2019, 'tier6', 1, 1, 64, 63, 39, false, true), played: 32 },
      { ...row(2019, 'tier6', 2, 2, 66, 52, 28, false, false), played: 34 },
      row(2018, 'tier6', 2, 1, 71, 70, 40, false, true),
      row(2018, 'tier6', 1, 2, 70, 76, 34, false, false),
      row(2019, 'tier5', 3, 1, 80, 78, 28, false, false),
    ];
    const profile = buildTierProfileData(entries, 'tier6', (id) => teams[id]);
    expect(profile.closeTitleRaces).toMatchObject([
      { season: 2018, gap: 1, detail: '1 pt' },
      { season: 2019, gap: -2, detail: '2 fewer points', primaryName: 'Alpha FC' },
    ]);
    expect(profile.seasonCompetitiveness[1]).toMatchObject({
      championName: 'Alpha FC',
      titleGap: -2,
      midTableGap: -2,
      fullTableSpread: -2,
    });
    expect(
      buildTierProfileData(entries, 'tier5', (id) => teams[id]).closePromotionRaces[0]
    ).toMatchObject({ primaryName: 'Alpha FC', gap: -2, detail: '2 fewer points' });
  });

  it.each([
    [2, 3],
    [1, 3],
    [1, 1],
    [1, 2, 2],
  ])('does not invent first or second when ranks are missing or shared (%i, %i)', (...places) => {
    const entries = places.map((pos, index) =>
      row(2019, 'tier6', index + 1, pos, 64, 63, 39, false, false)
    );
    const profile = buildTierProfileData(entries, 'tier6', (id) => teams[id]);
    expect(profile.closeTitleRaces).toEqual([]);
    expect(profile.seasonCompetitiveness).toEqual([]);
    expect(profile.notableSeasons.some((entry) => entry.label.includes('lead'))).toBe(false);
    expect(profile.mostTitles.length).toBe(places.filter((p) => p === 1).length);
  });

  it('excludes unplayed leaders from races and missing goal differences from records', () => {
    const entries = [
      { ...row(2019, 'tier6', 1, 1, 0, 0, 0, false, false), played: 0 },
      { ...row(2019, 'tier6', 2, 2, 64, 63, 39, false, true), goalDifference: null },
      { ...row(2019, 'tier6', 3, 3, 66, 52, 28, false, false), goalDifference: -1 },
    ];
    const profile = buildTierProfileData(entries, 'tier6', (id) => teams[id]);
    expect(profile.closeTitleRaces).toEqual([]);
    expect(profile.seasonCompetitiveness).toEqual([]);
    expect(
      profile.notableSeasons.find((entry) => entry.label === 'Best goal difference')
    ).toMatchObject({ teamName: 'Charlie City', value: '-1' });
  });

  it('keeps the archived last place and its points even with no games recorded', () => {
    const entries = [
      row(2019, 'tier3', 1, 1, 67, 60, 30, false, false),
      row(2019, 'tier3', 2, 2, 62, 57, 40, false, false),
      { ...row(2019, 'tier3', 3, 24, -12, 0, 0, false, false), played: 0 },
      row(2019, 'tier3', 4, 23, 14, 28, 80, true, false),
    ];
    const profile = buildTierProfileData(entries, 'tier3', (id) => teams[id]);
    expect(profile.seasonCompetitiveness).toMatchObject([
      {
        lastName: 'Charlie City',
        lastPlayed: 0,
        lastPoints: -12,
        fullTableSpread: 79,
        titleGap: 5,
        midTableGap: 53,
      },
    ]);
  });

  it('respects a recorded reprieve in totals, race boundaries and turnover', () => {
    const entries = [
      row(2021, 'tier1', 1, 1, 64, 63, 39, false, false),
      { ...row(2021, 'tier1', 2, 2, 62, 60, 39, true, false), wasReprieved: true },
      row(2021, 'tier1', 3, 3, 58, 50, 39, true, false),
    ];
    const profile = buildTierProfileData(entries, 'tier1', (id) => teams[id]);
    expect(profile.relegationOutCount).toBe(1);
    expect(profile.mostRelegationsOut).toMatchObject([{ name: 'Charlie City' }]);
    expect(profile.closeSurvivalRaces).toMatchObject([
      { primaryName: 'Bravo Town', secondaryName: 'Charlie City' },
    ]);
    expect(profile.churnSeasons).toMatchObject([
      { promotedIn: null, relegatedOut: 1, totalMovement: 1 },
    ]);
  });

  it('builds dominance leaders for titles, top-three finishes, and continuous stays', () => {
    const profile = buildTierProfileData(fixtureEntries(), 'tier1', (teamId) => teams[teamId]);

    expect(profile.mostTitles.map((row) => [row.name, row.count, row.detail])).toEqual([
      ['Alpha FC', 3, '3 first places'],
      ['Bravo Town', 1, '1 first place'],
    ]);
    expect(profile.mostTopThreeFinishes.slice(0, 3).map((row) => [row.name, row.detail])).toEqual([
      ['Alpha FC', '4 top-three finishes'],
      ['Bravo Town', '4 top-three finishes'],
      ['Charlie City', '1 top-three finish'],
    ]);
    expect(profile.longestStays[0]).toMatchObject({
      name: 'Alpha FC',
      count: 3,
      startSeason: 2020,
      endSeason: 2022,
      detail: '3 seasons (2020-2022)',
    });
    expect(profile.longestActiveStays[0]).toMatchObject({
      name: 'Alpha FC',
      count: 3,
      startSeason: 2020,
      endSeason: 2022,
    });
  });

  it('builds season competitiveness gaps in chronological order', () => {
    const profile = buildTierProfileData(fixtureEntries(), 'tier1', (teamId) => teams[teamId]);

    expect(
      profile.seasonCompetitiveness.map((row) => ({
        season: row.season,
        championName: row.championName,
        runnerUpName: row.runnerUpName,
        titleGap: row.titleGap,
        midTableGap: row.midTableGap,
        fullTableSpread: row.fullTableSpread,
      }))
    ).toEqual([
      {
        season: 1975,
        championName: 'Alpha FC',
        runnerUpName: 'Bravo Town',
        titleGap: 0,
        midTableGap: 0,
        fullTableSpread: 0,
      },
      {
        season: 2020,
        championName: 'Alpha FC',
        runnerUpName: 'Bravo Town',
        titleGap: 0,
        midTableGap: 44,
        fullTableSpread: 44,
      },
      {
        season: 2021,
        championName: 'Bravo Town',
        runnerUpName: 'Alpha FC',
        titleGap: 7,
        midTableGap: 7,
        fullTableSpread: 46,
      },
      {
        season: 2022,
        championName: 'Alpha FC',
        runnerUpName: 'Bravo Town',
        titleGap: 0,
        midTableGap: 0,
        fullTableSpread: 0,
      },
    ]);
  });

  it('counts unique clubs by decade in the selected tier', () => {
    const profile = buildTierProfileData(fixtureEntries(), 'tier1', (teamId) => teams[teamId]);

    expect(profile.uniqueClubsByDecade).toEqual([
      {
        decade: 1970,
        label: '1970s',
        uniqueClubCount: 2,
        seasons: 1,
      },
      {
        decade: 2020,
        label: '2020s',
        uniqueClubCount: 5,
        seasons: 3,
      },
    ]);
  });
});

function fixtureEntries(): LeagueTableEntry[] {
  return [
    row(1975, 'tier1', 1, 1, 50, 60, 30, false, false),
    row(1975, 'tier1', 2, 2, 50, 70, 40, false, false),
    row(2020, 'tier1', 1, 1, 82, 76, 34, false, false),
    row(2020, 'tier1', 2, 2, 82, 68, 26, false, false),
    row(2020, 'tier1', 4, 3, 38, 42, 55, false, false),
    row(2020, 'tier1', 5, 4, 38, 36, 60, true, false),
    row(2020, 'tier2', 3, 1, 84, 74, 35, false, true),
    row(2020, 'tier2', 4, 2, 82, 68, 40, false, true),
    row(2020, 'tier2', 5, 3, 82, 64, 42, false, false),
    row(2021, 'tier1', 2, 1, 90, 88, 25, false, false),
    row(2021, 'tier1', 1, 2, 83, 70, 30, false, false),
    row(2021, 'tier1', 3, 3, 44, 52, 49, false, false),
    row(2021, 'tier2', 3, 1, 86, 79, 30, false, true),
    row(2022, 'tier1', 1, 1, 86, 75, 35, false, false),
    row(2022, 'tier1', 2, 2, 86, 75, 35, false, false),
  ];
}

function row(
  season: number,
  tier: string,
  teamId: number,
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
    teamId,
    clubId: `${teamsForFixture[teamId]} id`,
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

const teamsForFixture: Record<number, string> = {
  1: 'alpha',
  2: 'bravo',
  3: 'charlie',
  4: 'delta',
  5: 'echo',
};
