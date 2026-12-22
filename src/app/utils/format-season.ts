/** A season key is the starting year, including at century boundaries. */
export function formatSeason(year: number): string {
  return `${year}/${String((year + 1) % 100).padStart(2, '0')}`;
}
