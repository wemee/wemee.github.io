/** 出題：只有出題庫的腳本會用到，網頁不會載入。 */
import type { Rng } from '@/lib/kit/rng';
import { deduce, gradeLevel, kindsUpTo } from './logic';
import { randomSolution } from './solver';

/**
 * 挖一題剛好需要第 level 級招數的，挖不出來回 null。報紙的老規矩：提示數 180 度對稱。
 * 不必另外檢查唯一解——用講得出理由的招數推得完，答案就只有一個（測試還是會數）。
 */
export function dig(level: number, rng: Rng, minClues = 0): number[] | null {
  const puzzle = randomSolution((digits) => rng.shuffle(digits));
  const kinds = kindsUpTo(level);
  let clues = 81;
  for (const cell of rng.shuffle(Array.from({ length: 41 }, (_, i) => i))) {
    if (clues <= minClues) break;
    const mirror = 80 - cell;
    const [a, b] = [puzzle[cell], puzzle[mirror]];
    puzzle[cell] = puzzle[mirror] = 0;
    if (deduce(puzzle, kinds).solved) clues -= cell === mirror ? 1 : 2;
    else [puzzle[cell], puzzle[mirror]] = [a, b];
  }
  return gradeLevel(puzzle) === level ? puzzle : null;
}
