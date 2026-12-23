/**
 * 一隻長頸鹿，站著 3.4 單位高，肚子在原點，臉朝右、圍巾往左飄。
 * 脖子的長度就是這一課要看的東西；臉和圍巾讓左右、上下反過來都認得出來。
 */
import type { PenName, Pt } from '../../paper/pen';
import { PENS } from '../../paper/pen';
import type { Plot } from '../../paper/plot';
import { act, type Mat } from './mat';
import { smooth } from './strokes';

interface Part {
  points: Pt[];
  /** 塗色鉛筆 */
  fill?: boolean;
  /** 塗滿 */
  solid?: boolean;
  thin?: boolean;
}

/** 外框：從下巴沿著脖子前緣往下，繞身體一圈，再從脖子後緣回到頭上 */
const BODY: Pt[] = [
  ...smooth([[0.78, 1.17], [0.68, 1.12], [0.6, 0.98], [0.5, 0.5], [0.42, 0.0], [0.4, -0.28]]),
  ...smooth([[0.4, -0.28], [0.36, -0.9], [0.38, -1.66]]),
  [0.24, -1.68],
  ...smooth([[0.2, -1.2], [0.14, -0.72]]),
  ...smooth([[0.14, -0.72], [-0.12, -0.78], [-0.42, -0.72]]),
  ...smooth([[-0.42, -0.72], [-0.44, -1.2], [-0.4, -1.66]]),
  [-0.54, -1.68],
  ...smooth([[-0.62, -1.1], [-0.74, -0.62], [-0.78, -0.34], [-0.66, -0.12], [-0.4, 0.02], [-0.1, 0.12], [0.08, 0.34], [0.2, 0.72], [0.34, 1.18], [0.4, 1.34]]),
];
const HEAD: Pt[] = smooth([[0.4, 1.34], [0.52, 1.47], [0.7, 1.46], [0.88, 1.34], [1.08, 1.24], [1.13, 1.14], [1.04, 1.08], [0.9, 1.1], [0.78, 1.17]]);
const blob = (cx: number, cy: number, r: number, k: number): Pt[] =>
  smooth(Array.from({ length: 7 }, (_, i): Pt => {
    const t = ((i % 6) / 6) * 2 * Math.PI + k;
    const q = r * (i % 2 ? 0.82 : 1.12);
    return [cx + Math.cos(t) * q, cy + Math.sin(t) * q];
  }), 3);

export const GIRAFFE: Part[] = [
  // 後面那兩隻腳先畫
  { points: smooth([[0.12, -0.74], [0.06, -1.1], [0.06, -1.56], [-0.05, -1.57], [-0.08, -1.1], [-0.06, -0.78]]), thin: true },
  { points: smooth([[-0.24, -0.75], [-0.26, -1.05], [-0.2, -1.56], [-0.31, -1.57], [-0.4, -1.12], [-0.41, -0.9]]), thin: true },
  { points: BODY },
  { points: HEAD },
  // 花紋
  ...([[-0.5, -0.3, 0.15, 0.3], [-0.18, -0.12, 0.13, 1], [0.12, -0.28, 0.14, 2], [-0.24, -0.5, 0.13, 0.7], [0.12, 0.1, 0.1, 1.4], [0.24, 0.36, 0.09, 0.2], [0.42, 0.98, 0.08, 1.1], [0.27, -0.62, 0.09, 0.4], [-0.56, -0.62, 0.1, 1.8]] as const)
    .map(([x, y, r, k]): Part => ({ points: blob(x, y, r, k), solid: true })),
  // 角、耳朵、眼睛、鼻孔、嘴
  { points: [[0.53, 1.46], [0.48, 1.65]] },
  { points: [[0.66, 1.47], [0.66, 1.67]] },
  { points: blob(0.475, 1.68, 0.045, 0), solid: true },
  { points: blob(0.66, 1.7, 0.045, 0), solid: true },
  { points: smooth([[0.42, 1.38], [0.28, 1.46], [0.17, 1.4], [0.3, 1.31], [0.4, 1.31]]) },
  { points: blob(0.7, 1.33, 0.038, 0), solid: true },
  { points: smooth([[0.94, 1.14], [0.86, 1.16], [0.8, 1.21]]), thin: true },
  // 尾巴
  { points: smooth([[-0.77, -0.28], [-0.92, -0.42], [-0.95, -0.72]]) },
  { points: smooth([[-0.95, -0.7], [-1.03, -0.86], [-0.94, -0.96], [-0.88, -0.84], [-0.95, -0.7]]), solid: true },
  // 圍巾
  { points: smooth([[0.3, 0.82], [0.46, 0.76], [0.6, 0.78], [0.57, 0.62], [0.42, 0.58], [0.23, 0.64], [0.3, 0.82]]), fill: true },
  { points: smooth([[0.27, 0.72], [0.02, 0.8], [-0.24, 0.68], [-0.5, 0.78], [-0.52, 0.6], [-0.26, 0.5], [0.0, 0.62], [0.24, 0.62]]), fill: true },
];
/** 輪廓（給虛線目標用）：身體、頭、圍巾 */
export const OUTLINE: Pt[][] = [BODY, HEAD, GIRAFFE[GIRAFFE.length - 1].points];

export function drawGiraffe(p: Plot, m: Mat, o: { pen?: PenName; alpha?: number; width?: number; part?: string; seed?: number } = {}): void {
  const { g } = p;
  const { pen = 'ink', alpha = 1, width = 3, seed = 0 } = o;
  const color = PENS[pen].color;
  const to = (v: Pt) => act(m, v);
  // 身體先墊一層紙色，兩隻疊在一起才分得出前後
  g.save();
  g.globalAlpha *= 0.55 * alpha;
  g.fillStyle = '#fbfcfe';
  for (const k of [BODY, HEAD]) {
    g.beginPath();
    k.forEach((v) => g.lineTo(...p.px(to(v))));
    g.fill();
  }
  g.restore();
  GIRAFFE.forEach((k, n) => {
    const pts = k.points.map(to);
    if (k.solid) {
      g.save();
      g.globalAlpha *= alpha * 0.88;
      g.fillStyle = color;
      g.beginPath();
      pts.forEach((v) => g.lineTo(...p.px(v)));
      g.fill();
      g.restore();
      return;
    }
    if (k.fill) p.poly(pts, { fill: pen, stroke: false, alpha, seed: seed + n });
    p.curve(pts, { pen, alpha, width: k.thin ? width * 0.7 : width, seed: seed + 60 + n, part: k.points === BODY ? o.part : undefined });
  });
}
