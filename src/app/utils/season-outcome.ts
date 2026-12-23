import type { LeagueTableEntry } from '@app/store/league.models';

type Outcome = Pick<
  LeagueTableEntry,
  'outcomeStatus' | 'wasRelegated' | 'wasReprieved' | 'wasPromoted' | 'wasReElected'
>;

// A relegation place and the final disposition are separate archive fields.
export function isReprieved(row: Pick<Outcome, 'wasReprieved' | 'outcomeStatus'>): boolean {
  return row.wasReprieved || row.outcomeStatus === 'reprieved';
}

export function isRelegated(
  row: Pick<Outcome, 'wasRelegated' | 'wasReprieved' | 'outcomeStatus'>
): boolean {
  return row.wasRelegated && !isReprieved(row);
}

export function outcomeLabel(row: Outcome): string | null {
  if (isReprieved(row)) return 'Reprieved';
  if (row.outcomeStatus) {
    const text = row.outcomeStatus.replace(/-/g, ' ').replace('re election', 're-election');
    return text.charAt(0).toUpperCase() + text.slice(1);
  }
  if (row.wasPromoted) return 'Promoted';
  if (row.wasRelegated) return 'Relegated';
  if (row.wasReElected) return 'Re-elected';
  return null;
}
