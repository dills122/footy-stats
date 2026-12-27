import { ClubMetadataStore } from '@app/store/club-metadata.store';
import { CommonModule } from '@angular/common';
import {
  afterNextRender,
  Component,
  computed,
  effect,
  ElementRef,
  HostListener,
  inject,
  Injector,
  signal,
  linkedSignal,
  untracked,
  viewChild,
  viewChildren,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { LineChart } from 'echarts/charts';
import {
  AriaComponent,
  DataZoomComponent,
  GridComponent,
  LegendComponent,
  MarkAreaComponent,
  MarkPointComponent,
  TooltipComponent,
} from 'echarts/components';
import type { EChartsCoreOption } from 'echarts/core';
import * as echarts from 'echarts/core';
import { CanvasRenderer } from 'echarts/renderers';
import { NgxEchartsDirective, provideEchartsCore } from 'ngx-echarts';
import { ActivatedRoute, ParamMap, Router, RouterLink } from '@angular/router';
import { injectSeasonNavigation } from '@app/components/season-readout/season-navigation';
import { SeasonReadout } from '@app/components/season-readout/season-readout';
import { ArchiveLoadState } from '@app/components/archive-load-state/archive-load-state';
import { DataExportMenu } from '@app/components/data-export-menu/data-export-menu';
import { AppTheme, ThemeService } from '@app/services/theme.service';
import { LeagueStore } from '@app/store/league.store';
import { DataLoaderService } from '@app/store/services/hydrate-store-json';
import { competitionLevel } from '@app/utils/competition-level';
import { buildClubSelections } from '@app/utils/club-selections';
import { normalizeClubSearchText } from '@app/utils/club-aliases';
import { clubSearchMatcher, normalizeClubSearch } from '@app/utils/club-search';
import type { ExportRow, ExportSummary } from '@app/utils/data-export';
import {
  getWartimeSuspensionLabelForSpan,
  getWartimeSuspensionRanges,
} from '@app/utils/wartime-suspensions';
import { isRelegated, outcomeLabel } from '@app/utils/season-outcome';

interface TeamSeriesPoint {
  teamId: number;
  clubId: string | null;
  teamName: string;
  season: number;
  tier: number;
  competition: string;
  wasPromoted: boolean;
  wasRelegated: boolean;
  wasReprieved: boolean;
  wasReElected: boolean;
  outcomeStatus?: string | null;
}

interface TeamSeries {
  teamId: number;
  teamName: string;
  color: string;
  dash: number[];
  points: TeamSeriesPoint[];
}

interface ClubQuickPickGroup {
  id: string;
  label: string;
  description: string;
  teamNames: string[];
}

interface ClubQuickPickResolvedGroup extends ClubQuickPickGroup {
  teams: { id: number; name: string }[];
}

interface MovementChartSetup {
  id: string;
  label: string;
  era: string;
  description: string;
  teamNames: string[];
  startSeason: number | null;
  endSeason: number | null;
}

type ChartDetailMode = 'path' | 'events';

const PATH_DASHES = [
  [],
  [8, 4],
  [2, 3],
  [8, 3, 2, 3],
  [4, 3],
  [12, 4],
  [6, 3, 2, 3, 2, 3],
  [2, 5],
  [12, 3, 4, 3],
  [4, 5],
];

const TEAM_COLOR_POOLS: Record<AppTheme, string[]> = {
  terrace: [
    '#b45309',
    '#047857',
    '#1d4ed8',
    '#0e7490',
    '#be123c',
    '#4d7c0f',
    '#6d28d9',
    '#9a3412',
    '#7e22ce',
    '#0f766e',
    '#475569',
  ],
  clubhouse: [
    '#a24120',
    '#23704f',
    '#2852a5',
    '#176b82',
    '#a82545',
    '#567517',
    '#6332a8',
    '#8d4318',
    '#78277e',
    '#176b62',
    '#515a66',
  ],
  floodlights: [
    '#f6b44f',
    '#4fd1a4',
    '#7aa2ff',
    '#55c2d9',
    '#f26d86',
    '#a3cf62',
    '#a78bfa',
    '#f59e5b',
    '#c084fc',
    '#5eead4',
    '#cbd5e1',
  ],
};

const MOVEMENT_CHART_THEME: Record<
  AppTheme,
  {
    textStrong: string;
    textSubtle: string;
    inactive: string;
    axis: string;
    grid: string;
    tooltipBackground: string;
    tooltipBorder: string;
    tooltipText: string;
    zoomBackground: string;
    zoomFiller: string;
    zoomBorder: string;
    zoomHandle: string;
    zoomHandleBorder: string;
    zoomDataLine: string;
    zoomDataArea: string;
  }
> = {
  terrace: {
    textStrong: '#17362b',
    textSubtle: '#3b554a',
    inactive: '#68766e',
    axis: '#9d9273',
    grid: 'rgba(23, 54, 43, 0.16)',
    tooltipBackground: 'rgba(20, 50, 39, 0.97)',
    tooltipBorder: '#c9bea0',
    tooltipText: '#fff9e8',
    zoomBackground: '#e8dfc7',
    zoomFiller: 'rgba(180, 83, 9, 0.2)',
    zoomBorder: '#aa9e7d',
    zoomHandle: '#9b4b0b',
    zoomHandleBorder: '#fff9e8',
    zoomDataLine: '#5d6e64',
    zoomDataArea: 'rgba(59, 85, 74, 0.16)',
  },
  clubhouse: {
    textStrong: '#35251f',
    textSubtle: '#5a453c',
    inactive: '#6f625a',
    axis: '#ab8d75',
    grid: 'rgba(53, 37, 31, 0.15)',
    tooltipBackground: 'rgba(82, 25, 32, 0.97)',
    tooltipBorder: '#d2b69b',
    tooltipText: '#fff6e5',
    zoomBackground: '#eadcc8',
    zoomFiller: 'rgba(141, 47, 59, 0.19)',
    zoomBorder: '#b99b80',
    zoomHandle: '#8d2f3b',
    zoomHandleBorder: '#fff6e5',
    zoomDataLine: '#756157',
    zoomDataArea: 'rgba(90, 69, 60, 0.15)',
  },
  floodlights: {
    textStrong: '#f2ecd8',
    textSubtle: '#c6d0c5',
    inactive: '#8fa097',
    axis: '#536a60',
    grid: 'rgba(198, 208, 197, 0.17)',
    tooltipBackground: 'rgba(5, 14, 11, 0.97)',
    tooltipBorder: '#355045',
    tooltipText: '#f2ecd8',
    zoomBackground: '#1b3028',
    zoomFiller: 'rgba(132, 213, 117, 0.2)',
    zoomBorder: '#48685b',
    zoomHandle: '#84d575',
    zoomHandleBorder: '#14231d',
    zoomDataLine: '#9eaea2',
    zoomDataArea: 'rgba(158, 174, 162, 0.16)',
  },
};

const MOVEMENT_CHART_MIN_HEIGHT = 320;
const MOVEMENT_CHART_MAX_HEIGHT = 560;
const MOVEMENT_CHART_VERTICAL_CHROME = 148;
const MOVEMENT_CHART_TIER_GAP = 82;

const DEFAULT_STARTER_TEAM_NAMES = [
  'Arsenal',
  'Chelsea',
  'Liverpool',
  'Manchester City',
  'Manchester United',
  'Tottenham Hotspur',
] as const;

const DEFAULT_CHART_SETUP_ID = 'big-six-premier-league-era';

const MOVEMENT_CHART_SETUPS: MovementChartSetup[] = [
  {
    id: DEFAULT_CHART_SETUP_ID,
    label: 'Big Six, Premier League era',
    era: '1992 onward',
    description: 'The modern Big Six across the Premier League era.',
    teamNames: [...DEFAULT_STARTER_TEAM_NAMES],
    startSeason: 1992,
    endSeason: null,
  },
  {
    id: 'big-six-all-time',
    label: 'Big Six, full archive',
    era: 'All seasons',
    description: 'Modern heavyweights across the full recorded league archive.',
    teamNames: [...DEFAULT_STARTER_TEAM_NAMES],
    startSeason: null,
    endSeason: null,
  },
  {
    id: 'north-west-rivalries',
    label: 'North West rivalries',
    era: '1890 onward',
    description: 'Liverpool, Everton, Manchester United, and Manchester City over the long run.',
    teamNames: ['Liverpool', 'Everton', 'Manchester United', 'Manchester City'],
    startSeason: 1890,
    endSeason: null,
  },
  {
    id: 'north-london',
    label: 'North London',
    era: '1893 onward',
    description:
      'Arsenal and Tottenham through early league entry, promotion, and modern stability.',
    teamNames: ['Arsenal', 'Tottenham Hotspur'],
    startSeason: 1893,
    endSeason: null,
  },
  {
    id: 'manchester',
    label: 'Manchester divide',
    era: '1890 onward',
    description: 'United and City from Newton Heath and Ardwick roots to the Premier League era.',
    teamNames: ['Manchester United', 'Manchester City'],
    startSeason: 1890,
    endSeason: null,
  },
  {
    id: 'premier-league-powers',
    label: 'Premier League powers',
    era: '1992 onward',
    description: 'The familiar Premier League contenders from the competition reset onward.',
    teamNames: [
      'Arsenal',
      'Chelsea',
      'Liverpool',
      'Manchester City',
      'Manchester United',
      'Tottenham Hotspur',
      'Newcastle United',
    ],
    startSeason: 1992,
    endSeason: null,
  },
  {
    id: 'leeds-rise-fall',
    label: 'Leeds rise and fall',
    era: '1960-2004',
    description: 'Leeds against major rivals through ascent, title contention, and relegation.',
    teamNames: ['Leeds United', 'Manchester United', 'Liverpool', 'Chelsea'],
    startSeason: 1960,
    endSeason: 2004,
  },
  {
    id: 'outsider-champions',
    label: 'Outsider champions',
    era: '1988 onward',
    description: 'Blackburn and Leicester beside the clubs that shaped their title-era context.',
    teamNames: ['Blackburn Rovers', 'Leicester City', 'Manchester City', 'Chelsea'],
    startSeason: 1988,
    endSeason: null,
  },
  {
    id: 'midlands-old-powers',
    label: 'Midlands old powers',
    era: 'All seasons',
    description: 'Villa, Wolves, Albion, Birmingham, Derby, and Forest across the pyramid.',
    teamNames: [
      'Aston Villa',
      'Wolverhampton Wanderers',
      'West Bromwich Albion',
      'Birmingham',
      'Derby County',
      'Nottingham Forest',
    ],
    startSeason: null,
    endSeason: null,
  },
  {
    id: 'fallen-giants',
    label: 'Fallen giants',
    era: '1960 onward',
    description: 'Historic names with long arcs away from the top flight.',
    teamNames: [
      'Sunderland',
      'Sheffield Wednesday',
      'Ipswich Town',
      'Bolton Wanderers',
      'Preston North End',
      'Derby County',
    ],
    startSeason: 1960,
    endSeason: null,
  },
];

const CLUB_QUICK_PICK_GROUPS: ClubQuickPickGroup[] = [
  {
    id: 'common',
    label: 'Common Picks',
    description: 'Frequently compared clubs and modern heavyweights.',
    teamNames: [
      'Arsenal',
      'Chelsea',
      'Liverpool',
      'Manchester City',
      'Manchester United',
      'Tottenham Hotspur',
      'Newcastle United',
      'Aston Villa',
      'Everton',
      'Leeds United',
    ],
  },
  {
    id: 'big-six',
    label: 'Big Six',
    description: 'Fast add for the clubs most people reach for first.',
    teamNames: [
      'Arsenal',
      'Chelsea',
      'Liverpool',
      'Manchester City',
      'Manchester United',
      'Tottenham Hotspur',
    ],
  },
  {
    id: 'historic',
    label: 'Historic Clubs',
    description: 'Older powers and long-running names across the pyramid.',
    teamNames: [
      'Blackburn Rovers',
      'Derby County',
      'Ipswich Town',
      'Nottingham Forest',
      'Sheffield Wednesday',
      'Sunderland',
      'Wolverhampton Wanderers',
      'Preston North End',
      'Bolton Wanderers',
      'Huddersfield Town',
    ],
  },
] as const;

echarts.use([
  LineChart,
  AriaComponent,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  DataZoomComponent,
  MarkAreaComponent,
  MarkPointComponent,
  CanvasRenderer,
]);

@Component({
  selector: 'app-movement-explorer',
  imports: [
    SeasonReadout,
    CommonModule,
    RouterLink,
    NgxEchartsDirective,
    DataExportMenu,
    ArchiveLoadState,
  ],
  templateUrl: './movement-explorer.html',
  styleUrl: './movement-explorer.scss',
  providers: [provideEchartsCore({ echarts })],
})
export class MovementExplorer {
  private store = inject(LeagueStore);
  private readonly clubMetadata = inject(ClubMetadataStore);
  protected readonly loadStatus = inject(DataLoaderService).loadStatus;
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private themeService = inject(ThemeService);

  readonly maxSelectedTeams = 10;
  readonly availablePresets = [
    { id: 'last-10', label: 'Last 10' },
    { id: 'last-20', label: 'Last 20' },
    { id: 'last-50', label: 'Last 50' },
    { id: 'all', label: 'All Time' },
  ] as const;
  readonly chartDetailModes: { id: ChartDetailMode; label: string }[] = [
    { id: 'path', label: 'Path' },
    { id: 'events', label: 'Events' },
  ];

  // Numeric team IDs are local to one archive. Keep identity across refreshes and reverts.
  private readonly requestedNames = signal<string[]>([]);
  protected readonly legacyLink = signal(false);
  readonly selectedTeamIds = computed(() => this.getTeamIdsForNames(this.requestedNames()));
  protected readonly missingTeamNames = computed(() => {
    const available = new Set(this.teams().map((team) => team.name));
    return this.requestedNames().filter((name) => !available.has(name));
  });
  clubSearchTerm = signal<string>('');
  activeClubQuickPick = signal<string>('common');
  quickPickMenuOpen = signal<boolean>(false);
  selectedStartSeason = signal<number | null>(null);
  selectedEndSeason = signal<number | null>(null);
  activePreset = signal<string>('last-20');
  configCollapsed = signal<boolean>(false);
  chartSetupsCollapsed = signal<boolean>(true);
  chartDetailMode = signal<ChartDetailMode>('path');
  activeChartSetupId = signal<string>(DEFAULT_CHART_SETUP_ID);
  private readonly focusedName = signal<string | null>(null);
  readonly focusedTeamId = computed(
    () =>
      this.selectedTeams().find(
        (team) => team.name === this.focusedName() && this.visibleTeamIds().has(team.id)
      )?.id ?? null
  );
  protected readonly seasonDataOpen = signal(false);
  protected readonly outcomeLabel = outcomeLabel;
  isCompactViewport = signal<boolean>(this.readIsCompactViewport());
  protected readonly selectedSeason = linkedSignal(() => this.selectedRange().at(-1) ?? null);
  private lastRouteQuery?: ParamMap;
  private readonly seasonNavigation = injectSeasonNavigation();
  private pushHistory: 'mode' | 'season' | null = null;
  private lastSyncedQueryState = '';
  private hasAppliedInitialUrlState = signal<boolean>(false);
  private queryParamMapSignal = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });

  private readonly clubIndex = computed(() =>
    buildClubSelections(
      this.store.getTeams(),
      this.entries(),
      this.clubMetadata.getAllClubMetadata()
    )
  );
  teams = computed(() => this.clubIndex().options);
  seasons = computed(() =>
    this.store
      .getSeasons()
      .slice()
      .sort((a, b) => a - b)
  );
  minSeason = computed(() => this.seasons()[0] ?? 1888);
  maxSeason = computed(() => this.seasons()[this.seasons().length - 1] ?? 2024);
  entries = computed(() => this.store.getFullTable());

  selectedTeams = computed(() => {
    const selectedIds = new Set(this.selectedTeamIds());
    return this.teams().filter((team) => selectedIds.has(team.id));
  });

  filteredTeamOptions = computed(() => {
    const selectedIds = new Set(this.selectedTeamIds());
    const matches = clubSearchMatcher(this.clubSearchTerm());
    return this.teams()
      .filter((team) => !selectedIds.has(this.clubIndex().byId.get(team.id)!))
      .filter((team) => matches(team.name))
      .slice(0, 14);
  });

  hasClubSearchTerm = computed(() => Boolean(this.clubSearchTerm().trim()));

  clubQuickPickGroups = computed<ClubQuickPickResolvedGroup[]>(() => {
    const teams = this.teams();
    const selectedIds = new Set(this.selectedTeamIds());
    return CLUB_QUICK_PICK_GROUPS.map((group) => ({
      ...group,
      teams: group.teamNames
        .flatMap((teamName) => {
          const team = teams.find((candidate) => candidate.name === teamName);
          return team ? [{ id: team.id, name: team.name }] : [];
        })
        .filter((team) => !selectedIds.has(this.clubIndex().byId.get(team.id)!)),
    }));
  });

  activeClubQuickPickGroup = computed<ClubQuickPickResolvedGroup | null>(
    () =>
      this.clubQuickPickGroups().find((group) => group.id === this.activeClubQuickPick()) ??
      this.clubQuickPickGroups()[0] ??
      null
  );

  chartSetups = computed(() =>
    MOVEMENT_CHART_SETUPS.map((setup) => ({
      ...setup,
      teamCount: this.getTeamIdsForNames(setup.teamNames).length,
    })).filter((setup) => setup.teamCount > 0)
  );

  activeChartSetup = computed(
    () => MOVEMENT_CHART_SETUPS.find((setup) => setup.id === this.activeChartSetupId()) ?? null
  );

  chartContextTitle = computed(() => {
    const teams = this.selectedTeams();
    return (
      this.activeChartSetup()?.label ?? (teams.length === 1 ? teams[0].name : 'Custom comparison')
    );
  });

  selectedSeasonRangeLabel = computed(() => {
    const start = this.selectedStartSeason();
    const end = this.selectedEndSeason();

    if (start === null || end === null) {
      return 'No season range selected';
    }

    return start === end ? String(start) : `${start}-${end}`;
  });

  selectedSeasonCount = computed(() => this.selectedRange().length);

  visibleTierBounds = computed(() => {
    const tierValues = this.teamSeries().flatMap((series) =>
      series.points.map((point) => point.tier)
    );
    const allTiers = this.tierLevels();
    const globalMaxTier = allTiers.length ? Math.max(...allTiers) : 7;

    if (!tierValues.length) {
      return {
        min: 1,
        max: globalMaxTier,
      };
    }

    const minVisibleTier = Math.min(...tierValues);
    const maxVisibleTier = Math.max(...tierValues);
    const visibleTierCount = maxVisibleTier - minVisibleTier + 1;

    if (visibleTierCount === 1) {
      return {
        min: Math.max(1, minVisibleTier - 1),
        max: Math.min(globalMaxTier, maxVisibleTier + 1),
      };
    }

    return {
      min: minVisibleTier,
      max: maxVisibleTier,
    };
  });

  movementChartHeight = computed(() => {
    if (this.isCompactViewport()) {
      return 300;
    }

    const tierBounds = this.visibleTierBounds();
    const tierIntervals = Math.max(1, tierBounds.max - tierBounds.min);
    const preferredHeight =
      MOVEMENT_CHART_VERTICAL_CHROME + tierIntervals * MOVEMENT_CHART_TIER_GAP;

    return Math.min(
      MOVEMENT_CHART_MAX_HEIGHT,
      Math.max(MOVEMENT_CHART_MIN_HEIGHT, preferredHeight)
    );
  });

  selectedRange = computed(() => {
    const allSeasons = this.seasons();
    const startSeason = this.selectedStartSeason();
    const endSeason = this.selectedEndSeason();

    if (!allSeasons.length || startSeason === null || endSeason === null) {
      return [];
    }

    const lower = Math.min(startSeason, endSeason);
    const upper = Math.max(startSeason, endSeason);
    return allSeasons.filter((season) => season >= lower && season <= upper);
  });

  tierLevels = computed(() => {
    const availableTierValues = this.entries().map((entry) =>
      competitionLevel(entry.season, entry.tier)
    );

    if (!availableTierValues.length) {
      return [1, 2, 3, 4, 5, 6, 7];
    }

    const maxTier = Math.max(...availableTierValues);
    return Array.from({ length: maxTier }, (_, idx) => idx + 1);
  });

  teamSeries = computed<TeamSeries[]>(() => {
    const selected = this.selectedTeamIds();
    const range = new Set(this.selectedRange());
    const teamColorPool = TEAM_COLOR_POOLS[this.themeService.activeTheme()];
    if (!selected.length || !range.size) {
      return [];
    }

    const { optionById, entriesFor } = this.clubIndex();
    return selected
      .map((teamId, idx) => {
        const team = optionById.get(teamId);
        const points = entriesFor(teamId)
          .filter((entry) => range.has(entry.season))
          .map(
            (entry): TeamSeriesPoint => ({
              teamId: entry.teamId,
              clubId: entry.clubId,
              teamName: this.store.getTeamNameById(entry.teamId),
              season: entry.season,
              tier: competitionLevel(entry.season, entry.tier),
              competition: this.store.getCompetitionName(entry.season, entry.tier),
              wasPromoted: entry.wasPromoted,
              wasRelegated: entry.wasRelegated,
              wasReprieved: entry.wasReprieved,
              wasReElected: entry.wasReElected,
              outcomeStatus: entry.outcomeStatus,
            })
          )
          .sort((a, b) => a.season - b.season);
        if (!team || !points.length) {
          return null;
        }
        return {
          teamId,
          teamName: team.id < 0 ? team.name : points.at(-1)!.teamName,
          dash: PATH_DASHES[idx],
          color: teamColorPool[idx % teamColorPool.length],
          points,
        };
      })
      .filter((series): series is TeamSeries => series !== null);
  });
  protected readonly visibleTeamIds = computed(
    () => new Set(this.teamSeries().map((series) => series.teamId))
  );
  protected readonly clubsOutsideRange = computed(() =>
    this.selectedTeams()
      .filter((team) => !this.visibleTeamIds().has(team.id))
      .map((team) => team.name)
  );

  exportSummary = computed<ExportSummary>(() => ({
    page: 'Movement Explorer',
    chart: this.chartContextTitle(),
    seasonRange: this.selectedSeasonRangeLabel(),
    seasons: this.selectedSeasonCount(),
    clubs: this.selectedTeams().map((team) => team.name),
    detailMode: this.chartDetailMode(),
  }));
  exportRows = computed<ExportRow[]>(() =>
    this.teamSeries().flatMap((series) =>
      series.points.map((point) => ({
        teamId: point.teamId,
        clubId: point.clubId,
        sourceClubId: point.clubId
          ? (this.clubMetadata.getClubById(point.clubId)?.clubId ?? point.clubId)
          : null,
        teamName: point.teamName,
        season: point.season,
        tier: point.tier,
        tierLabel: point.competition,
        wasPromoted: point.wasPromoted,
        wasRelegated: point.wasRelegated,
        wasReprieved: point.wasReprieved,
        wasReElected: point.wasReElected,
        outcomeStatus: point.outcomeStatus,
      }))
    )
  );
  exportData = computed(() => ({
    selectedTeamIds: this.selectedTeamIds(),
    selectedTeams: this.selectedTeams(),
    selectedRange: this.selectedRange(),
    chartDetailMode: this.chartDetailMode(),
    series: this.teamSeries(),
  }));
  exportFilename = computed(() => `footy-stats-movement-${this.selectedSeasonRangeLabel()}`);

  protected readonly sharedPaths = computed(() => {
    const groups = new Map<string, TeamSeries[]>();
    for (const team of this.teamSeries()) {
      const key = team.points.map(({ season, tier }) => `${season}-${tier}`).join(',');
      const group = groups.get(key) ?? [];
      group.push(team);
      groups.set(key, group);
    }
    if (groups.size === this.teamSeries().length) return [];

    const names = new Intl.ListFormat('en');
    return Array.from(groups.values(), (group) => {
      const clubs = names.format(group.map((team) => team.teamName));
      const tiers = Array.from(new Set(group[0].points.map(({ tier }) => tier))).sort(
        (a, b) => a - b
      );
      const levels =
        tiers.length === 1 ? 'Tier ' + tiers[0] : 'Tiers ' + names.format(tiers.map(String));
      return group.length > 1
        ? `${clubs} share one path (${levels}).`
        : `${clubs} follows a separate path (${levels}).`;
    });
  });

  protected readonly readings = computed(() => {
    const focused = this.focusedTeamId();
    const series = this.teamSeries().map((team) => ({
      id: team.teamId,
      name: team.teamName,
      points: new Map(team.points.map((point) => [point.season, point])),
    }));
    return this.selectedRange().map((season) => {
      const hasRows = series.some(
        ({ id, points }) => (focused === null || id === focused) && points.has(season)
      );
      const suspension =
        !series.some(({ points }) => points.has(season)) &&
        getWartimeSuspensionLabelForSpan(season, season);
      const detail = suspension
        ? `League suspended during the ${suspension}.`
        : series
            .map(({ name, points }) => {
              const point = points.get(season);
              if (!point) return name + ' (no record)';
              const label = outcomeLabel(point);
              const movement = label ? ', ' + label.toLowerCase() : '';
              return `${point.teamName} (Tier ${point.tier}${movement}) — ${point.competition}`;
            })
            .join(' · ');
      return { season, detail, hasRows };
    });
  });

  chartOptions = computed<EChartsCoreOption>(() => {
    const seasons = this.selectedRange();
    const tierBounds = this.visibleTierBounds();
    const series = this.teamSeries();
    const wartimeSuspensionRanges = getWartimeSuspensionRanges(seasons);
    const showMovementEvents = this.chartDetailMode() === 'events';
    const isCompactViewport = this.isCompactViewport();
    const isDenseComparison = series.length >= 5 || seasons.length >= 45;
    const showWartimeLabels = !isDenseComparison && seasons.length <= 60;
    const chartTheme = MOVEMENT_CHART_THEME[this.themeService.activeTheme()];
    const pathOpacity = isDenseComparison ? 0.88 : 0.94;
    const pathWidth = isDenseComparison ? 2.4 : 2.7;
    const focusedTeamId = this.focusedTeamId();
    const chartTeamNames = new Intl.ListFormat('en', {
      style: 'long',
      type: 'conjunction',
    }).format(series.map((team) => team.teamName));
    const chartSeasonRange =
      seasons.length === 1
        ? `in ${seasons[0]}`
        : `from ${seasons[0]} to ${seasons[seasons.length - 1]}`;
    const wartimeMarkAreas = wartimeSuspensionRanges.map((range) => [
      {
        name: range.label,
        xAxis: String(range.startSeason),
        itemStyle: {
          color: 'rgba(245, 158, 11, 0.12)',
          borderColor: 'rgba(245, 158, 11, 0.32)',
          borderWidth: 1,
        },
        label: {
          show: showWartimeLabels,
          color: '#fde68a',
          fontSize: 12,
          fontWeight: 700,
          formatter: range.label,
          position: 'insideTop',
        },
        emphasis: {
          label: {
            color: '#fef3c7',
          },
        },
      },
      {
        xAxis: String(range.endSeason),
      },
    ]);

    if (!seasons.length || !series.length) {
      return {
        animation: false,
        xAxis: { type: 'category', data: [] },
        yAxis: { type: 'value' },
        series: [],
      };
    }

    const chartSeries = series.map((team, index) => {
      const pointsBySeason = new Map(team.points.map((point) => [point.season, point]));
      const lineData: (number | null)[] = seasons.map(
        (season) => pointsBySeason.get(season)?.tier ?? null
      );
      const isFocused = focusedTeamId === team.teamId;
      const seriesOpacity = focusedTeamId === null ? pathOpacity : isFocused ? 0.96 : 0.14;

      const promotedMarkers = team.points
        .filter((point) => point.wasPromoted)
        .map((point) => ({
          coord: [String(point.season), point.tier],
          symbol: 'circle',
          symbolSize: 9,
          itemStyle: { color: '#16a34a', borderColor: '#0f172a', borderWidth: 1 },
        }));

      const relegatedMarkers = team.points.filter(isRelegated).map((point) => ({
        coord: [String(point.season), point.tier],
        symbol: 'diamond',
        symbolSize: 9,
        itemStyle: { color: '#dc2626', borderColor: '#0f172a', borderWidth: 1 },
      }));

      return {
        name: team.teamName,
        type: 'line',
        data: lineData,
        connectNulls: false,
        showSymbol: false,
        symbol: 'circle',
        symbolSize: 5,
        lineStyle: {
          type: isCompactViewport && team.dash.length ? team.dash : 'solid',
          width: isFocused ? 2.8 : pathWidth,
          color: team.color,
          opacity: seriesOpacity,
        },
        itemStyle: {
          color: team.color,
          opacity: seriesOpacity,
        },
        emphasis: {
          focus: 'series',
          lineStyle: { width: 3.4, opacity: 1 },
          itemStyle: { opacity: 1 },
        },
        markPoint: {
          data: showMovementEvents ? [...promotedMarkers, ...relegatedMarkers] : [],
          silent: true,
          z: 6,
          itemStyle: {
            opacity: 0.82,
          },
        },
        ...(index === 0 && wartimeMarkAreas.length
          ? {
              markArea: {
                silent: false,
                tooltip: {
                  formatter: (params: { name?: string }) =>
                    `${params.name ?? 'Wartime suspension'}: no official league table`,
                },
                data: wartimeMarkAreas,
              },
            }
          : {}),
      };
    });

    return {
      animation: false,
      aria: {
        enabled: true,
        description: `Club movement by tier ${chartSeasonRange} for ${chartTeamNames}.`,
      },
      backgroundColor: 'transparent',
      grid: {
        left: isCompactViewport ? 58 : 184,
        right: isCompactViewport ? 14 : 40,
        top: isCompactViewport ? 16 : 60,
        bottom: isCompactViewport ? 62 : 84,
        containLabel: false,
      },
      legend: {
        show: !isCompactViewport,
        top: 14,
        left: 18,
        icon: 'roundRect',
        itemWidth: 24,
        itemHeight: 8,
        itemGap: 18,
        inactiveColor: chartTheme.inactive,
        inactiveBorderColor: chartTheme.inactive,
        inactiveBorderWidth: 2,
        textStyle: {
          color: chartTheme.textStrong,
          fontSize: 14,
          fontWeight: 700,
        },
      },
      tooltip: {
        trigger: 'axis',
        showContent: false,
        axisPointer: { type: 'line' },
        backgroundColor: chartTheme.tooltipBackground,
        borderColor: chartTheme.tooltipBorder,
        textStyle: {
          color: chartTheme.tooltipText,
        },
      },
      xAxis: {
        type: 'category',
        data: seasons.map((season) => String(season)),
        boundaryGap: false,
        axisLabel: {
          color: chartTheme.textSubtle,
          fontSize: isCompactViewport ? 10 : 13,
          margin: isCompactViewport ? 9 : 16,
          hideOverlap: true,
        },
        axisLine: {
          lineStyle: { color: chartTheme.axis },
        },
        axisTick: { show: false },
      },
      yAxis: {
        type: 'value',
        min: tierBounds.min,
        max: tierBounds.max,
        interval: 1,
        inverse: true,
        axisLabel: {
          color: chartTheme.textStrong,
          fontSize: isCompactViewport ? 10 : 13,
          fontWeight: 700,
          margin: isCompactViewport ? 7 : 12,
          formatter: (value: number) =>
            isCompactViewport ? this.compactTierLabel(value) : this.tierLabel(value),
        },
        axisLine: { show: false },
        splitLine: {
          lineStyle: { color: chartTheme.grid },
        },
      },
      dataZoom: [
        {
          type: 'slider',
          xAxisIndex: 0,
          height: isCompactViewport ? 18 : 24,
          bottom: isCompactViewport ? 8 : 12,
          filterMode: 'none',
          backgroundColor: chartTheme.zoomBackground,
          fillerColor: chartTheme.zoomFiller,
          borderColor: chartTheme.zoomBorder,
          dataBackground: {
            lineStyle: { color: chartTheme.zoomDataLine, opacity: 0.55 },
            areaStyle: { color: chartTheme.zoomDataArea, opacity: 1 },
          },
          selectedDataBackground: {
            lineStyle: { color: chartTheme.textSubtle, opacity: 0.8 },
            areaStyle: { color: chartTheme.zoomFiller, opacity: 1 },
          },
          handleStyle: {
            color: chartTheme.zoomHandle,
            borderColor: chartTheme.zoomHandleBorder,
          },
          textStyle: {
            color: chartTheme.textSubtle,
            fontSize: isCompactViewport ? 10 : 12,
          },
        },
      ],
      series: chartSeries,
    };
  });

  constructor() {
    effect(() => {
      const allSeasons = this.seasons();
      if (!allSeasons.length) {
        return;
      }

      const latestSeason = allSeasons.at(-1)!;
      const earliestSeason = allSeasons[0];
      const start = this.selectedStartSeason();
      const end = this.selectedEndSeason();

      if (end === null || !allSeasons.includes(end)) {
        this.selectedEndSeason.set(latestSeason);
      }

      if (start === null || !allSeasons.includes(start)) {
        this.selectedStartSeason.set(Math.max(earliestSeason, latestSeason - 19));
      }
    });

    effect(() => {
      const seasons = this.seasons();
      const teams = this.teams();
      const query = this.queryParamMapSignal();
      if (!seasons.length || !teams.length || query === this.lastRouteQuery) return;
      this.lastRouteQuery = query;
      const keys = ['teams', 'start', 'end', 'preset', 'collapsed', 'setup', 'mode', 'season'];
      const state = JSON.stringify(Object.fromEntries(keys.map((key) => [key, query.get(key)])));
      if (state === this.lastSyncedQueryState) return;

      this.lastSyncedQueryState = state;
      untracked(() => {
        this.applyStateFromQuery(query);
        this.chartDetailMode.set(query.get('mode') === 'events' ? 'events' : 'path');
        const season = Number(query.get('season'));
        const range = this.selectedRange();
        this.selectedSeason.set(range.includes(season) ? season : (range.at(-1) ?? null));
      });
      this.hasAppliedInitialUrlState.set(true);
    });

    effect((onCleanup) => {
      if (!this.hasAppliedInitialUrlState()) {
        return;
      }

      const teams = this.requestedNames().join(',');
      const start = this.selectedStartSeason();
      const end = this.selectedEndSeason();
      const preset = this.activePreset();
      const collapsed = this.configCollapsed();
      const setup = this.activeChartSetupId();

      const nextQuery: Record<string, string | null> = {
        teams: teams || null,
        start: start === null ? null : String(start),
        end: end === null ? null : String(end),
        preset: preset || null,
        collapsed: collapsed ? '1' : null,
        setup: setup || null,
        mode: this.chartDetailMode() === 'events' ? 'events' : null,
        season: this.selectedSeason() === end ? null : String(this.selectedSeason()),
      };

      const nextQueryState = JSON.stringify(nextQuery);
      const push = this.pushHistory;
      this.pushHistory = null;
      if (nextQueryState === this.lastSyncedQueryState) {
        return;
      }

      const navigate = () => {
        this.lastSyncedQueryState = nextQueryState;
        void this.router.navigate([], {
          relativeTo: this.route,
          queryParams: nextQuery,
          queryParamsHandling: 'merge',
          replaceUrl: !push,
          info: push === 'season' ? this.seasonNavigation : undefined,
        });
      };
      if (push) return navigate();
      const timeoutId = window.setTimeout(navigate, 140);

      onCleanup(() => window.clearTimeout(timeoutId));
    });
  }

  setSelectedTeamIds(ids: number[]) {
    this.legacyLink.set(false);
    this.setRequestedNames(ids.map((id) => this.clubIndex().optionById.get(id)!.name));
  }

  addTeam(teamId: number) {
    const selected = this.selectedTeamIds();
    if (
      selected.includes(this.clubIndex().byId.get(teamId)!) ||
      selected.length >= this.maxSelectedTeams
    ) {
      return;
    }
    this.setSelectedTeamIds([...selected, teamId]);
    this.clubSearchTerm.set('');
    this.activeChartSetupId.set('');
  }

  addQuickPickTeam(teamId: number) {
    this.addTeam(teamId);
  }

  private readonly injector = inject(Injector);
  private readonly removeButtons = viewChildren<ElementRef<HTMLButtonElement>>('removeButton');
  private readonly searchField = viewChild<ElementRef<HTMLInputElement>>('clubSearch');

  private restorePickerFocus(index = -1) {
    afterNextRender(
      () => {
        const buttons = this.removeButtons();
        const adjacent = buttons[Math.min(index, buttons.length - 1)];
        (adjacent ?? this.searchField())?.nativeElement.focus();
      },
      { injector: this.injector }
    );
  }

  removeTeam(teamId: number) {
    const index = this.selectedTeams().findIndex((team) => team.id === teamId);
    if (this.focusedTeamId() === teamId) {
      this.focusedName.set(null);
    }
    this.setSelectedTeamIds(this.selectedTeamIds().filter((id) => id !== teamId));
    this.activeChartSetupId.set('');
    this.restorePickerFocus(index);
  }

  clearSelectedTeams() {
    this.setSelectedTeamIds([]);
    this.focusedName.set(null);
    this.activeChartSetupId.set('');
    this.restorePickerFocus();
  }

  primaryClubId(team: { clubIds?: string[] }): string | null {
    return team.clubIds?.[0] ?? null;
  }

  private readonly searchResults = viewChildren<ElementRef<HTMLButtonElement>>('clubResult');

  protected addExactMatch(event: Event) {
    if (event instanceof KeyboardEvent && event.isComposing) return;
    const matches = this.filteredTeamOptions();
    if (
      matches.length === 1 &&
      normalizeClubSearchText(matches[0].name) === normalizeClubSearch(this.clubSearchTerm())
    ) {
      event.preventDefault();
      this.addTeam(matches[0].id);
    }
  }

  protected focusResult(event: Event, index: number, search: HTMLInputElement) {
    const target = index < 0 ? search : this.searchResults()[index]?.nativeElement;
    if (target) {
      event.preventDefault();
      target.focus();
    }
  }

  onClubSearchInput(value: string) {
    this.clubSearchTerm.set(value);
  }

  setActiveClubQuickPick(groupId: string) {
    this.activeClubQuickPick.set(groupId);
  }

  toggleQuickPickMenu() {
    this.quickPickMenuOpen.set(!this.quickPickMenuOpen());
  }

  closeQuickPickMenu() {
    this.quickPickMenuOpen.set(false);
  }

  @HostListener('document:click', ['$event.target'])
  onDocumentClick(target: EventTarget | null) {
    if (!this.quickPickMenuOpen() || !(target instanceof Element)) {
      return;
    }

    if (!target.closest('.quick-pick-shell')) {
      this.closeQuickPickMenu();
    }
  }

  @HostListener('window:resize')
  onWindowResize() {
    this.isCompactViewport.set(this.readIsCompactViewport());
  }

  toggleConfigPanel() {
    this.configCollapsed.set(!this.configCollapsed());
  }

  toggleChartSetupsPanel() {
    this.chartSetupsCollapsed.set(!this.chartSetupsCollapsed());
  }

  setChartDetailMode(mode: ChartDetailMode) {
    if (mode === this.chartDetailMode()) return;
    this.pushHistory = 'mode';
    this.chartDetailMode.set(mode);
  }

  protected selectSeason(season: number) {
    if (season === this.selectedSeason()) return;
    this.pushHistory = 'season';
    this.selectedSeason.set(season);
  }

  toggleFocusedTeam(teamId: number) {
    if (!this.visibleTeamIds().has(teamId)) return;
    this.focusedName.set(
      this.focusedTeamId() === teamId ? null : this.clubIndex().optionById.get(teamId)!.name
    );
  }

  applyChartSetup(setupId: string) {
    const setup = MOVEMENT_CHART_SETUPS.find((candidate) => candidate.id === setupId);
    if (!setup) {
      return;
    }

    const min = this.minSeason();
    const max = this.maxSeason();
    const start = Math.max(min, Math.min(setup.startSeason ?? min, max));
    const end = Math.max(start, Math.min(setup.endSeason ?? max, max));
    const selectedTeamIds = this.getTeamIdsForNames(setup.teamNames).slice(
      0,
      this.maxSelectedTeams
    );

    this.setSelectedTeamIds(selectedTeamIds);
    this.focusedName.set(null);
    this.selectedStartSeason.set(start);
    this.selectedEndSeason.set(end);
    this.activePreset.set(start === min && end === max ? 'all' : '');
    this.activeClubQuickPick.set(setup.id === DEFAULT_CHART_SETUP_ID ? 'big-six' : 'common');
    this.activeChartSetupId.set(setup.id);
    this.configCollapsed.set(true);
  }

  onStartSeasonInput(rawValue: string) {
    const parsed = Number.parseInt(rawValue, 10);
    if (!Number.isFinite(parsed)) {
      return;
    }
    const min = this.minSeason();
    const max = this.maxSeason();
    const clamped = Math.max(min, Math.min(parsed, max));
    const currentEnd = this.selectedEndSeason() ?? max;
    this.selectedStartSeason.set(Math.min(clamped, currentEnd));
    this.activePreset.set('');
    this.activeChartSetupId.set('');
  }

  onEndSeasonInput(rawValue: string) {
    const parsed = Number.parseInt(rawValue, 10);
    if (!Number.isFinite(parsed)) {
      return;
    }
    const min = this.minSeason();
    const max = this.maxSeason();
    const clamped = Math.max(min, Math.min(parsed, max));
    const currentStart = this.selectedStartSeason() ?? min;
    this.selectedEndSeason.set(Math.max(clamped, currentStart));
    this.activePreset.set('');
    this.activeChartSetupId.set('');
  }

  setPreset(presetId: string) {
    const allSeasons = this.seasons();
    if (!allSeasons.length) {
      return;
    }

    const min = allSeasons[0];
    const max = allSeasons[allSeasons.length - 1];
    if (presetId === 'all') {
      this.selectedStartSeason.set(min);
      this.selectedEndSeason.set(max);
      this.activePreset.set(presetId);
      this.activeChartSetupId.set('');
      return;
    }

    const windowByPreset: Record<string, number> = {
      'last-10': 10,
      'last-20': 20,
      'last-50': 50,
    };
    const size = windowByPreset[presetId];
    if (!size) {
      return;
    }

    this.selectedStartSeason.set(Math.max(min, max - size + 1));
    this.selectedEndSeason.set(max);
    this.activePreset.set(presetId);
    this.activeChartSetupId.set('');
  }

  tierLabel(tier: number): string {
    return `Tier ${tier}`;
  }

  private compactTierLabel(tier: number): string {
    return `T${tier}`;
  }

  private readIsCompactViewport(): boolean {
    return typeof window !== 'undefined' && window.matchMedia('(max-width: 560px)').matches;
  }

  private applyStateFromQuery(query: ParamMap) {
    const teamsRaw = query.get('teams');
    const startRaw = query.get('start');
    const endRaw = query.get('end');
    const presetRaw = query.get('preset');
    const collapsedRaw = query.get('collapsed');
    const setupRaw = query.get('setup');
    const hasQueryState = ['teams', 'start', 'end', 'preset', 'collapsed', 'setup'].some((key) =>
      query.has(key)
    );
    const min = this.minSeason();
    const max = this.maxSeason();
    const parsedStart = Number.parseInt(startRaw ?? '', 10);
    const parsedEnd = Number.parseInt(endRaw ?? '', 10);

    if (!hasQueryState) {
      const defaultSetup =
        MOVEMENT_CHART_SETUPS.find((setup) => setup.id === DEFAULT_CHART_SETUP_ID) ??
        MOVEMENT_CHART_SETUPS[0];
      const defaultStart = Math.max(min, Math.min(defaultSetup.startSeason ?? min, max));
      const defaultEnd = Math.max(defaultStart, Math.min(defaultSetup.endSeason ?? max, max));

      this.setSelectedTeamIds(
        this.getTeamIdsForNames(defaultSetup.teamNames).slice(0, this.maxSelectedTeams)
      );
      this.selectedStartSeason.set(defaultStart);
      this.selectedEndSeason.set(defaultEnd);
      this.activePreset.set('');
      this.activeClubQuickPick.set('big-six');
      this.activeChartSetupId.set(DEFAULT_CHART_SETUP_ID);
      this.configCollapsed.set(true);
      return;
    }

    // Older shared links used numeric IDs. Resolve them against the active archive once.
    const tokens = (teamsRaw ?? '')
      .split(',')
      .map((token) => token.trim())
      .filter(Boolean);
    this.legacyLink.set(tokens.some((token) => /^\d+$/.test(token)));
    const names = tokens.map((token) =>
      /^\d+$/.test(token) ? (this.store.getTeamById(Number(token))?.name ?? token) : token
    );
    this.setRequestedNames(names);

    const end = Number.isFinite(parsedEnd) ? Math.max(min, Math.min(parsedEnd, max)) : max;
    const start = Number.isFinite(parsedStart) ? parsedStart : max - 19;
    this.selectedStartSeason.set(Math.max(min, Math.min(start, end)));
    this.selectedEndSeason.set(end);
    this.activePreset.set(
      presetRaw && this.availablePresets.some((preset) => preset.id === presetRaw) ? presetRaw : ''
    );
    this.activeChartSetupId.set(
      setupRaw && MOVEMENT_CHART_SETUPS.some((setup) => setup.id === setupRaw) ? setupRaw : ''
    );
    this.configCollapsed.set(collapsedRaw === '1');
  }

  private setRequestedNames(names: string[]) {
    const { byName } = this.clubIndex();
    const canonical = names.map((name) => {
      const id = byName.get(name);
      return id === undefined ? name : this.clubIndex().optionById.get(id)!.name;
    });
    this.requestedNames.set([...new Set(canonical)].slice(0, this.maxSelectedTeams));
  }

  private getTeamIdsForNames(teamNames: readonly string[]): number[] {
    const { byName } = this.clubIndex();
    const ids = teamNames.map((name) => byName.get(name)).filter((id) => id !== undefined);
    return [...new Set(ids)];
  }
}
