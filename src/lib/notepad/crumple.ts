/**
 * 把一張紙揉成一團。純繪圖：給進度就畫出那一刻，不碰 DOM、不管時間。
 *
 * 紙是一張抖過的三角網。每個頂點有三個位置：攤平、半揉（往手心縮、起伏）、紙團（包在球面上，半徑不齊），
 * 用二次貝茲曲線走過去；離手心越遠的越晚到，紙角才會有被拖進去的樣子。
 */
import { createRng } from '@/lib/kit/rng';

type Ctx = CanvasRenderingContext2D;
type P3 = [number, number, number];

export interface Crumple {
  w: number;
  h: number;
  /** 每個頂點三個數一組；ball 是單位球，畫的時候才乘半徑 */
  flat: P3[];
  mid: P3[];
  ball: P3[];
  /** 0 在手心、1 在最遠的紙角 */
  far: number[];
  tris: [number, number, number][];
}

export interface Pose {
  /** 0 攤平，1 揉成一團 */
  t: number;
  /** 紙中心／球心在畫布上的位置 */
  x: number;
  y: number;
  /** 紙團半徑 */
  r: number;
  /** 紙團轉了多少（弧度） */
  spin?: number;
}

export const PAPER = '#ffe98f';
/** 光從左上來，和洞洞板同一盞燈 */
const LIGHT: P3 = [-0.45, -0.62, 0.64];

const clamp01 = (n: number) => Math.min(Math.max(n, 0), 1);
const smooth = (n: number) => n * n * (3 - 2 * n);

export function makeCrumple(w: number, h: number, seed: number): Crumple {
  const rng = createRng(seed);
  const jag = (amount: number) => (rng.next() - 0.5) * 2 * amount;
  const cell = Math.sqrt(w * h) / 11;
  const nx = Math.max(8, Math.round(w / cell));
  const ny = Math.max(8, Math.round(h / cell));
  // 手抓的地方不在正中間
  const gx = w * (0.5 + jag(0.08));
  const gy = h * (0.48 + jag(0.08));
  const reach = Math.hypot(Math.max(gx, w - gx), Math.max(gy, h - gy));

  const flat: P3[] = [];
  const mid: P3[] = [];
  const ball: P3[] = [];
  const far: number[] = [];
  for (let j = 0; j <= ny; j++) {
    for (let i = 0; i <= nx; i++) {
      const edgeX = i === 0 || i === nx;
      const edgeY = j === 0 || j === ny;
      const x = ((i + (edgeX ? 0 : jag(0.36))) / nx) * w;
      const y = ((j + (edgeY ? 0 : jag(0.36))) / ny) * h;
      flat.push([x - w / 2, y - h / 2, 0]);
      const d = Math.hypot(x - gx, y - gy) / reach;
      far.push(d);
      const pull = 0.62 + 0.16 * d;
      mid.push([
        (x - gx) * pull + (gx - w / 2) * 0.5 + jag(cell * 0.5),
        (y - gy) * pull + (gy - h / 2) * 0.5 + jag(cell * 0.5),
        jag(cell * 1.5) + (1 - d) * cell * 0.4,
      ]);
      const lon = (x / w - 0.5) * Math.PI * 1.9 + jag(0.34);
      const lat = (y / h - 0.5) * Math.PI * 1.1 + jag(0.3);
      const bump = 0.62 + 0.42 * rng.next();
      ball.push([Math.sin(lon) * Math.cos(lat) * bump, Math.sin(lat) * bump, Math.cos(lon) * Math.cos(lat) * bump]);
    }
  }

  const tris: [number, number, number][] = [];
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i;
      const b = a + 1;
      const c = a + nx + 1;
      const d = c + 1;
      if (rng.next() < 0.5) tris.push([a, b, d], [a, d, c]);
      else tris.push([a, b, c], [b, d, c]);
    }
  }
  return { w, h, flat, mid, ball, far, tris };
}

function place(c: Crumple, { t, r, spin = 0 }: Pose): P3[] {
  const cos = Math.cos(spin);
  const sin = Math.sin(spin);
  return c.flat.map((f, i) => {
    // 遠的晚出發，但大家一起到
    const s = smooth(clamp01((t - c.far[i] * 0.22) / (1 - c.far[i] * 0.22)));
    const [bx, by, bz] = c.ball[i];
    const m = c.mid[i];
    const q = 1 - s;
    const [k0, k1, k2] = [q * q, 2 * q * s, s * s];
    return [
      f[0] * k0 + m[0] * k1 + (bx * cos - by * sin) * r * k2,
      f[1] * k0 + m[1] * k1 + (bx * sin + by * cos) * r * k2,
      m[2] * k1 + bz * r * k2,
    ];
  });
}

function normal(a: P3, b: P3, c: P3): P3 {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n: P3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const len = Math.hypot(...n) || 1;
  return [n[0] / len, n[1] / len, n[2] / len];
}

/** 朝向光多一點就亮、背光就暗；攤平時剛好是 0，紙的顏色不變 */
const glow = (n: P3) => n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2] - LIGHT[2];

/**
 * 畫揉到一半的紙。skin 是整張紙的樣子（任何大小，會照 w×h 對過去），沒有就是一張空白的。
 */
export function drawCrumple(ctx: Ctx, c: Crumple, skin: CanvasImageSource | null, pose: Pose): void {
  const at = place(c, pose);
  const skinW = skin ? (skin as HTMLCanvasElement).width : 1;
  const skinH = skin ? (skin as HTMLCanvasElement).height : 1;
  const kx = skinW / c.w;
  const ky = skinH / c.h;
  const depth = (tri: number[]) => at[tri[0]][2] + at[tri[1]][2] + at[tri[2]][2];
  const order = c.tris.map((tri) => ({ tri, z: depth(tri) })).sort((a, b) => a.z - b.z);
  const tight = smooth(clamp01(pose.t));

  ctx.save();
  ctx.translate(pose.x, pose.y);
  ctx.lineJoin = 'round';
  for (const { tri, z } of order) {
    const [a, b, d] = tri.map((i) => at[i]) as [P3, P3, P3];
    const n = normal(a, b, d);
    const back = n[2] < 0;
    // 紙團的後半面一定被前面蓋住，不用畫
    if (tight > 0.985 && z < -pose.r * 0.6) continue;
    const lit = glow(back ? [-n[0], -n[1], -n[2]] : n);

    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.lineTo(d[0], d[1]);
    ctx.closePath();
    ctx.fillStyle = back ? '#f4d873' : PAPER;
    ctx.strokeStyle = ctx.fillStyle;
    ctx.lineWidth = 1;
    ctx.stroke(); // 補住三角形之間的縫
    ctx.fill();

    if (skin && !back) {
      const [fa, fb, fd] = tri.map((i) => c.flat[i]);
      const [sx0, sy0, sx1, sy1, sx2, sy2] = [fa, fb, fd].flatMap((f) => [(f[0] + c.w / 2) * kx, (f[1] + c.h / 2) * ky]);
      const det = (sx1 - sx0) * (sy2 - sy0) - (sx2 - sx0) * (sy1 - sy0);
      const m11 = ((b[0] - a[0]) * (sy2 - sy0) - (d[0] - a[0]) * (sy1 - sy0)) / det;
      const m12 = ((b[1] - a[1]) * (sy2 - sy0) - (d[1] - a[1]) * (sy1 - sy0)) / det;
      const m21 = ((d[0] - a[0]) * (sx1 - sx0) - (b[0] - a[0]) * (sx2 - sx0)) / det;
      const m22 = ((d[1] - a[1]) * (sx1 - sx0) - (b[1] - a[1]) * (sx2 - sx0)) / det;
      const x0 = Math.max(0, Math.floor(Math.min(sx0, sx1, sx2)) - 1);
      const y0 = Math.max(0, Math.floor(Math.min(sy0, sy1, sy2)) - 1);
      const x1 = Math.min(skinW, Math.ceil(Math.max(sx0, sx1, sx2)) + 1);
      const y1 = Math.min(skinH, Math.ceil(Math.max(sy0, sy1, sy2)) + 1);
      ctx.save();
      ctx.clip();
      ctx.transform(m11, m12, m21, m22, a[0] - m11 * sx0 - m21 * sy0, a[1] - m12 * sx0 - m22 * sy0);
      ctx.drawImage(skin, x0, y0, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0);
      ctx.restore();
    }

    // 紙團是圓的：離光遠的那一側、凹進去的地方再暗一點
    const cx = (a[0] + b[0] + d[0]) / 3 / Math.max(pose.r, 1);
    const cy = (a[1] + b[1] + d[1]) / 3 / Math.max(pose.r, 1);
    const cz = z / 3 / Math.max(pose.r, 1);
    const round = clamp01(0.42 - (cx * LIGHT[0] + cy * LIGHT[1] + cz * LIGHT[2])) * 0.32;
    const pit = clamp01(0.88 - Math.hypot(cx, cy, cz)) * 0.8;
    const dark = clamp01(Math.max(0, -lit) * 0.6 + (round + pit) * tight ** 3);
    if (dark > 0.004) {
      ctx.fillStyle = `rgba(178,104,0,${Math.min(0.72, dark).toFixed(3)})`;
      ctx.strokeStyle = ctx.fillStyle;
      ctx.lineWidth = 0.6;
      ctx.fill();
      ctx.stroke();
    }
    if (lit > 0.004) {
      ctx.fillStyle = `rgba(255,252,232,${Math.min(0.7, lit * 1.5).toFixed(3)})`;
      ctx.fill();
    }
  }
  ctx.restore();
}

/** 紙離桌面 lift 這麼高時的影子。整團只填一次，疊在一起的三角形才不會越疊越黑 */
export function drawShadow(ctx: Ctx, c: Crumple, pose: Pose, lift: number): void {
  if (lift <= 0) return;
  const at = place(c, pose);
  ctx.save();
  ctx.translate(pose.x + lift, pose.y + lift * 1.2);
  ctx.beginPath();
  for (const [i, j, k] of c.tris) {
    const [a, b, d] = [at[i], at[j], at[k]];
    // 全部轉成同一個方向，不然正反兩面會互相抵消、影子破洞
    const turn = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]);
    ctx.moveTo(a[0], a[1]);
    for (const p of turn < 0 ? [d, b] : [b, d]) ctx.lineTo(p[0], p[1]);
    ctx.closePath();
  }
  ctx.fillStyle = 'rgba(28,26,43,.13)';
  ctx.fill();
  ctx.restore();
}

/** 攤平之後留在紙上的摺痕。畫在透明底上，蓋在紙和字之間 */
export function drawCreases(ctx: Ctx, c: Crumple): void {
  const at = place(c, { t: 0.62, x: 0, y: 0, r: Math.min(c.w, c.h) * 0.3 });
  ctx.save();
  ctx.translate(c.w / 2, c.h / 2);
  for (const tri of c.tris) {
    const n = normal(at[tri[0]], at[tri[1]], at[tri[2]]);
    const lit = glow(n[2] < 0 ? [-n[0], -n[1], -n[2]] : n);
    const [a, b, d] = tri.map((i) => c.flat[i]);
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.lineTo(d[0], d[1]);
    ctx.closePath();
    ctx.fillStyle = lit < 0 ? `rgba(150,96,0,${Math.min(0.08, -lit * 0.09).toFixed(3)})` : `rgba(255,255,255,${Math.min(0.2, lit * 0.5).toFixed(3)})`;
    ctx.fill();
  }
  ctx.lineWidth = 1;
  ctx.lineCap = 'round';
  for (const [a, b] of c.tris) {
    const [p, q] = [c.flat[a], c.flat[b]];
    ctx.strokeStyle = 'rgba(150,96,0,.16)';
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    ctx.lineTo(q[0], q[1]);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.4)';
    ctx.beginPath();
    ctx.moveTo(p[0] + 1, p[1] + 1);
    ctx.lineTo(q[0] + 1, q[1] + 1);
    ctx.stroke();
  }
  ctx.restore();
}
