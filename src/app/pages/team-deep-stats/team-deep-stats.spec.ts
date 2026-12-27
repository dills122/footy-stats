import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  NavigationEnd,
  Router,
  Scroll,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { ClubMetadataStore } from '@app/store/club-metadata.store';
import { LeagueStore } from '@app/store/league.store';
import { DataLoaderService } from '@app/store/services/hydrate-store-json';
import { Subject, of } from 'rxjs';
import { TeamDeepStats } from './team-deep-stats';

jest.mock('echarts/charts', () => ({ LineChart: {} }));
jest.mock('echarts/components', () => ({
  DataZoomComponent: {},
  GridComponent: {},
  LegendComponent: {},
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

describe('TeamDeepStats', () => {
  let component: TeamDeepStats;
  let fixture: ComponentFixture<TeamDeepStats>;
  let leagueStore: InstanceType<typeof LeagueStore>;
  let clubMetadataStore: InstanceType<typeof ClubMetadataStore>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TeamDeepStats],
      providers: [
        LeagueStore,
        ClubMetadataStore,
        provideRouter([]),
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
            loadStatus: signal('loaded'),
            loadError: signal(null),
            showLoadingState: signal(false),
            loadData: jest.fn().mockResolvedValue(undefined),
          },
        },
      ],
    }).compileComponents();

    leagueStore = TestBed.inject(LeagueStore);
    clubMetadataStore = TestBed.inject(ClubMetadataStore);
    clubMetadataStore.hydrate(clubMetadataFixture());
    leagueStore.hydrate(teamStatsFixture(), (teamName: string) =>
      teamName === 'Alpha FC' ? 'alpha fc' : null
    );
    fixture = TestBed.createComponent(TeamDeepStats);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('renders dense club sections with season table links', () => {
    const element: HTMLElement = fixture.nativeElement;

    expect(element.textContent).toContain('Alpha FC');
    expect(element.textContent).toContain('Record Marks');
    expect(element.textContent).toContain('Competition Breakdown');
    expect(element.textContent).toContain('Season Rows');
    expect(element.textContent).toContain('2 entries');
    expect(element.textContent).toContain('2 rows');

    const scrollAreas = Array.from(element.querySelectorAll('.data-window'));
    expect(scrollAreas.map((area) => area.getAttribute('aria-label'))).toEqual([
      'Competition breakdown scroll area',
      'Season rows scroll area',
    ]);
    expect(scrollAreas.map((area) => area.getAttribute('tabindex'))).toEqual(['0', '0']);
    expect(
      scrollAreas.map((area) => area.querySelector('[role="columnheader"]')?.textContent?.trim())
    ).toEqual(['Competition', 'Season']);

    const tableLink = Array.from(element.querySelectorAll<HTMLAnchorElement>('a')).find((link) =>
      link.textContent?.includes('2021')
    );
    expect(tableLink?.getAttribute('href')).toContain('/tables?season=2021&tier=tier1');

    const clubLink = Array.from(element.querySelectorAll<HTMLAnchorElement>('a')).find(
      (link) =>
        link.textContent?.trim() === 'Alpha FC' && link.getAttribute('href')?.includes('/teams/')
    );
    expect(clubLink?.getAttribute('href')).toBe('/teams/alpha%20fc');

    expect(element.textContent).toContain('Points Trend');
    expect(element.querySelector('.points-chart')?.getAttribute('aria-label')).toBe(
      'Club points over time'
    );
  });

  it('describes a single table entry and outcome in the singular', () => {
    leagueStore.hydrate(
      { seasons: { 2021: { tier1: [row('Alpha FC', 20, 21, 26, 72, true, false)] } } },
      () => 'alpha fc'
    );
    fixture.detectChanges();

    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('.app-page-lede')?.textContent).toContain('1 entry.');
    const counts = Array.from(element.querySelectorAll('.panel-head > span'), (span) =>
      span.textContent?.trim()
    );
    expect(counts).toEqual(expect.arrayContaining(['1 competition', '1 marker', '1 row']));
  });

  it.each([
    [1, '1 pt'],
    [0, '0 pts'],
    [21, '21 pts'],
    [-1, '-1 pt'],
    [-2, '-2 pts'],
  ])('formats season outcome total %i as %s', (points, label) => {
    leagueStore.hydrate(
      { seasons: { 2021: { tier1: [row('Alpha FC', 20, points, 26, 72, true, false)] } } },
      () => 'alpha fc'
    );
    fixture.detectChanges();

    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('.movement-list em')?.textContent?.trim()).toBe(label);
    expect(component.exportRows()[0]['points']).toBe(points);
  });

  it('focuses Season Rows only for the section link and respects restored positions', () => {
    const heading: HTMLElement = fixture.nativeElement.querySelector('h2#season-rows');
    const events = TestBed.inject(Router).events as Subject<Scroll>;
    const navigation = new NavigationEnd(1, '/', '/');
    heading.scrollIntoView = jest.fn();
    events.next(new Scroll(navigation, null, null));
    fixture.detectChanges();
    events.next(new Scroll(navigation, [0, 200], 'season-rows'));
    fixture.detectChanges();
    expect(heading.scrollIntoView).not.toHaveBeenCalled();
    expect(document.activeElement).not.toBe(heading);

    events.next(new Scroll(navigation, null, 'season-rows'));
    fixture.detectChanges();
    expect(document.activeElement).toBe(heading);
    expect(heading.scrollIntoView).toHaveBeenCalledWith({ block: 'start', behavior: 'instant' });
  });

  it('waits for the season table on a direct link while the archive loads', () => {
    const loaded = signal(false);
    component.metadataLoaded = loaded;
    const events = TestBed.inject(Router).events as Subject<Scroll>;
    events.next(new Scroll(new NavigationEnd(1, '/', '/'), null, 'season-rows'));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#season-rows')).toBeNull();

    const previousScroll = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = jest.fn();
    try {
      loaded.set(true);
      fixture.detectChanges();
      const heading = fixture.nativeElement.querySelector('#season-rows');
      expect(document.activeElement).toBe(heading);
      expect(heading.scrollIntoView).toHaveBeenCalledTimes(1);
    } finally {
      HTMLElement.prototype.scrollIntoView = previousScroll;
    }
  });

  it('skips the scroll area and its links without removing them from keyboard navigation', () => {
    const element: HTMLElement = fixture.nativeElement;
    const skip = element.querySelector<HTMLButtonElement>('.skip-season-rows')!;
    const area = element.querySelector<HTMLElement>('[aria-label="Season rows scroll area"]')!;
    const links = Array.from(area.querySelectorAll<HTMLAnchorElement>('a'));

    expect(skip.textContent?.trim()).toBe('Skip season rows');
    expect(skip.compareDocumentPosition(area) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/tables?season=2021&tier=tier1',
      '/teams/alpha%20fc',
      '/tables?season=2020&tier=tier1',
    ]);
    expect(links.every((link) => link.tabIndex === 0)).toBe(true);

    skip.focus();
    skip.click();

    const destination = document.activeElement!;
    expect(
      area.compareDocumentPosition(destination) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(destination.textContent?.trim()).toBe('Back to overview');
    expect(destination.getAttribute('href')).toBe('/teams/alpha%20fc');
  });

  it('builds a points trend chart with points and points-per-game modes', () => {
    expect(component.pointsChartRows().map((row) => row.season)).toEqual([2020, 2021]);
    expect(component.pointsChartOptions()).toMatchObject({
      xAxis: {
        data: ['2020', '2021'],
      },
      series: [
        {
          name: 'Points',
          type: 'line',
          data: [80, 91],
        },
      ],
    });

    component.setPointsChartMode('ppg');

    expect(component.pointsChartOptions()).toMatchObject({
      series: [
        {
          name: 'Points per game',
          type: 'line',
          data: [80 / 38, 91 / 38],
        },
      ],
    });
  });
});

function clubMetadataFixture() {
  return {
    metadata: {
      schemaVersion: 1,
      generator: 'test',
      generatedAt: '2026-06-18T00:00:00.000Z',
      gitSha: 'test',
    },
    clubs: {
      'alpha fc': {
        canonicalName: 'Alpha FC',
        derived: {
          source: 'test',
          aliases: ['Alpha FC'],
          observedNames: [
            {
              rawName: 'Alpha FC',
              normalizedName: 'alpha fc',
              firstSeenSeason: 2020,
              lastSeenSeason: 2021,
              seasonsSeen: [2020, 2021],
              tiersSeen: ['tier1'],
            },
          ],
          observedNamePeriods: [{ name: 'Alpha FC', startSeason: 2020, endSeason: 2021 }],
          firstSeenSeason: 2020,
          lastSeenSeason: 2021,
          seasonsSeen: [2020, 2021],
          totalSeasonsSeen: 2,
          tiersSeen: ['tier1'],
          tierSeasons: [{ tierKey: 'tier1', seasons: [2020, 2021] }],
        },
      },
    },
  };
}

function teamStatsFixture() {
  return {
    seasons: {
      2020: {
        tier1: [row('Alpha FC', 2, 80, 70, 30, false, false)],
      },
      2021: {
        tier1: [row('Alpha FC', 1, 91, 86, 28, false, false)],
      },
    },
  };
}

function row(
  team: string,
  pos: number,
  points: number,
  goalsFor: number,
  goalsAgainst: number,
  wasRelegated: boolean,
  wasPromoted: boolean
) {
  return {
    team,
    pos,
    played: 38,
    won: 20,
    drawn: 8,
    lost: 10,
    goalsFor,
    goalsAgainst,
    goalDifference: goalsFor - goalsAgainst,
    goalAverage: null,
    points,
    notes: null,
    wasRelegated,
    wasPromoted,
    isExpansionTeam: false,
    wasReElected: false,
    wasReprieved: false,
  };
}
