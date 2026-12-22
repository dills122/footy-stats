import { effect, inject, Injectable, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { LeagueTierToStringyPipe } from './pipes/league-tier-to-stringy-pipe';
import { LeagueStore } from './store/league.store';
import { ClubMetadataStore } from './store/club-metadata.store';

@Injectable()
export class ArchiveTitleStrategy extends TitleStrategy {
  private readonly title = inject(Title);
  private readonly metadata = inject(ClubMetadataStore);
  private readonly league = inject(LeagueStore);
  private readonly tiers = new LeagueTierToStringyPipe();
  private readonly current = signal<RouterStateSnapshot | null>(null);

  constructor() {
    super();
    // The archive can hydrate after navigation, including on a direct profile link.
    effect(() => {
      const state = this.current();
      if (!state) return;
      const params = state.root.firstChild?.paramMap;
      const clubId = params?.get('clubId');
      const tier = params?.get('tier');
      const name = clubId
        ? this.metadata.clubs()[clubId]?.canonicalName
        : tier && this.competitionTitle(tier);
      const page = this.buildTitle(state) ?? 'FootyStats';
      this.title.setTitle(name ? `${name} · ${page}` : page);
    });
  }

  private competitionTitle(tier: string) {
    if (!tier.includes('-')) return this.tiers.transform(tier);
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
