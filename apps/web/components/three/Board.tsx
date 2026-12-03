"use client";
import { CONTENT } from "@hexframe/content";
import { key, toPixel, type GameState, type Hex, type MapHexDef } from "@hexframe/engine";
import { Line, OrbitControls, Stars } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import { Vector3, type Group, type Mesh } from "three";
import { onHexClick, useHighlights } from "@/lib/interaction";
import { useGame, type FxItem } from "@/lib/store";
import { Mech } from "./Mech";
import { TextSprite } from "./TextSprite";

const LEVEL = 0.45;
const BASE_H = 0.25;
export const SIDE_COLOR = { RED: "#ff4d5e", BLUE: "#3fb8ff" } as const;
const BODY = { RED: "#c9cdd6", BLUE: "#c9cdd6" } as const;

const TERRAIN_COLOR: Record<MapHexDef["terrain"], string> = {
  NONE: "#56627a",
  WATER: "#1f6fb5",
  DEBRIS: "#7a6248",
  STATIC_FIELD: "#6a4fb0",
  IMPASSABLE: "#2a2d33",
};

function topY(cell: MapHexDef | undefined): number {
  if (!cell) return BASE_H;
  return BASE_H + cell.elevation * LEVEL;
}

export function worldPos(s: GameState, h: Hex): Vector3 {
  const p = toPixel(h, 1);
  const cell = s.map.hexes.find((c) => c.q === h.q && c.r === h.r);
  return new Vector3(p.x, topY(cell), p.y);
}

function Tile({ cell, highlight }: { cell: MapHexDef; highlight: string | null }) {
  const p = toPixel(cell, 1);
  const h = topY(cell);
  const setHover = useGame((x) => x.setHover);
  const tall = cell.terrain === "IMPASSABLE";
  return (
    <group position={[p.x, 0, p.y]}>
      <mesh
        position={[0, h / 2, 0]}
        onClick={(e) => {
          e.stopPropagation();
          onHexClick(cell);
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHover(cell);
        }}
        onPointerOut={() => setHover(null)}
      >
        <cylinderGeometry args={[0.97, 0.99, h, 6]} />
        <meshStandardMaterial
          color={TERRAIN_COLOR[cell.terrain]}
          flatShading
          transparent={cell.terrain === "WATER"}
          opacity={cell.terrain === "WATER" ? 0.85 : 1}
          roughness={cell.terrain === "WATER" ? 0.2 : 0.9}
        />
      </mesh>
      {tall && (
        <mesh position={[0, h + 0.5, 0]}>
          <coneGeometry args={[0.6, 1.2, 5]} />
          <meshStandardMaterial color="#3b3f47" flatShading />
        </mesh>
      )}
      {cell.terrain === "DEBRIS" && (
        <group position={[0, h, 0]}>
          <mesh position={[0.3, 0.08, 0.2]} rotation={[0.3, 0.5, 0.2]}>
            <boxGeometry args={[0.3, 0.12, 0.2]} />
            <meshStandardMaterial color="#7a6550" flatShading />
          </mesh>
          <mesh position={[-0.3, 0.06, -0.2]} rotation={[0.1, 1.2, 0.4]}>
            <boxGeometry args={[0.22, 0.1, 0.34]} />
            <meshStandardMaterial color="#6b5745" flatShading />
          </mesh>
        </group>
      )}
      {cell.terrain === "STATIC_FIELD" && <StaticSpark y={h} />}
      {highlight && (
        <mesh position={[0, h + 0.02, 0]} rotation={[-Math.PI / 2, 0, Math.PI / 6]}>
          <ringGeometry args={[0.7, 0.92, 6]} />
          <meshBasicMaterial color={highlight} transparent opacity={0.85} />
        </mesh>
      )}
    </group>
  );
}

function StaticSpark({ y }: { y: number }) {
  const ref = useRef<Mesh>(null);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    const t = clock.getElapsedTime();
    ref.current.rotation.y = t;
    ref.current.position.y = y + 0.5 + Math.sin(t * 3) * 0.08;
  });
  return (
    <mesh ref={ref}>
      <octahedronGeometry args={[0.12, 0]} />
      <meshStandardMaterial color="#b18cff" emissive="#9b6bff" emissiveIntensity={2} transparent opacity={0.7} />
    </mesh>
  );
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
  const active = s.activation?.unitId === id;
  // Face the opposing base.
  const facing = u.side === "RED" ? Math.PI : 0;
  useFrame((_, dt) => {
    if (!ref.current) return;
    ref.current.position.lerp(target, Math.min(1, dt * 6));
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
      <group scale={1.5}>
        <Mech modelKey={def.modelKey} color={BODY[u.side]} accent={SIDE_COLOR[u.side]} active={active} facing={facing} />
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

  const pathKeys = useMemo(() => new Set(hl.path.map(key)), [hl.path]);
  const hoverPath = useMemo(() => (hover ? hl.moves.get(key(hover)) ?? [] : []), [hover, hl.moves]);
  const hoverKeys = useMemo(() => new Set(hoverPath.map(key)), [hoverPath]);

  return (
    <>
      <ambientLight intensity={0.8} />
      <directionalLight position={[8, 14, 6]} intensity={1.8} />
      <hemisphereLight args={["#9fc4ff", "#20160f", 0.35]} />
      <Stars radius={60} depth={30} count={1500} factor={3} fade />
      <fog attach="fog" args={["#07090f", 26, 55]} />

      {s.map.hexes.map((c) => {
        const k = key(c);
        const hlColor = pathKeys.has(k)
          ? "#ff9a3c"
          : hoverKeys.has(k)
            ? "#ffffff"
            : hl.aoe.has(k)
              ? "#ff5a5a"
              : hl.moves.has(k)
                ? "#7dff8a"
                : null;
        return <Tile key={k} cell={c} highlight={hlColor} />;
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

