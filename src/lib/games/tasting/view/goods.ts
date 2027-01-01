/** 吃的東西：攤位上的、走道試吃的、桌上那些巨大的、限時特賣的。粗細由 atDetail 決定，形狀只寫一份 */
import { Matrix4 } from 'three';
import type { ClerkId } from '../types';
import { BAG, CARTON, COUPON, COW, CUP, DAIFUKU, FLAG, JERKY, JERKY_BIT, MELON, ORANGE, PEEL, POWDER, ROOF, SALE } from './paint';
import { Mold, at, ball, box, detail, disc, lathe, roundBox, tube, v3, warp, type Geo, type Skin } from './shapes';

export const CREAM = '#fff4e2', WOOD = '#f3c98b';
const RIND: Skin = { color: '#ff8a14', gloss: 0.72, sss: 0.55, tile: PEEL, bump: 0.35 };
const PULP: Skin = { color: '#ffffff', gloss: 0.95, sss: 0.95, tile: ORANGE, bump: 0.9, glow: 0.22 };
/** 小片的不要那麼亮：整片剛好落在柔光箱的倒影裡會被洗成粉紅色 */
const PULP_BIT: Skin = { ...PULP, gloss: 0.3, bump: 0 };
export const put = (m: Matrix4, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s: number | [number, number, number] = 1) => m.clone().multiply(at(x, y, z, rx, ry, rz, s));

/* ---------- 柳丁 ---------- */

/** 半顆柳丁，切面朝 +y，圓心在原點 */
export function orangeHalf(mold: Mold, m: Matrix4, r: number, fine = 1, part = 0) {
  const n = Math.round(18 * fine), rind = { ...RIND, tile: undefined, bump: 0 };
  mold.add(ball(r, r * 0.92, r, n, Math.round(5 * fine), 0.5, 1), RIND, m, part);
  mold.add(lathe([[r, 0], [r * 0.985, r * 0.045], [r * 0.93, r * 0.035]], n), rind, m, part);
  mold.add(disc(r * 0.965, n, r * 0.05, fine > 1 ? 6 : 2), fine > 1.2 ? PULP : PULP_BIT, put(m, 0, r * 0.03), part);
}
/** 一片柳丁，兩面都是切面 */
export function orangeSlice(mold: Mold, m: Matrix4, r: number, thick = 0.16, fine = 1, part = 0) {
  const n = Math.round(18 * fine), h = (r * thick) / 2, pulp = fine > 1.2 ? PULP : PULP_BIT;
  mold.add(disc(r * 0.97, n, 0, 1), pulp, put(m, 0, h), part); mold.add(disc(r * 0.97, n, 0, 1), pulp, put(m, 0, -h, 0, 180), part);
  mold.add(lathe([[r * 0.965, -h], [r, 0], [r * 0.965, h]], n), { ...RIND, tile: undefined, bump: 0 }, m, part);
}
const leaf = () => warp(roundBox(1, 0.06, 0.5, 0.03, 3), (x, y, z) => { const t = x + 0.5, w = Math.sin(Math.PI * Math.min(1, t * 0.94 + 0.03)) ** 0.8; return [t, y + 0.28 * t * (1 - t) - Math.abs(z) * 0.1, z * w]; });
export function orangeWhole(mold: Mold, m: Matrix4, r: number, fine = 1) {
  mold.add(warp(ball(r, r * 0.95, r, Math.round(18 * fine), Math.round(12 * fine)), (x, y, z) => [x, y - (y > 0 ? Math.exp(-(x * x + z * z) / (r * r * 0.03)) * r * 0.1 : 0), z]), RIND, put(m, 0, r * 0.95));
  mold.add(leaf(), { color: '#3f9a3a', gloss: 0.7, sss: 0.7 }, put(m, r * 0.05, r * 1.86, 0, 0, 35, 12, r * 0.9));
}

/* ---------- 麻糬 ---------- */

const mochiSkin = (color: string): Skin => ({ color, gloss: 0.12, sss: 0.85, tile: POWDER });
/** 麻糬：被自己壓扁一點 */
const mochiShape = (r: number, cols: number, rows: number) => warp(ball(r, r * 0.8, r, cols, rows), (x, y, z) => { const k = y < 0 ? 1 + 0.12 * (-y / (r * 0.8)) : 1; return [x * k, Math.max(y, -r * 0.55) + r * 0.55, z * k]; });
export const mochi = (mold: Mold, m: Matrix4, r: number, color: string, fine = 1, part = 0) => mold.add(mochiShape(r, Math.round(16 * fine), Math.round(10 * fine)), mochiSkin(color), m, part);
export function daifuku(mold: Mold, m: Matrix4, r: number, color: string, fine = 1) {
  mold.add(ball(r, r * 0.86, r, Math.round(18 * fine), Math.round(6 * fine), 0.5, 1), mochiSkin(color), m);
  mold.add(lathe([[r, 0], [r * 0.98, r * 0.06], [r * 0.9, r * 0.07]], Math.round(18 * fine)), mochiSkin(color), m);
  mold.add(disc(r * 0.965, Math.round(22 * fine), r * 0.05, 3), { color: '#fff', gloss: 0.85, sss: 0.6, tile: DAIFUKU, bump: 0.5 }, put(m, 0, r * 0.045));
}

/* ---------- 肉乾 ---------- */

const jerkySkin: Skin = { color: '#ffffff', gloss: 0.9, sss: 0.45, tile: JERKY, bump: 0.85 };
/** 一片肉乾：邊緣會捲 */
export function jerkySlab(mold: Mold, m: Matrix4, w: number, l: number, seed = 0, fine = 2, part = 0) {
  const t = Math.min(w, l) * 0.13;
  const g = sheet(w, t, l, Math.round(4 * fine), Math.round(5 * fine));
  mold.add(warp(g, (x, y, z) => [x * (1 + 0.05 * Math.sin(z * 9 / l + seed * 3)), y + Math.sin((x / w) * 4 + seed) * w * 0.07 + Math.cos((z / l) * 5 + seed * 2) * l * 0.05, z * (1 + 0.05 * Math.sin((x / w) * 8 + seed))]), w < 1 ? { ...jerkySkin, tile: JERKY_BIT } : jerkySkin, m, part);
}
/** 切得夠細、可以揉彎的圓角板子 */
export function sheet(w: number, h: number, d: number, nx: number, nz: number): Geo {
  const g: Geo = { pos: [], nor: [], uv: [], idx: [] };
  for (const side of [1, -1]) {
    const base = g.pos.length / 3;
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const u = i / nx, v = j / nz, edge = Math.min(u, 1 - u) * w, e2 = Math.min(v, 1 - v) * d, k = Math.min(1, Math.min(edge, e2) / (h * 0.6)), y = (h / 2) * Math.sqrt(1 - (1 - k) ** 2);
      // 四角收圓
      const cx = (u - 0.5) * 2, cz = (v - 0.5) * 2, c = 1 - 0.09 * Math.max(0, cx * cx * cz * cz);
      g.pos.push((cx * w * c) / 2, side * y, (cz * d * c) / 2); g.nor.push(0, side, 0); g.uv.push(u, v);
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const a = base + j * (nx + 1) + i, b = a + 1, c = a + nx + 1, e = c + 1;
      if (side > 0) g.idx.push(a, c, b, b, c, e); else g.idx.push(a, b, c, b, e, c);
    }
  }
  return g;
}

/* ---------- 鮮乳 ---------- */

const PAPER: Skin = { color: '#fffaf2', gloss: 0.45, sss: 0.4 };
export const plate = (w: number, h: number): Geo => ({ pos: [-w / 2, h / 2, 0, w / 2, h / 2, 0, -w / 2, -h / 2, 0, w / 2, -h / 2, 0], nor: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], uv: [0, 0, 1, 0, 0, 1, 1, 1], idx: [0, 2, 1, 1, 2, 3] });
/** 屋頂形的牛奶盒，底在 y=0。屋頂兩面有乳牛斑和白浪：從上面看也要是牛奶，不能只是一塊藍 */
export function carton(mold: Mold, m: Matrix4, w: number, h: number, fine = 1, part = 0) {
  fine *= detail(); const r = w * 0.07, s = fine > 1 ? 3 : 1, rise = w * 0.42, half = w / 2, slope = Math.hypot(rise, half), tilt = (Math.atan2(rise, half) * 180) / Math.PI;
  mold.add(fine < 1 ? box(w, h, w) : roundBox(w, h, w, r, s), PAPER, put(m, 0, h / 2), part);
  const print = (tile: Skin['tile']): Skin => ({ color: '#ffffff', gloss: 0.5, sss: 0.35, tile });
  mold.add(plate(w * 0.94, h * 0.96), print(CARTON), put(m, 0, h / 2, half + 0.004 * w), part);
  for (const k of [1, -1]) mold.add(plate(w * 0.94, h * 0.96), print(COW), put(m, k * (half + 0.004 * w), h / 2, 0, 0, k * 90), part);
  for (const k of [1, -1]) {
    mold.add(plate(w * 0.99, slope), print(ROOF), put(m, 0, h + rise / 2 - 0.004 * w, k * half * 0.5).multiply(at(0, 0, 0, tilt - 90, k > 0 ? 0 : 180)), part);
    mold.add({ pos: [k * half * 0.98, h, half * 0.98, k * half * 0.98, h, -half * 0.98, k * half * 0.98, h + rise, 0], nor: [k, 0, 0, k, 0, 0, k, 0, 0], uv: [0, 0, 0, 0, 0, 0], idx: [0, 1, 2] }, { color: '#2a66e8', gloss: 0.5, sss: 0.3 }, m, part);
  }
  mold.add(fine < 1 ? box(w * 0.98, w * 0.2, w * 0.08) : roundBox(w * 0.98, w * 0.2, w * 0.09, w * 0.04, s), { color: '#fffaf2', gloss: 0.5, sss: 0.3 }, put(m, 0, h + rise + w * 0.06), part);
}
export function bottle(mold: Mold, m: Matrix4, r: number, fine = 1, cap = '#1f5be0') {
  const n = Math.round(14 * fine);
  mold.add(lathe([[r * 0.9, 0], [r, r * 0.14], [r, r * 1.9], [r * 0.56, r * 2.75], [r * 0.52, r * 3.2]], n, 60), { color: '#fffdf8', gloss: 1, sss: 0.6 }, m);
  mold.add(lathe([[r * 0.62, r * 3.12], [r * 0.64, r * 3.5], [r * 0.5, r * 3.6], [0, r * 3.62]], n), { color: cap, gloss: 0.8 }, m);
  mold.add(lathe([[r * 1.012, r * 0.62], [r * 1.02, r * 0.66], [r * 1.02, r * 1.42], [r * 1.012, r * 1.46]], n), { color: cap, gloss: 0.6 }, m);
}

/** 插在大點心上的小旗 */
export function pennant(mold: Mold, m: Matrix4, s: number, tile = FLAG) {
  mold.add(tube([v3(0, 0, 0), v3(0, 3.1 * s, 0)], 0.055 * s, 8), { color: WOOD, gloss: 0.4, sss: 0.3 }, m);
  mold.add(ball(0.13 * s, 0.13 * s, 0.13 * s, 10, 8), { color: '#ffd21f', gloss: 0.9 }, put(m, 0, 3.15 * s));
  mold.add(warp(sheet(1.7 * s, 0.05 * s, 1.25 * s, 8, 3), (x, y, z) => [x, y + Math.sin(x * 3.2 / s + 0.6) * 0.1 * s, z]), { color: '#ffffff', gloss: 0.35, sss: 0.5, tile }, put(m, 0.9 * s, 2.3 * s, 0.02, 78));
}

/* ---------- 櫥櫃裡的：一格一份，同一種的只捏一次 ---------- */

/** 擺法。一格只放一種、放大，遠看才是食物不是雜點；全部往鏡頭仰一點 */
export const HEAPS = {
  whole: (d: Mold) => orangeWhole(d, at(0, 0, 0), 0.31, 0.8),
  half: (d: Mold) => orangeHalf(d, at(0, 0.27, 0.03, 28), 0.35, 0.9),
  fan: (d: Mold) => { for (let i = 0; i < 3; i++) orangeSlice(d, at(-0.3 + i * 0.29, 0.24, 0, 0, 0, -50).multiply(at(0, 0, 0, 0, i * 37)), 0.3, 0.16, 0.8); },
  ball: (d: Mold) => mochi(d, at(0, 0.02, 0), 0.345, '#ffffff'),
  daifuku: (d: Mold) => daifuku(d, at(0, 0.26, 0.03, 30), 0.34, '#ffc0cf', 0.9),
  // 牛奶盒往後躺在斜架上，正面的「鮮乳」朝著鏡頭
  carton: (d: Mold) => carton(d, at(0, 0.06, 0.2, -38), 0.54, 0.46, 0.9),
  bottles: (d: Mold) => { bottle(d, at(-0.2, 0.03, 0.14, -30), 0.175); bottle(d, at(0.22, 0.03, 0.16, -30), 0.175, 1, '#ff5d8a'); },
  slabs: (d: Mold) => { for (let i = 0; i < 2; i++) jerkySlab(d, at(i * 0.48 - 0.24, 0.17 + 0.02 * i, 0, 0, i * 9 - 4, 20), 0.62, 0.66, 1 + i * 1.7, 1); },
} satisfies Record<string, (d: Mold) => void>;
export type Heap = keyof typeof HEAPS;
export const heapShape = (kind: Heap) => { const d = new Mold(); HEAPS[kind](d); for (let i = 2; i < d.mat.length; i += 4) d.mat[i] = Math.max(d.mat[i], 92); return d.build(); };

/* ---------- 走道上的試吃（一格一個，會被吃掉） ---------- */

export const BITE: readonly ClerkId[] = ['jerky', 'mochi', 'milk', 'orange'];
/** 插著水果叉的試吃。叉子的圓頭是為了手機：十幾個 px 也看得到一點顏色 */
export function bite(kind: ClerkId) {
  const mold = new Mold(), fork = (color: string, x: number, y: number, z: number, h = 0.3) => {
    mold.add(tube([v3(x, y, z), v3(x + 0.05, y + h, z - 0.02)], 0.018, 5, false), { color: '#fff3dc', gloss: 0.5 });
    mold.add(ball(0.055, 0.055, 0.055, 7, 5), { color, gloss: 0.9 }, at(x + 0.055, y + h + 0.03, z - 0.02));
  };
  if (kind === 'jerky') { jerkySlab(mold, at(0, 0.07, 0.01, 4, 24), 0.42, 0.42, 1, 1); jerkySlab(mold, at(0.015, 0.135, 0, -3, -12), 0.36, 0.36, 2.4, 1); fork('#ffd21f', 0, 0.16, 0); }
  if (kind === 'mochi') { mochi(mold, at(0, 0, 0), 0.225, '#fff1f1', 0.85); fork('#ff4f86', 0, 0.24, 0); }
  if (kind === 'milk') {
    // 紙杯外面是乳牛斑、杯口一圈藍、裡面滿滿的白，插一根紅吸管：白地、綠地、黑地都看得出來
    mold.add(lathe([[0.15, 0.004], [0.225, 0.3]], 14), { color: '#ffffff', gloss: 0.6, sss: 0.4, tile: CUP });
    mold.add(lathe([[0.222, 0.285], [0.25, 0.3], [0.25, 0.325], [0.205, 0.33]], 14), { color: '#1f5be0', gloss: 0.9 });
    mold.add(disc(0.212, 14, 0.015, 1), { color: '#ffffff', gloss: 0.7, sss: 0.6, glow: 0.25 }, at(0, 0.3, 0));
    mold.add(tube([v3(0.02, 0.3, 0), v3(0.1, 0.52, -0.02), v3(0.24, 0.56, 0)], 0.032, 6, false), { color: '#ff3b3f', gloss: 0.8 });
  }
  if (kind === 'orange') { orangeSlice(mold, at(0, 0.13, 0, 26, 10), 0.25, 0.24, 0.9); fork('#3fae49', 0, 0.18, -0.02, 0.26); }
  return mold.build();
}
/** 折價券：一張站著轉的厚紙票 */
export function couponShape() {
  const mold = new Mold(), edge: Skin = { color: '#ff9d00', gloss: 0.7, sss: 0.3 };
  mold.add(roundBox(0.96, 0.96, 0.13, 0.06, 2), edge);
  for (const s of [1, -1]) mold.add(plate(0.89, 0.89), { color: '#ffffff', gloss: 0.6, tile: COUPON, glow: 0.35 }, at(0, 0, s * 0.068, 0, s > 0 ? 0 : 180));
  return mold.build();
}

/** 限時特賣，放在高腳盤上：0 紅豆麵包、1 布丁、2 炸蝦、3 哈密瓜。每一種的輪廓都要差很多 */
export function specialShape(kind: number) {
  const d = new Mold(), y = 0.34;
  d.add(lathe([[0.3, 0], [0.3, 0.04], [0.07, 0.09], [0.06, 0.26], [0.2, 0.3], [0.56, 0.33], [0.58, 0.37], [0.5, 0.355], [0, 0.34]], 24), { color: CREAM, gloss: 0.95, sss: 0.3 });
  if (kind === 0) {
    const crust: Skin = { color: '#d9822b', gloss: 0.75, sss: 0.6, tile: POWDER };
    d.add(warp(ball(0.46, 0.34, 0.46, 24, 12), (x, v, z) => { const r = Math.hypot(x, z); return [x, Math.max(v, -0.12) + 0.12 - Math.exp(-r * r * 90) * 0.07, z]; }), crust, at(0, y, 0));
    d.add(warp(ball(0.3, 0.2, 0.3, 20, 6, 0, 0.5), (x, v, z) => [x, v * 0.5, z]), { color: '#8c3f12', gloss: 0.9, sss: 0.4 }, at(0, y + 0.345, 0));
    for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.05 + 0.022 * i; d.add(ball(0.026, 0.016, 0.018, 6, 4), { color: '#2b1712', gloss: 0.7 }, at(Math.cos(a) * r, y + 0.44 - r * r * 1.1, Math.sin(a) * r, 0, i * 50)); }
  }
  if (kind === 1) {
    d.add(lathe([[0.47, 0], [0.46, 0.05], [0.35, 0.4], [0.31, 0.44], [0, 0.45]], 26, 60), { color: '#ffd257', gloss: 0.9, sss: 1, glow: 0.2 }, at(0, y, 0));
    d.add(warp(lathe([[0.425, 0.17], [0.38, 0.37], [0.33, 0.455], [0.27, 0.475], [0, 0.47]], 30, 70), (x, v, z) => { const a = Math.atan2(z, x); return [x, v < 0.2 ? v + 0.1 + 0.09 * Math.sin(a * 5) : v, z]; }), { color: '#7a2c08', gloss: 1, sss: 0.5 }, at(0, y, 0, 0, 0, 0, [1.02, 1, 1.02]));
    d.add(lathe([[0.17, 0], [0.18, 0.07], [0.09, 0.13], [0.1, 0.16], [0.01, 0.24]], 12), { color: '#fffaf2', gloss: 0.4, sss: 0.8 }, at(0, y + 0.47, 0)); d.add(ball(0.09, 0.09, 0.09, 12, 8), { color: '#e4132b', gloss: 1, sss: 0.6 }, at(0.01, y + 0.72, 0));
  }
  if (kind === 2) for (const s of [-1, 1]) {
    const spine = Array.from({ length: 9 }, (_, i) => { const t = i / 8; return v3(s * (0.06 + 0.2 * Math.sin(t * 2.2)), 0.08 + t * 0.82, 0.16 - t * 0.3 + Math.sin(t * 3) * 0.1); });
    const fry = tube(spine, (t) => 0.15 - t * 0.045, 12);
    d.add(warp(fry, (x, v, z) => { const n = Math.sin(x * 61) * Math.sin(v * 53) * Math.sin(z * 67); return [x + n * 0.05, v + n * 0.02, z + n * 0.05]; }), { color: '#f0a03a', gloss: 0.45, sss: 0.7, tile: POWDER }, at(0, y, 0));
    for (const k of [-1, 1]) d.add(warp(ball(0.07, 0.17, 0.03, 8, 6), (x, v, z) => [x, v + 0.14, z]), { color: '#ff3a1c', gloss: 0.9, sss: 0.7 }, at(spine[8].x, y + 0.92, spine[8].z, 0, 0, k * 32));
  }
  if (kind === 3) {
    d.add(ball(0.5, 0.48, 0.5, 26, 16), { color: '#ffffff', gloss: 0.5, sss: 0.5, tile: MELON }, at(0, y + 0.44, 0));
    d.add(tube([v3(0, 0, 0), v3(0, 0.16, 0)], 0.035, 7), { color: '#6f9a3c', gloss: 0.4 }, at(0, y + 0.9, 0)); d.add(tube([v3(-0.2, 0.17, 0.02), v3(0, 0.15, 0), v3(0.22, 0.2, -0.02)], 0.035, 7), { color: '#6f9a3c', gloss: 0.4 }, at(0, y + 0.9, 0));
    for (const s of [-1, 1]) d.add(warp(ball(0.19, 0.1, 0.05, 12, 8), (x, v, z) => [x, v * (0.35 + Math.abs(x) * 4), z]), { color: '#e5281f', gloss: 0.7, sss: 0.4 }, at(s * 0.18, y + 0.93, 0.05, -20, 0, s * 14));
  }
  pennant(d, at(0.5, 0.06, -0.3), 0.34, SALE);
  return d.build();
}
export function bagShape(mold: Mold, m: Matrix4, part: number, s = 1) {
  mold.add(box(0.34 * s, 0.38 * s, 0.17 * s), { color: '#ffffff', gloss: 0.2, tile: BAG }, put(m, 0, -0.32 * s), part);
  for (const z of [-0.05, 0.05]) mold.add(tube([v3(-0.08 * s, -0.14 * s, z * s), v3(-0.05 * s, 0, z * 0.4 * s), v3(0.05 * s, 0, z * 0.4 * s), v3(0.08 * s, -0.14 * s, z * s)], 0.016 * s, 5, false), { color: '#fff4e2', gloss: 0.2 }, m, part);
}

/** 走道外面那些比人還大的點心 */
export function giants(mold: Mold, kind: ClerkId, m: Matrix4) {
  if (kind === 'mochi') {
    daifuku(mold, put(m, 1.1, 1.25, 1.5, 48, 14), 1.5, '#ffc2d0', 2);
    mochi(mold, put(m, -1.6, 0, 0.2), 1.75, '#fff3ee', 1.6); mochi(mold, put(m, 0.3, 0, -2.2), 1.6, '#bddc80', 1.6); mochi(mold, put(m, -1.2, 1.95, -0.6, 4, 0, -8), 1.25, '#ffb3c8', 1.6);
    pennant(mold, put(m, -1.2, 3.4, -0.7, -6, 0, 6), 0.95);
  }
  if (kind === 'orange') {
    orangeHalf(mold, put(m, 0.3, 1.5, 0.8, 46, 8), 1.95, 2);
    orangeWhole(mold, put(m, -2, 0, -1.9), 1.6, 1.7);
    orangeSlice(mold, put(m, 2.9, 1.25, -0.5, 62, -26), 1.35, 0.15, 2); orangeSlice(mold, put(m, 2.4, 1.3, -1.5, 60, -14, 20), 1.35, 0.15, 2);
  }
  if (kind === 'jerky') {
    for (let i = 0; i < 4; i++) jerkySlab(mold, put(m, -0.4 + 0.25 * i, 0.3 + i * 0.36, 0.5 - i * 0.2, 0, -14 + i * 11), 3.5, 3.1, i * 1.7, 3);
    jerkySlab(mold, put(m, 1.9, 1.5, 1.6, 52, -20, 6), 2.5, 3, 4, 3);
    pennant(mold, put(m, -0.6, 1.6, -0.6, -4, 0, 5), 0.95);
  }
  if (kind === 'milk') {
    carton(mold, put(m, -0.7, 0, 0.2, 0, 24), 2.3, 2.5, 2); bottle(mold, put(m, 1.9, 0, 1.3), 0.82, 2); bottle(mold, put(m, 2.3, 0, -1.2), 0.82, 1.7, '#ff6f9f');
    mold.add(warp(ball(1.9, 0.14, 1.2, 36, 8), (x, y, z) => { const a = Math.atan2(z, x), k = 1 + 0.16 * Math.sin(a * 3 + 1) + 0.1 * Math.sin(a * 5); return [x * k, Math.max(y, 0.005), z * k]; }), { color: '#ffffff', gloss: 1, sss: 0.5 }, put(m, 0.3, 0, 2.5));
  }
}
