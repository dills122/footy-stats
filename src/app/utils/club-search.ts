import { normalizeClubSearchText } from './club-aliases';

const nicknames = new Map([
  ['man utd', 'manchester united'],
  ['man united', 'manchester united'],
  ['man city', 'manchester city'],
  ['spurs', 'tottenham hotspur'],
  ['wolves', 'wolverhampton wanderers'],
  ['gunners', 'arsenal'],
  ['the gunners', 'arsenal'],
]);

/** Search terms only. Keep historical club names and route IDs intact. */
export function normalizeClubSearch(value: string): string {
  const term = normalizeClubSearchText(value);
  return nicknames.get(term) ?? term;
}
