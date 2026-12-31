import {
  copyFileSync, lstatSync, mkdirSync, readdirSync, realpathSync, rmSync, writeFileSync,
} from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const caps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

const sourceDir = dirname(fileURLToPath(import.meta.url));
const outputDir = resolve(process.env.MAKEFUN_OUTPUT_DIR || 'dist');
const gameDir = join(sourceDir, 'game');
const screenshotsDir = join(sourceDir, 'screenshots');

function contains(parent: string, child: string): boolean {
  const path = relative(parent, child);
  return !isAbsolute(path) && path !== '..' && !path.startsWith('..' + sep);
}

function checkOutput(dir: string) {
  if (dirname(dir) === dir || contains(dir, sourceDir) ||
      contains(gameDir, dir) || contains(screenshotsDir, dir)) {
    throw new Error(`Unsafe output directory: ${dir}`);
  }
}

checkOutput(outputDir);
mkdirSync(outputDir, { recursive: true });
checkOutput(realpathSync(outputDir));

let gameFiles = 0;
let gameBytes = 0;

function stageGame(prefix = '') {
  const dest = join(outputDir, 'game', prefix);
  mkdirSync(dest, { recursive: true });
  for (const name of readdirSync(join(gameDir, prefix)).sort()) {
    const path = prefix ? `${prefix}/${name}` : name;
    if (Buffer.byteLength(path) > caps.game_path_max_bytes) {
      throw new Error(`Game path too long: ${path}`);
    }
    const src = join(gameDir, path);
    const info = lstatSync(src);
    if (info.isDirectory()) {
      stageGame(path);
      continue;
    }
    if (!info.isFile()) throw new Error(`Unsupported game entry: ${path}`);
    gameFiles++;
    gameBytes += info.size;
    if (gameFiles > caps.game_max_files || gameBytes > caps.game_max_bytes) {
      throw new Error(`Game exceeds limits: ${gameFiles} files, ${gameBytes} bytes`);
    }
    copyFileSync(src, join(dest, name));
  }
}

const screenshots = readdirSync(screenshotsDir)
  .filter(name => name.endsWith('.jpg') && lstatSync(join(screenshotsDir, name)).isFile())
  .sort();
if (screenshots.length < 1 || screenshots.length > caps.screenshots.max) {
  throw new Error(`Expected 1–4 JPG screenshots, found ${screenshots.length}`);
}

const screenshotDest = join(outputDir, 'screenshots');
rmSync(join(outputDir, 'game'), { recursive: true, force: true });
rmSync(screenshotDest, { recursive: true, force: true });
stageGame();
if (!gameFiles) throw new Error('Game directory is empty');
mkdirSync(screenshotDest);
for (const name of screenshots) {
  copyFileSync(join(screenshotsDir, name), join(screenshotDest, name));
}
console.log(`Staged ${gameFiles} game file${gameFiles === 1 ? "" : "s"} (${gameBytes} bytes) and ${screenshots.length} screenshots`);

const dossierPath = join(outputDir, 'dossier.json');
rmSync(dossierPath, { force: true });
const dossier: unknown = await buildDossier(outputDir, caps);
if (typeof dossier === 'string' || dossier instanceof Uint8Array) {
  writeFileSync(dossierPath, dossier);
} else if (dossier !== null && typeof dossier === 'object') {
  writeFileSync(dossierPath, JSON.stringify(dossier, null, 2));
}

const info = lstatSync(dossierPath);
if (!info.isFile() || info.size > 1572864) {
  throw new Error(`Invalid dossier.json: expected a file of at most 1572864 bytes, got ${info.size} bytes`);
}
console.log(`dossier.json: ${info.size} bytes`);
