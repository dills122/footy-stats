import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { provideRouter, Router, TitleStrategy } from '@angular/router';
import { ArchiveTitleStrategy } from './archive-title-strategy';
import { LeagueStore } from './store/league.store';
import { ClubMetadataStore } from './store/club-metadata.store';

@Component({ template: '' })
class Page {}

describe('ArchiveTitleStrategy', () => {
  it('updates a direct link after metadata loads and drops the club on navigation', async () => {
    const clubs = signal<Record<string, { canonicalName: string }>>({});
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'tables', component: Page, title: 'League Tables | FootyStats' },
          { path: 'teams/:clubId', component: Page, title: 'Club Profile | FootyStats' },
          { path: 'leagues/:tier', component: Page, title: 'Tier Profile | FootyStats' },
        ]),
        { provide: TitleStrategy, useClass: ArchiveTitleStrategy },
        { provide: ClubMetadataStore, useValue: { clubs } },
      ],
    });
    const router = TestBed.inject(Router);
    const title = TestBed.inject(Title);
    await router.navigateByUrl('/teams/arsenal');
    TestBed.tick();
    expect(title.getTitle()).toBe('Club Profile | FootyStats');
    clubs.set({ arsenal: { canonicalName: 'Arsenal' } });
    TestBed.tick();
    expect(title.getTitle()).toBe('Arsenal · Club Profile | FootyStats');
    await router.navigateByUrl('/leagues/tier2');
    TestBed.tick();
    expect(title.getTitle()).toBe('Second tier · Tier Profile | FootyStats');
    await router.navigateByUrl('/leagues/tier1?era=premier-league');
    TestBed.tick();
    expect(title.getTitle()).toBe('Premier League · Tier Profile | FootyStats');
    await router.navigateByUrl('/leagues/tier6-northern-premier');
    TestBed.inject(LeagueStore).hydrate({
      seasons: {
        1979: {
          tier6: {
            divisions: [
              {
                metadata: { divisionKey: 'northern-premier', title: 'Northern Premier League' },
                table: [{ team: 'Mossley' }],
              },
            ],
          },
        },
      },
    });
    TestBed.tick();
    expect(title.getTitle()).toBe('Northern Premier League · Tier Profile | FootyStats');
    await router.navigateByUrl('/tables?season=1979&tier=tier6-northern-premier');
    TestBed.tick();
    expect(title.getTitle()).toBe('1979/80 Northern Premier League · League Tables | FootyStats');
    await router.navigateByUrl('/tables?season=1979&tier=tier7');
    TestBed.tick();
    expect(title.getTitle()).toBe('League Tables | FootyStats');
  });
});
