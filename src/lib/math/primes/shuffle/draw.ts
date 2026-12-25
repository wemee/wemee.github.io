/** 三間的畫法。拿到什麼畫什麼 */
import { clamp, lerp } from '@/lib/kit';
import { NIGHT, box, dot, lamp, text, type G } from '../night';

export interface Area { x: number; y: number; w: number; h: number }

const RANK = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const SUIT = ['♠', '♥', '♣', '♦'];
/** 按原本的順序排成彩虹 */
export const hue = (card: number) => `hsl(${Math.round((card / 52) * 310)} 82% 64%)`;
const ease = (t: number) => t * t * (3 - 2 * t);

export interface DeckLook {
  /** 洗完的順序（動畫中是這一次要洗成的樣子） */
  deck: readonly number[];
  /** 正在洗：洗之前的順序和進度 0～1 */
  from?: readonly number[];
  t?: number;
  /** 盯著的那張 */
  mark: number;
  /** 回到原樣了 */
  done?: boolean;
}

/** 寬螢幕一排 52 張，手機 4 × 13 */
export function drawDeck(g: G, a: Area, look: DeckLook) {
  const row = a.w >= 700, cols = row ? 52 : 13, rows = row ? 1 : 4;
  const step = Math.min(a.w / cols, row ? 23 : 32);
  const ch = Math.min(row ? 112 : 52, (a.h / rows) * (row ? 0.5 : 0.85));
  const lift = row ? Math.min(ch * 0.62, (a.h - ch) / 2) : Math.max(4, Math.min(ch * 0.4, (a.h - rows * (ch + 3)) / 2));
  const x0 = a.x + (a.w - step * cols) / 2, y0 = a.y + (a.h - rows * (ch + 3)) / 2;
  const slot = (i: number) => ({ x: x0 + (i % cols) * step, y: y0 + Math.floor(i / cols) * (ch + 3) });
  const card = (id: number, x: number, y: number) => {
    const w = step - 2;
    box(g, x + 1, y, w, ch, hue(id));
    if (id === look.mark) { g.strokeStyle = NIGHT.cream; g.lineWidth = 3; g.strokeRect(x, y - 2, w + 2, ch + 4); }
    const size = Math.min(row ? 15 : 17, w * (row ? 0.74 : 0.62), ch * 0.42);
    text(g, RANK[id % 13]!, x + step / 2, y + ch * 0.33, size, NIGHT.ink);
    text(g, SUIT[Math.floor(id / 13)]!, x + step / 2, y + ch * 0.72, size, NIGHT.ink);
  };

  const { from, t = 1 } = look;
  if (!from || t >= 1) look.deck.forEach((id, i) => { const p = slot(i); card(id, p.x, p.y); });
  else {
    const dest = new Map(look.deck.map((id, i) => [id, i]));
    const half = from.length / 2;
    const flying: [number, number, number][] = [];
    from.forEach((id, i) => {
      const now = slot(i), held = { x: now.x, y: now.y + (i < half ? -lift : lift) };
      // 先對切成兩疊，再照落點的順序一張一張插進去
      const d = dest.get(id)!;
      const u = ease(clamp((t - 0.3 - (0.48 * d) / (from.length - 1)) / 0.22, 0, 1));
      if (t < 0.3) { const k = ease(t / 0.3); card(id, now.x, lerp(now.y, held.y, k)); }
      else if (u <= 0) card(id, held.x, held.y);
      else { const to = slot(d); flying.push([id, lerp(held.x, to.x, u), lerp(held.y, to.y, u)]); }
    });
    for (const [id, x, y] of flying) card(id, x, y);
  }
  if (look.done) {
    g.strokeStyle = NIGHT.yellow;
    g.lineWidth = 3;
    g.strokeRect(x0 - 6, y0 - 8, step * cols + 12, rows * (ch + 3) + 13);
  }
}

/** 盯著的那張牌每次跑到第幾張，連成線。上面是頂、下面是底 */
export function drawTrail(g: G, a: Area, trail: readonly number[]) {
  const last = trail.length - 1, span = Math.max(10, last);
  const h = a.h - 24, x = (i: number) => a.x + 14 + (i / span) * (a.w - 28), y = (pos: number) => a.y + 6 + ((pos - 1) / 51) * (h - 12);
  if (h > 20) {
    g.strokeStyle = NIGHT.wall;
    g.lineWidth = 1;
    g.strokeRect(a.x, a.y, a.w, h);
    g.strokeStyle = NIGHT.cream;
    g.lineWidth = 2;
    g.beginPath();
    trail.forEach((pos, i) => (i ? g.lineTo(x(i), y(pos)) : g.moveTo(x(i), y(pos))));
    g.stroke();
    trail.forEach((pos, i) => dot(g, x(i), y(pos), i === last ? 5 : 3, i === last ? NIGHT.yellow : NIGHT.cream));
  }
  const room = a.w >= 700 ? 14 : 7;
  const tail = trail.slice(-room).join(' → ');
  text(g, `白框那張在第幾張：${trail.length > room ? '… ' : ''}${tail}`, a.x + a.w / 2, a.y + a.h - 8, a.w >= 700 ? 16 : 13, NIGHT.dim);
}

export interface BarsLook {
  /** 張數 → 次數，只有問過的 */
  seen: ReadonlyMap<number, number>;
  now: number;
  /** 目前那一根長到哪 0～1 */
  up: number;
}

/** 2～60 張各要洗幾次。虛線是「洗滿」：幾張就幾次 */
export function drawBars(g: G, a: Area, { seen, now, up }: BarsLook) {
  const base = a.y + a.h - 22, high = base - a.y - 40, step = Math.min(34, a.w / 30), x0 = a.x + (a.w - step * 30) / 2;
  const y = (v: number) => base - (v / 60) * high;
  g.strokeStyle = NIGHT.wall2;
  g.setLineDash([5, 5]);
  g.beginPath();
  g.moveTo(x0, y(0));
  g.lineTo(x0 + step * 30, y(60));
  g.stroke();
  g.setLineDash([]);
  for (let i = 0; i < 30; i++) {
    const n = i * 2 + 2, v = seen.get(n), x = x0 + i * step;
    box(g, x + 1, base, step - 2, 3, n === now ? NIGHT.cream : NIGHT.wall2);
    if (step >= 24 || n === 2 || n % 10 === 0) text(g, n, x + step / 2, base + 14, 13, n === now ? NIGHT.cream : NIGHT.dim);
    if (v === undefined) continue;
    const top = y(v * (n === now ? up : 1));
    box(g, x + 2, top, step - 4, base - top, v === n ? NIGHT.yellow : NIGHT.steel);
    if (step >= 24) text(g, v, x + step / 2, top - 10, 13, v === n ? NIGHT.yellow : NIGHT.cream);
  }
  const v = seen.get(now);
  if (v !== undefined && up >= 1) text(g, `${now} 張：洗 ${v} 次`, a.x + a.w / 2, a.y + 16, 24, v === now ? NIGHT.yellow : NIGHT.cream);
}

export interface DiscLook {
  p: number;
  /** 一整圈的餘數和數字 */
  rest: readonly number[];
  digits: readonly number[];
  /** 跳了幾步 */
  steps: number;
  /** 正在跳的那一步走到哪 0～1 */
  t: number;
  /** 乘幾（只有 7 用得到） */
  times: number;
}

/** p 個點的圓盤，餘數每跳一次乘 10。p = 7、乘 7 的時候整圈都是 9 */
export function drawDisc(g: G, a: Area, { p, rest, digits, steps, t, times }: DiscLook) {
  const nines = times === p;
  const full = !nines && rest.length === p - 1 && steps >= rest.length;
  const R = Math.max(40, Math.min(a.w / 2 - 34, (a.h - 66) / 2 - 14, 190));
  const cx = a.x + a.w / 2, cy = a.y + 62 + (a.h - 62) / 2;
  const at = (r: number) => { const q = (r / p) * Math.PI * 2 - Math.PI / 2; return [cx + Math.cos(q) * R, cy + Math.sin(q) * R] as const; };

  const shown = nines ? '999999' : digits.slice(0, steps).join('');
  const word = nines ? '142857 × 7 = 999999' : p === 7 && steps >= 6 && times > 1 ? `142857 × ${times} = ${shown}` : `${times} ÷ ${p} = 0.${shown}${steps >= rest.length ? '…' : ''}`;
  const size = clamp((a.w - 20) / (word.length * 0.56), 15, 34);
  text(g, word, cx, a.y + 20, size, nines || full ? NIGHT.yellow : NIGHT.cream);
  const note = nines ? '六個 9' : steps < rest.length ? `${steps} 格` : full ? `繞滿 ${p - 1} 格` : `${rest.length} 格就回頭，盤子有 ${p - 1} 格`;
  text(g, note, cx, a.y + 48, 16, full ? NIGHT.yellow : NIGHT.dim);

  g.strokeStyle = full ? NIGHT.yellow : NIGHT.wall;
  g.lineWidth = full ? 3 : 1;
  g.beginPath();
  g.arc(cx, cy, R, 0, Math.PI * 2);
  g.stroke();

  const moving = !nines && steps < rest.length && t > 0;
  g.strokeStyle = full ? NIGHT.yellow : NIGHT.cream;
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(...at(rest[0]!));
  for (let i = 1; i <= steps; i++) g.lineTo(...at(rest[i % rest.length]!));
  let [hx, hy] = at(rest[steps % rest.length]!);
  if (moving) {
    const [nx, ny] = at(rest[(steps + 1) % rest.length]!);
    hx = lerp(hx, nx, ease(t));
    hy = lerp(hy, ny, ease(t));
    g.lineTo(hx, hy);
  }
  if (!nines) g.stroke();

  const hit = new Set(rest.slice(0, steps + 1));
  const big = p <= 29;
  for (let r = 0; r < p; r++) {
    const [x, y] = at(r);
    const on = nines ? r > 0 : r > 0 && hit.has(r);
    dot(g, x, y, big ? (p <= 13 ? 15 : 10) : 4, on ? NIGHT.yellow : NIGHT.wall);
    if (p <= 13) text(g, nines && r > 0 ? 9 : r, x, y + 1, 17, on ? NIGHT.ink : NIGHT.dim);
  }
  if (!nines) dot(g, hx, hy, 8, NIGHT.red);
  if (full && a.w / 2 - R > 110) lamp(g, cx + R + 90, cy + R, { size: 0.9, spread: 40 });
}
