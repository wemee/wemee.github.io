/**
 * 路的形狀，沒有畫面。
 * 螺旋是同一條路在 512 個轉角上各折一個角度：0 度是直路，90 度就是方螺旋。
 * 路的長度從頭到尾沒變，所以每一盞燈都是原來那一盞，不是換一張圖。
 */
import { createRng } from '@/lib/kit';
import { END, isPrime } from '../numbers';

/** 邊長 1、1、2、2、3、3……，走完整條路要這麼多條邊 */
export const SIDES = 512;
/** 第 j 條邊從哪一格開始 */
const starts = Float64Array.from({ length: SIDES + 1 }, (_, j) => Math.floor((j + 1) ** 2 / 4));
/** 第 p 格在哪一條邊上 */
const sideOf = new Uint16Array(END + 1);
for (let j = 0, p = 0; p <= END; p++) { while (j < SIDES - 1 && p >= starts[j + 1]!) j++; sideOf[p] = j; }

export interface Bend {
  /** 每個轉角折幾弧度 */
  turn: number;
  /** 轉角的座標，單位是格，y 往上 */
  x: Float64Array;
  y: Float64Array;
}

/** 捲到底時每個轉角 90 度 */
export const RIGHT = Math.PI / 2;
/**
 * 捲了 t（0～1）時每個轉角折幾度。越外圈的轉角累積越多，角度差一點點就會甩好幾圈，
 * 所以看得到的轉角越多，角度要變得越慢；這樣一路拖過去，畫面邊緣甩動的速度都差不多
 */
const REACH = 40;
/** 1.3 次方：剛開始拉的時候只微微彎一點，看得出來還是那條直路 */
export const turnAt = (t: number): number => (t >= 1 ? RIGHT : (RIGHT * (1 - REACH ** -(t ** 1.3))) / (1 - 1 / REACH));

/** 90 度時 sin、cos 不是整數，累加 512 次會歪，直接給 */
const dir = (turn: number, j: number): [number, number] =>
  turn === RIGHT ? ([[1, 0], [0, 1], [-1, 0], [0, -1]] as [number, number][])[j % 4]! : [Math.cos(turn * j), Math.sin(turn * j)];

export function bend(turn: number, out: Bend = { turn: -1, x: new Float64Array(SIDES + 1), y: new Float64Array(SIDES + 1) }): Bend {
  if (out.turn === turn) return out;
  out.turn = turn;
  for (let j = 0; j < SIDES; j++) {
    const [dx, dy] = dir(turn, j), long = starts[j + 1]! - starts[j]!;
    out.x[j + 1] = out.x[j]! + dx * long;
    out.y[j + 1] = out.y[j]! + dy * long;
  }
  return out;
}

/** 第 p 格的座標；p 可以有小數。中間那格是 0 */
export function put(b: Bend, p: number, out: { x: number; y: number }): void {
  const j = sideOf[Math.min(END, Math.floor(p))]!, k = (p - starts[j]!) / (starts[j + 1]! - starts[j]!);
  out.x = b.x[j]! + (b.x[j + 1]! - b.x[j]!) * k;
  out.y = b.y[j]! + (b.y[j + 1]! - b.y[j]!) * k;
}

/** 方螺旋上 (x, y) 是第幾格 */
export function cellAt(x: number, y: number): number {
  const k = Math.max(Math.abs(x), Math.abs(y)), last = (2 * k + 1) ** 2 - 1;
  if (y === -k) return last - (k - x);
  if (x === -k) return last - 2 * k - (y + k);
  if (y === k) return last - 4 * k - (x + k);
  return last - 6 * k - (k - y);
}

/** 路上全部的燈，由近到遠。路比 65535 長，16 位元裝不下 */
export const LAMPS = Uint32Array.from({ length: END }, (_, i) => i + 1).filter(isPrime);

/**
 * 假燈：每 256 格一段，真的有幾盞就放幾盞，只放在奇數上，位置亂抽。
 * 一段一段來，外圈比較疏這件事兩邊才會一樣，剩下的差別只有「位置」
 */
const STRETCH = 256;
export function fakeLamps(seed = 1963): Uint32Array {
  const rng = createRng(seed), out: number[] = [];
  for (let from = 1, i = 0; from <= END; from += STRETCH) {
    let count = 0;
    while (i < LAMPS.length && LAMPS[i]! < from + STRETCH) { count++; i++; }
    const odds: number[] = [];
    for (let n = Math.max(3, from); n < from + STRETCH && n <= END; n += 2) odds.push(n);
    out.push(...rng.shuffle(odds).slice(0, count).sort((a, b) => a - b));
  }
  return Uint32Array.from(out);
}

/** 中間是 c 時，那條對角線上從中心數來第 k 個數：k × k + k + c */
export const along = (c: number, k: number): number => k * k + k + c;
/** 它在螺旋上的位置：一個往右上、一個往左下，輪流 */
export const spot = (k: number): [number, number] => (k % 2 ? [(k + 1) / 2, (k + 1) / 2] : [-k / 2, -k / 2]);

/** 從中心開始連亮幾盞 */
export function run(c: number): number {
  let k = 0;
  while (isPrime(along(c, k))) k++;
  return k;
}

/**
 * 一圈 w 格時，燈佔了哪幾行。整行只有一盞的不算「佔」：
 * 那一行全是同一個質數的倍數，只有它自己亮（一圈 6 格時的 2 和 3）
 */
export function columns(w: number): { busy: boolean[]; used: number; loners: number[] } {
  const count = new Uint32Array(w), first = new Uint32Array(w);
  for (const n of LAMPS) { const at = (n - 1) % w; if (!count[at]++) first[at] = n; }
  const busy = Array.from(count, (n) => n > 1);
  return { busy, used: busy.filter(Boolean).length, loners: Array.from(first).filter((n, i) => n && count[i] === 1).sort((a, b) => a - b) };
}
