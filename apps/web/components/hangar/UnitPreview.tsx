"use client";
/**
 * 3D turntable for the hangar: shows the selected unit's model (a local model if installed,
 * otherwise the procedural mech) on a lit hex pedestal. Drag to orbit, scroll to zoom.
 */
import { CONTENT } from "@hexframe/content";
import { OrbitControls } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { useEffect, useRef, useState } from "react";
import type { Group } from "three";
import { LocalMech, useLocalModels } from "../three/LocalModels";
import { Mech } from "../three/Mech";

const FACTION_ACCENT: Record<string, string> = { accord: "#3fb8ff", dominion: "#ff4d5e" };

function Pedestal({ accent }: { accent: string }) {
  const ring = useRef<Group>(null);
  useFrame(({ clock }) => {
    if (ring.current) ring.current.rotation.y = clock.getElapsedTime() * 0.4;
  });
  return (
    <group>
      <mesh position={[0, -0.08, 0]} receiveShadow>
        <cylinderGeometry args={[1.15, 1.25, 0.16, 6]} />
        <meshStandardMaterial color="#1b2130" metalness={0.4} roughness={0.5} flatShading />
      </mesh>
      <group ref={ring}>
        <mesh position={[0, 0.005, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.95, 1.05, 6]} />
          <meshBasicMaterial color={accent} transparent opacity={0.85} />
        </mesh>
      </group>
      <pointLight position={[0, 0.3, 0]} color={accent} intensity={3} distance={2.5} />
    </group>
  );
}

const HANGAR_BASE = { radius: 1.0 };

function Model({ unitId, accent }: { unitId: string; accent: string }) {
  const models = useLocalModels();
  const def = CONTENT.units[unitId]!;
  // Show off the attack pose now and then (local models with an attack clip only).
  const [attackAt, setAttackAt] = useState<number>();
  useEffect(() => {
    const first = setTimeout(() => setAttackAt(performance.now()), 1500);
    const every = setInterval(() => setAttackAt(performance.now()), 6000);
    return () => (clearTimeout(first), clearInterval(every));
  }, []);
  return (
    <LocalMech
      manifest={models}
      unitId={unitId}
      accent={accent}
      active={false}
      attackAt={attackAt}
      base={HANGAR_BASE}
      fallback={
        <group scale={1.5}>
          <Mech modelKey={def.modelKey} color="#c9cdd6" accent={accent} active={false} facing={0} />
        </group>
      }
    />
  );
}

export default function UnitPreview({ unitId }: { unitId: string }) {
  const def = CONTENT.units[unitId]!;
  const accent = FACTION_ACCENT[def.factionId] ?? "#e8edf5";
  return (
    <Canvas shadows dpr={[1, 2]} camera={{ position: [2.4, 1.9, 3.6], fov: 34 }} gl={{ antialias: true }} data-testid="unit-preview">
      <color attach="background" args={["#0a0e17"]} />
      <fog attach="fog" args={["#0a0e17", 6, 12]} />
      <ambientLight intensity={0.55} />
      <directionalLight position={[3, 5, 4]} intensity={2.2} castShadow />
      <directionalLight position={[-4, 2, -3]} intensity={0.8} color={accent} />
      <Pedestal accent={accent} />
      {/* key resets the model when switching units */}
      <group key={unitId}>
        <Model unitId={unitId} accent={accent} />
      </group>
      <OrbitControls
        target={[0, 0.95, 0]}
        autoRotate
        autoRotateSpeed={1.4}
        enablePan={false}
        minDistance={2.2}
        maxDistance={6.5}
        minPolarAngle={0.3}
        maxPolarAngle={1.55}
      />
    </Canvas>
  );
}
