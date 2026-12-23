import { patchState, signalStore, withMethods, withState } from '@ngrx/signals';
import type { ClubMetadata, ClubMetadataDocument, ClubMetadataState } from './club-metadata.models';

function normalizeClubMetadataKey(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function nameSeasonKey(teamName: string, season: number): string {
  return `${normalizeClubMetadataKey(teamName)}:${season}`;
}

export const ClubMetadataStore = signalStore(
  { providedIn: 'root' },
  withState<ClubMetadataState>({
    clubs: {},
    generatedAt: null,
  }),
  withMethods((store) => {
    let clubIdIndex = new Map<string, ClubMetadata>();
    let aliasIndex = new Map<string, string>();
    let nameSeasonIndex = new Map<string, string>();

    return {
      hydrate(document: ClubMetadataDocument) {
        this.prepareHydration(document)();
      },
      prepareHydration(document: ClubMetadataDocument) {
        const ids = new Map<string, ClubMetadata>();
        const aliases = new Map<string, string>();
        const names = new Map<string, string>();
        const clubs: Record<string, ClubMetadata> = {};

        Object.entries(document.clubs).forEach(([clubId, metadataRecord]) => {
          const metadata = { ...metadataRecord, clubId };
          clubs[clubId] = metadata;
          ids.set(clubId, metadata);

          metadata.derived.aliases.forEach((alias) => {
            aliases.set(normalizeClubMetadataKey(alias), clubId);
          });

          metadata.derived.observedNames.forEach((observedName) => {
            observedName.seasonsSeen.forEach((season) => {
              names.set(nameSeasonKey(observedName.rawName, season), clubId);
            });
          });
        });

        const generatedAt = document.metadata.generatedAt;
        return () => {
          clubIdIndex = ids;
          aliasIndex = aliases;
          nameSeasonIndex = names;
          patchState(store, { clubs, generatedAt });
        };
      },
      getAllClubMetadata(): Record<string, ClubMetadata> {
        return store.clubs();
      },
      getGeneratedAt(): string | null {
        return store.generatedAt();
      },
      getClubById(clubId: string): ClubMetadata | null {
        // Track the archive even when the current index has no match.
        store.clubs();
        return clubIdIndex.get(clubId) ?? null;
      },
      getClubIdForTeamSeason(teamName: string, season: number): string | null {
        store.clubs();
        return nameSeasonIndex.get(nameSeasonKey(teamName, season)) ?? null;
      },
      getClubByTeamSeason(teamName: string, season: number): ClubMetadata | null {
        const clubId = this.getClubIdForTeamSeason(teamName, season);
        return clubId ? this.getClubById(clubId) : null;
      },
      getClubByAlias(alias: string): ClubMetadata | null {
        store.clubs();
        const clubId = aliasIndex.get(normalizeClubMetadataKey(alias));
        return clubId ? this.getClubById(clubId) : null;
      },
    };
  })
);
