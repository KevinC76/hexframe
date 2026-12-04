"use client";
/**
 * Optional local token models (see scripts/local-tokens.ts). If /local-tokens/manifest.json
 * is missing, every caller falls back to the built-in procedural pieces.
 * STL files are single-material, so each triangle is coloured by its print layer
 * (the height of its highest vertex), the same way the token is printed in multiple colours.
 */
import { useLoader } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useState, type ReactNode } from "react";
import { BufferAttribute, Color, MeshStandardMaterial, type BufferGeometry } from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";

type Palette = Record<string, string>; // layer height (mm) → colour or "$side" / "$controller"
interface Manifest {
  tokens: string[];
  colors: Record<string, Palette | string>;
}

let manifestPromise: Promise<Manifest | null> | null = null;
function loadManifest() {
  manifestPromise ??= fetch("/local-tokens/manifest.json")
    .then((r) => (r.ok ? (r.json() as Promise<Manifest>) : null))
    .catch(() => null);
  return manifestPromise;
}

/** The manifest, or null when no local tokens are installed (or still loading). */
export function useLocalTokens(): Manifest | null {
  const [m, setM] = useState<Manifest | null>(null);
  useEffect(() => {
    let alive = true;
    void loadManifest().then((x) => alive && setM(x));
    return () => {
      alive = false;
    };
  }, []);
  return m;
}

/** World units per millimetre: an 89.2 mm hex token (44.6 mm circumradius) fills ~92% of a tile. */
const MM = 0.92 / 44.6;
/** Tokens are only 2–4 mm thick; exaggerate height a little so the layers read from the camera. */
const HEIGHT_BOOST = 2.2;

function Model({ name, palette, vars, rotation = 0 }: { name: string; palette: Palette; vars: Record<string, string>; rotation?: number }) {
  const raw = useLoader(STLLoader, `/local-tokens/${name}.stl`);
  const key = JSON.stringify([palette, vars]);
  const geo = useMemo(() => {
    const g = raw.clone() as BufferGeometry;
    g.computeBoundingBox();
    const bb = g.boundingBox!;
    const cx = (bb.min.x + bb.max.x) / 2;
    const cy = (bb.min.y + bb.max.y) / 2;
    const pos = g.getAttribute("position") as BufferAttribute;
    // Colour by print layer.
    const levels = Object.keys(palette)
      .filter((k) => !k.startsWith("_"))
      .map(Number)
      .sort((a, b) => a - b);
    const colorOf = (z: number) => {
      let pick = levels[0]!;
      for (const l of levels) if (l <= z + 0.05) pick = l;
      const v = palette[String(pick)] ?? palette[pick.toFixed(1)] ?? "#888888";
      return new Color(v.startsWith("$") ? (vars[v.slice(1)] ?? "#888888") : v);
    };
    const cols = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i += 3) {
      // Absolute height: palette keys are the model's own layer heights in mm.
      const z = Math.max(pos.getZ(i), pos.getZ(i + 1), pos.getZ(i + 2));
      const c = colorOf(z);
      for (let k = 0; k < 3; k++) cols.set([c.r, c.g, c.b], (i + k) * 3);
    }
    g.setAttribute("color", new BufferAttribute(cols, 3));
    // STL is Z-up in mm, pointy along X. Board is Y-up, tiles pointy along Z.
    g.translate(-cx, -cy, -bb.min.z);
    g.scale(MM, MM, MM * HEIGHT_BOOST);
    g.rotateX(-Math.PI / 2);
    g.rotateY(Math.PI / 2);
    g.computeVertexNormals();
    return g;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [raw, key]);
  const mat = useMemo(() => new MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.1 }), []);
  useEffect(() => () => geo.dispose(), [geo]);
  return <mesh geometry={geo} material={mat} rotation={[0, rotation, 0]} />;
}

/**
 * Renders the named local token if installed, otherwise `fallback`.
 * `vars` fills "$side" / "$controller" placeholders in the palette.
 */
export function LocalToken({
  manifest,
  name,
  vars = {},
  rotation,
  fallback,
}: {
  manifest: Manifest | null;
  name: string;
  vars?: Record<string, string>;
  rotation?: number;
  fallback: ReactNode;
}) {
  const palette = manifest?.colors[name];
  if (!manifest || !manifest.tokens.includes(name) || !palette || typeof palette === "string") return <>{fallback}</>;
  return (
    <Suspense fallback={fallback}>
      <Model name={name} palette={palette} vars={vars} rotation={rotation} />
    </Suspense>
  );
}
