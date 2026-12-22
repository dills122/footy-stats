/** A table's public route key can be a regional slot, not its position in the pyramid. */
export function competitionLevel(season: number, tier: string): number {
  if (tier === 'tier4' && season >= 1921 && season <= 1957) return 3;
  if (tier === 'tier7' && season >= 2004) return 6;
  return Number(/^tier(\d+)/.exec(tier)?.[1] ?? 99);
}

export function isCompetitionKey(key: string): boolean {
  return /^tier\d+(?:-[a-z0-9]+)*$/.test(key);
}
