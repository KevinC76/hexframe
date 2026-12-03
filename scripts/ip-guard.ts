/**
 * IP guard: fails if franchise-specific terms appear in tracked project files.
 * HEXFRAME must contain only original names and content. Docs/ (third-party
 * reference, git-ignored) and this file are excluded.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = process.cwd();
const DENY = [
  "gundam", "bandai", "sunrise", "zaku", "zeon", "minovsky", "amuro", "char aznable",
  "white base", "musai", "guncannon", "guntank", "zeong", "oggo", "earth federation",
  "mobile suit", "gunpla", "heero", "z.a.f.t", "wing zero", "beam saber", "rx-78",
];
const SKIP_DIRS = new Set(["node_modules", ".git", ".next", "dist", ".turbo", "Docs", "coverage"]);
const SKIP_FILES = new Set(["scripts/ip-guard.ts", "pnpm-lock.yaml"]);
const EXT = /\.(ts|tsx|js|mjs|json|md|css|html|prisma|ya?ml|glsl|txt)$/i;

const hits: string[] = [];
function walk(dir: string) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const p = join(dir, name);
    const rel = relative(ROOT, p);
    if (statSync(p).isDirectory()) { walk(p); continue; }
    if (SKIP_FILES.has(rel) || !EXT.test(name)) continue;
    const lines = readFileSync(p, "utf8").split("\n");
    lines.forEach((line, i) => {
      const l = line.toLowerCase();
      for (const term of DENY) if (l.includes(term)) hits.push(`${rel}:${i + 1}  "${term}"`);
    });
  }
}
walk(ROOT);
if (hits.length) {
  console.error(`IP guard failed: ${hits.length} denylisted term(s):\n` + hits.join("\n"));
  process.exit(1);
}
console.log("IP guard: clean.");
