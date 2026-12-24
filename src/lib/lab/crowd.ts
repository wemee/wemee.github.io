/**
 * 一群人：每個人一個小人形，會走位、會亮燈、點得到。ds 模組八堂課共用。
 *   const crowd = PEOPLE.map((p) => actor(p));
 *   place(crowd, pack(crowd.length, w, h), x, y);        // 排成一塊
 *   walk(crowd, dt, out.reduced)                          // 每一幀往目標走，走完回傳 false
 *   paint(ctx, crowd);
 */
import { damp } from '@/lib/kit/juice';
import { INK, mix } from './colors';
import { SANS, type Ctx } from './plot';
import { who, type Passenger } from './titanic';

/** 活下來的亮著，沒有的暗著。人的顏色只有這兩種 */
export const LIT = INK.white;
export const UNLIT = '#41727f';

export interface Actor {
  p: Passenger;
  /** 腳底中點與身高，正在滑向 to */
  x: number;
  y: number;
  h: number;
  to: { x: number; y: number; h: number };
  /** 0 暗 1 亮 */
  lit: number;
  glow: number;
  /** 在不在場：0 就融進背景 */
  here: number;
  stay: number;
  /** 另外指定顏色（不管亮暗） */
  tint: string | null;
  /** 每個人走路的快慢不同，看起來才像一群人 */
  pace: number;
}

export function actor(p: Passenger): Actor {
  const lit = p.alive ? 1 : 0;
  return { p, x: 0, y: 0, h: 0, to: { x: 0, y: 0, h: 0 }, lit, glow: lit, here: 1, stay: 1, tint: null, pace: 5 + ((p.i * 7919) % 101) / 22 };
}

/** 人的寬度是身高的幾倍（一格的寬） */
const ASPECT = 0.62;

export interface Block {
  rows: number;
  cols: number;
  /** 一個人的格高 */
  size: number;
  width: number;
  height: number;
}

/** n 個人塞進 w×h，取人最大的排法 */
export function pack(n: number, w: number, h: number, most = Infinity): Block {
  let best: Block = { rows: 1, cols: 1, size: 0, width: 0, height: 0 };
  if (!n) return best;
  for (let rows = 1; rows <= n && rows <= h; rows++) {
    const cols = Math.ceil(n / rows);
    const size = Math.min(h / rows, w / cols / ASPECT, most);
    if (size > best.size) best = { rows, cols, size, width: cols * size * ASPECT, height: rows * size };
  }
  return best;
}

/** 固定人的大小，看 w 寬裡要排幾列 */
export function packAt(n: number, w: number, size: number): Block {
  const cols = Math.max(1, Math.floor(w / (size * ASPECT)));
  const rows = Math.ceil(n / cols);
  return { rows, cols, size, width: cols * size * ASPECT, height: rows * size };
}

/**
 * 照順序站進一塊裡。(x, y) 是左上角。把 block 的 width、height 改大，人就站鬆一點。
 * across：一直行站滿再往右；down：一橫排站滿再往下；up：從最下面一排往上疊
 */
export function place(actors: Actor[], block: Block, x: number, y: number, fill: 'across' | 'down' | 'up' = 'across') {
  const { rows, cols, size } = block;
  const dx = block.width / cols;
  const dy = block.height / rows;
  actors.forEach((a, k) => {
    const col = fill === 'across' ? Math.floor(k / rows) : k % cols;
    const line = fill === 'across' ? k % rows : Math.floor(k / cols);
    a.to.x = x + (col + 0.5) * dx;
    a.to.y = y + (fill === 'up' ? rows - line : line + 1) * dy - dy * 0.06;
    a.to.h = size * 0.9;
  });
}

/**
 * 追上目標，差不到 close 就直接站上去。damp 永遠差一點點，停在那裡的話圖上的數字就是錯的：
 * 0.2034 停在 0.2054 會印成 0.21，停在 0.998 的橫軸會少掉 1.0 那個刻度。
 * 圖上印得出來的值都用這個，迴圈用 === 判斷到了沒。
 */
export function chase(from: number, to: number, rate: number, dt: number, close: number): number {
  const next = damp(from, to, rate, dt);
  return Math.abs(next - to) < close ? to : next;
}

/** 往目標走一步。全部到位就回傳 false；第一次出現的人直接站在位子上 */
export function walk(actors: Actor[], dt: number, reduced: boolean): boolean {
  let moving = false;
  for (const a of actors) {
    const { to } = a;
    if (!a.h) ((a.x = to.x), (a.y = to.y), (a.h = to.h));
    const k = reduced ? 1e3 : a.pace;
    a.x = damp(a.x, to.x, k, dt);
    a.y = damp(a.y, to.y, k, dt);
    a.h = damp(a.h, to.h, k * 1.4, dt);
    a.lit = damp(a.lit, a.glow, k * 1.6, dt);
    a.here = damp(a.here, a.stay, k * 0.9, dt);
    if (Math.abs(a.x - to.x) + Math.abs(a.y - to.y) > 0.3 || Math.abs(a.lit - a.glow) + Math.abs(a.here - a.stay) > 0.02) moving = true;
  }
  return moving;
}

const LEVELS = 8;
const SHADES = Array.from({ length: LEVELS + 1 }, (_, k) => mix(UNLIT, LIT, k / LEVELS));
const faded = new Map<string, string>();
/** 往背景色淡掉，不用透明度：重疊的人才不會透出後面的腳 */
function fade(color: string, here: number): string {
  const k = Math.round(here * LEVELS);
  if (k >= LEVELS) return color;
  const key = `${color}${k}`;
  let c = faded.get(key);
  if (!c) {
    const [r, g, b] = color.startsWith('#') ? [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)) : color.match(/\d+/g)!.map(Number);
    const bg = [0, 43, 54];
    faded.set(key, (c = `rgb(${[r, g, b].map((v, i) => Math.round(bg[i] + ((v - bg[i]) * k) / LEVELS)).join()})`));
  }
  return c;
}
export const shade = (a: Actor) => (a.here < 0.06 ? null : fade(a.tint ?? SHADES[Math.round(a.lit * LEVELS)], a.here));

/** 把一個人的輪廓接到目前的路徑上。(x, y) 是腳底中點 */
export function figure(ctx: Ctx, x: number, y: number, h: number, kind: 'man' | 'woman' | 'child') {
  const u = kind === 'child' ? h * 0.7 : h;
  const head = u * (kind === 'child' ? 0.2 : 0.165);
  const at = (px: number, py: number) => [x + px * u, y - py * u] as const;
  ctx.moveTo(x + head, y - u + head);
  ctx.arc(x, y - u + head, head, 0, Math.PI * 2);
  if (kind === 'man') {
    ctx.moveTo(...at(-0.14, 0));
    ctx.lineTo(...at(-0.16, 0.3));
    ctx.lineTo(...at(-0.24, 0.3));
    ctx.lineTo(...at(-0.24, 0.5));
    ctx.quadraticCurveTo(...at(-0.24, 0.63), ...at(-0.1, 0.63));
    ctx.lineTo(...at(0.1, 0.63));
    ctx.quadraticCurveTo(...at(0.24, 0.63), ...at(0.24, 0.5));
    ctx.lineTo(...at(0.24, 0.3));
    ctx.lineTo(...at(0.16, 0.3));
    ctx.lineTo(...at(0.14, 0));
  } else {
    // 女人與小孩：裙擺
    const hem = kind === 'child' ? 0.24 : 0.28;
    ctx.moveTo(...at(-hem, 0));
    ctx.lineTo(...at(-0.12, 0.4));
    ctx.lineTo(...at(-0.18, 0.5));
    ctx.quadraticCurveTo(...at(-0.17, 0.62), ...at(-0.07, 0.62));
    ctx.lineTo(...at(0.07, 0.62));
    ctx.quadraticCurveTo(...at(0.17, 0.62), ...at(0.18, 0.5));
    ctx.lineTo(...at(0.12, 0.4));
    ctx.lineTo(...at(hem, 0));
  }
  ctx.closePath();
}

/** 同色的人一次塗完 */
export function paint(ctx: Ctx, actors: Actor[]) {
  const by = new Map<string, Actor[]>();
  for (const a of actors) {
    const c = shade(a);
    if (!c || a.h < 0.5) continue;
    const list = by.get(c);
    if (list) list.push(a);
    else by.set(c, [a]);
  }
  for (const [color, list] of by) {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (const a of list) figure(ctx, a.x, a.y, a.h, who(a.p));
    ctx.fill();
  }
}

/** 點到誰：離手指最近、而且夠近的那個 */
export function nearest(actors: Actor[], p: { x: number; y: number }, reach = 16): Actor | null {
  let best: Actor | null = null;
  let least = reach;
  for (const a of actors) {
    if (a.here < 0.5) continue;
    const d = Math.hypot(a.x - p.x, a.y - a.h / 2 - p.y);
    if (d < least + a.h / 4) ((least = d), (best = a));
  }
  return best;
}

/** 圈出一個人，旁邊寫他是誰。lines 第一行粗體 */
export function nameTag(ctx: Ctx, w: number, h: number, a: Actor, lines: string[]) {
  ctx.save();
  ctx.strokeStyle = INK.white;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(a.x, a.y - a.h / 2, a.h * 0.72 + 2, 0, Math.PI * 2);
  ctx.stroke();
  const fonts = lines.map((_, k) => `${k ? 400 : 700} ${k ? 13 : 15}px ${SANS}`);
  const wide = Math.max(...lines.map((s, k) => ((ctx.font = fonts[k]), ctx.measureText(s).width))) + 24;
  const tall = lines.length * 21 + 13;
  const gap = a.h * 0.72 + 10;
  // 手指在下面，所以先放上面；上面沒位子才放下面
  const above = a.y - a.h / 2 - gap - tall;
  const y = above >= 0 ? above : Math.min(h - tall, a.y - a.h / 2 + gap);
  const x = Math.max(0, Math.min(w - wide, a.x - wide / 2));
  ctx.fillStyle = INK.white;
  ctx.fillRect(x, y, wide, tall);
  ctx.fillStyle = INK.well;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  lines.forEach((s, k) => {
    ctx.font = fonts[k];
    ctx.fillText(s, x + 12, y + 17 + k * 21);
  });
  ctx.restore();
}
