import { clubSearchMatcher, normalizeClubSearch, suggestClubNames } from './club-search';

describe('club search', () => {
  it('normalizes unique nicknames without picking a winner for a shared nickname', () => {
    expect(normalizeClubSearch('  The  FOXES ')).toBe('leicester city');
    expect(normalizeClubSearch('Man U')).toBe('manchester united');
    expect(normalizeClubSearch('Magpies')).toBe('magpies');
    expect(normalizeClubSearch('The Wednesday')).toBe('the wednesday');
  });

  it('keeps direct name matches alongside nickname matches', () => {
    const matches = clubSearchMatcher('The Magpies');
    expect(matches('The Magpies FC')).toBe(true);
    expect(matches('Notts County')).toBe(true);
    expect(matches('Newcastle United')).toBe(true);
    expect(matches('Newcastle Town')).toBe(false);
  });

  it('suggests names for partial and misspelled nicknames without matching them automatically', () => {
    expect(suggestClubNames('the gunn')).toEqual(['Arsenal']);
    expect(suggestClubNames('Foxs')).toEqual(['Leicester City']);
    expect(suggestClubNames('Foxse')).toEqual(['Leicester City']);
    expect(suggestClubNames('Fooxes')).toEqual(['Leicester City']);
    expect(suggestClubNames('Foxez')).toEqual(['Leicester City']);
    expect(suggestClubNames('Magpie')).toContain('Notts County');
    expect(suggestClubNames('Magpie')).toContain('Newcastle United');
    expect(suggestClubNames('zzzzz')).toEqual([]);
    expect(suggestClubNames('ma')).toEqual([]);
    expect(clubSearchMatcher('Foxs')('Leicester City')).toBe(false);
  });
});
