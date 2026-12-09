"use client";
/**
 * Unit models: the built-in original models (/models/manifest.json), overridden per unit by optional
 * local models (see scripts/local-models.ts). A unit with no entry in either renders the caller's
 * fallback (the procedural mech).
 * Each model is cloned per unit, normalised to a standard height, centred on its hex and lightly
 * tinted with the team colour. A looping idle clip plays if the file has one, and an attack clip
 * (if any) plays once each time `attackAt` moves forward. An optional terrain base model can sit
 * under the unit, like a miniature's base.
 */
import { useFrame, useLoader } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimationMixer, Box3, Color, LoopOnce, Mesh, MeshStandardMaterial, Vector3, type AnimationAction, type Group, type Material } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";

export interface ModelEntry {
  file: string;
  height?: number;
  rotationY?: number;
  yOffset?: number;
  tint?: number;
  animation?: string;
  attackAnimation?: string;
  base?: string;
  baseRadius?: number;
}
interface Manifest {
  models: Record<string, ModelEntry>;
}

let manifestPromise: Promise<Manifest | null> | null = null;
const fetchManifest = (path: string) =>
  fetch(path)
    .then((r) => (r.ok ? (r.json() as Promise<Manifest>) : null))
    .catch(() => null);
/** Local file names resolve under /local-models/; built-in entries carry absolute /models/ paths. */
function localise(m: Manifest | null): Record<string, ModelEntry> {
  const out: Record<string, ModelEntry> = {};
  for (const [id, e] of Object.entries(m?.models ?? {})) {
    const abs = (f: string) => (f.startsWith("/") ? f : `/local-models/${f.split("/").map(encodeURIComponent).join("/")}`);
    out[id] = { ...e, file: abs(e.file), base: e.base ? abs(e.base) : undefined };
  }
  return out;
}
/** Built-in original models (/models/), overridden per unit by local models (/local-models/) if installed. */
function loadManifest() {
  manifestPromise ??= Promise.all([fetchManifest("/models/manifest.json"), fetchManifest("/local-models/manifest.json")]).then(([builtIn, local]) => {
    const models = { ...localise(builtIn), ...localise(local) };
    return Object.keys(models).length ? { models } : null;
  });
  return manifestPromise;
}

/** The manifest, or null when no local models are installed (or still loading). */
export function useLocalModels(): Manifest | null {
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

/** Dev/test-only tally for Playwright: local model files drawn in a frame, and attack clips played. */
function tally(kind: "rendered" | "attacks", file: string) {
  if (process.env.NODE_ENV === "production" || typeof window === "undefined") return;
  const w = window as unknown as { __hexframeLocalModels?: Record<"rendered" | "attacks", Record<string, number>> };
  w.__hexframeLocalModels ??= { rendered: {}, attacks: {} };
  const name = file.split("/").pop()!;
  w.__hexframeLocalModels[kind][name] = (w.__hexframeLocalModels[kind][name] ?? 0) + 1;
}

const url = (file: string) => file; // already resolved by loadManifest

/** How a unit's terrain base is shown: its radius in world units, and whether the unit stands on top of it. */
export interface BaseOptions {
  radius: number;
}

/** The terrain base, scaled to `radius`, with its top at y = `top` (its own top is at y=0). */
function Base({ entry, radius, onTop }: { entry: ModelEntry & { base: string }; radius: number; onTop: (lift: number) => void }) {
  const gltf = useLoader(GLTFLoader, url(entry.base));
  const { scene, scale, lift } = useMemo(() => {
    const scene = gltf.scene.clone(true);
    scene.traverse((o) => {
      if (o instanceof Mesh) o.receiveShadow = true;
    });
    const scale = radius / (entry.baseRadius ?? 1);
    const box = new Box3().setFromObject(scene);
    return { scene, scale, lift: Math.max(0, -box.min.y * scale) };
  }, [gltf, radius, entry.baseRadius]);
  useEffect(() => onTop(lift), [lift, onTop]);
  const seen = useRef(false);
  useFrame(() => {
    if (!seen.current) (seen.current = true), tally("rendered", entry.base);
  });
  return (
    <group position={[0, lift, 0]} scale={scale}>
      <primitive object={scene} />
    </group>
  );
}

function Model({ entry, accent, active, attackAt, lift = 0 }: { entry: ModelEntry; accent: string; active: boolean; attackAt?: number; lift?: number }) {
  const gltf = useLoader(GLTFLoader, url(entry.file));
  const { scene, scale, offset } = useMemo(() => {
    const scene = cloneSkinned(gltf.scene) as Group;
    // Own materials per unit so the team tint does not leak between pieces.
    const tint = new Color(accent);
    scene.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      o.castShadow = true;
      const mats = (Array.isArray(o.material) ? o.material : [o.material]).map((m: Material) => {
        const c = m.clone();
        if (c instanceof MeshStandardMaterial) {
          c.emissive = c.emissive.clone().lerp(tint, entry.tint ?? 0.15);
          c.emissiveIntensity = Math.max(c.emissiveIntensity, 1);
        }
        return c;
      });
      o.material = Array.isArray(o.material) ? mats : mats[0]!;
    });
    const box = new Box3().setFromObject(scene);
    const size = box.getSize(new Vector3());
    const scale = (entry.height ?? 1.9) / Math.max(size.y, 1e-6);
    const centre = box.getCenter(new Vector3());
    return { scene, scale, offset: new Vector3(-centre.x * scale, -box.min.y * scale + (entry.yOffset ?? 0), -centre.z * scale) };
  }, [gltf, accent, entry.height, entry.tint, entry.yOffset]);

  const mixer = useMemo(() => new AnimationMixer(scene), [scene]);
  const actions = useRef<{ idle?: AnimationAction; attack?: AnimationAction }>({});
  useEffect(() => {
    const clips = gltf.animations;
    const clip = clips.find((c) => c.name === entry.animation) ?? clips.find((c) => /idle/i.test(c.name));
    const atk = clips.find((c) => c.name === entry.attackAnimation) ?? clips.find((c) => /attack/i.test(c.name));
    const idle = clip ? mixer.clipAction(clip) : undefined;
    idle?.play();
    const attack = atk ? mixer.clipAction(atk) : undefined;
    if (attack) {
      attack.setLoop(LoopOnce, 1);
      attack.clampWhenFinished = false;
    }
    actions.current = { idle, attack };
    // Back to the idle loop once the attack clip ends.
    const done = (e: { action: AnimationAction }) => {
      if (e.action !== attack) return;
      attack.fadeOut(0.25);
      idle?.reset().fadeIn(0.25).play();
    };
    mixer.addEventListener("finished", done);
    return () => {
      mixer.removeEventListener("finished", done);
      mixer.stopAllAction();
    };
  }, [gltf, mixer, entry.animation, entry.attackAnimation]);
  const played = useRef(0);
  const glow = useRef(0);
  const seen = useRef(false);
  useFrame((_, dt) => {
    if (!seen.current) (seen.current = true), tally("rendered", entry.file);
    // Start the attack clip a moment before the effect is born so the strike pose lands with it.
    const { idle, attack } = actions.current;
    if (attack && attackAt && attackAt !== played.current && performance.now() >= attackAt - 150) {
      played.current = attackAt;
      tally("attacks", entry.file);
      idle?.fadeOut(0.12);
      attack.reset().setEffectiveWeight(1).fadeIn(0.12).play();
    }
    mixer.update(dt);
    // A soft pulse on the active unit, like the procedural mech's visor glow.
    glow.current += dt;
    scene.scale.setScalar(scale * (active ? 1 + Math.sin(glow.current * 4) * 0.015 : 1));
  });
  return (
    <group position={[offset.x, offset.y + lift, offset.z]} rotation={[0, ((entry.rotationY ?? 0) * Math.PI) / 180, 0]}>
      <primitive object={scene} />
    </group>
  );
}

/** A unit model standing on its terrain base (if the manifest gives one and `base` is set). */
function ModelOnBase({ entry, accent, active, attackAt, base }: { entry: ModelEntry; accent: string; active: boolean; attackAt?: number; base?: BaseOptions }) {
  const [lift, setLift] = useState(0);
  const hasBase = !!(base && entry.base);
  return (
    <>
      {hasBase && (
        <Suspense fallback={null}>
          <Base entry={entry as ModelEntry & { base: string }} radius={base!.radius} onTop={setLift} />
        </Suspense>
      )}
      <Model entry={entry} accent={accent} active={active} attackAt={attackAt} lift={hasBase ? lift : 0} />
    </>
  );
}

/** True if this unit has a local model with a terrain base. */
export function hasLocalBase(manifest: Manifest | null, unitId: string) {
  return !!manifest?.models[unitId]?.base;
}

/** Renders the unit's local model if one is installed, otherwise `fallback`. */
export function LocalMech({
  manifest,
  unitId,
  accent,
  active,
  fallback,
  attackAt,
  base,
}: {
  manifest: Manifest | null;
  unitId: string;
  accent: string;
  active: boolean;
  fallback: ReactNode;
  /** performance.now() time of this unit's latest attack effect; plays the attack clip once. */
  attackAt?: number;
  /** Show the unit's terrain base (if any) at this size. */
  base?: BaseOptions;
}) {
  const entry = manifest?.models[unitId];
  if (!entry) return <>{fallback}</>;
  return (
    <Suspense fallback={fallback}>
      <ModelOnBase entry={entry} accent={accent} active={active} attackAt={attackAt} base={base} />
    </Suspense>
  );
}
