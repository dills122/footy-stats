// home.component.ts
import { CommonModule } from '@angular/common';
import { Component, computed, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { Router, RouterLink } from '@angular/router';
import { DataLoaderService } from '@app/store/services/hydrate-store-json';
import { clubDirectoryGroups } from '@app/utils/club-directory';
import { competitionLevel } from '@app/utils/competition-level';
import { LeagueStore } from '@app/store/league.store';

interface ArchiveStat {
  label: string;
  value: number;
}

@Component({
  selector: 'app-home',
  templateUrl: './home.html',
  styleUrls: ['./home.scss'],
  imports: [CommonModule, MatButtonModule, RouterLink],
})
export class Home {
  private readonly router = inject(Router);

  protected searchClubs(event: Event, name: string) {
    event.preventDefault();
    void this.router.navigate(['/teams'], { queryParams: { q: name.trim() || null } });
  }

  private store = inject(LeagueStore);
  private dataLoader = inject(DataLoaderService);
  teamsCount = computed(() => clubDirectoryGroups(this.store.getFullTable()).size);
  seasonsCount = computed(() => {
    const seasonsAndTiers = this.store.getSeasons(); // <- reactive getter
    return seasonsAndTiers?.length ?? 0;
  });
  tiersCount = computed(() => {
    const tierNames = new Set(
      this.store
        .getSeasonTiers()
        .flatMap(({ season, tiers }) => tiers.map((tier) => competitionLevel(season, tier)))
    );
    return tierNames.size;
  });
  archiveLoaded = computed(() => this.seasonsCount() > 0 && this.teamsCount() > 0);
  showArchiveLoading = computed(() => !this.archiveLoaded() && this.dataLoader.showLoadingState());
  archiveLoadFailed = computed(
    () => !this.archiveLoaded() && this.dataLoader.loadStatus() === 'error'
  );
  archiveBusy = computed(() => !this.archiveLoaded() && this.dataLoader.loadStatus() === 'loading');
  archiveStats = computed<ArchiveStat[]>(() => [
    { label: 'seasons', value: this.seasonsCount() },
    { label: 'clubs', value: this.teamsCount() },
    { label: 'tracked tiers', value: this.tiersCount() },
  ]);

  // Each wheel stops on the formatted digit. Separators stay still.
  protected flapFaces(digit: string): string {
    const wheel = '01234567890123456789';
    const stop = wheel.lastIndexOf(digit);
    return stop < 0 ? digit : wheel.slice(stop - 6, stop + 1);
  }

  retryArchiveLoad() {
    void this.dataLoader.loadData();
  }
}
