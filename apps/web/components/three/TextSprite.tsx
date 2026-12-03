"use client";
import { useEffect, useMemo } from "react";
import { CanvasTexture, LinearFilter, SRGBColorSpace } from "three";

/**
 * Billboarded text drawn into a canvas texture. No web fonts, no DOM portals:
 * it avoids external font fetches (CSP) and React-root churn from HTML overlays.
 */
export function TextSprite({
  lines,
  position,
  height = 0.42,
  opacity = 1,
}: {
  lines: { text: string; color: string; size?: number }[];
  position: [number, number, number];
  height?: number;
  opacity?: number;
}) {
  const sig = lines.map((l) => `${l.text}|${l.color}|${l.size ?? 1}`).join("\n");
  const { texture, aspect } = useMemo(() => {
    const scale = 4;
    const base = 22 * scale;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d")!;
    const fonts = lines.map((l) => `800 ${Math.round(base * (l.size ?? 1))}px ui-sans-serif, system-ui, sans-serif`);
    let w = 0;
    lines.forEach((l, i) => {
      ctx.font = fonts[i]!;
      w = Math.max(w, ctx.measureText(l.text).width);
    });
    const lineH = lines.map((l) => base * (l.size ?? 1) * 1.15);
    canvas.width = Math.ceil(w + 16 * scale);
    canvas.height = Math.ceil(lineH.reduce((a, b) => a + b, 0) + 8 * scale);
    let y = 4 * scale;
    lines.forEach((l, i) => {
      ctx.font = fonts[i]!;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.lineWidth = 6 * scale * 0.5;
      ctx.strokeStyle = "rgba(0,0,0,0.85)";
      ctx.strokeText(l.text, canvas.width / 2, y);
      ctx.fillStyle = l.color;
      ctx.fillText(l.text, canvas.width / 2, y);
      y += lineH[i]!;
    });
    const t = new CanvasTexture(canvas);
    t.colorSpace = SRGBColorSpace;
    t.minFilter = LinearFilter;
    return { texture: t, aspect: canvas.width / canvas.height };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);
  useEffect(() => () => texture.dispose(), [texture]);
  const h = height * lines.length;
  return (
    <sprite position={position} scale={[h * aspect, h, 1]} renderOrder={10}>
      <spriteMaterial map={texture} transparent opacity={opacity} depthTest={false} />
    </sprite>
  );
}
