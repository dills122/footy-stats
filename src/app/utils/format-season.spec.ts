import { formatSeason } from './format-season';

describe('formatSeason', () => {
  it.each([
    [1888, '1888/89'],
    [1999, '1999/00'],
    [2000, '2000/01'],
    [2025, '2025/26'],
  ] as const)('labels the season starting in %i', (year, label) => {
    expect(formatSeason(year)).toBe(label);
  });
});
