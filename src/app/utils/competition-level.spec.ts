import { competitionLevel } from './competition-level';

describe('competitionLevel', () => {
  it.each([
    [1921, 'tier3', 3],
    [1957, 'tier4', 3],
    [1958, 'tier4', 4],
    [1979, 'tier6-southern-midland', 6],
    [2004, 'tier7', 6],
    [2025, 'tier6', 6],
    [2025, 'tier7', 6],
  ] as const)('maps %s %s to pyramid level %s', (season, key, level) => {
    expect(competitionLevel(season, key)).toBe(level);
  });
});
