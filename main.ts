// Pre-Token Radar entrypoint.
//
// Reads the sealed DefiLlama snapshot, prices every protocol that records
// no token against the traded peers in its category (lib/model.ts), and
// writes the four things the gate checks:
//   /output/board.json      the ranked board with a farm plan per row
//   /output/dashboard/      the static page, plus z-data.js beside it
//   /output/screenshots/    board, detail and filtered views
//   /output/dossier.json    buildDossier's byte-exact dossier of the above
//
// In the grader the snapshot is /input/snapshot.json and the output is
// /output. Locally:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts \
//   --input ../input/snapshot.json
// The run is deterministic: same snapshot in, same bytes out, twice.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildBoard, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && process.argv[at + 1]) return process.argv[at + 1]!;
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`));
  return eq ? eq.slice(name.length + 3) : fallback;
}

const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`pre-token radar: no snapshot at ${inputFile}\n`);
  process.exit(1);
}
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
const board = buildBoard(snapshot);

// The board: meta and comparables ride along as extra keys; rows carry the
// gate's five fields plus the working behind each number.
mkdirSync(out, { recursive: true });
writeFileSync(
  join(out, 'board.json'),
  JSON.stringify({ meta: board.meta, comps: board.comps, rows: board.rows }, null, 1) + '\n',
);

// The page: copy dashboard/ as shipped, then drop the compact data beside
// it. z-data.js sorts last in the dossier's source text, so the page's own
// code is shown whole before the data rows begin.
const dashOut = join(out, 'dashboard');
mkdirSync(dashOut, { recursive: true });
for (const name of readdirSync(join(here, 'dashboard')).sort()) {
  copyFileSync(join(here, 'dashboard', name), join(dashOut, name));
}
writeFileSync(join(dashOut, 'z-data.js'), dataScript(board));

const shotsOut = join(out, 'screenshots');
mkdirSync(shotsOut, { recursive: true });
for (const name of readdirSync(join(here, 'screenshots')).sort()) {
  if (!name.startsWith('.')) copyFileSync(join(here, 'screenshots', name), join(shotsOut, name));
}

// Last, because the scorer rebuilds it from /output and compares bytes.
writeFileSync(join(out, 'dossier.json'), buildDossier(out, { text_max_bytes: 65536 }));

const top = board.rows[0]!;
process.stdout.write(
  `pre-token radar: ${board.rows.length} rows, watchlist ` +
    `${board.meta.watchlist_covered}/${board.meta.watchlist_total} covered, ` +
    `#1 ${top.name} at $${top.implied_value_usd.toLocaleString('en-US')} implied\n`,
);
