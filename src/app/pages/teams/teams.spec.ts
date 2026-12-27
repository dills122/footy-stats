import { signal, type WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  ParamMap,
  Router,
  provideRouter,
} from '@angular/router';
import { ClubMetadataStore } from '@app/store/club-metadata.store';
import { LeagueStore } from '@app/store/league.store';
import { DataLoaderService, type DataLoadStatus } from '@app/store/services/hydrate-store-json';
import { BehaviorSubject } from 'rxjs';

import { Teams } from './teams';

describe('Teams', () => {
  let component: Teams;
  let fixture: ComponentFixture<Teams>;
  let router: Router;
  let loadStatus: WritableSignal<DataLoadStatus>;
  let showLoadingState: WritableSignal<boolean>;
  let loadDataSpy: jest.Mock;
  let params: BehaviorSubject<ParamMap>;

  beforeEach(async () => {
    loadStatus = signal<DataLoadStatus>('idle');
    showLoadingState = signal(false);
    loadDataSpy = jest.fn().mockResolvedValue(undefined);
    params = new BehaviorSubject(convertToParamMap({ letter: 'm', filter: 'historical' }));

    await TestBed.configureTestingModule({
      imports: [Teams],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            queryParamMap: params,
            snapshot: { queryParamMap: params.value },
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
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    fixture = TestBed.createComponent(Teams);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('reads the selected letter from the route query params', () => {
    expect(component.selectedLetter()).toBe('M');
  });

  it('reads the selected filter from the route query params', () => {
    expect(component.selectedFilter()).toBe('historical');
  });

  it('writes the selected letter to the route query params', () => {
    const navigateSpy = jest.spyOn(router, 'navigate').mockResolvedValue(true);

    component.onLetterSelected('C');

    expect(navigateSpy).toHaveBeenCalledWith([], {
      relativeTo: TestBed.inject(ActivatedRoute),
      queryParams: { letter: 'C' },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  });

  it('writes the selected filter to the route query params', () => {
    const navigateSpy = jest.spyOn(router, 'navigate').mockResolvedValue(true);

    component.onFilterSelected('active');

    expect(navigateSpy).toHaveBeenCalledWith([], {
      relativeTo: TestBed.inject(ActivatedRoute),
      queryParams: { filter: 'active' },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  });

  it('clears the filter query param when all teams are selected', () => {
    const navigateSpy = jest.spyOn(router, 'navigate').mockResolvedValue(true);

    component.onFilterSelected('all');

    expect(navigateSpy).toHaveBeenCalledWith([], {
      relativeTo: TestBed.inject(ActivatedRoute),
      queryParams: { filter: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  });

  it('writes search input to the query string without pushing a history entry per keystroke', () => {
    const navigateSpy = jest.spyOn(router, 'navigate').mockResolvedValue(true);
    component.onSearchChanged('Manchester');

    expect(navigateSpy).toHaveBeenCalledWith([], {
      relativeTo: TestBed.inject(ActivatedRoute),
      queryParams: { q: 'Manchester' },
      queryParamsHandling: 'merge',
      replaceUrl: true,
      info: { scrollPosition: [0, 0] },
    });
  });

  it.each([
    ['QPR', 'Queens Park Rangers'],
    ['MK Dons', 'Milton Keynes Dons'],
    ['Man Utd', 'Manchester United'],
    ['Man U', 'Manchester United'],
    ['Foxes', 'Leicester City'],
    ['The Foxes', 'Leicester City'],
    ['man city', 'Manchester City'],
    ['Spurs', 'Tottenham Hotspur'],
    ['Wolves', 'Wolverhampton Wanderers'],
    ['gUnNeRs', 'Arsenal'],
  ])('finds %s by nickname without changing the displayed name', (q, expected) => {
    TestBed.inject(LeagueStore).hydrate({
      seasons: {
        2025: {
          tier1: [
            { team: 'Queens Park Rangers' },
            { team: 'Milton Keynes Dons' },
            { team: 'Manchester United' },
            { team: 'Leicester City' },
            { team: 'Manchester City' },
            { team: 'Tottenham Hotspur' },
            { team: 'Wolverhampton Wanderers' },
            { team: 'Arsenal' },
          ],
        },
      },
    });
    params.next(convertToParamMap({ q }));
    expect(component.matchingTeams().map((team) => team.name)).toEqual([expected]);
  });

  it('keeps shared nicknames and broad searches open to a choice of clubs', () => {
    TestBed.inject(LeagueStore).hydrate({
      seasons: {
        2025: {
          tier1: [
            { team: 'Notts County' },
            { team: 'Newcastle United' },
            { team: 'Manchester United' },
          ],
        },
      },
    });
    params.next(convertToParamMap({ q: 'The Magpies' }));
    expect(component.matchingTeams().map((team) => team.name)).toEqual([
      'Newcastle United',
      'Notts County',
    ]);
    params.next(convertToParamMap({ q: 'United' }));
    expect(component.matchingTeams().map((team) => team.name)).toEqual([
      'Manchester United',
      'Newcastle United',
    ]);
  });

  it('offers a close nickname suggestion only if the club passes the current filters', () => {
    TestBed.inject(LeagueStore).hydrate({
      seasons: { 2025: { tier1: [{ team: 'Leicester City' }] } },
    });
    params.next(convertToParamMap({ q: 'Foxs', letter: 'M' }));
    expect(component.searchSuggestions()).toEqual([]);
    params.next(convertToParamMap({ q: 'Foxs' }));
    fixture.detectChanges();
    expect(component.exportRows()).toEqual([]);
    const navigate = jest.spyOn(router, 'navigate').mockResolvedValue(true);
    const suggestion = fixture.nativeElement.querySelector('.search-suggestions button');
    expect(suggestion.textContent.trim()).toBe('Leicester City');
    suggestion.click();
    expect(navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({
        queryParams: { q: 'Leicester City' },
      })
    );
  });

  it('groups names by club, separates reused names, and honors status even outside the latest season', () => {
    const metadata = TestBed.inject(ClubMetadataStore);
    const record = (
      canonicalName: string,
      current: string,
      aliases: string[],
      seasonsSeen: number[]
    ) => ({
      canonicalName,
      status: {
        current,
        trackedFromSeason: null,
        trackedToSeason: null,
        hasUnexplainedGaps: false,
      },
      derived: {
        aliases,
        observedNames: [],
        observedNamePeriods: [],
        source: 'test',
        tiersSeen: [],
        tierSeasons: [],
        seasonsSeen,
        totalSeasonsSeen: seasonsSeen.length,
        firstSeenSeason: seasonsSeen[0],
        lastSeenSeason: seasonsSeen.at(-1)!,
      },
    });
    metadata.hydrate({
      metadata: { schemaVersion: 1, generator: 'test', generatedAt: '', gitSha: '' },
      clubs: {
        a: record('AFC Example', 'active', ['Old Name', 'Example'], [1900, 1910]),
        b: record('Example', 'merged', ['Example'], [2025]),
      },
    });
    TestBed.inject(LeagueStore).hydrate(
      {
        seasons: {
          1900: { tier1: [{ team: 'Old Name' }] },
          1910: { tier2: [{ team: 'Example' }] },
          2025: { tier3: [{ team: 'Example' }] },
        },
      },
      (_, year) => (year === 2025 ? 'b' : 'a')
    );
    params.next(convertToParamMap({ q: 'Old Name' }));
    expect(component.exportRows()).toMatchObject([
      { name: 'AFC Example', status: 'active', totalSeasonsSeen: 2, primaryClubId: 'a' },
    ]);
    params.next(convertToParamMap({ q: 'Example', filter: 'historical' }));
    expect(component.exportRows()).toMatchObject([
      { name: 'Example', primaryClubId: 'b', status: 'merged' },
    ]);
    expect(component.teams()).toHaveLength(2);
  });

  it('keeps all choices for a shared name in a Home search', () => {
    TestBed.inject(LeagueStore).hydrate({
      seasons: {
        2025: { tier1: [{ team: 'Burton Albion' }, { team: 'West Bromwich Albion' }] },
      },
    });
    params.next(convertToParamMap({ q: 'Albion' }));
    expect(component.matchingTeams().map((team) => team.name)).toEqual([
      'Burton Albion',
      'West Bromwich Albion',
    ]);
  });

  it('combines a linked name search with category and letter filters for display and export', () => {
    TestBed.inject(LeagueStore).hydrate({
      seasons: {
        1900: { tier1: [{ team: 'Manchester City' }, { team: 'Maidenhead United' }] },
        2025: { tier1: [{ team: 'Manchester United' }] },
      },
    });
    params.next(convertToParamMap({ q: 'mAnChEsTeR', letter: 'M', filter: 'historical' }));
    fixture.detectChanges();

    expect(component.matchingTeams().map(({ name }) => name)).toEqual([
      'Manchester City',
      'Manchester United',
    ]);
    expect(component.exportRows().map((row) => row['name'])).toEqual(['Manchester City']);
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector<HTMLInputElement>('input[type=search]')?.value).toBe('mAnChEsTeR');
    expect(element.querySelector('.team-name')?.textContent?.trim()).toBe('Manchester City');
  });

  it('clears search, letter, and filter query params together', () => {
    const navigateSpy = jest.spyOn(router, 'navigate').mockResolvedValue(true);

    component.onFiltersCleared();

    expect(navigateSpy).toHaveBeenCalledWith([], {
      relativeTo: TestBed.inject(ActivatedRoute),
      queryParams: { q: null, letter: null, filter: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  });

  it('does not show a loading banner until the loader discloses slow loading', () => {
    const element: HTMLElement = fixture.nativeElement;

    expect(element.querySelector('.loading')).toBeNull();

    loadStatus.set('loading');
    showLoadingState.set(true);
    fixture.detectChanges();

    expect(element.querySelector('[role="status"]')?.textContent).toContain('Loading teams...');
  });

  it('shows a retryable error state when the club directory fails to load', () => {
    loadStatus.set('error');
    fixture.detectChanges();

    const element: HTMLElement = fixture.nativeElement;

    expect(element.querySelector('[role="alert"]')?.textContent).toContain(
      'Club directory could not load.'
    );

    element.querySelector<HTMLButtonElement>('button')?.click();

    expect(loadDataSpy).toHaveBeenCalledTimes(1);
  });
});
