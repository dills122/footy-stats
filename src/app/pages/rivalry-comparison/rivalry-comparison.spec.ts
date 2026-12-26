import { MatSelect } from '@angular/material/select';
import { By } from '@angular/platform-browser';
import { ViewportScroller } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  Navigation,
  NavigationEnd,
  ParamMap,
  provideRouter,
  Router,
  Scroll,
} from '@angular/router';
import { LeagueStore } from '@app/store/league.store';
import { BehaviorSubject, Subject } from 'rxjs';
import { RivalryComparison } from './rivalry-comparison';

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

describe('RivalryComparison', () => {
  let component: RivalryComparison;
  let fixture: ComponentFixture<RivalryComparison>;
  let store: InstanceType<typeof LeagueStore>;
  let params: BehaviorSubject<ParamMap>;

  beforeEach(async () => {
    params = new BehaviorSubject(convertToParamMap({}));
    await TestBed.configureTestingModule({
      imports: [RivalryComparison],
      providers: [
        LeagueStore,
        provideHttpClient(),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { queryParamMap: params, snapshot: { queryParamMap: params.value } },
        },
      ],
    }).compileComponents();

    store = TestBed.inject(LeagueStore);
    store.hydrate(rivalryFixture(), (teamName: string) => {
      if (teamName.startsWith('Birmingham')) return 'birmingham-city';
      if (teamName === 'Woolwich Arsenal') return 'arsenal id';
      return `${teamName.toLowerCase()} id`;
    });
    fixture = TestBed.createComponent(RivalryComparison);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('renders the club comparison with shared season rows', () => {
    const element: HTMLElement = fixture.nativeElement;

    expect(element.querySelector('h1')?.textContent).toBe('Compare clubs');
    expect(element.textContent).toContain('Known Rivalries');
    expect(component.availablePresets().map((preset) => preset.id)).toContain('north-london');
    expect(component.activePresetId()).toBe('north-london');
    const pickers = element.querySelectorAll<HTMLInputElement>('app-club-picker input');
    expect(pickers[0].value).toBe('Arsenal');
    expect(pickers[1].value).toBe('Tottenham Hotspur');
    expect(element.textContent).toContain('Shared Season Rows');
    expect(component.scorecard()).toMatchObject({
      sharedSeasons: 3,
      firstHigher: 1,
      secondHigher: 2,
      sameTier: 2,
    });

    const tableLink = Array.from(element.querySelectorAll<HTMLAnchorElement>('a')).find((link) =>
      link.textContent?.includes('2022')
    );
    expect(tableLink?.getAttribute('href')).toBe('/tables?season=2022&tier=tier1');
    expect(element.querySelector('.rivalry-chart')?.getAttribute('aria-label')).toBe(
      'Relative standing by shared season'
    );
  });

  async function openPicker(index: number, query?: string) {
    const root: HTMLElement = fixture.nativeElement;
    const input = root.querySelectorAll<HTMLInputElement>('app-club-picker input')[index];
    input.focus();
    if (query !== undefined) {
      input.value = query;
      input.dispatchEvent(new Event('input'));
    }
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return input;
  }

  it.each([0, 1])('keeps the linked season on Enter in unedited club field %i', async (index) => {
    params.next(
      convertToParamMap({
        first: 'Arsenal',
        second: 'Tottenham Hotspur',
        chart: 'points',
        season: '2020',
      })
    );
    fixture.detectChanges();
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const root: HTMLElement = fixture.nativeElement;
    const input = await openPicker(index);
    const selected = input.value;
    const active = document.getElementById(input.getAttribute('aria-activedescendant')!);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13 }));
    fixture.detectChanges();

    expect(navigate).not.toHaveBeenCalled();
    expect(active?.textContent?.trim()).toBe(selected);
    expect(input.value).toBe(selected);
    expect(root.querySelectorAll('app-season-readout mat-select')[1].textContent).toContain('2020');
  });

  it('accepts a different club after arrow navigation', async () => {
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const input = await openPicker(0);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', keyCode: 40 }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13 }));
    fixture.detectChanges();
    expect(navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({
        queryParams: {
          first: 'Aberdare Athletic',
          second: 'Tottenham Hotspur',
          chart: null,
          season: null,
        },
      })
    );
  });

  it.each([
    ['Escape', 27],
    ['Tab', 9],
  ] as const)('discards an unfinished search on %s', async (key, keyCode) => {
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const input = await openPicker(0, 'Aber');
    input.dispatchEvent(new KeyboardEvent('keydown', { key, keyCode, bubbles: true }));
    fixture.detectChanges();
    expect(navigate).not.toHaveBeenCalled();
    expect(input.value).toBe('Arsenal');
  });

  it('labels a historical name while preserving its URL and the names in season results', async () => {
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const root: HTMLElement = fixture.nativeElement;
    const input = await openPicker(0, 'Woolwich');
    const option = document.querySelector('.app-club-options [role="option"]');
    expect(option?.textContent?.trim()).toBe('Woolwich Arsenal (Arsenal)');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13 }));
    fixture.detectChanges();
    const pair = { first: 'Woolwich Arsenal', second: 'Tottenham Hotspur' };
    expect(navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ queryParams: { ...pair, chart: null, season: null } })
    );

    params.next(convertToParamMap(pair));
    fixture.detectChanges();
    expect(input.value).toBe(pair.first);
    expect(root.textContent).toContain('name recorded for each season');
    expect(root.querySelector('.chart-grid')?.textContent).toContain('Woolwich Arsenal (Arsenal)');
    expect(component.tierPathChartOptions()).toMatchObject({
      series: [{ name: 'Arsenal' }, { name: pair.second }],
    });
    expect(root.querySelector('app-season-readout p')?.textContent).toContain('above Arsenal');
    expect(root.querySelector('[data-season="2022"] .app-club-link')?.textContent?.trim()).toBe(
      'Arsenal'
    );
  });

  it('formats a single point in the shared season rows', () => {
    store.hydrate({
      seasons: { 2022: { tier1: [row('Arsenal', 1, 2), row('Tottenham Hotspur', 2, 1)] } },
    });
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const entries = Array.from(element.querySelectorAll('.comparison-row small'), (cell) =>
      cell.textContent?.trim()
    );
    expect(entries).toEqual([expect.stringMatching(/2 pts$/), expect.stringMatching(/1 pt$/)]);
  });

  it('builds relative standing, same-division points gap, and tier path charts', () => {
    expect(component.chartRows().map((row) => row.season)).toEqual([2020, 2021, 2022]);
    expect(component.relativeStandingChartOptions()).toMatchObject({
      xAxis: {
        data: ['2020', '2021', '2022'],
      },
      series: [
        {
          name: 'Relative standing',
          type: 'line',
          data: [1, -98, -1],
        },
      ],
    });
    expect(component.pointsGapChartOptions()).toMatchObject({
      xAxis: {
        data: ['2020', '2022'],
      },
      series: [
        {
          name: 'Points gap',
          type: 'line',
          data: [2, -4],
        },
      ],
    });
    expect(component.tierPathChartOptions()).toMatchObject({
      tooltip: { showContent: false },
      yAxis: { min: 1, max: 2, interval: 1, inverse: true },
      series: [
        {
          name: 'Arsenal',
          type: 'line',
          data: [1, 2, 1],
        },
        {
          name: 'Tottenham Hotspur',
          type: 'line',
          data: [1, 1, 1],
        },
      ],
    });
  });

  it.each([
    ['Arsenal', 'NotAClub', 'Club not found'],
    ['Arsenal', 'Arsenal', 'same club'],
    ['Birmingham', 'Birmingham City', 'same club'],
    ['Arsenal', 'Woolwich Arsenal', 'same club'],
    ['Woolwich Arsenal', 'Arsenal', 'same club'],
    ['Missing', 'Charlie City', 'Club not found'],
    ['Arsenal', '', 'Choose a club'],
  ])('preserves %s and %s without silently comparing another pair', (first, second, reason) => {
    params.next(convertToParamMap({ first, second }));
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const fields = element.querySelectorAll<HTMLInputElement>('app-club-picker input');
    expect([fields[0].value, fields[1].value]).toEqual([first, second]);
    expect(element.querySelector('[role="alert"]')?.textContent).toContain(reason);
    expect(element.querySelector('.score-grid')).toBeNull();
    expect(element.querySelector('.rivalry-chart')).toBeNull();
    expect(component.comparisonRows()).toEqual([]);
  });

  it('lets either unknown club be corrected independently', () => {
    params.next(convertToParamMap({ first: 'Unknown', second: 'Missing' }));
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    component.selectFirstClub(store.getTeams().find(({ name }) => name === 'Arsenal')!);
    expect(navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({
        queryParams: { first: 'Arsenal', second: 'Missing', chart: null, season: null },
      })
    );
    params.next(convertToParamMap({ first: 'Arsenal', second: 'Missing' }));
    component.selectSecondClub(store.getTeams().find(({ name }) => name === 'Tottenham Hotspur')!);
    expect(navigate).toHaveBeenLastCalledWith(
      [],
      expect.objectContaining({
        queryParams: { first: 'Arsenal', second: 'Tottenham Hotspur', chart: null, season: null },
      })
    );
  });

  it('reports the selected leader and margin for keyboard and chart selections', () => {
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const element: HTMLElement = fixture.nativeElement;
    const readings = element.querySelectorAll('app-season-readout p');
    expect(readings[0].textContent).toContain(
      '2022/23 · Tottenham Hotspur finished 1 place above Arsenal'
    );
    expect(readings[1].textContent).toContain(
      '2022/23 · Tottenham Hotspur finished 4 points ahead of Arsenal'
    );
    expect(readings[2].textContent).toContain(
      '2022/23 · Arsenal (Premier League) · Tottenham Hotspur (Premier League)'
    );
    const select: MatSelect = fixture.debugElement.query(By.directive(MatSelect)).componentInstance;
    select.options.get(1)!.select();
    fixture.detectChanges();
    expect(readings[0].textContent).toContain('2021/22 · Tottenham Hotspur finished above Arsenal');
    expect(readings[0].textContent).toContain('Weighted gap -98');
    const on = jest.fn();
    const dispatchAction = jest.fn();
    fixture.debugElement
      .query(By.css('.rivalry-chart'))
      .triggerEventHandler('chartInit', { on, dispatchAction });
    expect(on).toHaveBeenCalledWith('updateAxisPointer', expect.any(Function));
    on.mock.calls[0][1]({ axesInfo: [{ axisDim: 'x', value: 0 }] });
    fixture.detectChanges();
    expect(select.triggerValue).toBe('2020');
    expect(readings[0].textContent).toContain(
      '2020/21 · Arsenal finished 1 place above Tottenham Hotspur'
    );
    expect(dispatchAction).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledTimes(1);
    select.options.get(2)!.select();
    fixture.detectChanges();
    expect(dispatchAction).toHaveBeenCalledWith({
      type: 'updateAxisPointer',
      seriesIndex: 0,
      dataIndex: 2,
    });
    expect(readings[0].textContent).toContain('2022/23 · Tottenham Hotspur');
  });

  it.each([
    ['standing', 0],
    ['points', 1],
    ['tier', 2],
  ] as const)('shares and restores only the %s season', async (chart, index) => {
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const selectors = fixture.debugElement.queryAll(By.directive(MatSelect));
    const select: MatSelect = selectors[index].componentInstance;
    select.options.first.select();
    expect(navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({
        queryParams: { chart, season: 2020 },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      })
    );

    params.next(
      convertToParamMap({ first: 'Arsenal', second: 'Tottenham Hotspur', chart, season: '2020' })
    );
    const linked = TestBed.createComponent(RivalryComparison);
    linked.detectChanges();
    await linked.whenStable();
    linked.detectChanges();
    const linkedElement: HTMLElement = linked.nativeElement;
    const seasons = () =>
      Array.from(linkedElement.querySelectorAll('app-season-readout mat-select'), (el) =>
        el.textContent?.trim()
      );
    expect(seasons()).toEqual(Array.from(selectors, (_, i) => (i === index ? '2020' : '2022')));
    params.next(convertToParamMap({}));
    linked.detectChanges();
    expect(seasons()).toEqual(['2022', '2022', '2022']);
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['unknown', '2020'],
    ['standing', '2.020e3'],
    ['points', '2021'],
    ['tier', '1891'],
  ])('ignores an invalid or unavailable %s season %s', (chart, season) => {
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    params.next(convertToParamMap({ chart, season }));
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    expect(
      Array.from(element.querySelectorAll('app-season-readout mat-select'), (el) =>
        el.textContent?.trim()
      )
    ).toEqual(['2022', '2022', '2022']);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('links a preview only when opening its season data and focuses the matching row', async () => {
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const on = jest.fn();
    fixture.debugElement
      .queryAll(By.css('.rivalry-chart'))[1]
      .triggerEventHandler('chartInit', { on });
    on.mock.calls[0][1]({ axesInfo: [{ axisDim: 'x', value: 0 }] });
    fixture.detectChanges();
    expect(navigate).not.toHaveBeenCalled();
    const element: HTMLElement = fixture.nativeElement;
    const row = element.querySelector<HTMLElement>('[data-season="2020"]')!;
    row.scrollIntoView = jest.fn();
    const open = element.querySelectorAll<HTMLButtonElement>('app-season-readout button')[1];
    open.click();
    fixture.detectChanges();
    expect(document.activeElement).toBe(row);
    expect(navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ queryParams: { chart: 'points', season: 2020 } })
    );
    const router = TestBed.inject(Router);
    const viewport = TestBed.inject(ViewportScroller);
    const restore = jest.spyOn(viewport, 'scrollToPosition').mockImplementation(() => {});
    jest.spyOn(router, 'lastSuccessfulNavigation', 'get').mockReturnValue({
      id: 1,
      extras: navigate.mock.calls[0][1],
    } as Navigation);
    const center = jest.spyOn(row, 'scrollIntoView').mockClear();
    const events = router.events as Subject<Scroll>;
    events.next(new Scroll(new NavigationEnd(1, '/', '/'), null, null));
    await Promise.resolve();
    expect(restore).toHaveBeenCalledWith(viewport.getScrollPosition(), { behavior: 'instant' });
    expect(center).toHaveBeenCalledWith({ block: 'center' });

    params.next(convertToParamMap({ chart: 'points', season: '2020' }));
    fixture.detectChanges();
    open.click();
    fixture.detectChanges();
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('uses the archived club identity and recorded rank even when the runner-up has more points', () => {
    store.hydrate(
      {
        seasons: {
          1920: { tier1: [row('Old Town', 1, 64), row('Rovers', 2, 66)] },
          1990: { tier1: [row('New Town', 4, 42), row('Rovers', 1, 75)] },
        },
      },
      (name) => (name.endsWith('Town') ? 'town' : 'rovers')
    );
    params.next(convertToParamMap({ first: 'New Town', second: 'Rovers' }));
    fixture.detectChanges();
    expect(component.comparisonRows()).toMatchObject([
      { season: 1990, first: { teamName: 'New Town', position: 4 }, leader: 'second' },
      {
        season: 1920,
        first: { teamName: 'Old Town', position: 1 },
        leader: 'first',
        pointsGap: -2,
      },
    ]);
  });

  it('compares only the selected namesake and shows its season-specific identity', () => {
    store.hydrate(
      {
        seasons: {
          1950: { tier3: [row('Gateshead', 4, 54), row('Rovers', 6, 52)] },
          1951: { tier3: [row('Gateshead', 1, 60), row('Rovers', 5, 44)] },
          2025: { tier5: [row('Gateshead', 2, 71), row('Rovers', 1, 78)] },
        },
      },
      (name, year) => {
        if (name === 'Rovers') return 'rovers';
        return year < 1960 ? 'gateshead 1899' : 'gateshead';
      }
    );
    params.next(convertToParamMap({ first: 'Gateshead', second: 'Rovers' }));
    fixture.detectChanges();
    expect(component.comparisonRows()).toMatchObject([
      { season: 2025, first: { clubId: 'gateshead' }, leader: 'second' },
    ]);
    params.next(convertToParamMap({ first: 'Gateshead (1950–1951)', second: 'Rovers' }));
    fixture.detectChanges();
    expect(component.comparisonRows()).toMatchObject([
      { season: 1951, first: { clubId: 'gateshead 1899' }, leader: 'first' },
      { season: 1950, first: { clubId: 'gateshead 1899' }, leader: 'first' },
    ]);
  });

  it('keeps parallel divisions on one level without ranking teams across tables', () => {
    store.hydrate({
      seasons: {
        1921: {
          tier3: [row('Leamington', 12, 38)],
          tier4: [row('Worthing', 2, 52)],
        },
        1987: {
          tier6: {
            table: [],
            divisions: [
              {
                metadata: { title: 'Northern Premier League', divisionKey: 'northern-premier' },
                table: [row('Leamington', 4, 80)],
              },
              {
                metadata: { title: 'Isthmian League', divisionKey: 'isthmian-premier' },
                table: [row('Worthing', 4, 80)],
              },
            ],
          },
        },
        2025: {
          tier6: {
            table: [],
            divisions: [
              {
                metadata: { title: 'National League South', divisionKey: 'south' },
                table: [row('Worthing', 2, 84)],
              },
              {
                metadata: { title: 'National League North', divisionKey: 'north' },
                table: [row('Leamington', 21, 39)],
              },
            ],
          },
        },
      },
    });
    params.next(convertToParamMap({ first: 'Leamington', second: 'Worthing' }));
    fixture.detectChanges();
    expect(component.scorecard()).toMatchObject({
      sharedSeasons: 3,
      sameTier: 3,
      firstHigher: 0,
      secondHigher: 0,
      parallel: 3,
    });
    for (const record of component.comparisonRows()) {
      expect(record).toMatchObject({ leader: 'parallel', relativeStanding: null, pointsGap: null });
    }
    expect(component.tierPathChartOptions()).toMatchObject({
      series: [{ data: [3, 6, 6] }, { data: [3, 6, 6] }],
    });
    expect(component.pointsGapChartOptions()).toMatchObject({ series: [] });
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelectorAll('.rivalry-chart')).toHaveLength(1);
    expect(root.textContent).toContain('National League South');
    expect(root.textContent).toContain('Third Division South');
    expect(root.textContent).toContain('Isthmian League');
    expect(root.querySelector('a[href="/tables?season=2025&tier=tier7"]')).toBeTruthy();
  });

  it('omits unranked seasons from the standing gap without hiding comparable seasons', () => {
    store.hydrate({
      seasons: {
        2024: { tier5: [row('Leamington', 1, 90), row('Worthing', 9, 54)] },
        2025: { tier6: [row('Leamington', 6, 58)], tier7: [row('Worthing', 5, 65)] },
      },
    });
    params.next(convertToParamMap({ first: 'Leamington', second: 'Worthing' }));
    fixture.detectChanges();
    expect(component.relativeStandingChartOptions()).toMatchObject({
      series: [{ data: [8, null] }],
    });
    expect(component.pointsGapChartOptions()).toMatchObject({ series: [{ data: [36] }] });
    expect(component.scorecard()).toMatchObject({ firstHigher: 1, secondHigher: 0, parallel: 1 });
    expect(fixture.nativeElement.querySelector('app-season-readout p').textContent).toContain(
      'different divisions'
    );
  });

  it('writes club names to the URL and restores differently linked pairs', () => {
    params.next(convertToParamMap({ chart: 'points', season: '2020' }));
    fixture.detectChanges();
    const charlie = store.getTeams().find((team) => team.name === 'Charlie City')!;
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    component.selectSecondClub(charlie);
    expect(navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({
        queryParams: { first: 'Arsenal', second: 'Charlie City', chart: null, season: null },
        queryParamsHandling: 'merge',
      })
    );

    params.next(convertToParamMap({ first: 'Arsenal', second: 'Charlie City' }));
    fixture.detectChanges();
    expect(component.selectedTeams().second?.name).toBe('Charlie City');
    expect(component.comparisonRows().map((row) => row.season)).toEqual([2021]);

    params.next(convertToParamMap({}));
    fixture.detectChanges();
    expect(component.selectedTeams().second?.name).toBe('Tottenham Hotspur');
    expect(component.activePresetId()).toBe('north-london');
  });
});

function rivalryFixture() {
  return {
    seasons: {
      1910: {
        tier1: [
          row('Aberdare Athletic', 1, 42),
          row('Woolwich Arsenal', 2, 40),
          row('Birmingham', 3, 38),
        ],
      },
      1950: { tier1: [row('Birmingham City', 5, 40)] },
      2020: {
        tier1: [row('Arsenal', 1, 82), row('Tottenham Hotspur', 2, 80)],
      },
      2021: {
        tier1: [row('Tottenham Hotspur', 3, 66), row('Charlie City', 4, 61)],
        tier2: [row('Arsenal', 1, 91)],
      },
      2022: {
        tier1: [row('Tottenham Hotspur', 1, 88), row('Arsenal', 2, 84)],
      },
    },
  };
}

function row(team: string, pos: number, points: number) {
  return {
    team,
    pos,
    played: 38,
    won: 20,
    drawn: 8,
    lost: 10,
    goalsFor: 70,
    goalsAgainst: 35,
    goalDifference: 35,
    goalAverage: null,
    points,
    notes: null,
    wasRelegated: false,
    wasPromoted: false,
    isExpansionTeam: false,
    wasReElected: false,
    wasReprieved: false,
  };
}
