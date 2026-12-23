import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const output =
  process.argv[2] ?? fileURLToPath(new URL('../../dist/footy-stats/browser/', import.meta.url));
const [metadata, archive] = await Promise.all(
  ['club-metadata.json', 'seasons.json'].map(async (name) =>
    JSON.parse(await readFile(join(output, 'assets', name), 'utf8'))
  )
);

const routes = new Map([
  [
    'tables',
    [
      'League tables',
      'Browse English football standings by season and competition, from 1888/89 to the latest archived season.',
    ],
  ],
  [
    'system',
    [
      'League system history',
      'See how the English football pyramid and its regional divisions changed over time.',
    ],
  ],
  [
    'movement',
    [
      'Club movement explorer',
      'Trace promotions and relegations and compare club paths through the English football pyramid.',
    ],
  ],
  [
    'rivalries',
    [
      'Compare clubs',
      'Compare English clubs by league finish, points and division across the seasons they shared.',
    ],
  ],
  [
    'teams',
    [
      'Club directory',
      'Find an English football club by name or nickname and explore its history and league finishes.',
    ],
  ],
]);
const tierNames = new Map([
  ['tier1', 'Top flight'],
  ['tier2', 'Second tier'],
  ['tier3', 'Third tier'],
  ['tier4', 'Fourth tier'],
  ['tier5', 'Fifth tier'],
  ['tier6', 'Sixth tier North'],
  ['tier7', 'Sixth tier South'],
]);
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
      else {
        const route = key + '-' + id;
        tiers.add(route);
        tierNames.set(
          route,
          division.metadata.title?.replace(/ table$/, '') || id.replaceAll('-', ' ')
        );
      }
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
  const name =
    metadata.clubs[clubId]?.canonicalName || clubId.replace(/\b\w/g, (c) => c.toUpperCase());
  routes.set(`teams/${clubId}`, [
    `${name} · Club profile`,
    `Explore ${name} league finishes, promotions, relegations and club history.`,
  ]);
  routes.set(`teams/${clubId}/deep-stats`, [
    `${name} · Club stats`,
    `Explore ${name} season records, points, goals and league performance by tier.`,
  ]);
}

for (const tier of tiers) {
  const name = tierNames.get(tier) || tier;
  routes.set(`leagues/${tier}`, [
    `${name} · League profile`,
    `Explore ${name} history, including title races, promoted clubs and season records.`,
  ]);
  routes.set(`leagues/${tier}/deep-stats`, [
    `${name} · League stats`,
    `Compare ${name} club records, season margins and movement between divisions.`,
  ]);
}

const shell = await readFile(join(output, 'index.html'), 'utf8');
function escapeHtml(text) {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

// Crawlers see this before Angular starts. Query selections are only known in the browser.
function withPreview([heading, summary]) {
  const title = escapeHtml(heading + ' | FootyStats');
  const description = escapeHtml(summary);
  return shell.replace(
    /<title>.*?<\/title>/,
    () => `<title>${title}</title>
    <meta name="description" content="${description}">
    <meta property="og:title" content="${title}">
    <meta property="og:description" content="${description}">
    <meta property="og:site_name" content="FootyStats">
    <meta property="og:type" content="website">
    <meta property="og:image" content="https://footy.dsteele.dev/share-card.png">
    <meta property="og:image:alt" content="FootyStats · English football archive">
    <meta name="twitter:card" content="summary_large_image">`
  );
}

for (const [route, preview] of routes) {
  const directory = join(output, route);
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, 'index.html'), withPreview(preview));
}

await writeFile(
  join(output, 'index.html'),
  withPreview([
    'English football archive',
    'Explore English football league tables, club records and promotions since 1888.',
  ])
);
await writeFile(join(output, '404.html'), shell);
console.log(`Wrote GitHub Pages entry points for ${routes.size} archive routes.`);
