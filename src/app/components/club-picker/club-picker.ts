import { Component, computed, input, output, signal } from '@angular/core';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import type { Team } from '@app/store/league.models';
import { normalizeClubSearchText } from '@app/utils/club-aliases';
import { normalizeClubSearch } from '@app/utils/club-search';

interface ClubOption extends Team {
  label: string;
}

@Component({
  selector: 'app-club-picker',
  imports: [MatAutocompleteModule],
  template: `
    <label class="app-search-field">
      <span>{{ label() }}</span>
      <input
        #field
        type="text"
        placeholder="Search by club name"
        autocomplete="off"
        [value]="displayValue()"
        [attr.aria-invalid]="error() ? 'true' : null"
        [attr.aria-describedby]="error() ? errorId() : null"
        [matAutocomplete]="options"
        (focus)="field.select()"
        (input)="query.set(field.value)"
      />
    </label>
    @if (error()) {
      <p role="alert" [id]="errorId()">{{ error() }}</p>
    }
    <mat-autocomplete
      #options="matAutocomplete"
      class="app-club-options"
      autoActiveFirstOption
      [displayWith]="clubName"
      (optionSelected)="selectClub($event.option.value)"
      (closed)="closeSearch(field)"
    >
      @for (club of matches(); track club.id) {
        <mat-option [value]="club">{{ club.label }}</mat-option>
      } @empty {
        <mat-option disabled>No matching clubs</mat-option>
      }
    </mat-autocomplete>
  `,
})
export class ClubPicker {
  readonly label = input.required<string>();
  readonly clubs = input.required<readonly ClubOption[]>();
  readonly selectedClub = input<ClubOption | null>(null);
  readonly unresolvedName = input('');
  readonly error = input('');
  protected readonly errorId = computed(() => this.label().replaceAll(' ', '-') + '-error');
  protected readonly displayValue = computed(
    () => this.selectedClub()?.name ?? this.unresolvedName()
  );
  readonly clubSelected = output<Team>();

  protected readonly query = signal<string | null>(null);
  private optionChosen = false;
  protected readonly matches = computed(() => {
    const input = this.query();
    const selected = this.selectedClub();
    // Material activates the first option. Keep the current club there until editing starts.
    if (input === null && selected) {
      return [selected, ...this.clubs().filter((club) => club.id !== selected.id)];
    }
    const query = normalizeClubSearch(input ?? '');
    return query
      ? this.clubs().filter((club) => normalizeClubSearchText(club.name).includes(query))
      : this.clubs();
  });

  protected clubName(club: Team | null): string {
    return club?.name ?? '';
  }

  protected selectClub(club: Team) {
    this.optionChosen = true;
    if (club.id !== this.selectedClub()?.id) this.clubSelected.emit(club);
  }

  protected closeSearch(field: HTMLInputElement) {
    if (!this.optionChosen) field.value = this.displayValue();
    this.optionChosen = false;
    this.query.set(null);
  }
}
