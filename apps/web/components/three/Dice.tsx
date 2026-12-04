"use client";
/**
 * Animated ten-sided dice (pentagonal trapezohedron). The server already rolled:
 * every die is thrown, tumbles, bounces and settles with the server's value facing the camera.
 */
import { Canvas, useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import { BufferGeometry, CanvasTexture, Color, Float32BufferAttribute, Matrix4, MeshStandardMaterial, Quaternion, SRGBColorSpace, Vector3, type Group } from "three";

export const ROLL_MS = 1100;
export const STAGGER_MS = 70;
/** Direction from the tray toward the dice camera (camera sits at (0, 5.2, 6.0) for one row). */
const TO_CAMERA = new Vector3(0, 5.2, 6.0).normalize();

// ───────────── geometry ─────────────

/** Face i (0..9) shows label FACE_LABEL[i]. Upper kites are odd numbers, lower kites even ones. */
const FACE_LABEL = [1, 3, 5, 7, 9, 2, 4, 6, 8, 10];

function buildD10() {
  const H = 1;
  const Z = 0.11;
  const R = 0.95;
  const T = new Vector3(0, H, 0);
  const B = new Vector3(0, -H, 0);
  const U = (k: number) => new Vector3(R * Math.cos((2 * Math.PI * k) / 5), Z, R * Math.sin((2 * Math.PI * k) / 5));
  const L = (k: number) => new Vector3(R * Math.cos(((2 * k + 1) * Math.PI) / 5), -Z, R * Math.sin(((2 * k + 1) * Math.PI) / 5));
  // Each kite: [tip, left, far, right]; uv: tip top, far bottom.
  const kites: Vector3[][] = [];
  for (let k = 0; k < 5; k++) kites.push([T, U(k + 1), L(k), U(k)]);
  for (let k = 0; k < 5; k++) kites.push([B, L(k), U(k + 1), L(k + 1)]);
  const pos: number[] = [];
  const uv: number[] = [];
  const geo = new BufferGeometry();
  const normals: Vector3[] = [];
  const ups: Vector3[] = [];
  kites.forEach((kite, i) => {
    const [a, b, c, d] = kite as [Vector3, Vector3, Vector3, Vector3];
    const center = a.clone().add(b).add(c).add(d).multiplyScalar(0.25);
    const n = center.clone().normalize();
    // Text "up" points from the face centre toward the tip; "right" as seen from outside.
    const up = a.clone().sub(center);
    up.sub(n.clone().multiplyScalar(up.dot(n))).normalize();
    const right = up.clone().cross(n);
    const [left, rgt] = b.clone().sub(center).dot(right) < 0 ? [b, d] : [d, b];
    // Two counter-clockwise triangles (seen from outside): tip-left-far, tip-far-right.
    pos.push(...a.toArray(), ...left.toArray(), ...c.toArray(), ...a.toArray(), ...c.toArray(), ...rgt.toArray());
    uv.push(0.5, 1, 0, 0.42, 0.5, 0, 0.5, 1, 0.5, 0, 1, 0.42);
    geo.addGroup(i * 6, 6, i);
    normals.push(n);
    ups.push(up);
  });
  geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  return { geo, normals, ups };
}

function faceTexture(label: number) {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = "#111827";
  g.font = "900 64px ui-sans-serif, system-ui, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(String(label), 64, 70);
  if (label === 6 || label === 9) g.fillRect(46, 104, 36, 6); // underline to tell 6 and 9 apart
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

// ───────────── one die ─────────────

export type DieTone = "hit" | "crit" | "miss" | "fail" | "neutral";
const TONE: Record<DieTone, string> = { hit: "#22c55e", crit: "#facc15", miss: "#64748b", fail: "#ef4444", neutral: "#cbd5e1" };

/** Deterministic pseudo-random per (roll, die) so both players see the same tumble. */
const rand = (seed: number, salt: number) => {
  const x = Math.sin(seed * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

function Die({
  value,
  index,
  slot,
  born,
  seed,
  tone,
  shared,
}: {
  value: number;
  index: number;
  slot: Vector3;
  born: number;
  seed: number;
  tone: DieTone;
  shared: ReturnType<typeof useDiceKit>;
}) {
  const ref = useRef<Group>(null);
  const face = FACE_LABEL.indexOf(value);
  // Target orientation: chosen face normal → toward the camera, with a stable twist.
  const target = useMemo(() => {
    // Rotate the face basis (normal, text-up) onto (toward camera, screen-up), then add a small twist.
    const toCam = TO_CAMERA.clone();
    const screenUp = new Vector3(0, 1, 0).sub(toCam.clone().multiplyScalar(toCam.y)).normalize();
    const n = shared.normals[face]!;
    const up = shared.ups[face]!;
    const src = new Matrix4().makeBasis(up.clone().cross(n), up, n);
    const dst = new Matrix4().makeBasis(screenUp.clone().cross(toCam), screenUp, toCam);
    const q = new Quaternion().setFromRotationMatrix(dst.multiply(src.transpose()));
    const twist = new Quaternion().setFromAxisAngle(toCam, (rand(seed, index) - 0.5) * 0.5);
    return twist.multiply(q);
  }, [face, seed, index, shared.normals, shared.ups]);
  const spinAxis = useMemo(() => new Vector3(rand(seed, index + 1) - 0.5, rand(seed, index + 2) - 0.5, rand(seed, index + 3) - 0.5).normalize(), [seed, index]);
  const start = useMemo(() => new Vector3(-6 - rand(seed, index + 4) * 2, 2.5, 1 + rand(seed, index + 5)), [seed, index]);
  const tmp = useMemo(() => new Quaternion(), []);
  const mats = useMemo(
    () =>
      shared.textures.map(
        (map) => new MeshStandardMaterial({ map, color: "#ffffff", roughness: 0.35, metalness: 0.15, flatShading: true, emissive: new Color("#000000") }),
      ),
    [shared.textures],
  );
  useFrame(() => {
    const g = ref.current;
    if (!g) return;
    const t = (performance.now() - born - index * STAGGER_MS) / ROLL_MS;
    g.visible = t >= 0;
    if (t < 0) return;
    const k = Math.min(1, t);
    // Position: fly in, bounce twice with decaying height.
    const ease = 1 - Math.pow(1 - Math.min(1, k * 1.4), 3);
    g.position.lerpVectors(start, slot, ease);
    g.position.y = slot.y + Math.abs(Math.cos(k * Math.PI * 2.5)) * 1.6 * Math.pow(1 - k, 2);
    // Rotation: fast tumble that slows down, then snaps (slerp) onto the result face.
    const spin = (1 - k) * (1 - k) * 22;
    tmp.setFromAxisAngle(spinAxis, spin);
    const settle = Math.max(0, (k - 0.55) / 0.45);
    g.quaternion.copy(tmp.multiply(target)).slerp(target, settle * settle * (3 - 2 * settle));
    // Glow by result once settled.
    const glow = k >= 1 ? Math.min(1, (t - 1) * 4) : 0;
    for (const m of mats) {
      m.emissive.set(TONE[tone]);
      m.emissiveIntensity = glow * 0.45;
      m.color.set(k >= 1 ? new Color("#ffffff").lerp(new Color(TONE[tone]), glow * 0.55) : "#ffffff");
    }
  });
  return (
    <group ref={ref} visible={false} scale={0.56}>
      <mesh geometry={shared.geo} material={mats} />
    </group>
  );
}

function useDiceKit() {
  return useMemo(() => {
    const { geo, normals, ups } = buildD10();
    const textures = FACE_LABEL.map(faceTexture);
    return { geo, normals, ups, textures };
  }, []);
}

function Tray({ values, tones, born, seed }: { values: number[]; tones: DieTone[]; born: number; seed: number }) {
  const kit = useDiceKit();
  const perRow = 5;
  const rows = Math.ceil(values.length / perRow);
  return (
    <>
      {values.map((v, i) => {
        const row = Math.floor(i / perRow);
        const inRow = Math.min(perRow, values.length - row * perRow);
        const x = ((i % perRow) - (inRow - 1) / 2) * 1.25;
        const z = (row - (rows - 1) / 2) * 1.25;
        return <Die key={`${seed}-${i}`} value={v} index={i} slot={new Vector3(x, 0, z)} born={born} seed={seed} tone={tones[i] ?? "neutral"} shared={kit} />;
      })}
    </>
  );
}

export default function DiceCanvas({ values, tones, born, seed }: { values: number[]; tones: DieTone[]; born: number; seed: number }) {
  const rows = Math.ceil(values.length / 5);
  return (
    <Canvas
      gl={{ alpha: true, antialias: true }}
      camera={{ position: [0, 5.2 * (0.72 + rows * 0.16), 6.0 * (0.72 + rows * 0.16)], fov: 34 }}
      dpr={[1, 2]}
      style={{ background: "transparent" }}
      onCreated={({ camera }) => camera.lookAt(0, 0, 0)}
    >
      <ambientLight intensity={0.9} />
      <directionalLight position={[3, 6, 4]} intensity={1.6} />
      <pointLight position={[-3, 3, 2]} intensity={6} color="#7dd3fc" />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.45, 0]}>
        <circleGeometry args={[4, 40]} />
        <meshStandardMaterial color="#0f172a" transparent opacity={0.55} roughness={0.9} />
      </mesh>
      <Tray values={values} tones={tones} born={born} seed={seed} />
    </Canvas>
  );
}
