"use client";
/**
 * Themed, interactive terrain: hex tiles, terrain dressing, backdrop and ambient particles.
 * Purely visual: rules data comes from the engine state, the look comes from MAP_THEMES.
 */
import type { MapTheme } from "@hexframe/content";
import { toPixel, type MapHexDef } from "@hexframe/engine";
import { useFrame, useLoader } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Color,
  MeshStandardMaterial,
  MirroredRepeatWrapping,
  SRGBColorSpace,
  TextureLoader,
  type Group,
  type Mesh,
  type Points,
} from "three";
import { onHexClick } from "@/lib/interaction";
import { useGame } from "@/lib/store";

export const LEVEL = 0.45;
export const BASE_H = 0.25;
export const topY = (cell: MapHexDef | undefined) => (cell ? BASE_H + cell.elevation * LEVEL : BASE_H);

/** Seeded per-hex jitter so props look hand-placed but stay stable between renders. */
const jitter = (q: number, r: number, salt = 0) => {
  const x = Math.sin(q * 127.1 + r * 311.7 + salt * 74.7) * 43758.5453;
  return x - Math.floor(x);
};

// ───────────── Tiles ─────────────

/** One shared animated material per terrain kind keeps hundreds of tiles cheap. */
export function useTileMaterials(theme: MapTheme) {
  const mats = useMemo(() => {
    const m = {} as Record<MapHexDef["terrain"], MeshStandardMaterial>;
    for (const [k, color] of Object.entries(theme.tile) as [MapHexDef["terrain"], string][]) {
      m[k] = new MeshStandardMaterial({
        color,
        flatShading: true,
        roughness: k === "WATER" ? 0.15 : 0.85,
        metalness: k === "WATER" ? 0.3 : 0.05,
        transparent: k === "WATER",
        opacity: k === "WATER" ? 0.82 : 1,
        emissive: new Color(k === "WATER" ? theme.tile.WATER : k === "STATIC_FIELD" ? theme.tile.STATIC_FIELD : "#000000"),
        emissiveIntensity: k === "WATER" ? 0.25 : k === "STATIC_FIELD" ? 0.35 : 0,
      });
    }
    return m;
  }, [theme]);
  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    mats.WATER.emissiveIntensity = 0.22 + Math.sin(t * 1.6) * 0.1;
    mats.STATIC_FIELD.emissiveIntensity = 0.3 + Math.max(0, Math.sin(t * 7) * Math.sin(t * 2.3)) * 0.6;
  });
  return mats;
}

export function Tile({
  cell,
  material,
  theme,
  highlight,
  hovered,
}: {
  cell: MapHexDef;
  material: MeshStandardMaterial;
  theme: MapTheme;
  highlight: string | null;
  hovered: boolean;
}) {
  const p = toPixel(cell, 1);
  // Trees and boulders *are* the obstacle, so they stand on ground level instead of a tall column.
  const h = cell.terrain === "IMPASSABLE" && theme.blocker !== "spire" ? BASE_H : topY(cell);
  const setHover = useGame((x) => x.setHover);
  const lift = useRef<Group>(null);
  useFrame((_, dt) => {
    if (!lift.current) return;
    const goal = hovered && cell.terrain !== "IMPASSABLE" ? 0.06 : 0;
    lift.current.position.y += (goal - lift.current.position.y) * Math.min(1, dt * 12);
  });
  return (
    <group position={[p.x, 0, p.y]}>
      <group ref={lift}>
        <mesh
          position={[0, h / 2, 0]}
          material={material}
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
        </mesh>
        {hovered && (
          <mesh position={[0, h + 0.015, 0]} rotation={[-Math.PI / 2, 0, Math.PI / 6]}>
            <circleGeometry args={[0.9, 6]} />
            <meshBasicMaterial color="#ffffff" transparent opacity={0.12} depthWrite={false} />
          </mesh>
        )}
        <TerrainDressing cell={cell} theme={theme} y={h} />
        {highlight && (
          <group position={[0, h + 0.025, 0]} rotation={[-Math.PI / 2, 0, Math.PI / 6]}>
            <mesh>
              <circleGeometry args={[0.9, 6]} />
              <meshBasicMaterial color={highlight} transparent opacity={0.18} depthWrite={false} />
            </mesh>
            <mesh>
              <ringGeometry args={[0.8, 0.9, 6]} />
              <meshBasicMaterial color={highlight} transparent opacity={0.95} depthWrite={false} />
            </mesh>
          </group>
        )}
      </group>
    </group>
  );
}

function TerrainDressing({ cell, theme, y }: { cell: MapHexDef; theme: MapTheme; y: number }) {
  const j = jitter(cell.q, cell.r);
  if (cell.terrain === "IMPASSABLE") {
    if (theme.blocker === "tree") return <Tree y={y} seed={j} />;
    if (theme.blocker === "boulder") return <Boulder y={y} seed={j} />;
    return (
      <mesh position={[0, y + 0.5, 0]} rotation={[0, j * 6, 0]}>
        <coneGeometry args={[0.6, 1.2, 5]} />
        <meshStandardMaterial color="#3b3f47" flatShading />
      </mesh>
    );
  }
  if (cell.terrain === "DEBRIS") return <Debris y={y} seed={j} theme={theme} />;
  if (cell.terrain === "STATIC_FIELD") return <StaticSpark y={y} seed={j} color={theme.tile.STATIC_FIELD} />;
  if (cell.terrain === "WATER") return <Ripple y={y} seed={j} />;
  return null;
}

function Tree({ y, seed }: { y: number; seed: number }) {
  const ref = useRef<Group>(null);
  const hue = seed > 0.66 ? "#e2773b" : seed > 0.33 ? "#7a4fd6" : "#3d6fe0";
  useFrame(({ clock }) => {
    if (ref.current) ref.current.rotation.z = Math.sin(clock.getElapsedTime() * 0.8 + seed * 10) * 0.04;
  });
  return (
    <group ref={ref} position={[0, y, 0]} scale={1.35}>
      <mesh position={[0, 0.45, 0]}>
        <cylinderGeometry args={[0.09, 0.16, 0.9, 6]} />
        <meshStandardMaterial color="#3a2a22" flatShading />
      </mesh>
      <mesh position={[0, 1.15, 0]}>
        <icosahedronGeometry args={[0.55, 0]} />
        <meshStandardMaterial color={hue} emissive={hue} emissiveIntensity={0.35} flatShading />
      </mesh>
      <mesh position={[0.25, 1.55, 0.1]}>
        <icosahedronGeometry args={[0.35, 0]} />
        <meshStandardMaterial color={hue} emissive={hue} emissiveIntensity={0.45} flatShading />
      </mesh>
    </group>
  );
}

function Boulder({ y, seed }: { y: number; seed: number }) {
  const ref = useRef<Mesh>(null);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    const t = clock.getElapsedTime();
    ref.current.rotation.y = t * 0.15 + seed * 6;
    ref.current.rotation.x = t * 0.07;
    ref.current.position.y = y + 0.75 + Math.sin(t * 0.9 + seed * 6) * 0.12;
  });
  return (
    <mesh ref={ref} position={[0, y + 0.75, 0]}>
      <dodecahedronGeometry args={[0.85, 0]} />
      <meshStandardMaterial color="#5a5266" flatShading roughness={1} />
    </mesh>
  );
}

function Debris({ y, seed, theme }: { y: number; seed: number; theme: MapTheme }) {
  const c = theme.tile.DEBRIS;
  return (
    <group position={[0, y, 0]} rotation={[0, seed * 6, 0]}>
      <mesh position={[0.3, 0.08, 0.2]} rotation={[0.3, 0.5, 0.2]}>
        <boxGeometry args={[0.3, 0.12, 0.2]} />
        <meshStandardMaterial color={c} flatShading />
      </mesh>
      <mesh position={[-0.3, 0.06, -0.2]} rotation={[0.1, 1.2, 0.4]}>
        <boxGeometry args={[0.22, 0.1, 0.34]} />
        <meshStandardMaterial color={c} flatShading />
      </mesh>
      <mesh position={[0, 0.1, -0.35]} rotation={[0.6, 0.2, 0]}>
        <cylinderGeometry args={[0.05, 0.05, 0.5, 5]} />
        <meshStandardMaterial color="#8a8f99" metalness={0.6} flatShading />
      </mesh>
    </group>
  );
}

function StaticSpark({ y, seed, color }: { y: number; seed: number; color: string }) {
  const ref = useRef<Mesh>(null);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    const t = clock.getElapsedTime() + seed * 10;
    ref.current.rotation.y = t;
    ref.current.position.y = y + 0.5 + Math.sin(t * 3) * 0.08;
    ref.current.scale.setScalar(Math.random() < 0.04 ? 1.6 : 1); // occasional crackle
  });
  return (
    <mesh ref={ref}>
      <octahedronGeometry args={[0.12, 0]} />
      <meshStandardMaterial color={color} emissive={color} emissiveIntensity={2} transparent opacity={0.75} />
    </mesh>
  );
}

function Ripple({ y, seed }: { y: number; seed: number }) {
  const ref = useRef<Mesh>(null);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    const k = (clock.getElapsedTime() * 0.4 + seed) % 1;
    ref.current.scale.setScalar(0.2 + k * 0.7);
    (ref.current.material as { opacity: number }).opacity = 0.35 * (1 - k);
  });
  return (
    <mesh ref={ref} position={[(seed - 0.5) * 0.4, y + 0.01, (jitter(seed, 1) - 0.5) * 0.4]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[0.8, 0.9, 24]} />
      <meshBasicMaterial color="#cfeaff" transparent opacity={0.3} depthWrite={false} />
    </mesh>
  );
}

// ───────────── Backdrop & atmosphere ─────────────

/** A large inside-out cylinder wrapped with the map illustration (mirrored so the seam is invisible). */
export function Backdrop({ url }: { url: string }) {
  const tex = useLoader(TextureLoader, url);
  useMemo(() => {
    tex.colorSpace = SRGBColorSpace;
    tex.wrapS = MirroredRepeatWrapping;
    tex.repeat.set(2, 1);
    tex.needsUpdate = true;
  }, [tex]);
  return (
    <mesh position={[0, 12, 0]}>
      <cylinderGeometry args={[80, 80, 110, 48, 1, true]} />
      <meshBasicMaterial map={tex} side={BackSide} fog={false} toneMapped={false} />
    </mesh>
  );
}

/** Ground plane under the board so the battlefield sits *in* the scene, not floating in a void. */
export function Underlay({ theme }: { theme: MapTheme }) {
  if (theme.blocker === "boulder" || theme.blocker === "spire") return null;
  return (
    <mesh position={[0, -0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <circleGeometry args={[13.5, 48]} />
      <meshStandardMaterial color="#0d2a4a" roughness={0.1} metalness={0.5} emissive="#0b3a66" emissiveIntensity={0.25} />
    </mesh>
  );
}

/** Drifting dust (space) or glowing fireflies (forest). */
export function Particles({ kind }: { kind: MapTheme["particles"] }) {
  const ref = useRef<Points>(null);
  const count = kind === "fireflies" ? 120 : 260;
  const { geo, base } = useMemo(() => {
    const base = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      base[i * 3] = (jitter(i, 1) - 0.5) * 28;
      base[i * 3 + 1] = kind === "fireflies" ? 0.4 + jitter(i, 2) * 3 : jitter(i, 2) * 10 - 2;
      base[i * 3 + 2] = (jitter(i, 3) - 0.5) * 28;
    }
    const geo = new BufferGeometry();
    geo.setAttribute("position", new BufferAttribute(base.slice(), 3));
    return { geo, base };
  }, [count, kind]);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    const t = clock.getElapsedTime();
    const pos = geo.getAttribute("position") as BufferAttribute;
    for (let i = 0; i < count; i++) {
      const ph = jitter(i, 4) * 6.28;
      if (kind === "fireflies") {
        pos.setXYZ(i, base[i * 3]! + Math.sin(t * 0.5 + ph) * 0.6, base[i * 3 + 1]! + Math.sin(t * 1.3 + ph) * 0.3, base[i * 3 + 2]! + Math.cos(t * 0.4 + ph) * 0.6);
      } else {
        pos.setXYZ(i, base[i * 3]! + Math.sin(t * 0.05 + ph) * 2, base[i * 3 + 1]!, base[i * 3 + 2]! + ((t * 0.3 + ph) % 6) - 3);
      }
    }
    pos.needsUpdate = true;
    if (kind === "fireflies") (ref.current.material as { opacity: number }).opacity = 0.7 + Math.sin(t * 2) * 0.25;
  });
  if (kind === "none") return null;
  return (
    <points ref={ref} geometry={geo}>
      <pointsMaterial
        size={kind === "fireflies" ? 0.12 : 0.06}
        color={kind === "fireflies" ? "#f6e27a" : "#c9b8ff"}
        transparent
        opacity={0.8}
        depthWrite={false}
        blending={AdditiveBlending}
      />
    </points>
  );
}
