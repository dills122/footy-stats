import { buildClubDerivedGaps, buildClubDisplayNamePeriods } from './club-identity-ranges';

describe('club identity ranges', () => {
  it('preserves separate observed spells, including a return to an earlier name', () => {
    const periods = [
      { name: 'AFC Bournemouth', startSeason: 2007, endSeason: 2007 },
      { name: 'Bournemouth', startSeason: 2008, endSeason: 2010 },
      { name: 'AFC Bournemouth', startSeason: 2011, endSeason: 2011 },
    ];
    expect(buildClubDisplayNamePeriods(periods)).toMatchObject(periods);
    expect(
      buildClubDisplayNamePeriods([
        { name: 'Club', startSeason: 1910, endSeason: 1914 },
        { name: 'Club', startSeason: 1919, endSeason: 1920 },
      ])
    ).toHaveLength(2);
  });

  it('keeps real metadata gaps separate from wartime suspension gaps', () => {
    expect(
      buildClubDerivedGaps([
        { name: 'Example FC', startSeason: 1910, endSeason: 1914 },
        { name: 'Example FC', startSeason: 1919, endSeason: 1925 },
        { name: 'Example FC', startSeason: 1930, endSeason: 1932 },
      ])
    ).toEqual([
      {
        fromSeason: 1915,
        toSeason: 1918,
        reason: 'First World War',
        isOfficialSuspension: true,
      },
      {
        fromSeason: 1926,
        toSeason: 1929,
        reason: 'No table in this archive',
        isOfficialSuspension: false,
      },
    ]);
  });
});
