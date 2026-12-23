import { getWartimeSuspensionLabelForSpan } from './wartime-suspensions';

export interface ClubObservedNamePeriod {
  name: string;
  startSeason: number;
  endSeason: number;
}

export interface ClubDisplayNamePeriod extends ClubObservedNamePeriod {
  omittedRanges: {
    fromSeason: number;
    toSeason: number;
    reason: string;
    isOfficialSuspension: boolean;
  }[];
}

export interface ClubDerivedGap {
  fromSeason: number;
  toSeason: number;
  reason: string;
  isOfficialSuspension: boolean;
}

export function buildClubDisplayNamePeriods(
  periods: readonly ClubObservedNamePeriod[]
): ClubDisplayNamePeriod[] {
  return periods
    .slice()
    .sort((a, b) => a.startSeason - b.startSeason || a.name.localeCompare(b.name))
    .map((period) => ({ ...period, omittedRanges: [] }));
}

export function buildClubDerivedGaps(periods: readonly ClubObservedNamePeriod[]): ClubDerivedGap[] {
  const sortedPeriods = periods
    .slice()
    .sort((a, b) => a.startSeason - b.startSeason || a.name.localeCompare(b.name));

  return sortedPeriods
    .slice(0, -1)
    .map((period, index) => {
      const nextPeriod = sortedPeriods[index + 1];
      const fromSeason = period.endSeason + 1;
      const toSeason = nextPeriod.startSeason - 1;
      const suspensionLabel = getWartimeSuspensionLabelForSpan(fromSeason, toSeason);

      return {
        fromSeason,
        toSeason,
        reason: suspensionLabel ?? 'No table in this archive',
        isOfficialSuspension: Boolean(suspensionLabel),
      };
    })
    .filter((gap) => gap.fromSeason <= gap.toSeason);
}
