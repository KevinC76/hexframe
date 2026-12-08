"use client";
/**
 * Attack animations. Everything is driven by wall-clock time relative to `anim.born`,
 * so it stays in sync with the delayed damage numbers scheduled by the store.
 *  MELEE      lunge (in UnitPiece) + glowing slash arc + sparks at the target
 *  RANGED     muzzle flash + a burst of tracer bolts + impact sparks
 *  BEAM       charge-up then a thick energy beam
 *  ARTILLERY  arcing shell + explosion
 *  AOE        missile salvo arcing into every target + shockwave rings
 * Weapons can also have a signature style (WEAPON_FX below) that replaces the generic look of
 * their kind, e.g. a rail shot with a lock-on reticle or a crescent heat-axe slash. Impact timing
 * always stays at IMPACT_MS[kind], so damage numbers and dice stay in sync.
 */
import type { GameState, Hex } from "@hexframe/engine";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import { AdditiveBlending, Euler, Quaternion, Vector3, type Group, type Mesh } from "three";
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


// ───────────── signature building blocks ─────────────

const quatTo = (a: Vector3, b: Vector3) => new Quaternion().setFromUnitVectors(UP, b.clone().sub(a).normalize());

/** A long glowing streak flying from a to b (beam-rifle style). */
function Bolt({ a, b, start, dur, color, len = 0.9, width = 0.05 }: { a: Vector3; b: Vector3; start: number; dur: number; color: string; len?: number; width?: number }) {
  const q = useMemo(() => quatTo(a, b), [a, b]);
  const ref = useWindow(start, start + dur, (t, g) => g.position.lerpVectors(a, b, t));
  return (
    <group ref={ref} position={a} quaternion={q} visible={false}>
      <mesh>
        <cylinderGeometry args={[width, width, len, 6]} />
        {glow("#ffffff")}
      </mesh>
      <mesh>
        <cylinderGeometry args={[width * 2.6, width * 0.6, len * 1.3, 8]} />
        {glow(color, 0.45)}
      </mesh>
    </group>
  );
}

/** A soft smoke puff (normal blending) that grows and fades. */
function Puff({ at, start, dur = 700, size = 0.35, color = "#8a8a8a" }: { at: Vector3; start: number; dur?: number; size?: number; color?: string }) {
  const ref = useWindow(start, start + dur, (t, g) => {
    g.scale.setScalar(size * (0.5 + t * 1.4));
    g.position.y = at.y + t * 0.35;
    ((g.children[0] as Mesh).material as { opacity: number }).opacity = 0.55 * (1 - t);
  });
  return (
    <group ref={ref} position={at} visible={false}>
      <mesh>
        <icosahedronGeometry args={[1, 1]} />
        <meshStandardMaterial color={color} transparent opacity={0.5} depthWrite={false} roughness={1} />
      </mesh>
    </group>
  );
}

/** A missile on a curved path with an exhaust glow and a smoke trail of puffs. */
function Missile({ a, b, start, dur, color, arc, side = 0, trail = 6 }: { a: Vector3; b: Vector3; start: number; dur: number; color: string; arc: number; side?: number; trail?: number }) {
  const sideDir = useMemo(() => new Vector3().subVectors(b, a).cross(UP).normalize(), [a, b]);
  const at = (t: number, out: Vector3) => {
    out.lerpVectors(a, b, t);
    out.y += Math.sin(t * Math.PI) * arc;
    return out.addScaledVector(sideDir, Math.sin(t * Math.PI) * side);
  };
  const tmp = useMemo(() => new Vector3(), []);
  const q = useMemo(() => new Quaternion(), []);
  const ref = useWindow(start, start + dur + 300, (t0, g) => {
    const t = Math.min(1, (t0 * (dur + 300)) / dur);
    const head = g.children[0]!;
    head.visible = t < 1;
    at(t, head.position);
    const ahead = at(Math.min(1, t + 0.02), tmp).sub(head.position);
    if (ahead.lengthSq() > 1e-8) head.quaternion.copy(q.setFromUnitVectors(UP, ahead.normalize()));
    for (let i = 1; i < g.children.length; i++) {
      const lag = Math.max(0, t - i * 0.06);
      const c = g.children[i]!;
      at(lag, c.position);
      const age = (t0 * (dur + 300) - lag * dur) / (dur + 300);
      c.scale.setScalar(0.06 + age * 0.35);
      ((c as Mesh).material as { opacity: number }).opacity = Math.max(0, 0.5 - age * 0.9) * (lag > 0 ? 1 : 0);
    }
  });
  return (
    <group ref={ref} visible={false}>
      <group>
        <mesh>
          <capsuleGeometry args={[0.05, 0.22, 2, 6]} />
          <meshStandardMaterial color="#d8d8d2" metalness={0.3} roughness={0.4} />
        </mesh>
        <mesh position={[0, -0.2, 0]}>
          <sphereGeometry args={[0.08, 8, 8]} />
          {glow(color)}
        </mesh>
      </group>
      {Array.from({ length: trail }, (_, i) => (
        <mesh key={i}>
          <icosahedronGeometry args={[1, 0]} />
          <meshStandardMaterial color="#9a9a9a" transparent opacity={0} depthWrite={false} roughness={1} />
        </mesh>
      ))}
    </group>
  );
}

/** A lock-on reticle that spins and tightens on the target until `end`. */
function Reticle({ at, start, end, color }: { at: Vector3; start: number; end: number; color: string }) {
  const ref = useWindow(start, end + 120, (t, g) => {
    g.rotation.z = t * 2.5;
    g.scale.setScalar(1.6 - Math.min(1, t * 1.25) * 0.9);
  });
  return (
    <group position={at} rotation={[-Math.PI / 2, 0, 0]}>
      <group ref={ref} visible={false}>
        <mesh>
          <ringGeometry args={[0.5, 0.56, 40]} />
          {glow(color)}
        </mesh>
        {[0, 1, 2, 3].map((i) => (
          <mesh key={i} rotation={[0, 0, (i * Math.PI) / 2]} position={[Math.cos((i * Math.PI) / 2) * 0.68, Math.sin((i * Math.PI) / 2) * 0.68, 0]}>
            <planeGeometry args={[0.24, 0.05]} />
            {glow(color)}
          </mesh>
        ))}
      </group>
    </group>
  );
}

/** A ring standing across a beam/flight line that bursts outward (rail shock rings, muzzle smoke rings). */
function RingPulse({ at, quat, start, color, size = 0.35, dur = 380 }: { at: Vector3; quat: Quaternion; start: number; color: string; size?: number; dur?: number }) {
  const ref = useWindow(start, start + dur, (t, g) => {
    g.scale.setScalar(size * (0.4 + t * 1.6));
    ((g.children[0] as Mesh).material as { opacity: number }).opacity = 0.9 * (1 - t);
  });
  const e = useMemo(() => new Euler().setFromQuaternion(quat.clone().multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2))), [quat]);
  return (
    <group ref={ref} position={at} rotation={e} visible={false}>
      <mesh>
        <ringGeometry args={[0.7, 1, 28]} />
        {glow(color)}
      </mesh>
    </group>
  );
}

/** A glowing hexagon plate facing `facing` (shield bash, Bulwark barrier). */
function HexPlate({ at, facing, start, dur, color, push = 0 }: { at: Vector3; facing: number; start: number; dur: number; color: string; push?: number }) {
  const ref = useWindow(start, start + dur, (t, g) => {
    const pop = t < 0.25 ? t / 0.25 : 1;
    g.scale.setScalar(0.6 + pop * 0.5);
    g.position.z = push * t;
    g.children.forEach((c, i) => (((c as Mesh).material as { opacity: number }).opacity = (i ? 0.25 : 0.95) * (1 - Math.max(0, t - 0.5) * 2)));
  });
  return (
    <group position={at} rotation={[0, facing, 0]}>
      <group ref={ref} visible={false}>
        <mesh rotation={[0, 0, Math.PI / 6]}>
          <ringGeometry args={[0.62, 0.72, 6]} />
          {glow(color)}
        </mesh>
        <mesh rotation={[0, 0, Math.PI / 6]}>
          <circleGeometry args={[0.66, 6]} />
          {glow(color, 0.25)}
        </mesh>
      </group>
    </group>
  );
}

/** Fading after-images strung from a to b (phase dash). */
function Ghosts({ a, b, start, color, n = 4 }: { a: Vector3; b: Vector3; start: number; color: string; n?: number }) {
  return (
    <>
      {Array.from({ length: n }, (_, i) => {
        const at = a.clone().lerp(b, (i + 1) / (n + 1));
        return <GhostOne key={i} at={at} start={start + i * 45} color={color} />;
      })}
    </>
  );
}
function GhostOne({ at, start, color }: { at: Vector3; start: number; color: string }) {
  const ref = useWindow(start, start + 420, (t, g) => {
    ((g.children[0] as Mesh).material as { opacity: number }).opacity = 0.45 * (1 - t);
    g.scale.set(1 - t * 0.3, 1, 1 - t * 0.3);
  });
  return (
    <group ref={ref} position={[at.x, at.y - 0.1, at.z]} visible={false}>
      <mesh>
        <capsuleGeometry args={[0.28, 0.9, 2, 8]} />
        {glow(color, 0.45)}
      </mesh>
    </group>
  );
}

/** A chain of links that shoots out to the target by `impact`, then reels back. */
function Chain({ a, b, start, impact, color }: { a: Vector3; b: Vector3; start: number; impact: number; color: string }) {
  const N = 14;
  const q = useMemo(() => quatTo(a, b), [a, b]);
  const ref = useWindow(start, impact + 420, (_t, g) => {
    const now = performance.now();
    const k = now < impact ? (now - start) / (impact - start) : 1 - (now - impact) / 420;
    g.children.forEach((c, i) => {
      const f = (i / (N - 1)) * Math.max(0, k);
      c.position.lerpVectors(a, b, f);
      c.visible = k > 0;
    });
  });
  return (
    <group ref={ref} visible={false}>
      {Array.from({ length: N }, (_, i) => (
        <mesh key={i} quaternion={q}>
          <torusGeometry args={[0.07, 0.022, 4, 10]} />
          {i === N - 1 ? glow(color) : <meshStandardMaterial color="#8d8f94" metalness={0.9} roughness={0.35} />}
        </mesh>
      ))}
    </group>
  );
}

// ───────────── signature styles ─────────────

type Style = "pulse" | "arc" | "cannon" | "bash" | "burst" | "swarm" | "rail" | "shred" | "crescent" | "slug" | "chain" | "mortar" | "needle" | "phase";
/** Weapon id -> signature effect. Weapons not listed use the generic look of their kind. */
export const WEAPON_FX: Record<string, Style> = {
  "ma-lancer-carbine": "pulse",
  "ma-lancer-blade": "arc",
  "ma-bastion-cannon": "cannon",
  "ma-bastion-bash": "bash",
  "ma-strider-rifle": "burst",
  "ma-seraph-missiles": "swarm",
  "ma-seraph-rail": "rail",
  "ad-ravager-smg": "shred",
  "ad-ravager-axe": "crescent",
  "ad-husk-rifle": "slug",
  "ad-mauler-hook": "chain",
  "ad-mauler-mortar": "mortar",
  "ad-wraith-needle": "needle",
  "ad-wraith-phase": "phase",
};
/** Units that throw up a hex barrier when they are hit. */
const BARRIER_UNITS = new Set(["ma-bastion"]);

function Signature({ style, anim, from, muzzle, targets, impact }: { style: Style; anim: AttackAnim; from: Vector3; muzzle: Vector3; targets: Vector3[]; impact: number }) {
  const c = anim.color;
  const t0 = targets[0]!;
  const facing = Math.atan2(t0.x - from.x, t0.z - from.z);
  const flight = (speed: number) => Math.max(120, Math.min(360, from.distanceTo(t0) * speed));

  switch (style) {
    case "pulse": {
      // Two long beam-rifle streaks, then a bright pop.
      const f = flight(40);
      return (
        <>
          {[1, 0].map((i) => (
            <group key={i}>
              <Flash at={muzzle} start={impact - f - i * 110} dur={120} color={c} size={0.22} />
              <Bolt a={muzzle} b={t0} start={impact - f - i * 110} dur={f} color={c} len={1.1} />
            </group>
          ))}
          <Flash at={t0} start={impact} dur={260} color="#ffffff" size={0.4} />
          <Sparks at={t0} start={impact} color={c} count={12} />
        </>
      );
    }
    case "arc":
      return (
        <>
          <Slash at={t0} facing={facing} start={impact - 160} color={c} />
          <group rotation={[0, 0, 0]}>
            <Slash at={t0.clone().add(new Vector3(0, 0.15, 0))} facing={facing + Math.PI / 2} start={impact - 40} color="#ffffff" />
          </group>
          <Flash at={t0} start={impact} dur={240} color="#ffffff" size={0.32} />
          <Sparks at={t0} start={impact} color={c} count={16} />
        </>
      );
    case "cannon": {
      const f = 230;
      const q = quatTo(muzzle, t0);
      return (
        <>
          <Flash at={muzzle} start={impact - f} dur={180} color="#ffc070" size={0.45} />
          <RingPulse at={muzzle} quat={q} start={impact - f} color="#ffd9a0" size={0.45} dur={420} />
          <Puff at={muzzle} start={impact - f} dur={900} size={0.4} />
          <Projectile a={muzzle} b={t0} start={impact - f} dur={f} color="#ffb24a" size={2.6} />
          <Flash at={t0} start={impact} dur={420} color="#ffb24a" size={0.65} />
          <Shockwave at={t0} start={impact} color={c} />
          <Sparks at={t0} start={impact} color="#ffb24a" count={16} />
          <Puff at={t0} start={impact + 60} dur={1000} size={0.55} color="#5c5c5c" />
        </>
      );
    }
    case "bash":
      return (
        <>
          <HexPlate at={from.clone().add(new Vector3(0, 0.9, 0))} facing={facing} start={impact - 260} dur={520} color={c} push={0.9} />
          <Flash at={t0} start={impact} dur={220} color="#ffffff" size={0.35} />
          <Shockwave at={t0} start={impact} color={c} />
        </>
      );
    case "swarm": {
      // Four small missiles per target, staggered, weaving on different curves.
      return (
        <>
          {targets.map((t, ti) =>
            [0, 1, 2, 3].map((i) => {
              const land = impact + ti * 50 + i * 35 - 105;
              const fl = 520;
              return (
                <group key={`${ti}-${i}`}>
                  <Missile a={muzzle} b={t} start={land - fl} dur={fl} color={c} arc={1.1 + i * 0.35} side={(i % 2 ? 1 : -1) * (0.4 + i * 0.15)} trail={5} />
                  <Flash at={t} start={land} dur={300} color="#ffb24a" size={0.38} />
                </group>
              );
            }),
          )}
          {targets.map((t, ti) => (
            <Shockwave key={ti} at={t} start={impact + ti * 50} color={c} />
          ))}
        </>
      );
    }
    case "rail": {
      const q = quatTo(muzzle, t0);
      const ground = new Vector3(t0.x, t0.y - 0.7, t0.z);
      return (
        <>
          <Reticle at={ground} start={anim.born - 600} end={impact} color="#ff3b30" />
          <Flash at={muzzle} start={anim.born - 200} dur={impact - anim.born + 260} color="#ff5a4a" size={0.22} />
          <Beam a={muzzle} b={t0} start={impact - 40} color="#ff3b30" />
          {[0.25, 0.5, 0.75].map((k, i) => (
            <RingPulse key={k} at={muzzle.clone().lerp(t0, k)} quat={q} start={impact - 30 + i * 40} color="#ff6b5e" size={0.3} />
          ))}
          <Flash at={t0} start={impact} dur={340} color="#ffffff" size={0.45} />
          <Sparks at={t0} start={impact} color="#ff6b5e" count={16} />
        </>
      );
    }
    case "burst":
    case "shred":
    case "slug":
    case "needle": {
      const cfg = {
        burst: { n: anim.shots + 1, gap: 65, size: 1.2, speed: 55, col: c, len: 0 },
        shred: { n: Math.min(9, anim.shots * 2 + 1), gap: 35, size: 0.9, speed: 45, col: "#ff6a3d", len: 0 },
        slug: { n: Math.max(2, Math.min(3, anim.shots)), gap: 150, size: 2.1, speed: 70, col: "#ffb24a", len: 0 },
        needle: { n: Math.min(8, anim.shots * 2 + 2), gap: 30, size: 1, speed: 30, col: "#c48bff", len: 0.5 },
      }[style];
      const f = flight(cfg.speed);
      return (
        <>
          {Array.from({ length: cfg.n }, (_, i) => {
            const fire = impact - f - (cfg.n - 1 - i) * cfg.gap;
            const jitter = new Vector3(((i * 37) % 7) / 25 - 0.12, ((i * 53) % 5) / 25 - 0.08, ((i * 29) % 7) / 25 - 0.12);
            const to = t0.clone().add(jitter);
            return (
              <group key={i}>
                <Flash at={muzzle} start={fire} dur={style === "slug" ? 150 : 80} color={cfg.col} size={style === "slug" ? 0.3 : 0.16} />
                {cfg.len ? (
                  <Bolt a={muzzle} b={to} start={fire} dur={f} color={cfg.col} len={cfg.len} width={0.018} />
                ) : (
                  <Projectile a={muzzle} b={to} start={fire} dur={f} color={cfg.col} size={cfg.size} />
                )}
                <Sparks at={to} start={fire + f} color={cfg.col} count={style === "slug" ? 10 : 5} />
                {(style === "slug" || style === "burst") && <Sparks at={muzzle} start={fire} color="#d9a441" count={2} />}
              </group>
            );
          })}
          {style === "slug" && <Puff at={muzzle} start={impact - f - 150} dur={800} size={0.3} />}
          <Flash at={t0} start={impact} dur={220} color="#ffffff" size={style === "slug" ? 0.4 : 0.28} />
        </>
      );
    }
    case "crescent":
      return (
        <>
          {[0, 1].map((i) => (
            <group key={i} scale={1.5 - i * 0.25}>
              <Slash at={t0.clone().multiplyScalar(1 / (1.5 - i * 0.25))} facing={facing + (i ? 0.5 : -0.3)} start={impact - 180 + i * 110} color={i ? "#ff3d7f" : "#ff8f3d"} />
            </group>
          ))}
          <Shockwave at={t0} start={impact} color="#ff6a3d" />
          <Flash at={t0} start={impact} dur={300} color="#ffd0a0" size={0.45} />
          <Sparks at={t0} start={impact} color="#ff8f3d" count={18} />
        </>
      );
    case "chain":
      return (
        <>
          <Flash at={muzzle} start={anim.born} dur={120} color={c} size={0.2} />
          <Chain a={muzzle} b={t0} start={anim.born} impact={impact} color={c} />
          <Flash at={t0} start={impact} dur={220} color="#ffffff" size={0.3} />
          <Sparks at={t0} start={impact} color={c} count={10} />
        </>
      );
    case "mortar":
      return (
        <>
          {targets.map((t, ti) =>
            [0, 1, 2].map((i) => {
              const land = impact + ti * 60 + (i - 2) * 110;
              const fl = 650;
              const off = new Vector3((i - 1) * 0.35, 0, ((i * 7) % 3) * 0.15 - 0.15);
              return (
                <group key={`${ti}-${i}`}>
                  <Puff at={muzzle} start={land - fl} dur={700} size={0.25} />
                  <Missile a={muzzle} b={t.clone().add(off)} start={land - fl} dur={fl} color="#ffb24a" arc={3.2} trail={6} />
                  <Flash at={t.clone().add(off)} start={land} dur={420} color="#ffb24a" size={0.55} />
                  <Sparks at={t.clone().add(off)} start={land} color="#ffb24a" count={8} />
                </group>
              );
            }),
          )}
          {targets.map((t, ti) => (
            <group key={ti}>
              <Shockwave at={t} start={impact + ti * 60} color={c} />
              <Puff at={t} start={impact + ti * 60 + 60} dur={1100} size={0.6} color="#555555" />
            </group>
          ))}
        </>
      );
    case "phase":
      return (
        <>
          <Ghosts a={from.clone().add(new Vector3(0, 0.9, 0))} b={t0} start={impact - 260} color="#b07bff" />
          <Slash at={t0} facing={facing + 0.6} start={impact - 120} color="#b07bff" />
          <Slash at={t0} facing={facing - 0.6} start={impact - 40} color="#ffffff" />
          <Flash at={t0} start={impact} dur={240} color="#e0c8ff" size={0.35} />
          <Sparks at={t0} start={impact} color="#b07bff" count={14} />
        </>
      );
  }
}

// ───────────── one attack ─────────────

function Attack({ anim, pos }: { anim: AttackAnim; pos: Pos }) {
  const from = pos(anim.from);
  const muzzle = from.clone().add(new Vector3(0, 1.15, 0));
  const targets = anim.to.map((h) => pos(h).add(new Vector3(0, 0.75, 0)));
  const impact = anim.born + IMPACT_MS[anim.kind];
  const c = anim.color;
  const style = anim.weaponId ? WEAPON_FX[anim.weaponId] : undefined;
  if (style) return <Signature style={style} anim={anim} from={from} muzzle={muzzle} targets={targets} impact={impact} />;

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

/** Hex barrier flashing up in front of a barrier unit at the moment it is hit. */
function Barriers({ s, anim, pos }: { s: GameState; anim: AttackAnim; pos: Pos }) {
  const from = pos(anim.from);
  const impact = anim.born + IMPACT_MS[anim.kind];
  return (
    <>
      {anim.to.map((h, i) => {
        const u = Object.values(s.units).find((x) => x.hex && x.hex.q === h.q && x.hex.r === h.r);
        if (!u || !BARRIER_UNITS.has(u.defId)) return null;
        const at = pos(h);
        const facing = Math.atan2(from.x - at.x, from.z - at.z);
        const front = at.clone().add(new Vector3(Math.sin(facing) * 0.55, 0.95, Math.cos(facing) * 0.55));
        return <HexPlate key={i} at={front} facing={facing} start={impact - 90} dur={560} color="#ffb347" />;
      })}
    </>
  );
}

export function AttackLayer({ s, pos }: { s: GameState; pos: Pos }) {
  const attacks = useGame((x) => x.attacks);
  return (
    <>
      {attacks.map((a) => (
        <group key={a.id}>
          <Attack anim={a} pos={pos} />
          <Barriers s={s} anim={a} pos={pos} />
        </group>
      ))}
    </>
  );
}
