/** 哪一排是真的：兩種塗法、打亂、丟銅板。亂數從外面給，測試才固定得住 */
import { END, factors, isPrime } from '../numbers';

export const LENGTH = 60;

/** 2 和 5 的尾數不在四色裡，從 7 起算 */
const PRIMES: number[] = [];
for (let n = 7; n <= END; n++) if (isPrime(n)) PRIMES.push(n);

export type Kind = 'tail' | 'parts';

export interface Round {
  kind: Kind;
  /** 真的那排從哪個號碼起 */
  start: number;
  /** 上下兩排。tail 存尾數 1 3 7 9；parts 存 1（奇數塊）或 0（偶數塊） */
  rows: [number[], number[]];
  /** 哪一排是真的 */
  real: 0 | 1;
}

export const tailsFrom = (i: number, length = LENGTH): number[] => PRIMES.slice(i, i + length).map((p) => p % 10);
export const partsOf = (n: number): number => factors(n).length % 2;

export function shuffle<T>(list: readonly T[], random: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** 第 i 顆和第 i + 1 顆同色的那些 i */
export const twins = (row: readonly number[]): number[] => row.flatMap((v, i) => (v === row[i + 1] ? [i] : []));

/** 抽到什麼就是什麼，打亂的那排和銅板都不挑 */
export function deal(kind: Kind, random: () => number = Math.random): Round {
  let start: number, truth: number[], fake: number[];
  if (kind === 'tail') {
    const i = Math.floor(random() * (PRIMES.length - LENGTH));
    start = PRIMES[i]!;
    truth = tailsFrom(i);
    fake = shuffle(truth, random);
  } else {
    start = 1000 + Math.floor(random() * (END - 1000 - LENGTH));
    truth = Array.from({ length: LENGTH }, (_, k) => partsOf(start + k));
    fake = Array.from({ length: LENGTH }, () => (random() < 0.5 ? 1 : 0));
  }
  const real = random() < 0.5 ? 0 : 1;
  return { kind, start, real, rows: real === 0 ? [truth, fake] : [fake, truth] };
}
