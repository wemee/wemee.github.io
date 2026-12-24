/**
 * 重出數獨題庫 src/lib/sudoku/bank.json（種子固定，跑幾次結果都一樣）。
 *   npx esbuild scripts/sudoku-bank.ts --bundle --format=esm --platform=node --alias:@=./src --outfile=node_modules/.cache/sudoku-bank.mjs && node node_modules/.cache/sudoku-bank.mjs
 * 每級 100 題就夠：執行時會換數字、翻轉、對調，一題變得出四億種長相。
 */
import { writeFileSync } from 'node:fs';
import { createRng } from '@/lib/kit/rng';
import { stringify } from '@/lib/sudoku/board';
import { dig } from '@/lib/sudoku/generate';
import { deduce, levelOf } from '@/lib/sudoku/logic';

const PER_LEVEL = 100;
/** 第一級留多一點鉛字，才像一顆荷包蛋 */
const MIN_CLUES = [32, 28, 0, 0];
/** 該級的招數至少要用到幾次，免得名不副實 */
const MIN_USES = [0, 2, 2, 1];

const bank: string[][] = [];
for (let level = 1; level <= 4; level++) {
  const rng = createRng(`sudoku-bank:${level}`);
  const list: string[] = [];
  while (list.length < PER_LEVEL) {
    const puzzle = dig(level, rng, MIN_CLUES[level - 1]);
    if (!puzzle) continue;
    const uses = deduce(puzzle).steps.filter((s) => levelOf(s.kind) === level).length;
    if (uses >= MIN_USES[level - 1]) list.push(stringify(puzzle));
  }
  bank.push(list);
  console.log(`第 ${level} 級 ${list.length} 題，平均 ${(list.join('').replaceAll('0', '').length / list.length).toFixed(1)} 個提示數`);
}
writeFileSync('src/lib/sudoku/bank.json', `[\n${bank.map((l) => `[\n${l.map((p) => `"${p}"`).join(',\n')}\n]`).join(',\n')}\n]\n`);
