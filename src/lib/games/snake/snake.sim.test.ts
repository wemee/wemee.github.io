// 幾百局的模擬，平常不跑：npm run test:sim
import { readFileSync } from 'node:fs';
import { describe, expect, test, vi } from 'vitest';
import { createRng } from '@/lib/kit/rng';
import { Board, neighbor, xOf, yOf, type Dir } from './board';
import { Net } from './eyes';
import { Pilot, randomLoop } from './pilot';
import { rescues } from './testkit';

vi.setConfig({ testTimeout: 180_000 });

const DIRS: Dir[] = [0, 1, 2, 3];

/** 一條養到 length 節的蛇，再讓一個只看眼前、有點貪吃的人亂走一陣 */
function messy(seed: string, length: number): Board | null {
  const rng = createRng(seed);
  const board = new Board(rng, randomLoop(rng).slice(0, length).reverse());
  const far = (d: Dir) => {
    const n = neighbor(board.head, d);
    return Math.abs(xOf(n) - xOf(board.food)) + Math.abs(yOf(n) - yOf(board.food));
  };
  for (let left = rng.int(5, 40); left > 0; left--) {
    const ok = DIRS.filter((d) => board.resolve(d) === d && !board.deadly(d)).sort((a, b) => far(a) - far(b));
    if (!ok.length) break;
    board.step(rng.chance(0.7) ? ok[0] : rng.pick(ok));
    if (board.full) return null;
  }
  return DIRS.every((d) => board.deadly(board.resolve(d))) ? null : board;
}

describe('電腦', () => {
  test('從三節養起，200 局全部填滿', () => {
    let steps = 0;
    for (let seed = 0; seed < 200; seed++) {
      const rng = createRng(seed);
      const board = new Board(rng);
      const pilot = new Pilot(rng);
      while (!board.full && !board.dead && board.at < 6000) board.step(pilot.next(board));
      expect(board.full).toBe(true);
      steps += board.at;
    }
    // 只沿著迴路走平均要兩千多步；抄近路要真的有用
    expect(steps / 200).toBeLessThan(1300);
  });

  test('從人手上接過來：說救得回來的，96% 以上真的填滿，而且一局都不會死', () => {
    let hopeful = 0;
    let full = 0;
    for (const length of [40, 60, 74, 80, 88]) {
      for (let i = 0; i < 30; i++) {
        const board = messy(`${length}-${i}`, length);
        const pilot = new Pilot(createRng(i));
        const kind = board && pilot.plan(board)?.kind;
        if (!board || !kind) continue;
        hopeful++;
        for (let s = 0; s < 8000 && !board.full && !board.dead; s++) board.step(pilot.next(board));
        // 死巷裡吃到水果會多一節，那種可能算不準；其他兩種是保證
        if (kind !== 'squeeze') expect(board.dead).toBe(false);
        if (board.full) full++;
      }
    }
    expect(hopeful).toBeGreaterThan(50);
    expect(full / hopeful).toBeGreaterThan(0.96);
  });

  test('死了幾百次，倒回去的地方每次都有路，還給電腦就不會再死', () => {
    for (const mode of ['floor', 'classic'] as const) {
      const { deaths, hopeless, computerDeaths } = rescues(mode, mode === 'floor' ? 120 : 50);
      expect(deaths).toBeGreaterThan(200);
      expect(hopeless).toBe(0);
      expect(computerDeaths).toBe(0);
    }
  });

  test('它說沒救的，窮舉也找不到活路', () => {
    let checked = 0;
    for (const length of [60, 74, 80, 88]) {
      for (let i = 0; i < 45; i++) {
        const board = messy(`h${length}-${i}`, length);
        if (!board || new Pilot(createRng(i)).plan(board)) continue;
        let budget = 200_000;
        const index = new Map(board.body().map((c, k) => [c, k]));
        const seen = new Set<number>();
        const escape = (c: number, steps: number, ate: number): boolean =>
          budget-- > 0 && DIRS.some((d) => {
            const n = neighbor(c, d);
            if (n < 0 || seen.has(n)) return false;
            const k = index.get(n);
            if (k !== undefined) return k > 0 && steps + 1 >= board.length - k + ate;
            seen.add(n);
            const out = escape(n, steps + 1, ate + (n === board.food ? 1 : 0));
            seen.delete(n);
            return out;
          });
        expect(escape(board.head, 0, 0)).toBe(false);
        // 死巷太大、窮舉不完的不算數
        if (budget > 0) checked++;
      }
    }
    expect(checked).toBeGreaterThan(8);
  });
});

test('訓練出來的模型在這套規則上的程度沒變：養到二十幾節', () => {
  const weights = JSON.parse(readFileSync('public/models/snake/snake_lidar_weights.json', 'utf8'));
  let total = 0;
  for (let seed = 0; seed < 24; seed++) {
    const net = new Net();
    Object.assign(net.ai, { weights, loaded: true });
    net.reset();
    const board = new Board(createRng(seed));
    while (!board.dead && !board.full && board.at < 4000) board.step(net.decide(board));
    total += board.length;
  }
  expect(total / 24).toBeGreaterThan(21);
  expect(total / 24).toBeLessThan(34);
});
