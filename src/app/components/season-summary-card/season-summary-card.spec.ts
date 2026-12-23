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
    expect(component.bestDefense?.name).toBe('Active');
    component.tableData = [idle];
    component.ngOnChanges();
    expect(component.bestDefense).toBeUndefined();
    expect(component.topScoringTeam).toBeUndefined();
    expect(component.champion).toBeUndefined();
  });

  it('links summary club names when club metadata ids are available', () => {
    component.tableData = [
      tableRow('Alpha FC', 'alpha fc', 82, 74, 28),
      tableRow('Bravo Town', 'bravo town', 76, 81, 34),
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
