// Capital-efficiency launch radar — entrypoint (Node 22, stdlib only).
//
// Reads the sealed snapshot (/input/snapshot.json, or --input <file|dir>),
// builds the efficiency board with lib/model.ts, writes /output/board.json
// and /output/data.js, copies dashboard/ and screenshots/ into /output, and
// finishes with /output/dossier.json from the vendored make.fun library.
// Deterministic: same snapshot in, same bytes out. No network anywhere.
//
// Local run:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildBoard, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const root = fileURLToPath(new URL('.', import.meta.url));

function flag(name: string, fallback: string): string {
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === `--${name}` && argv[i + 1]) return argv[i + 1]!;
    if (argv[i]!.startsWith(`--${name}=`)) return argv[i]!.slice(name.length + 3);
  }
  return fallback;
}

const inputArg = flag('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`capital-efficiency radar: snapshot not found at ${inputFile}\n`);
  process.exit(2);
}
const outDir = flag('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
const { rows, meta } = buildBoard(snapshot);

// Self-check the gate's board rules before writing anything.
const slugs = new Set(snapshot.protocols.map((p) => p.slug));
const seen = new Set<string>();
let previous = Number.POSITIVE_INFINITY;
for (const row of rows) {
  if (!slugs.has(row.slug) || seen.has(row.slug)) throw new Error(`bad or duplicate slug ${row.slug}`);
  seen.add(row.slug);
  if (!Number.isInteger(row.implied_value_usd) || row.implied_value_usd <= 0) throw new Error(`bad value ${row.slug}`);
  if (row.implied_value_usd > previous) throw new Error(`values rise at rank ${row.rank}`);
  previous = row.implied_value_usd;
  if (row.farm_steps.length < 3 || row.farm_steps.length > 12) throw new Error(`farm steps ${row.slug}`);
  for (const step of row.farm_steps) {
    const n = step.trim().length;
    if (n < 20 || n > 600) throw new Error(`farm step length ${n} for ${row.slug}`);
  }
}
for (const slug of snapshot.watchlist) {
  if (!seen.has(slug)) throw new Error(`watchlist protocol missing from board: ${slug}`);
}
if (rows.length < 100) throw new Error(`board too small: ${rows.length} rows`);

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'board.json'), `${JSON.stringify({ rows })}\n`);
writeFileSync(join(outDir, 'data.js'), dataScript(rows, meta));

function copyTree(from: string, to: string): number {
  if (!existsSync(from)) return 0;
  mkdirSync(to, { recursive: true });
  let count = 0;
  for (const name of readdirSync(from).sort()) {
    if (name.startsWith('.')) continue;
    const src = join(from, name);
    if (!statSync(src).isFile()) continue;
    copyFileSync(src, join(to, name));
    count++;
  }
  return count;
}

const dashFiles = copyTree(join(root, 'dashboard'), join(outDir, 'dashboard'));
const shots = copyTree(join(root, 'screenshots'), join(outDir, 'screenshots'));
if (dashFiles < 3) throw new Error('dashboard/ needs index.html, a .css and a .js file');
if (shots < 3 || shots > 4) throw new Error(`screenshots/ holds ${shots} images, need 3 or 4`);

// Dossier last: the scorer rebuilds it from /output and compares bytes.
writeFileSync(
  join(outDir, 'dossier.json'),
  buildDossier(outDir, {
    text_max_bytes: 65_536,
    screenshots: { max: 4, max_bytes: 524_288 },
    dashboard: { max_files: 400, max_bytes: 4_194_304 },
  }),
);

process.stdout.write(
  `capital-efficiency radar: ${rows.length} rows (${String(meta.tier_a)} tier A, ${String(meta.tier_b)} tier B), ` +
  `watchlist ${snapshot.watchlist.length}/${snapshot.watchlist.length} covered, fee coverage ${String(meta.fee_coverage)} (fallback model)\n`,
);
