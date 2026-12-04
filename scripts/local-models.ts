/**
 * Local-only unit models.
 * Copies your own .glb files from assets/Models/ into apps/web/public/local-models/ (both git-ignored)
 * and writes a manifest. A unit without a model keeps its built-in procedural mech.
 *
 *   pnpm models:local
 *
 * Name each file after a unit id (e.g. ma-lancer.glb) or map files to units in assets/Models/models.json.
 * Only self-contained binary glTF (.glb) files are accepted; nothing is executed or downloaded.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CONTENT } from "@hexframe/content";

const ROOT = join(import.meta.dirname, "..");
const SRC = join(ROOT, "assets/Models");
const OUT = join(ROOT, "apps/web/public/local-models");
const CONFIG = join(SRC, "models.json");
const MAX_BYTES = 60 * 1024 * 1024;
const UNIT_IDS = Object.keys(CONTENT.units);

interface ModelConfig {
  file?: string; // defaults to <unitId>.glb
  height?: number; // world units, default 1.9
  rotationY?: number; // degrees, to make the model face forward
  yOffset?: number;
  tint?: number; // 0..1 team-colour emissive tint, default 0.15
  animation?: string; // clip name to loop (default: first clip whose name contains "idle")
}

if (!existsSync(SRC)) {
  console.log("No assets/Models folder: units keep their built-in mechs.");
  process.exit(0);
}
mkdirSync(OUT, { recursive: true });

if (!existsSync(CONFIG)) {
  const example = Object.fromEntries(UNIT_IDS.map((id) => [id, { file: `${id}.glb`, height: 1.9, rotationY: 0, yOffset: 0, tint: 0.15 }]));
  writeFileSync(CONFIG, JSON.stringify({ _help: "One entry per unit id. Files must be .glb in this folder. rotationY in degrees.", ...example }, null, 2));
  console.log("Created assets/Models/models.json: edit it to map files to units and tune size/facing.");
}
const config = JSON.parse(readFileSync(CONFIG, "utf8")) as Record<string, ModelConfig | string>;

const present = new Set(readdirSync(SRC));
const models: Record<string, ModelConfig & { file: string }> = {};
for (const id of UNIT_IDS) {
  const c = typeof config[id] === "object" ? (config[id] as ModelConfig) : {};
  const file = c.file ?? `${id}.glb`;
  if (!present.has(file)) continue;
  if (!/^[\w.\- ]+\.glb$/i.test(file)) {
    console.warn(`Skipping ${file}: only .glb files are supported.`);
    continue;
  }
  const p = join(SRC, file);
  const size = statSync(p).size;
  const head = readFileSync(p).subarray(0, 12);
  if (size > MAX_BYTES || head.toString("latin1", 0, 4) !== "glTF" || head.readUInt32LE(8) !== size) {
    console.warn(`Skipping ${file}: not a valid binary glTF (or larger than 60 MB).`);
    continue;
  }
  const safe = `${id}.glb`;
  copyFileSync(p, join(OUT, safe));
  models[id] = { ...c, file: safe };
}
writeFileSync(join(OUT, "manifest.json"), JSON.stringify({ models }, null, 2));
const n = Object.keys(models).length;
console.log(n ? `Local models ready (${n}): ${Object.keys(models).join(", ")}` : "No unit models found (name files <unitId>.glb).");
console.log(`Unit ids: ${UNIT_IDS.join(", ")}`);
console.log("These files are git-ignored and stay on this machine.");
