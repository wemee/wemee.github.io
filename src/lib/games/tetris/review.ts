/**
 * 打完之後的對帳：同一個盤面、同一塊，機器坐你的位子會放哪裡。純規則。
 */
import { judge, measure, think, toBits, WEIGHTS, type Placement, type Seat } from '@/lib/ai/agents/TetrisAgent';
import { type Decision, type Point, type TetrominoType } from '../TetrisCore';

export interface Verdict {
  decision: Decision;
  its: Placement;
  same: boolean;
  /** 它覺得差多少分，0 是沒差 */
  gap: number;
  /** 一句話：它為什麼不放你那裡 */
  why: string;
}

export interface Review {
  verdicts: Verdict[];
  /** 第一次走岔；從頭到尾一樣就是 -1 */
  first: number;
  /** 差最多的一塊 */
  worst: number;
  same: number;
}

const nameOf = (type: TetrominoType) => (type === 'I' ? '長條' : ` ${type} `);
const COUNT = ['零', '一', '兩', '三', '四'];
/** 對帳用的腦袋。單人的機器代打也用這一份，才不會拿一把尺量另一把 */
export const THINK = { depth: 3, beam: 8 };

/** 差不到半個洞才叫差不多 */
export const CLOSE = -WEIGHTS.holes / 2;

const key = (cells: readonly Point[]) => cells.map(([x, y]) => x + y * 99).sort((a, b) => a - b).join();

/** 把一塊印上去、消行 */
function land(before: readonly number[], cells: readonly Point[], cols: number) {
  const bits = [...before];
  for (const [x, y] of cells) if (y >= 0) bits[y] |= 1 << x;
  const kept = bits.filter((row) => row !== (1 << cols) - 1);
  const lines = bits.length - kept.length;
  return { lines, bits: [...new Array<number>(lines).fill(0), ...kept] };
}

/** 放下去之後的盤面長什麼樣、消了幾行 */
function after(seat: Seat, cells: readonly Point[]) {
  const cols = seat.board[0].length;
  const { lines, bits } = land(toBits(seat.board), cells, cols);
  return { lines, ...measure(bits, cols) };
}

/** 這塊放這裡，後面兩塊都照它的想法放，盤面會變成什麼樣 */
export function ahead(d: Omit<Decision, 'index'>, cells: readonly Point[], placed: TetrominoType) {
  const cols = d.board[0].length;
  const swapped = placed !== d.current;
  let { lines, bits } = land(toBits(d.board), cells, cols);
  let four = lines === 4;
  let dead = false;
  let hold = swapped ? d.current : d.hold;
  let next = swapped && !d.hold ? d.next.slice(1) : d.next;
  for (let depth = THINK.depth - 1; depth > 0 && next.length; depth--) {
    const [current, ...rest] = next;
    const board = bits.map((row) => Array.from({ length: cols }, (_, x) => (row >> x) & 1));
    const best = think({ board, current, hold, next: rest }, { ...THINK, depth })[0];
    if (!best) {
      dead = true;
      break;
    }
    const one = land(bits, best.cells, cols);
    bits = one.bits;
    lines += one.lines;
    four ||= one.lines === 4;
    next = best.useHold && !hold ? rest.slice(1) : rest;
    if (best.useHold) hold = current;
  }
  return { lines, four, dead, ...measure(bits, cols) };
}

/** 當下看不出差別的，往後放兩塊再比，挑它最在意的那一項講 */
function later(d: Decision, its: Placement): string {
  const mine = ahead(d, d.cells, d.placed);
  const best = ahead(d, its.cells, its.type);
  if (mine.dead && !best.dead) return '兩塊後，你就疊到頂了';
  if (best.four && !mine.four) return '兩塊後，它會一次消四行';
  const count = (n: number) => COUNT[n] ?? String(n);
  const { holes, slots, ready, cover, bumps } = WEIGHTS;
  const reasons: [number, string][] = [
    [holes * (best.holes - mine.holes), `兩塊後，你會多${mine.holes - best.holes}個洞`],
    [slots * (best.slots - mine.slots), '兩塊後，你會多一條只能等長條的溝'],
    [ready * (best.ready - mine.ready), `兩塊後，它的溝會多深${count(best.ready - mine.ready)}行`],
    [cover * (best.cover - mine.cover), '兩塊後，你的洞上面疊得太高'],
    [bumps * (best.bumps - mine.bumps), '兩塊後，它的表面平得多'],
    [mine.highest - best.highest, `兩塊後，你會高出${count(mine.highest - best.highest)}行`],
    [best.lines - mine.lines, `兩塊後，它多消${count(best.lines - mine.lines)}行`],
  ];
  const [weight, why] = reasons.reduce((a, b) => (b[0] > a[0] ? b : a));
  return weight > 0 ? why : '現在看不出來，兩塊後就差了';
}

function explain(d: Decision, its: Placement, gap: number): string {
  const mine = after(d, d.cells);
  const best = after(d, its.cells);
  const before = measure(toBits(d.board), d.board[0].length);
  if (best.lines === 4) return its.useHold ? '它叫出暫放的長條，一次消四行' : '它會讓長條直直插進溝裡';
  if (before.ready >= 3 && mine.ready === 0 && best.ready > 0 && mine.lines === 0) return '你把溝蓋住了，它會繞開';
  if (mine.lines > 0 && best.lines === 0) return `你急著消${COUNT[mine.lines]}行，它寧可再等`;
  if (mine.holes > best.holes) return `你這樣底下會多${mine.holes - best.holes}個洞`;
  if (best.lines > mine.lines) return `它這一塊就能消${COUNT[best.lines]}行`;
  if (its.useHold && d.placed === d.current) return `它會先把這塊暫放，換${nameOf(its.type)}出來`;
  if (best.ready > mine.ready) return '它想先把溝旁邊填滿';
  if (best.bumps < mine.bumps) return '它想把表面鋪平，後面才好放';
  if (best.highest < mine.highest) return '它捨不得再往上疊';
  // 放下去的當下看不出差別，差距是它往後想兩塊才算出來的
  return gap < CLOSE ? '它多看了兩塊，其實差不多' : later(d, its);
}

/**
 * 一塊的帳。想一次要幾毫秒，所以打的時候趁空檔一塊一塊算，不要等到最後。
 * self：這塊本來就是機器放的，不一樣只可能是掉得太快、來不及推到想放的地方。
 */
export function check(d: Decision, self = false): Verdict {
  const its = think(d, THINK)[0];
  const same = its.type === d.placed && key(its.cells) === key(d.cells);
  const gap = same ? 0 : Math.max(0, its.value - judge(d, [...d.cells], d.placed, THINK));
  return { decision: d, its, same, gap, why: self ? (same ? '照它想的放' : '想好了，掉得太快來不及') : same ? '這塊你們想的一樣' : explain(d, its, gap) };
}

export function summarize(verdicts: Verdict[]): Review {
  const first = verdicts.findIndex((v) => !v.same);
  let worst = first;
  verdicts.forEach((v, i) => {
    if (worst >= 0 && v.gap > verdicts[worst].gap) worst = i;
  });
  return { verdicts, first, worst, same: verdicts.filter((v) => v.same).length };
}

export const review = (history: readonly Decision[]) => summarize(history.map((d) => check(d)));
