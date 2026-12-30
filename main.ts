// main.ts — hands HOUSE OF STONE in to make.fun.
//
// The game itself is the static site under game/ (index.html plus its ES
// modules, fully offline). This program's only job is delivery: copy
// game/ and screenshots/ from beside this file into the output directory
// — /output in the grader, MAKEFUN_OUTPUT_DIR anywhere else — then write
// dossier.json there with the vendored buildDossier, under the scorer's
// caps so a refusal here matches a refusal there.
//
// Run locally:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The caps the sealed scorer applies: dossier text budget, at most four
// screenshots of 256 KiB, and the game tree limits.
const scorerCaps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyTree(name: string): void {
  const from = join(repoRoot, name);
  const to = join(outputDir, name);
  mkdirSync(to, { recursive: true });
  if (existsSync(from)) cpSync(from, to, { recursive: true });
}

/** Plain-language preflight so a local failure names the offending file. */
function preflightProblems(): string[] {
  const problems: string[] = [];
  const indexHtml = join(repoRoot, 'game', 'index.html');
  if (!existsSync(indexHtml)) {
    problems.push('game/index.html is missing');
  } else if (statSync(indexHtml).size > 1024 * 1024) {
    problems.push(`game/index.html is ${statSync(indexHtml).size} bytes (max 1 MiB)`);
  }
  const shotsDir = join(repoRoot, 'screenshots');
  const shots = existsSync(shotsDir)
    ? readdirSync(shotsDir).filter((name) => !name.startsWith('.')).sort()
    : [];
  if (shots.length < 3 || shots.length > 4) {
    problems.push(`screenshots/ holds ${shots.length} images (needs 3 or 4)`);
  }
  for (const name of shots) {
    const bytes = statSync(join(shotsDir, name)).size;
    if (bytes > 262144) problems.push(`screenshots/${name} is ${bytes} bytes (max 262144)`);
    if (!/\.(png|jpe?g)$/i.test(name)) problems.push(`screenshots/${name} is not a PNG or JPEG`);
  }
  return problems;
}

mkdirSync(outputDir, { recursive: true });
copyTree('game');
copyTree('screenshots');

try {
  const dossier = buildDossier(outputDir, scorerCaps);
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
  const shotCount = readdirSync(join(outputDir, 'screenshots')).length;
  console.log(`dossier.json written (${Buffer.byteLength(dossier)} bytes, `
    + `${shotCount} screenshots) to ${outputDir}`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`buildDossier refused this entry: ${err.message}`);
  for (const problem of preflightProblems()) console.error(`  - ${problem}`);
  process.exitCode = 1;
}
