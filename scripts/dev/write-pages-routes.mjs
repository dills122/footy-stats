import { copyFile, mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const output =
  process.argv[2] ?? fileURLToPath(new URL('../../dist/footy-stats/browser/', import.meta.url));
const [metadata, archive] = await Promise.all(
  ['club-metadata.json', 'seasons.json'].map(async (name) =>
    JSON.parse(await readFile(join(output, 'assets', name), 'utf8'))
  )
);

const routes = ['tables', 'system', 'movement', 'rivalries', 'teams'];
const tiers = new Set();
for (const season of Object.values(archive.seasons)) {
  for (const [key, table] of Object.entries(season)) {
    if (!/^tier\d+$/.test(key)) continue;
    if (!table.divisions?.length) tiers.add(key);
    for (const division of table.divisions ?? []) {
      const id = division.metadata?.divisionKey;
      if (typeof id !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) {
        throw new Error('Invalid archive division key');
      }
      const regional = key === 'tier3' || key === 'tier6';
      if (regional && id === 'north') tiers.add(key);
      else if (regional && id === 'south') tiers.add(key === 'tier3' ? 'tier4' : 'tier7');
      else tiers.add(key + '-' + id);
    }
  }
}

// Preserve URLs already shared from browser-updated archives while the bundled
// archive lags behind. These paths only serve the shell, never synthetic records.
const publishedClubPaths = [
  'aylesbury united',
  'bangor city',
  'bromsgrove rovers',
  'canvey island',
  'dagenham',
  'droylsden',
  'enfield',
  'farnborough town',
  'fisher athletic',
  'frickley athletic',
  'grays athletic',
  'hayes',
  'hayes and yeading united',
  'hednesford town',
  'histon',
  'hyde united',
  'kingstonian',
  'leek town',
  'leigh genesis',
  'lewes',
  'margate',
  'merthyr tydfil',
  'nuneaton borough',
  'redbridge forest',
  'redditch united',
  'runcorn fc halton',
  'stafford rangers',
  'telford united',
  'trowbridge town',
  'witton albion',
  'worcester city',
];
for (const clubId of new Set([...Object.keys(metadata.clubs), ...publishedClubPaths])) {
  if (!clubId || clubId === '.' || clubId === '..' || /[/\\]/.test(clubId)) {
    throw new Error(`Invalid club route segment: ${JSON.stringify(clubId)}`);
  }
  routes.push(`teams/${clubId}`, `teams/${clubId}/deep-stats`);
}

for (const tier of tiers) {
  routes.push(`leagues/${tier}`, `leagues/${tier}/deep-stats`);
}

// The server serves the same Angular shell at each path and leaves its query string intact.
for (const route of routes) {
  const directory = join(output, route);
  await mkdir(directory, { recursive: true });
  await copyFile(join(output, 'index.html'), join(directory, 'index.html'));
}

// A newer browser override can also expose paths unknown at build time.
await copyFile(join(output, 'index.html'), join(output, '404.html'));

console.log(`Wrote GitHub Pages entry points for ${routes.length} archive routes.`);
