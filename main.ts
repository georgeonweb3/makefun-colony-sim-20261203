// Eko Atlantic Reclamation Colony — grader entrypoint (Node 22, stdlib only).
// Copies game/ and screenshots/ to the output directory and writes
// dossier.json with the vendored buildDossier. Deterministic: no clock,
// no network, no randomness — two runs produce byte-identical dossiers.

import { cpSync, mkdirSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier } from "./vendor/makefun-game.ts";

const here = dirname(fileURLToPath(import.meta.url));

export function resolveOutputDir() {
  if (process.env.MAKEFUN_OUTPUT_DIR) return process.env.MAKEFUN_OUTPUT_DIR;
  if (process.env.OUTPUT_DIR) return process.env.OUTPUT_DIR;
  if (existsSync("/output")) return "/output";
  return join(here, "output");
}

export function buildEntry(outputDir) {
  mkdirSync(outputDir, { recursive: true });
  cpSync(join(here, "game"), join(outputDir, "game"), { recursive: true });
  cpSync(join(here, "screenshots"), join(outputDir, "screenshots"), { recursive: true });
  const dossier = buildDossier(outputDir, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  });
  writeFileSync(join(outputDir, "dossier.json"), dossier);
  return outputDir;
}

const outputDir = resolveOutputDir();
buildEntry(outputDir);
console.log(`Eko Atlantic Reclamation Colony: dossier written to ${join(outputDir, "dossier.json")}`);
