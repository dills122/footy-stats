import { normalizeClubSearchText } from './club-aliases';

// Search terms only. Keep historical club names and route IDs intact.
const nicknames = new Map<string, string[]>([
  ['man u', ['Manchester United']],
  ['man utd', ['Manchester United']],
  ['man united', ['Manchester United']],
  ['man city', ['Manchester City']],
  ['qpr', ['Queens Park Rangers']],
  ['mk dons', ['Milton Keynes Dons']],
  ['spurs', ['Tottenham Hotspur']],
  ['wolves', ['Wolverhampton Wanderers']],
  ['gunners', ['Arsenal']],
  ['foxes', ['Leicester City']],
  [
    'magpies',
    ['Chorley', 'Dorchester Town', 'Maidenhead United', 'Newcastle United', 'Notts County'],
  ],
]);

export function normalizeClubSearch(value: string): string {
  const term = normalizeClubSearchText(value);
  const names = nicknames.get(term.replace(/^the /, ''));
  return names?.length === 1 ? normalizeClubSearchText(names[0]) : term;
}

export function clubSearchMatcher(value: string): (name: string) => boolean {
  const term = normalizeClubSearchText(value);
  const names = nicknames.get(term.replace(/^the /, ''))?.map(normalizeClubSearchText);
  return (name) => {
    const normalized = normalizeClubSearchText(name);
    return normalized.includes(term) || !!names?.includes(normalized);
  };
}

export function suggestClubNames(value: string): string[] {
  const term = normalizeClubSearchText(value).replace(/^the /, '');
  if (term.length < 3 || nicknames.has(term)) return [];

  const suggestions = new Set<string>();
  for (const [nickname, names] of nicknames) {
    if (nickname.startsWith(term) || oneEditApart(term, nickname)) {
      names.forEach((name) => suggestions.add(name));
    }
  }
  return [...suggestions];
}

function oneEditApart(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  // Skip a single insertion, deletion, substitution or adjacent swap at the first mismatch.
  if (a.length > b.length) return a.slice(i + 1) === b.slice(i);
  if (b.length > a.length) return a.slice(i) === b.slice(i + 1);
  return (
    a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2))
  );
}
