import { patchState, signalStore, withMethods, withState } from '@ngrx/signals';
import { type ArchiveTables, readArchiveTables } from '@app/utils/archive-tables';
import { seasonCompetitionName } from '@app/utils/league-system-history';
import type { LeagueState, LeagueTableEntry, Team } from './league.models';
import type { SeasonsDocument } from './services/data-bundle.models';

type ClubIdResolver = (teamName: string, season: number) => string | null;

export const LeagueStore = signalStore(
  { providedIn: 'root' },
  withState<LeagueState>({
    teams: {},
    tables: [],
    seasons: [],
  }),
  withMethods((store) => {
    let seasonIndex = new Map<number, LeagueTableEntry[]>();
    let seasonTierIndex = new Map<string, LeagueTableEntry[]>();
    let competitionTitles = new Map<string, string>();
    let teamEntriesIndex = new Map<number, LeagueTableEntry[]>();
    let clubEntriesIndex = new Map<string, LeagueTableEntry[]>();
    let seasonTiersIndex: { season: number; tiers: string[] }[] = [];

    return {
      hydrate(rawData: SeasonsDocument, resolveClubId?: ClubIdResolver) {
        this.hydrateTables(readArchiveTables(rawData), resolveClubId);
      },
      hydrateTables(archive: ArchiveTables, resolveClubId?: ClubIdResolver) {
        let nextTeamId = 1;
        const teamsMap: Record<string, number> = Object.create(null);
        const clubIdsByTeamId = new Map<number, Set<string>>();
        const tables: LeagueTableEntry[] = [];
        const seasons: number[] = [];
        const titles = new Map<string, string>();

        archive.forEach((competitions, year) => {
          seasons.push(year);
          competitions.forEach(({ rows: tableRows, title }, tierName) => {
            if (typeof title === 'string') {
              titles.set(`${year}:${tierName}`, title);
            }

            tableRows.forEach((row) => {
              let teamId = teamsMap[row.team];
              if (!teamId) {
                teamId = nextTeamId++;
                teamsMap[row.team] = teamId;
              }
              const clubId = resolveClubId?.(row.team, year) ?? null;
              if (clubId) {
                if (!clubIdsByTeamId.has(teamId)) {
                  clubIdsByTeamId.set(teamId, new Set());
                }
                clubIdsByTeamId.get(teamId)!.add(clubId);
              }

              // Calculate goalDifference if not provided
              const goalDifference =
                row.goalDifference ??
                (typeof row.goalsFor === 'number' && typeof row.goalsAgainst === 'number'
                  ? row.goalsFor - row.goalsAgainst
                  : null);

              tables.push({
                season: year,
                tier: tierName,
                teamId,
                clubId,
                pos: row.pos,
                played: row.played,
                won: row.won,
                drawn: row.drawn,
                lost: row.lost,
                goalsFor: row.goalsFor,
                goalsAgainst: row.goalsAgainst,
                goalDifference,
                goalAverage: row.goalAverage,
                points: row.points,
                notes: row.notes,
                wasRelegated: row.wasRelegated,
                wasPromoted: row.wasPromoted,
                isExpansionTeam: row.isExpansionTeam,
                wasReElected: row.wasReElected,
                wasReprieved: row.wasReprieved,
              });
            });
          });
        });

        // Build teams object
        const teams: Record<number, Team> = {};
        Object.entries(teamsMap).forEach(([name, id]) => {
          teams[id] = { id, name, clubIds: Array.from(clubIdsByTeamId.get(id) ?? []).sort() };
        });

        seasonIndex = new Map<number, LeagueTableEntry[]>();
        seasonTierIndex = new Map<string, LeagueTableEntry[]>();
        competitionTitles = titles;
        teamEntriesIndex = new Map<number, LeagueTableEntry[]>();
        clubEntriesIndex = new Map<string, LeagueTableEntry[]>();
        const seasonTiersMap = new Map<number, Set<string>>();

        tables.forEach((entry) => {
          if (!seasonIndex.has(entry.season)) {
            seasonIndex.set(entry.season, []);
          }
          seasonIndex.get(entry.season)!.push(entry);

          const seasonTierKey = `${entry.season}:${entry.tier}`;
          if (!seasonTierIndex.has(seasonTierKey)) {
            seasonTierIndex.set(seasonTierKey, []);
          }
          seasonTierIndex.get(seasonTierKey)!.push(entry);

          if (!teamEntriesIndex.has(entry.teamId)) {
            teamEntriesIndex.set(entry.teamId, []);
          }
          teamEntriesIndex.get(entry.teamId)!.push(entry);

          if (entry.clubId) {
            if (!clubEntriesIndex.has(entry.clubId)) {
              clubEntriesIndex.set(entry.clubId, []);
            }
            clubEntriesIndex.get(entry.clubId)!.push(entry);
          }

          if (!seasonTiersMap.has(entry.season)) {
            seasonTiersMap.set(entry.season, new Set());
          }
          seasonTiersMap.get(entry.season)!.add(entry.tier);
        });

        seasonTiersIndex = Array.from(seasonTiersMap.entries()).map(([season, tiersSet]) => ({
          season,
          tiers: Array.from(tiersSet).sort(),
        }));

        patchState(store, {
          teams,
          tables,
          seasons,
        });
      },
      getSeasons(): number[] {
        return store.seasons();
      },
      getCompetitionName(season: number, tier: string): string {
        store.tables();
        return seasonCompetitionName(season, tier, competitionTitles.get(`${season}:${tier}`));
      },
      getFullTable(season?: number, tier?: string): LeagueTableEntry[] {
        store.tables();

        if (season && tier) {
          return seasonTierIndex.get(`${season}:${tier}`) ?? [];
        }

        if (season) {
          return seasonIndex.get(season) ?? [];
        }

        if (tier) {
          return store.tables().filter((row) => row.tier === tier);
        }

        return store.tables();
      },
      getSeasonTiers(): { season: number; tiers: string[] }[] {
        store.tables();
        return seasonTiersIndex;
      },
      getTeams(): Team[] {
        return Object.values(store.teams());
      },
      getTeamById(id: number): Team {
        return store.teams()[id];
      },
      getTeamNameById(id: number): string {
        return store.teams()[id]?.name ?? 'Unknown';
      },
      getEntriesByClubId(clubId: string): LeagueTableEntry[] {
        store.tables();
        return clubEntriesIndex.get(clubId) ?? [];
      },
      getSeasonsAndTiersForTeam(teamId: number): { season: number; tier: string }[] {
        store.tables();
        const entries = teamEntriesIndex.get(teamId) ?? [];
        return entries.map((entry) => ({ season: entry.season, tier: entry.tier }));
      },
      getTeamOverview(teamId: number): {
        team: Team;
        seasons: { season: number; tier: string; pos: number }[];
      } {
        store.tables();
        const entries = teamEntriesIndex.get(teamId) ?? [];
        const team = this.getTeamById(teamId);
        const seasons = entries.map((entry) => ({
          season: entry.season,
          tier: entry.tier,
          pos: entry.pos,
        }));
        return {
          team,
          seasons,
        };
      },
      getPromotionRelegationInfo(
        season: number,
        tier: string
      ): { promoted: Team[]; relegated: Team[] } {
        const tableData = this.getFullTable(season, tier);
        let promotedTeams = [];
        let relegatedTeams = [];
        if (!tableData?.length) {
          return { promoted: [], relegated: [] };
        }

        promotedTeams = tier === 'tier1' ? [] : tableData.filter((entry) => entry.wasPromoted);
        relegatedTeams = tableData.filter((entry) => entry.wasRelegated);

        return {
          promoted: promotedTeams.map((entry) => this.getTeamById(entry.teamId)),
          relegated: relegatedTeams.map((entry) => this.getTeamById(entry.teamId)),
        };
      },
    };
  })
);
