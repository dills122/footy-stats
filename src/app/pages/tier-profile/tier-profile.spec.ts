import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { convertToParamMap, ActivatedRoute, ParamMap, provideRouter } from '@angular/router';
import { LeagueStore } from '@app/store/league.store';
import { DataLoaderService } from '@app/store/services/hydrate-store-json';
import { BehaviorSubject } from 'rxjs';
import { TierProfile } from './tier-profile';

describe('TierProfile', () => {
  let fixture: ComponentFixture<TierProfile>;
  let component: TierProfile;
  let store: InstanceType<typeof LeagueStore>;
  let paramMap$: BehaviorSubject<ParamMap>;
  let queryParamMap$: BehaviorSubject<ParamMap>;

  beforeEach(async () => {
    paramMap$ = new BehaviorSubject(convertToParamMap({ tier: 'tier1' }));
    queryParamMap$ = new BehaviorSubject(convertToParamMap({}));

    await TestBed.configureTestingModule({
      imports: [TierProfile],
      providers: [
        LeagueStore,
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: paramMap$.asObservable(),
            queryParamMap: queryParamMap$.asObservable(),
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
    store.hydrate(tierProfileFixture(), (teamName: string) => `${teamName.toLowerCase()} id`);
    fixture = TestBed.createComponent(TierProfile);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('renders tier movement and close season context', () => {
    const element: HTMLElement = fixture.nativeElement;

    expect(component.tierLabel()).toBe('Top flight');
    expect(element.querySelector('h1')?.textContent).toContain('Top flight');
    expect(element.textContent).toContain('Most promoted into Top flight');
    expect(element.textContent).toContain('Most relegated from Top flight');
    expect(element.textContent).toContain('Close Seasons');
    expect(element.textContent).toContain('Era View');
    expect(element.textContent).toContain('Dominance');
    expect(element.textContent).toContain('First-place finishes');
    expect(element.textContent).toContain('Top-three finishes');
    expect(element.textContent).toContain('2 first places');
    expect(element.textContent).toContain('2 seasons (2020-2021)');
    expect(element.textContent).not.toContain('Regional Third Division data');
  });

  it('shows the matches behind each tied mark and retains them when filtering by era', () => {
    store.hydrate({
      seasons: {
        1888: {
          tier1: [{ ...row('Preston North End', 1, 40, 74, 15, false, false), played: 22 }],
        },
        2004: { tier1: [row('Chelsea', 1, 95, 72, 15, false, false)] },
      },
    });
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const fewestConceded = () =>
      Array.from(element.querySelectorAll('.mark-row'))
        .filter((mark) => mark.querySelector('.mark-label')?.textContent === 'Fewest goals against')
        .map((mark) => [
          mark.querySelector('.mark-value')?.textContent,
          mark.querySelector('.mark-season')?.textContent?.trim(),
          mark.querySelector('.mark-table-link')?.getAttribute('href'),
        ]);
    expect(fewestConceded()).toEqual([
      ['15', '1888 · 22 matches', '/tables?season=1888&tier=tier1'],
      ['15', '2004 · 38 matches', '/tables?season=2004&tier=tier1'],
    ]);
    queryParamMap$.next(convertToParamMap({ era: 'goal-average' }));
    fixture.detectChanges();
    expect(fewestConceded()).toEqual([
      ['15', '1888 · 22 matches', '/tables?season=1888&tier=tier1'],
    ]);
  });

  it('shows joint leaders together before the next lower total and ranks ties equally in exports', () => {
    const winner = (name: string) => [row(name, 1, 60, 70, 30, false, false)];
    store.hydrate(
      {
        seasons: {
          2019: { tier1: winner('Liverpool') },
          2020: { tier1: winner('Manchester United') },
          2021: { tier1: winner('Arsenal') },
          2022: { tier1: winner('Liverpool') },
          2023: { tier1: winner('Manchester United') },
        },
      },
      (name: string) => name.toLowerCase()
    );
    fixture.detectChanges();

    const element: HTMLElement = fixture.nativeElement;
    const cards = element.querySelectorAll('.dominance-card');
    for (const card of [cards[0], cards[1]]) {
      expect(Array.from(card.querySelectorAll('a'), (a) => a.textContent)).toEqual([
        'Liverpool',
        'Manchester United',
      ]);
      expect(card.querySelector('small')?.textContent).toBe('Next: Arsenal');
    }
    expect(cards[0].querySelector('strong')?.textContent).toContain('2 first places');
    expect(
      component
        .exportRows()
        .filter((row) => row['section'] === 'First-place finishes')
        .map((row) => row['rank'])
    ).toEqual([1, 1, 3]);
  });

  it('shows a sole leader naturally and omits Next when all leaders tie', () => {
    const element: HTMLElement = fixture.nativeElement;
    const cards = element.querySelectorAll('.dominance-card');
    expect(cards[0].querySelector('small')?.textContent).toBe('Next: Bravo Town');
    expect(cards[2].textContent).toContain('Alpha FC');
    expect(cards[2].textContent).toContain('Bravo Town');
    queryParamMap$.next(convertToParamMap({ era: 'goal-average' }));
    fixture.detectChanges();
    expect(element.querySelectorAll('.dominance-card')[3].querySelector('small')).toBeNull();
  });

  it('lists every club counted in Most Seasons and preserves joint race rankings in exports', () => {
    const table = Array.from({ length: 8 }, (_, i) =>
      row('Club ' + i, i + 1, 70 - i, 60, 40, false, false)
    );
    store.hydrate({ seasons: { 2020: { tier1: table }, 2021: { tier1: table.slice(0, 2) } } });
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const card = Array.from(element.querySelectorAll('h2'))
      .find((h) => h.textContent === 'Most Seasons')!
      .closest('section')!;
    expect(card.querySelector('.panel-head span')?.textContent).toContain('8 clubs');
    expect(card.querySelectorAll('.leader-list > div')).toHaveLength(8);
    expect(
      component
        .exportRows()
        .filter((r) => r['section'] === 'First vs second')
        .map((r) => r['rank'])
    ).toEqual([1, 1]);
  });

  it('links close races to the selected table archive season', () => {
    const element: HTMLElement = fixture.nativeElement;
    const links = Array.from(element.querySelectorAll<HTMLAnchorElement>('a'));
    const tableLink = links.find((link) => link.textContent?.includes('2020'));

    expect(tableLink?.getAttribute('href')).toContain('/tables?season=2020&tier=tier1');
  });

  it('links the action row to the latest table in the selected view', () => {
    const element: HTMLElement = fixture.nativeElement;
    const links = Array.from(element.querySelectorAll<HTMLAnchorElement>('a'));
    const latestTableLink = links.find((link) => link.textContent?.includes('View latest table'));

    expect(latestTableLink?.getAttribute('href')).toContain('/tables?season=2021&tier=tier1');
  });

  it('links to the deep stats route for the selected tier', () => {
    const element: HTMLElement = fixture.nativeElement;
    const links = Array.from(element.querySelectorAll<HTMLAnchorElement>('a'));
    const deepStatsLink = links.find((link) => link.textContent?.includes('Deep stats'));

    expect(deepStatsLink?.getAttribute('href')).toBe('/leagues/tier1/deep-stats');
  });

  it.each([
    ['tier6', 'tier7', 'View South'],
    ['tier7', 'tier6', 'View North'],
  ])('links %s to its regional peer and the fifth tier', (tier, peer, label) => {
    paramMap$.next(convertToParamMap({ tier }));
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const nav = element.querySelector('.profile-action-links')!;
    expect(nav.querySelector('a[href="/leagues/tier5"]')?.textContent).toContain('View fifth tier');
    expect(nav.querySelector(`a[href="/leagues/${peer}"]`)?.textContent).toContain(label);
    expect(nav.textContent).not.toMatch(/Tier (above|below)/);
  });

  it('links both regional feeders and counts their promotions together', () => {
    paramMap$.next(convertToParamMap({ tier: 'tier5' }));
    fixture.detectChanges();
    const nav: HTMLElement = fixture.nativeElement.querySelector('.profile-action-links');
    expect(nav.querySelector('a[href="/leagues/tier6"]')?.textContent).toContain('North');
    expect(nav.querySelector('a[href="/leagues/tier7"]')?.textContent).toContain('South');
    expect(component.profile()?.promotionInCount).toBe(2);
  });

  it('names a historical division without linking South as the lower level', () => {
    const division = (divisionKey: string, title: string) => ({
      metadata: { divisionKey, title },
      table: [row(title, 1, 80, 70, 40, false, true)],
    });
    store.hydrate({
      seasons: {
        1979: { tier6: { divisions: [division('northern-premier', 'Northern Premier League')] } },
        2025: { tier7: [row('South FC', 1, 60, 50, 40, false, true)] },
      },
    });
    paramMap$.next(convertToParamMap({ tier: 'tier6-northern-premier' }));
    fixture.detectChanges();
    expect(component.tierLabel()).toBe('Northern Premier League');
    expect(component.lowerTierId()).toBeNull();
    expect(component.profile()?.sourceTiers).toEqual([]);
  });

  it('collapses secondary close season sections by default', () => {
    const element: HTMLElement = fixture.nativeElement;
    const survivalToggle = Array.from(element.querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => button.textContent?.includes('Place above the first relegated club')
    );
    const survivalList = element.querySelector<HTMLElement>('#survival-race-list');

    expect(component.isRaceSectionExpanded('title')).toBe(true);
    expect(component.isRaceSectionExpanded('survival')).toBe(false);
    expect(survivalToggle?.getAttribute('aria-expanded')).toBe('false');
    expect(survivalList?.hidden).toBe(true);

    survivalToggle?.click();
    fixture.detectChanges();

    expect(component.isRaceSectionExpanded('survival')).toBe(true);
    expect(survivalToggle?.getAttribute('aria-expanded')).toBe('true');
    expect(survivalList?.hidden).toBe(false);
  });

  it('filters profile data by the selected era query param', () => {
    queryParamMap$.next(convertToParamMap({ era: 'goal-average' }));
    fixture.detectChanges();

    expect(component.profile()?.seasons).toEqual([1975]);
    expect(fixture.nativeElement.textContent).toContain('Showing 1975');
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('h1')?.textContent).toContain('First Division');
    const link = element.querySelector('a[href^="/leagues/tier1/deep-stats"]')!;
    expect(link.getAttribute('href')).toBe('/leagues/tier1/deep-stats?returnEra=goal-average');
    expect(link.textContent).toContain('All-time deep stats (1975–2021)');
    jest
      .spyOn(store, 'getCompetitionName')
      .mockImplementation((season) => (season === 2021 ? 'Premier League' : 'FA Premier League'));
    queryParamMap$.next(convertToParamMap({ era: 'premier-league' }));
    fixture.detectChanges();
    expect(element.querySelector('h1')?.textContent).toContain('Premier League');
    expect(link.getAttribute('href')).toBe('/leagues/tier1/deep-stats?returnEra=premier-league');
    expect(link.textContent).toContain('All-time deep stats (1975–2021)');
  });

  it('shows a targeted data note for regional Third Division seasons', () => {
    paramMap$.next(convertToParamMap({ tier: 'tier3' }));
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent;
    expect(text).toContain('Regional Third Division data');
    expect(text).toContain('Both divisions count towards third-tier records');
    expect(text).toContain('Affected seasons: 1921');
    expect(component.tierLabel()).toBe('Third tier');
    expect(component.latestTableQueryParams()).toEqual({ season: 1921, tier: 'tier4' });
    expect(fixture.nativeElement.querySelector('.race-season-link')?.getAttribute('href')).toBe(
      '/tables?season=1921&tier=tier4'
    );
    expect(fixture.nativeElement.querySelector('.mark-table-link')?.getAttribute('href')).toBe(
      '/tables?season=1921&tier=tier4'
    );
    paramMap$.next(convertToParamMap({ tier: 'tier4' }));
    fixture.detectChanges();
    expect(component.profile()).toBeNull();
  });
});

function tierProfileFixture() {
  return {
    seasons: {
      1975: {
        tier1: [
          row('Alpha FC', 1, 50, 60, 30, false, false),
          row('Bravo Town', 2, 49, 70, 40, false, false),
        ],
      },
      1921: {
        tier4: [
          row('Charlie City', 1, 40, 60, 30, false, false),
          row('Delta United', 2, 39, 58, 31, false, false),
        ],
      },
      2020: {
        tier1: [
          row('Alpha FC', 1, 82, 80, 30, false, false),
          row('Bravo Town', 2, 81, 76, 35, false, false),
          row('Delta United', 3, 39, 42, 55, false, false),
          row('Echo Rovers', 4, 38, 36, 60, true, false),
        ],
        tier2: [
          row('Charlie City', 1, 84, 74, 35, false, true),
          row('Delta United', 2, 83, 68, 40, false, true),
          row('Echo Rovers', 3, 82, 64, 42, false, false),
        ],
      },
      2021: {
        tier5: [row('National FC', 1, 84, 74, 35, false, false)],
        tier6: [row('North FC', 1, 81, 76, 35, false, true)],
        tier7: [row('South FC', 1, 81, 76, 35, false, true)],
        tier1: [
          row('Bravo Town', 1, 90, 88, 25, false, false),
          row('Alpha FC', 2, 83, 70, 30, false, false),
          row('Charlie City', 3, 44, 52, 49, false, false),
        ],
        tier2: [row('Charlie City', 1, 86, 79, 30, false, true)],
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
