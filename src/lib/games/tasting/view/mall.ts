/** 賣場本體：櫥櫃從地圖長出來，外面那圈是一桌子的大點心與招牌字。全部倒進同一個 Mold。 */
import { Color, DataTexture, HalfFloatType, LinearFilter, Matrix4, RGBAFormat, DataUtils, Vector3 } from 'three';
import { createRng, type Rng } from '@/lib/kit';
import type { ClerkId, Floor, Scene, Spot } from '../types';
import { ARROW, BAG, CARTON, COUPON, COW, DAIFUKU, FLAG, JERKY, JERKY_BIT, ORANGE, PEEL, POWDER, SALE, SIGN } from './paint';
import { FIELD } from './shade';
import { Mold, at, ball, disc, lathe, letter, lid, outlines, roundBox, skirt, tube, v3, warp, type Geo, type Skin } from './shapes';

export type Shape = 'wide' | 'tall';
const CREAM = '#fff4e2', WOOD = '#f3c98b';

/** 每個攤位一組色：櫃身、托盤、燈色 */
const ZONE: Record<ClerkId, { body: string; tray: string; bulb: string }> = {
  jerky: { body: '#dc2f20', tray: '#ffc98d', bulb: '#ff8a3c' },
  mochi: { body: '#ff7ba3', tray: '#f4588a', bulb: '#ff6fa8' },
  milk: { body: '#245fe0', tray: '#5aa4ff', bulb: '#6fb4ff' },
  orange: { body: '#ff8a1c', tray: '#ffdc7d', bulb: '#ffb63a' },
};

export const tileAt = (floor: Floor, x: number, y: number) => floor.rows[y]?.[x] ?? ' ';
export const isDesk = (floor: Floor, x: number, y: number) => {
  if (tileAt(floor, x, y) !== '#') return false;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if ('H-'.includes(tileAt(floor, x + i, y + j)) && tileAt(floor, x + i, y + j) !== '') return true;
  return false;
};
export function zoneAt(floor: Floor, x: number, y: number): ClerkId {
  let best: ClerkId = 'jerky', near = Infinity;
  for (const id of Object.keys(floor.stalls) as ClerkId[]) { const s = floor.stalls[id], d = (s.x - x) ** 2 + (s.y - y) ** 2; if (d < near) { near = d; best = id; } }
  return best;
}

/* ---------- 食物 ---------- */

const RIND: Skin = { color: '#ff8a14', gloss: 0.72, sss: 0.55, tile: PEEL, bump: 0.35 };
const PULP: Skin = { color: '#ffffff', gloss: 0.95, sss: 0.95, tile: ORANGE, bump: 0.9, glow: 0.22 };
/** 小片的不要那麼亮：整片剛好落在柔光箱的倒影裡會被洗成粉紅色 */
const PULP_BIT: Skin = { ...PULP, gloss: 0.3, bump: 0 };
const put = (m: Matrix4, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s: number | [number, number, number] = 1) => m.clone().multiply(at(x, y, z, rx, ry, rz, s));

/** 半顆柳丁，切面朝 +y，圓心在原點 */
export function orangeHalf(mold: Mold, m: Matrix4, r: number, fine = 1, part = 0) {
  const n = Math.round(18 * fine);
  mold.add(ball(r, r * 0.92, r, n, Math.round(5 * fine), 0.5, 1), RIND, m, part);
  mold.add(lathe([[r, 0], [r * 0.995, r * 0.03], [r * 0.965, r * 0.045], [r * 0.93, r * 0.035]], n), { ...RIND, tile: undefined, bump: 0 }, m, part);
  mold.add(disc(r * 0.965, n, r * 0.05, fine > 1 ? 6 : 2), fine > 1.2 ? PULP : PULP_BIT, put(m, 0, r * 0.03), part);
}
/** 一片柳丁，兩面都是切面 */
export function orangeSlice(mold: Mold, m: Matrix4, r: number, thick = 0.16, fine = 1, part = 0) {
  const n = Math.round(20 * fine), h = (r * thick) / 2;
  const pulp = fine > 1.2 ? PULP : PULP_BIT;
  mold.add(disc(r * 0.97, n, 0, 2), pulp, put(m, 0, h), part); mold.add(disc(r * 0.97, n, 0, 2), pulp, put(m, 0, -h, 0, 180), part);
  mold.add(lathe([[r * 0.965, -h], [r, -h * 0.5], [r, h * 0.5], [r * 0.965, h]], n), { ...RIND, tile: undefined, bump: 0 }, m, part);
}
function orangeWhole(mold: Mold, m: Matrix4, r: number, fine = 1) {
  mold.add(warp(ball(r, r * 0.95, r, Math.round(18 * fine), Math.round(12 * fine)), (x, y, z) => [x, y - (y > 0 ? Math.exp(-(x * x + z * z) / (r * r * 0.03)) * r * 0.1 : 0), z]), RIND, put(m, 0, r * 0.95));
  mold.add(ball(r * 0.09, r * 0.05, r * 0.09, 8, 5), { color: '#4f8a2c', gloss: 0.4 }, put(m, 0, r * 1.82));
  mold.add(leaf(), { color: '#3f9a3a', gloss: 0.7, sss: 0.7 }, put(m, r * 0.05, r * 1.86, 0, 0, 35, 12, r * 0.9));
}
const leaf = () => warp(roundBox(1, 0.06, 0.5, 0.03, 3), (x, y, z) => { const t = x + 0.5, w = Math.sin(Math.PI * Math.min(1, t * 0.94 + 0.03)) ** 0.8; return [t, y + 0.28 * t * (1 - t) - Math.abs(z) * 0.1, z * w]; });

const mochiSkin = (color: string): Skin => ({ color, gloss: 0.12, sss: 0.85, tile: POWDER });
/** 麻糬：被自己壓扁一點 */
const mochiShape = (r: number, cols: number, rows: number) => warp(ball(r, r * 0.8, r, cols, rows), (x, y, z) => { const k = y < 0 ? 1 + 0.12 * (-y / (r * 0.8)) : 1; return [x * k, Math.max(y, -r * 0.55) + r * 0.55, z * k]; });
export const mochi = (mold: Mold, m: Matrix4, r: number, color: string, fine = 1, part = 0) => mold.add(mochiShape(r, Math.round(16 * fine), Math.round(10 * fine)), mochiSkin(color), m, part);
function daifuku(mold: Mold, m: Matrix4, r: number, color: string, fine = 1) {
  mold.add(ball(r, r * 0.86, r, Math.round(18 * fine), Math.round(6 * fine), 0.5, 1), mochiSkin(color), m);
  mold.add(lathe([[r, 0], [r * 0.98, r * 0.06], [r * 0.9, r * 0.07]], Math.round(18 * fine)), mochiSkin(color), m);
  mold.add(disc(r * 0.965, Math.round(22 * fine), r * 0.05, 3), { color: '#fff', gloss: 0.85, sss: 0.6, tile: DAIFUKU, bump: 0.5 }, put(m, 0, r * 0.045));
}

const jerkySkin: Skin = { color: '#ffffff', gloss: 0.9, sss: 0.45, tile: JERKY, bump: 0.85 };
/** 一片肉乾：邊緣會捲 */
export function jerkySlab(mold: Mold, m: Matrix4, w: number, l: number, seed = 0, fine = 2, part = 0) {
  const t = Math.min(w, l) * 0.13;
  const g = sheet(w, t, l, Math.round(4 * fine), Math.round(5 * fine));
  mold.add(warp(g, (x, y, z) => [x * (1 + 0.05 * Math.sin(z * 9 / l + seed * 3)), y + Math.sin((x / w) * 4 + seed) * w * 0.07 + Math.cos((z / l) * 5 + seed * 2) * l * 0.05, z * (1 + 0.05 * Math.sin((x / w) * 8 + seed))]), w < 1 ? { ...jerkySkin, tile: JERKY_BIT } : jerkySkin, m, part);
}
/** 切得夠細、可以揉彎的圓角板子 */
function sheet(w: number, h: number, d: number, nx: number, nz: number): Geo {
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

const PAPER: Skin = { color: '#fffaf2', gloss: 0.45, sss: 0.4 };
const plate = (w: number, h: number): Geo => ({ pos: [-w / 2, h / 2, 0, w / 2, h / 2, 0, -w / 2, -h / 2, 0, w / 2, -h / 2, 0], nor: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], uv: [0, 0, 1, 0, 0, 1, 1, 1], idx: [0, 2, 1, 1, 2, 3] });
/** 屋頂形的牛奶盒，底在 y=0 */
export function carton(mold: Mold, m: Matrix4, w: number, h: number, fine = 1, part = 0) {
  const r = w * 0.07, s = fine > 1 ? 3 : 1, roof = w * 0.5;
  mold.add(roundBox(w, h, w, r, s), PAPER, put(m, 0, h / 2), part);
  const print = (tile: Skin['tile']): Skin => ({ color: '#ffffff', gloss: 0.5, sss: 0.35, tile });
  mold.add(plate(w * 0.92, h * 0.94), print(CARTON), put(m, 0, h / 2, w / 2 + 0.002 * w), part);
  mold.add(plate(w * 0.92, h * 0.94), print(COW), put(m, w / 2 + 0.002 * w, h / 2, 0, 0, 90), part);
  mold.add(plate(w * 0.92, h * 0.94), print(COW), put(m, -w / 2 - 0.002 * w, h / 2, 0, 0, -90), part);
  mold.add(warp(roundBox(w, roof, w, r, s), (x, y, z) => { const t = y / roof + 0.5; return [x * (1 - 0.03 * t), y, z * (1 - 0.93 * t)]; }), { color: '#2a66e8', gloss: 0.6, sss: 0.3 }, put(m, 0, h + roof / 2 - r), part);
  mold.add(roundBox(w * 0.98, w * 0.2, w * 0.09, w * 0.04, s), { color: '#fffaf2', gloss: 0.5, sss: 0.3 }, put(m, 0, h + roof + w * 0.04), part);
}
function bottle(mold: Mold, m: Matrix4, r: number, fine = 1, cap = '#1f5be0') {
  const n = Math.round(14 * fine);
  mold.add(lathe([[0, 0], [r * 0.85, 0], [r, r * 0.14], [r, r * 1.9], [r * 0.93, r * 2.25], [r * 0.56, r * 2.75], [r * 0.52, r * 3.2]], n, 60), { color: '#fffdf8', gloss: 1, sss: 0.6 }, m);
  mold.add(lathe([[r * 0.62, r * 3.12], [r * 0.66, r * 3.2], [r * 0.64, r * 3.5], [r * 0.5, r * 3.6], [0, r * 3.62]], n), { color: cap, gloss: 0.8 }, m);
  mold.add(lathe([[r * 1.012, r * 0.62], [r * 1.02, r * 0.66], [r * 1.02, r * 1.42], [r * 1.012, r * 1.46]], n), { color: cap, gloss: 0.6 }, m);
}

/** 插在大點心上的小旗 */
function pennant(mold: Mold, m: Matrix4, s: number, tile = FLAG) {
  mold.add(tube([v3(0, 0, 0), v3(0, 3.1 * s, 0)], 0.055 * s, 8), { color: WOOD, gloss: 0.4, sss: 0.3 }, m);
  mold.add(ball(0.13 * s, 0.13 * s, 0.13 * s, 10, 8), { color: '#ffd21f', gloss: 0.9 }, put(m, 0, 3.15 * s));
  mold.add(warp(sheet(1.7 * s, 0.05 * s, 1.25 * s, 10, 4), (x, y, z) => [x, y + Math.sin(x * 3.2 / s + 0.6) * 0.1 * s, z]), { color: '#ffffff', gloss: 0.35, sss: 0.5, tile }, put(m, 0.9 * s, 2.3 * s, 0.02, 78));
}

/* ---------- 走道上的試吃（一格一個，會被吃掉） ---------- */

export const BITE: readonly ClerkId[] = ['jerky', 'mochi', 'milk', 'orange'];
/** 插著水果叉的試吃。叉子的圓頭是為了手機：十幾個 px 也看得到一點顏色 */
export function bite(kind: ClerkId) {
  const mold = new Mold(), fork = (color: string, x: number, y: number, z: number, h = 0.3) => {
    mold.add(tube([v3(x, y, z), v3(x + 0.05, y + h, z - 0.02)], 0.016, 5, false), { color: '#fff3dc', gloss: 0.5 });
    mold.add(ball(0.05, 0.05, 0.05, 7, 5), { color, gloss: 0.9 }, at(x + 0.055, y + h + 0.03, z - 0.02));
  };
  if (kind === 'jerky') { jerkySlab(mold, at(0, 0.07, 0.01, 4, 24), 0.42, 0.42, 1, 1); jerkySlab(mold, at(0.015, 0.135, 0, -3, -12), 0.36, 0.36, 2.4, 1); fork('#ffd21f', 0, 0.16, 0); }
  if (kind === 'mochi') { mochi(mold, at(0, 0, 0), 0.225, '#fff1f1', 0.85); fork('#ff4f86', 0, 0.24, 0); }
  if (kind === 'milk') {
    mold.add(lathe([[0, 0.004], [0.135, 0.004], [0.15, 0.03], [0.19, 0.265], [0.206, 0.277], [0.198, 0.29], [0.175, 0.24]], 14), { color: '#2f74f0', gloss: 0.8, sss: 0.4 });
    mold.add(disc(0.18, 16, 0.02, 2), { color: '#ffffff', gloss: 0.9, sss: 0.5 }, at(0, 0.24, 0));
  }
  if (kind === 'orange') { orangeSlice(mold, at(0, 0.13, 0, 26, 10), 0.25, 0.24, 0.9); fork('#3fae49', 0, 0.18, -0.02, 0.26); }
  return mold.build();
}
/** 折價券：一張站著轉的厚紙票 */
export function couponShape() {
  const mold = new Mold(), edge: Skin = { color: '#ff9d00', gloss: 0.7, sss: 0.3 };
  mold.add(roundBox(0.96, 0.96, 0.13, 0.06, 3), edge);
  for (const s of [1, -1]) mold.add(plate(0.89, 0.89), { color: '#ffffff', gloss: 0.6, tile: COUPON, glow: 0.35 }, at(0, 0, s * 0.068, 0, s > 0 ? 0 : 180));
  return mold.build();
}
export function specialShape() {
  const mold = new Mold();
  mold.add(lathe([[0, 0], [0.4, 0.02], [0.5, 0.1], [0.48, 0.12], [0.36, 0.06], [0, 0.05]], 20), { color: CREAM, gloss: 0.9 });
  mochi(mold, at(0, 0.06, 0), 0.3, '#ffb3c6'); pennant(mold, at(0.05, 0.4, 0), 0.26, SALE);
  return mold.build();
}
export function bagShape(mold: Mold, m: Matrix4, part: number, s = 1) {
  mold.add(roundBox(0.3 * s, 0.34 * s, 0.16 * s, 0.02 * s, 1), { color: '#ffffff', gloss: 0.2, tile: BAG }, put(m, 0, -0.3 * s), part);
  mold.add(tube([v3(-0.07 * s, -0.14 * s, 0), v3(-0.05 * s, 0, 0), v3(0.05 * s, 0, 0), v3(0.07 * s, -0.14 * s, 0)], 0.014 * s, 5), { color: '#c9803c', gloss: 0.2 }, m, part);
}

/* ---------- 櫥櫃 ---------- */

function cabinets(mold: Mold, glass: Mold, heap: Mold, floor: Floor) {
  const w = floor.rows[0].length, h = floor.rows.length, GAP = 0.13;
  const wall = (x: number, y: number) => tileAt(floor, x, y) === '#' && !isDesk(floor, x, y), desk = (x: number, y: number) => isDesk(floor, x, y);
  const zone = (x: number, y: number) => ZONE[zoneAt(floor, Math.round(x), Math.round(y))];
  for (const loops of outlines(wall, w, h, GAP, 0.3, 0.13)) {
    for (const loop of loops) {
      skirt(mold, loop, [[0.07, 0], [0.02, 0.04], [0, 0.1], [0, 0.4], [0.006, 0.425]], (_, x, y) => ({ color: zone(x, y).body, gloss: 0.72, sss: 0.45 }));
      skirt(mold, loop, [[0.006, 0.425], [-0.018, 0.445], [-0.022, 0.475], [0, 0.505], [0.045, 0.518], [0.08, 0.505], [0.095, 0.47], [0.095, 0.3]], () => ({ color: CREAM, gloss: 0.8, sss: 0.4, glow: 0.35 }));
      skirt(glass, loop, [[0.045, 0.51], [0.045, 0.82], [0.06, 0.88], [0.1, 0.92], [0.155, 0.935]], (_, x, y) => ({ color: zone(x, y).bulb }));
    }
    lid(glass, loops, 0.155, 0.935, { color: CREAM });
  }
  // 服務台：實心檯面，不放吃的
  for (const loops of outlines(desk, w, h, GAP, 0.3, 0.13)) for (const loop of loops) {
    skirt(mold, loop, [[0.06, 0], [0.015, 0.035], [0, 0.09], [0, 0.46]], (_, x) => ({ color: Math.floor(x * 3 + 90) % 2 ? '#5b36c4' : CREAM, gloss: 0.7, sss: 0.35 }));
    skirt(mold, loop, [[0, 0.46], [-0.045, 0.48], [-0.055, 0.52], [-0.03, 0.56], [0.03, 0.575]], () => ({ color: '#ffdf1c', gloss: 0.7, sss: 0.45, glow: 0.13 }));
  }
  for (const loops of outlines(desk, w, h, GAP, 0.3, 0.13)) lid(mold, loops, 0.03, 0.575, { color: '#ffdf1c', gloss: 0.7, sss: 0.45, glow: 0.13 });

  const rng = createRng(33), IN = GAP + 0.07, flat = (x0: number, z0: number, x1: number, z1: number, skin: Skin) => mold.add({ pos: [x0, 0.31, z0, x1, 0.31, z0, x0, 0.31, z1, x1, 0.31, z1], nor: [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], uv: [0, 0, 1, 0, 0, 1, 1, 1], idx: [0, 2, 1, 1, 2, 3] }, skin);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!wall(x, y)) continue;
    const z = ZONE[zoneAt(floor, x, y)], skin: Skin = { color: z.tray, gloss: 0.5, sss: 0.3, glow: 0.8 };
    const L = wall(x - 1, y), R = wall(x + 1, y), U = wall(x, y - 1), D = wall(x, y + 1), a = 0.5 - IN;
    flat(x - a, y - a, x + a, y + a, skin);
    if (L) flat(x - 0.5, y - a, x - a, y + a, skin); if (R) flat(x + a, y - a, x + 0.5, y + a, skin);
    if (U) flat(x - a, y - 0.5, x + a, y - a, skin); if (D) flat(x - a, y + a, x + a, y + 0.5, skin);
    // 2×3 的大島中間四格相接的那一小塊
    if (R && D && wall(x + 1, y + 1)) flat(x + a, y + a, x + 1 - a, y + 1 - a, skin);
    fill(heap, zoneAt(floor, x, y), x, y, L || R, U || D, rng);
  }
  for (let i = 2; i < heap.mat.length; i += 4) heap.mat[i] = Math.max(heap.mat[i], 92); // 燈條照在食物上：關燈後才不會只剩剪影
}

/** 一格櫥櫃擺一份：一格只放一種、放大，遠看才是食物不是雜點 */
function fill(mold: Mold, zone: ClerkId, x: number, y: number, flat: boolean, tall: boolean, rng: Rng) {
  const pick = (x * 7 + y * 13) % 5, base = 0.32, turn = flat && !tall ? 0 : 90, m = at(x, base, y, 0, turn);
  if (zone === 'orange') {
    if (pick === 0) orangeWhole(mold, at(x, base, y, 0, rng.range(0, 360)), 0.3, 0.8);
    else if (pick === 3 && flat && !tall) for (let i = 0; i < 3; i++) orangeSlice(mold, put(m, -0.3 + i * 0.29, 0.24, 0, 0, 0, -50).multiply(at(0, 0, 0, 0, rng.range(0, 90))), 0.3, 0.16, 0.8);
    else orangeHalf(mold, at(x, base + 0.27, y + 0.03, 28, rng.range(-14, 14), rng.range(-8, 8)), 0.35, 0.9);
  } else if (zone === 'mochi') {
    const color = ['#fff4ef', '#ffb0c4', '#fff4ef', '#bfdc86', '#ffb0c4'][pick];
    if (pick === 2) daifuku(mold, at(x, base + 0.26, y + 0.03, 30, rng.range(-20, 20)), 0.34, '#ffc0cf', 0.9);
    else mochi(mold, at(x, base + 0.02, y, 0, rng.range(0, 90)), 0.345, color);
  } else if (zone === 'milk') {
    if (pick % 2) { bottle(mold, put(m, -0.2, 0, 0), 0.165); bottle(mold, put(m, 0.22, 0, 0.02), 0.165, 1, '#7cc4ff'); }
    else carton(mold, at(x, base, y, 0, rng.range(-10, 10)), 0.47, 0.3);
  } else {
    for (let i = 0; i < 2; i++) jerkySlab(mold, put(m, i * 0.48 - 0.24, 0.17 + 0.02 * i, 0, rng.range(-5, 5), rng.range(-9, 9), 20), 0.62, 0.66, x * 3 + y + i, 1);
  }
}

/* ---------- 走道外面：一桌點心 ---------- */

const word = (mold: Mold, text: string, places: Spot[], size: number, color: string, tilt = 14) => [...text].forEach((ch, i) => {
  const p = places[i], m = at(p.x, 0.5 * size * Math.sin((tilt * Math.PI) / 180), p.y, tilt, 0, 0, size);
  mold.add(letter(ch, `"${SIGN}"`, 0.24, 0.036, 60), { color, gloss: 0.92, sss: 0.6 }, m);
});

function giants(mold: Mold, kind: ClerkId, m: Matrix4) {
  if (kind === 'mochi') {
    daifuku(mold, put(m, 1.1, 1.25, 1.5, 48, 14), 1.5, '#ffc2d0', 2);
    mochi(mold, put(m, -1.6, 0, 0.2), 1.75, '#fff3ee', 1.8); mochi(mold, put(m, 0.3, 0, -2.2), 1.6, '#bddc80', 2); mochi(mold, put(m, -1.2, 1.95, -0.6, 4, 0, -8), 1.25, '#ffb3c8', 2);
    pennant(mold, put(m, -1.2, 3.4, -0.7, -6, 0, 6), 0.95);
  }
  if (kind === 'orange') {
    orangeHalf(mold, put(m, 0.3, 1.5, 0.8, 46, 8), 1.95, 2.2);
    orangeWhole(mold, put(m, -2, 0, -1.9), 1.6, 2);
    orangeSlice(mold, put(m, 2.9, 1.25, -0.5, 62, -26), 1.35, 0.15, 2); orangeSlice(mold, put(m, 2.4, 1.3, -1.5, 60, -14, 20), 1.35, 0.15, 2);
  }
  if (kind === 'jerky') {
    for (let i = 0; i < 4; i++) jerkySlab(mold, put(m, -0.4 + 0.25 * i, 0.3 + i * 0.36, 0.5 - i * 0.2, 0, -14 + i * 11), 3.5, 3.1, i * 1.7, 4);
    jerkySlab(mold, put(m, 1.9, 1.5, 1.6, 52, -20, 6), 2.5, 3, 4, 4);
    pennant(mold, put(m, -0.6, 1.6, -0.6, -4, 0, 5), 0.95);
  }
  if (kind === 'milk') {
    carton(mold, put(m, -0.7, 0, 0.2, 0, 24), 2.3, 2.5, 2); bottle(mold, put(m, 1.9, 0, 1.3), 0.82, 2.2); bottle(mold, put(m, 2.3, 0, -1.2), 0.82, 2, '#ff6f9f');
    mold.add(warp(ball(1.9, 0.14, 1.2, 40, 10), (x, y, z) => { const a = Math.atan2(z, x), k = 1 + 0.16 * Math.sin(a * 3 + 1) + 0.1 * Math.sin(a * 5); return [x * k, Math.max(y, 0.005), z * k]; }), { color: '#ffffff', gloss: 1, sss: 0.5 }, put(m, 0.3, 0, 2.5));
  }
}

function elevator(mold: Mold, x: number, z: number, side: number) {
  mold.add({ pos: [x - 0.42, 0.012, z - 0.42, x + 0.42, 0.012, z - 0.42, x - 0.42, 0.012, z + 0.42, x + 0.42, 0.012, z + 0.42], nor: [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], uv: side < 0 ? [0, 0, 1, 0, 0, 1, 1, 1] : [1, 0, 0, 0, 1, 1, 0, 1], idx: [0, 2, 1, 1, 2, 3] }, { color: '#ffffff', gloss: 0.5, glow: 0.5, tile: ARROW }, at(-side * 0.5));
  const wall: Skin = { color: '#11a08f', gloss: 0.8, sss: 0.4 }, cx = x + side * 1.62;
  for (const s of [-1, 1]) mold.add(roundBox(2.1, 1.5, 0.2, 0.09), wall, at(cx, 0.75, z + s * 0.76));
  mold.add(roundBox(0.2, 1.5, 1.6, 0.09), wall, at(cx + side * 1, 0.75, z));
  mold.add(roundBox(2.24, 0.24, 1.84, 0.11), { color: CREAM, gloss: 0.85, sss: 0.4 }, at(cx, 1.58, z));
  mold.add(roundBox(0.1, 1.24, 1.3, 0.04), { color: '#ffe9b0', gloss: 0.4, glow: 1 }, at(cx + side * 0.86, 0.66, z));
  [...'電梯'].forEach((ch, i) => mold.add(letter(ch, `"${SIGN}"`, 0.16, 0.036, 42), { color: '#0c8a7c', gloss: 0.85, sss: 0.5 }, at(cx - 0.48 + i * 0.96, 1.69, z + 0.02, 0, 0, 0, 0.96)));
}

/** 小配角：散在外面，讓大點心有比例 */
function crumbs(mold: Mold, spots: [number, number, ClerkId][]) {
  const rng = createRng(77);
  for (const [x, z, kind] of spots) {
    if (kind === 'orange') orangeSlice(mold, at(x, 0.1, z, rng.range(-3, 3), rng.range(0, 90)), rng.range(0.75, 1), 0.2, 1.6);
    if (kind === 'mochi') mochi(mold, at(x, 0, z), rng.range(0.5, 0.75), rng.pick(['#fff3ee', '#ffb3c8', '#bddc80']), 1.5);
    if (kind === 'jerky') jerkySlab(mold, at(x, 0.16, z, 0, rng.range(0, 180)), 1.3, 1.5, rng.range(0, 9), 3);
    if (kind === 'milk') bottle(mold, at(x, 0, z), 0.42, 1.4, rng.pick(['#1f5be0', '#ffcf2e']));
  }
}

function balloons(mold: Mold, x: number, z: number, seed: number) {
  const rng = createRng(seed);
  for (let i = 0; i < 7; i++) {
    const r = rng.range(0.55, 0.85), a = i * 2.4, d = i ? 0.9 : 0, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, y = 2 + rng.range(-0.5, 0.9) + (i ? 0 : 0.7);
    mold.add(ball(r, r * 1.12, r, 22, 16), { color: ['#e5281f', '#ffcf2e', '#ff6f9f'][i % 3], gloss: 1, sss: 0.75 }, at(px, y, pz));
    mold.add(tube([v3(px, y - r * 1.1, pz), v3(x, 0, z)], 0.02, 4, false), { color: CREAM, gloss: 0.3 });
  }
}
/** 排隊的人潮：還沒上漆的素體公仔，一隻一色，不會和主角搶 */
function blank(mold: Mold, x: number, z: number, turn: number, color: string, tall = 1) {
  const skin: Skin = { color, gloss: 0.8, sss: 0.7 }, m = at(x, 0, z, -16, 0, 0, tall * 1.25).multiply(at(0, 0, 0, 0, turn));
  mold.add(ball(0.42, 0.4, 0.4, 20, 14), skin, put(m, 0, 1.17));
  mold.add(lathe([[0, 0.02], [0.2, 0.02], [0.24, 0.12], [0.285, 0.42], [0.275, 0.56], [0.2, 0.76], [0, 0.86]], 18), skin, m);
  for (const s of [-1, 1]) {
    mold.add(tube([v3(s * 0.23, 0.74, 0.02), v3(s * 0.33, 0.52, 0.08), v3(s * 0.31, 0.38, 0.2)], 0.075, 8), skin, m);
    mold.add(ball(0.035, 0.05, 0.02, 8, 6), { color: '#3a1b2c', gloss: 0.9 }, put(m, s * 0.15, 1.14, 0.385));
  }
  const bag = new Mold(); bagShape(bag, at(), 0, 1.15);
  mold.append(bag, put(m, 0.33, 0.42, 0.22, 0, 20));
}
/** 週年慶的三角旗，沿著外圈掛 */
function bunting(mold: Mold, a: Vector3, b: Vector3, n: number) {
  const point = (t: number) => a.clone().lerp(b, t).add(v3(0, -Math.sin(Math.PI * t) * 0.5, 0));
  mold.add(tube(Array.from({ length: 13 }, (_, i) => point(i / 12)), 0.035, 6), { color: CREAM, gloss: 0.3 });
  for (let i = 0; i < n; i++) {
    const p = point((i + 0.5) / n), along = Math.abs(b.x - a.x) > Math.abs(b.z - a.z);
    mold.add(warp(sheet(0.72, 0.05, 0.8, 4, 5), (x, y, z) => { const t = z / 0.8 + 0.5; return [x * (1 - t * 0.96), y, z + 0.4]; }), { color: ['#ffcf2e', '#fff4e2', '#ff6f9f', '#1fae9c'][i % 4], gloss: 0.4, sss: 0.7 }, at(p.x, p.y, p.z, 62, along ? 0 : 0));
  }
}

/** solid 的前 mirror 個索引才需要倒影：櫥櫃裡的食物被櫃身擋住，照不到地板 */
export interface Mall { solid: Mold; glass: Mold; mirror: number }

export function buildMall(floor: Floor, scene: Scene, shape: Shape): Mall {
  const solid = new Mold(), glass = new Mold(), heap = new Mold(), w = floor.rows[0].length, h = floor.rows.length;
  cabinets(solid, glass, heap, floor);

  const rows = floor.rows.map((r, y) => ({ r, y })), lift = rows.find(({ r }) => r[0] === 'T')?.y;
  if (lift !== undefined) { elevator(solid, -0.5, lift, -1); elevator(solid, w - 0.5, lift, 1); }
  // 服務台的字躺在檯面上；門是一條可以掀的板子
  const inside = rows.filter(({ r }) => r.includes('H')).at(-1);
  if (inside) { const mid = (inside.r.indexOf('H') + inside.r.lastIndexOf('H')) / 2; [...'服務台'].forEach((ch, i) => solid.add(letter(ch, `"${SIGN}"`, 0.17, 0.036, 48), { color: '#5b36c4', gloss: 0.85, sss: 0.5, glow: 0.9 }, at(mid + (i - 1) * 1.34, 0.575, inside.y + 1.02, 5, 0, 0, 1.2))); }
  for (const { r, y } of rows) for (let x = 0; x < w; x++) if (r[x] === '-') solid.add(roundBox(1.3, 0.12, 0.2, 0.06), { color: '#ffcf3a', gloss: 0.9 }, at(x, 0.42, y));

  const s = floor.stalls, id = (left: boolean, top: boolean) => (Object.keys(s) as ClerkId[]).find((k) => s[k].x < w / 2 === left && s[k].y < h / 2 === top);
  const NAME: Record<ClerkId, string> = { jerky: '肉乾', mochi: '麻糬', milk: '鮮乳', orange: '柳丁' }, INK: Record<ClerkId, string> = { jerky: '#e5281f', mochi: '#ff5f95', milk: '#1f5be0', orange: '#ff7410' };
  for (const left of [true, false]) for (const top of [true, false]) {
    const k = id(left, top); if (!k) continue;
    const color = scene === 'sale' ? (k === 'milk' ? '#fff4e2' : '#ffe100') : INK[k], side = left ? -1 : 1, edge = left ? -0.5 : w - 0.5;
    if (shape === 'wide') {
      const x = edge + side * 2.5, z = top ? 1.9 : h - 8.3;
      word(solid, NAME[k], [{ x, y: z }, { x, y: z + 3.25 }], 3.15, color);
      giants(solid, k, at(edge + side * (top ? 5.4 : 4.9), 0, top ? -1.7 : h + 0.1, 0, left ? 12 : -12, 0, 1.05));
    } else {
      const x = left ? 1.5 : w - 5.75, z = top ? -2.75 : h + 1.5;
      word(solid, NAME[k], [{ x, y: z }, { x: x + 3.25, y: z }], 3.15, color);
      giants(solid, k, at(left ? 2.7 : w - 3.9, 0, top ? -7.5 : h + 6.9, 0, left ? 8 : -8, 0, 1.22));
    }
  }
  crumbs(solid, scene === 'sale' ? [] : shape === 'wide'
    ? [[-3.4, 7.6, 'mochi'], [-6.4, 5.6, 'mochi'], [-5.4, 9.4, 'orange'], [-7.6, 12.6, 'orange'], [-6, 14.6, 'orange'], [w + 2.6, 7.4, 'jerky'], [w + 5.4, 5, 'jerky'], [w + 4.8, 9.8, 'milk'], [w + 5.6, 11, 'milk'], [w + 6.6, 14.4, 'milk'], [-8.6, 2, 'mochi'], [w + 8, 1.6, 'jerky'], [4, -3, 'mochi'], [9, -3.4, 'orange'], [14, -3, 'jerky'], [5, h + 2.6, 'orange'], [12, h + 2.4, 'milk']]
    : [[8.6, -3.4, 'mochi'], [9.4, -6.4, 'orange'], [8.7, -10.5, 'jerky'], [9.2, h + 2, 'orange'], [8.7, h + 5.2, 'milk'], [9.6, h + 9.4, 'mochi'], [-3, 4, 'mochi'], [w + 2, 15, 'milk']]);
  if (scene === 'sale') {
    const rng = createRng(8), paint = ['#ffcf2e', '#fff4e2', '#ff8fb5', '#ffcf2e', '#ff5a3c'];
    const line: [number, number][] = shape === 'wide' ? [[-3.3, 8.2], [-4.5, 9.3], [-3.5, 10.6], [-5.6, 8], [-5.5, 10.8], [-1.3, h - 0.9], [-1.5, 11.6], [w + 2.4, 8.2], [w + 3.6, 9.4], [w + 2.6, 10.7], [w + 4.7, 8.1], [w + 4.6, 10.9], [w + 0.4, h - 1]]
      : [[7.3, -3.9], [9, -4.3], [10.7, -3.8], [8.2, -5.6], [10, -5.9], [7.6, h + 1], [9, h + 1.4], [10.4, h + 0.9], [8.3, h + 2.8], [9.9, h + 2.9]];
    line.forEach(([x, z], i) => blank(solid, x, z, rng.range(-35, 35) + (shape === 'wide' ? (x < 0 ? 40 : -40) : 0), paint[i % paint.length], rng.range(0.88, 1.06)));
    for (const z of [-0.66, h - 0.3]) for (let i = 0; i < 3; i++) bunting(solid, v3(-0.6 + (i * w) / 3, 1.05, z), v3(-0.6 + ((i + 1) * w) / 3, 1.05, z), 6);
    for (const [x, z] of shape === 'wide' ? [[-6.6, 13], [w + 5.6, 13]] : [[9, -8.2], [9, h + 6.6]]) balloons(solid, x, z, Math.round(x * 3 + z));
  }
  if (scene === 'sale' && shape === 'tall') [...'週年慶'].forEach((ch, i) => solid.add(letter(ch, `"${SIGN}"`, 0.24, 0.036, 50), { color: '#ffffff', gloss: 0.92, sss: 0.6 }, at((w - 1) / 2 + (i - 1) * 1.75, 0.2, -2.1, 14, 0, 0, 1.7)));
  const mirror = solid.idx.length; solid.append(heap);
  return { solid, glass, mirror };
}

/** 櫥櫃燈漏到走道上的顏色：把托盤的燈色暈開 */
export function spillMap(floor: Floor): DataTexture {
  const K = 6, w = FIELD.w * K, h = FIELD.h * K, c = new Color();
  let map = new Float32Array(w * h * 3);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = Math.round(FIELD.x + (i + 0.5) / K), y = Math.round(FIELD.z + (j + 0.5) / K);
    if (tileAt(floor, x, y) !== '#') continue;
    c.setStyle(isDesk(floor, x, y) ? '#ffc24a' : ZONE[zoneAt(floor, x, y)].bulb);
    const k = isDesk(floor, x, y) ? 0.5 : 1; map.set([c.r * k, c.g * k, c.b * k], (j * w + i) * 3);
  }
  const blur = (sigma: number) => {
    const r = Math.ceil(sigma * 2.6), kernel = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma))), sum = kernel.reduce((a, b) => a + b);
    let from = map;
    for (const [dx, dy] of [[1, 0], [0, 1]]) {
      const to = new Float32Array(from.length);
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) for (let k = -r; k <= r; k++) {
        const x = i + dx * k, y = j + dy * k; if (x < 0 || y < 0 || x >= w || y >= h) continue;
        const a = (j * w + i) * 3, b = (y * w + x) * 3, g = kernel[k + r] / sum; to[a] += from[b] * g; to[a + 1] += from[b + 1] * g; to[a + 2] += from[b + 2] * g;
      }
      from = to;
    }
    return from;
  };
  const near = blur(K * 0.28), far = blur(K * 0.95), out = new Uint16Array(w * h * 4);
  for (let i = 0; i < w * h; i++) { for (let k = 0; k < 3; k++) out[i * 4 + k] = DataUtils.toHalfFloat(near[i * 3 + k] * 0.45 + far[i * 3 + k] * 0.55); out[i * 4 + 3] = 15360; }
  map = near;
  const t = new DataTexture(out, w, h, RGBAFormat, HalfFloatType); t.minFilter = t.magFilter = LinearFilter; t.needsUpdate = true;
  return t;
}
