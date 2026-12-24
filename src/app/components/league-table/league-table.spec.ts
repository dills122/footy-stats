import { provideHttpClient } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { DataIssueReportDialogService } from '@app/components/data-issue-report-dialog/data-issue-report-dialog.service';

import { LeagueTableComponent } from './league-table';

describe('LeagueTable', () => {
  let component: LeagueTableComponent;
  let fixture: ComponentFixture<LeagueTableComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LeagueTableComponent],
      providers: [provideHttpClient(), provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(LeagueTableComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('aligns the beginning of the standings on region focus', () => {
    const region: HTMLElement = fixture.nativeElement.querySelector('.table-container');
    region.scrollIntoView = jest.fn();
    jest.spyOn(region, 'matches').mockReturnValue(true);
    region.focus();
    expect(region.scrollIntoView).toHaveBeenCalledWith({
      block: 'start',
      inline: 'nearest',
      behavior: 'instant',
    });
  });

  it('reveals the full keyboard-focused control without returning to the first row', () => {
    const region: HTMLElement = fixture.nativeElement.querySelector('.table-container');
    const control = document.createElement('button');
    region.appendChild(control);
    control.scrollIntoView = jest.fn();
    jest.spyOn(control, 'matches').mockReturnValue(true);
    control.focus();
    expect(control.scrollIntoView).toHaveBeenCalledWith({
      block: 'nearest',
      inline: 'nearest',
      behavior: 'instant',
    });
  });

  it('keeps the current scroll position on pointer focus', () => {
    const region: HTMLElement = fixture.nativeElement.querySelector('.table-container');
    region.scrollIntoView = jest.fn();
    jest.spyOn(region, 'matches').mockReturnValue(false);
    region.focus();
    expect(region.scrollIntoView).not.toHaveBeenCalled();
  });

  it('links table teams with club metadata to their team overview page', () => {
    component.leagueTable = [
      {
        season: 2025,
        tier: 'tier1',
        teamId: 1,
        teamName: 'Manchester United',
        clubId: 'manchester united',
        pos: 1,
        played: 38,
        won: 28,
        drawn: 6,
        lost: 4,
        goalsFor: 80,
        goalsAgainst: 30,
        goalDifference: 50,
        goalAverage: null,
        points: 90,
        notes: null,
        wasRelegated: false,
        wasPromoted: false,
        isExpansionTeam: false,
        wasReElected: false,
        wasReprieved: false,
      },
    ];

    fixture.detectChanges();

    const link = fixture.nativeElement.querySelector('.team-link') as HTMLAnchorElement | null;
    expect(link?.textContent?.trim()).toBe('Manchester United');
    expect(link?.getAttribute('href')).toBe('/teams/manchester%20united');
  });

  it('expands secondary statistics independently of the club link and preserves rank and goal difference', () => {
    const row = {
      season: 2025,
      tier: 'tier1',
      teamId: 1,
      teamName: 'Bournemouth',
      clubId: 'bournemouth',
      pos: 1,
      played: 38,
      won: 20,
      drawn: 15,
      lost: 3,
      goalsFor: 60,
      goalsAgainst: 40,
      goalDifference: 20,
      goalAverage: null,
      points: 75,
      notes: null,
      wasRelegated: false,
      wasPromoted: false,
      isExpansionTeam: false,
      wasReElected: false,
      wasReprieved: false,
    };
    component.leagueTable = [
      row,
      {
        ...row,
        teamId: 2,
        pos: 2,
        teamName: 'Manchester United',
        clubId: 'manchester united',
        won: 4,
        drawn: 5,
        lost: 29,
        goalsFor: 19,
        goalsAgainst: 120,
        goalDifference: -101,
        points: 17,
      },
    ];
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const secondRow = element.querySelectorAll('.app-data-row')[1];
    expect(secondRow.querySelector('.rank')?.textContent).toContain('2');
    expect(secondRow.querySelector('.mat-column-goalDifference')?.textContent).toContain('-101');
    const button = secondRow.querySelector<HTMLButtonElement>('.stats-toggle')!;
    const details = element.querySelector<HTMLElement>('#' + button.getAttribute('aria-controls'))!;
    expect(button.getAttribute('aria-label')).toContain('Manchester United');
    expect(details.hidden).toBe(true);
    button.click();
    fixture.detectChanges();
    expect(details.hidden).toBe(false);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(Array.from(details.querySelectorAll('dd'), (stat) => stat.textContent?.trim())).toEqual([
      '4',
      '5',
      '29',
      '19',
      '120',
    ]);
    button.click();
    fixture.detectChanges();
    expect(details.hidden).toBe(true);
  });

  it('opens the global row report with table data context', () => {
    const dialogService = TestBed.inject(DataIssueReportDialogService);
    const openSpy = jest.spyOn(dialogService, 'open');
    component.leagueTable = [
      {
        season: 2025,
        tier: 'tier1',
        teamId: 1,
        teamName: 'Manchester United',
        clubId: 'manchester united',
        pos: 1,
        played: 38,
        won: 28,
        drawn: 6,
        lost: 4,
        goalsFor: 80,
        goalsAgainst: 30,
        goalDifference: 50,
        goalAverage: null,
        points: 90,
        notes: null,
        wasRelegated: false,
        wasPromoted: false,
        isExpansionTeam: false,
        wasReElected: false,
        wasReprieved: false,
      },
    ];

    fixture.detectChanges();
    const trigger: HTMLButtonElement = fixture.nativeElement.querySelector('.report-trigger');
    trigger.scrollIntoView = jest.fn();
    trigger.click();
    fixture.detectChanges();

    expect(openSpy).toHaveBeenCalledWith({
      pageTitle: 'League table row',
      sourcePath: '/tables season 2025 tier1',
      clubName: 'Manchester United',
      season: 2025,
      competition: 'Premier League',
    });
  });
});
