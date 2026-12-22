import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

describe('GitHub Pages route entry points', () => {
  const script = 'scripts/dev/write-pages-routes.mjs';
  const shell = '<base href="/"><app-root></app-root><script src="main-HASH.js"></script>';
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
      expect(readFileSync(join(output, directory, 'index.html'), 'utf8')).toBe(shell);
    }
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
      expect(readFileSync(join(output, 'leagues', key, 'deep-stats', 'index.html'), 'utf8')).toBe(
        shell
      );
    }
  });

  it('rejects club IDs that are not a single path segment', () => {
    writeFileSync(join(output, 'assets', 'club-metadata.json'), '{"clubs":{"../outside":{}}}');
    const result = spawnSync(process.execPath, [script, output], { encoding: 'utf8' });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Invalid club route segment');
  });
});
