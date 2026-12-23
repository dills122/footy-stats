import { computed } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ClubMetadataStore } from './club-metadata.store';

describe('ClubMetadataStore', () => {
  let store: any;

  const clubMetadataDocument = {
    metadata: {
      schemaVersion: 1,
      generator: 'club-metadata-seed',
      generatedAt: '2026-06-13T01:33:52.882Z',
      gitSha: 'b76157a',
      sourceFiles: ['all-seasons.json'],
      buildOptions: {},
    },
    clubs: {
      'alpha fc': {
        canonicalName: 'Alpha FC',
        status: {
          current: 'active',
          trackedFromSeason: 2020,
          trackedToSeason: null,
          hasUnexplainedGaps: false,
        },
        history: {
          nameHistory: [],
          lifecycleEvents: [],
          trackedMembership: [{ fromSeason: 2020, toSeason: null, tiers: ['tier1'] }],
          absenceExplanations: [],
        },
        derived: {
          source: 'football-data-output',
          aliases: ['Alpha FC', 'Alpha Football Club'],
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

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [ClubMetadataStore],
    });

    store = TestBed.inject(ClubMetadataStore);
    store.hydrate(clubMetadataDocument);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('updates every computed lookup when a refresh adds a missing club and a revert removes it', () => {
    const original = { ...clubMetadataDocument, clubs: {} };
    store.hydrate(original);
    const byId = computed(() => store.getClubById('alpha fc'));
    const byAlias = computed(() => store.getClubByAlias('Alpha Football Club'));
    const bySeason = computed(() => store.getClubByTeamSeason('Alpha FC', 2021));
    const seasonId = computed(() => store.getClubIdForTeamSeason('Alpha FC', 2021));
    const lookups = () => [byId(), byAlias(), bySeason(), seasonId()];

    expect(lookups()).toEqual([null, null, null, null]);
    store.hydrate(clubMetadataDocument);
    const club = store.getClubById('alpha fc');
    expect(lookups()).toEqual([club, club, club, 'alpha fc']);
    store.hydrate(original);
    expect(lookups()).toEqual([null, null, null, null]);
  });

  it('preserves supplied IDs while keeping route keys and season joins stable', () => {
    store.hydrate({
      ...clubMetadataDocument,
      clubs: { 'alpha fc': { ...clubMetadataDocument.clubs['alpha fc'], clubId: 'alpha-fc' } },
    });
    expect(store.getClubById('alpha fc')).toMatchObject({
      clubId: 'alpha-fc',
      clubKey: 'alpha fc',
    });
    expect(store.getClubById('alpha-fc')).toBe(store.getClubById('alpha fc'));
    expect(store.getClubByTeamSeason('Alpha FC', 2020)?.clubId).toBe('alpha-fc');
  });

  it('leaves a shared name unresolved without a season', () => {
    const original = clubMetadataDocument.clubs['alpha fc'];
    store.hydrate({
      ...clubMetadataDocument,
      clubs: {
        alpha: original,
        other: { ...original, derived: { ...original.derived, observedNames: [] } },
      },
    });
    expect(store.getClubByAlias('Alpha FC')).toBeNull();
    expect(store.getClubByTeamSeason('Alpha FC', 2021)?.clubId).toBe('alpha');
  });

  it('hydrates metadata and builds stable lookup indexes', () => {
    expect(store.getGeneratedAt()).toBe('2026-06-13T01:33:52.882Z');
    expect(store.getClubById('alpha fc')?.canonicalName).toBe('Alpha FC');
    expect(store.getClubByAlias('Alpha Football Club')?.clubId).toBe('alpha fc');
    expect(store.getClubIdForTeamSeason('Alpha FC', 2020)).toBe('alpha fc');
    expect(store.getClubIdForTeamSeason('Alpha FC', 2030)).toBeNull();
    expect(store.getClubByTeamSeason('Alpha FC', 2021)?.canonicalName).toBe('Alpha FC');
  });
});
