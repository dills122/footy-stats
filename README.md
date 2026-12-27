# FootyStats

FootyStats is an English football archive for exploring historical league tables,
club records, tier movement, and long-range promotion/relegation patterns.

Running site: [FootyStats](https://footy.dsteele.dev/)

## What You Can Explore

- Historical standings by season and competition. On mobile, open **Show presets** for shortcuts
  and **Season overview** for the summary. Report issues from **Table tools** and include the
  club for a row-specific issue. The page URL remembers the selected table. From a Premier League
  table, open **Premier League records** to explore the era starting in 1992/93.
- Search by name or nickname, including Spurs, Wolves, Foxes and Man Utd. Shared nicknames
  like Magpies return several clubs. Use the directory’s letter and category filters to narrow the results.
- Club overview pages with season history, movement, and performance milestones. **View
  season-by-season data** goes directly to the club’s season rows in Deep Stats. Choose
  **Flag issue** in Recent Seasons to open a report with the club, competition and season filled in.
- League/tier overview pages with movement leaders, close seasons, notable marks, and churn.
- Club and league profiles offer exports under **Tools**. Their deep stats pages also offer
  **Print** in the same menu. Use **Jump to** on league stats pages to reach a section directly.
  **Back to overview** restores the era you selected before opening all-time league stats.
- League system history includes links to the tables for each era. Share the page URL to
  reopen the selected era.
- Movement explorer presets for comparing club paths through the pyramid, with a **Season data**
  view for the chart records. Shared movement links use club names to keep the selection stable
  across archive updates. Links also preserve the selected season and Events mode. Older numeric
  links resolve against the archive in the browser. Try **Follow Wrexham’s rise** on the home page
  to see three consecutive promotions. In Movement, press Enter to add a single exact club match.
- Rivalry comparisons with searchable club pickers, a scorecard, and expandable shared season
  records. Choose a season and share the page URL to reopen the same pair and chart selection.
  For example, `/rivalries/?first=Manchester%20United&second=Manchester%20City&chart=points&season=1891`
  restores 1891 in the points gap chart.
- On interactive charts, tap a year or choose a season below the chart. **View season data**
  moves focus to the matching record.
- Print-friendly table, club, league, and deep-stat views.
- In-app data issue reporting for specific pages, clubs, seasons, or tables.

## How the site reads the archive

Standings and their downloads follow the archived `pos`, including gaps and ties.
The site keeps the supplied points, goals and outcome flags. A missing goal difference
stays unavailable. Zero-game entries stay in the standings and table-size comparisons,
but cannot win performance awards. First place describes a recorded position. It does
not certify that the competition awarded a title.

The site calculates summaries such as points per game, shared records and gaps between
placed clubs. Equal points alone do not identify the deciding rule. Promotion and
relegation comparisons describe adjacent positions. A recorded reprieve takes precedence
over a relegation marker in movement totals. Both flags remain available in table exports.

The club counter and directory count distinct club identities. Search includes historical
names, QPR and MK Dons. Active status comes from club metadata. Where multiple clubs
shared a name, Movement and Compare offer earlier identities by their recorded years.
A plain-name link resolves to the most recent namesake. Profile URLs use the archive
dictionary key. Where that differs from the generated ID, exports distinguish the route
key from `sourceClubId`.

Run `pnpm test --runInBand league-tables-viewer.spec.ts` after an archive update to
compare the viewer and export fields with every bundled standings row.

## Data Updates

The app ships with JSON data in `src/assets`, then checks
[`footy-data-kit`](https://github.com/dills122/footy-data-kit) releases for newer archive data.

Archive notices appear above the footer. When newer data is available, **Refresh data**
installs it in the browser. A saved copy is used only while it is newer than the shipped
archive. Successful update checks are cached for an hour. When GitHub limits requests,
the archive remains available and the browser waits until the reset time before retrying.

- release metadata is read from GitHub's API;
- data files are downloaded from tagged `raw.githubusercontent.com` URLs;
- downloaded files are verified against Git blob checksums from the release tag;
- verified data is stored locally as a browser override;
- the shipped JSON remains the fallback.

**Use original data** restores the bundled archive, including after you reload the site.
The reader accepts both the original flat tables and parallel competitions grouped under
`divisions`. It checks the structure before saving a new archive. North and South keep their
existing table URLs. Earlier named competitions use the division key, for example
`/tables?season=1979&tier=tier6-northern-premier`. Each competition has its own standings.
Promotions from parallel divisions feed the same parent level. Historical profiles group
both regional Third Divisions at the third level, with each division retaining its own races
and table links. Performance records exclude clubs with no games played. The original rows
remain in the standings.

**Not now** remembers the dismissed release in this browser. A newer release will prompt again.

This keeps the site static-host friendly while still allowing newer verified data to be used
without redeploying the app.

The Pages build writes profile and deep stats entry points for bundled clubs and previously
shared club paths. It also writes the app shell as `404.html` so newer links can open the
app even when the host returns a 404 status. If the active archive lacks a matching club,
the page offers a directory search.

Shipped data is also refreshed by the `Data Update` GitHub Actions workflow. It runs on
Monday and Thursday, can be started manually, and opens or updates a review PR when
`footy-data-kit` publishes data that changes `src/assets/seasons.json` or
`src/assets/club-metadata.json`. The importer also records the shipped release tag,
generation time and source revision in `src/app/store/services/shipped-data.json`.
Include that file with future archive updates so browsers can identify the active release.

The workflow expects a repository secret named `DATA_UPDATE_PR_TOKEN`. Use a fine-grained
token for this repository with contents read/write and pull request read/write access so
the generated branch and PR behave like a normal contributor update and trigger regular CI.
If unauthenticated upstream API limits become a problem, add `FOOTY_DATA_KIT_TOKEN` as a
separate optional token for reading `footy-data-kit` releases.

Run the importer locally with:

```bash
pnpm data:update
```

To import a specific upstream release locally:

```bash
FOOTY_DATA_KIT_RELEASE_TAG=v0.8.2 pnpm data:update
```

## Getting Started

```bash
nvm use
pnpm install
pnpm start
```

The dev server runs at `http://localhost:4200/` by default.

## Useful Commands

```bash
pnpm start        # local dev server
pnpm test         # Jest test suite
pnpm test:watch   # Jest watch mode
pnpm lint         # ESLint
pnpm build        # production build
pnpm build:pages  # production build with GitHub Pages entry points
pnpm build:review # PR preview build using the bundled archive
```

## Pull request previews

Production is deployed to GitHub Pages. The Render static site in `render.yaml` is for review
only. Once the Blueprint is connected, apply the `render-preview` label to a PR and open
**View deployment** on GitHub. New pushes update the same preview, and closing or merging the PR
removes it.

The Pages build publishes Angular entry points for the archive routes and the bundled club and
league profiles. Each generated page has a title, description and share card before
JavaScript loads. Query-based links get a general preview for their page. Direct links such as `/tables/?season=1888&tier=tier1` load over HTTP 200.
GitHub Pages redirects the slashless form to the same path with a trailing slash and keeps the
query string. A profile that exists only in a browser-local data override gets an entry point
when its archive data ships in a Pages build.

Review builds use the bundled archive and disable data-report submissions. Use
`/review-build.json` on the preview URL to verify which commit is deployed. The Render rewrite
lets reviewers reload deep links such as `/tables?season=1888&tier=tier1`.

## AI Central Context

This repo uses AI Central steering and local Codex skill links.

Tracked files:

- `AGENTS.md`
- `.codex/steering/repository-steering.md`
- `.codex/steering/testing-quality-gates-steering.md`

Ignored local links:

- `.codex/skills/`
- linked shared steering under `.codex/steering/`

Refresh local symlinks with:

```bash
pnpm codex:links
```

By default this expects AI Central at `../ai-central` relative to this repository. Set
`AI_CENTRAL_HOME` if your checkout lives somewhere else.
