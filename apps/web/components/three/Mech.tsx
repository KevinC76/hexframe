"use client";
/**
 * Procedural low-poly mech kit. Every HEXFRAME unit is assembled from primitives
 * (no external models), keyed by the unit's `modelKey`. Flat shading keeps the
 * chunky low-poly look.
 */
import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import type { Group } from "three";

type Weapon = "rifle" | "blade" | "cannon" | "axe" | "shield" | "missiles" | "hook" | "pistol";
interface Spec {
  torso: [number, number, number];
  leg: number;
  legW: number;
  arm: number;
  head: "visor" | "horn" | "dome" | "slit";
  weapon: Weapon;
  offhand?: Weapon;
  wings?: boolean;
  hover?: boolean;
  spikes?: boolean;
  scale: number;
}

const SPECS: Record<string, Spec> = {
  lancer: { torso: [0.42, 0.38, 0.28], leg: 0.42, legW: 0.11, arm: 0.36, head: "horn", weapon: "rifle", offhand: "blade", scale: 1 },
  bastion: { torso: [0.56, 0.44, 0.38], leg: 0.36, legW: 0.16, arm: 0.36, head: "visor", weapon: "cannon", offhand: "shield", scale: 1.08 },
  strider: { torso: [0.4, 0.34, 0.28], leg: 0.38, legW: 0.11, arm: 0.32, head: "visor", weapon: "rifle", scale: 0.92 },
  seraph: { torso: [0.36, 0.34, 0.26], leg: 0.36, legW: 0.09, arm: 0.32, head: "dome", weapon: "missiles", wings: true, hover: true, scale: 0.98 },
  ravager: { torso: [0.44, 0.38, 0.3], leg: 0.4, legW: 0.12, arm: 0.36, head: "horn", weapon: "pistol", offhand: "axe", spikes: true, scale: 1.02 },
  husk: { torso: [0.46, 0.3, 0.34], leg: 0.32, legW: 0.13, arm: 0.3, head: "slit", weapon: "rifle", scale: 0.9 },
  mauler: { torso: [0.58, 0.46, 0.4], leg: 0.38, legW: 0.17, arm: 0.38, head: "slit", weapon: "cannon", offhand: "hook", scale: 1.12 },
  wraith: { torso: [0.34, 0.36, 0.24], leg: 0.42, legW: 0.08, arm: 0.34, head: "dome", weapon: "pistol", offhand: "blade", hover: true, wings: true, scale: 0.95 },
};

function WeaponMesh({ kind, accent, metal }: { kind: Weapon; accent: string; metal: string }) {
  switch (kind) {
    case "rifle":
      return (
        <group>
          <mesh position={[0, -0.05, 0.18]}>
            <boxGeometry args={[0.07, 0.08, 0.42]} />
            <meshStandardMaterial color={metal} flatShading />
          </mesh>
          <mesh position={[0, -0.02, 0.42]}>
            <boxGeometry args={[0.04, 0.04, 0.12]} />
            <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={0.6} />
          </mesh>
        </group>
      );
    case "pistol":
      return (
        <mesh position={[0, -0.05, 0.12]}>
          <boxGeometry args={[0.06, 0.08, 0.22]} />
          <meshStandardMaterial color={metal} flatShading />
        </mesh>
      );
    case "cannon":
      return (
        <mesh position={[0, 0.02, 0.22]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.07, 0.09, 0.6, 6]} />
          <meshStandardMaterial color={metal} flatShading />
        </mesh>
      );
    case "missiles":
      return (
        <mesh position={[0, 0.1, 0]}>
          <boxGeometry args={[0.16, 0.14, 0.24]} />
          <meshStandardMaterial color={accent} flatShading />
        </mesh>
      );
    case "blade":
      return (
        <mesh position={[0, -0.1, 0.32]}>
          <boxGeometry args={[0.03, 0.04, 0.55]} />
          <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={1.6} />
        </mesh>
      );
    case "axe":
      return (
        <group position={[0, -0.12, 0.2]}>
          <mesh>
            <boxGeometry args={[0.04, 0.04, 0.4]} />
            <meshStandardMaterial color={metal} flatShading />
          </mesh>
          <mesh position={[0, 0.06, 0.18]}>
            <boxGeometry args={[0.03, 0.18, 0.12]} />
            <meshStandardMaterial color="#ff7a2a" emissive="#ff5a00" emissiveIntensity={1.2} />
          </mesh>
        </group>
      );
    case "shield":
      return (
        <mesh position={[0.06, -0.04, 0.1]}>
          <boxGeometry args={[0.05, 0.42, 0.3]} />
          <meshStandardMaterial color={accent} flatShading />
        </mesh>
      );
    case "hook":
      return (
        <mesh position={[0, -0.1, 0.16]} rotation={[0, 0, Math.PI / 4]}>
          <torusGeometry args={[0.08, 0.025, 4, 6, Math.PI * 1.4]} />
          <meshStandardMaterial color={metal} flatShading />
        </mesh>
      );
  }
}

export function Mech({
  modelKey,
  color,
  accent,
  active,
  facing = 0,
}: {
  modelKey: string;
  color: string;
  accent: string;
  active: boolean;
  facing?: number;
}) {
  const spec = SPECS[modelKey] ?? SPECS.strider!;
  const root = useRef<Group>(null);
  const metal = "#59606e";
  const [tw, th, td] = spec.torso;
  const hip = spec.leg + 0.04 + (spec.hover ? 0.12 : 0);

  useFrame(({ clock }) => {
    if (!root.current) return;
    const t = clock.getElapsedTime();
    root.current.position.y = spec.hover ? Math.sin(t * 2) * 0.04 : Math.sin(t * 1.6) * 0.01;
    if (active) root.current.rotation.y = facing + Math.sin(t * 1.2) * 0.15;
    else root.current.rotation.y = facing;
  });

  return (
    <group ref={root} scale={spec.scale}>
      {/* legs */}
      {[-1, 1].map((s) => (
        <group key={s} position={[s * (tw / 2 - spec.legW / 2), hip, 0]}>
          <mesh position={[0, -spec.leg / 2, 0]}>
            <boxGeometry args={[spec.legW, spec.leg, spec.legW * 1.2]} />
            <meshStandardMaterial color={color} flatShading />
          </mesh>
          <mesh position={[0, -spec.leg + 0.02, 0.04]}>
            <boxGeometry args={[spec.legW * 1.3, 0.06, spec.legW * 2]} />
            <meshStandardMaterial color={metal} flatShading />
          </mesh>
        </group>
      ))}
      {/* torso */}
      <mesh position={[0, hip + th / 2, 0]}>
        <boxGeometry args={[tw, th, td]} />
        <meshStandardMaterial color={color} flatShading />
      </mesh>
      <mesh position={[0, hip + th * 0.6, td / 2 + 0.01]}>
        <boxGeometry args={[tw * 0.5, th * 0.25, 0.03]} />
        <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={0.5} />
      </mesh>
      {/* head */}
      <group position={[0, hip + th + 0.09, 0]}>
        <mesh>
          {spec.head === "dome" ? <sphereGeometry args={[0.1, 6, 4]} /> : <boxGeometry args={[0.16, 0.14, 0.16]} />}
          <meshStandardMaterial color={color} flatShading />
        </mesh>
        <mesh position={[0, 0.01, 0.08]}>
          <boxGeometry args={[spec.head === "slit" ? 0.14 : 0.1, 0.03, 0.02]} />
          <meshStandardMaterial color="#9ff7ff" emissive="#7ff0ff" emissiveIntensity={2} />
        </mesh>
        {spec.head === "horn" && (
          <mesh position={[0, 0.1, 0.02]} rotation={[0.3, 0, 0]}>
            <coneGeometry args={[0.03, 0.14, 4]} />
            <meshStandardMaterial color={accent} flatShading />
          </mesh>
        )}
      </group>
      {/* shoulders + arms */}
      {[-1, 1].map((s) => (
        <group key={s} position={[s * (tw / 2 + 0.07), hip + th - 0.05, 0]}>
          <mesh position={[0, 0.03, 0]}>
            <boxGeometry args={[0.14, 0.12, 0.18]} />
            <meshStandardMaterial color={spec.spikes ? accent : color} flatShading />
          </mesh>
          {spec.spikes && (
            <mesh position={[s * 0.05, 0.13, 0]}>
              <coneGeometry args={[0.04, 0.14, 4]} />
              <meshStandardMaterial color={metal} flatShading />
            </mesh>
          )}
          <mesh position={[0, -spec.arm / 2, 0.02]}>
            <boxGeometry args={[0.08, spec.arm, 0.09]} />
            <meshStandardMaterial color={metal} flatShading />
          </mesh>
          <group position={[0, -spec.arm, 0.04]}>
            {s === 1 ? (
              <WeaponMesh kind={spec.weapon} accent={accent} metal={metal} />
            ) : spec.offhand ? (
              <WeaponMesh kind={spec.offhand} accent={accent} metal={metal} />
            ) : null}
          </group>
        </group>
      ))}
      {/* wings / thrusters */}
      {spec.wings &&
        [-1, 1].map((s) => (
          <mesh key={s} position={[s * 0.24, hip + th * 0.7, -td / 2 - 0.05]} rotation={[0.2, s * 0.5, s * 0.5]}>
            <boxGeometry args={[0.04, 0.32, 0.14]} />
            <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={0.4} flatShading />
          </mesh>
        ))}
      {spec.hover && (
        <mesh position={[0, 0.06, 0]}>
          <cylinderGeometry args={[0.18, 0.04, 0.08, 6]} />
          <meshStandardMaterial color="#7ff0ff" emissive="#7ff0ff" emissiveIntensity={1.5} transparent opacity={0.5} />
        </mesh>
      )}
    </group>
  );
}
