import { CommonModule } from '@angular/common';
import { Component, inject, Input, OnChanges } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LeagueStore } from '@app/store/league.store';
import { LeagueTableView } from '@app/types';

export interface ClubNameReference {
  name: string;
  clubId: string | null;
}

const MOVEMENT_TEAM_PREVIEW_LIMIT = 4;

@Component({
  selector: 'app-season-summary-card',
  templateUrl: './season-summary-card.html',
  styleUrl: './season-summary-card.scss',
  imports: [CommonModule, RouterLink],
})
export class SeasonSummaryCardComponent implements OnChanges {
  store = inject(LeagueStore);
  @Input() tableData: LeagueTableView[] = [];
  @Input() showHeading = true;

  champion?: ClubNameReference;
  topScoringTeam?: ClubNameReference;
  bestDefense?: ClubNameReference;
  avgGoalsPerGame?: number;
  promotedTeams: ClubNameReference[] = [];
  relegatedTeams: ClubNameReference[] = [];
  promotedExpanded = false;
  relegatedExpanded = false;

  ngOnChanges(): void {
    this.promotedExpanded = false;
    this.relegatedExpanded = false;
    // Keep withdrawn clubs in the standings, but don't count them as record holders.
    const eligible = this.tableData.filter((team) => team.played > 0);
    this.champion = this.tableEntryReference(eligible.slice().sort((a, b) => a.pos - b.pos)[0]);
    this.topScoringTeam = this.tableEntryReference(
      eligible.slice().sort((a, b) => b.goalsFor - a.goalsFor)[0]
    );
    this.bestDefense = this.tableEntryReference(
      eligible.slice().sort((a, b) => a.goalsAgainst - b.goalsAgainst)[0]
    );

    const totalGoals = eligible.reduce((sum, team) => sum + team.goalsFor, 0);
    // Each fixture appears in both clubs' played totals.
    const fixtures = this.tableData.reduce((sum, team) => sum + team.played, 0) / 2;
    this.avgGoalsPerGame = fixtures > 0 ? Number((totalGoals / fixtures).toFixed(2)) : undefined;

    if (!this.tableData.length) {
      this.promotedTeams = [];
      this.relegatedTeams = [];
      return;
    }
    const { season, tier } = this.tableData[0];
    const { promoted, relegated } = this.store.getPromotionRelegationInfo(season, tier);
    this.promotedTeams = promoted.map((team) => ({
      name: team.name,
      clubId: team.clubIds[0] ?? null,
    }));
    this.relegatedTeams = relegated.map((team) => ({
      name: team.name,
      clubId: team.clubIds[0] ?? null,
    }));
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

  togglePromotedExpanded() {
    this.promotedExpanded = !this.promotedExpanded;
  }

  toggleRelegatedExpanded() {
    this.relegatedExpanded = !this.relegatedExpanded;
  }

  private tableEntryReference(entry: LeagueTableView | undefined): ClubNameReference | undefined {
    if (!entry) return undefined;
    return {
      name: entry.teamName,
      clubId: entry.clubId,
    };
  }
}
