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
  // 兩邊各留一點：骰子邊掉邊飄，會飄出最外面那一疊
  const edge = Math.min(Math.max(w * 0.03, 8), 34);
  const col = (w - edge * 2) / SUMS.length;
  const base = h - 44;
  const wide = Math.min(col * 0.42, 34);
  // 一對骰子原本是正方形兩個並排，疊不下了就一起縮
  // 上面要留位置給「7 有 6 種丟法」，手機的字離山更近，連那幾對骰子也要讓
  const size = Math.min(wide, (base - (w < 600 ? 104 : 68)) / Math.max(tallest, 1));
  return {
    col,
    base,
    size,
    x: (sum: number) => edge + (sum - 2 + 0.5) * col,
    y: (slot: number) => base - (slot + 0.5) * size,
    /** 畫面上的 x 是哪一疊 */
    pick: (x: number) => SUMS[Math.min(Math.max(Math.floor((x - edge) / col), 0), SUMS.length - 1)],
  };
}

/** 正要落到第 slot 格的那一對，兩顆各在哪、轉了幾度。整顆都留在 0～w 裡面，左右不會被切掉 */
export function fallAt(f: Falling, slot: number, m: ReturnType<typeof layout>, w: number, from: number) {
  const s = Math.max(m.size, 13);
  const left = 1 - f.t;
  const y = from + (m.y(slot) - from) * f.t * f.t;
  const gap = s / 2 + left * 7;
  const turn = [left * f.spin * -5, left * f.spin * 4];
  // 轉歪的正方形比邊長寬
  const [a, b] = turn.map((r) => gap + (s / 2) * (Math.abs(Math.cos(r)) + Math.abs(Math.sin(r))));
  const x = Math.min(Math.max(m.x(f.pair[0] + f.pair[1]) + left * f.spin * 26, a), w - b);
  return { s, dice: [{ x: x - gap, y, r: turn[0] }, { x: x + gap, y: y - Math.sin(f.t * 3) * 6, r: turn[1] }] };
}

export function drawMountain(g: CanvasRenderingContext2D, w: number, h: number, piles: Rolls['piles'], count: number, falling: Falling[], tall: number, open: number, look: MountainLook): void {
  const m = layout(w, h, tall);
  /** 每一疊已經落定幾對；半空中的還不算 */
  const landed = new Map(SUMS.map((s) => [s, piles.get(s)!.length]));
  const add = (sum: number, n: number) => landed.set(sum, landed.get(sum)! + n);
  for (const f of falling) add(f.pair[0] + f.pair[1], -1);
  /** 被骰子蓋住的地方 */
  const stacked: [number, number, number, number][] = [];

  for (const sum of SUMS) {
    const x = m.x(sum);
    const pile = piles.get(sum)!;
    const on = sum === open;
    const n = landed.get(sum)!;
    const [face, dot] = on ? [look.mark, '#3a1c4c'] : [look.face, look.dot];
    // 太小就看不出是骰子了：壓扁成一片一片，順便攤寬
    const wide = m.size + Math.max(Math.min(m.col * 0.36, 30) - m.size, 0) * Math.min(Math.max((9 - m.size) / 2, 0), 1);
    stacked.push([x - wide, m.base - n * m.size, wide * 2, n * m.size]);
    if (m.size >= 9) {
      for (let i = 0; i < n; i++) {
        drawDie(g, pile[i][0], x - m.size / 2, m.y(i), m.size - 1.6, face, dot);
        drawDie(g, pile[i][1], x + m.size / 2, m.y(i), m.size - 1.6, face, dot);
      }
    } else if (n) {
      g.fillStyle = face;
      g.fillRect(x - wide, m.base - n * m.size, wide - 0.8, n * m.size);
      g.fillRect(x + 0.8, m.base - n * m.size, wide - 0.8, n * m.size);
      // 片和片的縫：越薄越淡，不到 2px 就不畫。不然縫比骰子還多，整疊會變成灰紫色
      const seam = Math.min((m.size - 2) / 4, 1);
      if (seam > 0) {
        g.save();
        g.globalAlpha = seam;
        g.fillStyle = look.bg;
        for (let i = 1; i < n; i++) g.fillRect(x - wide, m.base - i * m.size - 0.5, wide * 2, 1);
        g.restore();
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
    const alpha = Math.min((count - 24) / 60, 1);
    // 黃線壓在米白上會看不見：看得出是骰子的時候就從後面過，壓扁成一條之後換成點數的顏色
    for (const [color, a] of [[look.mark, alpha], [look.dot, alpha * Math.min((9 - m.size) / 3, 1)]] as const) {
      if (a <= 0) continue;
      g.save();
      g.beginPath();
      if (color === look.mark) g.rect(0, 0, w, h);
      for (const r of stacked) g.rect(...r);
      g.clip('evenodd');
      brush(g, line, 'ink', { color, width: 3.6, dash: [9, 7], seed: 5, alpha: a });
      g.restore();
    }
  }

  for (const f of falling) {
    // 丟得快的時候有些是直接疊上去的，所以落點看現在疊到哪，不是丟出來那時候
    const sum = f.pair[0] + f.pair[1];
    const { s, dice } = fallAt(f, landed.get(sum)!, m, w, look.from);
    add(sum, 1);
    g.save();
    if (look.from > 0) g.globalAlpha = Math.min(f.t * 6, 1);
    // 先墊一圈封面色，掉到同色的山前面才看得出是一顆一顆的
    for (const rim of [true, false])
      dice.forEach((d, i) => {
        g.save();
        g.translate(d.x, d.y);
        g.rotate(d.r);
        if (rim) drawDie(g, 0, 0, 0, s + 2.4, look.bg, look.bg);
        else drawDie(g, f.pair[i], 0, 0, s - 1.6, look.face, look.dot);
        g.restore();
      });
    g.restore();
  }
}
