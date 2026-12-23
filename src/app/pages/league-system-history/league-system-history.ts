import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DataExportMenu } from '@app/components/data-export-menu/data-export-menu';
import { LeagueStore } from '@app/store/league.store';
import type { ExportSummary } from '@app/utils/data-export';
import {
  LEAGUE_SYSTEM_ERAS,
  archiveEra,
  leagueSystemExportRows,
  type LeagueSystemEra,
  type TierBand,
} from '@app/utils/league-system-history';

@Component({
  selector: 'app-league-system-history',
  imports: [CommonModule, RouterLink, MatIconModule, DataExportMenu],
  templateUrl: './league-system-history.html',
  styleUrl: './league-system-history.scss',
})
export class LeagueSystemHistory {
  private store = inject(LeagueStore);

  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  readonly eras = computed(() => {
    const seasons = this.store.getSeasonTiers();
    return LEAGUE_SYSTEM_ERAS.map((era) =>
      archiveEra(era, seasons, (season, tier) => this.store.getCompetitionName(season, tier))
    );
  });
  readonly activeEraId = signal(this.eras().at(-1)?.id ?? '');
  readonly eraSelectorCollapsed = signal(true);

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      const id = params.get('era');
      this.activeEraId.set(this.eras().find((era) => era.id === id)?.id ?? this.eras().at(-1)!.id);
    });
  }

  activeEra = computed<LeagueSystemEra>(() => {
    const activeId = this.activeEraId();
    return this.eras().find((era) => era.id === activeId) ?? this.eras()[this.eras().length - 1];
  });
  tableQueryParams = computed(() => {
    const { startSeason, endSeason } = this.activeEra();
    const seasons = this.store
      .getSeasonTiers()
      .filter(({ season, tiers }) => {
        return (
          season >= startSeason &&
          (endSeason === null || season <= endSeason) &&
          tiers.includes('tier1')
        );
      })
      .map(({ season }) => season);
    const season = seasons.length
      ? endSeason === null
        ? Math.max(...seasons)
        : Math.min(...seasons)
      : startSeason;
    return { season, tier: this.activeEra().id === 'third-division' ? 'tier3' : 'tier1' };
  });
  exportSummary = computed<ExportSummary>(() => ({
    page: 'League System History',
    eras: this.eras().length,
    selectedEra: this.activeEra().label,
    selectedHeadline: this.activeEra().headline,
  }));
  exportRows = computed(() => leagueSystemExportRows(this.eras()));

  selectEra(eraId: string) {
    if (this.eras().some((era) => era.id === eraId)) {
      this.activeEraId.set(eraId);
      this.eraSelectorCollapsed.set(true);
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { era: eraId },
        queryParamsHandling: 'merge',
      });
    }
  }

  toggleEraSelector() {
    this.eraSelectorCollapsed.update((collapsed) => !collapsed);
  }

  eraRangeLabel(era: LeagueSystemEra): string {
    if (era.startSeason === era.endSeason) return era.label;
    return era.endSeason === null
      ? `${era.startSeason}-present`
      : `${era.startSeason}-${era.endSeason}`;
  }

  tierKeyLabel(tier: TierBand): string {
    return tier.tierKeys.some((key) => key.includes('-'))
      ? tier.tierKeys.length + ' divisions'
      : tier.tierKeys.join(' / ');
  }
}
