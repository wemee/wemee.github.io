/**
 * 塗鴉的那張臉：亂髮、護目鏡、吐舌頭（舌頭只在右邊，左右相反一眼看得出來）。
 * 半徑約 1，中心在原點。給任何變換就能把它拉歪、壓扁、搬走。
 */
import { PENS, type PenName, type Pt } from '../paper/pen';
import type { Plot } from '../paper/plot';

const arc = (cx: number, cy: number, r: number, from: number, to: number, n = 18): Pt[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = from + ((to - from) * i) / n;
    return [cx + Math.cos(t) * r, cy + Math.sin(t) * r];
  });

const hair: Pt[] = [];
for (let i = 0; i <= 14; i++) {
  const t = 3.35 - (i / 14) * 3.55;
  const r = i % 2 ? 1.06 + 0.12 * Math.sin(i * 2.4) + (i > 8 ? 0.1 : 0) : 0.74;
  hair.push([Math.cos(t) * r, Math.sin(t) * r]);
}

export const FACE: { points: Pt[]; fill?: boolean }[] = [
  { points: arc(0, 0, 0.8, 3.35, 6.1) },
  { points: hair },
  { points: arc(-0.33, 0.1, 0.25, 0.3, 6.6) },
  { points: arc(0.33, 0.1, 0.25, 2.8, 9.1) },
  { points: [[-0.08, 0.14], [0, 0.18], [0.08, 0.14]] },
  { points: [[-0.58, 0.14], [-0.78, 0.18]] },
  { points: [[0.58, 0.14], [0.78, 0.18]] },
  { points: arc(-0.29, 0.08, 0.065, 0, 6.3, 10), fill: true },
  { points: arc(0.37, 0.08, 0.065, 0, 6.3, 10), fill: true },
  { points: [[-0.36, -0.32], [-0.2, -0.43], [0, -0.47], [0.2, -0.42], [0.38, -0.28]] },
  { points: [[0.1, -0.45], [0.12, -0.62], [0.24, -0.66], [0.31, -0.55], [0.29, -0.37]] },
];

export function drawFace(p: Plot, f: (v: Pt) => Pt, o: { pen?: PenName; width?: number; alpha?: number; part?: string } = {}): void {
  const { g } = p;
  FACE.forEach((s, i) => {
    if (!s.fill) return p.curve(s.points.map(f), { pen: o.pen ?? 'ink', width: o.width ?? 2.2, alpha: o.alpha, part: o.part, seed: 40 + i });
    g.save();
    g.globalAlpha *= o.alpha ?? 1;
    g.fillStyle = PENS[o.pen ?? 'ink'].color;
    g.beginPath();
    s.points.forEach((v) => g.lineTo(...p.px(f(v))));
    g.fill();
    g.restore();
  });
}
