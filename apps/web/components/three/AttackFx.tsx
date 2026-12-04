"use client";
/**
 * Attack animations. Everything is driven by wall-clock time relative to `anim.born`,
 * so it stays in sync with the delayed damage numbers scheduled by the store.
 *  MELEE      lunge (in UnitPiece) + glowing slash arc + sparks at the target
 *  RANGED     muzzle flash + a burst of tracer bolts + impact sparks
 *  BEAM       charge-up then a thick energy beam
 *  ARTILLERY  arcing shell + explosion
 *  AOE        missile salvo arcing into every target + shockwave rings
 */
import type { GameState, Hex } from "@hexframe/engine";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import { AdditiveBlending, Quaternion, Vector3, type Group, type Mesh } from "three";
import { IMPACT_MS, useGame, type AttackAnim } from "@/lib/store";

type Pos = (h: Hex) => Vector3;
const UP = new Vector3(0, 1, 0);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

function glow(color: string, opacity = 1) {
  return <meshBasicMaterial color={color} transparent opacity={opacity} blending={AdditiveBlending} depthWrite={false} toneMapped={false} />;
}

/** Hides a group until `start` and after `end` (ms timestamps), and reports progress. */
function useWindow(start: number, end: number, onFrame: (t: number, g: Group) => void) {
  const ref = useRef<Group>(null);
  useFrame(() => {
    const g = ref.current;
    if (!g) return;
    const now = performance.now();
    g.visible = now >= start && now <= end;
    if (g.visible) onFrame(clamp01((now - start) / (end - start)), g);
  });
  return ref;
}

// ───────────── building blocks ─────────────

function Flash({ at, start, dur, color, size = 0.35 }: { at: Vector3; start: number; dur: number; color: string; size?: number }) {
  const ref = useWindow(start, start + dur, (t, g) => {
    g.scale.setScalar(size * (0.6 + t * 1.8));
    ((g.children[0] as Mesh).material as { opacity: number }).opacity = 1 - t;
  });
  return (
    <group ref={ref} position={at} visible={false}>
      <mesh>
        <icosahedronGeometry args={[1, 1]} />
        {glow(color)}
      </mesh>
    </group>
  );
}

function Sparks({ at, start, color, count = 10 }: { at: Vector3; start: number; color: string; count?: number }) {
  const dirs = useMemo(
    () => Array.from({ length: count }, (_, i) => new Vector3(Math.cos(i * 2.4), 0.6 + ((i * 37) % 10) / 12, Math.sin(i * 2.4)).normalize()),
    [count],
  );
  const ref = useWindow(start, start + 450, (t, g) => {
    g.children.forEach((c, i) => {
      c.position.copy(dirs[i]!).multiplyScalar(t * 1.1);
      c.position.y -= t * t * 0.6;
      c.scale.setScalar(1 - t);
    });
  });
  return (
    <group ref={ref} position={at} visible={false}>
      {dirs.map((_, i) => (
        <mesh key={i}>
          <boxGeometry args={[0.05, 0.05, 0.05]} />
          {glow(color)}
        </mesh>
      ))}
    </group>
  );
}

function Shockwave({ at, start, color }: { at: Vector3; start: number; color: string }) {
  const ref = useWindow(start, start + 550, (t, g) => {
    g.scale.setScalar(0.3 + t * 1.6);
    ((g.children[0] as Mesh).material as { opacity: number }).opacity = 0.9 * (1 - t);
  });
  return (
    <group ref={ref} position={[at.x, at.y - 0.45, at.z]} visible={false}>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.6, 0.85, 32]} />
        {glow(color)}
      </mesh>
    </group>
  );
}

/** A small glowing bolt that flies from a to b (straight, or on an arc when `arc` > 0). */
function Projectile({ a, b, start, dur, color, arc = 0, size = 1 }: { a: Vector3; b: Vector3; start: number; dur: number; color: string; arc?: number; size?: number }) {
  const prev = useMemo(() => new Vector3(), []);
  const q = useMemo(() => new Quaternion(), []);
  const ref = useWindow(start, start + dur, (t, g) => {
    prev.copy(g.position);
    g.position.lerpVectors(a, b, t);
    g.position.y += Math.sin(t * Math.PI) * arc;
    const d = g.position.clone().sub(prev);
    if (d.lengthSq() > 1e-6) g.quaternion.slerp(q.setFromUnitVectors(UP, d.normalize()), 0.6);
  });
  return (
    <group ref={ref} position={a} visible={false} scale={size}>
      <mesh>
        <capsuleGeometry args={[0.045, 0.32, 2, 6]} />
        {glow(color)}
      </mesh>
      <mesh>
        <capsuleGeometry args={[0.1, 0.4, 2, 6]} />
        {glow(color, 0.3)}
      </mesh>
    </group>
  );
}

function Beam({ a, b, start, color }: { a: Vector3; b: Vector3; start: number; color: string }) {
  const mid = a.clone().add(b).multiplyScalar(0.5);
  const len = a.distanceTo(b);
  const quat = new Quaternion().setFromUnitVectors(UP, b.clone().sub(a).normalize());
  const ref = useWindow(start, start + 520, (t, g) => {
    const w = t < 0.2 ? t / 0.2 : 1 - (t - 0.2) / 0.8;
    g.scale.set(w, 1, w);
  });
  return (
    <group ref={ref} position={mid} quaternion={quat} visible={false}>
      <mesh>
        <cylinderGeometry args={[0.07, 0.07, len, 8]} />
        {glow("#ffffff")}
      </mesh>
      <mesh>
        <cylinderGeometry args={[0.2, 0.2, len, 10]} />
        {glow(color, 0.55)}
      </mesh>
    </group>
  );
}

/** A curved glowing blade trail sweeping across the target. */
function Slash({ at, facing, start, color }: { at: Vector3; facing: number; start: number; color: string }) {
  const ref = useWindow(start, start + 380, (t, g) => {
    g.rotation.z = -1.2 + t * 2.4;
    g.scale.setScalar(0.8 + t * 0.4);
    g.children.forEach((c) => (((c as Mesh).material as { opacity: number }).opacity = 1 - t * t));
  });
  return (
    <group position={[at.x, at.y + 0.2, at.z]} rotation={[0, facing, 0]}>
      <group ref={ref} rotation={[0.5, 0, 0]} visible={false}>
        <mesh>
          <torusGeometry args={[0.7, 0.035, 4, 24, Math.PI * 0.9]} />
          {glow("#ffffff")}
        </mesh>
        <mesh>
          <torusGeometry args={[0.7, 0.11, 4, 24, Math.PI * 0.9]} />
          {glow(color, 0.6)}
        </mesh>
      </group>
    </group>
  );
}

// ───────────── one attack ─────────────

function Attack({ anim, pos }: { anim: AttackAnim; pos: Pos }) {
  const from = pos(anim.from);
  const muzzle = from.clone().add(new Vector3(0, 1.15, 0));
  const targets = anim.to.map((h) => pos(h).add(new Vector3(0, 0.75, 0)));
  const impact = anim.born + IMPACT_MS[anim.kind];
  const c = anim.color;

  if (anim.kind === "MELEE") {
    const t0 = targets[0]!;
    const facing = Math.atan2(t0.x - from.x, t0.z - from.z);
    return (
      <>
        <Slash at={t0} facing={facing} start={impact - 120} color={c} />
        <Flash at={t0} start={impact} dur={220} color="#ffffff" size={0.3} />
        <Sparks at={t0} start={impact} color={c} count={14} />
      </>
    );
  }

  if (anim.kind === "BEAM") {
    return (
      <>
        <Flash at={muzzle} start={anim.born} dur={impact - anim.born + 80} color={c} size={0.25} />
        {targets.map((t, i) => (
          <group key={i}>
            <Beam a={muzzle} b={t} start={impact - 60} color={c} />
            <Sparks at={t} start={impact} color={c} count={12} />
            <Flash at={t} start={impact} dur={300} color="#ffffff" size={0.35} />
          </group>
        ))}
      </>
    );
  }

  if (anim.kind === "ARTILLERY" || anim.kind === "AOE") {
    const flight = anim.kind === "ARTILLERY" ? 650 : 520;
    return (
      <>
        <Flash at={muzzle} start={anim.born} dur={160} color={c} size={0.3} />
        {targets.map((t, i) => {
          const land = impact + i * 60;
          return (
            <group key={i}>
              <Projectile a={muzzle} b={t} start={land - flight} dur={flight} color={c} arc={anim.kind === "ARTILLERY" ? 3.2 : 1.6} size={anim.kind === "ARTILLERY" ? 2 : 1.5} />
              <Flash at={t} start={land} dur={420} color="#ffb24a" size={0.6} />
              <Shockwave at={t} start={land} color={c} />
              <Sparks at={t} start={land} color="#ffb24a" count={12} />
            </group>
          );
        })}
      </>
    );
  }

  // RANGED: a burst of tracers, one per die (max 5), the last one landing at `impact`.
  const t0 = targets[0]!;
  const flight = Math.max(160, Math.min(320, from.distanceTo(t0) * 55));
  return (
    <>
      {Array.from({ length: anim.shots }, (_, i) => {
        const fire = impact - flight - (anim.shots - 1 - i) * 70;
        const jitter = new Vector3(((i * 37) % 7) / 30 - 0.1, ((i * 53) % 5) / 30 - 0.07, ((i * 29) % 7) / 30 - 0.1);
        return (
          <group key={i}>
            <Flash at={muzzle} start={fire} dur={90} color={c} size={0.18} />
            <Projectile a={muzzle} b={t0.clone().add(jitter)} start={fire} dur={flight} color={c} size={1.3} />
            <Sparks at={t0} start={fire + flight} color={c} count={6} />
          </group>
        );
      })}
      <Flash at={t0} start={impact} dur={220} color="#ffffff" size={0.28} />
    </>
  );
}

export function AttackLayer({ s, pos }: { s: GameState; pos: Pos }) {
  const attacks = useGame((x) => x.attacks);
  void s;
  return (
    <>
      {attacks.map((a) => (
        <Attack key={a.id} anim={a} pos={pos} />
      ))}
    </>
  );
}
