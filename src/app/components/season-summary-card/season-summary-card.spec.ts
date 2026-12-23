import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SeasonSummaryCardComponent } from './season-summary-card';

describe('SeasonSummaryCard', () => {
  let component: SeasonSummaryCardComponent;
  let fixture: ComponentFixture<SeasonSummaryCardComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SeasonSummaryCardComponent],
      providers: [provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(SeasonSummaryCardComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('counts each fixture once when calculating goals per match', () => {
    component.tableData = [
      { ...tableRow('Alpha FC', null, 3, 3, 1), played: 1 },
      { ...tableRow('Bravo Town', null, 0, 1, 3), played: 1 },
    ];
    component.ngOnChanges();
    expect(component.avgGoalsPerGame).toBe(4);

    component.tableData = component.tableData.map((team) => ({ ...team, played: 0, goalsFor: 0 }));
    component.ngOnChanges();
    expect(component.avgGoalsPerGame).toBeUndefined();
  });

  it('keeps zero-game clubs out of awards and resets awards for an unplayed season', () => {
    const idle = { ...tableRow('No matches', null, 0, 0, 0), played: 0 };
    component.tableData = [idle, tableRow('Active', null, 30, 20, 10)];
    component.ngOnChanges();
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const awards = () =>
      Array.from(root.querySelectorAll('.facts dd'), (dd) => dd.textContent?.trim());
    expect(awards().slice(0, 3)).toEqual(['Active', 'Active', 'Active']);
    component.tableData = [idle];
    component.ngOnChanges();
    fixture.detectChanges();
    expect(awards().slice(0, 3)).toEqual(['—', '—', '—']);
  });

  it('links summary club names when club metadata ids are available', () => {
    component.tableData = [
      tableRow('Alpha FC', 'alpha fc', 82, 74, 28),
      { ...tableRow('Bravo Town', 'bravo town', 76, 81, 34), pos: 2 },
    ];

    component.ngOnChanges();
    fixture.detectChanges();

    const root: HTMLElement = fixture.nativeElement;
    const links = Array.from(root.querySelectorAll<HTMLAnchorElement>('.app-club-link'));

    expect(links.map((link) => link.textContent?.trim())).toEqual([
      'Alpha FC',
      'Bravo Town',
      'Alpha FC',
    ]);
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/teams/alpha%20fc',
      '/teams/bravo%20town',
      '/teams/alpha%20fc',
    ]);
  });

  it('lists every eligible joint leader and keeps each club link tied to its season', () => {
    component.tableData = [
      { ...tableRow('Alpha FC', 'alpha fc', 82, 72, 33), wasPromoted: true },
      { ...tableRow('Bravo Town', 'bravo town', 76, 72, 34), pos: 2 },
      { ...tableRow('Charlie City', 'charlie city', 66, 61, 33), pos: 3, wasRelegated: true },
      { ...tableRow('Inactive', null, 0, 0, 0), pos: 4, played: 0 },
    ];
    component.ngOnChanges();
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const facts = root.querySelectorAll('.facts dd');
    const links = (index: number) =>
      Array.from(facts[index].querySelectorAll('a'), (a) => a.getAttribute('href'));
    expect(fixture.nativeElement.querySelectorAll('.facts dd')[1].textContent.trim()).toBe(
      'Alpha FC, Bravo Town'
    );
    expect(links(1)).toEqual(['/teams/alpha%20fc', '/teams/bravo%20town']);
    expect(links(2)).toEqual(['/teams/alpha%20fc', '/teams/charlie%20city']);
    expect(links(4)).toEqual(['/teams/alpha%20fc']);
    expect(links(5)).toEqual(['/teams/charlie%20city']);
  });

  it('does not crown a lower-ranked club when no eligible first place is supplied', () => {
    component.tableData = [{ ...tableRow('Second', null, 82, 70, 32), pos: 2 }];
    component.ngOnChanges();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.facts dd').textContent.trim()).toBe('—');
  });

  it('shows the final reprieve once, separate from clubs that were relegated', () => {
    component.tableData = [
      {
        ...tableRow('Stayed', 'stayed', 32, 31, 38),
        pos: 18,
        wasRelegated: true,
        wasReprieved: true,
      },
      { ...tableRow('Down', null, 30, 27, 48), pos: 19, wasRelegated: true },
    ];
    component.ngOnChanges();
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const groups = root.querySelectorAll('.fact--movement');
    expect(
      Array.from(groups, (group) => [
        group.querySelector('dt')?.textContent?.trim(),
        group.querySelector('.chip')?.textContent?.trim(),
      ])
    ).toEqual([
      ['Reprieved', 'Stayed'],
      ['Relegated', 'Down'],
    ]);
    expect(groups[0].querySelector('.chip-down')).toBeNull();
    expect(groups[1].querySelector('.chip-down')).toBeTruthy();
  });

  it('limits movement chip previews before showing overflow teams', () => {
    const teams = [
      { name: 'One', clubId: 'one' },
      { name: 'Two', clubId: 'two' },
      { name: 'Three', clubId: 'three' },
      { name: 'Four', clubId: 'four' },
      { name: 'Five', clubId: 'five' },
      { name: 'Six', clubId: 'six' },
    ];

    expect(component.movementPreviewTeams(teams).map((team) => team.name)).toEqual([
      'One',
      'Two',
      'Three',
      'Four',
    ]);
    expect(component.movementOverflowTeams(teams).map((team) => team.name)).toEqual([
      'Five',
      'Six',
    ]);
  });
});

function tableRow(
  teamName: string,
  clubId: string | null,
  points: number,
  goalsFor: number,
  goalsAgainst: number
) {
  return {
    season: 2025,
    tier: 'tier1',
    teamId: 1,
    clubId,
    teamName,
    pos: 1,
    played: 38,
    won: 24,
    drawn: 10,
    lost: 4,
    goalsFor,
    goalsAgainst,
    goalDifference: goalsFor - goalsAgainst,
    goalAverage: null,
    points,
    notes: null,
    wasRelegated: false,
    wasPromoted: false,
    isExpansionTeam: false,
    wasReElected: false,
    wasReprieved: false,
  };
}
