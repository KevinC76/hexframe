/**
 * Local-only unit models.
 * Copies your own .glb files from assets/Models/ into apps/web/public/local-models/ (both git-ignored)
 * and writes a manifest. A unit without a model keeps its built-in procedural mech.
 *
 *   pnpm models:local
 *
 * Per unit, use either a .glb file named after the unit id (ma-lancer.glb) or an unzipped glTF folder
 * named after it (ma-lancer/scene.gltf + scene.bin + textures/), e.g. a Sketchfab "glTF" download.
 * Only glTF data and image files are copied; nothing is executed or downloaded.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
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
  attackAnimation?: string; // clip played once when the unit attacks (default: first clip whose name contains "attack")
  base?: string; // optional terrain base .glb shown under the unit (hangar and board); top at y=0, centred
  baseRadius?: number; // radius of that base in its own units (default 1)
}

if (!existsSync(SRC)) {
  console.log("No assets/Models folder: units keep their built-in mechs.");
  process.exit(0);
}
mkdirSync(OUT, { recursive: true });

if (!existsSync(CONFIG)) {
  const example = Object.fromEntries(UNIT_IDS.map((id) => [id, { file: `${id}.glb`, height: 1.9, rotationY: 0, yOffset: 0, tint: 0.15 }]));
  writeFileSync(CONFIG, JSON.stringify({ _help: "One entry per unit id. Use <unitId>.glb or an unzipped glTF folder <unitId>/scene.gltf in this folder. rotationY in degrees.", ...example }, null, 2));
  console.log("Created assets/Models/models.json: edit it to map files to units and tune size/facing.");
}
const config = JSON.parse(readFileSync(CONFIG, "utf8")) as Record<string, ModelConfig | string>;

const present = new Set(readdirSync(SRC));
const ASSET_EXT = /\.(gltf|bin|png|jpe?g|webp|ktx2)$/i;
const MAX_FOLDER_BYTES = 200 * 1024 * 1024;
const models: Record<string, ModelConfig & { file: string }> = {};

/** Accepts a Sketchfab-style unzipped glTF folder: assets/Models/<unitId>/scene.gltf (+ .bin, textures). */
function installFolder(id: string, dir: string): string | null {
  const files = listFiles(dir);
  const gltf = files.filter((f) => f.toLowerCase().endsWith(".gltf"));
  if (gltf.length !== 1) {
    console.warn(`Skipping ${id}/: expected exactly one .gltf file, found ${gltf.length}.`);
    return null;
  }
  const doc = JSON.parse(readFileSync(join(dir, gltf[0]!), "utf8")) as { buffers?: { uri?: string }[]; images?: { uri?: string }[] };
  const uris = [...(doc.buffers ?? []), ...(doc.images ?? [])].map((x) => x.uri).filter((u): u is string => !!u && !u.startsWith("data:"));
  for (const u of uris) {
    const path = decodeURIComponent(u);
    if (/^[a-z]+:/i.test(path) || path.startsWith("/") || path.split(/[\\/]/).includes("..") || !files.includes(path.split("\\").join("/"))) {
      console.warn(`Skipping ${id}/: resource "${u}" is missing or points outside the folder.`);
      return null;
    }
  }
  const kept = files.filter((f) => ASSET_EXT.test(f));
  const total = kept.reduce((n, f) => n + statSync(join(dir, f)).size, 0);
  if (total > MAX_FOLDER_BYTES) {
    console.warn(`Skipping ${id}/: larger than 200 MB.`);
    return null;
  }
  const out = join(OUT, id);
  rmSync(out, { recursive: true, force: true });
  for (const f of kept) {
    mkdirSync(dirname(join(out, f)), { recursive: true });
    copyFileSync(join(dir, f), join(out, f));
  }
  return `${id}/${gltf[0]}`;
}

/** True for a binary glTF of at most 60 MB whose header length matches the file. */
function validGlb(file: string): boolean {
  const p = join(SRC, file);
  const size = statSync(p).size;
  const head = readFileSync(p).subarray(0, 12);
  if (size > MAX_BYTES || head.toString("latin1", 0, 4) !== "glTF" || head.readUInt32LE(8) !== size) {
    console.warn(`Skipping ${file}: not a valid binary glTF (or larger than 60 MB).`);
    return false;
  }
  return true;
}

function listFiles(dir: string, prefix = ""): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    const rel = prefix ? `${prefix}/${name}` : name;
    return statSync(p).isDirectory() ? listFiles(p, rel) : [rel];
  });
}

for (const id of UNIT_IDS) {
  const c = typeof config[id] === "object" ? (config[id] as ModelConfig) : {};
  // 1) Unzipped glTF folder named after the unit (or `file` pointing at a folder).
  const folder = c.file && !c.file.toLowerCase().endsWith(".glb") ? c.file.replace(/\/$/, "") : id;
  if (present.has(folder) && statSync(join(SRC, folder)).isDirectory()) {
    const entry = installFolder(id, join(SRC, folder));
    if (entry) models[id] = { ...c, file: entry };
    continue;
  }
  // 2) A single .glb file.
  const file = c.file ?? `${id}.glb`;
  if (!present.has(file)) continue;
  if (!/^[\w.\- ]+\.glb$/i.test(file)) {
    console.warn(`Skipping ${file}: only .glb files or glTF folders are supported.`);
    continue;
  }
  if (!validGlb(file)) continue;
  const safe = `${id}.glb`;
  copyFileSync(join(SRC, file), join(OUT, safe));
  models[id] = { ...c, file: safe };
  // Optional terrain base under the unit.
  if (c.base) {
    if (present.has(c.base) && /^[\w.\- ]+\.glb$/i.test(c.base) && validGlb(c.base)) {
      copyFileSync(join(SRC, c.base), join(OUT, `${id}.base.glb`));
      models[id]!.base = `${id}.base.glb`;
    } else {
      console.warn(`Skipping base ${c.base} for ${id}: missing or not a .glb file.`);
      delete models[id]!.base;
    }
  }
}
writeFileSync(join(OUT, "manifest.json"), JSON.stringify({ models }, null, 2));
const n = Object.keys(models).length;
console.log(n ? `Local models ready (${n}): ${Object.keys(models).join(", ")}` : "No unit models found (name files <unitId>.glb).");
console.log(`Unit ids: ${UNIT_IDS.join(", ")}`);
console.log("These files are git-ignored and stay on this machine.");
