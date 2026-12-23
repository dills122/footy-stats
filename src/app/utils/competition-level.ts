/** A table's public route key can be a regional slot, not its position in the pyramid. */
export function competitionLevel(season: number, tier: string): number {
  if (tier === 'tier4' && regionalThirdDivision(season)) return 3;
  if (tier === 'tier7' && season >= 2004) return 6;
  return Number(/^tier(\d+)/.exec(tier)?.[1] ?? 99);
}

export function isCompetitionKey(key: string): boolean {
  return /^tier\d+(?:-[a-z0-9]+)*$/.test(key);
}

export function regionalThirdDivision(season: number): boolean {
  return season >= 1921 && season <= 1957;
}

export function divisionSeasonLabel(season: number, tier: string): string {
  if (regionalThirdDivision(season)) {
    if (tier === 'tier3') return season + ' North';
    if (tier === 'tier4') return season + ' South';
  }
  return String(season);
}

/** South occupied the fourth archive slot before a fourth level existed. */
export function historicalProfileTier(season: number, tier: string): string {
  return tier === 'tier4' && competitionLevel(season, tier) === 3 ? 'tier3' : tier;
}

const levelLabels: Record<number, string> = {
  1: 'Top flight',
  2: 'Second tier',
  3: 'Third tier',
  4: 'Fourth tier',
  5: 'Fifth tier',
  6: 'Sixth tier',
};

export function historicalLevelLabel(level: number): string {
  return levelLabels[level] ?? `Tier ${level}`;
}

export function historicalProfileLabel(tier: string, competitionName: string): string {
  if (tier.includes('-')) return competitionName;
  if (tier === 'tier6') return 'Sixth tier North';
  if (tier === 'tier7') return 'Sixth tier South';
  return historicalLevelLabel(Number(tier.slice(4)));
}
