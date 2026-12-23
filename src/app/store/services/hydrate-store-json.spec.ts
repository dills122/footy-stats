import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { ClubMetadataDocument } from '../club-metadata.models';
import { ClubMetadataStore } from '../club-metadata.store';
import { LeagueStore } from '../league.store';
import type { InstalledDataBundle } from './data-bundle.models';
import { DataOverrideStorage } from './data-override-storage';
import { DataLoaderService } from './hydrate-store-json';
import shippedData from './shipped-data.json';

describe('DataLoaderService', () => {
  let service: DataLoaderService;
  let http: HttpTestingController;
  let store: InstanceType<typeof LeagueStore>;
  let overrideBundle: InstalledDataBundle | null;
  let overrideStorage: {
    read: jest.Mock<Promise<InstalledDataBundle | null>>;
    write: jest.Mock<Promise<void>>;
    clear: jest.Mock<Promise<void>>;
  };

  beforeEach(() => {
    jest.useFakeTimers();
    overrideBundle = null;
    overrideStorage = {
      read: jest.fn(() => Promise.resolve(overrideBundle)),
      write: jest.fn(() => Promise.resolve()),
      clear: jest.fn(() => Promise.resolve()),
    };

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        LeagueStore,
        {
          provide: DataOverrideStorage,
          useValue: overrideStorage,
        },
      ],
    });

    service = TestBed.inject(DataLoaderService);
    http = TestBed.inject(HttpTestingController);
    store = TestBed.inject(LeagueStore);
  });

  afterEach(() => {
    http.verify();
    jest.useRealTimers();
  });

  it('delays visible loading state and hydrates archive data', async () => {
    const loadPromise = service.loadData();

    expect(service.loadStatus()).toBe('loading');
    expect(service.showLoadingState()).toBe(false);

    jest.advanceTimersByTime(399);

    expect(service.showLoadingState()).toBe(false);

    jest.advanceTimersByTime(1);

    expect(service.showLoadingState()).toBe(true);

    await Promise.resolve();

    http.expectOne('assets/seasons.json').flush(seasonsDocument());
    http.expectOne('assets/club-metadata.json').flush(clubMetadataDocument());

    await loadPromise;

    expect(service.loadStatus()).toBe('loaded');
    expect(service.showLoadingState()).toBe(false);
    expect(service.loadError()).toBeNull();
    expect(store.getSeasons()).toEqual([2024]);
    expect(store.getTeams().map((team) => team.name)).toEqual(['Alpha FC']);
  });

  it('records load failures without leaving loading visible', async () => {
    const loadPromise = service.loadData();

    await Promise.resolve();

    http.expectOne('assets/seasons.json').flush('not found', {
      status: 404,
      statusText: 'Not Found',
    });
    http.expectOne('assets/club-metadata.json').flush(clubMetadataDocument());

    await loadPromise;

    expect(service.loadStatus()).toBe('error');
    expect(service.loadError()).toBeTruthy();
    expect(service.showLoadingState()).toBe(false);
  });

  it.each(['v0.1.0', shippedData.version])(
    'ignores an outdated or duplicate saved archive %s',
    async (version) => {
      overrideBundle = installedBundle({
        version,
        generatedAt: '2099-01-01T00:00:00.000Z',
        gitSha: 'saved-sha',
      });
      const load = service.loadData();
      await Promise.resolve();
      http.expectOne('assets/seasons.json').flush(seasonsDocument());
      http.expectOne('assets/club-metadata.json').flush(clubMetadataDocument());
      await load;
      expect(service.activeDataInfo()).toMatchObject({
        source: 'shipped',
        version: shippedData.version,
      });
    }
  );

  it('hydrates a newer stored local override without fetching shipped data', async () => {
    overrideBundle = installedBundle({
      version: 'v99.0.0',
      generatedAt: '2026-06-18T12:00:00.000Z',
      gitSha: 'override-sha',
    });

    await service.loadData();

    expect(http.match('assets/seasons.json')).toHaveLength(0);
    expect(http.match('assets/club-metadata.json')).toHaveLength(0);
    expect(service.activeDataInfo()).toEqual({
      source: 'local-override',
      version: 'v99.0.0',
      generatedAt: '2026-06-18T12:00:00.000Z',
      gitSha: 'override-sha',
      installedAt: '2026-06-18T12:30:00.000Z',
    });
    expect(store.getTeams().map((team) => team.name)).toEqual(['Alpha FC']);
  });

  it('does not replace a working archive with an invalid regional update', async () => {
    const previous = installedBundle({ version: 'v1', generatedAt: '2025', gitSha: 'old' });
    await service.installOverride(previous);
    const next = installedBundle({ version: 'v2', generatedAt: '2026', gitSha: 'new' });
    const south = {
      metadata: { divisionKey: 'south', title: 'National League South' },
      table: seasonsDocument().seasons[2024].tier1,
    };
    const malformed = [
      [],
      [south, south],
      [south, { table: [] }],
      [south, null],
      [{ ...south, metadata: { ...south.metadata, divisionKey: 'south--west' } }],
      [{ ...south, metadata: { ...south.metadata, divisionKey: 2 } }],
      [{ ...south, metadata: { ...south.metadata, title: 42 } }],
      [{ ...south, table: [{ team: null }] }],
    ];
    for (const divisions of malformed) {
      next.seasonsDocument.seasons = { 2025: { tier6: { table: [], divisions } } };
      await expect(service.installOverride(next)).rejects.toThrow();
    }
    expect(overrideStorage.write).toHaveBeenCalledTimes(1);
    expect(service.activeDataInfo()?.version).toBe('v1');
    expect(store.getSeasons()).toEqual([2024]);
    expect(store.getEntriesByClubId('alpha-fc')).toHaveLength(1);
  });

  it('retains club indexes and current data when metadata preparation or persistence fails', async () => {
    const previous = installedBundle({ version: 'v1', generatedAt: '2025', gitSha: 'old' });
    await service.installOverride(previous);
    const next = installedBundle({ version: 'v2', generatedAt: '2026', gitSha: 'new' });
    const metadata = TestBed.inject(ClubMetadataStore);
    const club = next.clubMetadataDocument.clubs['alpha-fc'];
    next.clubMetadataDocument.clubs = { broken: { ...club, derived: null! } };
    await expect(service.installOverride(next)).rejects.toThrow();
    expect(overrideStorage.write).toHaveBeenCalledTimes(1);

    next.clubMetadataDocument.clubs = { 'other-id': club };
    overrideStorage.write.mockRejectedValueOnce(new Error('Out of space'));
    await expect(service.installOverride(next)).rejects.toThrow('Out of space');
    expect(metadata.getClubByAlias('Alpha FC')?.clubId).toBe('alpha-fc');
    expect(service.activeDataInfo()?.version).toBe('v1');
    expect(store.getEntriesByClubId('alpha-fc')).toHaveLength(1);
  });

  it('installs a nested regional bundle and reverts to flat shipped tables', async () => {
    const bundle = installedBundle({ version: 'v2', generatedAt: '2026', gitSha: 'new' });
    bundle.seasonsDocument.seasons = {
      2024: {
        tier6: {
          table: [],
          metadata: { structure: 'parallel-leagues', divisionCount: 2 },
          divisions: [
            { metadata: { divisionKey: 'north', title: 'North' }, table: [{ team: 'Bravo' }] },
            {
              metadata: { divisionKey: 'south', title: 'South' },
              table: seasonsDocument().seasons[2024].tier1,
            },
          ],
        },
      },
    };
    await service.installOverride(bundle);
    expect(store.getFullTable(2024, 'tier7')[0].clubId).toBe('alpha-fc');
    expect(store.getFullTable(2024, 'tier6')).toHaveLength(1);
    const revert = service.clearOverrideAndReload();
    await Promise.resolve();
    await Promise.resolve();
    http.expectOne('assets/seasons.json').flush(seasonsDocument());
    http.expectOne('assets/club-metadata.json').flush(clubMetadataDocument());
    await revert;
    expect(overrideStorage.clear).toHaveBeenCalledTimes(1);
    expect(service.activeDataInfo()?.source).toBe('shipped');
    expect(store.getFullTable(2024, 'tier1')).toHaveLength(1);
    expect(store.getFullTable(2024, 'tier7')).toEqual([]);
  });

  it('loads shipped tables when the browser blocks access to local storage', async () => {
    overrideStorage.read.mockRejectedValueOnce(new Error('Storage access denied'));
    const load = service.loadData();
    await Promise.resolve();
    http.expectOne('assets/seasons.json').flush(seasonsDocument());
    http.expectOne('assets/club-metadata.json').flush(clubMetadataDocument());
    await load;
    expect(service.loadStatus()).toBe('loaded');
    expect(service.activeDataInfo()?.source).toBe('shipped');
    expect(store.getFullTable(2024, 'tier1')).toHaveLength(1);
  });

  it('recovers with the shipped data when a stored regional update is unreadable', async () => {
    overrideBundle = installedBundle({ version: 'v99.0.0', generatedAt: '2026', gitSha: 'bad' });
    overrideBundle.seasonsDocument.seasons = { 2025: { tier6: { table: [], divisions: [] } } };
    const load = service.loadData();
    await Promise.resolve();
    http.expectOne('assets/seasons.json').flush(seasonsDocument());
    http.expectOne('assets/club-metadata.json').flush(clubMetadataDocument());
    await load;
    expect(service.activeDataInfo()?.source).toBe('shipped');
    expect(store.getFullTable(2024, 'tier1')).toHaveLength(1);
  });

  it('persists and hydrates an installed local override', async () => {
    const bundle = installedBundle({
      version: 'data-2026-06-19',
      generatedAt: '2026-06-19T12:00:00.000Z',
      gitSha: 'new-sha',
    });

    await service.installOverride(bundle);

    expect(overrideStorage.write).toHaveBeenCalledWith(bundle);
    expect(service.loadStatus()).toBe('loaded');
    expect(service.activeDataInfo()).toEqual({
      source: 'local-override',
      version: 'data-2026-06-19',
      generatedAt: '2026-06-19T12:00:00.000Z',
      gitSha: 'new-sha',
      installedAt: '2026-06-18T12:30:00.000Z',
    });
  });
});

function seasonsDocument() {
  return {
    metadata: {
      schemaVersion: 1,
      generator: 'test',
      generatedAt: '2026-01-01T00:00:00.000Z',
      gitSha: 'shipped-sha',
    },
    seasons: {
      2024: {
        tier1: [
          {
            team: 'Alpha FC',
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
          },
        ],
      },
    },
  };
}

function installedBundle({
  version,
  generatedAt,
  gitSha,
}: {
  version: string;
  generatedAt: string;
  gitSha: string;
}): InstalledDataBundle {
  return {
    manifest: {
      version,
      generatedAt,
      gitSha,
      assets: {
        seasons: {
          url: 'https://example.com/seasons.json',
          sha256: '0'.repeat(64),
        },
        clubMetadata: {
          url: 'https://example.com/club-metadata.json',
          sha256: '1'.repeat(64),
        },
      },
    },
    seasonsDocument: seasonsDocument(),
    clubMetadataDocument: clubMetadataDocument(),
    installedAt: '2026-06-18T12:30:00.000Z',
  };
}

function clubMetadataDocument(): ClubMetadataDocument {
  return {
    metadata: {
      schemaVersion: 1,
      generator: 'test',
      generatedAt: '2026-01-01T00:00:00.000Z',
      gitSha: 'test',
    },
    clubs: {
      'alpha-fc': {
        canonicalName: 'Alpha FC',
        derived: {
          source: 'test',
          aliases: ['Alpha FC'],
          observedNames: [
            {
              rawName: 'Alpha FC',
              normalizedName: 'alpha fc',
              firstSeenSeason: 2024,
              lastSeenSeason: 2024,
              seasonsSeen: [2024],
              tiersSeen: ['tier1'],
            },
          ],
          observedNamePeriods: [{ name: 'Alpha FC', startSeason: 2024, endSeason: 2024 }],
          firstSeenSeason: 2024,
          lastSeenSeason: 2024,
          seasonsSeen: [2024],
          totalSeasonsSeen: 1,
          tiersSeen: ['tier1'],
          tierSeasons: [{ tierKey: 'tier1', seasons: [2024] }],
        },
      },
    },
  };
}
