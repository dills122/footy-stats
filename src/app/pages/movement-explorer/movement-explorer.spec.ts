import { MatSelect } from '@angular/material/select';
import { By } from '@angular/platform-browser';
import { provideHttpClient } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { LeagueStore } from '@app/store/league.store';
import { BehaviorSubject, of } from 'rxjs';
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
    const select: MatSelect = fixture.debugElement.query(By.directive(MatSelect)).componentInstance;
    expect(select.triggerValue).toBe('2025');
    expect(element.querySelector('app-season-readout p')?.textContent).toContain(
      'Manchester City (Tier 2)'
    );
    select.options.first.select();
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

  it('jumps to the focused club and year and disables missing destinations', () => {
    TestBed.inject(LeagueStore).hydrate({
      seasons: {
        1943: { seasonInfo: {} },
        1998: {
          tier1: [row('Manchester United', 1)],
          tier3: [{ ...row('Manchester City', 3), wasPromoted: true }],
        },
        1999: { tier1: [row('Manchester United', 1)] },
      },
    });
    openQuery({
      teams: 'Manchester United,Manchester City',
      start: '1943',
      end: '1999',
      season: '1998',
    });
    const root: HTMLElement = fixture.nativeElement;
    const jump = root.querySelector<HTMLButtonElement>('app-season-readout button')!;
    const select: MatSelect = fixture.debugElement.query(By.directive(MatSelect)).componentInstance;
    component.toggleFocusedTeam(2);
    fixture.detectChanges();
    const previousScroll = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = jest.fn();
    try {
      jump.click();
      fixture.detectChanges();
      const target = document.activeElement!;
      expect(target.closest('table')?.querySelector('caption')?.textContent).toBe(
        'Manchester City'
      );
      expect(target.textContent).toContain('1998');
      expect(target.textContent).toContain('Promoted');
      select.options.find((option) => option.viewValue === '1999')!.select();
      fixture.detectChanges();
      expect(jump.disabled).toBe(true);
      component.toggleFocusedTeam(2);
      fixture.detectChanges();
      expect(jump.disabled).toBe(false);
      select.options.find((option) => option.viewValue === '1943')!.select();
      fixture.detectChanges();
      expect(jump.disabled).toBe(true);
      expect(root.querySelector('app-season-readout p')?.textContent).toContain('Second World War');
    } finally {
      HTMLElement.prototype.scrollIntoView = previousScroll;
    }
  });

  it('retains reprieve flags in exports without marking the club as relegated', () => {
    TestBed.inject(LeagueStore).hydrate({
      seasons: {
        2010: {
          tier5: [
            {
              ...row('Club', 22),
              wasRelegated: true,
              wasReprieved: true,
              outcomeStatus: 'reprieved',
            },
          ],
        },
      },
    });
    openQuery({ teams: 'Club', start: '2010', end: '2010', mode: 'events' });
    expect(component.chartOptions()).toMatchObject({ series: [{ markPoint: { data: [] } }] });
    expect(component.exportRows()).toMatchObject([
      { wasRelegated: true, wasReprieved: true, outcomeStatus: 'reprieved' },
    ]);
    expect(fixture.nativeElement.querySelector('app-season-readout p').textContent).toContain(
      'reprieved'
    );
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
      if (teams === 'Manchester City,Arsenal') {
        expect(TestBed.inject(Router).navigate).not.toHaveBeenCalled();
        return;
      }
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

  it('names a single club when opening a shared movement story', () => {
    openQuery({ teams: 'Arsenal', start: '2024', end: '2025', collapsed: '1', mode: 'events' });
    expect(component.chartContextTitle()).toBe('Arsenal');
    expect(component.chartDetailMode()).toBe('events');
  });

  it('adds a single exact match on Enter and keeps the search ready for another club', () => {
    component.setSelectedTeamIds([1]);
    component.configCollapsed.set(false);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const field = element.querySelector<HTMLInputElement>('.search-field input')!;
    field.focus();
    const enter = (term: string, composing = false) => {
      field.value = term;
      field.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: composing }));
      fixture.detectChanges();
    };

    for (const term of ['Manchester', 'No such club', 'Arsenal', 'Chels', '']) {
      enter(term);
      expect(field.value).toBe(term);
      expect(component.selectedTeamIds()).toEqual([1]);
    }
    enter('Chelsea', true);
    expect(component.selectedTeamIds()).toEqual([1]);
    enter('  CHELSEA  ');
    expect(component.selectedTeams().map((team) => team.name)).toEqual(['Arsenal', 'Chelsea']);
    expect(field.value).toBe('');
    expect(document.activeElement).toBe(field);
    enter('Man City');
    expect(element.querySelector('[role="status"]')?.textContent).toContain('3/10 selected');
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

  function openQuery(params: Record<string, string>) {
    fixture.destroy();
    const query = new BehaviorSubject(convertToParamMap(params));
    Object.assign(TestBed.inject(ActivatedRoute), {
      queryParamMap: query,
      snapshot: { queryParamMap: query.value },
    });
    fixture = TestBed.createComponent(MovementExplorer);
    fixture.detectChanges();
    component = fixture.componentInstance;
    return query;
  }

  it.each(['Newton Heath,Manchester United', 'Manchester United,Newton Heath'])(
    'counts %s once and uses the name from each season',
    (teams) => {
      TestBed.inject(LeagueStore).hydrate({
        seasons: {
          1899: { tier2: [row('Newton Heath', 1)] },
          2025: { tier1: [row('Manchester United', 1)] },
        },
      });
      openQuery({ teams, start: '1899', end: '2025' });
      expect(component.selectedTeamIds()).toEqual([2]);
      expect(component.exportRows().map((point) => point['teamName'])).toEqual([
        'Newton Heath',
        'Manchester United',
      ]);
      const element: HTMLElement = fixture.nativeElement;
      expect(element.querySelector('app-season-readout p')?.textContent).toContain(
        'Manchester United'
      );
      const season: MatSelect = fixture.debugElement.query(
        By.directive(MatSelect)
      ).componentInstance;
      season.options.find((option) => option.viewValue === '1899')!.select();
      fixture.detectChanges();
      expect(element.querySelector('app-season-readout p')?.textContent).toContain('Newton Heath');
      component.clearSelectedTeams();
      component.addTeam(1);
      component.addQuickPickTeam(2);
      expect(component.selectedTeamIds()).toEqual([2]);
      expect(component.filteredTeamOptions()).toHaveLength(0);
    }
  );

  it('resolves archived name changes with one club ID', () => {
    TestBed.inject(LeagueStore).hydrate(
      {
        seasons: {
          1899: { tier2: [row('Small Heath', 1)] },
          2025: { tier1: [row('Birmingham City', 1)] },
        },
      },
      () => 'birmingham-city'
    );
    openQuery({ teams: 'Small Heath,Birmingham City', start: '1899', end: '2025' });
    expect(component.selectedTeamIds()).toEqual([2]);
    expect(component.teamSeries()[0].points).toHaveLength(2);
  });

  it('keeps unrelated namesakes separate and links their own archived histories', () => {
    TestBed.inject(LeagueStore).hydrate(
      {
        seasons: {
          1950: { tier3: [row('Gateshead', 4)] },
          1951: { tier3: [row('Gateshead', 1)] },
          2025: { tier5: [row('Gateshead', 2)] },
        },
      },
      (_, year) => (year < 1960 ? 'gateshead 1899' : 'gateshead')
    );
    openQuery({ teams: 'Gateshead,Gateshead (1950–1951)', start: '1950', end: '2025' });
    expect(
      component.teamSeries().map((series) => series.points.map((point) => point.season))
    ).toEqual([[2025], [1950, 1951]]);
    expect(component.exportRows().map((point) => point['clubId'])).toEqual([
      'gateshead',
      'gateshead 1899',
      'gateshead 1899',
    ]);
    expect(component.teamSeries().map((series) => series.teamName)).toEqual([
      'Gateshead',
      'Gateshead (1950–1951)',
    ]);
  });

  it('matches labelled compact keys to the lines even when selections are out of order', () => {
    component.isCompactViewport.set(true);
    component.setSelectedTeamIds([4, 2, 1, 3, 5]);
    fixture.detectChanges();
    const keys = fixture.nativeElement.querySelectorAll('.path-key');
    const options = component.chartOptions() as { series: { lineStyle: { type: number[] } }[] };
    expect(keys).toHaveLength(5);
    component.teamSeries().forEach((series, i) => {
      const line = keys[i].querySelector('line');
      expect(keys[i].textContent).toContain(series.teamName);
      expect(line.getAttribute('stroke')).toBe(series.color);
      expect(line.getAttribute('stroke-dasharray')).toBe(
        i ? options.series[i].lineStyle.type.join(' ') : null
      );
    });
  });

  it('exposes the active club group and closes the list on Escape with focus restored', () => {
    component.configCollapsed.set(false);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const toggle = element.querySelector<HTMLButtonElement>('.quick-pick-trigger')!;
    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const buttons = element.querySelectorAll<HTMLButtonElement>('.quick-pick-tab');
    const group = Array.from(buttons).find(
      (button) => button.getAttribute('aria-pressed') === 'false'
    )!;
    group.click();
    fixture.detectChanges();
    expect(group.getAttribute('aria-pressed')).toBe('true');
    group.focus();
    group.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(element.querySelector('.quick-pick-popover')).toBeNull();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(toggle);
  });

  it('shares explicit mode and season changes and restores history and safe defaults', () => {
    jest.useFakeTimers();
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const params = { teams: 'Arsenal,Chelsea', start: '2024', end: '2025' };
    const query = openQuery(params);
    component.setChartDetailMode('events');
    fixture.detectChanges();
    jest.advanceTimersByTime(160);
    const season: MatSelect = fixture.debugElement.query(By.directive(MatSelect)).componentInstance;
    season.options.find((option) => option.viewValue === '2024')!.select();
    fixture.detectChanges();
    jest.advanceTimersByTime(160);
    expect(navigate).toHaveBeenLastCalledWith(
      [],
      expect.objectContaining({
        queryParams: expect.objectContaining({ ...params, mode: 'events', season: '2024' }),
        info: expect.any(Symbol),
        replaceUrl: false,
      })
    );
    query.next(convertToParamMap(params));
    fixture.detectChanges();
    expect(component.chartDetailMode()).toBe('path');
    expect(season.triggerValue).toBe('2025');
    query.next(convertToParamMap({ ...params, mode: 'events', season: '2024' }));
    fixture.detectChanges();
    expect(component.chartDetailMode()).toBe('events');
    expect(season.triggerValue).toBe('2024');
    query.next(convertToParamMap({ ...params, mode: 'unknown', season: '9999' }));
    fixture.detectChanges();
    expect(component.chartDetailMode()).toBe('path');
    expect(season.triggerValue).toBe('2025');
  });

  it('keeps paths visible when the focused club falls outside the selected years', () => {
    TestBed.inject(LeagueStore).hydrate({
      seasons: {
        1910: { tier2: [row('Leeds City', 1)] },
        2025: { tier1: [row('Leeds United', 1)] },
      },
    });
    openQuery({ teams: 'Leeds City,Leeds United', start: '1910', end: '2025' });
    component.toggleFocusedTeam(1);
    expect(component.focusedTeamId()).toBe(1);
    component.onStartSeasonInput('2025');
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const focus = element.querySelector<HTMLButtonElement>('[aria-label="Focus Leeds City"]')!;
    expect(focus.disabled).toBe(true);
    expect(component.focusedTeamId()).toBeNull();
    component.toggleFocusedTeam(1);
    expect(component.focusedTeamId()).toBeNull();
    expect(element.textContent).toContain('Leeds City');
    element.querySelector<HTMLButtonElement>('.no-records button')!.click();
    fixture.detectChanges();
    expect(focus.disabled).toBe(false);
  });

  it('keeps keyboard focus on adjacent remove controls or the club search', () => {
    component.configCollapsed.set(false);
    component.setSelectedTeamIds([3, 2, 1]);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const search = element.querySelector<HTMLInputElement>('.search-field input');
    const remove = (name: string) =>
      element.querySelector<HTMLButtonElement>(`[aria-label="Remove ${name}"]`)!;
    remove('Arsenal').focus();
    remove('Arsenal').click();
    fixture.detectChanges();
    expect(document.activeElement).toBe(remove('Chelsea'));
    remove('Liverpool').click();
    fixture.detectChanges();
    expect(document.activeElement).toBe(remove('Chelsea'));
    remove('Chelsea').click();
    fixture.detectChanges();
    expect(document.activeElement).toBe(search);
    component.setSelectedTeamIds([1, 2]);
    fixture.detectChanges();
    const clear = element.querySelector<HTMLButtonElement>('.selected-block .clear-btn')!;
    clear.focus();
    clear.click();
    fixture.detectChanges();
    expect(document.activeElement).toBe(search);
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
