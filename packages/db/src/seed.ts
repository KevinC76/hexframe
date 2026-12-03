/**
 * Seeds the original HEXFRAME content into Postgres. Idempotent: upserts by id.
 * Run: pnpm db:seed (requires DATABASE_URL).
 */
import { FACTIONS, SCENARIOS, TACTICS, UNITS } from "@hexframe/content";
import { PrismaClient, type Prisma } from "@prisma/client";

const db = new PrismaClient();
const json = (v: unknown) => v as Prisma.InputJsonValue;

async function main() {
  for (const f of Object.values(FACTIONS)) {
    await db.faction.upsert({ where: { id: f.id }, update: { name: f.name }, create: f });
  }

  const factionNames = new Set<string>(Object.values(FACTIONS).map((f) => f.name));
  const traitNames = new Set([...UNITS.flatMap((u) => u.traits), ...TACTICS.flatMap((t) => (t.requiredTrait ? [t.requiredTrait] : []))]);
  const titles = new Set(UNITS.map((u) => u.title));
  for (const name of traitNames) {
    const kind = factionNames.has(name) ? "FACTION" : titles.has(name) ? "TITLE" : name === "Mass Produced" ? "KEYWORD" : "PILOT";
    await db.trait.upsert({ where: { name }, update: { kind }, create: { id: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"), name, kind } });
  }
  const traitId = async (name: string) => (await db.trait.findUniqueOrThrow({ where: { name } })).id;

  for (const u of UNITS) {
    const data = {
      cardNumber: u.cardNumber,
      name: u.name,
      title: u.title,
      hp: u.hp,
      vp: u.vp,
      startTl: u.startTl,
      isMassProduced: !!u.massProduced,
      modelKey: u.modelKey,
      factionId: u.factionId,
    };
    await db.unit.upsert({ where: { id: u.id }, update: data, create: { id: u.id, ...data } });
    await db.unitTrait.deleteMany({ where: { unitId: u.id } });
    for (const t of u.traits) await db.unitTrait.create({ data: { unitId: u.id, traitId: await traitId(t) } });
    await db.weapon.deleteMany({ where: { unitId: u.id } });
    for (const w of u.weapons) {
      await db.weapon.create({
        data: {
          id: w.id,
          name: w.name,
          tlCost: w.tlCost,
          range: w.range,
          strength: w.strength,
          isAreaPattern: !!w.aoe,
          ...(w.aoe ? { aoePattern: json(w.aoe) } : {}),
          ignoresLos: !!w.ignoresLos,
          effects: json(w.effects ?? []),
          critEffect: json(w.crit),
          unitId: u.id,
        },
      });
    }
    await db.ability.deleteMany({ where: { unitId: u.id } });
    for (const a of u.abilities) {
      await db.ability.create({
        data: {
          id: a.id,
          name: a.name,
          type: a.type,
          energyCost: a.energyCost ?? 0,
          trigger: a.trigger ? `${a.trigger.window}:${a.trigger.role}` : null,
          text: a.text,
          effect: json({ ops: a.ops ?? [], passives: a.passives ?? [], trigger: a.trigger ?? null }),
          unitId: u.id,
        },
      });
    }
  }

  for (const t of TACTICS) {
    const data = {
      name: t.name,
      type: t.type,
      tlCost: t.tlCost ?? null,
      signatureTitle: t.signatureTitle ?? null,
      requiredTraitId: t.requiredTrait ? await traitId(t.requiredTrait) : null,
      trigger: t.trigger ? `${t.trigger.window}:${t.trigger.role}` : null,
      text: t.text,
      effect: json({ ops: t.ops ?? [], trigger: t.trigger ?? null, targetTrait: t.targetTrait ?? null }),
    };
    await db.tacticsCard.upsert({ where: { id: t.id }, update: data, create: { id: t.id, ...data } });
    if (t.weapon) {
      const w = t.weapon;
      await db.weapon.deleteMany({ where: { tacticsCardId: t.id } });
      await db.weapon.create({
        data: {
          id: w.id,
          name: w.name,
          tlCost: w.tlCost,
          range: w.range,
          strength: w.strength,
          isAreaPattern: !!w.aoe,
          ...(w.aoe ? { aoePattern: json(w.aoe) } : {}),
          ignoresLos: !!w.ignoresLos,
          effects: json(w.effects ?? []),
          critEffect: json(w.crit),
          tacticsCardId: t.id,
        },
      });
    }
  }

  for (const s of SCENARIOS) {
    await db.map.upsert({ where: { id: s.map.id }, update: { name: s.map.name, radius: s.map.radius }, create: { id: s.map.id, name: s.map.name, radius: s.map.radius } });
    await db.mapHex.deleteMany({ where: { mapId: s.map.id } });
    await db.mapHex.createMany({ data: s.map.hexes.map((h) => ({ mapId: s.map.id, q: h.q, r: h.r, elevation: h.elevation, terrain: h.terrain })) });
    const data = { name: s.name, description: s.description, mapId: s.map.id, squadSize: s.squadSize, phases: s.phases, goals: json(s.goals) };
    await db.scenario.upsert({ where: { id: s.id }, update: data, create: { id: s.id, ...data } });
    await db.scenarioPlacement.deleteMany({ where: { scenarioId: s.id } });
    await db.scenarioPlacement.createMany({
      data: s.placements.map((p) => ({
        scenarioId: s.id,
        kind: p.kind,
        side: "side" in p ? p.side : null,
        q: p.q,
        r: p.r,
        payload: json(p),
      })),
    });
  }
  console.log(`Seeded ${UNITS.length} units, ${TACTICS.length} tactics cards, ${SCENARIOS.length} scenario(s).`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
