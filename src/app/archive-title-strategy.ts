import { effect, inject, Injectable, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { historicalProfileLabel } from './utils/competition-level';
import { formatSeason } from './utils/format-season';
import { LeagueStore } from './store/league.store';
import { ClubMetadataStore } from './store/club-metadata.store';

@Injectable()
export class ArchiveTitleStrategy extends TitleStrategy {
  private readonly title = inject(Title);
  private readonly metadata = inject(ClubMetadataStore);
  private readonly league = inject(LeagueStore);
  private readonly current = signal<RouterStateSnapshot | null>(null);

  constructor() {
    super();
    // The archive can hydrate after navigation, including on a direct profile link.
    effect(() => {
      const state = this.current();
      if (!state) return;
      const route = state.root.firstChild;
      const params = route?.paramMap;
      const query = state.root.queryParamMap;
      const clubId = params?.get('clubId');
      const tier = params?.get('tier');
      let name = clubId
        ? this.metadata.clubs()[clubId]?.canonicalName
        : tier && this.competitionTitle(tier);
      if (
        tier === 'tier1' &&
        route?.routeConfig?.path === 'leagues/:tier' &&
        query.get('era') === 'premier-league'
      ) {
        name = 'Premier League';
      }
      if (route?.routeConfig?.path === 'tables') {
        const season = Number(query.get('season'));
        const requested = query.get('tier');
        if (season && requested && this.league.getFullTable(season, requested).length) {
          name = formatSeason(season) + ' ' + this.league.getCompetitionName(season, requested);
        }
      }
      const page = this.buildTitle(state) ?? 'FootyStats';
      this.title.setTitle(name ? `${name} · ${page}` : page);
    });
  }

  private competitionTitle(tier: string) {
    if (!tier.includes('-')) {
      return /^tier[1-7]$/.test(tier) ? historicalProfileLabel(tier, tier) : null;
    }
    const latest = this.league
      .getSeasonTiers()
      .filter((row) => row.tiers.includes(tier))
      .at(-1);
    return latest && this.league.getCompetitionName(latest.season, tier);
  }

  override updateTitle(snapshot: RouterStateSnapshot) {
    this.current.set(snapshot);
  }
}
