import { TacticsCard } from "@/components/cards/TacticsCard";
import { CONTENT } from "@hexframe/content";

export const metadata = { title: "Codex — HEXFRAME" };

export default function Codex() {
  return (
    <main className="mx-auto max-w-6xl space-y-6 p-6">
      <a className="text-sm underline opacity-70" href="/">
        ← Home
      </a>
      <h1 className="text-3xl font-black">Codex</h1>
      <section className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {Object.values(CONTENT.units).map((u) => (
          <article key={u.id} className="panel space-y-1 p-4 text-sm">
            <div className="flex items-baseline justify-between">
              <h2 className="text-lg font-black">{u.name}</h2>
              <span className="text-xs opacity-60">{u.cardNumber}</span>
            </div>
            <div className="text-xs opacity-70">{u.traits.join(" · ")}</div>
            <div>
              HP {u.hp} · VP {u.vp} · Starting TL {u.startTl}
            </div>
            {u.weapons.map((w) => (
              <div key={w.id} className="rounded bg-white/5 p-2 text-xs">
                <b>{w.name}</b> — TL {w.tlCost} · {w.aoe ? "Area (SP)" : `Range ${w.range}`} · Strength {w.strength}
                {w.ignoresLos && " · ignores LoS"}
              </div>
            ))}
            {u.abilities.map((a) => (
              <div key={a.id} className="text-xs">
                <b>{a.name}</b> <span className="opacity-60">[{a.type}{a.energyCost ? ` ⚡${a.energyCost}` : ""}]</span> {a.text}
              </div>
            ))}
          </article>
        ))}
      </section>
      <h2 className="text-2xl font-black">Tactics cards</h2>
      <section className="flex flex-wrap gap-4">
        {Object.values(CONTENT.tactics).map((c) => (
          <TacticsCard key={c.id} card={c} size="md" />
        ))}
      </section>
    </main>
  );
}
