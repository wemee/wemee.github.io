/**
 * 機率統計的封面：兩顆骰子一直丟，丟過的每一對都疊起來，疊成 2～12 的山。
 * 這個檔案只有規則、算式和畫法；丟的節奏與手勢在 diceMount.ts。
 */
import { brush, type Pt } from '../paper/pen';

export type Pair = readonly [number, number];
export const SUMS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
/** 丟到這裡就滿了：再多，一對骰子會小到看不見 */
export const FULL = 3600;

/** 有幾種丟法加起來是 sum（36 種裡面） */
export const ways = (sum: number): number => 6 - Math.abs(7 - sum);
/** 那幾種丟法本人，兩顆骰子分得出誰是誰 */
export function combos(sum: number): Pair[] {
  const out: Pair[] = [];
  for (let a = 1; a <= 6; a++) if (sum - a >= 1 && sum - a <= 6) out.push([a, sum - a]);
  return out;
}

export class Rolls {
  /** 每一疊，由下往上 */
  piles = new Map<number, Pair[]>(SUMS.map((s) => [s, []]));
  count = 0;
  last: Pair = [3, 4];
  /** 同一個點數連續出現幾次 */
  streak = 0;

  constructor(private readonly die: () => number) {}

  /** 骰子沒有記憶：每一次都重新抽，不看前面丟過什麼 */
  roll(): Pair {
    const pair: Pair = [this.die(), this.die()];
    const sum = pair[0] + pair[1];
    this.streak = this.count && sum === this.last[0] + this.last[1] ? this.streak + 1 : 1;
    this.last = pair;
    this.count++;
    this.piles.get(sum)!.push(pair);
    return pair;
  }
  clear(): void {
    this.piles.forEach((p) => (p.length = 0));
    this.count = this.streak = 0;
  }
  get tallest(): number {
    return Math.max(...[...this.piles.values()].map((p) => p.length));
  }
}

/** 山說的話。只講畫面上看得到的事 */
export function remark(r: Rolls): string {
  const sum = r.last[0] + r.last[1];
  const n = r.count;
  if (n === 0) return '丟兩顆骰子，加起來。你猜哪一疊會最高？';
  if (n >= FULL) return `${FULL} 次，桌子滿了。`;
  if (r.streak >= 3) return `連續 ${r.streak} 次 ${sum}。下一次還是 ${sum} 的機率，一樣是 ${ways(sum)}/36。`;
  if (n < 12) return '才丟幾次，什麼都看不出來。';
  const top = SUMS.filter((s) => r.piles.get(s)!.length === r.tallest);
  if (n < 60) return top.includes(7) ? '好像有點像山了，也可能是運氣。' : `目前 ${top[0]} 最高。先別下結論。`;
  if (n < 400) return top.includes(7) ? '每一次都是亂丟的，山自己長出來了。' : `居然是 ${top[0]} 最高。再丟久一點。`;
  return '骰子沒有記憶，沒有人叫它堆成這樣。';
}

/* ------------------------------------------------ 畫 */

const PIPS: Pt[][] = [
  [],
  [[0, 0]],
  [[-1, -1], [1, 1]],
  [[-1, -1], [0, 0], [1, 1]],
  [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
  [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
];

/** 一顆骰子，中心在 (x, y)，邊長 s。小到看不見點的時候只剩一個色塊 */
export function drawDie(g: CanvasRenderingContext2D, n: number, x: number, y: number, s: number, face: string, dot: string): void {
  g.fillStyle = face;
  g.beginPath();
  if (s > 6) g.roundRect(x - s / 2, y - s / 2, s, s, s * 0.2);
  else g.rect(x - s / 2, y - s / 2, s, s);
  g.fill();
  if (s < 5) return;
  g.fillStyle = dot;
  g.beginPath();
  // 台灣的骰子一點特別大
  const r = s * (n === 1 ? 0.17 : 0.095);
  for (const [px, py] of PIPS[n]) {
    g.moveTo(x + px * s * 0.25 + r, y + py * s * 0.25);
    g.arc(x + px * s * 0.25, y + py * s * 0.25, r, 0, 7);
  }
  g.fill();
}

export interface Falling {
  pair: Pair;
  /** 0 剛離手 → 1 落到山上 */
  t: number;
  spin: number;
  /** 落在那一疊的第幾個 */
  slot: number;
}
export interface MountainLook {
  face: string;
  dot: string;
  bg: string;
  mark: string;
  /** 骰子從哪裡開始掉，px。負的是從畫面外掉進來；上面有字的版面給正的，讓它在半空中冒出來，才不會被切一半 */
  from: number;
}

/** 山的版面：每一疊多寬、一對骰子多高 */
export function layout(w: number, h: number, tallest: number) {
  const col = w / SUMS.length;
  const base = h - 44;
  const wide = Math.min(col * 0.42, 34);
  // 一對骰子原本是正方形兩個並排，疊不下了就一起縮
  // 手機上面要留位置給「7 有 6 種丟法」
  const size = Math.min(wide, (base - (w < 600 ? 104 : 34)) / Math.max(tallest, 1));
  return { col, base, size, x: (sum: number) => (sum - 2 + 0.5) * col, y: (slot: number) => base - (slot + 0.5) * size };
}

export function drawMountain(g: CanvasRenderingContext2D, w: number, h: number, piles: Rolls['piles'], count: number, falling: Falling[], tall: number, open: number, look: MountainLook): void {
  const m = layout(w, h, tall);
  const landing = new Map<number, number>();
  for (const f of falling) landing.set(f.pair[0] + f.pair[1], (landing.get(f.pair[0] + f.pair[1]) ?? 0) + 1);

  for (const sum of SUMS) {
    const x = m.x(sum);
    const pile = piles.get(sum)!;
    const on = sum === open;
    const n = pile.length - (landing.get(sum) ?? 0);
    const [face, dot] = on ? [look.mark, '#3a1c4c'] : [look.face, look.dot];
    // 太小就看不出是骰子了，這時一對骰子壓扁成一片，寬度不縮
    const wide = Math.max(m.size, Math.min(m.col * 0.36, 30) * (m.size < 9 ? 1 : 0));
    for (let i = 0; i < n; i++) {
      const y = m.y(i);
      if (m.size >= 9) {
        drawDie(g, pile[i][0], x - m.size / 2, y, m.size - 1.6, face, dot);
        drawDie(g, pile[i][1], x + m.size / 2, y, m.size - 1.6, face, dot);
      } else {
        const t = Math.max(m.size - (m.size > 2.4 ? 1 : 0.35), 0.5);
        g.fillStyle = face;
        g.fillRect(x - wide, y - m.size / 2, wide - 0.8, t);
        g.fillRect(x + 0.8, y - m.size / 2, wide - 0.8, t);
      }
    }
    g.fillStyle = on ? look.mark : look.face;
    g.font = `${Math.min(on ? 27 : 23, m.col * 0.74)}px 'Huninn', 'PingFang TC', sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.fillText(String(sum), x, h - 10);
  }

  // 用算的山：每一疊應該有 count × 幾種丟法 / 36 個
  if (count >= 24) {
    const line: Pt[] = [];
    for (const sum of SUMS) line.push([m.x(sum), m.base - ((count * ways(sum)) / 36) * m.size]);
    brush(g, line, 'pencil', { color: look.mark, width: 3, dash: [9, 7], seed: 5, alpha: Math.min((count - 24) / 60, 1) });
  }

  for (const f of falling) {
    const sum = f.pair[0] + f.pair[1];
    const s = Math.max(m.size, 13);
    const to = m.y(f.slot);
    const y = look.from + (to - look.from) * f.t * f.t;
    const x = m.x(sum) + (1 - f.t) * f.spin * 26;
    f.pair.forEach((n, i) => {
      g.save();
      if (look.from > 0) g.globalAlpha = Math.min(f.t * 6, 1);
      g.translate(x + (i ? 1 : -1) * (s / 2 + (1 - f.t) * 7), y - Math.sin(f.t * 3) * 6 * (i ? 1 : 0));
      g.rotate((1 - f.t) * f.spin * (i ? 4 : -5));
      drawDie(g, n, 0, 0, s - 1.6, look.face, look.dot);
      g.restore();
    });
  }
}
