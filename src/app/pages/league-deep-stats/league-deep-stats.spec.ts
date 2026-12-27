import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  NavigationEnd,
  provideRouter,
  Router,
  Scroll,
} from '@angular/router';
import { LeagueStore } from '@app/store/league.store';
import { DataLoaderService } from '@app/store/services/hydrate-store-json';
import type { LineSeriesOption } from 'echarts/charts';
import { BehaviorSubject, Subject } from 'rxjs';
import { LeagueDeepStats } from './league-deep-stats';

jest.mock('echarts/charts', () => ({ BarChart: {}, LineChart: {} }));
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

describe('LeagueDeepStats', () => {
  let fixture: ComponentFixture<LeagueDeepStats>;
  let component: LeagueDeepStats;
  let store: InstanceType<typeof LeagueStore>;
  const tier = new BehaviorSubject(convertToParamMap({ tier: 'tier1' }));
  const query = new BehaviorSubject(convertToParamMap({}));

  beforeEach(async () => {
    tier.next(convertToParamMap({ tier: 'tier1' }));
    query.next(convertToParamMap({}));
    await TestBed.configureTestingModule({
      imports: [LeagueDeepStats],
      providers: [
        LeagueStore,
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: tier.asObservable(),
            queryParamMap: query.asObservable(),
            snapshot: {
              paramMap: convertToParamMap({ tier: 'tier1' }),
              queryParamMap: convertToParamMap({}),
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

    store = TestBed.inject(LeagueStore);
    store.hydrate(deepStatsFixture(), (teamName: string) => `${teamName.toLowerCase()} id`);
    fixture = TestBed.createComponent(LeagueDeepStats);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('returns to a valid profile era without changing the all-time statistics', () => {
    const link = fixture.nativeElement.querySelector('.back-link');
    expect(link.getAttribute('href')).toBe('/leagues/tier1');
    const profile = component.profile();
    for (const era of ['premier-league', 'recent']) {
      query.next(convertToParamMap({ returnEra: era, extra: 'ignored' }));
      fixture.detectChanges();
      expect(link.getAttribute('href')).toBe(`/leagues/tier1?era=${era}`);
      expect(component.profile()).toBe(profile);
    }
  });

  it.each([
    ['tier1', 'unknown'],
    ['tier1', 'all'],
    ['tier1', 'goal-average'],
    ['tier2', 'premier-league'],
  ])('returns to the full %s profile for unavailable or default era %s', (id, returnEra) => {
    tier.next(convertToParamMap({ tier: id }));
    query.next(convertToParamMap({ returnEra }));
    fixture.detectChanges();
    const link = fixture.nativeElement.querySelector('.back-link');
    expect(link.getAttribute('href')).toBe(`/leagues/${id}`);
  });

  it('renders dense league sections with table links', () => {
    const element: HTMLElement = fixture.nativeElement;

    expect(component.tierLabel()).toBe('Top flight');
    expect(element.textContent).toContain('Deep Stats');
    expect(element.textContent).toContain('Club Leaderboards');
    expect(element.textContent).toContain('Close Seasons');
    expect(element.textContent).toContain('High-Churn Seasons');

    const tableLink = Array.from(element.querySelectorAll<HTMLAnchorElement>('a')).find((link) =>
      link.textContent?.includes('2021')
    );
    expect(tableLink?.getAttribute('href')).toContain('/tables?season=2021&tier=tier1');

    const clubLink = Array.from(element.querySelectorAll<HTMLAnchorElement>('a')).find(
      (link) =>
        link.textContent?.trim() === 'Alpha FC' && link.getAttribute('href')?.includes('/teams/')
    );
    expect(clubLink?.getAttribute('href')).toBe('/teams/alpha%20fc%20id');

    expect(element.textContent).toContain('Season Competitiveness');
    expect(element.querySelector('.competitiveness-chart')?.getAttribute('aria-label')).toBe(
      'First to second and table compression by season'
    );
    expect(element.textContent).toContain('Unique Clubs by Decade');
    expect(element.querySelector('.decade-chart')?.getAttribute('aria-label')).toBe(
      'Unique clubs by decade'
    );
  });

  it.each([
    ['tier2', 'Championship', '2021'],
    ['tier7', 'National League South', '2022'],
  ])('opens the latest archived table for %s', (id, name, year) => {
    tier.next(convertToParamMap({ tier: id }));
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const link = element.querySelector('.profile-action-links a');
    expect(link?.textContent?.trim()).toBe(`Open ${name} table`);
    expect(link?.getAttribute('href')).toBe(`/tables?season=${year}&tier=${id}`);
  });

  it('shows both regional charts and links with their archive slots only at level three', () => {
    store.hydrate({
      seasons: {
        1921: {
          tier3: [
            row('North FC', 1, 60, 50, 30, false, true),
            row('Runner North', 2, 57, 47, 33, false, false),
          ],
          tier4: [
            row('South FC', 1, 70, 60, 27, false, true),
            row('Runner South', 2, 69, 50, 28, false, false),
          ],
        },
        1958: { tier4: [row('Fourth FC', 1, 60, 50, 30, false, true)] },
      },
    });
    tier.next(convertToParamMap({ tier: 'tier3' }));
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    expect(component.tierLabel()).toBe('Third tier');
    // Churn combines the whole tier. Only individual table links identify a region.
    expect(element.querySelector('.churn-table strong')?.textContent).toBe('1921');
    expect(component.competitivenessChartOptions()).toMatchObject({
      xAxis: { data: ['1921 North', '1921 South'] },
    });
    expect(
      element.querySelector('a[href="/tables?season=1921&tier=tier4"]')?.textContent
    ).toContain('1921 South');
    expect(
      component
        .exportRows()
        .filter((row) => row['section'] === 'Season competitiveness')
        .map((row) => row['competition'])
    ).toEqual(['Third Division North', 'Third Division South']);
    tier.next(convertToParamMap({ tier: 'tier4' }));
    fixture.detectChanges();
    expect(component.tierLabel()).toBe('Fourth tier');
    expect(component.profile()?.seasons).toEqual([1958]);
    expect(element.textContent).not.toContain('South FC');
  });

  it.each(['tier1', 'tier7'])(
    'keeps the league in jump links and moves keyboard focus for %s',
    (id) => {
      tier.next(convertToParamMap({ tier: id }));
      fixture.detectChanges();
      const element: HTMLElement = fixture.nativeElement;
      const links = element.querySelectorAll<HTMLAnchorElement>('nav[aria-label="Jump to"] a');
      const headings = Array.from(element.querySelectorAll('h2'));
      expect(links.length).toBe(headings.length);
      links.forEach((link, index) => {
        expect(link.getAttribute('href')).toBe(`/leagues/${id}/deep-stats#${headings[index].id}`);
        expect(link.textContent?.trim()).toBe(headings[index].textContent?.trim());
      });
      const back = element.querySelector<HTMLAnchorElement>('a.back-to-top')!;
      expect(back.getAttribute('href')).toBe(`/leagues/${id}/deep-stats#top`);
      const events = TestBed.inject(Router).events as Subject<Scroll>;
      const navigation = new NavigationEnd(1, '/', '/');
      for (const anchor of ['close-seasons', 'top']) {
        const target = element.querySelector<HTMLElement>('#' + anchor)!;
        target.scrollIntoView = jest.fn();
        events.next(new Scroll(navigation, null, anchor));
        fixture.detectChanges();
        expect(document.activeElement).toBe(target);
        expect(target.scrollIntoView).toHaveBeenCalledWith({ block: 'start', behavior: 'instant' });
      }
    }
  );

  it('builds a season competitiveness chart from title and table gaps', () => {
    expect(component.competitivenessChartRows().map((row) => row.season)).toEqual([2020, 2021]);
    expect(component.competitivenessChartOptions()).toMatchObject({
      xAxis: {
        data: ['2020', '2021'],
      },
      series: [
        {
          name: 'First to second',
          type: 'line',
          data: [1, 3],
        },
        {
          name: 'First to middle',
          type: 'line',
          data: [1, 3],
        },
        {
          name: 'First to last',
          type: 'line',
          data: [45, 45],
        },
      ],
    });
  });

  it('flags only spreads where the archived last place has no games recorded', () => {
    const leaders = [
      row('Sutton United', 1, 84, 70, 30, false, false),
      row('Runner up', 2, 80, 65, 31, false, false),
    ];
    const last = row('Macclesfield Town', 4, 0, 0, 0, false, false);
    store.hydrate({
      seasons: {
        2019: { tier5: [...leaders, last] },
        2020: {
          tier5: [
            ...leaders,
            { ...row('Dover Athletic', 3, 0, 0, 0, false, false), played: 0 },
            { ...last, played: 0 },
          ],
        },
      },
    });
    tier.next(convertToParamMap({ tier: 'tier5' }));
    fixture.detectChanges();
    const panel = fixture.nativeElement.querySelector('#competitiveness').closest('section');
    expect(panel.textContent).toContain('from first to last in the archived standings');
    expect(panel.querySelector('.spread-notes').textContent).toContain('Macclesfield Town');
    expect(panel.querySelector('.spread-notes a').getAttribute('href')).toBe(
      '/tables?season=2020&tier=tier5'
    );
    expect(panel.querySelectorAll('.spread-notes li')).toHaveLength(1);
    const cells = panel.querySelectorAll('tbody td:last-child');
    expect(cells[0].textContent.trim()).toBe('84');
    expect(cells[1].textContent).toContain('84');
    expect(cells[1].textContent).toContain('Macclesfield Town');
    expect(cells[1].textContent).toContain('0 games recorded');
    const series = component.competitivenessChartOptions()['series'] as LineSeriesOption[];
    const spread = series[2];
    expect(spread.data).toEqual([84, 84]);
    expect(spread.tooltip?.valueFormatter?.(84, 0)).toBe('84');
    expect(spread.tooltip?.valueFormatter?.(84, 1)).toBe('84*');
  });

  it('keeps signed and tied gaps consistent across the archive, chart, table and exports', () => {
    const table = (firstPoints: number) => [
      row('Crewe', 2, 69, 67, 43, false, false),
      row('Swindon', 1, firstPoints, 62, 39, false, false),
    ];
    store.hydrate({
      seasons: {
        2019: { tier1: table(69) },
        2020: { tier1: table(67) },
        2021: { tier1: table(69) },
      },
    });
    fixture.detectChanges();
    expect(component.competitivenessChartOptions()).toMatchObject({
      series: [{ data: [0, -2, 0] }, { data: [0, -2, 0] }, { data: [0, -2, 0] }],
    });
    expect(fixture.nativeElement.textContent).toContain('2 fewer points');
    expect(fixture.nativeElement.textContent).toContain('A negative gap');
    expect(fixture.nativeElement.textContent).not.toContain('+1 GD');
    expect(component.exportRows().filter((r) => r['section'] === 'First vs second')).toMatchObject([
      { season: 2021, rank: 1, gap: 0, tieBreakerGap: null, detail: 'level on points' },
      { season: 2019, rank: 1, gap: 0, tieBreakerGap: null, detail: 'level on points' },
      { season: 2020, rank: 3, gap: -2, primaryName: 'Swindon', detail: '2 fewer points' },
    ]);
  });

  it('builds a unique clubs by decade chart', () => {
    expect(component.uniqueClubsChartRows().map((row) => row.label)).toEqual(['2020s']);
    expect(component.uniqueClubsChartOptions()).toMatchObject({
      xAxis: {
        data: ['2020s'],
      },
      series: [
        {
          name: 'Unique clubs',
          type: 'bar',
          data: [4],
        },
      ],
    });
  });
});

function deepStatsFixture() {
  return {
    seasons: {
      2022: {
        tier7: [row('South FC', 1, 80, 70, 30, false, false)],
      },
      2020: {
        tier1: [
          row('Alpha FC', 1, 80, 70, 30, false, false),
          row('Bravo Town', 2, 79, 68, 31, false, false),
          row('Echo Rovers', 3, 35, 42, 60, true, false),
        ],
        tier2: [
          row('Charlie City', 1, 84, 76, 35, false, true),
          row('Delta United', 2, 83, 68, 38, false, false),
        ],
      },
      2021: {
        tier1: [
          row('Alpha FC', 1, 85, 74, 28, false, false),
          row('Charlie City', 2, 82, 70, 35, false, false),
          row('Bravo Town', 3, 40, 46, 58, true, false),
        ],
        tier2: [row('Delta United', 1, 88, 78, 34, false, true)],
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
