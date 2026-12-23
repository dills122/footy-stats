import { bestRecordedFinish } from '@app/utils/team-deep-stats';
import { isRelegated, outcomeLabel } from '@app/utils/season-outcome';
import { formatPoints } from '@app/utils/format-points';
import { formatSeason } from '@app/utils/format-season';
import { CommonModule } from '@angular/common';
import {
  AfterViewInit,
  Component,
  computed,
  ElementRef,
  inject,
  OnDestroy,
  signal,
  ViewChild,
} from '@angular/core';
import { ThemeService } from '@app/services/theme.service';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { LineChart } from 'echarts/charts';
import { GridComponent, MarkAreaComponent, TooltipComponent } from 'echarts/components';
import type { EChartsCoreOption } from 'echarts/core';
import * as echarts from 'echarts/core';
import { CanvasRenderer } from 'echarts/renderers';
import { NgxEchartsDirective, provideEchartsCore } from 'ngx-echarts';
import { DataExportMenu } from '@app/components/data-export-menu/data-export-menu';
import { DataIssueReportDialog } from '@app/components/data-issue-report-dialog/data-issue-report-dialog';
import type { LeagueTableEntry } from '@app/store/league.models';
import { ClubMetadataStore } from '@app/store/club-metadata.store';
import { LeagueStore } from '@app/store/league.store';
import { DataLoaderService } from '@app/store/services/hydrate-store-json';
import { isTeamDirectoryFilter, type TeamDirectoryFilter } from '@app/types';
import type { DataIssueReportContext } from '@app/utils/data-issue-report';
import {
  buildClubDerivedGaps,
  buildClubDisplayNamePeriods,
  type ClubDisplayNamePeriod,
} from '@app/utils/club-identity-ranges';
import { clubCompetitionGroups } from '@app/utils/club-competition-group';
import {
  competitionLevel,
  historicalProfileLabel,
  historicalProfileTier,
} from '@app/utils/competition-level';
import { buildClubPerformanceMilestones } from '@app/utils/club-performance-milestones';
import { buildWikipediaLinks } from '@app/utils/link-builders';
import { getWartimeSuspensionRanges } from '@app/utils/wartime-suspensions';
import type { ExportRow, ExportSummary } from '@app/utils/data-export';

const RELATIONSHIP_LABELS: Record<string, string> = {
  merger: 'Merger',
  phoenix: 'Phoenix club',
  relocation: 'Relocation',
  successor: 'Successor',
  supporterPhoenix: 'Supporter phoenix',
};

const RELATIONSHIP_DIRECTION_LABELS: Record<string, string> = {
  formedBySupportersOf: 'formed by supporters of',
  formedFrom: 'formed from',
  mergedInto: 'merged into',
  predecessor: 'predecessor',
  relocatedFrom: 'relocated from',
  relocatedTo: 'relocated to',
  successor: 'successor',
  supporterFounded: 'supporter founded',
};

interface MilestoneCard {
  label: string;
  value: string;
  detail: string;
}

interface SnapshotFact {
  label: string;
  value: string;
}

interface CompactSeasonRow {
  season: number;
  tier: string;
  tierLabel: string;
  positionLabel: string;
  recordLabel: string;
  movementLabel: string | null;
}

interface RecentSeasonRow extends LeagueTableEntry {
  teamName: string;
}

interface HistoricalStatusSummary {
  label: string;
  summary: string;
  detail: string;
  sourceUrl: string;
  sourceLabel: string;
  sourceNote: string | null;
}

type HistoryDisplayMode = 'compact' | 'small-chart' | 'full-chart';

interface TeamsReturnNavigationState {
  teamsReturnLetter?: unknown;
  teamsReturnFilter?: unknown;
  teamsReturnQuery?: unknown;
}

echarts.use([LineChart, GridComponent, TooltipComponent, MarkAreaComponent, CanvasRenderer]);

@Component({
  selector: 'app-team-overview',
  imports: [
    CommonModule,
    MatButtonModule,
    RouterLink,
    NgxEchartsDirective,
    DataIssueReportDialog,
    DataExportMenu,
  ],
  providers: [provideEchartsCore({ echarts })],
  templateUrl: './team-overview.html',
  styleUrl: './team-overview.scss',
})
export class TeamOverview implements AfterViewInit, OnDestroy {
  protected readonly formatPoints = formatPoints;
  protected readonly profileTier = historicalProfileTier;
  private themeService = inject(ThemeService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private clubMetadataStore = inject(ClubMetadataStore);
  private leagueStore = inject(LeagueStore);
  private dataLoader = inject(DataLoaderService);
  private historyPanelObserver?: ResizeObserver;

  @ViewChild('historyPanel') private historyPanel?: ElementRef<HTMLElement>;

  private paramMap = toSignal(this.route.paramMap, {
    initialValue: this.route.snapshot.paramMap,
  });

  clubId = computed(() => this.paramMap().get('clubId') ?? '');
  metadataLoaded = computed(() => Boolean(this.clubMetadataStore.getGeneratedAt()));
  showLoadingState = computed(() => !this.metadataLoaded() && this.dataLoader.showLoadingState());
  loadFailed = computed(() => !this.metadataLoaded() && this.dataLoader.loadStatus() === 'error');
  milestonesExpanded = signal(false);
  milestoneCollapsedHeight = signal<number | null>(null);
  teamsReturnLetter = signal(this.readTeamsReturnLetter());
  teamsReturnFilter = signal<TeamDirectoryFilter>(this.readTeamsReturnFilter());
  private teamsReturnQuery = this.readTeamsReturnQuery();
  backToTeamsQueryParams = computed(() => {
    const letter = this.teamsReturnLetter();
    const filter = this.teamsReturnFilter();
    const queryParams = {
      ...(letter ? { letter } : {}),
      ...(filter !== 'all' ? { filter } : {}),
      ...(this.teamsReturnQuery ? { q: this.teamsReturnQuery } : {}),
    };

    return Object.keys(queryParams).length ? queryParams : null;
  });
  club = computed(() => this.clubMetadataStore.getClubById(this.clubId()));
  entries = computed(() =>
    this.leagueStore
      .getEntriesByClubId(this.club()?.clubKey ?? this.clubId())
      .slice()
      .sort((a, b) => b.season - a.season || this.tierRank(a.tier) - this.tierRank(b.tier))
  );
  seasons = computed(() => this.club()?.derived.seasonsSeen ?? []);
  latestDataSeason = computed(() => this.leagueStore.getSeasons().at(-1) ?? null);
  statusLabel = computed(() => {
    const club = this.club();
    if (!club) {
      return 'unknown';
    }

    if (club.status?.current) {
      return club.status.current;
    }

    return club.derived.lastSeenSeason === this.latestDataSeason() ? 'active' : 'historical';
  });
  dataIssueContext = computed<DataIssueReportContext>(() => ({
    pageTitle: 'Club profile',
    sourcePath: `/teams/${this.clubId()}`,
    clubName: this.club()?.canonicalName ?? (this.clubId() || undefined),
  }));
  teamNames = computed(() =>
    Array.from(
      new Set(this.entries().map((entry) => this.leagueStore.getTeamNameById(entry.teamId)))
    )
  );
  latestEntry = computed(() => this.entries()[0] ?? null);
  topTierBestFinish = computed(() => {
    const topTierEntries = this.entries().filter((entry) => entry.tier === 'tier1');
    if (!topTierEntries.length) {
      return null;
    }

    return topTierEntries.reduce((best, entry) => (entry.pos < best.pos ? entry : best));
  });
  tierSummary = computed(() => {
    return Array.from(clubCompetitionGroups(this.entries()))
      .map(([tier, rows]) => ({
        tier,
        label: historicalProfileLabel(tier, this.tierLabel(rows[0].tier, rows[0].season)),
        count: rows.length,
      }))
      .sort((a, b) => this.tierRank(a.tier) - this.tierRank(b.tier));
  });
  movementSummary = computed(() => {
    const entries = this.entries();
    return {
      promoted: entries.filter((entry) => entry.wasPromoted).length,
      relegated: entries.filter(isRelegated).length,
      reprieved: entries.filter((entry) => entry.wasReprieved).length,
    };
  });
  relationshipRows = computed(
    () =>
      this.club()?.derived.relationships?.map((relationship) => {
        const relatedClub = this.clubMetadataStore.getClubById(relationship.clubKey);
        return {
          ...relationship,
          relatedClubId: relatedClub ? relationship.clubKey : null,
          relatedName: relatedClub?.canonicalName ?? relationship.clubKey,
        };
      }) ?? []
  );
  historicalStatusSummary = computed<HistoricalStatusSummary | null>(() => {
    const club = this.club();
    if (!club || this.statusLabel() === 'active') {
      return null;
    }

    const source = this.primaryClubSource();
    const lastSeenSeason = club.derived.lastSeenSeason;
    const relationship = this.relationshipRows()[0];
    const latestLifecycleEvent = club.history?.lifecycleEvents
      .slice()
      .reverse()
      .find((event) => event.label);
    const exitReasonDetail = club.status?.reasonLabel ?? latestLifecycleEvent?.label;
    let relationshipDetail =
      'No explicit fold, merger, or exit reason is recorded in metadata yet.';
    if (exitReasonDetail) {
      relationshipDetail = exitReasonDetail;
    } else if (relationship?.label) {
      relationshipDetail = relationship.label;
    } else if (relationship?.relatedClubId) {
      relationshipDetail = `${this.relationshipLabel(relationship.relationship, relationship.direction)} ${relationship.relatedName}.`;
    }

    return {
      label: this.statusLabel(),
      summary: `Historical in this archive after ${lastSeenSeason}.`,
      detail: relationshipDetail,
      sourceUrl: source.url,
      sourceLabel: source.label,
      sourceNote: source.note,
    };
  });
  displayNamePeriods = computed(() =>
    buildClubDisplayNamePeriods(this.club()?.derived.observedNamePeriods ?? [])
  );
  gapRows = computed(() => {
    const explicitGaps = this.club()?.history?.absenceExplanations ?? [];
    const known = explicitGaps
      .slice()
      .sort((a, b) => a.fromSeason - b.fromSeason)
      .map((gap) => ({
        fromSeason: gap.fromSeason,
        toSeason: gap.toSeason,
        reason: gap.reason || gap.basis || 'Recorded absence',
        isOfficialSuspension: false,
      }));
    const missing = buildClubDerivedGaps(this.club()?.derived.observedNamePeriods ?? []).flatMap(
      (gap) => {
        const remaining = [];
        let start = gap.fromSeason;
        for (const item of known) {
          if (item.fromSeason > gap.toSeason) break;
          if (item.fromSeason > start)
            remaining.push({ ...gap, fromSeason: start, toSeason: item.fromSeason - 1 });
          start = Math.max(start, (item.toSeason ?? gap.toSeason) + 1);
        }
        if (start <= gap.toSeason) remaining.push({ ...gap, fromSeason: start });
        return remaining;
      }
    );
    return [...known, ...missing].sort((a, b) => a.fromSeason - b.fromSeason);
  });
  recentEntries = computed(() => this.entries().slice(0, 12));
  recentSeasonRows = computed<RecentSeasonRow[]>(() =>
    this.recentEntries().map((entry) => ({
      ...entry,
      teamName: this.leagueStore.getTeamNameById(entry.teamId),
    }))
  );
  exportSummary = computed<ExportSummary>(() => ({
    page: 'Club Profile',
    clubId: this.club()?.clubKey ?? this.clubId(),
    sourceClubId: this.club()?.clubId ?? this.clubId(),
    clubName: this.club()?.canonicalName ?? '',
    status: this.statusLabel(),
    trackedSeasons: this.club()?.derived.totalSeasonsSeen ?? this.entries().length,
    seasonRange: this.club() ? this.trackedSeasonRangeLabel() : '',
    aliases: this.club()?.derived.aliases ?? [],
  }));
  exportRows = computed<ExportRow[]>(() =>
    this.entries().map((entry) => ({
      season: entry.season,
      tier: entry.tier,
      tierLabel: this.tierLabel(entry.tier, entry.season),
      teamName: this.leagueStore.getTeamNameById(entry.teamId),
      clubId: entry.clubId,
      sourceClubId: this.club()?.clubId ?? entry.clubId,
      position: entry.pos,
      played: entry.played,
      won: entry.won,
      drawn: entry.drawn,
      lost: entry.lost,
      goalsFor: entry.goalsFor,
      goalsAgainst: entry.goalsAgainst,
      goalDifference: entry.goalDifference,
      goalAverage: entry.goalAverage,
      points: entry.points,
      wasPromoted: entry.wasPromoted,
      wasRelegated: entry.wasRelegated,
      wasReElected: entry.wasReElected,
      wasReprieved: entry.wasReprieved,
      outcomeStatus: entry.outcomeStatus ?? null,
      isExpansionTeam: entry.isExpansionTeam,
      notes: entry.notes,
    }))
  );
  exportData = computed(() => ({
    club: this.club(),
    teamNames: this.teamNames(),
    tierSummary: this.tierSummary(),
    movementSummary: this.movementSummary(),
    relationships: this.relationshipRows(),
    displayNamePeriods: this.displayNamePeriods(),
    gaps: this.gapRows(),
    milestones: this.performanceMilestones(),
  }));
  exportFilename = computed(() => `footy-stats-club-${this.clubId() || 'unknown'}`);

  dataIssueContextForSeason(entry: RecentSeasonRow): DataIssueReportContext {
    return {
      pageTitle: 'Club season row',
      sourcePath: `/teams/${this.clubId()} season ${entry.season}`,
      clubName: entry.teamName || this.club()?.canonicalName || undefined,
      season: entry.season,
      competition: this.tierLabel(entry.tier, entry.season),
    };
  }

  retryArchiveLoad() {
    void this.dataLoader.loadData();
  }

  identityPeriodRangeLabel(period: ClubDisplayNamePeriod): string {
    if (period.startSeason === period.endSeason) return formatSeason(period.startSeason);
    return `${period.startSeason}-${this.seasonEndLabel(period.endSeason)}`;
  }

  trackedSeasonRangeLabel(): string {
    const club = this.club();
    if (!club) {
      return '';
    }

    return `${club.derived.firstSeenSeason} to ${this.seasonEndLabel(club.derived.lastSeenSeason)}`;
  }

  protected seasonEndLabel(season: number): string {
    return formatSeason(season);
  }

  private primaryClubSource(): { url: string; label: string; note: string | null } {
    const club = this.club();
    const statusSource = club?.status?.sourceRefs?.find((source) => source.sourceUrl);
    if (statusSource?.sourceUrl) {
      return {
        url: statusSource.sourceUrl,
        label: 'Status source',
        note: statusSource.notes ?? null,
      };
    }

    const identitySource = club?.derived.identitySources?.find((source) => source.sourceUrl);
    if (identitySource?.sourceUrl) {
      return {
        url: identitySource.sourceUrl,
        label: 'Metadata source',
        note: identitySource.notes ?? null,
      };
    }

    const relationshipSource = club?.derived.relationships
      ?.flatMap((relationship) => relationship.sourceRefs ?? [])
      .find((source) => source.sourceUrl);
    if (relationshipSource?.sourceUrl) {
      return {
        url: relationshipSource.sourceUrl,
        label: 'Continuity source',
        note: relationshipSource.notes ?? null,
      };
    }

    const name = club?.canonicalName ?? this.clubId();
    return {
      url: buildWikipediaLinks([name])[name],
      label: 'Wikipedia',
      note: null,
    };
  }

  ngAfterViewInit() {
    const historyPanel = this.historyPanel?.nativeElement;

    if (!historyPanel || typeof ResizeObserver === 'undefined') {
      return;
    }

    const updateCollapsedHeight = () => {
      const height = Math.ceil(historyPanel.getBoundingClientRect().height);
      this.milestoneCollapsedHeight.set(height > 0 ? height : null);
    };

    updateCollapsedHeight();
    this.historyPanelObserver = new ResizeObserver(updateCollapsedHeight);
    this.historyPanelObserver.observe(historyPanel);
  }

  ngOnDestroy() {
    this.historyPanelObserver?.disconnect();
  }

  toggleMilestones() {
    this.milestonesExpanded.update((expanded) => !expanded);
  }

  private readTeamsReturnLetter(): string {
    const state = (this.router.getCurrentNavigation()?.extras.state ??
      globalThis.history?.state) as TeamsReturnNavigationState | undefined;
    const rawLetter = typeof state?.teamsReturnLetter === 'string' ? state.teamsReturnLetter : '';
    const letter = rawLetter.trim().toUpperCase();

    return /^[A-Z]$/.test(letter) ? letter : '';
  }

  private readTeamsReturnFilter(): TeamDirectoryFilter {
    const state = (this.router.getCurrentNavigation()?.extras.state ??
      globalThis.history?.state) as TeamsReturnNavigationState | undefined;
    const filter = typeof state?.teamsReturnFilter === 'string' ? state.teamsReturnFilter : '';

    return isTeamDirectoryFilter(filter) ? filter : 'all';
  }

  private readTeamsReturnQuery(): string {
    const state = (this.router.getCurrentNavigation()?.extras.state ??
      globalThis.history?.state) as TeamsReturnNavigationState | undefined;
    return typeof state?.teamsReturnQuery === 'string' ? state.teamsReturnQuery : '';
  }

  entriesAscending = computed(() =>
    this.entries()
      .slice()
      .sort((a, b) => a.season - b.season || this.tierRank(a.tier) - this.tierRank(b.tier))
  );
  historyDisplayMode = computed<HistoryDisplayMode>(() => {
    const seasonCount = this.club()?.derived.totalSeasonsSeen ?? this.entries().length;
    if (seasonCount <= 10) {
      return 'compact';
    }

    if (seasonCount <= 20) {
      return 'small-chart';
    }

    return 'full-chart';
  });
  historyPanelTitle = computed(() =>
    this.historyDisplayMode() === 'compact' ? 'Season Snapshot' : 'League Path'
  );
  historyPanelMeta = computed(() => {
    const seasonCount = this.club()?.derived.totalSeasonsSeen ?? this.entries().length;
    return `${seasonCount} ${seasonCount === 1 ? 'season' : 'seasons'}`;
  });
  compactSeasonRows = computed<CompactSeasonRow[]>(() =>
    this.entriesAscending().map((entry) => ({
      season: entry.season,
      tier: entry.tier,
      tierLabel: this.tierLabel(entry.tier, entry.season),
      positionLabel: this.ordinal(entry.pos),
      recordLabel: `${entry.won}-${entry.drawn}-${entry.lost}`,
      movementLabel: outcomeLabel(entry),
    }))
  );
  compactSnapshotFacts = computed<SnapshotFact[]>(() => {
    const entries = this.entries();
    const totalRecord = entries.reduce(
      (record, entry) => ({
        won: record.won + entry.won,
        drawn: record.drawn + entry.drawn,
        lost: record.lost + entry.lost,
        points: record.points + entry.points,
      }),
      { won: 0, drawn: 0, lost: 0, points: 0 }
    );
    const bestFinish = bestRecordedFinish(entries);
    const averagePoints = entries.length ? (totalRecord.points / entries.length).toFixed(1) : null;

    return [
      {
        label: 'Best finish',
        value: bestFinish ? `${bestFinish.season} / ${this.ordinal(bestFinish.pos)}` : 'No data',
      },
      {
        label: 'Total record',
        value: `${totalRecord.won}-${totalRecord.drawn}-${totalRecord.lost}`,
      },
      {
        label: 'Avg points',
        value: averagePoints ?? 'No data',
      },
    ];
  });
  performanceMilestones = computed(() => buildClubPerformanceMilestones(this.entries()));
  milestoneCards = computed<MilestoneCard[]>(() => {
    const milestones = this.performanceMilestones();
    const gap = milestones.longestNonWartimeGap;

    return [
      {
        label: 'First table record',
        value: this.entryLabel(milestones.firstEntry),
        detail: 'Earliest season in the current archive data.',
      },
      {
        label: 'Top-flight peak',
        value: milestones.bestTopFlightEntry
          ? this.entryLabel(milestones.bestTopFlightEntry)
          : 'No top-flight data',
        detail: 'First season the club achieved its best top-flight finish.',
      },
      {
        label: 'Longest top-flight run',
        value: this.runLabel(milestones.longestTopFlightRun),
        detail: 'Consecutive top-tier table rows; official war gaps do not break the run.',
      },
      {
        label: 'Longest tracked run',
        value: this.runLabel(milestones.longestTrackedRun),
        detail: 'Longest continuous spell anywhere in the tracked league pyramid.',
      },
      {
        label: 'Largest non-war gap',
        value: gap ? `${gap.fromSeason}-${gap.toSeason}` : 'No non-war gaps',
        detail: gap
          ? `${gap.seasons} missing season${gap.seasons === 1 ? '' : 's'} between table records.`
          : 'Only official wartime suspensions or continuous records were found.',
      },
      {
        label: 'Movement seasons',
        value: `${milestones.promotionSeasons.length} up / ${milestones.relegationSeasons.length} down`,
        detail: this.movementYearsLabel(milestones.promotionSeasons, milestones.relegationSeasons),
      },
    ];
  });
  private readonly chartSeasons = computed(() => {
    const entries = this.entriesAscending();
    if (!entries.length) return [];
    const firstSeason = entries[0].season;
    return Array.from(
      { length: entries.at(-1)!.season - firstSeason + 1 },
      (_, index) => firstSeason + index
    );
  });
  readonly wartimeRanges = computed(() => getWartimeSuspensionRanges(this.chartSeasons()));

  chartOptions = computed<EChartsCoreOption>(() => {
    const entries = this.entriesAscending();
    if (!entries.length) {
      return {
        animation: false,
        xAxis: { type: 'category', data: [] },
        yAxis: { type: 'value' },
        series: [],
      };
    }

    const seasons = this.chartSeasons();
    const entriesBySeason = new Map(entries.map((entry) => [entry.season, entry]));
    const data = seasons.map((season) => {
      const entry = entriesBySeason.get(season);
      return entry ? competitionLevel(entry.season, entry.tier) : null;
    });
    const tierValues = entries.map((entry) => competitionLevel(entry.season, entry.tier));
    const isSmallChart = this.historyDisplayMode() === 'small-chart';
    const wartimeMarkAreas = this.wartimeRanges().map((range) => [
      {
        name: range.label,
        xAxis: String(range.startSeason),
        itemStyle: {
          color: 'rgba(217, 119, 6, 0.14)',
          borderColor: 'rgba(217, 119, 6, 0.28)',
          borderWidth: 1,
        },
        label: { show: false },
        emphasis: { label: { show: false } },
      },
      {
        xAxis: String(range.endSeason),
      },
    ]);

    return {
      animation: false,
      backgroundColor: 'transparent',
      grid: {
        left: 54,
        right: 18,
        top: isSmallChart ? 14 : 16,
        bottom: isSmallChart ? 24 : 30,
        containLabel: false,
      },
      tooltip: {
        trigger: 'axis',
        confine: true,
        extraCssText: 'white-space:normal;max-width:85%;overflow-wrap:anywhere;',
        backgroundColor: 'rgba(7, 10, 19, 0.94)',
        borderColor: 'rgba(148, 163, 184, 0.28)',
        textStyle: {
          color: '#d7deeb',
        },
        formatter: (params: unknown) => this.pathTooltip(params, entriesBySeason),
      },
      xAxis: {
        type: 'category',
        data: seasons.map((season) => String(season)),
        boundaryGap: false,
        axisLabel: {
          color: this.themeService.chartPalette().text,
          hideOverlap: true,
          fontSize: isSmallChart ? 10 : 11,
        },
        axisLine: {
          lineStyle: { color: 'rgba(148, 163, 184, 0.45)' },
        },
        axisTick: { show: false },
      },
      yAxis: {
        type: 'value',
        inverse: true,
        min: 1,
        max: Math.max(2, ...tierValues),
        interval: 1,
        axisLabel: {
          color: this.themeService.chartPalette().text,
          fontSize: isSmallChart ? 10 : 11,
          fontWeight: 700,
          margin: 10,
          formatter: (value: number) => `Tier ${value}`,
        },
        axisLine: { show: false },
        splitLine: {
          lineStyle: { color: 'rgba(148, 163, 184, 0.18)' },
        },
      },
      series: [
        {
          name: this.club()?.canonicalName ?? 'Club path',
          type: 'line',
          data,
          connectNulls: false,
          showSymbol: false,
          symbolSize: 6,
          lineStyle: {
            width: 2.8,
            color: this.themeService.chartPalette().primary,
          },
          itemStyle: {
            color: this.themeService.chartPalette().primary,
          },
          markArea: {
            silent: false,
            tooltip: {
              formatter: (params: { name?: string }) =>
                `${params.name ?? 'Official league suspended'}: no official table record`,
            },
            data: wartimeMarkAreas,
          },
        },
      ],
    };
  });

  tierLabel(tier: string, season: number): string {
    return this.leagueStore.getCompetitionName(season, tier);
  }

  protected gapReasonLabel(reason: string): string {
    if (reason === 'official-competition-paused') return 'League suspended during the war';
    if (reason === 'outside-tracked-coverage') return 'Outside archive coverage';
    if (reason === 'table-note') return 'Absence recorded in a table note';
    if (reason === 'season-metadata') return 'Absence recorded in season metadata';
    if (!/^[a-z]+(?:[-_][a-z]+)+$/.test(reason)) return reason;
    return reason[0].toUpperCase() + reason.slice(1).replace(/[-_]/g, ' ');
  }

  relationshipLabel(relationship: string, direction: string): string {
    const relationshipLabel = RELATIONSHIP_LABELS[relationship] ?? relationship;
    if (relationship === direction) return relationshipLabel;
    const directionLabel = RELATIONSHIP_DIRECTION_LABELS[direction] ?? direction;
    return `${relationshipLabel} / ${directionLabel}`;
  }

  entryLabel(entry: LeagueTableEntry | null): string {
    if (!entry) {
      return 'No table record';
    }
    return `${formatSeason(entry.season)} · ${this.tierLabel(entry.tier, entry.season)} · ${this.ordinal(entry.pos)}`;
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

  runLabel(run: { startSeason: number; endSeason: number; rowCount: number } | null): string {
    if (!run) {
      return 'No tracked run';
    }

    return `${run.startSeason}-${run.endSeason} / ${run.rowCount} ${run.rowCount === 1 ? 'season' : 'seasons'}`;
  }

  private movementYearsLabel(promoted: readonly number[], relegated: readonly number[]): string {
    const latestPromotions = promoted.slice(-3).join(', ');
    const latestRelegations = relegated.slice(-3).join(', ');

    if (!latestPromotions && !latestRelegations) {
      return 'No promotion or relegation markers in the current table data.';
    }

    return [
      latestPromotions ? `Recent promotions: ${latestPromotions}` : null,
      latestRelegations ? `Recent relegations: ${latestRelegations}` : null,
    ]
      .filter((line): line is string => Boolean(line))
      .join(' / ');
  }

  private pathTooltip(
    params: unknown,
    entriesBySeason: ReadonlyMap<number, LeagueTableEntry>
  ): string {
    const point = Array.isArray(params) ? params[0] : params;
    if (!point || typeof point !== 'object' || !('axisValue' in point)) {
      return '';
    }

    const season = Number((point as { axisValue: string }).axisValue);
    const entry = entriesBySeason.get(season);
    if (!entry) {
      return `${season}: no table record`;
    }

    return `${season}: ${this.tierLabel(entry.tier, entry.season)}, ${this.ordinal(entry.pos)}, ${formatPoints(entry.points)}`;
  }

  private tierRank(tier: string): number {
    const parsed = Number.parseInt(tier.replace('tier', ''), 10);
    return Number.isFinite(parsed) ? parsed : 99;
  }
}
