import { OverlayContainer } from '@angular/cdk/overlay';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { LeagueSystemHistory } from './league-system-history';

describe('LeagueSystemHistory', () => {
  let component: LeagueSystemHistory;
  let fixture: ComponentFixture<LeagueSystemHistory>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LeagueSystemHistory],
      providers: [provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(LeagueSystemHistory);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('renders the current parallel National League era by default', () => {
    const element: HTMLElement = fixture.nativeElement;

    expect(component.activeEra().id).toBe('parallel-national-leagues');
    expect(element.textContent).toContain('National League North');
    expect(element.textContent).toContain('National League South');
    expect(element.textContent).toContain('parallel pyramid level 6');
  });

  it('switches the infographic to regional Third Division history', () => {
    component.selectEra('regional-third');
    fixture.detectChanges();

    const element: HTMLElement = fixture.nativeElement;

    expect(element.textContent).toContain('Third Division North');
    expect(element.textContent).toContain('Third Division South');
    expect(element.textContent).toContain('Both regional sections represent pyramid level 3');
    expect(element.querySelector('.table-link')?.getAttribute('href')).toBe(
      '/tables?season=1921&tier=tier1'
    );
  });

  it('toggles the compact era selector and collapses it after choosing an era', () => {
    const element: HTMLElement = fixture.nativeElement;
    const toggle = element.querySelector<HTMLButtonElement>('.era-selector-toggle');

    expect(component.eraSelectorCollapsed()).toBe(true);
    expect(element.querySelector('.era-selector')?.classList).toContain('is-collapsed');
    expect(toggle?.getAttribute('aria-expanded')).toBe('false');

    toggle?.click();
    fixture.detectChanges();

    expect(component.eraSelectorCollapsed()).toBe(false);
    expect(element.querySelector('.era-selector')?.classList).not.toContain('is-collapsed');

    component.selectEra('regional-third');
    fixture.detectChanges();

    expect(component.eraSelectorCollapsed()).toBe(true);
    expect(component.activeEra().id).toBe('regional-third');
  });

  it('links to the single Third Division and persists the era in the URL', async () => {
    component.selectEra('third-division');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(TestBed.inject(Router).url).toContain('era=third-division');
    expect(fixture.nativeElement.querySelector('.table-link').getAttribute('href')).toBe(
      '/tables?season=1920&tier=tier3'
    );
    await TestBed.inject(Router).navigateByUrl('/?era=regional-third');
    expect(component.activeEra().id).toBe('regional-third');
  });

  it('offers txt, csv, and json export actions', () => {
    const root: HTMLElement = fixture.nativeElement;
    const overlay = TestBed.inject(OverlayContainer).getContainerElement();
    root.querySelector<HTMLButtonElement>('app-data-export-menu button')!.click();
    fixture.detectChanges();

    const items = Array.from(overlay.querySelectorAll('[role="menuitem"]:enabled'));
    expect(items.map((item) => item.querySelector('span')?.textContent?.trim())).toEqual([
      'Export TXT',
      'Export CSV',
      'Export JSON',
    ]);
  });
});
