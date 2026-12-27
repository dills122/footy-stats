import {
  divisionSeasonLabel,
  historicalProfileLabel,
  isCompetitionKey,
  historicalProfileTier,
} from '@app/utils/competition-level';
import { formatPoints } from '@app/utils/format-points';
import { CommonModule } from '@angular/common';
import {
  afterRenderEffect,
  Component,
  computed,
  ElementRef,
  inject,
  viewChildren,
} from '@angular/core';
import { ThemeService } from '@app/services/theme.service';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { ActivatedRoute, Router, RouterLink, Scroll } from '@angular/router';
import { filter } from 'rxjs';
import { BarChart, LineChart } from 'echarts/charts';
import {
  DataZoomComponent,
  GridComponent,
  LegendComponent,
  TooltipComponent,
} from 'echarts/components';
import type { EChartsCoreOption } from 'echarts/core';
import * as echarts from 'echarts/core';
import { CanvasRenderer } from 'echarts/renderers';
import { NgxEchartsDirective, provideEchartsCore } from 'ngx-echarts';
import { DataExportMenu } from '@app/components/data-export-menu/data-export-menu';
import { LeagueStore } from '@app/store/league.store';
import { DataLoaderService } from '@app/store/services/hydrate-store-json';
import {
  buildTierProfileData,
  leadingRows,
  type TierClubTotal,
  type TierRaceRow,
} from '@app/utils/tier-profile';
import type { ExportRow, ExportSummary } from '@app/utils/data-export';
import { availableTierEras } from '@app/utils/tier-eras';

echarts.use([
  BarChart,
  LineChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  DataZoomComponent,
  CanvasRenderer,
]);

@Component({
  selector: 'app-league-deep-stats',
  imports: [CommonModule, MatButtonModule, RouterLink, NgxEchartsDirective, DataExportMenu],
  providers: [provideEchartsCore({ echarts })],
  templateUrl: './league-deep-stats.html',
  styleUrl: './league-deep-stats.scss',
})
export class LeagueDeepStats {
  protected readonly formatPoints = formatPoints;
  private themeService = inject(ThemeService);
  private route = inject(ActivatedRoute);
  protected readonly store = inject(LeagueStore);
  private dataLoader = inject(DataLoaderService);
  private paramMap = toSignal(this.route.paramMap, {
    initialValue: this.route.snapshot.paramMap,
  });
  private readonly queryParamMap = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });

  tierId = computed(() => this.paramMap().get('tier') ?? '');
  protected statsRoute = computed(() => ['/leagues', this.tierId(), 'deep-stats']);
  protected readonly sections = [
    { id: 'club-leaderboards', title: 'Club Leaderboards' },
    { id: 'movement', title: 'Movement' },
    { id: 'close-seasons', title: 'Close Seasons' },
    { id: 'competitiveness', title: 'Season Competitiveness' },
    { id: 'clubs-by-decade', title: 'Unique Clubs by Decade' },
    { id: 'high-churn', title: 'High-Churn Seasons' },
  ];
  private readonly headings = viewChildren<ElementRef<HTMLElement>>('sectionHeading');
  private readonly scroll = toSignal(
    inject(Router).events.pipe(filter((event) => event instanceof Scroll))
  );

  constructor() {
    // Wait for both router scroll restoration and archive hydration on direct links.
    afterRenderEffect(() => {
      const event = this.scroll();
      if (!event?.anchor || event.position) return;
      const target = this.headings().find(({ nativeElement }) => nativeElement.id === event.anchor);
      target?.nativeElement.focus({ preventScroll: true });
      target?.nativeElement.scrollIntoView({ block: 'start', behavior: 'instant' });
    });
  }

  hasArchiveData = computed(() => this.store.getFullTable().length > 0);
  showLoadingState = computed(() => !this.hasArchiveData() && this.dataLoader.showLoadingState());
  loadFailed = computed(() => !this.hasArchiveData() && this.dataLoader.loadStatus() === 'error');
  profile = computed(() => {
    const tier = this.tierId();
    if (!isCompetitionKey(tier)) {
      return null;
    }

    const profile = buildTierProfileData(
      this.store.getFullTable(),
      tier,
      (teamId) => this.store.getTeamById(teamId),
      {
        leaderLimit: 24,
        raceLimit: 24,
        runLimit: 24,
        churnLimit: 24,
      }
    );
    return profile.totalRows ? profile : null;
  });
  protected readonly overviewQueryParams = computed(() => {
    const era = this.queryParamMap().get('returnEra');
    if (!era || era === 'all') return null;
    return availableTierEras(this.profile()).some((filter) => filter.id === era) ? { era } : null;
  });
  tierLabel = computed(() => this.formatTierLabel(this.tierId()));
  protected latestTable = computed(() => {
    const profile = this.profile();
    if (!profile?.latestSeason) return null;
    const { latestSeason: season, latestTier: tier } = profile;
    return {
      queryParams: { season, tier },
      competition: this.store.getCompetitionName(season, tier),
    };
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
  exportSummary = computed<ExportSummary>(() => {
    const profile = this.profile();
    return {
      page: 'League Deep Stats',
      tier: this.tierId(),
      competition: this.tierLabel(),
      seasonRange: this.seasonRangeLabel(),
      placementBasis: 'First and second place follow the archived standings.',
      rows: profile?.totalRows ?? 0,
      seasons: profile?.seasons.length ?? 0,
      uniqueClubs: profile?.uniqueClubCount ?? 0,
      promotedIn: profile?.sourceTiers.length ? profile.promotionInCount : 'Untracked',
      relegatedOut: profile?.relegationOutCount ?? 0,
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
    addClubTotals('Promotions in', profile.mostPromotionsIn);
    addClubTotals('Relegations out', profile.mostRelegationsOut);
    addRaces('First vs second', profile.closeTitleRaces);
    addRaces('Place above highest-ranked relegated club', profile.closeSurvivalRaces);
    addRaces('Place below lowest-ranked promoted club', profile.closePromotionRaces);
    profile.seasonCompetitiveness.forEach((row) =>
      rows.push({
        section: 'Season competitiveness',
        season: row.season,
        competition: this.store.getCompetitionName(row.season, row.tier),
        teams: row.teamCount,
        champion: row.championName,
        runnerUp: row.runnerUpName,
        medianTeam: row.medianName,
        lastTeam: row.lastName,
        titleGap: row.titleGap,
        midTableGap: row.midTableGap,
        fullTableSpread: row.fullTableSpread,
      })
    );
    profile.uniqueClubsByDecade.forEach((row) =>
      rows.push({
        section: 'Unique clubs by decade',
        decade: row.label,
        uniqueClubCount: row.uniqueClubCount,
        seasons: row.seasons,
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
  exportFilename = computed(() => `footy-stats-league-deep-stats-${this.tierId()}`);
  uniqueClubsChartRows = computed(() => this.profile()?.uniqueClubsByDecade ?? []);
  uniqueClubsChartOptions = computed<EChartsCoreOption>(() => {
    const rows = this.uniqueClubsChartRows();

    if (!rows.length) {
      return {
        animation: false,
        xAxis: { type: 'category', data: [] },
        yAxis: { type: 'value' },
        series: [],
      };
    }

    return {
      animation: false,
      backgroundColor: 'transparent',
      grid: {
        left: 44,
        right: 18,
        top: 20,
        bottom: rows.length > 12 ? 54 : 30,
        containLabel: true,
      },
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: 'rgba(7, 10, 19, 0.94)',
        borderColor: 'rgba(148, 163, 184, 0.28)',
        textStyle: {
          color: '#d7deeb',
        },
      },
      xAxis: {
        type: 'category',
        data: rows.map((row) => row.label),
        axisLabel: {
          color: this.themeService.chartPalette().text,
          fontSize: 11,
          hideOverlap: true,
        },
        axisLine: {
          lineStyle: { color: 'rgba(148, 163, 184, 0.45)' },
        },
        axisTick: { show: false },
      },
      yAxis: {
        type: 'value',
        minInterval: 1,
        axisLabel: {
          color: this.themeService.chartPalette().text,
          fontSize: 11,
        },
        axisLine: { show: false },
        splitLine: {
          lineStyle: { color: 'rgba(148, 163, 184, 0.18)' },
        },
      },
      dataZoom:
        rows.length > 12
          ? [
              {
                type: 'slider',
                xAxisIndex: 0,
                height: 18,
                bottom: 18,
                filterMode: 'none',
                backgroundColor: 'rgba(15, 23, 42, 0.75)',
                fillerColor: 'rgba(217, 119, 6, 0.22)',
                borderColor: 'rgba(148, 163, 184, 0.42)',
                handleStyle: {
                  color: '#d97706',
                  borderColor: '#f59e0b',
                },
                textStyle: {
                  color: '#d7deeb',
                  fontSize: 10,
                },
              },
            ]
          : [],
      series: [
        {
          name: 'Unique clubs',
          type: 'bar',
          data: rows.map((row) => row.uniqueClubCount),
          barMaxWidth: 34,
          itemStyle: {
            color: this.themeService.chartPalette().secondary,
            borderRadius: [4, 4, 0, 0],
          },
          emphasis: {
            focus: 'series',
          },
        },
      ],
    };
  });
  competitivenessChartRows = computed(() => this.profile()?.seasonCompetitiveness ?? []);
  protected readonly spreadsWithNoGames = computed(() =>
    this.competitivenessChartRows().filter((row) => row.lastPlayed === 0)
  );
  protected readonly hasNegativeGap = computed(() =>
    this.competitivenessChartRows().some(
      (row) => row.titleGap < 0 || row.midTableGap < 0 || row.fullTableSpread < 0
    )
  );
  competitivenessChartOptions = computed<EChartsCoreOption>(() => {
    const rows = this.competitivenessChartRows();

    if (!rows.length) {
      return {
        animation: false,
        xAxis: { type: 'category', data: [] },
        yAxis: { type: 'value' },
        series: [],
      };
    }

    return {
      animation: false,
      backgroundColor: 'transparent',
      grid: {
        left: 44,
        right: 18,
        top: 42,
        bottom: rows.length > 35 ? 54 : 30,
        containLabel: true,
      },
      legend: {
        top: 6,
        right: 10,
        itemWidth: 12,
        itemHeight: 8,
        textStyle: {
          color: this.themeService.chartPalette().text,
          fontSize: 12,
          fontWeight: 700,
        },
      },
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'line' },
        backgroundColor: 'rgba(7, 10, 19, 0.94)',
        borderColor: 'rgba(148, 163, 184, 0.28)',
        textStyle: {
          color: '#d7deeb',
        },
      },
      xAxis: {
        type: 'category',
        data: rows.map((row) => this.seasonLabel(row.season, row.tier)),
        axisLabel: {
          color: this.themeService.chartPalette().text,
          fontSize: 11,
          hideOverlap: true,
        },
        axisLine: {
          lineStyle: { color: 'rgba(148, 163, 184, 0.45)' },
        },
        axisTick: { show: false },
      },
      yAxis: {
        type: 'value',
        minInterval: 1,
        axisLabel: {
          color: this.themeService.chartPalette().text,
          fontSize: 11,
        },
        axisLine: { show: false },
        splitLine: {
          lineStyle: { color: 'rgba(148, 163, 184, 0.18)' },
        },
      },
      dataZoom:
        rows.length > 35
          ? [
              {
                type: 'slider',
                xAxisIndex: 0,
                height: 18,
                bottom: 18,
                filterMode: 'none',
                backgroundColor: 'rgba(15, 23, 42, 0.75)',
                fillerColor: 'rgba(217, 119, 6, 0.22)',
                borderColor: 'rgba(148, 163, 184, 0.42)',
                handleStyle: {
                  color: '#d97706',
                  borderColor: '#f59e0b',
                },
                textStyle: {
                  color: '#d7deeb',
                  fontSize: 10,
                },
              },
            ]
          : [],
      series: [
        {
          name: 'First to second',
          type: 'line',
          data: rows.map((row) => row.titleGap),
          showSymbol: false,
          smooth: true,
          lineStyle: {
            width: 2.4,
            color: this.themeService.chartPalette().primary,
          },
          itemStyle: {
            color: this.themeService.chartPalette().primary,
          },
          emphasis: {
            focus: 'series',
          },
        },
        {
          name: 'First to middle',
          type: 'line',
          data: rows.map((row) => row.midTableGap),
          showSymbol: false,
          smooth: true,
          lineStyle: {
            width: 2.1,
            color: this.themeService.chartPalette().secondary,
          },
          itemStyle: {
            color: this.themeService.chartPalette().secondary,
          },
          emphasis: {
            focus: 'series',
          },
        },
        {
          name: 'First to last',
          type: 'line',
          data: rows.map((row) => row.fullTableSpread),
          tooltip: {
            valueFormatter: (value: number, index: number) =>
              rows[index].lastPlayed === 0 ? `${value}*` : String(value),
          },
          showSymbol: false,
          smooth: true,
          lineStyle: {
            width: 2,
            color: '#16a34a',
          },
          itemStyle: {
            color: '#16a34a',
          },
          emphasis: {
            focus: 'series',
          },
        },
      ],
    };
  });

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

  topRows<T>(rows: readonly T[], limit = 12): T[] {
    return rows.slice(0, limit);
  }

  raceRows(rows: readonly TierRaceRow[]): TierRaceRow[] {
    return rows.slice(0, 12);
  }

  leaderRows(rows: readonly TierClubTotal[]): TierClubTotal[] {
    return leadingRows(rows, 12);
  }

  printPage() {
    globalThis.print?.();
  }

  private formatTierLabel(tier: string): string {
    const season = this.profile()?.latestSeason;
    return season
      ? historicalProfileLabel(tier, this.store.getCompetitionName(season, tier))
      : 'Unknown tier';
  }
}
