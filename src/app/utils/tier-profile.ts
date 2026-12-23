import { competitionLevel, historicalProfileTier } from './competition-level';
import type { LeagueTableEntry, Team } from '@app/store/league.models';

export interface TierClubTotal {
  key: string;
  name: string;
  clubId: string | null;
  count: number;
  detail: string;
}

export interface TierRaceRow {
  tier: string;
  season: number;
  gap: number;
  tieBreakerGap: number | null;
  primaryName: string;
  primaryClubId: string | null;
  secondaryName: string;
  secondaryClubId: string | null;
  detail: string;
}

export interface TierNotableSeason {
  tier: string;
  season: number;
  label: string;
  value: string;
  teamName: string;
  clubId: string | null;
}

export interface TierSeasonChurn {
  tier: string;
  season: number;
  promotedIn: number;
  relegatedOut: number;
  totalMovement: number;
}

export interface TierSeasonCompetitiveness {
  tier: string;
  season: number;
  teamCount: number;
  championName: string;
  championClubId: string | null;
  runnerUpName: string;
  runnerUpClubId: string | null;
  medianName: string;
  medianClubId: string | null;
  lastName: string;
  lastClubId: string | null;
  titleGap: number;
  midTableGap: number;
  fullTableSpread: number;
}

export interface TierDecadeClubCount {
  decade: number;
  label: string;
  uniqueClubCount: number;
  seasons: number;
}

export interface TierDominanceRun {
  key: string;
  name: string;
  clubId: string | null;
  count: number;
  startSeason: number;
  endSeason: number;
  detail: string;
}

export interface TierProfileData {
  tier: string;
  seasons: number[];
  latestSeason: number | null;
  latestTier: string;
  uniqueClubCount: number;
  totalRows: number;
  sourceTiers: string[];
  promotionInCount: number;
  relegationOutCount: number;
  mostSeasons: TierClubTotal[];
  mostTitles: TierClubTotal[];
  mostTopThreeFinishes: TierClubTotal[];
  longestStays: TierDominanceRun[];
  longestActiveStays: TierDominanceRun[];
  mostPromotionsIn: TierClubTotal[];
  mostRelegationsOut: TierClubTotal[];
  closeTitleRaces: TierRaceRow[];
  closeSurvivalRaces: TierRaceRow[];
  closePromotionRaces: TierRaceRow[];
  notableSeasons: TierNotableSeason[];
  seasonCompetitiveness: TierSeasonCompetitiveness[];
  uniqueClubsByDecade: TierDecadeClubCount[];
  churnSeasons: TierSeasonChurn[];
}

type TeamLookup = (teamId: number) => Team | undefined;

export interface TierProfileBuildOptions {
  leaderLimit?: number;
  raceLimit?: number;
  runLimit?: number;
  churnLimit?: number;
}

interface RaceTieBreaker {
  gap: number | null;
  label: string;
  levelLabel: string;
}

export function buildTierProfileData(
  entries: readonly LeagueTableEntry[],
  tier: string,
  getTeamById: TeamLookup,
  options: TierProfileBuildOptions = {}
): TierProfileData {
  const targetEntries = entries.filter(
    (entry) => historicalProfileTier(entry.season, entry.tier) === tier
  );
  const seasonTables = groupSeasonTables(targetEntries);
  // Promotions feed a level from every parallel division immediately below it.
  const sourceEntries = entries.filter(
    ({ season, tier: source }) =>
      seasonTables.has(season) &&
      competitionLevel(season, source) === competitionLevel(season, tier) + 1
  );
  const sourceSeasonTables = groupSeasonTables(sourceEntries);
  const seasons = Array.from(seasonTables.keys()).sort((a, b) => a - b);
  const latestSeason = seasons.at(-1) ?? null;
  const tables = divisionTables(seasonTables);
  const clubKeys = new Set(targetEntries.map((entry) => clubKey(entry)));
  const leaderLimit = options.leaderLimit ?? 8;
  const raceLimit = options.raceLimit ?? 6;
  const runLimit = options.runLimit ?? 6;
  const churnLimit = options.churnLimit ?? 6;

  return {
    tier,
    seasons,
    latestSeason,
    latestTier: latestSeason ? seasonTables.get(latestSeason)![0].tier : tier,
    uniqueClubCount: clubKeys.size,
    totalRows: targetEntries.length,
    sourceTiers: [...new Set(sourceEntries.map((entry) => entry.tier))],
    promotionInCount: sourceEntries.filter((entry) => entry.wasPromoted).length,
    relegationOutCount: targetEntries.filter((entry) => entry.wasRelegated).length,
    mostSeasons: rankClubTotals(targetEntries, getTeamById, () => true, 'seasons', leaderLimit),
    mostTitles: rankClubTotals(
      targetEntries,
      getTeamById,
      (entry) => entry.played > 0 && entry.pos === 1,
      'titles',
      leaderLimit
    ),
    mostTopThreeFinishes: rankClubTotals(
      targetEntries,
      getTeamById,
      (entry) => entry.played > 0 && entry.pos <= 3,
      'top-three finishes',
      leaderLimit
    ),
    longestStays: longestContinuousStays(targetEntries, seasons, getTeamById, false, runLimit),
    longestActiveStays: longestContinuousStays(targetEntries, seasons, getTeamById, true, runLimit),
    mostPromotionsIn: sourceEntries.length
      ? rankClubTotals(
          sourceEntries,
          getTeamById,
          (entry) => entry.wasPromoted,
          'promotions',
          leaderLimit
        )
      : [],
    mostRelegationsOut: rankClubTotals(
      targetEntries,
      getTeamById,
      (entry) => entry.wasRelegated,
      'relegations',
      leaderLimit
    ),
    closeTitleRaces: closeTitleRaces(tables, getTeamById, raceLimit),
    closeSurvivalRaces: closeSurvivalRaces(tables, getTeamById, raceLimit),
    closePromotionRaces: closePromotionRaces(
      divisionTables(sourceSeasonTables),
      getTeamById,
      raceLimit
    ),
    notableSeasons: notableSeasons(tables, getTeamById),
    seasonCompetitiveness: seasonCompetitiveness(tables, getTeamById),
    uniqueClubsByDecade: uniqueClubsByDecade(targetEntries),
    churnSeasons: churnSeasons(seasonTables, sourceSeasonTables, churnLimit),
  };
}

function rankClubTotals(
  entries: readonly LeagueTableEntry[],
  getTeamById: TeamLookup,
  include: (entry: LeagueTableEntry) => boolean,
  noun: string,
  limit: number
): TierClubTotal[] {
  const counts = new Map<string, { entry: LeagueTableEntry; count: number }>();

  entries.filter(include).forEach((entry) => {
    const key = clubKey(entry);
    const current = counts.get(key);
    counts.set(key, {
      entry,
      count: (current?.count ?? 0) + 1,
    });
  });

  const ranked = Array.from(counts.values())
    .map(({ entry, count }) => ({
      key: clubKey(entry),
      name: getTeamById(entry.teamId)?.name ?? 'Unknown',
      clubId: entry.clubId,
      count,
      detail: `${count} ${count === 1 ? singularNoun(noun) : noun}`,
    }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  return leadingRows(ranked, limit);
}

function singularNoun(noun: string): string {
  return noun.endsWith('finishes') ? noun.replace(/finishes$/, 'finish') : noun.replace(/s$/, '');
}

function longestContinuousStays(
  entries: readonly LeagueTableEntry[],
  seasons: readonly number[],
  getTeamById: TeamLookup,
  activeOnly: boolean,
  limit: number
): TierDominanceRun[] {
  const latestSeason = seasons.at(-1);
  const entriesByClub = new Map<string, LeagueTableEntry[]>();

  entries.forEach((entry) => {
    const key = clubKey(entry);
    entriesByClub.set(key, [...(entriesByClub.get(key) ?? []), entry]);
  });

  const ranked = Array.from(entriesByClub.values())
    .flatMap((clubEntries) => {
      const uniqueEntries = uniqueSeasonEntries(clubEntries).sort((a, b) => a.season - b.season);
      const runs: TierDominanceRun[] = [];
      let runStart = uniqueEntries[0];
      let previous = uniqueEntries[0];
      let count = uniqueEntries[0] ? 1 : 0;

      uniqueEntries.slice(1).forEach((entry) => {
        if (isContinuousSeason(previous.season, entry.season)) {
          previous = entry;
          count += 1;
          return;
        }

        if (runStart && previous) {
          runs.push(dominanceRun(runStart, previous, count, getTeamById));
        }
        runStart = entry;
        previous = entry;
        count = 1;
      });

      if (runStart && previous) {
        runs.push(dominanceRun(runStart, previous, count, getTeamById));
      }

      return activeOnly ? runs.filter((run) => run.endSeason === latestSeason) : runs;
    })
    .sort(
      (a, b) =>
        b.count - a.count ||
        b.endSeason - a.endSeason ||
        a.startSeason - b.startSeason ||
        a.name.localeCompare(b.name)
    );
  return leadingRows(ranked, limit);
}

// Never split first place across the display cutoff. Retain a runner-up for the preview.
export function leadingRows<T extends { count: number }>(rows: readonly T[], limit: number): T[] {
  if (limit <= 0) return [];
  const next = rows.findIndex((row) => row.count < rows[0].count);
  return rows.slice(0, next < 0 ? rows.length : Math.max(limit, next + 1));
}

function uniqueSeasonEntries(entries: readonly LeagueTableEntry[]): LeagueTableEntry[] {
  return Array.from(
    entries
      .slice()
      .sort(byPosition)
      .reduce(
        (bySeason, entry) => bySeason.set(entry.season, entry),
        new Map<number, LeagueTableEntry>()
      )
      .values()
  );
}

function isContinuousSeason(previousSeason: number, currentSeason: number): boolean {
  return (
    currentSeason === previousSeason + 1 ||
    (previousSeason === 1914 && currentSeason === 1919) ||
    (previousSeason === 1938 && currentSeason === 1946)
  );
}

function dominanceRun(
  startEntry: LeagueTableEntry,
  endEntry: LeagueTableEntry,
  count: number,
  getTeamById: TeamLookup
): TierDominanceRun {
  return {
    key: `${clubKey(startEntry)}:${startEntry.season}:${endEntry.season}`,
    name: getTeamById(endEntry.teamId)?.name ?? 'Unknown',
    clubId: endEntry.clubId,
    count,
    startSeason: startEntry.season,
    endSeason: endEntry.season,
    detail: `${count} ${count === 1 ? 'season' : 'seasons'} (${seasonRange(startEntry.season, endEntry.season)})`,
  };
}

function seasonRange(startSeason: number, endSeason: number): string {
  return startSeason === endSeason ? String(startSeason) : `${startSeason}-${endSeason}`;
}

function closeTitleRaces(
  tables: readonly DivisionTable[],
  getTeamById: TeamLookup,
  limit: number
): TierRaceRow[] {
  return tables
    .flatMap(({ season, table: sorted }) => {
      const champion = sorted[0];
      const runnerUp = sorted[1];
      if (!champion || !runnerUp) {
        return [];
      }

      return [raceRow(season, champion, runnerUp, champion.points - runnerUp.points, getTeamById)];
    })
    .sort(byClosestRace)
    .slice(0, limit);
}

function closeSurvivalRaces(
  tables: readonly DivisionTable[],
  getTeamById: TeamLookup,
  limit: number
): TierRaceRow[] {
  return tables
    .flatMap(({ season, table: sorted }) => {
      const firstRelegated = sorted.filter((entry) => entry.wasRelegated).sort(byPosition)[0];
      if (!firstRelegated) {
        return [];
      }

      const lastSafe = sorted.find((entry) => entry.pos === firstRelegated.pos - 1);
      if (!lastSafe) {
        return [];
      }

      return [
        raceRow(
          season,
          lastSafe,
          firstRelegated,
          lastSafe.points - firstRelegated.points,
          getTeamById
        ),
      ];
    })
    .sort(byClosestRace)
    .slice(0, limit);
}

function closePromotionRaces(
  tables: readonly DivisionTable[],
  getTeamById: TeamLookup,
  limit: number
): TierRaceRow[] {
  return tables
    .flatMap(({ season, table: sorted }) => {
      const promoted = sorted.filter((entry) => entry.wasPromoted).sort(byPosition);
      const lastPromoted = promoted.at(-1);
      if (!lastPromoted) {
        return [];
      }

      const firstOutside = sorted.find((entry) => entry.pos === lastPromoted.pos + 1);
      if (!firstOutside) {
        return [];
      }

      return [
        raceRow(
          season,
          lastPromoted,
          firstOutside,
          lastPromoted.points - firstOutside.points,
          getTeamById
        ),
      ];
    })
    .sort(byClosestRace)
    .slice(0, limit);
}

function notableSeasons(
  tables: readonly DivisionTable[],
  getTeamById: TeamLookup
): TierNotableSeason[] {
  // Award each tied mark, retaining its own season and division for the table link.
  const records = new Map<string, { score: number; rows: TierNotableSeason[] }>();
  function consider(label: string, score: number, value: string, entry: LeagueTableEntry) {
    const best = records.get(label);
    if (best && best.score > score) return;
    const row = notableRow(entry.season, label, value, entry, getTeamById);
    if (best?.score === score) best.rows.push(row);
    else records.set(label, { score, rows: [row] });
  }

  for (const { table } of tables) {
    const [champion, runnerUp] = table;
    if (champion && runnerUp) {
      const margin = champion.points - runnerUp.points;
      consider('Biggest title margin', margin, margin + ' pts', champion);
    }
    for (const entry of table) {
      const gd = entry.goalDifference ?? entry.goalsFor - entry.goalsAgainst;
      consider('Best goal difference', gd, String(gd), entry);
      consider('Most goals scored', entry.goalsFor, String(entry.goalsFor), entry);
      consider('Fewest goals against', -entry.goalsAgainst, String(entry.goalsAgainst), entry);
    }
  }
  return Array.from(records.values()).flatMap(({ rows }) => rows);
}

function churnSeasons(
  seasonTables: ReadonlyMap<number, LeagueTableEntry[]>,
  sourceSeasonTables: ReadonlyMap<number, LeagueTableEntry[]>,
  limit: number
): TierSeasonChurn[] {
  return Array.from(seasonTables.entries())
    .map(([season, table]) => {
      const promotedIn = (sourceSeasonTables.get(season) ?? []).filter(
        (entry) => entry.wasPromoted
      ).length;
      const relegatedOut = table.filter((entry) => entry.wasRelegated).length;

      return {
        season,
        tier: table[0].tier,
        promotedIn,
        relegatedOut,
        totalMovement: promotedIn + relegatedOut,
      };
    })
    .sort((a, b) => b.totalMovement - a.totalMovement || b.season - a.season)
    .slice(0, limit);
}

function seasonCompetitiveness(
  tables: readonly DivisionTable[],
  getTeamById: TeamLookup
): TierSeasonCompetitiveness[] {
  return tables
    .flatMap(({ season, table: sorted }) => {
      const champion = sorted[0];
      const runnerUp = sorted[1];
      const median = sorted[Math.floor(sorted.length / 2)];
      const last = sorted.at(-1);

      if (!champion || !runnerUp || !median || !last) {
        return [];
      }

      return [
        {
          season,
          tier: champion.tier,
          teamCount: sorted.length,
          championName: getTeamById(champion.teamId)?.name ?? 'Unknown',
          championClubId: champion.clubId,
          runnerUpName: getTeamById(runnerUp.teamId)?.name ?? 'Unknown',
          runnerUpClubId: runnerUp.clubId,
          medianName: getTeamById(median.teamId)?.name ?? 'Unknown',
          medianClubId: median.clubId,
          lastName: getTeamById(last.teamId)?.name ?? 'Unknown',
          lastClubId: last.clubId,
          titleGap: Math.max(0, champion.points - runnerUp.points),
          midTableGap: Math.max(0, champion.points - median.points),
          fullTableSpread: Math.max(0, champion.points - last.points),
        },
      ];
    })
    .sort((a, b) => a.season - b.season);
}

function uniqueClubsByDecade(entries: readonly LeagueTableEntry[]): TierDecadeClubCount[] {
  const byDecade = new Map<number, { seasons: Set<number>; clubs: Set<string> }>();

  entries.forEach((entry) => {
    const decade = Math.floor(entry.season / 10) * 10;
    const group = byDecade.get(decade) ?? { seasons: new Set<number>(), clubs: new Set<string>() };
    group.seasons.add(entry.season);
    group.clubs.add(clubKey(entry));
    byDecade.set(decade, group);
  });

  return Array.from(byDecade.entries())
    .map(([decade, group]) => ({
      decade,
      label: `${decade}s`,
      uniqueClubCount: group.clubs.size,
      seasons: group.seasons.size,
    }))
    .sort((a, b) => a.decade - b.decade);
}

function groupSeasonTables(entries: readonly LeagueTableEntry[]): Map<number, LeagueTableEntry[]> {
  const groups = new Map<number, LeagueTableEntry[]>();
  entries.forEach((entry) => {
    groups.set(entry.season, [...(groups.get(entry.season) ?? []), entry]);
  });
  return groups;
}

interface DivisionTable {
  season: number;
  table: LeagueTableEntry[];
}

// Movement totals span divisions, but a race or point gap belongs to one played table.
function divisionTables(seasons: ReadonlyMap<number, LeagueTableEntry[]>): DivisionTable[] {
  const tables: DivisionTable[] = [];
  for (const [season, entries] of seasons) {
    const divisions = new Map<string, LeagueTableEntry[]>();
    for (const entry of entries) {
      if (entry.played <= 0) continue;
      const table = divisions.get(entry.tier) ?? [];
      table.push(entry);
      divisions.set(entry.tier, table);
    }
    for (const table of divisions.values()) {
      tables.push({ season, table: table.sort(byPosition) });
    }
  }
  return tables;
}

function byPosition(a: LeagueTableEntry, b: LeagueTableEntry): number {
  return a.pos - b.pos;
}

function byClosestRace(a: TierRaceRow, b: TierRaceRow): number {
  return (
    a.gap - b.gap ||
    (a.tieBreakerGap ?? Number.POSITIVE_INFINITY) - (b.tieBreakerGap ?? Number.POSITIVE_INFINITY) ||
    b.season - a.season
  );
}

function raceRow(
  season: number,
  primary: LeagueTableEntry,
  secondary: LeagueTableEntry,
  gap: number,
  getTeamById: TeamLookup
): TierRaceRow {
  const tieBreakerGap = raceTieBreakerGap(primary, secondary, gap);

  return {
    season,
    tier: primary.tier,
    gap,
    tieBreakerGap,
    primaryName: getTeamById(primary.teamId)?.name ?? 'Unknown',
    primaryClubId: primary.clubId,
    secondaryName: getTeamById(secondary.teamId)?.name ?? 'Unknown',
    secondaryClubId: secondary.clubId,
    detail: raceDetail(primary, secondary, gap),
  };
}

function raceDetail(
  primary: LeagueTableEntry,
  secondary: LeagueTableEntry,
  pointGap: number
): string {
  const normalizedPointGap = Math.max(0, pointGap);
  if (normalizedPointGap > 0) {
    return `${normalizedPointGap} ${normalizedPointGap === 1 ? 'pt' : 'pts'}`;
  }

  const tieBreaker = raceTieBreaker(primary, secondary, pointGap);
  if (tieBreaker) {
    return tieBreaker.gap === null
      ? `${tieBreaker.levelLabel} / ${tieBreaker.label}`
      : `${tieBreaker.levelLabel} / +${formatTieBreakerGap(tieBreaker.gap)} ${tieBreaker.label}`;
  }

  return `${levelPointsLabel()} / tie-breaker`;
}

function raceTieBreakerGap(
  primary: LeagueTableEntry,
  secondary: LeagueTableEntry,
  pointGap: number
): number | null {
  return raceTieBreaker(primary, secondary, pointGap)?.gap ?? null;
}

function raceTieBreaker(
  primary: LeagueTableEntry,
  secondary: LeagueTableEntry,
  pointGap: number
): RaceTieBreaker | null {
  if (pointGap !== 0) {
    return null;
  }

  if (usesGoalAverageTieBreaker(primary.season)) {
    return goalAverageTieBreaker(primary, secondary);
  }

  const goalDifferenceTieBreaker = goalDifferenceAndGoalsTieBreaker(primary, secondary);
  if (goalDifferenceTieBreaker) {
    return goalDifferenceTieBreaker;
  }

  if (usesHeadToHeadTieBreaker(primary.season)) {
    return {
      gap: null,
      label: 'head-to-head or playoff',
      levelLabel: 'level on points, GD, and goals scored',
    };
  }

  return null;
}

function goalAverageTieBreaker(
  primary: LeagueTableEntry,
  secondary: LeagueTableEntry
): RaceTieBreaker | null {
  const primaryGoalAverage = goalAverage(primary);
  const secondaryGoalAverage = goalAverage(secondary);
  if (primaryGoalAverage === null || secondaryGoalAverage === null) {
    return null;
  }

  const goalAverageGap = Math.abs(primaryGoalAverage - secondaryGoalAverage);
  if (goalAverageGap > 0) {
    return {
      gap: goalAverageGap,
      label: 'goal average',
      levelLabel: levelPointsLabel(),
    };
  }

  return null;
}

function goalDifferenceAndGoalsTieBreaker(
  primary: LeagueTableEntry,
  secondary: LeagueTableEntry
): RaceTieBreaker | null {
  if (primary.goalDifference !== null && secondary.goalDifference !== null) {
    const goalDifferenceGap = Math.abs(primary.goalDifference - secondary.goalDifference);
    if (goalDifferenceGap > 0) {
      return {
        gap: goalDifferenceGap,
        label: 'GD',
        levelLabel: levelPointsLabel(),
      };
    }

    const goalsScoredGap = Math.abs(primary.goalsFor - secondary.goalsFor);
    if (goalsScoredGap > 0) {
      return {
        gap: goalsScoredGap,
        label: 'goals scored',
        levelLabel: 'level on points and GD',
      };
    }
  }

  return null;
}

function goalAverage(entry: LeagueTableEntry): number | null {
  if (entry.goalAverage !== null) {
    return entry.goalAverage;
  }

  return entry.goalsAgainst === 0 ? null : entry.goalsFor / entry.goalsAgainst;
}

function usesGoalAverageTieBreaker(season: number): boolean {
  return season <= 1975;
}

function usesHeadToHeadTieBreaker(season: number): boolean {
  return season >= 2019;
}

function formatTieBreakerGap(value: number): string {
  return Number.isInteger(value)
    ? String(value)
    : value.toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
}

function levelPointsLabel(): string {
  return 'level on points';
}

function notableRow(
  season: number,
  label: string,
  value: string,
  entry: LeagueTableEntry,
  getTeamById: TeamLookup
): TierNotableSeason {
  return {
    season,
    tier: entry.tier,
    label,
    value,
    teamName: getTeamById(entry.teamId)?.name ?? 'Unknown',
    clubId: entry.clubId,
  };
}

function clubKey(entry: LeagueTableEntry): string {
  return entry.clubId ?? `team:${entry.teamId}`;
}
