import { Component, Input, OnChanges } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { LeagueTableView } from '@app/types';
import { isRelegated, outcomeLabel } from '@app/utils/season-outcome';

export interface ClubNameReference {
  name: string;
  clubId: string | null;
  chipClass?: string;
}

const MOVEMENT_TEAM_PREVIEW_LIMIT = 4;

@Component({
  selector: 'app-season-summary-card',
  templateUrl: './season-summary-card.html',
  styleUrl: './season-summary-card.scss',
  imports: [RouterLink],
})
export class SeasonSummaryCardComponent implements OnChanges {
  @Input() tableData: LeagueTableView[] = [];
  @Input() showHeading = true;

  protected awards: { label: string; teams: LeagueTableView[] }[] = [];
  avgGoalsPerGame?: number;
  protected outcomes: { label: string; teams: ClubNameReference[]; expanded: boolean }[] = [];

  ngOnChanges(): void {
    // Keep withdrawn clubs in the standings, but don't count them as record holders.
    const eligible = this.tableData.filter((team) => team.played > 0);
    const mostGoals = Math.max(...eligible.map((team) => team.goalsFor));
    const fewestConceded = Math.min(...eligible.map((team) => team.goalsAgainst));
    const scorers = eligible.filter((team) => team.goalsFor === mostGoals);
    this.awards = [
      { label: 'First place', teams: eligible.filter((team) => team.pos === 1) },
      { label: scorers.length > 1 ? 'Top scoring teams' : 'Top scoring team', teams: scorers },
      {
        label: 'Best defense',
        teams: eligible.filter((team) => team.goalsAgainst === fewestConceded),
      },
    ];

    const totalGoals = eligible.reduce((sum, team) => sum + team.goalsFor, 0);
    // Each fixture appears in both clubs' played totals.
    const fixtures = this.tableData.reduce((sum, team) => sum + team.played, 0) / 2;
    this.avgGoalsPerGame = fixtures > 0 ? Number((totalGoals / fixtures).toFixed(2)) : undefined;

    // Row identities are season-specific, even when different clubs shared a name.
    const groups = new Map<string, ClubNameReference[]>();
    for (const row of this.tableData) {
      const label = outcomeLabel(row);
      if (!label) continue;
      const teams = groups.get(label) ?? [];
      teams.push({
        name: row.teamName,
        clubId: row.clubId,
        chipClass: row.wasPromoted ? 'chip-up' : isRelegated(row) ? 'chip-down' : '',
      });
      groups.set(label, teams);
    }
    this.outcomes = Array.from(groups, ([label, teams]) => ({ label, teams, expanded: false }));
  }

  movementPreviewTeams(teams: readonly ClubNameReference[]): readonly ClubNameReference[] {
    return teams.slice(0, MOVEMENT_TEAM_PREVIEW_LIMIT);
  }

  movementOverflowTeams(teams: readonly ClubNameReference[]): readonly ClubNameReference[] {
    return teams.slice(MOVEMENT_TEAM_PREVIEW_LIMIT);
  }

  visibleMovementTeams(
    teams: readonly ClubNameReference[],
    expanded: boolean
  ): readonly ClubNameReference[] {
    return expanded ? teams : this.movementPreviewTeams(teams);
  }
}
