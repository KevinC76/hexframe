"use client";
/**
 * Optional local unit models (see scripts/local-models.ts). If /local-models/manifest.json is
 * missing, or a unit has no entry, the caller's fallback (the procedural mech) is rendered.
 * Each model is cloned per unit, normalised to a standard height, centred on its hex and lightly
 * tinted with the team colour. A looping idle clip plays if the file has one.
 */
import { useFrame, useLoader } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimationMixer, Box3, Color, Mesh, MeshStandardMaterial, Vector3, type Group, type Material } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";

export interface ModelEntry {
  file: string;
  height?: number;
  rotationY?: number;
  yOffset?: number;
  tint?: number;
  animation?: string;
}
interface Manifest {
  models: Record<string, ModelEntry>;
}

let manifestPromise: Promise<Manifest | null> | null = null;
function loadManifest() {
  manifestPromise ??= fetch("/local-models/manifest.json")
    .then((r) => (r.ok ? (r.json() as Promise<Manifest>) : null))
    .catch(() => null);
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

function Model({ entry, accent, active }: { entry: ModelEntry; accent: string; active: boolean }) {
  const gltf = useLoader(GLTFLoader, `/local-models/${entry.file.split("/").map(encodeURIComponent).join("/")}`);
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
  useEffect(() => {
    const clips = gltf.animations;
    const clip = clips.find((c) => c.name === entry.animation) ?? clips.find((c) => /idle/i.test(c.name));
    if (clip) mixer.clipAction(clip).play();
    return () => void mixer.stopAllAction();
  }, [gltf, mixer, entry.animation]);
  const glow = useRef(0);
  useFrame((_, dt) => {
    mixer.update(dt);
    // A soft pulse on the active unit, like the procedural mech's visor glow.
    glow.current += dt;
    scene.scale.setScalar(scale * (active ? 1 + Math.sin(glow.current * 4) * 0.015 : 1));
  });
  return (
    <group position={offset} rotation={[0, ((entry.rotationY ?? 0) * Math.PI) / 180, 0]}>
      <primitive object={scene} />
    </group>
  );
}

/** Renders the unit's local model if one is installed, otherwise `fallback`. */
export function LocalMech({
  manifest,
  unitId,
  accent,
  active,
  fallback,
}: {
  manifest: Manifest | null;
  unitId: string;
  accent: string;
  active: boolean;
  fallback: ReactNode;
}) {
  const entry = manifest?.models[unitId];
  if (!entry) return <>{fallback}</>;
  return (
    <Suspense fallback={fallback}>
      <Model entry={entry} accent={accent} active={active} />
    </Suspense>
  );
}
