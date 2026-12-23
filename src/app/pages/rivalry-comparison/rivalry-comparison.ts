import { ClubMetadataStore } from '@app/store/club-metadata.store';
import { CommonModule, ViewportScroller } from '@angular/common';
import { Component, computed, ElementRef, inject, linkedSignal } from '@angular/core';
import { ThemeService } from '@app/services/theme.service';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink, Scroll } from '@angular/router';
import { SeasonReadout } from '@app/components/season-readout/season-readout';
import { ArchiveLoadState } from '@app/components/archive-load-state/archive-load-state';
import { ClubPicker } from '@app/components/club-picker/club-picker';
import { LineChart } from 'echarts/charts';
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
import type { LeagueTableEntry, Team } from '@app/store/league.models';
import { LeagueStore } from '@app/store/league.store';
import { DataLoaderService } from '@app/store/services/hydrate-store-json';
import { competitionLevel } from '@app/utils/competition-level';
import { normalizeClubSearchText } from '@app/utils/club-aliases';
import { buildClubSelections } from '@app/utils/club-selections';
import { formatPoints } from '@app/utils/format-points';

type RivalryChart = 'standing' | 'points' | 'tier';

interface RivalryPreset {
  id: string;
  label: string;
  region: string;
  description: string;
  teamNames: readonly [string, string];
}

interface RivalrySeasonRow {
  season: number;
  first: RivalryEntryView;
  second: RivalryEntryView;
  leader: 'first' | 'second' | 'level' | 'parallel';
  leaderLabel: string;
  relativeStanding: number | null;
  pointsGap: number | null;
}

interface RivalryEntryView {
  teamName: string;
  clubId: string | null;
  tier: string;
  level: number;
  tierLabel: string;
  position: number;
  points: number;
}

interface RivalryScorecard {
  sharedSeasons: number;
  firstHigher: number;
  secondHigher: number;
  level: number;
  sameTier: number;
  parallel: number;
  firstMorePoints: number;
  secondMorePoints: number;
}

const RIVALRY_PRESETS: RivalryPreset[] = [
  {
    id: 'north-london',
    label: 'North London',
    region: 'London',
    description: 'Arsenal and Tottenham across shared league seasons.',
    teamNames: ['Arsenal', 'Tottenham Hotspur'],
  },
  {
    id: 'manchester',
    label: 'Manchester',
    region: 'North West',
    description: 'United and City from long archive history into the modern era.',
    teamNames: ['Manchester United', 'Manchester City'],
  },
  {
    id: 'merseyside',
    label: 'Merseyside',
    region: 'North West',
    description: 'Liverpool and Everton in one of the longest-running top-flight pairings.',
    teamNames: ['Liverpool', 'Everton'],
  },
  {
    id: 'tyne-wear',
    label: 'Tyne-Wear',
    region: 'North East',
    description: 'Newcastle and Sunderland across promotion, relegation, and top-tier spells.',
    teamNames: ['Newcastle United', 'Sunderland'],
  },
  {
    id: 'second-city',
    label: 'Second City',
    region: 'Midlands',
    description: 'Aston Villa and Birmingham across shared league records.',
    teamNames: ['Aston Villa', 'Birmingham'],
  },
  {
    id: 'east-midlands',
    label: 'East Midlands',
    region: 'Midlands',
    description: 'Derby and Forest as a focused two-club comparison.',
    teamNames: ['Derby County', 'Nottingham Forest'],
  },
  {
    id: 'steel-city',
    label: 'Steel City',
    region: 'Yorkshire',
    description: 'Sheffield United and Wednesday through shared archive seasons.',
    teamNames: ['Sheffield United', 'Sheffield Wednesday'],
  },
  {
    id: 'west-london',
    label: 'West London',
    region: 'London',
    description: 'Chelsea and Fulham as a first West London comparison preset.',
    teamNames: ['Chelsea', 'Fulham'],
  },
];

echarts.use([
  LineChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  DataZoomComponent,
  CanvasRenderer,
]);

@Component({
  selector: 'app-rivalry-comparison',
  imports: [
    SeasonReadout,
    CommonModule,
    RouterLink,
    NgxEchartsDirective,
    ArchiveLoadState,
    ClubPicker,
  ],
  providers: [provideEchartsCore({ echarts })],
  templateUrl: './rivalry-comparison.html',
  styleUrl: './rivalry-comparison.scss',
})
export class RivalryComparison {
  private themeService = inject(ThemeService);
  private store = inject(LeagueStore);
  private readonly clubMetadata = inject(ClubMetadataStore);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private readonly seasonNavigation = Symbol('season');
  private queryParams = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });
  protected readonly loadStatus = inject(DataLoaderService).loadStatus;

  readonly rivalryPresets = RIVALRY_PRESETS;
  protected readonly formatPoints = formatPoints;
  private readonly firstName = computed(() => this.queryParams().get('first'));
  private readonly secondName = computed(() => this.queryParams().get('second'));

  private readonly clubIndex = computed(() =>
    buildClubSelections(
      this.store.getTeams(),
      this.store.getFullTable(),
      this.clubMetadata.getAllClubMetadata()
    )
  );
  teams = computed(() => this.clubIndex().options);
  availablePresets = computed(() =>
    this.rivalryPresets
      .map((preset) => ({
        ...preset,
        teamIds: preset.teamNames
          .map((teamName) => this.teams().find((team) => team.name === teamName)?.id ?? null)
          .filter((teamId): teamId is number => teamId !== null),
      }))
      .filter((preset) => preset.teamIds.length === 2)
  );
  selectedTeams = computed(() => {
    const teams = this.teams();
    const findClub = (name: string | null) => {
      const query = normalizeClubSearchText(name ?? '');
      return teams.find((team) => normalizeClubSearchText(team.name) === query);
    };
    if (this.firstName() !== null || this.secondName() !== null) {
      const firstName = this.firstName() ?? '';
      const secondName = this.secondName() ?? '';
      const first = findClub(firstName) ?? null;
      const opponent = findClub(secondName);
      const duplicate = opponent && !this.isDifferentClub(opponent, first);
      const second = duplicate ? null : (opponent ?? null);
      const unavailable = (name: string) =>
        name.trim() ? 'Club not found. Choose a club from the list.' : 'Choose a club.';
      return {
        first,
        second,
        firstName,
        secondName,
        firstError: first ? '' : unavailable(firstName),
        secondError: duplicate
          ? 'Both names refer to the same club. Choose a different club.'
          : second
            ? ''
            : unavailable(secondName),
      };
    }
    const presets = this.availablePresets();
    const defaultPreset = presets.find(({ id }) => id === 'north-london') ?? presets[0];
    const first = teams.find(({ id }) => id === defaultPreset?.teamIds[0]) ?? teams[0] ?? null;
    const second =
      teams.find(({ id }) => id === defaultPreset?.teamIds[1]) ??
      teams.find((team) => this.isDifferentClub(team, first)) ??
      null;
    return { first, second, firstName: '', secondName: '', firstError: '', secondError: '' };
  });
  protected readonly showAllSeasons = linkedSignal({
    source: this.selectedTeams,
    computation: () => false,
  });
  activePresetId = computed(() => {
    const { first, second } = this.selectedTeams();
    return (
      this.availablePresets().find(
        ({ teamIds }) => teamIds[0] === first?.id && teamIds[1] === second?.id
      )?.id ?? ''
    );
  });
  protected readonly firstOptions = computed(() =>
    this.teams().filter((team) => this.isDifferentClub(team, this.selectedTeams().second))
  );
  protected readonly secondOptions = computed(() =>
    this.teams().filter((team) => this.isDifferentClub(team, this.selectedTeams().first))
  );
  comparisonRows = computed<RivalrySeasonRow[]>(() => {
    const { first, second } = this.selectedTeams();
    if (!first || !second) {
      return [];
    }

    const entriesBySeason = (team: Team) => {
      const rows = new Map<number, LeagueTableEntry>();
      for (const entry of this.clubIndex().entriesFor(team.id)) {
        const existing = rows.get(entry.season);
        if (!existing || this.compareEntryStanding(entry, existing) < 0) {
          rows.set(entry.season, entry);
        }
      }
      return rows;
    };
    const firstEntries = entriesBySeason(first);
    const secondEntries = entriesBySeason(second);

    return Array.from(firstEntries.keys())
      .filter((season) => secondEntries.has(season))
      .sort((a, b) => b - a)
      .map((season) => {
        const first = this.entryView(firstEntries.get(season)!);
        const second = this.entryView(secondEntries.get(season)!);
        const sameTable = first.tier === second.tier;
        const parallel = !sameTable && first.level === second.level;
        const relativeStanding = parallel
          ? null
          : (second.level - first.level) * 100 + second.position - first.position;
        const leader =
          relativeStanding === null
            ? 'parallel'
            : relativeStanding > 0
              ? 'first'
              : relativeStanding < 0
                ? 'second'
                : 'level';
        const pointsGap = sameTable ? first.points - second.points : null;

        return {
          season,
          first,
          second,
          leader,
          relativeStanding,
          pointsGap,
          leaderLabel:
            leader === 'first'
              ? `${first.teamName} higher`
              : leader === 'second'
                ? `${second.teamName} higher`
                : leader === 'parallel'
                  ? 'Same level, separate divisions'
                  : 'Level',
        };
      });
  });
  scorecard = computed<RivalryScorecard>(() => {
    const rows = this.comparisonRows();
    return {
      sharedSeasons: rows.length,
      firstHigher: rows.filter((row) => row.leader === 'first').length,
      secondHigher: rows.filter((row) => row.leader === 'second').length,
      level: rows.filter((row) => row.leader === 'level').length,
      sameTier: rows.filter((row) => row.first.level === row.second.level).length,
      parallel: rows.filter((row) => row.leader === 'parallel').length,
      firstMorePoints: rows.filter((row) => row.pointsGap !== null && row.pointsGap > 0).length,
      secondMorePoints: rows.filter((row) => row.pointsGap !== null && row.pointsGap < 0).length,
    };
  });
  recentRows = computed(() => this.comparisonRows().slice(0, 16));
  chartRows = computed(() =>
    this.comparisonRows()
      .slice()
      .sort((a, b) => a.season - b.season)
  );
  sameTableChartRows = computed(() => this.chartRows().filter((row) => row.pointsGap !== null));
  protected readonly standingReadings = computed(() =>
    this.chartRows().map(({ season, first, second, relativeStanding }) => {
      if (relativeStanding === null) {
        return {
          season,
          detail: `Both clubs played at tier ${first.level} in different divisions. Their finishes cannot be ranked against each other.`,
        };
      }
      const [higher, lower] = relativeStanding > 0 ? [first, second] : [second, first];
      const gap = Math.abs(relativeStanding);
      const detail =
        first.tier !== second.tier
          ? `${higher.teamName} finished above ${lower.teamName} (${higher.tierLabel}, ${this.ordinal(higher.position)} vs ${lower.tierLabel}, ${this.ordinal(lower.position)}). Weighted gap ${relativeStanding}.`
          : gap
            ? `${higher.teamName} finished ${gap} ${gap === 1 ? 'place' : 'places'} above ${lower.teamName}.`
            : `${first.teamName} and ${second.teamName} finished level.`;
      return { season, detail };
    })
  );
  protected readonly pointsReadings = computed(() =>
    this.sameTableChartRows().map(({ season, first, second, pointsGap }) => {
      const gap = Math.abs(pointsGap!);
      const [higher, lower] = pointsGap! > 0 ? [first, second] : [second, first];
      return {
        season,
        detail: gap
          ? `${higher.teamName} finished ${gap} ${gap === 1 ? 'point' : 'points'} ahead of ${lower.teamName}.`
          : `${first.teamName} and ${second.teamName} finished level on points.`,
      };
    })
  );
  protected readonly tierReadings = computed(() =>
    this.chartRows().map(({ season, first, second }) => ({
      season,
      detail: `${first.teamName} (${first.tierLabel}) · ${second.teamName} (${second.tierLabel})`,
    }))
  );

  relativeStandingChartOptions = computed<EChartsCoreOption>(() => {
    const rows = this.chartRows();
    return this.lineChartOptions({
      rows,
      yAxisName: 'Relative standing',
      series: [
        {
          name: 'Relative standing',
          data: rows.map((row) => row.relativeStanding),
          color: this.themeService.chartPalette().primary,
        },
      ],
    });
  });
  pointsGapChartOptions = computed<EChartsCoreOption>(() => {
    const rows = this.sameTableChartRows();
    return this.lineChartOptions({
      rows,
      yAxisName: 'Points gap',
      series: [
        {
          name: 'Points gap',
          data: rows.map((row) => row.pointsGap ?? 0),
          color: this.themeService.chartPalette().secondary,
        },
      ],
    });
  });
  tierPathChartOptions = computed<EChartsCoreOption>(() => {
    const rows = this.chartRows();
    const selected = this.selectedTeams();
    return this.lineChartOptions({
      rows,
      inverseYAxis: true,
      yAxisFormatter: (value) => `Tier ${value}`,
      series: [
        {
          name: selected.first?.name ?? 'First club',
          data: rows.map((row) => row.first.level),
          color: this.themeService.chartPalette().primary,
        },
        {
          name: selected.second?.name ?? 'Second club',
          data: rows.map((row) => row.second.level),
          color: this.themeService.chartPalette().secondary,
        },
      ],
    });
  });

  constructor() {
    const viewport = inject(ViewportScroller);
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    this.router.events.pipe(takeUntilDestroyed()).subscribe((event) => {
      if (!(event instanceof Scroll)) return;
      const navigation = this.router.lastSuccessfulNavigation;
      if (
        navigation?.id !== event.routerEvent.id ||
        navigation.extras.info !== this.seasonNavigation
      )
        return;
      // Cancel the router's smooth scroll to the top, then finish any interrupted row jump.
      const position = viewport.getScrollPosition();
      queueMicrotask(() => {
        viewport.scrollToPosition(position, { behavior: 'instant' });
        host.querySelector('[data-season]:focus')?.scrollIntoView({ block: 'center' });
      });
    });
  }

  protected selectedSeason(chart: RivalryChart): number | null {
    const params = this.queryParams();
    const season = params.get('season');
    return params.get('chart') === chart && season && /^\d{4}$/.test(season)
      ? Number(season)
      : null;
  }

  protected selectSeason(chart: RivalryChart, season: number, openRows = false) {
    if (openRows) this.showAllSeasons.set(true);
    if (season === this.selectedSeason(chart)) return;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { chart, season },
      queryParamsHandling: 'merge',
      replaceUrl: true,
      info: this.seasonNavigation,
    });
  }

  applyPreset(presetId: string) {
    const preset = this.availablePresets().find(({ id }) => id === presetId);
    if (preset) {
      this.selectPair(
        this.store.getTeamById(preset.teamIds[0]),
        this.store.getTeamById(preset.teamIds[1])
      );
    }
  }

  selectFirstClub(club: Team) {
    this.selectPair(club, this.selectedTeams().second);
  }

  selectSecondClub(club: Team) {
    this.selectPair(this.selectedTeams().first, club);
  }

  private selectPair(first: Team | null | undefined, second: Team | null | undefined) {
    if (first && !this.isDifferentClub(first, second)) return;

    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        first: first?.name ?? this.selectedTeams().firstName,
        second: second?.name ?? this.selectedTeams().secondName,
        chart: null,
        season: null,
      },
      queryParamsHandling: 'merge',
    });
  }

  private isDifferentClub(team: Team, other: Team | null | undefined): boolean {
    const { byId } = this.clubIndex();
    return !other || byId.get(team.id) !== byId.get(other.id);
  }

  ordinal(value: number): string {
    const mod100 = value % 100;
    if (mod100 >= 11 && mod100 <= 13) {
      return `${value}th`;
    }

    const suffixByMod10: Record<number, string> = {
      1: 'st',
      2: 'nd',
      3: 'rd',
    };
    return `${value}${suffixByMod10[value % 10] ?? 'th'}`;
  }

  private entryView(entry: LeagueTableEntry): RivalryEntryView {
    return {
      teamName: this.store.getTeamNameById(entry.teamId),
      clubId: entry.clubId,
      tier: entry.tier,
      level: competitionLevel(entry.season, entry.tier),
      tierLabel: this.store.getCompetitionName(entry.season, entry.tier),
      position: entry.pos,
      points: entry.points,
    };
  }

  private compareEntryStanding(first: LeagueTableEntry, second: LeagueTableEntry): number {
    const difference =
      competitionLevel(first.season, first.tier) - competitionLevel(second.season, second.tier);
    return first.tier === second.tier ? first.pos - second.pos : difference;
  }

  private lineChartOptions({
    rows,
    series,
    yAxisName,
    inverseYAxis = false,
    yAxisFormatter,
  }: {
    rows: readonly RivalrySeasonRow[];
    series: { name: string; data: (number | null)[]; color: string }[];
    yAxisName?: string;
    inverseYAxis?: boolean;
    yAxisFormatter?: (value: number) => string;
  }): EChartsCoreOption {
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
        top: series.length > 1 ? 42 : 24,
        bottom: rows.length > 35 ? 54 : 30,
        containLabel: true,
      },
      legend: {
        show: series.length > 1,
        top: 6,
        right: 10,
        textStyle: {
          color: this.themeService.chartPalette().text,
          fontSize: 12,
          fontWeight: 700,
        },
      },
      tooltip: {
        trigger: 'axis',
        showContent: false,
        axisPointer: { type: 'line' },
        backgroundColor: 'rgba(7, 10, 19, 0.94)',
        borderColor: 'rgba(148, 163, 184, 0.28)',
        textStyle: {
          color: '#d7deeb',
        },
      },
      xAxis: {
        type: 'category',
        data: rows.map((row) => String(row.season)),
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
        name: yAxisName,
        inverse: inverseYAxis,
        minInterval: 1,
        ...(inverseYAxis && {
          min: 1,
          max: Math.max(2, ...rows.flatMap(({ first, second }) => [first.level, second.level])),
          interval: 1,
        }),
        nameTextStyle: {
          color: this.themeService.chartPalette().text,
          fontSize: 11,
        },
        axisLabel: {
          color: this.themeService.chartPalette().text,
          fontSize: 11,
          formatter: yAxisFormatter,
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
      series: series.map((item) => ({
        name: item.name,
        type: 'line',
        data: item.data,
        showSymbol: rows.length <= 24,
        symbolSize: 5,
        smooth: true,
        lineStyle: {
          width: 2.3,
          color: item.color,
        },
        itemStyle: {
          color: item.color,
        },
        emphasis: {
          focus: 'series',
        },
      })),
    };
  }
}
