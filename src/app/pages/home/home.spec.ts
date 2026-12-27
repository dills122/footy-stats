import { signal, type WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideRouter, Router } from '@angular/router';
import { LeagueStore } from '@app/store/league.store';
import { DataLoaderService, type DataLoadStatus } from '@app/store/services/hydrate-store-json';
import { Home } from './home';

describe('Home', () => {
  let component: Home;
  let fixture: ComponentFixture<Home>;
  let store: InstanceType<typeof LeagueStore>;
  let loadStatus: WritableSignal<DataLoadStatus>;
  let showLoadingState: WritableSignal<boolean>;
  let loadDataSpy: jest.Mock;

  beforeEach(async () => {
    loadStatus = signal<DataLoadStatus>('idle');
    showLoadingState = signal(false);
    loadDataSpy = jest.fn().mockResolvedValue(undefined);

    await TestBed.configureTestingModule({
      imports: [Home],

      providers: [
        provideRouter([]),
        LeagueStore,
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

    store = TestBed.inject(LeagueStore);
    fixture = TestBed.createComponent(Home);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('sends a trimmed club query to the directory and links the first table', () => {
    const root: HTMLElement = fixture.nativeElement;
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    root.querySelector('input')!.value = '  Spurs  ';
    root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(navigate).toHaveBeenCalledWith(['/teams'], { queryParams: { q: 'Spurs' } });
    expect(root.querySelector('a[href="/tables?season=1888&tier=tier1"]')).toBeTruthy();
  });

  it('links the Wrexham promotion run to its own Events view and retains the Big Six path', () => {
    const root: HTMLElement = fixture.nativeElement;
    const links = root.querySelectorAll<HTMLAnchorElement>('a[href^="/movement"]');
    expect(links).toHaveLength(2);
    expect(links[0].getAttribute('href')).toBe('/movement');
    expect(Object.fromEntries(new URL(links[1].href).searchParams)).toEqual({
      teams: 'Wrexham',
      start: '2022',
      end: '2025',
      collapsed: '1',
      mode: 'events',
    });
  });

  it('reserves archive metrics without flashing loading UI before delayed loading is visible', () => {
    const element: HTMLElement = fixture.nativeElement;

    expect(component.archiveLoaded()).toBe(false);
    expect(element.querySelector('h1')?.textContent).toContain('Explore English football history.');
    expect(element.querySelectorAll('.metric-placeholder')).toHaveLength(3);
    expect(element.querySelectorAll('.metric-placeholder.archive-count')).toHaveLength(3);
    expect(element.querySelectorAll('.metric-placeholder--visible')).toHaveLength(0);
    expect(element.querySelector('[role="status"]')).toBeNull();
  });

  it('shows static archive loading state after the loader disclosure delay', () => {
    loadStatus.set('loading');
    showLoadingState.set(true);
    fixture.detectChanges();

    const element: HTMLElement = fixture.nativeElement;

    expect(component.showArchiveLoading()).toBe(true);
    expect(element.querySelectorAll('.metric-placeholder--visible')).toHaveLength(3);
    expect(element.querySelector('[role="status"]')?.textContent).toContain(
      'Loading archive coverage.'
    );
  });

  it('shows archive load failure with a retry action', () => {
    loadStatus.set('error');
    fixture.detectChanges();

    const element: HTMLElement = fixture.nativeElement;

    expect(element.querySelector('[role="alert"]')?.textContent).toContain(
      'Archive coverage could not load.'
    );

    element.querySelector<HTMLButtonElement>('button')?.click();

    expect(loadDataSpy).toHaveBeenCalledTimes(1);
  });

  it('counts parallel competitions once for each pyramid level', () => {
    store.hydrate({
      seasons: {
        1921: { tier3: [tableRow('North')], tier4: [tableRow('South')] },
        2025: { tier6: [tableRow('North')], tier7: [tableRow('South')] },
      },
    });
    expect(component.tiersCount()).toBe(2);
  });

  it('shows archive counts after data hydrates', () => {
    store.hydrate({
      seasons: {
        2024: {
          tier1: [tableRow('Alpha FC')],
          tier2: [tableRow('Bravo Town')],
        },
        2025: {
          tier1: [tableRow('Alpha FC')],
          tier3: [tableRow('Charlie City')],
        },
      },
    });
    fixture.detectChanges();

    const element: HTMLElement = fixture.nativeElement;

    expect(component.archiveLoaded()).toBe(true);
    expect(component.seasonsCount()).toBe(2);
    expect(component.teamsCount()).toBe(3);
    expect(component.tiersCount()).toBe(3);
    expect(element.querySelector('h1')?.textContent).toContain('Explore English football history.');
    expect(element.querySelectorAll('.metric-placeholder')).toHaveLength(0);
    expect(element.querySelector('.archive-meta')?.textContent).toContain('3 clubs');
  });

  it('counts club identities once across historical name changes', () => {
    store.hydrate(archiveFixture(), (name) =>
      name === 'Charlie City' ? 'bravo town' : name.toLowerCase()
    );
    expect(component.teamsCount()).toBe(2);
  });

  it('builds split flaps only after hydration and keeps intermediate digits decorative', () => {
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('.ticker')).toBeNull();
    store.hydrate(archiveFixture());
    fixture.detectChanges();

    const counters = Array.from(root.querySelectorAll('.archive-count'));
    expect(counters).toHaveLength(3);
    for (const count of counters) {
      const ticker = count.querySelector('.ticker[aria-hidden="true"]')!;
      expect(ticker.querySelectorAll('.flap').length).toBeGreaterThan(1);
      expect(ticker.querySelector('.flap:last-child')?.getAttribute('data-face')).toBe(
        count.textContent?.trim()
      );
    }
  });

  it('shows only real counts, including after switching archive bundles', () => {
    const element: HTMLElement = fixture.nativeElement;
    const displayedCounts = () =>
      Array.from(element.querySelectorAll('.archive-count')).map((count) =>
        count.textContent?.trim()
      );

    expect(displayedCounts()).toEqual(['', '', '']);
    store.hydrate(archiveFixture());
    fixture.detectChanges();
    expect(displayedCounts()).toEqual(['2', '3', '3']);

    store.hydrate({ seasons: { 2025: { tier1: [tableRow('Alpha FC')] } } });
    fixture.detectChanges();
    expect(displayedCounts()).toEqual(['1', '1', '1']);
    const faces = element.querySelectorAll('.wheel .flap:last-child');
    expect(Array.from(faces, (face) => face.getAttribute('data-face'))).toEqual(displayedCounts());
  });
});

function archiveFixture() {
  return {
    seasons: {
      2024: {
        tier1: [tableRow('Alpha FC')],
        tier2: [tableRow('Bravo Town')],
      },
      2025: {
        tier1: [tableRow('Alpha FC')],
        tier3: [tableRow('Charlie City')],
      },
    },
  };
}

function tableRow(team: string) {
  return {
    team,
    pos: 1,
    played: 38,
    won: 24,
    drawn: 8,
    lost: 6,
    goalsFor: 70,
    goalsAgainst: 35,
    goalDifference: 35,
    goalAverage: null,
    points: 80,
    notes: null,
    wasRelegated: false,
    wasPromoted: false,
    isExpansionTeam: false,
    wasReElected: false,
    wasReprieved: false,
  };
}
