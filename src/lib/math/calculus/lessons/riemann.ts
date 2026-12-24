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

/**
 * 手點在 x，這一刀要剪在哪裡。太靠近舊刀口就往那張紙的裡面挪一點，所以點哪裡都剪得開；
 * 紙已經窄得剪不下去是 null。room 是離舊刀口至少多遠。
 */
export function aim(cuts: number[], x: number, room: number): number | null {
  const edges = [0, ...cuts, LENGTH];
  const i = Math.min(Math.max(edges.filter((e) => e <= x).length - 1, 0), cuts.length);
  const [a, b] = [edges[i], edges[i + 1]];
  if (b - a < room * 0.8) return null;
  const gap = Math.min(room, (b - a) / 3);
  return Math.min(Math.max(x, a + gap), b - gap);
}

/** 把第 i 道刀口拖到 x。撞上隔壁那一道（或鯨魚的頭尾），兩張就黏回一張 */
export function slideSeam(cuts: number[], i: number, x: number, room: number): number[] {
  const [lo, hi] = [cuts[i - 1] ?? 0, cuts[i + 1] ?? LENGTH];
  const near = Math.min(room, (hi - lo) / 6);
  if (x <= lo + near || x >= hi - near) return cuts.filter((_, k) => k !== i);
  return cuts.map((c, k) => (k === i ? x : c));
}

/* ------------------------------------------------ 老師看一眼 */

/** 挑戰一：只准用這麼多張，貼錯的（多貼＋沒貼到）不能超過這麼多格 */
export const FEW = 8;
export const NEAT = 1.8;
/** 挑戰二：不超過這麼多張，總面積差不到這麼多格 */
export const MANY = 64;
export const CLOSE = 0.01;

/** 差多少：越小位數越多，才看得到它一路變小 */
export const say = (v: number): string => {
  const a = Math.abs(v);
  return a.toFixed(a >= 0.995 ? 2 : a >= 0.0995 ? 3 : 4);
};

export interface Review {
  text: string;
  /** 這次做到了哪一題 */
  goal?: 0 | 1;
  /** 圈起來的是第幾張 */
  ring?: number;
  /** 走到底了還沒過：這句話也要寫在題目旁邊 */
  stuck?: boolean;
}

/**
 * 每次動完手，看圖釘在哪、紙剪得平不平均，再決定說什麼。照著做一定要會變好（riemann.test.ts 守著）。
 * halved：剛剛是全部對半剪。別的動作剛好湊到 0 不算，再對半剪一次還這麼準才是真的準。
 */
export function review(list: Strip[], pin: number, halved: boolean): Review {
  const b = bill(list);
  const { n } = b;
  const off = Math.abs(b.gap);
  const middle = pin === 0.5;
  /** 同一疊紙，圖釘移到正中間會怎樣 */
  const centred = bill(list.map((s) => strip(s.a, s.b, 0.5)));
  const worst = (score: (s: Strip) => number) => list.reduce((best, s, i) => (score(s) > score(list[best]) ? i : best), 0);

  if (n <= MANY && off < CLOSE && (halved || (middle && n * 2 > MANY))) return { goal: 1, text: `${n} 張，只差 ${say(b.gap)} 格` };
  if (n <= FEW) {
    if (b.wrong <= NEAT) return { goal: 0, text: `${n} 張，只貼錯 ${b.wrong.toFixed(2)} 格` };
    // 往上進位：1.804 寫成 1.80 會看起來像過了
    const wrong = (Math.ceil(b.wrong * 100) / 100).toFixed(2);
    if (n < FEW) return { text: `貼錯 ${wrong} 格，還能剪 ${FEW - n} 刀` };
    if (centred.wrong < b.wrong * 0.97) return { stuck: true, text: `還貼錯 ${wrong} 格。圖釘換個地方釘？` };
    return { stuck: true, ring: worst((s) => s.over + s.under), text: `還貼錯 ${wrong} 格。圈起來的最爛` };
  }
  if (n > MANY) return { stuck: true, text: `${n} 張，超過 ${MANY} 張了。按「重貼」從頭來` };
  if (off < CLOSE) return { text: n * 2 > MANY ? '湊巧而已。圖釘釘在正中間看看' : '湊巧而已。再對半剪一次，還這麼準才算' };
  if (n * 2 <= MANY) return { text: '' };
  const left = `${n} 張了，還差 ${say(b.gap)}。`;
  if (Math.abs(centred.gap) < off * 0.97) return { stuck: true, text: `${left}圖釘換個地方釘？` };
  // 圖釘已經釘對了，還差這麼多是因為有幾張太寬
  return {
    stuck: true,
    ring: worst((s) => (s.over - s.under) * Math.sign(b.gap)),
    text: `${left}圈起來的那邊太寬，重貼再平均對半剪`,
  };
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
