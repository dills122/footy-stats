import type { LeagueTableEntry } from '@app/store/league.models';
import { historicalProfileTier } from './competition-level';

// Group by historical profile while leaving each original table key intact for season links.
export function clubCompetitionGroups(entries: readonly LeagueTableEntry[]) {
  const groups = new Map<string, LeagueTableEntry[]>();
  for (const entry of entries) {
    const key = historicalProfileTier(entry.season, entry.tier);
    const group = groups.get(key);
    if (group) group.push(entry);
    else groups.set(key, [entry]);
  }
  return groups;
}
