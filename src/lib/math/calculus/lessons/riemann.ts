/**
 * 第 3 課的數學：一隻鯨魚（函數）、一疊剪開的色紙（分割）、一根圖釘（每張紙在哪裡量高度）。
 * 沒有 DOM，riemann.test.ts 守著這裡的每一個宣稱。
 */

/** 鯨魚從 0 躺到 LENGTH */
export const LENGTH = 12;

const bump = (x: number, at: number, width: number) => Math.exp(-(((x - at) / width) ** 2));

/**
 * 鯨魚的輪廓。尾巴低、額頭高，而且額頭是直直切下去的：
 * 兩頭一樣高的話，左端和右端會剛好互相抵銷，就看不出「釘在邊邊」有多吃虧。
 */
export function whale(x: number): number {
  const body = 0.48 + 1.64 * (1 + Math.tanh((x - 4.66) / 1.76));
  const tail = 1.17 * bump(x, 1.09, 0.62);
  const hump = 0.36 * bump(x, 6.37, 0.7);
  const brow = -0.99 * Math.exp((x - LENGTH) / 0.45);
  return body + tail + hump + brow;
}

/* ------------------------------------------------ 真正的面積 */

/** 一小段的辛普森，h 夠小時誤差遠低於會顯示出來的位數 */
const simpson = (f: (x: number) => number, a: number, b: number) => ((b - a) / 6) * (f(a) + 4 * f((a + b) / 2) + f(b));

const CELLS = 2048;
const table = new Float64Array(CELLS + 1);
for (let i = 0; i < CELLS; i++) table[i + 1] = table[i] + simpson(whale, (i * LENGTH) / CELLS, ((i + 1) * LENGTH) / CELLS);

/** 鯨魚從 0 到 x 的面積 */
export function areaTo(x: number): number {
  const i = Math.min(Math.floor((x / LENGTH) * CELLS), CELLS - 1);
  return table[i] + simpson(whale, (i * LENGTH) / CELLS, x);
}
export const TRUTH = areaTo(LENGTH);

/* ------------------------------------------------ 色紙 */

export interface Strip {
  a: number;
  b: number;
  /** 圖釘在哪、紙有多高 */
  at: number;
  h: number;
  /** 多貼到外面的、沒貼到的（格），都是正的 */
  over: number;
  under: number;
}

export interface Collage {
  /** 刀口，由小到大，不含頭尾 */
  cuts: number[];
  /** 圖釘釘在紙的哪裡：0 左邊、0.5 中間、1 右邊 */
  pin: number;
}

const SAMPLES = 32;

export function strip(a: number, b: number, pin: number, f = whale): Strip {
  const w = b - a;
  const at = a + w * pin;
  const h = f(at);
  let over = 0;
  for (let i = 0; i <= SAMPLES; i++) over += Math.max(h - f(a + (w * i) / SAMPLES), 0) * (i === 0 || i === SAMPLES ? 0.5 : 1);
  over *= w / SAMPLES;
  // 相減的那一個用精確面積推，「多 − 缺」才會和總帳一毛不差
  const net = h * w - (areaTo(b) - areaTo(a));
  const under = Math.max(over - net, 0);
  return { a, b, at, h, over: under + net, under };
}

export const strips = ({ cuts, pin }: Collage): Strip[] => {
  const edges = [0, ...cuts, LENGTH];
  return edges.slice(1).map((b, i) => strip(edges[i], b, pin));
};

export interface Bill {
  n: number;
  pasted: number;
  over: number;
  under: number;
  /** 貼上去的減真正的，有正負 */
  gap: number;
  /** 貼錯的：多貼的加沒貼到的。紅的和缺的互相抵銷時 gap 是 0，它不會是 0 */
  wrong: number;
}

export function bill(list: Strip[]): Bill {
  const sum = (pick: (s: Strip) => number) => list.reduce((t, s) => t + pick(s), 0);
  const over = sum((s) => s.over);
  const under = sum((s) => s.under);
  const pasted = sum((s) => s.h * (s.b - s.a));
  return { n: list.length, pasted, over, under, gap: pasted - TRUTH, wrong: over + under };
}

/** 平均剪成 n 張的刀口 */
export const even = (n: number): number[] => Array.from({ length: n - 1 }, (_, i) => ((i + 1) * LENGTH) / n);

/** 每一張都從中間剪開 */
export const halve = (cuts: number[]): number[] => {
  const edges = [0, ...cuts, LENGTH];
  return edges.slice(1).flatMap((b, i) => (i < cuts.length ? [(edges[i] + b) / 2, b] : [(edges[i] + b) / 2]));
};

/** 在 x 剪一刀。離別的刀口太近（或在紙外）就剪不下去，回傳原來那一疊 */
export function snip(cuts: number[], x: number, room = 0.04): number[] {
  if ([0, ...cuts, LENGTH].some((c) => Math.abs(c - x) < room)) return cuts;
  return [...cuts, x].sort((p, q) => p - q);
}

/* ------------------------------------------------ 剪下來，補過去 */

/** 一張紙貼到外面的一角：從 a 到 b，曲線以上、紙頂以下 */
export interface Scrap {
  a: number;
  b: number;
  /** 繞著圖釘轉半圈，剛好落在同一張紙缺的地方 */
  fits: boolean;
}

export function scraps(s: Strip, f = whale): Scrap[] {
  const N = 48;
  const x = (i: number) => s.a + ((s.b - s.a) * i) / N;
  const out: Scrap[] = [];
  let from = -1;
  for (let i = 0; i <= N + 1; i++) {
    const high = i <= N && s.h - f(x(i)) > 1e-4;
    if (high && from < 0) from = i;
    if (high || from < 0) continue;
    const [a, b] = [x(Math.max(from - 1, 0)), x(Math.min(i, N))];
    from = -1;
    const [p, q] = [2 * s.at - b, 2 * s.at - a];
    const inside = Math.min(q, s.b) - Math.max(p, s.a);
    out.push({ a, b, fits: inside > 0.7 * (b - a) && f((p + q) / 2) > s.h });
  }
  return out;
}
