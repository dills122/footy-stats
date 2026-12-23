import {
  divisionSeasonLabel,
  historicalProfileLabel,
  isCompetitionKey,
  historicalProfileTier,
  regionalThirdDivision,
} from '@app/utils/competition-level';
import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { DataExportMenu } from '@app/components/data-export-menu/data-export-menu';
import { LeagueStore } from '@app/store/league.store';
import { DataLoaderService } from '@app/store/services/hydrate-store-json';
import {
  buildTierProfileData,
  leadingRows,
  type TierClubTotal,
  type TierDominanceRun,
  type TierRaceRow,
} from '@app/utils/tier-profile';
import type { ExportRow, ExportSummary } from '@app/utils/data-export';

interface EraFilter {
  id: string;
  label: string;
  detail: string;
  start: number | null;
  end: number | null;
  tier1Only?: boolean;
}

interface TierDataNoticeDefinition {
  id: string;
  tiers: readonly string[];
  ranges: readonly SeasonRange[];
  title: string;
  detail: string;
}

interface SeasonRange {
  start: number;
  end: number;
}

interface TierDataNotice {
  id: string;
  title: string;
  detail: string;
  seasonsLabel: string;
}

type RaceSectionId = 'title' | 'survival' | 'promotion';

const ERA_FILTERS: EraFilter[] = [
  {
    id: 'all',
    label: 'All eras',
    detail: 'Full archive',
    start: null,
    end: null,
  },
  {
    id: 'goal-average',
    label: 'Goal average',
    detail: 'Up to 1975',
    start: null,
    end: 1975,
  },
  {
    id: 'gd-goals',
    label: 'GD and goals',
    detail: '1976-2018',
    start: 1976,
    end: 2018,
  },
  {
    id: 'premier-league',
    label: 'Premier League',
    detail: '1992 onward',
    start: 1992,
    end: null,
    tier1Only: true,
  },
  {
    id: 'modern',
    label: 'Modern rules',
    detail: '2019 onward',
    start: 2019,
    end: null,
  },
];

const TIER_DATA_NOTICES: TierDataNoticeDefinition[] = [
  {
    id: 'third-division-regional',
    tiers: ['tier3'],
    ranges: [
      { start: 1921, end: 1938 },
      { start: 1946, end: 1957 },
    ],
    title: 'Regional Third Division data',
    detail:
      'From 1921-22 through 1957-58, the Football League Third Division was split into North and South. Both divisions count towards third-tier records. Races compare clubs within each division. The Fourth Division began in 1958-59.',
  },
  {
    id: 'national-league-regional',
    tiers: ['tier6', 'tier7'],
    ranges: [{ start: 2004, end: 2025 }],
    title: 'Parallel level 6 divisions',
    detail:
      'North and South play at the same level. Both divisions feed the national competition at level 5.',
  },
];

@Component({
  selector: 'app-tier-profile',
  imports: [CommonModule, MatButtonModule, RouterLink, DataExportMenu],
  templateUrl: './tier-profile.html',
  styleUrl: './tier-profile.scss',
})
export class TierProfile {
  private route = inject(ActivatedRoute);
  protected readonly store = inject(LeagueStore);
  private dataLoader = inject(DataLoaderService);
  private paramMap = toSignal(this.route.paramMap, {
    initialValue: this.route.snapshot.paramMap,
  });
  private queryParamMap = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });

  tierId = computed(() => this.paramMap().get('tier') ?? '');
  expandedRaceSections = signal<Record<RaceSectionId, boolean>>({
    title: true,
    survival: false,
    promotion: false,
  });
  hasArchiveData = computed(() => this.store.getFullTable().length > 0);
  showLoadingState = computed(() => !this.hasArchiveData() && this.dataLoader.showLoadingState());
  loadFailed = computed(() => !this.hasArchiveData() && this.dataLoader.loadStatus() === 'error');
  fullProfile = computed(() => {
    const tier = this.tierId();
    if (!isCompetitionKey(tier)) {
      return null;
    }

    const profile = buildTierProfileData(this.store.getFullTable(), tier, (teamId) =>
      this.store.getTeamById(teamId)
    );
    return profile.totalRows ? profile : null;
  });
  availableEraFilters = computed(() => {
    const profile = this.fullProfile();
    if (!profile) {
      return [];
    }

    const seasons = profile.seasons;
    const filters = ERA_FILTERS.filter(
      (filter) =>
        (!filter.tier1Only || this.tierId() === 'tier1') &&
        seasons.some((season) => this.seasonMatchesEra(season, filter))
    );
    const latestSeason = profile.latestSeason;
    if (latestSeason) {
      const recentFilter: EraFilter = {
        id: 'recent',
        label: 'Last 10 seasons',
        detail: `${Math.max(seasons[0], latestSeason - 9)}-${latestSeason}`,
        start: latestSeason - 9,
        end: latestSeason,
      };
      filters.push(recentFilter);
    }

    return filters;
  });
  selectedEraFilter = computed(() => {
    const requestedEra = this.queryParamMap().get('era') ?? 'all';
    return (
      this.availableEraFilters().find((filter) => filter.id === requestedEra) ??
      this.availableEraFilters()[0] ??
      ERA_FILTERS[0]
    );
  });
  profile = computed(() => {
    const fullProfile = this.fullProfile();
    const tier = this.tierId();
    const selectedEra = this.selectedEraFilter();
    if (!fullProfile || selectedEra.id === 'all') {
      return fullProfile;
    }

    const filteredEntries = this.store
      .getFullTable()
      .filter((entry) => this.seasonMatchesEra(entry.season, selectedEra));
    const profile = buildTierProfileData(filteredEntries, tier, (teamId) =>
      this.store.getTeamById(teamId)
    );
    return profile.totalRows ? profile : fullProfile;
  });

  tierLabel = computed(() => {
    const tier = this.tierId();
    const seasons = this.profile()?.seasons;
    if (this.selectedEraFilter().id === 'premier-league') return 'Premier League';
    if (
      !seasons?.length ||
      this.selectedEraFilter().id === 'all' ||
      (tier === 'tier3' && seasons.some(regionalThirdDivision))
    ) {
      return this.formatTierLabel(tier);
    }
    const competition = this.store.getCompetitionName(seasons[0], tier);
    if (seasons.every((year) => this.store.getCompetitionName(year, tier) === competition)) {
      return competition;
    }
    return this.formatTierLabel(tier);
  });
  protected deepStatsLabel = computed(() => {
    const seasons = this.fullProfile()?.seasons;
    if (!seasons?.length || this.selectedEraFilter().id === 'all') return 'Deep stats';
    const range = seasons.length === 1 ? seasons[0] : `${seasons[0]}–${seasons.at(-1)}`;
    return `All-time deep stats (${range})`;
  });
  sourceTierLabel = computed(() => {
    const profile = this.profile();
    if (!profile?.latestSeason) return '';
    return profile.sourceTiers.length > 1
      ? 'All divisions at the level below'
      : profile.sourceTiers.length
        ? historicalProfileLabel(
            historicalProfileTier(profile.latestSeason, profile.sourceTiers[0]),
            this.store.getCompetitionName(profile.latestSeason, profile.sourceTiers[0])
          )
        : '';
  });
  upperTierId = computed(() => {
    const tier = this.regionalPeer() ? 'tier5' : this.adjacentUpperTier(this.tierId());
    return tier && this.hasTier(tier) ? tier : null;
  });
  protected regionalPeer = computed(() => {
    if (this.tierId() === 'tier6') return { tier: 'tier7', label: 'View South' };
    if (this.tierId() === 'tier7') return { tier: 'tier6', label: 'View North' };
    return null;
  });
  protected regionalSources = computed(() => {
    const profile = this.profile();
    if (this.tierId() !== 'tier5' || !profile?.latestSeason) return [];
    const season = profile.latestSeason;
    return profile.sourceTiers
      .filter((tier) => this.store.getFullTable(season, tier).length)
      .map((tier) => ({
        tier,
        label: historicalProfileLabel(tier, this.store.getCompetitionName(season, tier)),
      }));
  });
  lowerTierId = computed(() => {
    if (this.regionalPeer() || this.tierId().includes('-')) return null;
    const tier = this.adjacentLowerTier(this.tierId());
    return tier && this.hasTier(tier) ? tier : null;
  });
  dataNotices = computed<TierDataNotice[]>(() => {
    const profile = this.profile();
    if (!profile) {
      return [];
    }

    return TIER_DATA_NOTICES.filter((notice) => notice.tiers.includes(this.tierId()))
      .map((notice) => ({
        id: notice.id,
        title: notice.title,
        detail: notice.detail,
        seasonsLabel: this.affectedSeasonsLabel(profile.seasons, notice.ranges),
      }))
      .filter((notice) => notice.seasonsLabel.length > 0);
  });
  exportSummary = computed<ExportSummary>(() => {
    const profile = this.profile();
    return {
      page: 'Tier Profile',
      tier: this.tierId(),
      competition: this.tierLabel(),
      era: this.selectedEraFilter().label,
      seasonRange: this.seasonRangeLabel(),
      placementBasis: 'First and second place follow the archived standings.',
      rows: profile?.totalRows ?? 0,
      seasons: profile?.seasons.length ?? 0,
      uniqueClubs: profile?.uniqueClubCount ?? 0,
    };
  });
  exportRows = computed<ExportRow[]>(() => {
    const profile = this.profile();
    if (!profile) {
      return [];
    }

    const rows: ExportRow[] = [];
    const addClubTotals = (section: string, totals: readonly TierClubTotal[]) => {
      totals.forEach((row) =>
        rows.push({
          section,
          rank: totals.findIndex((other) => other.count === row.count) + 1,
          name: row.name,
          clubId: row.clubId,
          count: row.count,
          detail: row.detail,
        })
      );
    };
    const addRuns = (section: string, runs: readonly TierDominanceRun[]) => {
      runs.forEach((row) =>
        rows.push({
          section,
          rank: runs.findIndex((other) => other.count === row.count) + 1,
          name: row.name,
          clubId: row.clubId,
          count: row.count,
          startSeason: row.startSeason,
          endSeason: row.endSeason,
          detail: row.detail,
        })
      );
    };
    const addRaces = (section: string, races: readonly TierRaceRow[]) => {
      races.forEach((row) =>
        rows.push({
          section,
          rank: races.findIndex((other) => Math.abs(other.gap) === Math.abs(row.gap)) + 1,
          season: row.season,
          competition: this.store.getCompetitionName(row.season, row.tier),
          gap: row.gap,
          tieBreakerGap: row.tieBreakerGap,
          primaryName: row.primaryName,
          primaryClubId: row.primaryClubId,
          secondaryName: row.secondaryName,
          secondaryClubId: row.secondaryClubId,
          detail: row.detail,
        })
      );
    };

    addClubTotals('Most seasons', profile.mostSeasons);
    addClubTotals('First-place finishes', profile.mostTitles);
    addClubTotals('Top-three finishes', profile.mostTopThreeFinishes);
    addRuns('Longest stays', profile.longestStays);
    addRuns('Longest active stays', profile.longestActiveStays);
    addClubTotals('Promotions in', profile.mostPromotionsIn);
    addClubTotals('Relegations out', profile.mostRelegationsOut);
    addRaces('First vs second', profile.closeTitleRaces);
    addRaces('Place above highest-ranked relegated club', profile.closeSurvivalRaces);
    addRaces('Place below lowest-ranked promoted club', profile.closePromotionRaces);
    profile.notableSeasons.forEach((row) =>
      rows.push({
        section: 'Notable seasons',
        season: row.season,
        competition: this.store.getCompetitionName(row.season, row.tier),
        label: row.label,
        value: row.value,
        teamName: row.teamName,
        clubId: row.clubId,
      })
    );
    profile.churnSeasons.forEach((row) =>
      rows.push({
        section: 'High-churn seasons',
        season: row.season,
        promotedIn: row.promotedIn ?? 'Untracked',
        relegatedOut: row.relegatedOut,
        totalMovement: row.totalMovement,
      })
    );

    return rows;
  });
  exportFilename = computed(
    () => `footy-stats-tier-${this.tierId()}-${this.selectedEraFilter().id}`
  );

  retryArchiveLoad() {
    void this.dataLoader.loadData();
  }

  seasonRangeLabel(): string {
    const seasons = this.profile()?.seasons ?? [];
    if (!seasons.length) {
      return 'No seasons';
    }

    const first = seasons[0];
    const latest = seasons.at(-1);
    return first === latest ? String(first) : `${first}-${latest}`;
  }

  protected readonly seasonLabel = divisionSeasonLabel;

  latestTableQueryParams(): { season: number; tier: string } | null {
    const profile = this.profile();
    return profile?.latestSeason
      ? { season: profile.latestSeason, tier: profile.latestTier }
      : null;
  }

  movementRows(rows: TierClubTotal[]): TierClubTotal[] {
    return leadingRows(rows, 6);
  }

  raceRows(rows: TierRaceRow[]): TierRaceRow[] {
    return rows.slice(0, 5);
  }

  isRaceSectionExpanded(sectionId: RaceSectionId): boolean {
    return this.expandedRaceSections()[sectionId];
  }

  toggleRaceSection(sectionId: RaceSectionId) {
    this.expandedRaceSections.update((sections) => ({
      ...sections,
      [sectionId]: !sections[sectionId],
    }));
  }

  protected dominanceCards = computed(() => {
    const profile = this.profile();
    if (!profile) return [];
    const card = (title: string, label: string, rows: readonly TierClubTotal[]) => {
      const leaders = rows.filter((row) => row.count === rows[0].count);
      const next = rows.slice(leaders.length, leaders.length + 2);
      return {
        title,
        label,
        leaders,
        sharedDetail: leaders.every((row) => row.detail === leaders[0].detail)
          ? leaders[0]?.detail
          : null,
        nextNames: next.map((row) => row.name).join(' / '),
      };
    };
    return [
      card('First-place finishes', 'First-place finishes in this tier', profile.mostTitles),
      card(
        'Top-three finishes',
        'Most top-three finishes in this tier',
        profile.mostTopThreeFinishes
      ),
      card('Longest stay', 'Longest continuous stay in this tier', profile.longestStays),
      card('Active stay', 'Longest active stay in this tier', profile.longestActiveStays),
    ];
  });

  eraQueryParams(filterId: string): { era: string | null } {
    return {
      era: filterId === 'all' ? null : filterId,
    };
  }

  selectedEraSummary(): string {
    const profile = this.profile();
    if (!profile?.seasons.length) {
      return 'No seasons in this view';
    }

    const first = profile.seasons[0];
    const latest = profile.seasons.at(-1);
    return first === latest
      ? `Showing ${first}`
      : `Showing ${profile.seasons.length} seasons from ${first}-${latest}`;
  }

  private formatTierLabel(tier: string): string {
    const season = this.profile()?.latestSeason;
    return season
      ? historicalProfileLabel(tier, this.store.getCompetitionName(season, tier))
      : 'Unknown tier';
  }

  private adjacentLowerTier(tier: string): string | null {
    const parsed = Number.parseInt(tier.replace('tier', ''), 10);
    return Number.isFinite(parsed) ? `tier${parsed + 1}` : null;
  }

  private adjacentUpperTier(tier: string): string | null {
    const parsed = Number.parseInt(tier.replace('tier', ''), 10);
    return Number.isFinite(parsed) && parsed > 1 ? `tier${parsed - 1}` : null;
  }

  private hasTier(tier: string): boolean {
    return this.store
      .getFullTable()
      .some((entry) => historicalProfileTier(entry.season, entry.tier) === tier);
  }

  private seasonMatchesEra(season: number, filter: EraFilter): boolean {
    return (
      (filter.start === null || season >= filter.start) &&
      (filter.end === null || season <= filter.end)
    );
  }

  private affectedSeasonsLabel(seasons: readonly number[], ranges: readonly SeasonRange[]): string {
    const affectedSeasons = seasons.filter((season) =>
      ranges.some((range) => season >= range.start && season <= range.end)
    );
    if (!affectedSeasons.length) {
      return '';
    }

    const segments: string[] = [];
    let segmentStart = affectedSeasons[0];
    let previousSeason = affectedSeasons[0];

    affectedSeasons.slice(1).forEach((season) => {
      if (season === previousSeason + 1) {
        previousSeason = season;
        return;
      }

      segments.push(this.formatSeasonSegment(segmentStart, previousSeason));
      segmentStart = season;
      previousSeason = season;
    });

    segments.push(this.formatSeasonSegment(segmentStart, previousSeason));
    return segments.join(', ');
  }

  private formatSeasonSegment(start: number, end: number): string {
    return start === end ? String(start) : `${start}-${end}`;
  }
}
