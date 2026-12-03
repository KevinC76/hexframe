"use client";
import { CONTENT, themeFor } from "@hexframe/content";
import { key, toPixel, type GameState, type Hex } from "@hexframe/engine";
import { Line, OrbitControls, Stars } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { Suspense, useMemo, useRef } from "react";
import { Vector3, type Group, type Mesh } from "three";
import { onHexClick, useHighlights } from "@/lib/interaction";
import { STEP_MS, useGame, type FxItem } from "@/lib/store";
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

function Beacon({ pos, color }: { pos: Vector3; color: string }) {
  const ref = useRef<Mesh>(null);
  useFrame(({ clock }) => {
    if (ref.current) ref.current.rotation.y = clock.getElapsedTime() * 0.8;
  });
  return (
    <group position={pos}>
      <mesh position={[0, 0.35, 0]}>
        <cylinderGeometry args={[0.12, 0.22, 0.7, 6]} />
        <meshStandardMaterial color="#8a93a6" flatShading />
      </mesh>
      <mesh ref={ref} position={[0, 0.85, 0]}>
        <octahedronGeometry args={[0.2, 0]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={2.2} />
      </mesh>
      <pointLight position={[0, 1, 0]} color={color} intensity={2} distance={3} />
    </group>
  );
}

function Pickup({ pos, kind }: { pos: Vector3; kind: string }) {
  const ref = useRef<Group>(null);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    ref.current.rotation.y = clock.getElapsedTime() * 1.5;
    ref.current.position.y = pos.y + 0.35 + Math.sin(clock.getElapsedTime() * 2) * 0.06;
  });
  const color = kind === "SHIELD" ? "#59d1ff" : kind === "SPEED" ? "#7dff8a" : kind === "STRENGTH" ? "#ff8a4d" : "#ffe14d";
  return (
    <group ref={ref} position={[pos.x, pos.y + 0.35, pos.z]}>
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
    </group>
  );
}

function UnitPiece({ s, id, targeted }: { s: GameState; id: string; targeted: boolean }) {
  const u = s.units[id]!;
  const def = CONTENT.units[u.defId]!;
  const target = worldPos(s, u.hex!);
  const ref = useRef<Group>(null);
  const body = useRef<Group>(null);
  const active = s.activation?.unitId === id;
  // Rest facing: toward the opposing base. While walking: along the path.
  const restFacing = u.side === "RED" ? Math.PI : 0;
  const heading = useRef(restFacing);
  useFrame((_, dt) => {
    if (!ref.current) return;
    const anim = useGame.getState().moving[id];
    const k = anim ? (performance.now() - anim.born) / STEP_MS : Infinity;
    if (anim && k < anim.path.length - 1) {
      const i = Math.floor(k);
      const f = k - i;
      const a = worldPos(s, anim.path[i]!);
      const b = worldPos(s, anim.path[i + 1]!);
      const p = a.clone().lerp(b, f);
      p.y += Math.sin(f * Math.PI) * (0.18 + Math.abs(b.y - a.y) * 0.8); // little hop, bigger when climbing
      ref.current.position.copy(p);
      heading.current = Math.atan2(b.x - a.x, b.z - a.z);
    } else {
      ref.current.position.lerp(target, Math.min(1, dt * 8));
    }
    if (body.current) {
      const goal = anim && k < anim.path.length + 6 ? heading.current : restFacing;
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
        <group scale={1.5}>
          <Mech modelKey={def.modelKey} color={BODY[u.side]} accent={SIDE_COLOR[u.side]} active={active} facing={0} />
        </group>
      </group>
      <TextSprite
        position={[0, 2.5, 0]}
        height={0.3}
        lines={[
          { text: def.name, color: SIDE_COLOR[u.side] },
          {
            text: `♥${u.hp}/${def.hp}${u.energy ? `  ⚡${u.energy}` : ""}${u.shields.length ? `  ⛨${u.shields.filter(Boolean).length}/${u.shields.length}` : ""}`,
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
    const age = (performance.now() - f.born) / 1000;
    ref.current.scale.setScalar(0.2 + age * 2.4);
    const m = ref.current.material as { opacity: number };
    m.opacity = Math.max(0, 0.9 - age * 0.8);
  });
  if (f.kind === "BEAM" && f.from && f.to) {
    const a = worldPos(s, f.from).add(new Vector3(0, 0.8, 0));
    const b = worldPos(s, f.to).add(new Vector3(0, 0.6, 0));
    return <Line points={[a, b]} color={f.color ?? "#ffd35a"} lineWidth={3} transparent opacity={0.9} />;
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
    return <DamageText key={f.id} at={[p.x, p.y + 2, p.z]} text={f.text ?? ""} born={f.born} age={age} />;
  }
  return null;
}

function DamageText({ at, text, born }: { at: [number, number, number]; text: string; born: number; age: number }) {
  const ref = useRef<Group>(null);
  useFrame(() => {
    if (ref.current) ref.current.position.y = at[1] + ((performance.now() - born) / 1000) * 0.8;
  });
  return (
    <group ref={ref} position={at}>
      <TextSprite position={[0, 0, 0]} height={0.6} lines={[{ text, color: "#ff6b6b" }]} />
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
        <Fx key={f.id} s={s} f={f} />
      ))}
    </>
  );
}

function Scene() {
  const s = useGame((x) => x.state)!;
  const hl = useHighlights();
  const hover = useGame((x) => x.hover);
  const theme = themeFor(s.scenarioId);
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
            <mesh position={[0, 0.08, 0]}>
              <cylinderGeometry args={[0.85, 0.9, 0.16, 6]} />
              <meshStandardMaterial color="#20242c" flatShading />
            </mesh>
            <mesh position={[0, 0.17, 0]} rotation={[-Math.PI / 2, 0, Math.PI / 6]}>
              <ringGeometry args={[0.5, 0.75, 6]} />
              <meshBasicMaterial color={SIDE_COLOR[side]} />
            </mesh>
          </group>
        );
      })}

      {Object.values(s.objectives).map((o) =>
        o.hex ? <Beacon key={o.id} pos={worldPos(s, o.hex)} color={o.controller ? SIDE_COLOR[o.controller] : "#e8edf5"} /> : null,
      )}

      {Object.values(s.garrisons).map((g) => {
        const p = worldPos(s, g.hex);
        const targeted = hl.targets.has(g.id);
        return (
          <group key={g.id} position={p} onClick={(e) => (e.stopPropagation(), onHexClick(g.hex))}>
            <mesh position={[0, 0.2, 0]}>
              <boxGeometry args={[0.6, 0.4, 0.5]} />
              <meshStandardMaterial color="#596273" flatShading />
            </mesh>
            <mesh position={[0, 0.48, 0]}>
              <boxGeometry args={[0.3, 0.16, 0.3]} />
              <meshStandardMaterial color={SIDE_COLOR[g.side]} emissive={SIDE_COLOR[g.side]} emissiveIntensity={0.6} />
            </mesh>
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
        <Pickup key={p.id} pos={worldPos(s, p.hex)} kind={p.kind} />
      ))}

      {Object.values(s.units)
        .filter((u) => u.hex)
        .map((u) => (
          <UnitPiece key={u.id} s={s} id={u.id} targeted={hl.targets.has(u.id)} />
        ))}

      <FxLayer s={s} />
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

