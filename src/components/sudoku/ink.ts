/**
 * 紙上的鉛筆痕：一筆就是一串點，畫的時候掃成有粗細的帶子，再用紙紋咬掉一點。
 * 紙紋固定在紙上（不跟著筆跑），所以重疊的筆畫會在同一個凹洞一起缺墨，看起來才像真的鉛筆。
 */
import { createRng, type Rng } from '@/lib/kit/rng';

export type Pen = 'lead' | 'red' | 'blue';
export type Point = [number, number];

export interface Stroke {
  pen: Pen;
  /** 等距取樣過的點 */
  pts: Point[];
  width: number;
  alpha: number;
}

const COLORS: Record<Pen, [number, number, number]> = {
  lead: [36, 35, 42],
  red: [205, 38, 26],
  blue: [32, 78, 168],
};

/* ---- 筆畫 ---- */

/** 通過每一點的平滑曲線；同一點寫兩次就是轉角 */
function smooth(points: Point[], gap: number): Point[] {
  const out: Point[] = [];
  const last = points.length - 1;
  for (let i = 0; i < last; i++) {
    const [p0, p1, p2, p3] = [points[Math.max(i - 1, 0)], points[i], points[i + 1], points[Math.min(i + 2, last)]];
    const n = Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / gap);
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const at = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
      out.push([at(p0[0], p1[0], p2[0], p3[0]), at(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(points[last]);
  return out;
}

/** 手寫數字的骨架，x 0～1、y 0～1（高是寬的 1.5 倍）。7 有勾，台灣人都這樣寫 */
const GLYPHS: Point[][][] = [
  [],
  [[[0.36, 0.2], [0.58, 0.02], [0.58, 0.02], [0.52, 0.5], [0.46, 0.99]]],
  [[[0.12, 0.26], [0.26, 0.06], [0.56, 0.0], [0.82, 0.16], [0.74, 0.42], [0.42, 0.72], [0.08, 0.97], [0.08, 0.97], [0.46, 0.92], [0.94, 0.95]]],
  [[[0.16, 0.12], [0.44, 0.0], [0.76, 0.1], [0.74, 0.32], [0.38, 0.46], [0.38, 0.46], [0.78, 0.54], [0.88, 0.76], [0.62, 0.98], [0.28, 0.98], [0.08, 0.84]]],
  [[[0.54, 0.0], [0.34, 0.32], [0.04, 0.68], [0.04, 0.68], [0.5, 0.66], [0.98, 0.62]], [[0.7, 0.34], [0.66, 0.68], [0.62, 1.02]]],
  [[[0.26, 0.05], [0.22, 0.24], [0.18, 0.45], [0.18, 0.45], [0.48, 0.37], [0.82, 0.5], [0.86, 0.76], [0.62, 0.97], [0.3, 0.99], [0.08, 0.88]], [[0.25, 0.05], [0.56, 0.05], [0.9, 0.0]]],
  [[[0.72, 0.0], [0.38, 0.22], [0.14, 0.56], [0.16, 0.86], [0.48, 1.0], [0.82, 0.86], [0.84, 0.62], [0.54, 0.5], [0.26, 0.6], [0.15, 0.76]]],
  [[[0.1, 0.32], [0.13, 0.08], [0.13, 0.08], [0.5, 0.07], [0.9, 0.03], [0.9, 0.03], [0.62, 0.46], [0.46, 1.0]]],
  [[[0.76, 0.16], [0.5, 0.0], [0.22, 0.14], [0.3, 0.36], [0.64, 0.54], [0.84, 0.78], [0.54, 1.0], [0.16, 0.84], [0.28, 0.6], [0.64, 0.4], [0.8, 0.18], [0.66, 0.02]]],
  [[[0.8, 0.18], [0.54, 0.0], [0.2, 0.16], [0.24, 0.42], [0.54, 0.46], [0.8, 0.24], [0.82, 0.14], [0.8, 0.5], [0.64, 1.0]]],
];

/** 中心在 (x, y)、高 size 的一個手寫數字。seed 一樣就寫得一模一樣，重畫才不會抖 */
export function digit(d: number, x: number, y: number, size: number, seed: number, pen: Pen = 'lead', alpha = 1): Stroke[] {
  const rng = createRng(seed * 31 + d);
  const tilt = rng.gauss(0.03, 0.035);
  const [w, h] = [size * 0.62 * rng.range(0.92, 1.08), size * rng.range(0.95, 1.05)];
  const [cos, sin] = [Math.cos(tilt), Math.sin(tilt)];
  const [ox, oy] = [x + rng.range(-1, 1) * size * 0.03, y + rng.range(-1, 1) * size * 0.03];
  return GLYPHS[d].map((path) => {
    let bend: Point = [0, 0];
    const pts = path.map(([px, py], i): Point => {
      // 轉角那兩點要一起動，不然會裂開
      if (i === 0 || px !== path[i - 1][0] || py !== path[i - 1][1]) bend = [rng.gauss(0, 0.022), rng.gauss(0, 0.016)];
      const [a, b] = [(px + bend[0] - 0.5) * w, (py + bend[1] - 0.5) * h];
      return [ox + a * cos - b * sin, oy + a * sin + b * cos];
    });
    return { pen, alpha, width: Math.max(1.3, size * 0.094), pts: smooth(pts, Math.max(0.6, size / 28)) };
  });
}

/** 圍著方框繞一圈多一點，頭尾不會剛好接上 */
export function loop(x: number, y: number, w: number, h: number, rng: Rng, pen: Pen, width: number, alpha = 0.9, square = false): Stroke {
  const [rx, ry] = [w / 2, h / 2];
  // 越扁的框越方，圓的才像在圈一個字
  const power = square || Math.max(w, h) > Math.min(w, h) * 1.4 || Math.min(w, h) > 90 ? 0.42 : 0.92;
  const bow = (v: number) => Math.sign(v) * Math.abs(v) ** power;
  const from = rng.range(-2.5, -2.1);
  const turns = 2 * Math.PI + rng.range(0.25, 0.5);
  const drift = Math.min(rx, ry) * rng.range(0.05, 0.09);
  const wobble = [rng.range(0, 6), rng.range(0, 6)];
  const small = Math.min(6, Math.min(rx, ry) * 0.05);
  const raw: Point[] = [];
  for (let i = 0; i <= 72; i++) {
    const t = i / 72;
    const a = from + turns * t;
    raw.push([
      x + bow(Math.cos(a)) * (rx + drift * (t - 0.4)) + Math.sin(a * 2 + wobble[0]) * small,
      y + bow(Math.sin(a)) * (ry + drift * (t - 0.4)) + Math.sin(a * 3 + wobble[1]) * small,
    ]);
  }
  return { pen, width, alpha, pts: smooth(raw, 3) };
}

/** 徒手畫的直線：中間會微微彎，尾巴會飄 */
export function line(a: Point, b: Point, rng: Rng, pen: Pen, width: number, alpha = 0.85): Stroke {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const [nx, ny] = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len];
  const sag = rng.gauss(0, 1) * Math.min(4, len * 0.012);
  const end = rng.gauss(0, 1) * Math.min(3, len * 0.01);
  const at = (t: number, off: number): Point => [a[0] + (b[0] - a[0]) * t + nx * off, a[1] + (b[1] - a[1]) * t + ny * off];
  return { pen, width, alpha, pts: smooth([at(0, 0), at(0.35, sag), at(0.7, sag * 0.6 + end * 0.4), at(1, end)], 3) };
}

export function cross(x: number, y: number, r: number, rng: Rng, pen: Pen, width: number): Stroke[] {
  const j = () => rng.range(0.82, 1.15) * r;
  return [
    line([x - j(), y - j()], [x + j(), y + j()], rng, pen, width, 0.95),
    line([x + j(), y - j()], [x - j(), y + j()], rng, pen, width, 0.95),
  ];
}

export function tick(x: number, y: number, size: number, pen: Pen, width: number): Stroke {
  return { pen, width, alpha: 0.95, pts: smooth([[x - size * 0.5, y - size * 0.05], [x - size * 0.15, y + size * 0.42], [x - size * 0.15, y + size * 0.42], [x + size * 0.2, y - size * 0.25], [x + size * 0.75, y - size * 0.8]], 2) };
}

export const lengthOf = (s: Stroke) => {
  let sum = 0;
  for (let i = 1; i < s.pts.length; i++) sum += Math.hypot(s.pts[i][0] - s.pts[i - 1][0], s.pts[i][1] - s.pts[i - 1][1]);
  return sum;
};

/* ---- 著色 ---- */

type Canvas = { width: number; height: number; getContext(type: '2d'): any };
export type Grain = Record<Pen, CanvasPattern>;

/** 每種顏色一張有紙紋的筆芯。scale 是一個 CSS 像素有幾個裝置像素 */
export function makeGrain(make: (w: number, h: number) => Canvas, scale: number): Grain {
  const N = 256;
  const rng = createRng(77);
  const noise = (step: number) => {
    const n = N / step;
    const grid = Array.from({ length: n * n }, () => rng.next());
    return (x: number, y: number) => {
      const [gx, gy] = [x / step, y / step];
      const [ix, iy] = [Math.floor(gx), Math.floor(gy)];
      const [fx, fy] = [gx - ix, gy - iy];
      const g = (a: number, b: number) => grid[((iy + b) % n) * n + ((ix + a) % n)];
      return (g(0, 0) * (1 - fx) + g(1, 0) * fx) * (1 - fy) + (g(0, 1) * (1 - fx) + g(1, 1) * fx) * fy;
    };
  };
  const [fine, mid, coarse] = [noise(1), noise(2), noise(8)];
  const alpha = new Uint8ClampedArray(N * N);
  for (let i = 0; i < N * N; i++) {
    const [x, y] = [i % N, Math.floor(i / N)];
    const tooth = fine(x, y) * 0.45 + mid(x, y) * 0.4 + coarse(x, y) * 0.15;
    alpha[i] = Math.min(1, Math.max(0.12, (0.86 - tooth) * 2.6)) * 255;
  }
  const out = {} as Grain;
  for (const pen of ['lead', 'red', 'blue'] as Pen[]) {
    const c = make(N, N);
    const g = c.getContext('2d');
    const image = g.createImageData(N, N);
    for (let i = 0; i < N * N; i++) image.data.set([...COLORS[pen], alpha[i]], i * 4);
    g.putImageData(image, 0, 0);
    const pattern = g.createPattern(c, 'repeat')!;
    pattern.setTransform({ a: 1 / scale, b: 0, c: 0, d: 1 / scale, e: 0, f: 0 });
    out[pen] = pattern;
  }
  return out;
}

/** 把前 count 個點掃成一條帶子。粗細會呼吸，起筆收筆比較輕 */
function ribbon(ctx: CanvasRenderingContext2D, pts: Point[], count: number, width: number) {
  const left: Point[] = [];
  const right: Point[] = [];
  const taper = Math.min(7, count / 4);
  for (let i = 0; i < count; i++) {
    const [a, b] = [pts[Math.max(i - 1, 0)], pts[Math.min(i + 1, count - 1)]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const [nx, ny] = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len];
    const ends = Math.min(1, 0.45 + (0.55 * Math.min(i, count - 1 - i)) / taper);
    const half = (width / 2) * ends * (0.9 + 0.14 * Math.sin(i * 0.37 + pts[0][0]) + 0.08 * Math.sin(i * 1.7));
    left.push([pts[i][0] + nx * half, pts[i][1] + ny * half]);
    right.push([pts[i][0] - nx * half, pts[i][1] - ny * half]);
  }
  ctx.beginPath();
  ctx.moveTo(...left[0]);
  for (const p of left) ctx.lineTo(...p);
  for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(...right[i]);
  ctx.closePath();
}

/** progress 0～1：畫到第幾成。筆畫會自己交叉，所以分段填，免得圈圈中間破洞 */
export function drawStroke(ctx: CanvasRenderingContext2D, s: Stroke, grain: Grain, progress = 1, fade = 1) {
  const count = Math.max(2, Math.ceil(s.pts.length * progress));
  if (progress <= 0) return;
  ctx.fillStyle = grain[s.pen];
  ctx.globalAlpha = s.alpha * fade * 0.3;
  ribbon(ctx, s.pts, count, s.width * 1.7);
  ctx.fill('nonzero');
  ctx.globalAlpha = s.alpha * fade;
  ribbon(ctx, s.pts, count, s.width);
  ctx.fill('nonzero');
  ctx.globalAlpha = 1;
}
