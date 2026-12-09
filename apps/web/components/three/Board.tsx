"use client";
import { CONTENT, themeFor } from "@hexframe/content";
import { key, toPixel, type GameState, type Hex } from "@hexframe/engine";
import { Line, OrbitControls, Stars } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Vector3, type Group, type Mesh } from "three";
import { onHexClick, useHighlights } from "@/lib/interaction";
import { ATTACK_TOTAL_MS, IMPACT_MS, STEP_MS, useGame, type FxItem } from "@/lib/store";
import { AttackLayer } from "./AttackFx";
import { LocalMech, useLocalModels } from "./LocalModels";
import { LocalToken, useLocalTokens } from "./LocalTokens";
import { Mech } from "./Mech";
import { TextSprite } from "./TextSprite";
import { Backdrop, Particles, Tile, topY, Underlay, useTileMaterials } from "./terrain";

export const SIDE_COLOR = { RED: "#ff4d5e", BLUE: "#3fb8ff" } as const;
const BODY = { RED: "#c9cdd6", BLUE: "#c9cdd6" } as const;

export function worldPos(s: GameState, h: Hex): Vector3 {
  const p = toPixel(h, 1);
  const cell = s.map.hexes.find((c) => c.q === h.q && c.r === h.r);
  return new Vector3(p.x, topY(cell), p.y);
}

/** Salvage data core: a glowing hex cell that spins. Small when carried above a unit. */
function DataCore({ position = [0, 0, 0], scale = 1 }: { position?: [number, number, number]; scale?: number }) {
  const ref = useRef<Group>(null);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    const t = clock.getElapsedTime();
    ref.current.rotation.y = t * 1.6;
    ref.current.position.y = position[1] + Math.sin(t * 2.4) * 0.06 * scale;
  });
  return (
    <group ref={ref} position={position} scale={scale}>
      <mesh>
        <cylinderGeometry args={[0.2, 0.2, 0.34, 6]} />
        <meshStandardMaterial color="#9ffcff" emissive="#22d3ee" emissiveIntensity={1.8} transparent opacity={0.85} flatShading />
      </mesh>
      <mesh>
        <torusGeometry args={[0.3, 0.025, 6, 6]} />
        <meshBasicMaterial color="#e0fbff" />
      </mesh>
    </group>
  );
}

function SalvageCore({ pos }: { pos: Vector3 }) {
  return (
    <group position={pos}>
      <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, Math.PI / 6]}>
        <ringGeometry args={[0.42, 0.55, 6]} />
        <meshBasicMaterial color="#22d3ee" transparent opacity={0.7} />
      </mesh>
      <DataCore position={[0, 0.45, 0]} scale={1.3} />
      <pointLight position={[0, 0.8, 0]} color="#22d3ee" intensity={2} distance={3} />
    </group>
  );
}

function Beacon({
  pos,
  color,
  token,
  tokens,
  vp,
}: {
  pos: Vector3;
  color: string;
  token: string;
  tokens: ReturnType<typeof useLocalTokens>;
  vp?: number;
}) {
  const ref = useRef<Mesh>(null);
  const prime = (vp ?? 0) >= 5;
  const hasToken = !!tokens?.tokens.includes(token);
  useFrame(({ clock }) => {
    if (ref.current) ref.current.rotation.y = clock.getElapsedTime() * 0.8;
  });
  return (
    <group position={pos}>
      {hasToken ? (
        <LocalToken manifest={tokens} name={token} vars={{ controller: color }} fallback={null} />
      ) : (
        <mesh position={[0, 0.35, 0]}>
          <cylinderGeometry args={[0.12, 0.22, 0.7, 6]} />
          <meshStandardMaterial color="#8a93a6" flatShading />
        </mesh>
      )}
      <mesh ref={ref} position={[0, hasToken ? 0.75 : 0.85, 0]}>
        <octahedronGeometry args={[hasToken ? 0.14 : 0.2, 0]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={2.2} />
      </mesh>
      {prime && (
        <mesh position={[0, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.62, 0.74, 6]} />
          <meshBasicMaterial color="#ffd35a" />
        </mesh>
      )}
      {vp !== undefined && (
        <TextSprite position={[0, 1.45, 0]} height={0.5} lines={[{ text: prime ? `PRIME · ${vp} VP` : `${vp} VP`, color: prime ? "#ffd35a" : "#cbd5e1" }]} />
      )}
      <pointLight position={[0, 1, 0]} color={color} intensity={prime ? 3.5 : 2} distance={prime ? 4 : 3} />
    </group>
  );
}

function Pickup({ pos, kind, tokens }: { pos: Vector3; kind: string; tokens: ReturnType<typeof useLocalTokens> }) {
  const ref = useRef<Group>(null);
  const name = kind === "ENERGY" ? "energy" : `${kind.toLowerCase()}-up`;
  const hasToken = !!tokens?.tokens.includes(name);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    if (hasToken) {
      // A physical token lies on the hex and gently bobs so it reads as collectable.
      ref.current.position.y = pos.y + 0.03 + Math.sin(clock.getElapsedTime() * 2) * 0.03;
      return;
    }
    ref.current.rotation.y = clock.getElapsedTime() * 1.5;
    ref.current.position.y = pos.y + 0.35 + Math.sin(clock.getElapsedTime() * 2) * 0.06;
  });
  const color = kind === "SHIELD" ? "#59d1ff" : kind === "SPEED" ? "#7dff8a" : kind === "STRENGTH" ? "#ff8a4d" : "#ffe14d";
  return (
    <group ref={ref} position={[pos.x, pos.y + 0.35, pos.z]}>
      <LocalToken
        manifest={tokens}
        name={name}
        fallback={
          <mesh>
            {kind === "SHIELD" ? (
              <torusGeometry args={[0.16, 0.05, 6, 6]} />
            ) : kind === "SPEED" ? (
              <coneGeometry args={[0.14, 0.3, 4]} />
            ) : kind === "STRENGTH" ? (
              <boxGeometry args={[0.22, 0.22, 0.22]} />
            ) : (
              <octahedronGeometry args={[0.16, 0]} />
            )}
            <meshStandardMaterial color={color} emissive={color} emissiveIntensity={1.2} flatShading />
          </mesh>
        }
      />
    </group>
  );
}

/** Local terrain bases on the board: just inside the team-colour hex so the colour still shows. */
const BOARD_BASE = { radius: 0.5 };

function UnitPiece({ s, id, targeted }: { s: GameState; id: string; targeted: boolean }) {
  const u = s.units[id]!;
  const def = CONTENT.units[u.defId]!;
  const models = useLocalModels();
  const target = worldPos(s, u.hex!);
  const ref = useRef<Group>(null);
  const body = useRef<Group>(null);
  const active = s.activation?.unitId === id;
  // Rest facing: toward the opposing base. While walking: along the path.
  const restFacing = u.side === "RED" ? Math.PI : 0;
  const heading = useRef(restFacing);
  const base = useRef(target.clone());
  // Keep the old HP on the label until the hit lands, then re-render once.
  const lag = useGame((x) => x.hpLag[id]);
  const [, bump] = useState(0);
  const shownHp = lag && performance.now() < lag.until ? lag.hp : u.hp;
  useEffect(() => {
    if (!lag) return;
    const t = setTimeout(() => bump((n) => n + 1), Math.max(0, lag.until - performance.now()) + 10);
    return () => clearTimeout(t);
  }, [lag]);
  const offset = useRef(new Vector3());
  // Start time of this unit's latest attack effect: drives the local model's attack clip.
  const attackAt = useGame((x) => x.attacks.reduce((t, a) => (a.attackerId === id && a.born > t ? a.born : t), 0));
  useFrame((_, dt) => {
    if (!ref.current) return;
    const anim = useGame.getState().moving[id];
    const k = anim ? (performance.now() - anim.born) / STEP_MS : Infinity;
    if (anim && k < anim.path.length - 1) {
      const i = Math.floor(k);
      const f = k - i;
      const a = worldPos(s, anim.path[i]!);
      const b = worldPos(s, anim.path[i + 1]!);
      base.current.copy(a).lerp(b, f);
      base.current.y += Math.sin(f * Math.PI) * (0.18 + Math.abs(b.y - a.y) * 0.8); // little hop, bigger when climbing
      heading.current = Math.atan2(b.x - a.x, b.z - a.z);
    } else {
      base.current.lerp(target, Math.min(1, dt * 8));
    }
    // Attack choreography: attackers face their target, melee attackers lunge, targets shake on impact.
    const now = performance.now();
    let aiming = false;
    offset.current.set(0, 0, 0);
    for (const atk of useGame.getState().attacks) {
      const t = now - atk.born;
      const to = atk.to[0];
      if (!to || t < -400 || t > ATTACK_TOTAL_MS) continue;
      if (atk.attackerId === id) {
        const tp = worldPos(s, to);
        const dx = tp.x - base.current.x;
        const dz = tp.z - base.current.z;
        heading.current = Math.atan2(dx, dz);
        aiming = true;
        const len = Math.hypot(dx, dz) || 1;
        if (atk.kind === "MELEE") {
          const imp = IMPACT_MS.MELEE;
          const f = t < 0 ? 0 : t < imp ? t / imp : t < imp + 200 ? 1 : Math.max(0, 1 - (t - imp - 200) / 300);
          offset.current.set((dx / len) * 0.6 * f * f, Math.sin(Math.min(1, f) * Math.PI) * 0.25, (dz / len) * 0.6 * f * f);
        } else if (t > 0 && t < IMPACT_MS[atk.kind]) {
          const kick = Math.max(0, 1 - ((t % 90) / 90)) * 0.05; // recoil per shot
          offset.current.set((-dx / len) * kick, 0, (-dz / len) * kick);
        }
      } else if (atk.to.some((h) => u.hex && h.q === u.hex.q && h.r === u.hex.r)) {
        const since = t - IMPACT_MS[atk.kind];
        if (since > 0 && since < 320) {
          const amp = 0.09 * (1 - since / 320);
          offset.current.set(Math.sin(since * 0.12) * amp, 0, Math.cos(since * 0.15) * amp);
        }
      }
    }
    ref.current.position.copy(base.current).add(offset.current);
    if (body.current) {
      const goal = aiming || (anim && k < anim.path.length + 6) ? heading.current : restFacing;
      let d = goal - body.current.rotation.y;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      body.current.rotation.y += d * Math.min(1, dt * 10);
    }
  });
  return (
    <group ref={ref} position={target} onClick={(e) => (e.stopPropagation(), onHexClick(u.hex!))}>
      <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.55, 6]} />
        <meshBasicMaterial color={SIDE_COLOR[u.side]} transparent opacity={active ? 0.9 : 0.45} />
      </mesh>
      {targeted && (
        <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.6, 0.75, 24]} />
          <meshBasicMaterial color="#ffd35a" />
        </mesh>
      )}
      <group ref={body} rotation={[0, restFacing, 0]}>
        <LocalMech
          manifest={models}
          unitId={u.defId}
          accent={SIDE_COLOR[u.side]}
          active={active}
          attackAt={attackAt || undefined}
          base={BOARD_BASE}
          fallback={
            <group scale={1.5}>
              <Mech modelKey={def.modelKey} color={BODY[u.side]} accent={SIDE_COLOR[u.side]} active={active} facing={0} />
            </group>
          }
        />
      </group>
      {u.carrying && <DataCore position={[0, 2.15, 0]} scale={0.8} />}
      <TextSprite
        position={[0, 2.5, 0]}
        height={0.3}
        lines={[
          { text: def.name, color: SIDE_COLOR[u.side] },
          {
            text: `♥${shownHp}/${def.hp}${u.energy ? `  ⚡${u.energy}` : ""}${u.shields.length ? `  ⛨${u.shields.filter(Boolean).length}/${u.shields.length}` : ""}`,
            color: "#ffffff",
            size: 0.9,
          },
        ]}
      />
    </group>
  );
}

function Fx({ s, f }: { s: GameState; f: FxItem }) {
  const ref = useRef<Mesh>(null);
  useFrame(() => {
    if (!ref.current) return;
    const age = Math.max(0, (performance.now() - f.born) / 1000);
    ref.current.scale.setScalar(0.2 + age * 2.4);
    const m = ref.current.material as { opacity: number };
    m.opacity = Math.max(0, 0.9 - age * 0.8);
  });
  if (f.kind === "BEAM" && f.from && f.to) {
    const a = worldPos(s, f.from).add(new Vector3(0, 0.8, 0));
    const b = worldPos(s, f.to).add(new Vector3(0, 0.6, 0));
    return <Line points={[a, b]} color={f.color ?? "#ffd35a"} lineWidth={1.5} dashed dashSize={0.25} gapSize={0.15} transparent opacity={0.6} />;
  }
  if (f.kind === "BOOM" && f.to) {
    return (
      <mesh ref={ref} position={worldPos(s, f.to).add(new Vector3(0, 0.6, 0))}>
        <icosahedronGeometry args={[0.5, 0]} />
        <meshBasicMaterial color="#ff9a3c" transparent opacity={0.9} />
      </mesh>
    );
  }
  if (f.kind === "SPLASH" && f.to) {
    return (
      <mesh ref={ref} position={worldPos(s, f.to).add(new Vector3(0, 0.03, 0))} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.35, 0.5, 24]} />
        <meshBasicMaterial color="#d6f0ff" transparent opacity={0.9} depthWrite={false} />
      </mesh>
    );
  }
  if (f.kind === "DAMAGE" && f.to) {
    const age = (performance.now() - f.born) / 1000;
    const p = worldPos(s, f.to);
    return <DamageText key={f.id} at={[p.x, p.y + 2, p.z]} text={f.text ?? ""} color={f.color ?? "#ff6b6b"} born={f.born} age={age} />;
  }
  return null;
}

function DamageText({ at, text, color, born }: { at: [number, number, number]; text: string; color: string; born: number; age: number }) {
  const ref = useRef<Group>(null);
  useFrame(() => {
    if (ref.current) ref.current.position.y = at[1] + Math.max(0, (performance.now() - born) / 1000) * 0.8;
  });
  return (
    <group ref={ref} position={at}>
      <TextSprite position={[0, 0, 0]} height={0.6} lines={[{ text, color }]} />
    </group>
  );
}

function GatedFx({ s, f }: { s: GameState; f: FxItem }) {
  const gate = useRef<Group>(null);
  useFrame(() => {
    if (gate.current) gate.current.visible = performance.now() >= f.born;
  });
  return (
    <group ref={gate} visible={false}>
      <Fx s={s} f={f} />
    </group>
  );
}

function FxLayer({ s }: { s: GameState }) {
  const fx = useGame((x) => x.fx);
  const prune = useGame((x) => x.pruneFx);
  useFrame(() => prune());
  return (
    <>
      {fx.map((f) => (
        <GatedFx key={f.id} s={s} f={f} />
      ))}
    </>
  );
}

function Scene() {
  const s = useGame((x) => x.state)!;
  const hl = useHighlights();
  const hover = useGame((x) => x.hover);
  const theme = themeFor(s.scenarioId);
  const tokens = useLocalTokens();
  const mats = useTileMaterials(theme);

  const pathKeys = useMemo(() => new Set(hl.path.map(key)), [hl.path]);
  const hoverPath = useMemo(() => (hover ? hl.moves.get(key(hover)) ?? hl.dash.get(key(hover)) ?? [] : []), [hover, hl.moves, hl.dash]);
  const hoverKeys = useMemo(() => new Set(hoverPath.map(key)), [hoverPath]);

  return (
    <>
      <color attach="background" args={[theme.background]} />
      <ambientLight intensity={theme.ambient} />
      <directionalLight position={[8, 14, 6]} intensity={1.8} color={theme.sun} />
      <hemisphereLight args={["#9fc4ff", "#20160f", 0.35]} />
      {theme.blocker !== "tree" && <Stars radius={60} depth={30} count={1500} factor={3} fade />}
      <fog attach="fog" args={theme.fog} />
      {theme.backdrop && (
        <Suspense fallback={null}>
          <Backdrop url={theme.backdrop} />
        </Suspense>
      )}
      <Underlay theme={theme} />
      <Particles kind={theme.particles} />

      {s.map.hexes.map((c) => {
        const k = key(c);
        const hlColor = pathKeys.has(k)
          ? "#ff9a3c"
          : hoverKeys.has(k)
            ? "#ffffff"
            : hl.aoe.has(k)
              ? "#ff5a5a"
              : hl.moves.has(k)
                ? "#4be3c1"
                : hl.dash.has(k)
                  ? "#ffb347"
                  : null;
        return (
          <Tile key={k} cell={c} theme={theme} material={mats[c.terrain]} highlight={hlColor} hovered={!!hover && hover.q === c.q && hover.r === c.r} />
        );
      })}

      {(["RED", "BLUE"] as const).map((side) => {
        const p = worldPos(s, s.bases[side]);
        return (
          <group key={side} position={p}>
            <LocalToken
              manifest={tokens}
              name="launch-zone"
              vars={{ side: SIDE_COLOR[side] }}
              rotation={side === "RED" ? 0 : Math.PI}
              fallback={
                <>
                  <mesh position={[0, 0.08, 0]}>
                    <cylinderGeometry args={[0.85, 0.9, 0.16, 6]} />
                    <meshStandardMaterial color="#20242c" flatShading />
                  </mesh>
                  <mesh position={[0, 0.17, 0]} rotation={[-Math.PI / 2, 0, Math.PI / 6]}>
                    <ringGeometry args={[0.5, 0.75, 6]} />
                    <meshBasicMaterial color={SIDE_COLOR[side]} />
                  </mesh>
                </>
              }
            />
          </group>
        );
      })}

      {Object.values(s.objectives).map((o) =>
        o.hex && o.pickup ? (
          <SalvageCore key={o.id} pos={worldPos(s, o.hex)} />
        ) : o.hex ? (
          <Beacon
            vp={o.vp}
            key={o.id}
            pos={worldPos(s, o.hex)}
            color={o.controller ? SIDE_COLOR[o.controller] : "#e8edf5"}
            token={`objective-${Math.min(4, Object.keys(s.objectives).sort().indexOf(o.id) + 1)}`}
            tokens={tokens}
          />
        ) : null,
      )}

      {Object.values(s.garrisons).map((g) => {
        const p = worldPos(s, g.hex);
        const targeted = hl.targets.has(g.id);
        return (
          <group key={g.id} position={p} onClick={(e) => (e.stopPropagation(), onHexClick(g.hex))}>
            <LocalToken
              manifest={tokens}
              name="garrison"
              vars={{ side: SIDE_COLOR[g.side] }}
              fallback={
                <>
                  <mesh position={[0, 0.2, 0]}>
                    <boxGeometry args={[0.6, 0.4, 0.5]} />
                    <meshStandardMaterial color="#596273" flatShading />
                  </mesh>
                  <mesh position={[0, 0.48, 0]}>
                    <boxGeometry args={[0.3, 0.16, 0.3]} />
                    <meshStandardMaterial color={SIDE_COLOR[g.side]} emissive={SIDE_COLOR[g.side]} emissiveIntensity={0.6} />
                  </mesh>
                </>
              }
            />
            {targeted && (
              <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <ringGeometry args={[0.6, 0.75, 24]} />
                <meshBasicMaterial color="#ffd35a" />
              </mesh>
            )}
          </group>
        );
      })}

      {Object.values(s.pickups).map((p) => (
        <Pickup key={p.id} pos={worldPos(s, p.hex)} kind={p.kind} tokens={tokens} />
      ))}

      {Object.values(s.units)
        .filter((u) => u.hex)
        .map((u) => (
          <UnitPiece key={u.id} s={s} id={u.id} targeted={hl.targets.has(u.id)} />
        ))}

      <FxLayer s={s} />
      <AttackLayer s={s} pos={(h) => worldPos(s, h)} />
      <OrbitControls makeDefault maxPolarAngle={Math.PI / 2.3} minDistance={6} maxDistance={40} target={[0, 0, 0]} />
    </>
  );
}

export default function Board() {
  const ready = useGame((x) => !!x.state);
  const you = useGame((x) => x.you);
  if (!ready) return null;
  // Each player views the board from their own Base.
  const camZ = you === "BLUE" ? -19 : 19;
  return (
    <Canvas camera={{ position: [0, 19, camZ], fov: 42 }} dpr={[1, 2]}>
      <Scene />
    </Canvas>
  );
}

