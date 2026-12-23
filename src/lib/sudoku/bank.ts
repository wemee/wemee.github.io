/**
 * 題目從哪裡來：離線算好的 400 題，加上不會改變難度的變形。
 * 變形只用換數字、翻面、對調整列整行，唯一解、需要的招數、180 度對稱都跟著保留，所以拿到就能玩，不必等。
 */
import { createRng, type Rng } from '@/lib/kit/rng';
import data from './bank.json';
import { DIGITS, parse } from './board';

export const BANK = data as string[][];

export interface Puzzle {
  id: string;
  level: number;
  givens: number[];
  /** 每日題才有，台灣日期 */
  date?: string;
}

/** 列（或行）的重排，頭尾鏡射一致，180 度對稱才不會壞掉 */
function mirroredOrder(rng: Rng): number[] {
  const top = rng.shuffle([0, 1, 2]);
  const bottom = top.map((i) => 8 - i).reverse();
  const middle = rng.chance(0.5) ? [3, 4, 5] : [5, 4, 3];
  return rng.chance(0.5) ? [...top, ...middle, ...bottom] : [...bottom, ...middle, ...top];
}

export function disguise(puzzle: readonly number[], rng: Rng): number[] {
  const names = [0, ...rng.shuffle(DIGITS)];
  const rows = mirroredOrder(rng);
  const cols = mirroredOrder(rng);
  const flip = rng.chance(0.5);
  return puzzle.map((_, cell) => {
    const r = rows[Math.floor(cell / 9)];
    const c = cols[cell % 9];
    return names[puzzle[flip ? c * 9 + r : r * 9 + c]];
  });
}

/** 報紙的老規矩：週一最簡單，越靠近週末越難，週日有整天可以耗 */
export const DAILY_LEVELS = [4, 1, 1, 2, 2, 3, 3];

const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();
export const dailyLevel = (date: string) => DAILY_LEVELS[weekday(date)];

export function daily(date: string): Puzzle {
  const rng = createRng(`sudoku:${date}`);
  const level = dailyLevel(date);
  return { id: `daily:${date}`, level, date, givens: disguise(parse(rng.pick(BANK[level - 1])), rng) };
}

export function order(level: number, seed = Math.floor(Math.random() * 2 ** 31)): Puzzle {
  const rng = createRng(`order:${level}:${seed}`);
  return { id: `order:${level}:${seed}`, level, givens: disguise(parse(rng.pick(BANK[level - 1])), rng) };
}

export const shiftDate = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400_000).toISOString().slice(0, 10);

/** 第幾號報紙，從上架那天算起 */
export const issueNumber = (date: string) =>
  Math.max(1, Math.round((Date.parse(date) - Date.parse('2026-12-24')) / 86400_000) + 1);
