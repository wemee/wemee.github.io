/**
 * 第 2 課第二幕：三把一樣長的尺 x、y、z，中間拉滿線，每一條線是 x → f(x) → g(f(x))。
 * 尺的刻度一樣大，所以線散開就是倍率大於 1、擠在一起就是小於 1、交叉就是負的。
 * 函數、哪裡會停住、東西擺在哪、怎麼畫都在這裡；接線在 chain-weave.mount.ts。
 */
import { PENS, type PenName, type Pt } from '../../paper/pen';
import { num, type Pad, type Plot, type View } from '../../paper/plot';
import { getPreset } from '../presets';

export interface Machine {
  name: string;
  at(v: number): number;
  slope(v: number): number;
}
const machine = (id: string, name: string): Machine => {
  const p = getPreset(id)!;
  return { name, at: p.f, slope: p.fPrime };
};
/** 名字裡的 ● 換成 x 或 y */
export const MACHINES: readonly Machine[] = [
  machine('parabola', '●²'),
  machine('sin', 'sin ●'),
  machine('cubic', '●³ − ●'),
  machine('cos', 'cos ●'),
  machine('exp', 'e^●'),
  machine('gaussian', 'e^(−●²)'),
];

/** 尺畫到 ±3.2 */
const REACH = 3.15;

/** x 從 0 往兩邊最多能走到哪，y 和 z 才不會跑出尺外面 */
export function span(f: Machine, g: Machine): Pt {
  if (walked.f === f && walked.g === g) return walked.to;
  const ok = (x: number) => Math.abs(f.at(x)) <= REACH && Math.abs(g.at(f.at(x))) <= REACH;
  const walk = (dir: number) => {
    let x = 0;
    while (Math.abs(x) < 2.6 && ok(x + dir * 0.01)) x += dir * 0.01;
    return x;
  };
  walked = { f, g, to: [walk(-1), walk(1)] };
  return walked.to;
}
/** 同一對函數，一格畫面會問好幾次，每推一下又問一次 */
let walked: { f?: Machine; g?: Machine; to: Pt } = { to: [0, 0] };

export const slopes = (f: Machine, g: Machine, x: number) => {
  const [a, b] = [f.slope(x), g.slope(f.at(x))];
  return { f: a, g: b, all: a * b };
};

/** 寫在紙上的總倍率：用畫面上看得到的兩個數相乘，拿筆驗算才會對 */
export const written = (m: { f: number; g: number }): number => Number(m.f.toFixed(2)) * Number(m.g.toFixed(2));

export interface Stop {
  x: number;
  /** 誰停住的：y 先不動了，還是 y 在動、g 把它壓平 */
  why: 'f' | 'g';
}

/** 推 x、z 卻不動的地方 */
export function stops(f: Machine, g: Machine): Stop[] {
  const [from, to] = span(f, g);
  const found: Stop[] = [];
  const seek = (h: (x: number) => number, why: 'f' | 'g') => {
    const n = 600;
    const at = (i: number) => from + ((to - from) * (i + 0.37)) / (n + 1);
    for (let i = 0; i < n; i++) {
      let [a, b] = [at(i), at(i + 1)];
      if (h(a) * h(b) > 0) continue;
      for (let k = 0; k < 50; k++) {
        const mid = (a + b) / 2;
        if (h(a) * h(mid) <= 0) b = mid;
        else a = mid;
      }
      const x = (a + b) / 2;
      if (!found.some((s) => Math.abs(s.x - x) < 1e-6)) found.push({ x, why });
    }
  };
  seek((x) => f.slope(x), 'f');
  seek((x) => g.slope(f.at(x)), 'g');
  return found.sort((a, b) => a.x - b.x);
}

/* ------------------------------------------------ 擺在哪（px） */

/** 尺從哪裡到哪裡、三把尺的列。其他東西要留多少，都寫在 roomOf 的 pad */
const END = 3.25;
export const VIEW: View = { x: [-END, END], y: [0, 2], free: true };
const ROW = { x: 2, y: 1, z: 0 };
/** 尺的一半高 */
const HALF = 15;
/** 尺的名字寫在尺的左邊，佔多寬 */
const NAME = 30;

export interface Box {
  l: number;
  t: number;
  r: number;
  b: number;
}

export interface Room {
  /** 按鈕在尺的左邊，對著它管的那一段；窄的紙放不下，就並排在最上面 */
  side: boolean;
  pad: Required<Pad>;
  /** 倍率的字多大。答案再大一號 */
  size: number;
  /** 手抖多寬（一半） */
  d: number;
  /** 兩顆換函數的按鈕：y ＝、z ＝ */
  buttons: readonly [Box, Box];
}

const big = (size: number) => Math.round(size * 1.25);

/**
 * 這張紙怎麼分。按鈕、評語、尺、答案各有各的地盤，紙再矮也只是線變短，不會互相蓋到。
 * left：左邊被紙邊蓋住多寬
 */
export function roomOf(w: number, h: number, left = 0): Room {
  const free = w - left;
  const side = free >= 640;
  const column = side ? 10 + 168 : 0;
  const pad = { top: side ? 64 : 98, left: column + NAME + 6, right: side ? 14 : 8, bottom: 0 };
  const ux = (free - pad.left - pad.right) / (END * 2);
  const size = Math.min(Math.max(ux * 0.3, 23), 32);
  pad.bottom = HALF + 8 + big(size) * 1.2 + 6;
  const row = (h - pad.top - pad.bottom) / 2;
  const button = (l: number, y: number, wide: number): Box => ({ l, t: Math.round(y) - 22, r: l + wide, b: Math.round(y) + 22 });
  return {
    side,
    pad,
    size,
    d: Math.min(Math.max(13 / ux, 0.12), 0.17),
    buttons: side
      ? [button(left + 10, pad.top + row * 0.5, 168), button(left + 10, pad.top + row * 1.5, 168)]
      : [button(left + 8, 30, 138), button(left + 8 + 138 + 8, 30, 138)],
  };
}

export interface WeaveLook {
  f: Machine;
  g: Machine;
  x: number;
  /** 手抖多寬（一半） */
  d: number;
  size: number;
}

/** 手抖的那一小段，在三把尺上各從哪裡到哪裡 */
function bandOf({ f, g, x, d }: WeaveLook): { x: Pt; y: Pt; z: Pt } {
  const [from, to] = span(f, g);
  const xs: Pt = [Math.max(x - d, from), Math.min(x + d, to)];
  const ys: Pt = [f.at(xs[0]), f.at(xs[1])];
  return { x: xs, y: ys, z: [g.at(ys[0]), g.at(ys[1])] };
}

/** 帶子經過 [t, b] 這段高度的時候，最左和最右到哪 */
function reachOf(p: Plot, top: Pt, bottom: Pt, row: number, half: number): Pt {
  const [y0, y1] = [p.px([0, row + 1])[1] + HALF, p.px([0, row])[1] - HALF];
  const mid = (y0 + y1) / 2;
  const xs = [mid - half, mid + half].flatMap((y) => {
    const k = Math.min(Math.max((y - y0) / (y1 - y0), 0), 1);
    return [0, 1].map((i) => p.px([top[i] + (bottom[i] - top[i]) * k, 0])[0]);
  });
  return [Math.min(...xs), Math.max(...xs)];
}

export interface Tag {
  text: string;
  /** 左邊、正中央的高度、多寬 */
  x: number;
  y: number;
  w: number;
  size: number;
  pen: PenName;
  part: string;
  /** 兩邊都沒有地方，只好寫在帶子上 */
  over: boolean;
}

const times = (k: number) => (num(k).startsWith('−') ? `×(${num(k)})` : `×${num(k)}`);
/** 芫荽體的數字一個 0.6 個字寬，標點 0.35 */
const wide = (text: string, size: number) => [...text].reduce((s, c) => s + (c === '＝' ? 1 : '()−. '.includes(c) ? 0.35 : 0.6), 0) * size;

/** 三個倍率寫在哪：前兩個在帶子旁邊，右邊放不下就放左邊，再不行就寫在帶子上；答案在 z 正下方 */
export function tagsOf(p: Plot, look: WeaveLook): readonly [Tag, Tag, Tag] {
  const { f, g, x, size } = look;
  const m = slopes(f, g, x);
  const band = bandOf(look);
  const [L, R] = [p.px([-END, 0])[0], p.px([END, 0])[0]];
  const pen = (k: number): PenName => (num(k).startsWith('−') ? 'ink' : 'red');
  const beside = (row: number, top: Pt, bottom: Pt, k: number, part: string): Tag => {
    const text = times(k);
    const w = wide(text, size);
    const [l, r] = reachOf(p, top, bottom, row, size * 0.55);
    const spots = [r + 12, l - 12 - w];
    const at = spots.find((v) => v >= L && v + w <= R);
    return { text, x: at ?? Math.min(Math.max((l + r - w) / 2, L), R - w), y: p.px([0, row + 0.5])[1], w, size, pen: pen(k), part, over: at === undefined };
  };
  const all = written(m);
  const answer = `＝ ${times(all)}`;
  const w = wide(answer, big(size));
  const z = p.px([g.at(f.at(x)), 0])[0];
  return [
    beside(1, band.x, band.y, m.f, 'f'),
    beside(0, band.y, band.z, m.g, 'g'),
    { text: answer, x: Math.min(Math.max(z - w / 2, L - NAME + 4), R - w), y: p.px([0, 0])[1] + HALF + 8 + big(size) * 0.6, w, size: big(size), pen: pen(all), part: 'all', over: false },
  ];
}

/** 過關的章蓋在 y、z 中間哪裡：避開帶子和它旁邊的字，挑寬的那一塊 */
export function quietOf(p: Plot, look: WeaveLook): Pt {
  const band = bandOf(look);
  const tag = tagsOf(p, look)[1];
  const [l, r] = reachOf(p, band.y, band.z, 0, Infinity);
  const [L, R] = [p.px([-END, 0])[0], p.px([END, 0])[0]];
  const before: Pt = [L, Math.min(l, tag.x) - 8];
  const after: Pt = [Math.max(r, tag.x + tag.w) + 8, R];
  const [a, b] = before[1] - before[0] > after[1] - after[0] ? before : after;
  return [(a + b) / 2, tag.y];
}

/* ------------------------------------------------ 畫 */

const STEP = 0.1;

export function drawWeave(p: Plot, look: WeaveLook): void {
  const { f, g } = look;
  const [from, to] = span(f, g);
  const at = (v: number, row: number, side: number): Pt => {
    const [px, py] = p.px([v, row]);
    return [px, py + side * HALF];
  };
  const { g: c } = p;

  // 線。很多很細，直接描，不用筆刷
  c.save();
  c.strokeStyle = PENS.pencil.color;
  c.globalAlpha = 0.5;
  c.lineWidth = 1.1;
  c.beginPath();
  for (let i = Math.ceil(from / STEP); i <= to / STEP; i++) {
    const y = f.at(i * STEP);
    for (const [a, b] of [[at(i * STEP, ROW.x, 1), at(y, ROW.y, -1)], [at(y, ROW.y, 1), at(g.at(y), ROW.z, -1)]]) {
      c.moveTo(...a);
      c.lineTo(...b);
    }
  }
  c.stroke();
  c.restore();

  // 手抖的那一小段：一條帶子。翻面就換顏色
  const { x: [x0, x1], y: [y0, y1], z: [z0, z1] } = bandOf(look);
  const front = ribbon(p, at(x0, ROW.x, 1), at(x1, ROW.x, 1), at(y0, ROW.y, -1), at(y1, ROW.y, -1), 'f');
  const back = ribbon(p, at(y0, ROW.y, 1), at(y1, ROW.y, 1), at(z0, ROW.z, -1), at(z1, ROW.z, -1), 'g');

  // 停住的時候倍率是 0，不是紅也不是藍
  const still = !Number(written(slopes(f, g, look.x)).toFixed(2));
  for (const [name, row, a, b, tone] of [['x', ROW.x, x0, x1, 'red'], ['y', ROW.y, y0, y1, front], ['z', ROW.z, z0, z1, still ? 'pencil' : back]] as const) {
    ruler(p, name, row);
    // 尺上紅的這一段，就是這把尺被推了多少
    const [l, r] = [at(Math.min(a, b), row, 0), at(Math.max(a, b), row, 0)];
    c.save();
    c.globalAlpha = 0.85;
    c.fillStyle = PENS[tone].color;
    c.fillRect(l[0] - 1.5, l[1] - HALF + 2, r[0] - l[0] + 3, HALF * 2 - 4);
    c.restore();
  }

  // 手抓的地方：黃色圓底墊在畫布下面，挖洞露出來
  const [hx, hy] = at(look.x, ROW.x, 0);
  c.save();
  c.globalCompositeOperation = 'destination-out';
  c.beginPath();
  c.arc(hx, hy, HALF - 1, 0, 7);
  c.fill();
  c.restore();
  p.circle([look.x, ROW.x], [(HALF - 1) / p.ux, (HALF - 1) / p.uy], { pen: 'ink', width: 2.6, seed: 30 });

  for (const { text, x, y, size, pen, part } of tagsOf(p, look)) p.text(text, p.inv([x, y]), { pen, size, part });
}

/** 上面 a0–a1，下面 b0–b1。左右交叉就是翻面，回傳翻完之後是哪一面 */
function ribbon(p: Plot, a0: Pt, a1: Pt, b0: Pt, b1: Pt, part: string): 'red' | 'ink' {
  const face = (w: number): 'red' | 'ink' => (w >= 0 ? 'red' : 'ink');
  const [top, bottom] = [a1[0] - a0[0], b1[0] - b0[0]];
  if (top * bottom >= 0) {
    p.fillPx([a0, a1, b1, b0], face(top || bottom), { alpha: 1.5, seed: 5 });
  } else {
    const k = Math.abs(top) / (Math.abs(top) + Math.abs(bottom));
    const cross: Pt = [a0[0] + (b0[0] - a0[0]) * k, a0[1] + (b0[1] - a0[1]) * k];
    p.fillPx([a0, a1, cross], face(top), { alpha: 1.5, seed: 5 });
    p.fillPx([cross, b0, b1], face(bottom), { alpha: 1.5, seed: 5 });
  }
  const seed = part === 'f' ? 20 : 24;
  p.line(p.inv(a0), p.inv(b0), { pen: 'red', width: 2.4, seed, part });
  p.line(p.inv(a1), p.inv(b1), { pen: 'red', width: 2.4, seed: seed + 1, part });
  return face(bottom);
}

function ruler(p: Plot, name: string, row: number): void {
  const { g } = p;
  const [, y] = p.px([0, row]);
  const [l, r] = [p.px([-END, row])[0], p.px([END, row])[0]];
  g.save();
  g.fillStyle = '#fbfcfe';
  g.fillRect(l, y - HALF, r - l, HALF * 2);
  g.strokeStyle = PENS.ink.color;
  g.lineWidth = 1.6;
  g.strokeRect(l, y - HALF, r - l, HALF * 2);
  g.beginPath();
  for (let i = -30; i <= 30; i++) {
    const [px] = p.px([i / 10, row]);
    const len = i % 10 === 0 ? 0 : i % 5 === 0 ? 8 : 5;
    g.moveTo(px, y - HALF);
    g.lineTo(px, y - HALF + len);
    g.moveTo(px, y + HALF);
    g.lineTo(px, y + HALF - len);
  }
  g.lineWidth = 1;
  g.stroke();
  g.restore();
  for (let i = -3; i <= 3; i++) p.text(num(i), [i, row], { size: 17, align: 'center', halo: false });
  p.text(name, [-END, row], { size: 28, dx: -10, dy: -2, align: 'right' });
}
