/**
 * Local-only token models.
 * Copies your own STL files from assets/Token/ into apps/web/public/local-tokens/ (both git-ignored)
 * and writes a manifest. When the manifest is missing, the game uses its built-in procedural tokens.
 *
 *   pnpm tokens:local
 *
 * Only plain .stl files with known token names are copied; nothing is executed or downloaded.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..");
const SRC = join(ROOT, "assets/Token");
const OUT = join(ROOT, "apps/web/public/local-tokens");
const EXAMPLE = join(ROOT, "scripts/local-tokens.colors.example.json");
const KNOWN = new Set([
  "shield-up", "speed-up", "strength-up", "back-side", "energy", "garrison", "launch-zone",
  "objective-1", "objective-2", "objective-3", "objective-4",
]);
const MAX_BYTES = 5 * 1024 * 1024;

if (!existsSync(SRC)) {
  console.log("No assets/Token folder: the game keeps its procedural tokens.");
  process.exit(0);
}
mkdirSync(OUT, { recursive: true });

const colorsPath = join(SRC, "colors.json");
if (!existsSync(colorsPath)) {
  copyFileSync(EXAMPLE, colorsPath);
  console.log("Created assets/Token/colors.json from the example: edit it to set your layer colours.");
}
const colors = JSON.parse(readFileSync(colorsPath, "utf8")) as Record<string, unknown>;

const tokens: string[] = [];
for (const file of readdirSync(SRC)) {
  const name = file.replace(/\.stl$/i, "");
  if (!file.toLowerCase().endsWith(".stl") || !KNOWN.has(name)) continue;
  const p = join(SRC, file);
  const size = statSync(p).size;
  const head = readFileSync(p).subarray(0, 84);
  const tris = head.readUInt32LE(80);
  if (size > MAX_BYTES || size !== 84 + 50 * tris) {
    console.warn(`Skipping ${file}: not a valid binary STL.`);
    continue;
  }
  copyFileSync(p, join(OUT, `${name}.stl`));
  tokens.push(name);
}
writeFileSync(join(OUT, "manifest.json"), JSON.stringify({ tokens, colors }, null, 2));
console.log(`Local tokens ready (${tokens.length}): ${tokens.join(", ")}`);
console.log("These files are git-ignored and stay on this machine.");
