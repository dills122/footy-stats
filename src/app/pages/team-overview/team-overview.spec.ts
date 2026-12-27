import { signal, type WritableSignal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { convertToParamMap, ActivatedRoute } from '@angular/router';
import { provideRouter } from '@angular/router';
import type { ClubMetadataSeasonRange } from '@app/store/club-metadata.models';
import { DataLoaderService, type DataLoadStatus } from '@app/store/services/hydrate-store-json';
import { of } from 'rxjs';
import { TeamOverview } from './team-overview';

jest.mock('echarts/charts', () => ({ LineChart: {} }));
jest.mock('echarts/components', () => ({
  GridComponent: {},
  MarkAreaComponent: {},
  TooltipComponent: {},
}));
jest.mock('echarts/core', () => ({ use: jest.fn() }));
jest.mock('echarts/renderers', () => ({ CanvasRenderer: {} }));
jest.mock('ngx-echarts', () => {
  const core = jest.requireActual('@angular/core');
  class MockNgxEchartsDirective {}
  core.Directive({ selector: '[echarts]' })(MockNgxEchartsDirective);
  core.Input()(MockNgxEchartsDirective.prototype, 'options');
  core.Input()(MockNgxEchartsDirective.prototype, 'autoResize');

  return {
    NgxEchartsDirective: MockNgxEchartsDirective,
    provideEchartsCore: () => [],
  };
});

describe('TeamOverview', () => {
  let component: TeamOverview;
  let fixture: ComponentFixture<TeamOverview>;
  let loadStatus: WritableSignal<DataLoadStatus>;
  let showLoadingState: WritableSignal<boolean>;
  let loadDataSpy: jest.Mock;

  beforeEach(async () => {
    loadStatus = signal<DataLoadStatus>('idle');
    showLoadingState = signal(false);
    loadDataSpy = jest.fn().mockResolvedValue(undefined);

    await TestBed.configureTestingModule({
      imports: [TeamOverview],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap({ clubId: 'alpha fc' })),
            snapshot: {
              paramMap: convertToParamMap({ clubId: 'alpha fc' }),
            },
          },
        },
        {
          provide: DataLoaderService,
          useValue: {
            loadStatus,
            loadError: signal(null),
            showLoadingState,
            loadData: loadDataSpy,
          },
        },
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TeamOverview);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('shows whole league tiers and separates wartime dates from plot labels', () => {
    component.entriesAscending = (() => [
      { season: 1914, tier: 'tier3' },
      { season: 1946, tier: 'tier1' },
    ]) as unknown as typeof component.entriesAscending;
    const chart = component.chartOptions() as {
      yAxis: { axisLabel: { formatter: (value: number) => string } };
      series: { markArea: { data: { label: { show: boolean } }[][] } }[];
    };
    expect(chart.yAxis).toMatchObject({ min: 1, max: 3, interval: 1, inverse: true });
    expect(chart.yAxis.axisLabel.formatter(3)).toBe('Tier 3');
    expect(
      component.wartimeRanges().map(({ startSeason, endSeason }) => [startSeason, endSeason])
    ).toEqual([
      [1915, 1918],
      [1939, 1945],
    ]);
    expect(chart.series[0].markArea.data.map(([area]) => area.label.show)).toEqual([false, false]);
  });

  it('keeps regional moves level on the club chart', () => {
    component.entriesAscending = (() => [
      { season: 2024, tier: 'tier6' },
      { season: 2025, tier: 'tier7' },
    ]) as unknown as typeof component.entriesAscending;
    const chart = component.chartOptions() as { series: { data: number[] }[] };
    expect(chart.series[0].data).toEqual([6, 6]);
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('does not show a profile loading banner until the loader discloses slow loading', () => {
    const element: HTMLElement = fixture.nativeElement;

    expect(element.querySelector('.loading')).toBeNull();

    loadStatus.set('loading');
    showLoadingState.set(true);
    fixture.detectChanges();

    expect(element.querySelector('[role="status"]')?.textContent).toContain(
      'Loading club profile...'
    );
  });

  it('shows a retryable error state when profile data fails to load', () => {
    loadStatus.set('error');
    fixture.detectChanges();

    const element: HTMLElement = fixture.nativeElement;

    expect(element.querySelector('[role="alert"]')?.textContent).toContain(
      'Club profile data could not load.'
    );

    element.querySelector<HTMLButtonElement>('button')?.click();

    expect(loadDataSpy).toHaveBeenCalledTimes(1);
  });

  it('builds a teams back link query param from hidden navigation state', () => {
    component.teamsReturnLetter.set('A');
    component.teamsReturnFilter.set('top-flight');

    expect(component.backToTeamsQueryParams()).toEqual({ letter: 'A', filter: 'top-flight' });
  });

  function showProfile(
    seasons = [2025],
    aliases = ['Alpha FC'],
    absenceExplanations: ClubMetadataSeasonRange[] = []
  ) {
    component.club = (() => ({
      clubId: 'alpha fc',
      canonicalName: 'Alpha FC',
      history: { absenceExplanations, lifecycleEvents: [] },
      derived: {
        source: 'football-data-output',
        aliases,
        observedNames: [],
        observedNamePeriods: [],
        firstSeenSeason: seasons[0],
        lastSeenSeason: seasons.at(-1),
        seasonsSeen: seasons,
        totalSeasonsSeen: seasons.length,
        tiersSeen: [],
        tierSeasons: [],
      },
    })) as unknown as typeof component.club;
    component.metadataLoaded = (() => true) as typeof component.metadataLoaded;
    component.clubId = (() => 'alpha fc') as typeof component.clubId;
    fixture.detectChanges();
  }

  it('labels one tracked season, row, alias, relationship and gap in the singular', () => {
    component.entries = (() => [
      { season: 2025, tier: 'tier1', teamId: 1, pos: 2, points: 80 },
    ]) as unknown as typeof component.entries;
    component.relationshipRows = (() => [
      { relationship: 'successor', relatedName: 'Bravo FC' },
    ]) as unknown as typeof component.relationshipRows;
    component.gapRows = (() => [
      { fromSeason: 2024, toSeason: 2024, reason: 'Not recorded' },
    ]) as unknown as typeof component.gapRows;
    showProfile();

    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('.app-page-lede')?.textContent?.trim()).toBe(
      '1 tracked season in 2025/26.'
    );
    const counts = Array.from(root.querySelectorAll('.panel-head > span'), (span) =>
      span.textContent?.trim()
    );
    expect(counts).toEqual(expect.arrayContaining(['1 table row', '1 alias', '1 record', '1 gap']));
  });

  it('uses plural labels for multiple seasons, aliases and zero available rows', () => {
    showProfile([2024, 2025], ['Alpha FC', 'Alpha']);
    const root: HTMLElement = fixture.nativeElement;
    expect(root.textContent).toContain('2 tracked seasons from 2024 to 2025/26.');
    expect(root.textContent).toContain('2 aliases');
    expect(root.textContent).toContain('0 table rows');
  });

  it('labels archive gaps without changing descriptive reasons or the exported codes', () => {
    const gaps = [
      { fromSeason: 1939, toSeason: 1945, reason: 'official-competition-paused' },
      { fromSeason: 2017, toSeason: 2017, reason: 'outside-tracked-coverage' },
      { fromSeason: 2019, toSeason: 2019, reason: 'Club withdrew mid-season' },
      { fromSeason: 2020, toSeason: 2020, reason: 'season-abandoned' },
      { fromSeason: 2022, toSeason: 2022, basis: 'table-note' },
      { fromSeason: 2023, toSeason: 2023, basis: 'season-metadata' },
    ];
    showProfile([2025], ['Alpha FC'], gaps);
    const root: HTMLElement = fixture.nativeElement;
    expect(
      Array.from(root.querySelectorAll('.gap-list span'), (span) => span.textContent?.trim())
    ).toEqual([
      'League suspended during the war',
      'Outside archive coverage',
      'Club withdrew mid-season',
      'Season abandoned',
      'Absence recorded in a table note',
      'Absence recorded in season metadata',
    ]);
    expect(component.exportData().gaps[1].reason).toBe('outside-tracked-coverage');
  });

  it('uses singular points in recent season cards and chart tooltips', () => {
    component.entries = (() => [
      { season: 2021, tier: 'tier5', teamId: 1, pos: 23, points: 1 },
      { season: 2020, tier: 'tier5', teamId: 1, pos: 21, points: 41 },
    ]) as unknown as typeof component.entries;
    showProfile([2020, 2021]);
    const root: HTMLElement = fixture.nativeElement;
    const cards = root.querySelectorAll('.mobile-recent-facts');
    expect(cards[0].textContent?.trim()).toMatch(/1 pt$/);
    expect(cards[1].textContent?.trim()).toMatch(/41 pts$/);
    const chart = component.chartOptions() as {
      tooltip: { formatter: (params: { axisValue: string }) => string };
    };
    expect(chart.tooltip.formatter({ axisValue: '2021' })).toMatch(/, 1 pt$/);
    expect(chart.tooltip.formatter({ axisValue: '2020' })).toMatch(/, 41 pts$/);
  });

  it('keeps season headers and contextual reporting in both layouts', () => {
    component.recentSeasonRows = (() => [
      { season: 2024, tier: 'tier1', teamName: 'Alpha FC', pos: 2, points: 80 },
      { season: 1921, tier: 'tier4', teamName: 'Alpha FC', pos: 4, points: 72 },
    ]) as unknown as typeof component.recentSeasonRows;
    showProfile();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelectorAll('[role="table"] [role="columnheader"]')).toHaveLength(7);
    expect(root.querySelectorAll('[role="rowheader"]')).toHaveLength(2);
    for (const layout of ['.recent-table', '.mobile-recent-list']) {
      expect(root.querySelector(layout + ' a[href="/leagues/tier3"]')).not.toBeNull();
      const buttons = root.querySelectorAll(layout + ' .report-trigger');
      expect(Array.from(buttons, (b) => b.getAttribute('aria-label'))).toEqual([
        'Flag issue for 2024',
        'Flag issue for 1921',
      ]);
    }
  });

  it('links directly to Season Rows from League Path and to the top from Deep stats', () => {
    showProfile(Array.from({ length: 11 }, (_, i) => 2015 + i));
    const root: HTMLElement = fixture.nativeElement;
    const links = Array.from(root.querySelectorAll('a'));
    const deepStatsLink = links.find((link) => link.textContent?.includes('Deep stats'));
    const seasonsLink = links.find((link) => link.textContent?.includes('View season-by-season'));

    expect(deepStatsLink?.getAttribute('href')).toBe('/teams/alpha%20fc/deep-stats');
    expect(seasonsLink?.getAttribute('href')).toBe('/teams/alpha%20fc/deep-stats#season-rows');
  });

  it('keeps uncovered intervals alongside the archive’s explicit gap explanation', () => {
    component.club = (() => ({
      history: {
        absenceExplanations: [{ fromSeason: 2004, toSeason: 2005, reason: 'Recorded reason' }],
      },
      derived: {
        observedNamePeriods: [
          { name: 'Example', startSeason: 2000, endSeason: 2001 },
          { name: 'Example', startSeason: 2007, endSeason: 2008 },
        ],
      },
    })) as unknown as typeof component.club;
    expect(component.gapRows()).toMatchObject([
      { fromSeason: 2002, toSeason: 2003 },
      { fromSeason: 2004, toSeason: 2005, reason: 'Recorded reason' },
      { fromSeason: 2006, toSeason: 2006 },
    ]);
  });

  it('labels identity periods ending in the latest tracked season as full seasons', () => {
    component.latestDataSeason = (() => 2025) as typeof component.latestDataSeason;

    expect(
      component.identityPeriodRangeLabel({
        name: 'Alpha FC',
        startSeason: 2024,
        endSeason: 2025,
        omittedRanges: [],
      })
    ).toBe('2024-2025/26');
  });

  it('uses the supplied history for external successors and keeps archived links', () => {
    component.relationshipRows = (() => [
      {
        relationship: 'successor',
        direction: 'successor',
        clubKey: 'outside fc',
        relatedName: 'outside fc',
        relatedClubId: null,
        label: 'Outside F.C. was formed in 2010.',
      },
      {
        relationship: 'merger',
        direction: 'mergedInto',
        clubKey: 'bravo fc',
        relatedClubId: 'bravo fc',
        relatedName: 'Bravo FC',
      },
    ]) as unknown as typeof component.relationshipRows;
    showProfile();

    const list = fixture.nativeElement.querySelector('.relationship-list');
    expect(list.textContent).toContain('Outside F.C. was formed in 2010.');
    expect(list.textContent).not.toContain('outside fc');
    expect(list.textContent).not.toContain('Successor / successor');
    expect(list.querySelectorAll('a')).toHaveLength(1);
    expect(list.querySelector('a').textContent.trim()).toBe('Bravo FC');
  });

  it('does not present an unresolved relationship key as an exit reason', () => {
    component.statusLabel = (() => 'historical') as typeof component.statusLabel;
    component.relationshipRows = (() => [
      {
        relationship: 'successor',
        direction: 'successor',
        relatedClubId: null,
        relatedName: 'outside fc',
      },
    ]) as unknown as typeof component.relationshipRows;
    component.club = (() => ({
      clubId: 'example fc',
      canonicalName: 'Example FC',
      derived: {
        source: 'football-data-output',
        aliases: ['Example FC'],
        identitySources: [
          {
            type: 'former-clubs-list',
            sourceUrl: 'https://example.com/former-clubs',
            notes: 'Former clubs list distinguishes this historical record.',
          },
        ],
        observedNames: [],
        observedNamePeriods: [],
        firstSeenSeason: 1890,
        lastSeenSeason: 1900,
        seasonsSeen: [],
        totalSeasonsSeen: 1,
        tiersSeen: [],
        tierSeasons: [],
      },
    })) as unknown as typeof component.club;

    expect(component.historicalStatusSummary()).toEqual({
      label: 'historical',
      summary: 'Historical in this archive after 1900.',
      detail: 'No explicit fold, merger, or exit reason is recorded in metadata yet.',
      sourceUrl: 'https://example.com/former-clubs',
      sourceLabel: 'Metadata source',
      sourceNote: 'Former clubs list distinguishes this historical record.',
    });
  });

  it('prefers explicit club status reasons for historical status copy', () => {
    component.statusLabel = (() => 'defunct') as typeof component.statusLabel;
    component.relationshipRows = (() => []) as unknown as typeof component.relationshipRows;
    component.club = (() => ({
      clubId: 'example fc',
      canonicalName: 'Example FC',
      status: {
        current: 'defunct',
        trackedFromSeason: 1890,
        trackedToSeason: 1900,
        hasUnexplainedGaps: false,
        reason: 'dissolved',
        reasonLabel: 'Dissolved after leaving the Football League.',
        sourceRefs: [
          {
            type: 'club-page',
            sourceUrl: 'https://example.com/example-fc',
            notes: 'Used for dissolution context.',
          },
        ],
      },
      derived: {
        source: 'football-data-output',
        aliases: ['Example FC'],
        identitySources: [
          {
            type: 'former-clubs-list',
            sourceUrl: 'https://example.com/former-clubs',
            notes: 'Former clubs list distinguishes this historical record.',
          },
        ],
        observedNames: [],
        observedNamePeriods: [],
        firstSeenSeason: 1890,
        lastSeenSeason: 1900,
        seasonsSeen: [],
        totalSeasonsSeen: 1,
        tiersSeen: [],
        tierSeasons: [],
      },
    })) as unknown as typeof component.club;

    expect(component.historicalStatusSummary()).toEqual({
      label: 'defunct',
      summary: 'Historical in this archive after 1900.',
      detail: 'Dissolved after leaving the Football League.',
      sourceUrl: 'https://example.com/example-fc',
      sourceLabel: 'Status source',
      sourceNote: 'Used for dissolution context.',
    });
  });

  it('labels the tracked season range as full seasons when it reaches the latest season', () => {
    component.latestDataSeason = (() => 2025) as typeof component.latestDataSeason;
    component.club = (() => ({
      clubId: 'example fc',
      canonicalName: 'Example FC',
      derived: {
        source: 'football-data-output',
        aliases: ['Example FC'],
        observedNames: [],
        observedNamePeriods: [],
        firstSeenSeason: 2020,
        lastSeenSeason: 2025,
        seasonsSeen: [],
        totalSeasonsSeen: 6,
        tiersSeen: [],
        tierSeasons: [],
      },
    })) as unknown as typeof component.club;

    expect(component.trackedSeasonRangeLabel()).toBe('2020 to 2025/26');
  });
});
