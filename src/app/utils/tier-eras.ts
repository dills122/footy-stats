import type { TierProfileData } from './tier-profile';

export const PREMIER_LEAGUE_START = 1992;

interface EraFilter {
  id: string;
  label: string;
  detail: string;
  start: number | null;
  end: number | null;
  tier1Only?: boolean;
}

export const ERA_FILTERS: EraFilter[] = [
  {
    id: 'all',
    label: 'All eras',
    detail: 'Full archive',
    start: null,
    end: null,
  },
  {
    id: 'goal-average',
    label: 'Goal average',
    detail: 'Up to 1975',
    start: null,
    end: 1975,
  },
  {
    id: 'gd-goals',
    label: 'GD and goals',
    detail: '1976-2018',
    start: 1976,
    end: 2018,
  },
  {
    id: 'premier-league',
    label: 'Premier League',
    detail: `${PREMIER_LEAGUE_START} onward`,
    start: PREMIER_LEAGUE_START,
    end: null,
    tier1Only: true,
  },
  {
    id: 'modern',
    label: 'Modern rules',
    detail: '2019 onward',
    start: 2019,
    end: null,
  },
];

export function seasonMatchesEra(season: number, filter: EraFilter): boolean {
  return (
    (filter.start === null || season >= filter.start) &&
    (filter.end === null || season <= filter.end)
  );
}

export function availableTierEras(profile: TierProfileData | null): EraFilter[] {
  if (!profile) {
    return [];
  }

  const seasons = profile.seasons;
  const filters = ERA_FILTERS.filter(
    (filter) =>
      (!filter.tier1Only || profile.tier === 'tier1') &&
      seasons.some((season) => seasonMatchesEra(season, filter))
  );
  const latestSeason = profile.latestSeason;
  if (latestSeason) {
    const recentFilter: EraFilter = {
      id: 'recent',
      label: 'Last 10 seasons',
      detail: `${Math.max(seasons[0], latestSeason - 9)}-${latestSeason}`,
      start: latestSeason - 9,
      end: latestSeason,
    };
    filters.push(recentFilter);
  }

  return filters;
}
