/**
 * 第 08 課：答案是丟銅板丟出來的 100 個人，和一百組硬要從裡面找規律的設定。
 * 一組設定＝從 12 欄亂數裡挑兩欄，再決定看幾個鄰居。分數是真的 5 折交叉驗證。
 */
import { createRng } from '@/lib/kit';
import { crossVal, knn, score, type Pt } from './models';

export const PEOPLE = 100;
export const STUDY = PEOPLE / 2;
const COLUMNS = 12;
export const TRIES = 100;

export interface Attempt {
  a: number;
  b: number;
  k: number;
  /** 5 折平均準確率 */
  cv: number;
  /** 用全部訓練資料重學一次，拿封起來的 50 人考 */
  test: number;
  X: Pt[];
}
export interface Coins {
  y: number[];
  tries: Attempt[];
  /** 試到第 n 組時，最好的是第幾組 */
  best: number[];
}

export function toss(seed: number): Coins {
  const rng = createRng(1000 + seed);
  const y = Array.from({ length: PEOPLE }, () => rng.int(0, 1));
  const table = Array.from({ length: PEOPLE }, () => Array.from({ length: COLUMNS }, () => rng.gauss()));
  const all = Array.from({ length: COLUMNS }, (_, a) => Array.from({ length: COLUMNS }, (_, b) => [1, 3, 5, 7].map((k) => ({ a, b, k }))))
    .flat(2)
    .filter(({ a, b }) => a < b);
  const exam = y.slice(STUDY);
  const study = y.slice(0, STUDY);
  const tries = rng.shuffle(all).slice(0, TRIES).map(({ a, b, k }): Attempt => {
    const X = table.map((r) => [r[a], r[b]] as Pt);
    return { a, b, k, X, cv: crossVal(X.slice(0, STUDY), study, k), test: score(knn(X.slice(0, STUDY), study, k), X.slice(STUDY), exam) };
  });
  let top = 0;
  const best = tries.map((t, i) => (t.cv > tries[top].cv + 1e-9 ? (top = i) : top));
  return { y, tries, best };
}
