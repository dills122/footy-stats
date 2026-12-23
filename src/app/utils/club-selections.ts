import type { LeagueTableEntry, Team } from '@app/store/league.models';
import { getClubIdentityNames } from './club-aliases';

// Team IDs identify spellings. Club IDs identify histories, including when two
// unrelated clubs used the very same name in different seasons.
export function buildClubSelections(
  teams: Team[],
  entries: LeagueTableEntry[],
  clubs: Record<string, { canonicalName: string }> = {}
) {
  const names = new Map(teams.map((team) => [team.id, team.name]));
  const histories = new Map<string, LeagueTableEntry[]>();
  const spells = new Map<number, Map<string, { start: number; end: number }>>();
  for (const row of entries) {
    const key = row.clubId ?? 'legacy:' + getClubIdentityNames(names.get(row.teamId)!)[0];
    if (!histories.has(key)) histories.set(key, []);
    histories.get(key)!.push(row);

    if (!spells.has(row.teamId)) spells.set(row.teamId, new Map());
    const byClub = spells.get(row.teamId)!;
    const period = byClub.get(key);
    byClub.set(key, {
      start: Math.min(period?.start ?? row.season, row.season),
      end: Math.max(period?.end ?? row.season, row.season),
    });
  }

  const options: Team[] = [];
  const identity = new Map<number, string>();
  const latest = new Map<string, { id: number; end: number }>();
  let extraId = -1;
  for (const team of teams) {
    // Keep plain names in existing links pointing to the most recent club.
    // Earlier namesakes get distinct choices. Only the names travel in URLs.
    const periods = [...(spells.get(team.id) ?? [])].sort((a, b) => b[1].end - a[1].end);
    periods.forEach(([key, period], index) => {
      const id = index === 0 ? team.id : extraId--;
      const name = index === 0 ? team.name : `${team.name} (${period.start}–${period.end})`;
      options.push({ id, name, clubIds: team.clubIds.filter((club) => club === key) });
      identity.set(id, key);
      if ((latest.get(key)?.end ?? -1) < period.end) latest.set(key, { id, end: period.end });
    });
  }
  // Some current names never occur verbatim in historical standings.
  const listed = new Set(options.map((team) => team.name));
  for (const [key, club] of Object.entries(clubs)) {
    if (!histories.has(key) || listed.has(club.canonicalName)) continue;
    const id = extraId--;
    options.push({ id, name: club.canonicalName, clubIds: [key] });
    identity.set(id, key);
    listed.add(club.canonicalName);
  }
  options.sort((a, b) => a.name.localeCompare(b.name));
  const optionById = new Map(options.map((team) => [team.id, team]));
  const byId = new Map(options.map(({ id }) => [id, latest.get(identity.get(id)!)!.id]));
  const byName = new Map(options.map(({ name, id }) => [name, byId.get(id)!]));
  return {
    options,
    optionById,
    byId,
    byName,
    entriesFor: (id: number) => histories.get(identity.get(id)!) ?? [],
  };
}
