// Token Radar: the entrypoint (Node 22, standard library only).
//
// What this file does, in order:
//   1. Reads the sealed DefiLlama snapshot, from /input/snapshot.json by
//      default, or from wherever --input points (a snapshot file or the
//      directory that holds one).
//   2. Scores every pre-token protocol with the radar-2 model in
//      lib/model.ts, producing the ranked board.
//   3. Writes board.json and data.js into the output directory, copies
//      dashboard/ and screenshots/ there, and writes dossier.json last —
//      the dossier is rebuilt from the output directory by the judge, so
//      it has to be the final write.
//   4. Prints a two-line summary of what was scored and written.
//
// The dashboard itself is a static page (dashboard/index.html,
// dashboard/app.css, dashboard/app.js). It needs no network: it reads
// data.js, which step 3 writes from the same board the page shows.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for
// /output. To run it here:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
//
// The gate's own caps live in reference/gate.json. The text cap shapes the
// dossier's size; the screenshot cap refuses a board with too few images.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

// Where this file lives, so the dashboard and screenshots copy from the
// repository no matter which directory the command runs in.
const repoRoot = fileURLToPath(new URL('.', import.meta.url));

// Caps the gate enforces on the dossier we hand in.
const DOSSIER_TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_LIMITS = { max: 4, max_bytes: 524_288 };
const DOSSIER_DASHBOARD_LIMITS = { max_files: 400, max_bytes: 4_194_304 };
const SCREENSHOT_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;
const MIN_SCREENSHOTS = 3;

// Pulls `--name value` or `--name=value` out of the process arguments,
// falling back when the flag is absent entirely.
function flagValue(name: string, fallback: string): string {
  const argv = process.argv;
  const spaced = argv.indexOf(`--${name}`);
  if (spaced >= 0 && spaced + 1 < argv.length) return argv[spaced + 1]!;
  const joined = argv.find((part) => part.startsWith(`--${name}=`));
  if (joined === undefined) return fallback;
  return joined.slice(name.length + 3);
}

function fail(message: string, code: number): never {
  process.stderr.write(`token radar: ${message}\n`);
  process.exit(code);
}

// --- Inputs ---------------------------------------------------------------

const inputGiven = flagValue('input', '/input');
const snapshotPath = inputGiven.endsWith('.json') ? inputGiven : join(inputGiven, 'snapshot.json');
if (!existsSync(snapshotPath)) {
  fail(`no snapshot at ${snapshotPath}: pass --input <snapshot.json|directory> or mount the sealed /input`, 2);
}
const outputDir = flagValue('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(readFileSync(snapshotPath, 'utf8'));
const { board, radar } = buildRadar(snapshot);
const boardProblem = boardIssue(board, snapshot);
if (boardProblem !== null) {
  fail(`the model wrote a board the gate refuses: ${boardProblem}`, 1);
}

// --- Outputs --------------------------------------------------------------

mkdirSync(outputDir, { recursive: true });
writeFileSync(join(outputDir, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
writeFileSync(join(outputDir, 'data.js'), dataScript(radar));

// Copies one directory's regular files into `destination`, skipping hidden
// names, and returns the names it copied.
function copyDirectory(source: string, destination: string): string[] {
  if (!existsSync(source)) return [];
  mkdirSync(destination, { recursive: true });
  const copied: string[] = [];
  for (const entry of readdirSync(source)) {
    if (entry.startsWith('.')) continue;
    const from = join(source, entry);
    if (!statSync(from).isFile()) continue;
    copyFileSync(from, join(destination, entry));
    copied.push(entry);
  }
  return copied;
}

copyDirectory(join(repoRoot, 'dashboard'), join(outputDir, 'dashboard'));
const screenshots = copyDirectory(join(repoRoot, 'screenshots'), join(outputDir, 'screenshots'));
if (screenshots.length < MIN_SCREENSHOTS) {
  fail(
    `screenshots/ holds ${screenshots.length} image${screenshots.length === 1 ? '' : 's'}: hand in 3, the board, a detail view and a filtered view`,
    1,
  );
}
for (const shot of screenshots) {
  if (!SCREENSHOT_NAME.test(shot)) {
    fail(`screenshots/${shot}: a name is letters, digits and . _ -, 1 to 128 characters`, 1);
  }
}

// The dossier is written last: the scorer rebuilds it from this output
// directory and compares bytes, so nothing may change after this write.
writeFileSync(
  join(outputDir, 'dossier.json'),
  buildDossier(outputDir, {
    text_max_bytes: DOSSIER_TEXT_MAX_BYTES,
    screenshots: SCREENSHOT_LIMITS,
    dashboard: DOSSIER_DASHBOARD_LIMITS,
  }),
);

process.stdout.write(
  `token radar: ${snapshot.protocols.length} protocols, ${snapshot.watchlist.length} on the watchlist, ${board.length} rows scored (${radar.early_size} early, ${radar.live_size} live set aside)\n` +
    `token radar: wrote ${join(outputDir, 'board.json')}, ${join(outputDir, 'data.js')}, ${join(outputDir, 'dashboard')} (3 files), ${join(outputDir, 'screenshots')} (${screenshots.length} images) and ${join(outputDir, 'dossier.json')}\n`,
);
