import type { LeagueTableEntry } from '@app/store/league.models';

// Group by the season-specific identity. A name can belong to different clubs over time.
export function clubDirectoryGroups(rows: readonly LeagueTableEntry[]) {
  const groups = new Map<string | number, LeagueTableEntry[]>();
  for (const row of rows) {
    const key = row.clubId ?? row.teamId;
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  return groups;
}
