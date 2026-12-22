import { provideHttpClient } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { LeagueStore } from '@app/store/league.store';
import { of } from 'rxjs';
import { MovementExplorer } from './movement-explorer';

jest.mock('echarts/charts', () => ({ LineChart: {} }));
jest.mock('echarts/components', () => ({
  AriaComponent: {},
  DataZoomComponent: {},
  GridComponent: {},
  LegendComponent: {},
  MarkAreaComponent: {},
  MarkPointComponent: {},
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

describe('MovementExplorer chart presentation', () => {
  let component: MovementExplorer;
  let fixture: ComponentFixture<MovementExplorer>;

  beforeEach(async () => {
    document.documentElement.dataset['theme'] = 'terrace';
    window.matchMedia = jest.fn().mockReturnValue({ matches: false });

    await TestBed.configureTestingModule({
      imports: [MovementExplorer],
      providers: [
        LeagueStore,
        provideHttpClient(),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            queryParamMap: of(convertToParamMap({})),
            snapshot: { queryParamMap: convertToParamMap({}) },
          },
        },
      ],
    }).compileComponents();

    const leagueStore = TestBed.inject(LeagueStore);
    leagueStore.hydrate(movementFixture());

    fixture = TestBed.createComponent(MovementExplorer);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture?.destroy();
    jest.useRealTimers();
    document.documentElement.removeAttribute('data-theme');
  });

  it('reveals overlapping paths and lets keyboard users inspect each season', () => {
    component.setSelectedTeamIds([1, 2, 3, 4, 5, 6]);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('.chart-context')?.textContent).toContain(
      'share one path (Tier 1)'
    );
    expect(element.querySelector('.chart-context')?.textContent).toContain(
      'Manchester City follows a separate path (Tiers 1 and 2)'
    );
    const select = element.querySelector<HTMLSelectElement>('app-season-readout select')!;
    expect(select.value).toBe('2025');
    expect(element.querySelector('app-season-readout p')?.textContent).toContain(
      'Manchester City (Tier 2)'
    );
    select.selectedIndex = 0;
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    const text = element.querySelector('app-season-readout p')?.textContent;
    expect(text).toContain('2024/25 · Arsenal (Tier 1)');
    expect(text).toContain('Manchester City (Tier 1)');
    expect(text).toContain('Tottenham Hotspur (Tier 1)');
    expect(component.chartOptions()).toMatchObject({ tooltip: { showContent: false } });
    const rowFocus = jest.spyOn(HTMLElement.prototype, 'focus');
    const previousScroll = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = jest.fn();
    try {
      element.querySelector<HTMLButtonElement>('app-season-readout button')!.click();
      fixture.detectChanges();
      expect(element.querySelector<HTMLDetailsElement>('.movement-data')?.open).toBe(true);
      expect(rowFocus.mock.instances).toContain(element.querySelector('[data-season="2024"]'));
    } finally {
      rowFocus.mockRestore();
      HTMLElement.prototype.scrollIntoView = previousScroll;
    }
  });

  it('preserves the competition in level paths and exported rows across regional moves', () => {
    const store = TestBed.inject(LeagueStore);
    store.hydrate({
      seasons: {
        1921: { tier4: [row('Worthing', 2)] },
        1987: {
          tier6: {
            table: [],
            divisions: [
              {
                metadata: { title: 'Northern Premier League', divisionKey: 'northern-premier' },
                table: [row('Leamington', 4)],
              },
              {
                metadata: { title: 'Isthmian League', divisionKey: 'isthmian-premier' },
                table: [row('Worthing', 4)],
              },
            ],
          },
        },
        2024: { tier6: [row('Worthing', 9)] },
        2025: { tier7: [row('Worthing', 4)] },
      },
    });
    fixture.detectChanges();
    component.setSelectedTeamIds([1]);
    component.selectedStartSeason.set(1921);
    component.selectedEndSeason.set(2025);
    fixture.detectChanges();
    expect(component.exportRows()).toMatchObject([
      { tier: 3, tierLabel: 'Third Division South' },
      { tier: 6, tierLabel: 'Isthmian League' },
      { tier: 6, tierLabel: 'National League North' },
      { tier: 6, tierLabel: 'National League South' },
    ]);
    expect(component.chartOptions()).toMatchObject({ series: [{ data: [3, 6, 6, 6] }] });
    expect(fixture.nativeElement.querySelector('app-season-readout p').textContent).toContain(
      'National League South'
    );
  });

  it('retains the chosen clubs by name when an archive change reassigns IDs', () => {
    component.setSelectedTeamIds([2, 1]);
    component.toggleFocusedTeam(1);
    const store = TestBed.inject(LeagueStore);
    store.hydrate({
      seasons: { 2025: { tier1: [row('Fulham', 1), row('Arsenal', 2), row('Chelsea', 3)] } },
    });
    fixture.detectChanges();
    expect(component.selectedTeamIds()).toEqual([3, 2]);
    expect(component.focusedTeamId()).toBe(2);
    store.hydrate({ seasons: { 2025: { tier1: [row('Chelsea', 1)] } } });
    fixture.detectChanges();
    expect(component.selectedTeamIds()).toEqual([1]);
    expect(component.focusedTeamId()).toBeNull();
  });

  it.each(['4,1', 'Manchester City,Arsenal'])(
    'restores %s and shares stable names',
    (teams: string) => {
      jest.useFakeTimers();
      fixture.destroy();
      const route = TestBed.inject(ActivatedRoute);
      const query = convertToParamMap({ teams, start: '2024', end: '2025' });
      jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      Object.assign(route, { queryParamMap: of(query), snapshot: { queryParamMap: query } });
      fixture = TestBed.createComponent(MovementExplorer);
      fixture.detectChanges();
      component = fixture.componentInstance;
      expect(component.selectedTeamIds()).toEqual([4, 1]);
      expect(fixture.nativeElement.textContent.includes('numeric club IDs')).toBe(teams === '4,1');
      jest.advanceTimersByTime(160);
      expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(
        [],
        expect.objectContaining({
          queryParams: expect.objectContaining({ teams: 'Manchester City,Arsenal' }),
        })
      );
    }
  );

  it('keeps an unavailable club request until the archive includes it', () => {
    fixture.destroy();
    const query = convertToParamMap({ teams: 'Arsenal,Worthing' });
    Object.assign(TestBed.inject(ActivatedRoute), {
      queryParamMap: of(query),
      snapshot: { queryParamMap: query },
    });
    fixture = TestBed.createComponent(MovementExplorer);
    fixture.detectChanges();
    component = fixture.componentInstance;
    expect(component.selectedTeamIds()).toEqual([1]);
    expect(fixture.nativeElement.textContent).toContain('Unavailable in this archive: Worthing');
    TestBed.inject(LeagueStore).hydrate({
      seasons: { 2025: { tier1: [row('Worthing', 1), row('Arsenal', 2)] } },
    });
    fixture.detectChanges();
    expect(component.selectedTeamIds()).toEqual([2, 1]);
    expect(fixture.nativeElement.textContent).not.toContain('Unavailable in this archive');
  });

  it('takes Down to the matching club button and supports nicknames', () => {
    component.setSelectedTeamIds([1]);
    component.configCollapsed.set(false);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const field = element.querySelector<HTMLInputElement>('.search-field input')!;
    field.value = 'Man City';
    field.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    const option = element.querySelector<HTMLButtonElement>('.search-results button')!;
    expect(document.activeElement).toBe(option);
    expect(option.textContent).toContain('Manchester City');
    option.click();
    fixture.detectChanges();
    expect(component.selectedTeams().map(({ name }) => name)).toContain('Manchester City');
    expect(document.activeElement).toBe(field);
  });

  it('keeps dense Terrace comparisons legible and makes inactive clubs distinct', () => {
    component.setSelectedTeamIds([1, 2, 3, 4, 5, 6]);
    component.selectedStartSeason.set(2024);
    component.selectedEndSeason.set(2025);

    const options = component.chartOptions() as {
      aria: { enabled: boolean; description: string };
      legend: {
        inactiveColor: string;
        inactiveBorderColor: string;
        textStyle: { color: string; fontWeight: number };
      };
      xAxis: { axisLabel: { color: string } };
      yAxis: { axisLabel: { color: string } };
      dataZoom: { backgroundColor: string; bottom: number; textStyle: { color: string } }[];
      series: { lineStyle: { opacity: number; width: number } }[];
    };

    expect(options.aria.enabled).toBe(true);
    expect(options.aria.description).toBe(
      'Club movement by tier from 2024 to 2025 for Arsenal, Chelsea, Liverpool, Manchester City, Manchester United, and Tottenham Hotspur.'
    );
    expect(options.legend).toMatchObject({
      inactiveColor: '#68766e',
      inactiveBorderColor: '#68766e',
      textStyle: {
        color: '#17362b',
        fontWeight: 700,
      },
    });
    expect(options.xAxis.axisLabel.color).toBe('#3b554a');
    expect(options.yAxis.axisLabel.color).toBe('#17362b');
    expect(options.dataZoom[0]).toMatchObject({
      backgroundColor: '#e8dfc7',
      bottom: 12,
      textStyle: { color: '#3b554a' },
    });
    expect(options.series).toHaveLength(6);
    expect(options.series.every((series) => series.lineStyle.opacity >= 0.88)).toBe(true);
    expect(options.series.every((series) => series.lineStyle.width >= 2.4)).toBe(true);
  });
});

function movementFixture() {
  const teams = [
    'Arsenal',
    'Chelsea',
    'Liverpool',
    'Manchester City',
    'Manchester United',
    'Tottenham Hotspur',
  ];

  return {
    seasons: {
      2024: {
        tier1: teams.map((team, index) => row(team, index + 1)),
      },
      2025: {
        tier1: teams
          .filter((team) => team !== 'Manchester City')
          .map((team, index) => row(team, index + 1)),
        tier2: [row('Manchester City', 1)],
      },
    },
  };
}

function row(team: string, pos: number) {
  return {
    team,
    pos,
    played: 38,
    won: 20,
    drawn: 8,
    lost: 10,
    goalsFor: 60,
    goalsAgainst: 40,
    goalDifference: 20,
    goalAverage: null,
    points: 68,
    notes: null,
    wasRelegated: false,
    wasPromoted: false,
    isExpansionTeam: false,
    wasReElected: false,
    wasReprieved: false,
  };
}
