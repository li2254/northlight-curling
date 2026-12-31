// NORTHLIGHT CURLING — make.fun staging entry (Node 22, TypeScript).
//
// Stages game/ and screenshots/ into the output directory and writes
// dossier.json using the official kit's buildDossier(). The staging is
// deterministic (sorted traversal, no timestamps) and writes directly
// into the output directory — no temporary directory is created in its
// parent, which may be read-only.
import { buildDossier } from "./vendor/makefun-game.ts";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

const sourceDir = path.dirname(fileURLToPath(import.meta.url));
const outputDir = path.resolve(process.env.MAKEFUN_OUTPUT_DIR ?? "dist");

function isInside(child: string, parent: string): boolean {
  const rel = path.relative(parent, child);
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}

// Refuse any output location that would replace the source tree.
function guardOutputDir(): void {
  if (outputDir === path.parse(outputDir).root) {
    throw new Error(`refusing to stage into filesystem root: ${outputDir}`);
  }
  if (outputDir === sourceDir || isInside(sourceDir, outputDir)) {
    throw new Error(
      `output dir ${outputDir} would replace the source tree ${sourceDir}`);
  }
  for (const sub of ["game", "screenshots"]) {
    const src = path.join(sourceDir, sub);
    if (outputDir === src || isInside(src, outputDir)) {
      throw new Error(`output dir ${outputDir} would replace source ${src}`);
    }
  }
}

function listFilesSorted(dir: string): string[] {
  const found: string[] = [];
  const walk = (d: string): void => {
    const entries = fs.readdirSync(d, { withFileTypes: true })
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const entry of entries) {
      const full = path.join(d, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) found.push(full);
    }
  };
  walk(dir);
  return found.sort();
}

function stageTree(sub: string, keep?: (rel: string) => boolean): number {
  const srcDir = path.join(sourceDir, sub);
  const dstDir = path.join(outputDir, sub);
  fs.rmSync(dstDir, { recursive: true, force: true });
  fs.mkdirSync(dstDir, { recursive: true });
  let count = 0;
  let bytes = 0;
  for (const file of listFilesSorted(srcDir)) {
    const rel = path.relative(srcDir, file);
    if (keep && !keep(rel)) continue;
    const relPosix = rel.split(path.sep).join("/");
    if (Buffer.byteLength(relPosix) > CAPS.game_path_max_bytes) {
      throw new Error(`path too long: ${relPosix}`);
    }
    const data = fs.readFileSync(file);
    bytes += data.length;
    const dst = path.join(dstDir, rel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.writeFileSync(dst, data);
    count++;
  }
  if (sub === "game" && bytes > CAPS.game_max_bytes) {
    throw new Error(`game/ is ${bytes} bytes, over the ${CAPS.game_max_bytes} cap`);
  }
  return count;
}

async function main(): Promise<void> {
  guardOutputDir();
  fs.mkdirSync(outputDir, { recursive: true });

  const gameFiles = stageTree("game");
  if (gameFiles === 0 || gameFiles > CAPS.game_max_files) {
    throw new Error(
      `game/ must contain 1..${CAPS.game_max_files} files, got ${gameFiles}`);
  }
  const shots = stageTree("screenshots",
    (rel) => rel.toLowerCase().endsWith(".jpg"));
  if (shots === 0 || shots > CAPS.screenshots.max) {
    throw new Error(
      `screenshots/ must contain 1..${CAPS.screenshots.max} JPGs, got ${shots}`);
  }

  const dossier: unknown = await buildDossier(outputDir, CAPS);
  const dossierPath = path.join(outputDir, "dossier.json");
  if (typeof dossier === "string") {
    fs.writeFileSync(dossierPath, dossier);
  } else if (dossier instanceof Uint8Array) {
    fs.writeFileSync(dossierPath, dossier);
  } else if (dossier !== undefined && dossier !== null) {
    fs.writeFileSync(dossierPath, JSON.stringify(dossier, null, 2) + "\n");
  }
  // Fail fast if dossier.json exceeds the competition gate cap (1536 KiB).
  const dossierBytes = fs.statSync(dossierPath).size;
  if (dossierBytes > 1572864) {
    throw new Error(
      `dossier.json is ${dossierBytes} bytes, over the 1572864 byte (1536 KiB) cap`);
  }
  console.log(
    `staged ${gameFiles} game file(s), ${shots} screenshot(s), ` +
    `dossier ${dossierBytes} byte(s) -> ${outputDir}`);
}

await main();
