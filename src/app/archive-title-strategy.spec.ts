import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { provideRouter, Router, TitleStrategy } from '@angular/router';
import { ArchiveTitleStrategy } from './archive-title-strategy';
import { ClubMetadataStore } from './store/club-metadata.store';

@Component({ template: '' })
class Page {}

describe('ArchiveTitleStrategy', () => {
  it('updates a direct link after metadata loads and drops the club on navigation', async () => {
    const clubs = signal<Record<string, { canonicalName: string }>>({});
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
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
    expect(title.getTitle()).toBe('Championship · Tier Profile | FootyStats');
  });
});
