import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

describe('GitHub Pages route entry points', () => {
  const script = 'scripts/dev/write-pages-routes.mjs';
  const title = '<title>FootyStats</title>';
  const shell = title + '<base href="/"><app-root></app-root><script src="main-HASH.js"></script>';
  let output: string;
  const generatePages = () => execFileSync(process.execPath, [script, output]);

  beforeEach(() => {
    output = mkdtempSync(join(tmpdir(), 'footy-pages-'));
    mkdirSync(join(output, 'assets'));
    writeFileSync(join(output, 'index.html'), shell);
    writeFileSync(join(output, 'assets', 'seasons.json'), '{"seasons":{"2025":{"tier7":{}}}}');
  });

  afterEach(() => {
    rmSync(output, { recursive: true, force: true });
  });

  it('serves archive pages and profiles, including club IDs with spaces', () => {
    writeFileSync(join(output, 'assets', 'club-metadata.json'), '{"clubs":{"aston villa":{}}}');
    generatePages();

    expect(readFileSync(join(output, '404.html'), 'utf8')).toBe(shell);
    for (const directory of [
      'tables',
      'system',
      'movement',
      'rivalries',
      'teams',
      'teams/aston villa',
      'teams/aston villa/deep-stats',
      'teams/aylesbury united',
      'teams/bangor city',
      'teams/bromsgrove rovers/deep-stats',
      'leagues/tier7',
      'leagues/tier7/deep-stats',
    ]) {
      const page = readFileSync(join(output, directory, 'index.html'), 'utf8');
      expect(page).toContain(shell.slice(title.length));
      expect(page).toContain('property="og:image"');
      expect(page).toContain('name="description"');
    }
  });

  it('escapes names, gives clubs and leagues distinct previews and keeps query fallbacks neutral', () => {
    writeFileSync(
      join(output, 'assets', 'club-metadata.json'),
      JSON.stringify({ clubs: { test: { canonicalName: 'A & B <United> "FC"' } } })
    );
    generatePages();
    const html = (route: string) => readFileSync(join(output, route, 'index.html'), 'utf8');
    expect(html('teams/test')).toContain('A &amp; B &lt;United&gt; &quot;FC&quot; · Club profile');
    expect(html('teams/test')).not.toContain('<United>');
    expect(html('leagues/tier7')).toContain('Sixth tier South · League profile');
    expect(html('tables')).toContain('<title>League tables | FootyStats</title>');
    expect(html('')).toContain('https://footy.dsteele.dev/share-card.png');
  });

  it('publishes the South slot and named division routes when only nested tables ship', () => {
    writeFileSync(join(output, 'assets', 'club-metadata.json'), '{"clubs":{}}');
    const divisions = (keys: string[]) =>
      keys.map((divisionKey) => ({ metadata: { divisionKey } }));
    writeFileSync(
      join(output, 'assets', 'seasons.json'),
      JSON.stringify({
        seasons: {
          1921: { tier3: { divisions: divisions(['north', 'south']) } },
          1979: { tier6: { divisions: divisions(['northern-premier', 'southern-midland']) } },
          2025: { tier6: { divisions: divisions(['north', 'south']) } },
        },
      })
    );
    generatePages();
    for (const key of ['tier4', 'tier7', 'tier6-northern-premier', 'tier6-southern-midland']) {
      expect(
        readFileSync(join(output, 'leagues', key, 'deep-stats', 'index.html'), 'utf8')
      ).toContain(shell.slice(title.length));
    }
  });

  it('rejects club IDs that are not a single path segment', () => {
    writeFileSync(join(output, 'assets', 'club-metadata.json'), '{"clubs":{"../outside":{}}}');
    const result = spawnSync(process.execPath, [script, output], { encoding: 'utf8' });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Invalid club route segment');
  });
});
