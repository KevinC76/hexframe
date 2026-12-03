import { readFileSync } from "node:fs";
import { join } from "node:path";

export const metadata = { title: "How to play — HEXFRAME" };

/** Renders design-docs/RULES.md (the single source of truth for the rules text). */
export default function Rules() {
  const md = readFileSync(join(process.cwd(), "..", "..", "design-docs", "RULES.md"), "utf8");
  return (
    <main className="mx-auto max-w-3xl space-y-4 p-6">
      <a className="text-sm underline opacity-70" href="/">
        ← Home
      </a>
      <article className="panel whitespace-pre-wrap p-6 text-sm leading-relaxed">{md}</article>
    </main>
  );
}
