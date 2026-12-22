import type { LeagueTableEntry } from '@app/store/league.models';
import type { SeasonsDocument } from '@app/store/services/data-bundle.models';

type ArchiveRow = Omit<LeagueTableEntry, 'teamId' | 'clubId' | 'season' | 'tier'> & {
  team: string;
};
interface Competition {
  rows: ArchiveRow[];
  title?: string;
}
export type ArchiveTables = Map<number, Map<string, Competition>>;

interface SourceTable {
  table?: unknown;
  metadata?: { title?: string; divisionKey?: string; divisionCount?: number; structure?: string };
  divisions?: SourceTable[];
}

// The old archive assigned separate URL slots to the North and South tables.
// Other parallel competitions need stable identities even when the source order changes.
function competitionKey(tier: string, division: string): string {
  if (tier === 'tier3' || tier === 'tier6') {
    if (division === 'north') return tier;
    if (division === 'south') return tier === 'tier3' ? 'tier4' : 'tier7';
  }
  return tier + '-' + division;
}

export function readArchiveTables(document: SeasonsDocument): ArchiveTables {
  const archive: ArchiveTables = new Map();
  let hasRows = false;
  for (const [year, season] of Object.entries(document.seasons)) {
    if (!/^\d{4}$/.test(year) || !season || typeof season !== 'object' || Array.isArray(season)) {
      throw new Error('Invalid archive season.');
    }
    // Retain seasonInfo-only years, including wartime suspensions.
    const competitions = new Map<string, Competition>();
    archive.set(Number(year), competitions);

    for (const [tier, source] of Object.entries(season)) {
      if (tier === 'seasonInfo') continue;
      const group: SourceTable = Array.isArray(source) ? { table: source } : source;
      const invalid = () => new Error(`Invalid archive table for ${year} ${tier}.`);
      if (!/^tier\d+$/.test(tier) || !group) throw invalid();
      const { divisions, metadata } = group;
      if (
        divisions !== undefined ||
        metadata?.divisionCount !== undefined ||
        metadata?.structure === 'parallel-leagues'
      ) {
        if (
          !Array.isArray(divisions) ||
          !divisions.length ||
          (metadata?.divisionCount !== undefined && metadata.divisionCount !== divisions.length) ||
          (group.table !== undefined && (!Array.isArray(group.table) || group.table.length))
        ) {
          throw invalid();
        }
      }

      for (const table of divisions ?? [group]) {
        const rows = table?.table;
        const title = table?.metadata?.title;
        if (
          (title !== undefined && typeof title !== 'string') ||
          !Array.isArray(rows) ||
          rows.some((row) => typeof row?.team !== 'string' || !row.team.trim())
        ) {
          throw invalid();
        }
        let key = tier;
        if (divisions) {
          const division = table.metadata?.divisionKey;
          if (
            typeof division !== 'string' ||
            !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(division) ||
            !rows.length ||
            !title?.trim()
          ) {
            throw invalid();
          }
          key = competitionKey(tier, division);
        }
        if (competitions.has(key)) throw invalid();
        competitions.set(key, { rows, title });
        hasRows ||= rows.length > 0;
      }
    }
  }
  if (!hasRows) throw new Error('The archive has no standings.');
  return archive;
}
