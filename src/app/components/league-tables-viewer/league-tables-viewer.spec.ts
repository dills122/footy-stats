import { readFileSync } from 'node:fs';
import { readArchiveTables } from '@app/utils/archive-tables';
import { OverlayContainer } from '@angular/cdk/overlay';
import { provideHttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  convertToParamMap,
  ActivatedRoute,
  ParamMap,
  provideRouter,
  Router,
} from '@angular/router';
import { DataIssueReportDialogService } from '@app/components/data-issue-report-dialog/data-issue-report-dialog.service';
import { LeagueStore } from '@app/store/league.store';
import { DataLoaderService, type DataLoadStatus } from '@app/store/services/hydrate-store-json';
import { BehaviorSubject } from 'rxjs';
import { LeagueTablesViewerComponent } from './league-tables-viewer';

describe('LeagueTablesViewer', () => {
  let component: LeagueTablesViewerComponent;
  let fixture: ComponentFixture<LeagueTablesViewerComponent>;
  let store: InstanceType<typeof LeagueStore>;
  let queryParamMap$: BehaviorSubject<ParamMap>;
  let loadStatus: ReturnType<typeof signal<DataLoadStatus>>;
  let loadData: jest.Mock;

  beforeEach(async () => {
    queryParamMap$ = new BehaviorSubject(convertToParamMap({}));
    loadStatus = signal<DataLoadStatus>('idle');
    loadData = jest.fn().mockResolvedValue(undefined);

    await TestBed.configureTestingModule({
      imports: [LeagueTablesViewerComponent],
      providers: [
        LeagueStore,
        provideHttpClient(),
        provideRouter([]),
        { provide: DataLoaderService, useValue: { loadStatus, loadData } },
        {
          provide: ActivatedRoute,
          useValue: {
            queryParamMap: queryParamMap$.asObservable(),
            snapshot: {
              queryParamMap: convertToParamMap({}),
            },
          },
        },
      ],
    }).compileComponents();

    store = TestBed.inject(LeagueStore);
    fixture = TestBed.createComponent(LeagueTablesViewerComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    jest.useRealTimers();
  });

  it('preserves every bundled table position and source field in the viewer and export', () => {
    const archive = readArchiveTables(JSON.parse(readFileSync('src/assets/seasons.json', 'utf8')));
    store.hydrateTables(archive);
    for (const [season, competitions] of archive) {
      for (const [tier, { rows }] of competitions) {
        if (!rows.length) continue;
        const expected = rows.slice().sort((a, b) => a.pos - b.pos);
        queryParamMap$.next(convertToParamMap({ season: String(season), tier }));
        const displayed = component.currentTable();
        const exported = component.exportRows();
        expect(displayed?.length).toBe(expected.length);
        expect(exported.length).toBe(expected.length);
        for (const [i, source] of expected.entries()) {
          const row = displayed![i];
          const download = exported[i];
          for (const [key, value] of Object.entries(source)) {
            const field = key === 'team' ? 'teamName' : key;
            const column = key === 'pos' ? 'position' : field;
            if (row[field as keyof typeof row] !== value || download[column] !== value) {
              throw new Error(
                `${season} ${tier} ${source.team} ${key} differs from the archived value ${value}`
              );
            }
          }
        }
      }
    }
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it.each([
    [
      '1981',
      'tier6-southern-midland',
      'Southern Football League Midland Division',
      'Southern Football League Southern Division',
    ],
    ['2025', 'tier6', 'National League North', 'National League South'],
  ])(
    'keeps the full division names in the %s competition control',
    async (season, tier, selected, other) => {
      store.hydrateTables(
        readArchiveTables(JSON.parse(readFileSync('src/assets/seasons.json', 'utf8')))
      );
      queryParamMap$.next(convertToParamMap({ season, tier }));
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      const element: HTMLElement = fixture.nativeElement;
      const competition = element.querySelectorAll('mat-select')[1];
      expect(competition.textContent?.trim()).toBe(selected);
      competition.querySelector<HTMLElement>('.mat-mdc-select-trigger')!.click();
      fixture.detectChanges();

      const overlay = TestBed.inject(OverlayContainer).getContainerElement();
      const options = Array.from(overlay.querySelectorAll('.app-competition-options mat-option'));
      expect(options.map((option) => option.textContent?.trim())).toEqual(
        expect.arrayContaining([selected, other])
      );
    }
  );

  it('renders a stable table result shell before archive data hydrates', () => {
    const element: HTMLElement = fixture.nativeElement;

    expect(element.querySelector('h1')?.textContent).toContain('League Tables');
    expect(element.querySelectorAll('.field-placeholder')).toHaveLength(2);
    expect(element.querySelector('.report-action-placeholder')).toBeTruthy();
    expect(element.querySelector('.table-result-shell')).toBeTruthy();
    expect(element.querySelector('.table-result-placeholder')).toBeTruthy();
    expect(element.querySelector('.table-result')).toBeNull();
  });

  it('reveals the selected table in the reserved shell after data hydrates', () => {
    jest.useFakeTimers();

    store.hydrate(tableArchiveFixture());
    fixture.detectChanges();

    const element: HTMLElement = fixture.nativeElement;

    expect(component.selectedYear()).toBe(2025);
    expect(component.selectedLeague()).toBe('tier1');
    expect(component.tableControlsReady()).toBe(true);
    expect(component.tableResultKey()).toBe('2025:tier1');
    expect(element.querySelector('.record-selection')?.textContent).toContain(
      '2025/26 Premier League'
    );
    expect(element.querySelector('.record-selection')?.textContent).toContain(
      'Latest archived season'
    );
    expect(element.querySelectorAll('.field-placeholder')).toHaveLength(0);
    expect(element.querySelector('.record-header-action button')?.textContent).toContain(
      'Table tools'
    );
    expect(element.querySelector('.table-result-placeholder')).toBeNull();
    expect(element.querySelector('.table-result')).toBeTruthy();
    expect(component.tableRevealActive()).toBe(false);

    jest.advanceTimersByTime(20);
    fixture.detectChanges();

    expect(component.tableRevealActive()).toBe(true);
    expect(element.querySelector('.table-result--revealed')).toBeTruthy();
  });

  it('shows both years in the season selector while retaining the start year as the key', async () => {
    store.hydrate(tableArchiveFixture());
    queryParamMap$.next(convertToParamMap({ season: '1992', tier: 'tier1' }));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('mat-select')?.textContent).toContain('1992/93');
    expect(component.selectedYear()).toBe(1992);
  });

  it('links Premier League tables to the matching era without mislabelling other competitions', () => {
    store.hydrate(tableArchiveFixture());
    const element: HTMLElement = fixture.nativeElement;
    const records = () => element.querySelector<HTMLAnchorElement>('.record-header-action a');
    queryParamMap$.next(convertToParamMap({ season: '1992', tier: 'tier1' }));
    fixture.detectChanges();
    expect(records()?.getAttribute('href')).toBe('/leagues/tier1?era=premier-league');
    queryParamMap$.next(convertToParamMap({ season: '1992', tier: 'tier2' }));
    fixture.detectChanges();
    expect(records()).toBeNull();
  });

  it('opens a report from Table tools with the selected season and competition', () => {
    queryParamMap$.next(convertToParamMap({ season: '2025', tier: 'tier2' }));
    store.hydrate(tableArchiveFixture());
    fixture.detectChanges();

    const element: HTMLElement = fixture.nativeElement;
    element.querySelector<HTMLButtonElement>('.record-header-action button')!.click();
    fixture.detectChanges();

    const overlay = TestBed.inject(OverlayContainer).getContainerElement();
    const actions = Array.from(overlay.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'));
    actions.find((action) => action.textContent?.includes('Report table issue'))!.click();

    const dialog = TestBed.inject(DataIssueReportDialogService);
    expect(dialog.openRequest()?.context).toMatchObject({
      season: 2025,
      competition: 'Championship',
    });
  });

  it('renders valid notable table presets and applies a selected preset', () => {
    store.hydrate(tableArchiveFixture());
    fixture.detectChanges();

    const element: HTMLElement = fixture.nativeElement;
    const presetLabels = Array.from(element.querySelectorAll('.preset-chip span')).map((item) =>
      item.textContent?.trim()
    );

    expect(presetLabels).toContain('Latest top flight');
    expect(presetLabels).toContain('Premier League launch');
    expect(component.tablePresets().some((preset) => preset.tier === 'seasonInfo')).toBe(false);

    const premierLeagueLaunch = component
      .tablePresets()
      .find((preset) => preset.id === 'premier-league-launch');

    expect(premierLeagueLaunch).toBeTruthy();

    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    component.applyPreset(premierLeagueLaunch!);
    expect(navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({
        queryParams: { season: 1992, tier: 'tier1' },
        queryParamsHandling: 'merge',
      })
    );

    queryParamMap$.next(convertToParamMap({ season: '1992', tier: 'tier1' }));
    fixture.detectChanges();

    expect(component.selectedYear()).toBe(1992);
    expect(component.selectedLeague()).toBe('tier1');
    expect(component.activePresetId()).toBe('premier-league-launch');
  });

  it('selects a linked season table from route query params', () => {
    queryParamMap$.next(convertToParamMap({ season: '1992', tier: 'tier2' }));
    store.hydrate(tableArchiveFixture());
    fixture.detectChanges();

    expect(component.selectedYear()).toBe(1992);
    expect(component.selectedLeague()).toBe('tier2');
  });

  it('retains an available competition when changing seasons and restores earlier URL state', () => {
    store.hydrate(tableArchiveFixture());
    queryParamMap$.next(convertToParamMap({ season: '2025', tier: 'tier2' }));
    fixture.detectChanges();
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    component.onYearChange(1992);
    expect(navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({
        queryParams: { season: 1992, tier: 'tier2' },
      })
    );

    queryParamMap$.next(convertToParamMap({ season: '1992', tier: 'tier2' }));
    fixture.detectChanges();
    expect(component.selectedYear()).toBe(1992);

    queryParamMap$.next(convertToParamMap({}));
    fixture.detectChanges();
    expect(component.selectedYear()).toBe(2025);
    expect(component.selectedLeague()).toBe('tier1');
  });

  it('offers the selected year and the next available season for a missing competition', () => {
    store.hydrate(tableArchiveFixture());
    queryParamMap$.next(convertToParamMap({ season: '1992', tier: 'tier7' }));
    fixture.detectChanges();
    expect(component.selectedYear()).toBe(1992);
    expect(component.selectedLeague()).toBeUndefined();
    expect(component.currentTable()).toBeNull();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('.record-selection')?.textContent).toContain('1992 · tier7');
    expect(element.querySelector('app-data-export-menu')).toBeNull();
    expect(element.querySelector('.table-result-placeholder')).toBeNull();
    expect(
      Array.from(element.querySelectorAll('.unavailable-table a'), (a) => a.getAttribute('href'))
    ).toEqual(['/tables?season=1992&tier=tier1', '/tables?season=2025&tier=tier7']);
  });

  it.each([
    [1916, 'First World War', 1914, 1919],
    [1942, 'Second World War', 1938, 1946],
  ] as const)(
    'explains the suspension in %i and links to the seasons on either side',
    (year, reason, before, after) => {
      queryParamMap$.next(convertToParamMap({ season: String(year), tier: 'tier1' }));
      store.hydrate({
        seasons: {
          1888: { tier1: [tableRow('Preston')] },
          [before]: { tier1: [tableRow('Arsenal')] },
          [after]: { tier1: [tableRow('Arsenal')] },
          2025: { tier1: [tableRow('Arsenal')] },
        },
      });
      loadStatus.set('loaded');
      fixture.detectChanges();
      const element: HTMLElement = fixture.nativeElement;
      expect(element.querySelector('.record-selection')?.textContent).toContain(String(year));
      expect(element.querySelector('.unavailable-table')?.textContent).toContain(reason);
      expect(element.querySelector('app-league-table')).toBeNull();
      expect(
        Array.from(element.querySelectorAll('.unavailable-table a'), (a) => a.getAttribute('href'))
      ).toEqual([`/tables?season=${before}&tier=tier1`, `/tables?season=${after}&tier=tier1`]);
      queryParamMap$.next(convertToParamMap({ season: String(after), tier: 'tier1' }));
      fixture.detectChanges();
      expect(element.querySelector('.unavailable-table')).toBeNull();
      expect(component.tableResultKey()).toBe(`${after}:tier1`);
    }
  );

  it('uses the archived competition name for the displayed table, export and report', () => {
    queryParamMap$.next(convertToParamMap({ season: '1888', tier: 'tier1' }));
    store.hydrate({
      seasons: {
        1888: {
          tier1: {
            table: [tableRow('Preston North End')],
            metadata: { title: 'The Football League' },
          },
        },
        2025: { tier1: [tableRow('Arsenal')] },
      },
    });
    fixture.detectChanges();

    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('.record-selection')?.textContent).toContain(
      '1888/89 The Football League'
    );
    expect(element.querySelector('.record-selection')?.textContent).not.toContain(
      'Latest archived season'
    );
    expect(component.exportSummary()).toMatchObject({ competition: 'The Football League' });
    expect(component.exportRows()[0]).toMatchObject({ competition: 'The Football League' });
    expect(component.dataIssueContext()).toMatchObject({ competition: 'The Football League' });
  });

  it('preserves archived places, ties and gaps in the table, summary and export', () => {
    const rows = [
      { ...tableRow('Crewe Alexandra', 2), played: 37, points: 69, goalDifference: 24 },
      { ...tableRow('Swindon Town'), played: 36, points: 69, goalDifference: 23 },
      { ...tableRow('Level FC', 2), points: 71, goalDifference: 0 },
      { ...tableRow('Other Town', 5), points: 68, goalDifference: -2 },
    ];
    store.hydrate({ seasons: { 2019: { tier4: rows } } });
    fixture.detectChanges();

    const element: HTMLElement = fixture.nativeElement;
    const displayed = element.querySelectorAll('.app-data-row');
    const expected = [
      [1, 'Swindon Town'],
      [2, 'Crewe Alexandra'],
      [2, 'Level FC'],
      [5, 'Other Town'],
    ];
    expect(
      Array.from(displayed, (row) => [
        Number(row.querySelector('.rank')?.textContent),
        row.querySelector('.team-col')?.textContent?.trim(),
      ])
    ).toEqual(expected);
    expect(element.querySelector('.facts dd')?.textContent?.trim()).toBe('Swindon Town');
    expect(component.exportRows().map((row) => [row['position'], row['teamName']])).toEqual(
      expected
    );
    expect(store.getFullTable(2019, 'tier4').map((row) => row.pos)).toEqual([2, 1, 2, 5]);
  });

  it('keeps rank styling neutral when a club outside the top four wins promotion', () => {
    const rows = [
      tableRow('Cheltenham Town', 4),
      { ...tableRow('Northampton Town', 7), wasPromoted: true },
    ];
    store.hydrate({ seasons: { 2019: { tier4: rows } } });
    fixture.detectChanges();

    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('.row-top, .rank-top')).toBeNull();
    expect(
      Array.from(element.querySelectorAll('.rank'), (rank) => rank.textContent?.trim())
    ).toEqual(['4', '7']);
    expect(element.querySelector('.fact--movement dt')?.textContent).toContain('Promoted');
    expect(element.querySelector('.fact--movement .chip')?.textContent?.trim()).toBe(
      'Northampton Town'
    );
  });

  it('distinguishes absent and zero goal differences and exports archived outcomes', () => {
    const rows = [
      {
        ...tableRow('Town'),
        goalDifference: null,
        outcomeStatus: 're-elected',
        wasReElected: true,
      },
      { ...tableRow('City', 2), goalDifference: 0, isExpansionTeam: true },
    ];
    store.hydrate({ seasons: { 1926: { tier2: rows } } });
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    expect(
      Array.from(element.querySelectorAll('td.mat-column-goalDifference'), (cell) =>
        cell.textContent?.trim()
      )
    ).toEqual(['—', '0']);
    expect(component.exportRows()).toMatchObject([
      { goalDifference: null, outcomeStatus: 're-elected', wasReElected: true },
      { goalDifference: 0, isExpansionTeam: true },
    ]);
  });

  it('replaces loading placeholders with a retry action after a failed download', () => {
    loadStatus.set('error');
    fixture.detectChanges();

    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('[role="alert"]')?.textContent).toContain('could not load');
    expect(element.querySelector('.table-result-placeholder')).toBeNull();
    element.querySelector<HTMLButtonElement>('app-archive-load-state button')?.click();
    expect(loadData).toHaveBeenCalledTimes(1);
  });

  it('shows a targeted data note for selected regional Third Division tables', () => {
    queryParamMap$.next(convertToParamMap({ season: '1921', tier: 'tier4' }));
    store.hydrate(tableArchiveFixture());
    fixture.detectChanges();

    expect(component.tableDataNotices().map((notice) => notice.id)).toEqual([
      'third-division-regional',
    ]);
    expect(fixture.nativeElement.textContent).toContain('Regional Third Division data');
    expect(fixture.nativeElement.textContent).toContain('both represent pyramid level 3');
  });

  it('shows a targeted data note for selected parallel National League tables', () => {
    queryParamMap$.next(convertToParamMap({ season: '2025', tier: 'tier7' }));
    store.hydrate(tableArchiveFixture());
    fixture.detectChanges();

    expect(component.tableDataNotices().map((notice) => notice.id)).toEqual([
      'national-league-regional',
    ]);
    expect(fixture.nativeElement.textContent).toContain('Parallel level 6 divisions');
    expect(fixture.nativeElement.textContent).toContain('North and South play at the same level');
  });

  it('collapses and expands the preset strip from the control row', () => {
    store.hydrate(tableArchiveFixture());
    fixture.detectChanges();

    const element: HTMLElement = fixture.nativeElement;
    const toggle = Array.from(element.querySelectorAll<HTMLButtonElement>('.control-action')).find(
      (button) => button.textContent?.includes('Hide presets')
    );

    expect(toggle).toBeTruthy();
    expect(component.quickFiltersCollapsed()).toBe(false);
    expect(element.querySelector('#table-presets')?.hasAttribute('hidden')).toBe(false);

    toggle?.click();
    fixture.detectChanges();

    expect(component.quickFiltersCollapsed()).toBe(true);
    expect(element.querySelector('#table-presets')?.hasAttribute('hidden')).toBe(true);
    expect(toggle?.getAttribute('aria-expanded')).toBe('false');
  });

  it('scrolls focus to the table result shell from the control row', () => {
    const target = document.createElement('section');
    const scrollIntoView = jest.fn();
    const focus = jest.fn();
    target.scrollIntoView = scrollIntoView;
    target.focus = focus;

    component.scrollToTableContent(target);

    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });
});

function tableArchiveFixture() {
  return {
    seasons: {
      1921: {
        tier3: [tableRow('Third Division North FC')],
        tier4: [tableRow('Third Division South FC')],
      },
      1992: {
        seasonInfo: { table: [tableRow('Ignored Info Row')] },
        tier1: [tableRow('Arsenal'), tableRow('Aston Villa', 2)],
        tier2: [tableRow('Newcastle United')],
      },
      2025: {
        seasonInfo: { table: [tableRow('Ignored Current Info Row')] },
        tier1: [tableRow('Alpha FC'), tableRow('Bravo Town', 2)],
        tier2: [tableRow('Charlie City')],
        tier6: [tableRow('National North FC')],
        tier7: [tableRow('National South FC')],
      },
    },
  };
}

function tableRow(team: string, pos = 1) {
  return {
    team,
    pos,
    played: 38,
    won: 24,
    drawn: 8,
    lost: 6,
    goalsFor: 70 - pos,
    goalsAgainst: 35,
    goalDifference: 35 - pos,
    goalAverage: null,
    points: 80 - pos,
    notes: null,
    wasRelegated: false,
    wasPromoted: false,
    isExpansionTeam: false,
    wasReElected: false,
    wasReprieved: false,
  };
}
