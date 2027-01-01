/** 賣場本體：櫥櫃從地圖長出來，外面那圈是一桌子的大點心與招牌字。不會動的全部倒進同一個 Mold。 */
import { Color, DataTexture, Matrix4, Vector3 } from 'three';
import { createRng } from '@/lib/kit/rng';
import type { ClerkId, Floor, Scene, Spot } from '../types';
import { CREAM, bagShape, bottle, giants, jerkySlab, mochi, orangeSlice, put, sheet, type Heap } from './goods';
import { halfTexture } from './light';
import { ARROW, SIGN_FONT } from './paint';
import { AREA } from './shade';
import { Mold, at, ball, lathe, letter, lid, outlines, roundBox, skirt, tube, v3, warp, type Skin } from './shapes';
import { DESK_WORDS, FEST_WORDS, LIFT_WORDS, STALL_WORDS } from './words';

export type Shape = 'wide' | 'tall';
/** 每個攤位一組色：櫃身、托盤、燈色 */
const ZONE: Record<ClerkId, { body: string; tray: string; bulb: string }> = {
  jerky: { body: '#dc2f20', tray: '#ffc98d', bulb: '#ff3a1c' },
  mochi: { body: '#ff7ba3', tray: '#f4588a', bulb: '#ff4fa0' },
  milk: { body: '#245fe0', tray: '#5aa4ff', bulb: '#2f8dff' },
  orange: { body: '#ff8a1c', tray: '#ffdc7d', bulb: '#ff9a1a' },
};
const INK: Record<ClerkId, string> = { jerky: '#e5281f', mochi: '#ff5f95', milk: '#1f5be0', orange: '#ff7410' }, MINT = '#4dffc8';
const IDS: readonly ClerkId[] = ['jerky', 'mochi', 'milk', 'orange'];

export const tileAt = (floor: Floor, x: number, y: number) => floor.rows[y]?.[x] ?? ' ';
export const isDesk = (floor: Floor, x: number, y: number) => {
  if (tileAt(floor, x, y) !== '#') return false;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (/[H-]/.test(tileAt(floor, x + i, y + j))) return true;
  return false;
};
export function zoneAt(floor: Floor, x: number, y: number): ClerkId {
  let best: ClerkId = 'jerky', near = Infinity;
  for (const id of IDS) { const s = floor.stalls[id], d = (s.x - x) ** 2 + (s.y - y) ** 2; if (d < near) { near = d; best = id; } }
  return best;
}
/** 打烊後有些櫃子已經關燈：一塊一塊有亮有暗，靠攤位的那幾櫃最亮 */
const lampAt = (floor: Floor, x: number, y: number, night: boolean) => {
  if (!night) return 1;
  const s = floor.stalls[zoneAt(floor, x, y)], home = Math.exp(-Math.hypot(s.x - x, s.y - y) / 5), h = Math.abs(Math.sin((Math.floor((x + 1) / 3) * 127.1 + Math.floor((y + 1) / 3) * 311.7)) * 43758.5453) % 1;
  return Math.min(1, (h < 0.35 ? 0.3 : 0.55 + 0.45 * h) + home * 0.6);
};

/** 櫥櫃裡的一份。同一種的合成一次 instancing */
export interface Dish { kind: Heap; m: Matrix4; color: string; lit: number }
/** 會把地板染色的燈：一塊矩形 */
interface Lamp { x: number; z: number; w: number; h: number; color: string; k: number }
/** solid 的前 mirror 個索引才需要倒影 */
export interface Mall { solid: Mold; glass: Mold; dishes: Dish[]; lamps: Lamp[]; mirror: number }

function cabinets(solid: Mold, glass: Mold, dishes: Dish[], lamps: Lamp[], floor: Floor, night: boolean) {
  const w = floor.rows[0].length, h = floor.rows.length, GAP = 0.13, MID = new Color(), dim = (hex: string, k: number) => (k >= 1 ? hex : `#${MID.setStyle(hex).multiplyScalar(k).getHexString()}`);
  const wall = (x: number, y: number) => tileAt(floor, x, y) === '#' && !isDesk(floor, x, y), desk = (x: number, y: number) => isDesk(floor, x, y);
  const near = (v: number, top: number) => Math.min(top - 1, Math.max(0, Math.round(v)));
  // 一座島只賣一家的東西，不要切一半換顏色；最外圈那面牆才照遠近分
  const owner = new Map<number, ClerkId>();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!wall(x, y) || owner.has(y * w + x)) continue;
    const cells = [[x, y]], seen = new Set([y * w + x]); let edge = false;
    for (let i = 0; i < cells.length; i++) { const [a, b] = cells[i]; if (!a || !b || a === w - 1 || b === h - 1) edge = true; for (const [p, q] of [[a + 1, b], [a - 1, b], [a, b + 1], [a, b - 1]]) if (wall(p, q) && !seen.has(q * w + p)) { seen.add(q * w + p); cells.push([p, q]); } }
    const cx = cells.reduce((s, c) => s + c[0], 0) / cells.length, cy = cells.reduce((s, c) => s + c[1], 0) / cells.length, one = zoneAt(floor, cx, cy);
    for (const [a, b] of cells) owner.set(b * w + a, edge ? zoneAt(floor, a, b) : one);
  }
  const idAt = (x: number, y: number) => owner.get(near(y, h) * w + near(x, w)) ?? zoneAt(floor, near(x, w), near(y, h));
  const zone = (x: number, y: number) => ZONE[idAt(x, y)], lit = (x: number, y: number) => lampAt(floor, near(x, w), near(y, h), night);
  for (const loops of outlines(wall, w, h, GAP, 0.3, 0.13)) {
    for (const loop of loops) {
      skirt(solid, loop, [[0.07, 0], [0, 0.07], [0, 0.4], [0.006, 0.425]], (_, x, y) => ({ color: night ? dim(zone(x, y).body, 0.5) : zone(x, y).body, gloss: 0.72, sss: 0.45 }));
      // 白天是奶油色的圓邊，打烊後這一圈就是燈條
      skirt(solid, loop, [[0.006, 0.425], [-0.022, 0.475], [0, 0.505], [0.045, 0.518], [0.08, 0.505], [0.095, 0.3]], (_, x, y) => (night ? { color: dim(zone(x, y).bulb, lit(x, y)), gloss: 0.8, sss: 0.4, glow: 1 } : { color: CREAM, gloss: 0.8, sss: 0.4, glow: 0.35 }), 1);
      skirt(glass, loop, [[0.045, 0.51], [0.045, 0.82], [0.06, 0.88], [0.1, 0.92], [0.155, 0.935]], (_, x, y) => ({ color: dim(zone(x, y).bulb, lit(x, y)) }));
    }
    lid(glass, loops, 0.155, 0.935, { color: CREAM });
  }
  // 服務台：實心檯面，不放吃的。打烊後只有它還亮著薄荷色的燈
  const top: Skin = night ? { color: '#12a583', gloss: 0.9, sss: 0.45, glow: 0.2 } : { color: '#ffdf1c', gloss: 0.7, sss: 0.45, glow: 0.13 };
  for (const loops of outlines(desk, w, h, GAP, 0.3, 0.13)) {
    for (const loop of loops) {
      skirt(solid, loop, [[0.06, 0], [0, 0.07], [0, 0.46]], (_, x) => (night ? { color: Math.floor(x * 3 + 90) % 2 ? '#0b6e5a' : '#17a583', gloss: 0.8, sss: 0.35, glow: 0.35 } : { color: Math.floor(x * 3 + 90) % 2 ? '#5b36c4' : CREAM, gloss: 0.7, sss: 0.35 }));
      skirt(solid, loop, [[0, 0.46], [-0.055, 0.52], [-0.03, 0.56], [0.03, 0.575]], () => (night ? { color: MINT, gloss: 0.9, glow: 1 } : top), 1);
    }
    lid(solid, loops, 0.03, 0.575, top);
  }

  const rng = createRng(33), IN = GAP + 0.07, flat = (x0: number, z0: number, x1: number, z1: number, skin: Skin) => solid.add({ pos: [x0, 0.31, z0, x1, 0.31, z0, x0, 0.31, z1, x1, 0.31, z1], nor: [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], uv: [0, 0, 1, 0, 0, 1, 1, 1], idx: [0, 2, 1, 1, 2, 3] }, skin);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (desk(x, y)) lamps.push({ x, z: y, w: 0.8, h: 0.8, color: night ? MINT : '#ffc24a', k: night ? 1.15 : 0.5 });
    if (!wall(x, y)) continue;
    const id = idAt(x, y), z = ZONE[id], on = lit(x, y), skin: Skin = { color: z.tray, gloss: 0.5, sss: 0.3, glow: 0.8 * on * (night ? 0.3 : 1) };
    const L = wall(x - 1, y), R = wall(x + 1, y), U = wall(x, y - 1), D = wall(x, y + 1), a = 0.5 - IN;
    flat(x - a, y - a, x + a, y + a, skin);
    if (L) flat(x - 0.5, y - a, x - a, y + a, skin); if (R) flat(x + a, y - a, x + 0.5, y + a, skin);
    if (U) flat(x - a, y - 0.5, x + a, y - a, skin); if (D) flat(x - a, y + a, x + a, y + 0.5, skin);
    // 大島中間四格相接的那一小塊
    if (R && D && wall(x + 1, y + 1)) flat(x + a, y + a, x + 1 - a, y + 1 - a, skin);
    lamps.push({ x, z: y, w: L || R ? 1 : 0.74, h: U || D ? 1 : 0.74, color: z.bulb, k: on });

    const pick = (x * 7 + y * 13) % 5, wide = (L || R) && !(U || D), dish = (kind: Heap, ry: number, color = '#ffffff') => dishes.push({ kind, m: at(x, 0.32, y, 0, ry), color, lit: on });
    if (id === 'orange') { if (pick === 0) dish('whole', rng.range(0, 360)); else if (pick === 3 && wide) dish('fan', 0); else dish('half', rng.range(-14, 14)); }
    if (id === 'mochi') { if (pick === 2) dish('daifuku', rng.range(-20, 20)); else dish('ball', rng.range(0, 90), ['#fff4ef', '#ffb0c4', '#fff4ef', '#bfdc86', '#ffb0c4'][pick]); }
    if (id === 'milk') dish(pick % 2 ? 'bottles' : 'carton', rng.range(-7, 7));
    if (id === 'jerky') dish('slabs', (wide ? 0 : 90) + rng.range(-5, 5));
  }
}

/* ---------- 走道外面：一桌點心 ---------- */

const word = (mold: Mold, text: string, places: Spot[], size: number, skin: Skin, tilt = 14) => [...text].forEach((ch, i) => {
  const p = places[i]; mold.add(letter(ch, SIGN_FONT, 0.24, 0.036, 46), skin, at(p.x, 0.5 * size * Math.sin((tilt * Math.PI) / 180), p.y, tilt, 0, 0, size), 2);
});

function elevator(mold: Mold, x: number, z: number, side: number, night: boolean) {
  mold.add({ pos: [x - 0.42, 0.012, z - 0.42, x + 0.42, 0.012, z - 0.42, x - 0.42, 0.012, z + 0.42, x + 0.42, 0.012, z + 0.42], nor: [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], uv: side < 0 ? [0, 0, 1, 0, 0, 1, 1, 1] : [1, 0, 0, 0, 1, 1, 0, 1], idx: [0, 2, 1, 1, 2, 3] }, { color: '#ffffff', gloss: 0.5, glow: 0.5, tile: ARROW }, at(-side * 0.5));
  const wall: Skin = { color: night ? '#0d6f66' : '#11a08f', gloss: 0.8, sss: 0.4 }, cx = x + side * 1.62;
  for (const s of [-1, 1]) mold.add(roundBox(2.1, 1.5, 0.2, 0.09), wall, at(cx, 0.75, z + s * 0.76));
  mold.add(roundBox(0.2, 1.5, 1.6, 0.09), wall, at(cx + side * 1, 0.75, z));
  mold.add(roundBox(2.24, 0.24, 1.84, 0.11), { color: night ? '#ffe2a8' : CREAM, gloss: 0.85, sss: 0.4, glow: night ? 0.5 : 0 }, at(cx, 1.58, z));
  mold.add(roundBox(0.1, 1.24, 1.3, 0.04), { color: '#ffe9b0', gloss: 0.4, glow: 1 }, at(cx + side * 0.86, 0.66, z));
  [...LIFT_WORDS].forEach((ch, i) => mold.add(letter(ch, SIGN_FONT, 0.16, 0.036, 36), { color: '#0c8a7c', gloss: 0.85, sss: 0.5 }, at(cx - 0.48 + i * 0.96, 1.69, z + 0.02, 0, 0, 0, 0.96), 2));
}

/** 小配角：散在外面，讓大點心有比例 */
function crumbs(mold: Mold, spots: [number, number, ClerkId][]) {
  const rng = createRng(77);
  for (const [x, z, kind] of spots) {
    if (kind === 'orange') orangeSlice(mold, at(x, 0.1, z, rng.range(-3, 3), rng.range(0, 90)), rng.range(0.75, 1), 0.2, 1.6);
    if (kind === 'mochi') mochi(mold, at(x, 0, z), rng.range(0.5, 0.75), rng.pick(['#fff3ee', '#ffb3c8', '#bddc80']), 1.3);
    if (kind === 'jerky') jerkySlab(mold, at(x, 0.16, z, 0, rng.range(0, 180)), 1.3, 1.5, rng.range(0, 9), 3);
    if (kind === 'milk') bottle(mold, at(x, 0, z), 0.42, 1.3, rng.pick(['#1f5be0', '#ffcf2e']));
  }
}

function balloons(mold: Mold, x: number, z: number, seed: number) {
  const rng = createRng(seed);
  for (let i = 0; i < 7; i++) {
    const r = rng.range(0.55, 0.85), a = i * 2.4, d = i ? 0.9 : 0, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, y = 2 + rng.range(-0.5, 0.9) + (i ? 0 : 0.7);
    mold.add(ball(r, r * 1.12, r, 18, 12), { color: ['#e5281f', '#ffcf2e', '#ff6f9f'][i % 3], gloss: 1, sss: 0.75 }, at(px, y, pz));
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
    const p = point((i + 0.5) / n);
    mold.add(warp(sheet(0.72, 0.05, 0.8, 4, 5), (x, y, z) => { const t = z / 0.8 + 0.5; return [x * (1 - t * 0.96), y, z + 0.4]; }), { color: ['#ffcf2e', '#fff4e2', '#ff6f9f', '#1fae9c'][i % 4], gloss: 0.4, sss: 0.7 }, at(p.x, p.y, p.z, 62));
  }
}

export function buildMall(floor: Floor, scene: Scene, shape: Shape): Mall {
  const solid = new Mold(), glass = new Mold(), dishes: Dish[] = [], lamps: Lamp[] = [], w = floor.rows[0].length, h = floor.rows.length, night = scene === 'closing';
  cabinets(solid, glass, dishes, lamps, floor, night);

  const rows = floor.rows.map((r, y) => ({ r, y })), lift = rows.find(({ r }) => r[0] === 'T')?.y;
  if (lift !== undefined) for (const s of [-1, 1]) {
    const x = s < 0 ? -0.5 : w - 0.5; elevator(solid, x, lift, s, night);
    lamps.push({ x: x + s * 0.9, z: lift, w: 1.6, h: 1.1, color: '#ffc878', k: night ? 2.2 : 0.6 });
  }
  // 服務台的字躺在檯面上；門是一條可以掀的板子
  const inside = rows.filter(({ r }) => r.includes('H')).at(-1);
  if (inside) { const mid = (inside.r.indexOf('H') + inside.r.lastIndexOf('H')) / 2; [...DESK_WORDS].forEach((ch, i) => solid.add(letter(ch, SIGN_FONT, 0.17, 0.036, 42), night ? { color: '#f2fff9', gloss: 0.9, sss: 0.5, glow: 1 } : { color: '#5b36c4', gloss: 0.85, sss: 0.5, glow: 0.9 }, at(mid + (i - 1) * 1.34, 0.575, inside.y + 1.02, 5, 0, 0, 1.2), 2)); }
  for (const { r, y } of rows) for (let x = 0; x < w; x++) if (r[x] === '-') solid.add(roundBox(1.3, 0.12, 0.2, 0.06), { color: night ? MINT : '#ffcf3a', gloss: 0.9, glow: night ? 0.6 : 0 }, at(x, 0.42, y));

  const s = floor.stalls, id = (left: boolean, top: boolean) => IDS.find((k) => s[k].x < w / 2 === left && s[k].y < h / 2 === top);
  const big: [ClerkId, Matrix4][] = [];
  for (const left of [true, false]) for (const top of [true, false]) {
    const k = id(left, top); if (!k) continue;
    const side = left ? -1 : 1, edge = left ? -0.5 : w - 0.5;
    // 打烊後招牌沒關：整個字自己亮，把旁邊的桌面與大點心染上自己的顏色
    const skin: Skin = night ? { color: { jerky: '#ff3526', mochi: '#ff5fa8', milk: '#2f86ff', orange: '#ff8a14' }[k], gloss: 0.9, sss: 0.6, glow: 0.8 } : { color: scene === 'sale' ? (k === 'milk' ? '#fff4e2' : '#ffe100') : INK[k], gloss: 0.92, sss: 0.6 };
    const places = shape === 'wide'
      ? [0, 1].map((i) => ({ x: edge + side * 2.5, y: (top ? 1.9 : h - 8.3) + i * 3.25 }))
      : [0, 1].map((i) => ({ x: (left ? 1.5 : w - 5.75) + i * 3.25, y: top ? -2.75 : h + 1.5 }));
    word(solid, STALL_WORDS[k], places, 3.15, skin);
    if (night) for (const p of places) lamps.push({ x: p.x, z: p.y, w: 2.5, h: 2.5, color: ZONE[k].bulb, k: 0.85 });
    big.push([k, shape === 'wide' ? at(edge + side * (top ? 5.4 : 4.9), 0, top ? -1.7 : h + 0.1, 0, left ? 12 : -12, 0, 1.05) : at(left ? 2.7 : w - 3.9, 0, top ? -7.5 : h + 6.9, 0, left ? 8 : -8, 0, 1.22)]);
  }
  const mirror = solid.idx.length;
  for (const [k, m] of big) giants(solid, k, m);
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
  if (scene === 'sale' && shape === 'tall') [...FEST_WORDS].forEach((ch, i) => solid.add(letter(ch, SIGN_FONT, 0.24, 0.036, 50), { color: '#ffffff', gloss: 0.92, sss: 0.6 }, at((w - 1) / 2 + (i - 1) * 1.75, 0.2, -2.1, 14, 0, 0, 1.7)));
  return { solid, glass, dishes, lamps, mirror };
}

/** 一盞一盞燈暈開成一張俯視的光色圖（涵蓋整個 AREA）：近的清楚、遠的一大片 */
export function spillMap(lamps: readonly Lamp[], night: boolean): DataTexture {
  const K = 5, w = AREA.w * K, h = AREA.h * K, n = w * h, c = new Color(), map = [0, 1, 2].map(() => new Float32Array(n));
  for (const l of lamps) {
    c.setStyle(l.color); const x0 = Math.round((l.x - l.w / 2 - AREA.x) * K), x1 = Math.round((l.x + l.w / 2 - AREA.x) * K), y0 = Math.round((l.z - l.h / 2 - AREA.z) * K), y1 = Math.round((l.z + l.h / 2 - AREA.z) * K);
    for (let y = Math.max(0, y0); y < Math.min(h, y1); y++) for (let x = Math.max(0, x0); x < Math.min(w, x1); x++) [c.r, c.g, c.b].forEach((v, k) => (map[k][y * w + x] = v * l.k));
  }
  // 三次方框模糊很接近高斯，而且和半徑無關
  const line = new Float32Array(Math.max(w, h));
  const blur = (from: Float32Array, sigma: number) => {
    const a = from.slice(), r = Math.max(1, Math.round(sigma * K * 1.05)), run = (start: number, step: number, len: number) => {
      let s = 0; for (let i = 0; i <= r && i < len; i++) s += a[start + i * step];
      for (let i = 0; i < len; i++) { line[i] = s / (2 * r + 1); if (i + r + 1 < len) s += a[start + (i + r + 1) * step]; if (i - r >= 0) s -= a[start + (i - r) * step]; }
      for (let i = 0; i < len; i++) a[start + i * step] = line[i];
    };
    for (let k = 0; k < 3; k++) { for (let y = 0; y < h; y++) run(y * w, 1, w); for (let x = 0; x < w; x++) run(x, w, h); }
    return a;
  };
  const out = new Float32Array(n * 4).fill(1), mix = night ? [[0.24, 0.55], [0.6, 1.1], [1.4, 1], [3, 0.6]] : [[0.3, 0.45], [0.95, 0.55]];
  map.forEach((m, k) => { const sum = mix.map(([s, g]) => [blur(m, s), g] as const); for (let i = 0; i < n; i++) { let v = 0; for (const [b, g] of sum) v += b[i] * g; out[i * 4 + k] = v; } });
  return halfTexture(out, w, h);
}
