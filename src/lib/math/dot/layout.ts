/**
 * 第一幕的版面：箭頭能伸多長、三角板的把手在哪、名次和名字寫在哪。
 * 十五盤擠在一張紙上，又有算式和按鈕，東西一定會撞在一起。誰讓誰全部在這裡決定，畫的時候不再臨時挪。
 * 只算位置，不畫。layout.test.ts 每個方向、每種螢幕都量過。
 */
import type { Pt } from '../paper/pen';
import type { Plot, View } from '../paper/plot';
import { FOODS, RING, WATER, long, placed, ranking, shadow } from './taste';

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface TasteState {
  /** 我想吃的：箭頭的尖端 */
  tip: Pt;
  /** 0 原來的位置，1 全部拉到同一個圓上 */
  pull: number;
  /** 三角板推到哪：影子比它長的都碰到了（格子數） */
  edge: number;
  /** 正在說的那一盤 */
  focus: number;
  /** 每一盤現在多大，跳出來的時候大於 1 */
  size: readonly number[];
  /** 疊在圖上的按鈕（拉到一樣遠、靜音）在哪，px。抓點和字要讓開 */
  buttons: readonly Box[];
  /** 手正推著三角板：把手停在邊上的哪裡（px），這時候不可以從手底下躲開 */
  grab?: number | null;
  /** 把手和字現在畫在哪。不給就直接畫在該在的地方；給了是正在滑過去（seats.ts） */
  slot?: Slot;
  tags?: Tag[];
}

/** 把手在三角板上的位置，px：沿著邊 t，往箭頭那一側縮 d */
export interface Slot {
  t: number;
  d: number;
}

/** 上一次選了哪裡。差不多好就不要換，箭頭慢慢轉的時候字才不會閃來閃去 */
export interface Memo {
  slot?: Slot;
  picks: Map<string, number>;
}
/** 要比原來的位置好這麼多才換 */
const STAY = 45;

/** 第一名跳出來放大幾倍 */
export const POP = 1.25;
/** 抓點的黃色圓底，半徑 px。和 math.css 的 .paper-blob 一樣大 */
export const BLOB = 15;
/** 箭頭最短、最長（格子數） */
export const SHORT = 1.2;
const LONG = 3.3;
/** 一打開的箭頭：往外還有一大截可以拉，往裡也有得縮 */
export const OPENING: Pt = [1.8, 1.25];

/** 手機直拿，或橫拿時只剩窄窄一條：字少寫一點 */
export const isSmall = ({ w, h }: { w: number; h: number }) => w < 600 || (w <= 860 && h < 480);

export const tasteView = (size: { w: number; h: number }): View =>
  isSmall(size) ? { x: [-5.16, 5.16], y: [-4.62, 4.62] } : { x: [-5.7, 5.7], y: [-4.75, 4.62] };
/** 上下留給名次和算式 */
export const tastePad = (size: { w: number; h: number }) =>
  isSmall(size) ? (size.w < 600 ? { top: 50, bottom: 88, left: 0, right: 0 } : { top: 14, bottom: 14, left: 0, right: 0 }) : { top: 20, bottom: 96 };

/** 盤子半徑，格子數。拉到圓上時相鄰兩盤的圓心最近差 1.15 格，不能比這個的一半大 */
export const plateOf = (p: { w: number; h: number }): number => (isSmall(p) ? 0.53 : 0.55);

/** 從一點出發，沿著 u 走 a、沿著 n 走 b（px） */
export const off = ([x, y]: Pt, u: Pt, a: number, n: Pt = [0, 0], b = 0): Pt => [x + u[0] * a + n[0] * b, y + u[1] * a + n[1] * b];
const clamp = (v: number, low: number, high: number) => Math.min(Math.max(v, low), high);

/** 沿著箭頭的方向與它的左手邊，px */
export function axes(tip: Pt): { u: Pt; n: Pt } {
  const r = long(tip);
  const u: Pt = [tip[0] / r, -tip[1] / r];
  return { u, n: [u[1], -u[0]] };
}

/**
 * 箭頭最長可以到哪。大家站到圓上以後，第一名就在箭頭正前方，還會放大、往裡面長，
 * 所以箭頭要縮進圓裡，尖端和黃點才整顆看得到。
 */
export function longest(p: Plot, pull: number): number {
  const inner = RING - plateOf(p) * (2 * POP - 1);
  return LONG + (inner - (BLOB + 8) / p.ux - LONG) * pull;
}

/** 大家站到圓上的時候，箭頭自己縮到這麼長。不頂到最長，才還拉得動 */
export const roomy = (p: Plot): number => longest(p, 1) * 0.75;

/* ------------------------------------------------ 影子 */

/** 公式裡有 b 的那幾項 */
const HAS_B = ['x', 'y', 'b', 'p'];
/** 公式裡的 b 是盤子原來站的地方。站到圓上以後點到有 b 的項，就要指回原來的地方，長度才和算式一樣 */
export const lookBack = (s: TasteState, lit: string | null): boolean => s.pull > 0 && s.focus !== WATER && lit !== null && HAS_B.includes(lit);

/** 正在說的那一盤，從 from 垂直投到箭頭的方向上，落在 foot，影子長 cast */
export function castOf(s: TasteState, lit: string | null): { from: Pt; foot: Pt; cast: number } {
  const { at } = FOODS[s.focus];
  const from = lookBack(s, lit) ? at : placed(at, s.pull);
  const cast = shadow(s.tip, from);
  const k = cast / long(s.tip);
  return { from, foot: [s.tip[0] * k, s.tip[1] * k], cast };
}

/* ------------------------------------------------ 盤子 */

/** 每一盤的圓心和半徑，px */
export function platesOf(p: Plot, s: TasteState): { at: Pt; r: number }[] {
  const { u } = axes(s.tip);
  const r = plateOf(p) * p.ux;
  return FOODS.map((f, i) => {
    const spot = placed(f.at, s.pull);
    const c = p.px(spot);
    const size = s.size[i];
    // 貼著三角板長大：盤緣一直靠在邊上，往裡面長
    const touching = size > 1 && Math.abs(shadow(s.tip, spot) - s.edge) < 0.02;
    return { at: touching ? off(c, u, -(size - 1) * r) : c, r: r * size };
  });
}

/* ------------------------------------------------ 三角板 */

export const boardOf = (p: Plot) => (isSmall(p) ? { half: 5.2 * p.ux, band: 42, side: 2.1 * p.ux, hole: 16 } : { half: 5 * p.ux, band: 52, side: 2.2 * p.ux, hole: 18 });

/** 把手平常站的那條線：和三角板的邊平行，在塑膠邊的正中間 */
const rail = (p: Plot, s: TasteState, u: Pt): Pt => {
  const { band, hole } = boardOf(p);
  return off(p.px([0, 0]), u, (s.edge + plateOf(p)) * p.ux + (isSmall(p) ? hole + 4 : band / 2 + 3));
};

/** 把手現在停在邊上的哪裡，給 grab 用 */
export function slotOf(p: Plot, s: TasteState, at: Pt): number {
  const { u, n } = axes(s.tip);
  const [x, y] = p.px(at);
  const [ox, oy] = rail(p, s, u);
  return (x - ox) * n[0] + (y - oy) * n[1];
}

/** 把手活動的範圍，px */
function field(p: Plot): { low: Pt; high: Pt; inside(at: Pt): Pt } {
  const { hole } = boardOf(p);
  const low: Pt = [isSmall(p) ? hole : p.px([-5.7, 0])[0], hole];
  const high: Pt = [p.w - hole, p.h - hole];
  return { low, high, inside: ([x, y]) => [clamp(x, low[0], high[0]), clamp(y, low[1], high[1])] };
}

/** 三角板的把手在哪（數學座標） */
export function handleAt(p: Plot, s: TasteState): Pt {
  const { u, n } = axes(s.tip);
  const { t, d } = typeof s.grab === 'number' ? { t: s.grab, d: 0 } : (s.slot ?? slotFor(p, s));
  return p.inv(field(p).inside(off(rail(p, s, u), u, -d, n, t)));
}

/**
 * 把手該停在哪。平常在箭頭旁邊，沿著邊滑到抓得到的地方：
 * 不出畫面、不壓到按鈕、離箭頭的黃點夠遠，不要蓋住字。
 */
export function slotFor(p: Plot, s: TasteState, last?: Slot): Slot {
  const { u, n } = axes(s.tip);
  const { side } = boardOf(p);
  /** 平常停在 side，擠不下才往外滑到這裡 */
  const far = side * 1.4;
  const on = rail(p, s, u);
  const { low, high, inside } = field(p);

  const tip = p.px(s.tip);
  const words = [titleBox(p, low[0]), sumBox(p, low[0])];
  const plates = platesOf(p, s);
  // 剛好滑到畫面邊上的位置也要試，箭頭慢慢轉的時候把手才不會一格一格跳
  const slots = [0, 1].flatMap((i) => (Math.abs(n[i]) < 0.02 ? [] : [(low[i] - on[i]) / n[i], (high[i] - on[i]) / n[i]])).filter((t) => Math.abs(t) < far);
  for (let t = -far; t <= far; t += 3) slots.push(t);
  if (last && Math.abs(last.t) < far) slots.push(last.t);

  let best: Slot = { t: -side, d: 0 };
  let least = Infinity;
  for (const t of slots) {
    const q = off(on, n, t);
    // 整條邊都在畫面外（箭頭指正上方）：往裡面挪到看得見，寧可壓到邊
    let need = 0;
    for (const i of [0, 1]) {
      const over = q[i] > high[i] ? q[i] - high[i] : q[i] < low[i] ? q[i] - low[i] : 0;
      if (over) need = Math.max(need, over / u[i] > 0 ? over / u[i] : Infinity);
    }
    for (const more of [0, 7, 14, 21, 28]) {
      const d = need + more;
      let cost = Math.abs(t + side) * 0.5 + need * 4 + more * 3;
      if (last) cost += Math.min(Math.hypot(t - last.t, d - last.d), STAY);
      if (d > 120 || cost >= least) break;
      const at = off(q, u, -d);
      if (Math.hypot(at[0] - inside(at)[0], at[1] - inside(at)[1]) > 0.5) continue;
      for (const b of s.buttons) cost += block(intoDisc(b, at, 27), 4000);
      cost += block(50 - Math.hypot(at[0] - tip[0], at[1] - tip[1]), 2000);
      for (const b of words) cost += block(intoDisc(b, at, BLOB), 160);
      for (const dish of plates) cost += block(BLOB + dish.r - Math.hypot(at[0] - dish.at[0], at[1] - dish.at[1]), 20);
      if (cost < least) [least, best] = [cost, { t, d }];
    }
  }
  return best;
}
const block = (deep: number, toll: number) => (deep > 0 ? toll + deep * 10 : 0);

/* ------------------------------------------------ 誰壓到誰 */

/** 方塊和方塊疊了多深，px。沒碰到是 0 */
export const intoBox = (a: Box, b: Box): number => Math.max(0, Math.min(a.x + a.w - b.x, b.x + b.w - a.x, a.y + a.h - b.y, b.y + b.h - a.y));
/** 圓伸進方塊多深，px */
export const intoDisc = (a: Box, [x, y]: Pt, r: number): number => Math.max(0, r - Math.hypot(x - clamp(x, a.x, a.x + a.w), y - clamp(y, a.y, a.y + a.h)));

/** 左上角：第幾名、叫什麼 */
export const titleBox = (p: Plot, left: number): Box => (isSmall(p) ? { x: 0, y: 0, w: 152, h: 44 } : { x: left, y: 20, w: 190, h: 90 });
/** 左下角：算式 */
export const sumBox = (p: Plot, left: number): Box => (isSmall(p) ? { x: 0, y: p.h - 88, w: 250, h: 88 } : { x: left, y: p.h - 74, w: 620, h: 74 });

/* ------------------------------------------------ 字 */

export interface Label {
  text: string;
  /** 正中間，px */
  x: number;
  y: number;
  size: number;
}
/** 字佔多大。中文一個字一格，數字半格 */
export function boxOf({ text, x, y, size }: Label): Box {
  const w = [...text].reduce((sum, c) => sum + (c.charCodeAt(0) > 0x2e80 ? size : size * 0.55), 0);
  return { x: x - w / 2, y: y - size / 2, w, h: size };
}

/** 四個方向的名字，印在軸的兩端 */
export function axisWords(p: Plot): Label[] {
  const small = isSmall(p);
  const size = small ? 17 : 21;
  const [X, top, bottom] = small ? [5, 4.75, -4.7] : [5.6, 4.8, -4.75];
  const drop = small ? 14 : -15;
  const at = (text: string, spot: Pt, dx: number, dy: number): Label => {
    const [x, y] = p.px(spot);
    return { text, x: x + dx, y: y + dy, size };
  };
  return [at('甜', [-X, 0], size / 2, drop), at('鹹', [X, 0], -size / 2, drop), at('重口味', [0, top], -9 - size * 1.5, 5), at('清爽', [0, bottom], 9 + size, -5)];
}

export interface Tag {
  /** 三角板碰到了才有名次 */
  rank?: Label;
  /** 手機的盤子擠，名字只寫正在說的那一盤，其他的看左上角 */
  name?: Label;
}

const spin = ([x, y]: Pt, t: number): Pt => [x * Math.cos(t) - y * Math.sin(t), x * Math.sin(t) + y * Math.cos(t)];
const MIX = [0, 0.75, -0.75, 1.5, -1.5, 2.3, -2.3, Math.PI];

/**
 * 每一盤的名次和名字寫在哪。先試平常的位置（名次左上、名字在下面；站到圓上以後名次朝裡、名字朝外），
 * 會壓到別的東西就換下一個位置。
 */
export function tagsOf(p: Plot, s: TasteState, left: number, memo?: Memo): Tag[] {
  const small = isSmall(p);
  const plates = platesOf(p, s);
  const order = ranking(s.tip, s.pull);
  const { u } = axes(s.tip);
  const o = p.px([0, 0]);
  const tip = p.px(s.tip);
  const knob = p.px(handleAt(p, { ...s, slot: memo?.slot ?? s.slot }));
  const foot = off(o, u, shadow(s.tip, placed(FOODS[s.focus].at, s.pull)) * p.ux);
  const print = axisWords(p).map(boxOf);
  const fixed = [titleBox(p, left), sumBox(p, left), ...s.buttons];
  const taken: Box[] = [];

  /** 一條線走過去，每 6px 量一次壓得多深 */
  const along = (b: Box, a: Pt, c: Pt, thick: number) => {
    const n = Math.ceil(Math.hypot(c[0] - a[0], c[1] - a[1]) / 6);
    let deep = 0;
    for (let i = 0; i <= n; i++) deep = Math.max(deep, intoDisc(b, [a[0] + ((c[0] - a[0]) * i) / (n || 1), a[1] + ((c[1] - a[1]) * i) / (n || 1)], thick));
    return deep;
  };
  const cost = (b: Box, i: number): number => {
    let sum = 0;
    for (const f of fixed) sum += 100 * intoBox(b, f);
    for (const t of taken) sum += 25 * intoBox(b, t);
    for (const t of print) sum += 40 * intoBox(b, t);
    plates.forEach(({ at, r }, j) => (sum += 8 * intoDisc(b, at, j === i ? r - 1 : j === WATER ? r * 0.7 : plateOf(p) * p.ux * (s.focus === j ? POP : 1))));
    sum += 22 * (intoDisc(b, tip, BLOB + 3) + intoDisc(b, knob, BLOB + 3));
    // 只有正在說的那一盤要讓開箭頭、影子和垂直線；大家都讓的話，箭頭一轉滿桌的字都在跳
    if (i !== s.focus) return sum;
    return sum + 8 * along(b, o, tip, 5) + 5 * along(b, plates[i].at, foot, 4) + 3 * along(b, o, foot, 7);
  };
  /** 試每個位置，選壓得最少的；差不多就用前面的 */
  const place = (i: number, text: string, size: number, spots: Pt[], key: string): Label => {
    const { at } = plates[i];
    const kept = memo?.picks.get(key);
    const half = boxOf({ text, x: 0, y: 0, size }).w / 2;
    let best: Label | undefined;
    let least = Infinity;
    let pick = 0;
    spots.forEach(([dx, dy], k) => {
      const label = { text, size, x: clamp(at[0] + dx, left + half + 4, p.w - half - 4), y: clamp(at[1] + dy, size / 2 + 2, p.h - size / 2 - 2) };
      const c = cost(boxOf(label), i) + k * 4 - (k === kept ? STAY : 0);
      if (c < least) [least, best, pick] = [c, label, k];
    });
    memo?.picks.set(key, pick);
    return best!;
  };
  /** 散著的時候一種寫法，站到圓上另一種，滑過去的路上慢慢換 */
  const blend = (i: number, what: 'name' | 'rank', text: string, size: number, loose: Pt[], round: Pt[]): Label => {
    const k = s.pull;
    const key = `${what}${i}`;
    if (k <= 0) return place(i, text, size, loose, key);
    const b = place(i, text, size, round, `${key} 圓`);
    if (k >= 1) return b;
    const a = place(i, text, size, loose, key);
    return { ...a, x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
  };

  const tags: Tag[] = FOODS.map(() => ({}));
  const nameOf = (i: number, size: number) => {
    const { name, at } = FOODS[i];
    const { r } = plates[i];
    const half = ([...name].length * size) / 2;
    const down = r + size * 0.72;
    const out: Pt = [at[0] / long(at), -at[1] / long(at)];
    const around = MIX.map((t): Pt => {
      const [x, y] = spin(out, t);
      return [x * (r + half + 5), y * (r + size * 0.8)];
    });
    return blend(i, 'name', name, size, [[0, down], [-half * 1.2, down], [half * 1.2, down], [0, -down], [r + half + 5, 0], [-r - half - 5, 0], [-half * 1.2, -down], [half * 1.2, -down]], [...around, [0, down], [0, -down]]);
  };
  const rankOf = (i: number) => {
    const { r } = plates[i];
    const { at } = FOODS[i];
    const gap = r + (small ? 9 : 13);
    const inward: Pt = i === WATER ? [0, -1] : [-at[0] / long(at), at[1] / long(at)];
    const corner = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, y]): Pt => [x * r * 0.98, y * r * 0.74]);
    return blend(i, 'rank', String(order.indexOf(i) + 1), small ? 21 : 27, corner, MIX.map((t) => spin([inward[0] * gap, inward[1] * gap], t)));
  };

  // 先排不會動的，正在說的那一盤最後排，它讓大家
  const others = FOODS.map((_, i) => i).filter((i) => i !== s.focus);
  const add = (l: Label) => (taken.push(boxOf(l)), l);
  if (!small) for (const i of others) if (i !== WATER) tags[i].name = add(nameOf(i, 16));
  const touched = (i: number) => order.includes(i) && shadow(s.tip, placed(FOODS[i].at, s.pull)) >= s.edge - 1e-6;
  for (const i of others) if (i !== WATER && touched(i)) tags[i].rank = add(rankOf(i));
  if (s.focus !== WATER) {
    if (touched(s.focus)) tags[s.focus].rank = add(rankOf(s.focus));
    tags[s.focus].name = add(nameOf(s.focus, small ? 15 : 21));
  }
  return tags;
}
