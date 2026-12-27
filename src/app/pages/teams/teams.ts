import { clubDirectoryGroups } from '@app/utils/club-directory';
import { ViewportScroller } from '@angular/common';
import { Component, computed, inject } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { ActivatedRoute, Router, Scroll } from '@angular/router';
import { DataExportMenu } from '@app/components/data-export-menu/data-export-menu';
import { TeamList } from '@app/components/team-list/team-list';
import { ClubMetadataStore } from '@app/store/club-metadata.store';
import { LeagueStore } from '@app/store/league.store';
import { DataLoaderService } from '@app/store/services/hydrate-store-json';
import {
  isTeamDirectoryFilter,
  type TeamDirectoryCategory,
  type TeamDirectoryFilter,
  type TeamDirectoryItem,
} from '@app/types';
import type { ExportRow, ExportSummary } from '@app/utils/data-export';
import { clubSearchMatcher, suggestClubNames } from '@app/utils/club-search';

@Component({
  selector: 'app-teams',
  imports: [MatButtonModule, TeamList, DataExportMenu],
  templateUrl: './teams.html',
  styleUrl: './teams.scss',
})
export class Teams {
  private store = inject(LeagueStore);
  private clubMetadataStore = inject(ClubMetadataStore);
  private dataLoader = inject(DataLoaderService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private viewportScroller = inject(ViewportScroller);
  private searchNavigation?: { scrollPosition: [number, number] };

  private queryParamMap = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });

  teams = computed<TeamDirectoryItem[]>(() => {
    const latestSeason = this.store.getSeasons().at(-1);
    const groups = clubDirectoryGroups(this.store.getFullTable());

    return Array.from(groups.values(), (rows): TeamDirectoryItem => {
      const { clubId, teamId } = rows[0];
      const club = clubId ? this.clubMetadataStore.getClubById(clubId) : null;
      const seasons = new Set(rows.map((row) => row.season));
      const latest = rows.filter((row) => row.season === latestSeason);
      const status = club?.status?.current ?? (latest.length ? 'active' : 'historical');
      const categories: TeamDirectoryCategory[] = [];
      if (status === 'active') categories.push('active');
      else if (status !== 'unknown') categories.push('historical');
      if (rows.some((row) => row.tier === 'tier1')) categories.push('top-flight');
      if (latest.some((row) => row.tier === 'tier1')) categories.push('current-top-flight');
      const count = club?.derived.totalSeasonsSeen ?? seasons.size;
      if (count >= 50) categories.push('long-run');
      if (club?.derived.relationships?.length) categories.push('lineage');
      return {
        id: teamId,
        name: club?.canonicalName ?? this.store.getTeamNameById(teamId),
        clubIds: clubId ? [clubId] : [],
        aliases: club?.derived.aliases ?? [],
        categories,
        firstSeenSeason: club?.derived.firstSeenSeason ?? Math.min(...seasons),
        lastSeenSeason: club?.derived.lastSeenSeason ?? Math.max(...seasons),
        totalSeasonsSeen: count,
        status,
      };
    }).sort((a, b) => a.name.localeCompare(b.name));
  });

  selectedLetter = computed(() => {
    const rawLetter = this.queryParamMap().get('letter') ?? '';
    const letter = rawLetter.trim().toUpperCase();
    return /^[A-Z]$/.test(letter) ? letter : '';
  });

  selectedFilter = computed<TeamDirectoryFilter>(() => {
    const filter = this.queryParamMap().get('filter') ?? 'all';
    return isTeamDirectoryFilter(filter) ? filter : 'all';
  });
  searchQuery = computed(() => this.queryParamMap().get('q') ?? '');
  matchingTeams = computed(() => {
    if (!this.searchQuery().trim()) return this.teams();
    const matches = clubSearchMatcher(this.searchQuery());
    return this.teams().filter((team) => matches(team.name) || team.aliases?.some(matches));
  });
  readonly searchSuggestions = computed(() => {
    if (this.matchingTeams().length) return [];
    return suggestClubNames(this.searchQuery()).filter((name) =>
      this.teams().some((team) => team.name === name && this.matchesFilters(team))
    );
  });

  private matchesFilters(team: TeamDirectoryItem): boolean {
    const filter = this.selectedFilter();
    const letter = this.selectedLetter();
    return (
      (filter === 'all' || team.categories.includes(filter)) &&
      (!letter || team.name[0].toUpperCase() === letter)
    );
  }

  exportTeams = computed(() => this.matchingTeams().filter((team) => this.matchesFilters(team)));
  exportSummary = computed<ExportSummary>(() => ({
    page: 'Clubs',
    filter: this.selectedFilter(),
    letter: this.selectedLetter() || 'all',
    ...(this.searchQuery().trim() ? { search: this.searchQuery().trim() } : {}),
    rows: this.exportTeams().length,
  }));
  exportRows = computed<ExportRow[]>(() =>
    this.exportTeams().map((team) => ({
      id: team.id,
      name: team.name,
      primaryClubId: team.clubIds[0] ?? '',
      sourceClubId: team.clubIds[0]
        ? (this.clubMetadataStore.getClubById(team.clubIds[0])?.clubId ?? team.clubIds[0])
        : null,
      clubIds: team.clubIds,
      status: team.status,
      categories: team.categories,
      firstSeenSeason: team.firstSeenSeason,
      lastSeenSeason: team.lastSeenSeason,
      totalSeasonsSeen: team.totalSeasonsSeen,
    }))
  );
  exportFilename = computed(
    () => `footy-stats-teams-${this.selectedFilter()}-${this.selectedLetter() || 'all'}`
  );
  showLoadingState = computed(() => !this.teams().length && this.dataLoader.showLoadingState());
  loadFailed = computed(() => !this.teams().length && this.dataLoader.loadStatus() === 'error');

  constructor() {
    this.router.events.pipe(takeUntilDestroyed()).subscribe((event) => {
      if (!(event instanceof Scroll)) return;

      const navigation = this.router.lastSuccessfulNavigation;
      const search = this.searchNavigation;
      if (search && event.routerEvent.id === navigation?.id && navigation.extras.info === search) {
        this.searchNavigation = undefined;
        // Restore the live search position after the router's default scroll reset.
        queueMicrotask(() =>
          this.viewportScroller.scrollToPosition(search.scrollPosition, { behavior: 'instant' })
        );
      }
    });
  }

  onLetterSelected(letter: string) {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { letter: letter || null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  onFilterSelected(filter: TeamDirectoryFilter) {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { filter: filter === 'all' ? null : filter },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  onSearchChanged(query: string) {
    this.searchNavigation = { scrollPosition: this.viewportScroller.getScrollPosition() };
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { q: query || null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
      info: this.searchNavigation,
    });
  }

  onFiltersCleared() {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { q: null, letter: null, filter: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  retryArchiveLoad() {
    void this.dataLoader.loadData();
  }
}
