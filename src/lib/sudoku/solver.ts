/** 暴力求解：永遠先填可能性最少的格子。只用來保證唯一解，不負責講道理。 */
import { ALL, bit, boxOf, colOf, count, digitsIn, rowOf } from './board';

function search(puzzle: readonly number[], limit: number, order: (digits: number[]) => number[]) {
  const values = puzzle.slice();
  const rows = Array(9).fill(ALL);
  const cols = Array(9).fill(ALL);
  const boxes = Array(9).fill(ALL);
  const found: number[][] = [];
  const toggle = (cell: number, b: number) => {
    rows[rowOf(cell)] ^= b;
    cols[colOf(cell)] ^= b;
    boxes[boxOf(cell)] ^= b;
  };
  for (let c = 0; c < 81; c++) {
    if (!values[c]) continue;
    const b = bit(values[c]);
    if (!(rows[rowOf(c)] & cols[colOf(c)] & boxes[boxOf(c)] & b)) return found; // 題目本身就衝突
    toggle(c, b);
  }
  const step = () => {
    let best = -1;
    let bestMask = 0;
    let fewest = 10;
    for (let c = 0; c < 81 && fewest > 1; c++) {
      if (values[c]) continue;
      const mask = rows[rowOf(c)] & cols[colOf(c)] & boxes[boxOf(c)];
      if (count(mask) < fewest) [best, bestMask, fewest] = [c, mask, count(mask)];
    }
    if (best < 0) {
      found.push(values.slice());
      return;
    }
    for (const d of order(digitsIn(bestMask))) {
      values[best] = d;
      toggle(best, bit(d));
      step();
      toggle(best, bit(d));
      values[best] = 0;
      if (found.length >= limit) return;
    }
  };
  step();
  return found;
}

const asIs = (digits: number[]) => digits;

/** 數到 limit 個就停，問「是不是唯一」給 2 就夠 */
export const countSolutions = (puzzle: readonly number[], limit = 2) => search(puzzle, limit, asIs).length;
export const solve = (puzzle: readonly number[]): number[] | null => search(puzzle, 1, asIs)[0] ?? null;
export const randomSolution = (shuffle: (digits: number[]) => number[]) => search(Array(81).fill(0), 1, shuffle)[0];
