import { describe, expect, it, vi } from 'vitest';
import { createRng } from '@/lib/kit/rng';
import { DIGGER_IDS, digAll, startDig } from './diggers';
import { E, MAX_SIZE, N, S, W, close, dx, dy, isPerfect, measure, neighbor, open, opposite, pour, route, type Dir } from './maze';

// 要挖幾千座，機器忙的時候五秒不夠
vi.setConfig({ testTimeout: 60_000 });

describe('十種挖法都挖出完美迷宮（全部連通、沒有圈）', () => {
  for (const id of DIGGER_IDS) {
    it(id, () => {
      const rng = createRng(`perfect ${id}`);
      for (const [w, h] of [[5, 5], [10, 10], [25, 25], [7, 19], [31, 6], [1, 9], [2, 2]]) {
        for (let i = 0; i < 12; i++) {
          const dig = digAll(id, w, h, { rng });
          expect(isPerfect(dig.maze)).toBe(true);
          expect(dig.mark.every((m) => m === 0)).toBe(true);
        }
      }
      expect(isPerfect(digAll(id, MAX_SIZE, MAX_SIZE, { rng }).maze)).toBe(true);
    });
  }

  it('Growing Tree 不管怎麼調都是', () => {
    for (const newest of [0, 0.25, 0.75, 1]) expect(isPerfect(digAll('growing', 30, 30, { newest }).maze)).toBe(true);
  });

  it('同一個種子挖出同一張，分很多次挖也一樣', () => {
    for (const id of DIGGER_IDS) {
      const once = digAll(id, 20, 20, { rng: createRng(7) });
      const slow = startDig(id, 20, 20, { rng: createRng(7) });
      while (!slow.done) slow.advance(3);
      expect(slow.dig.maze.cells).toEqual(once.maze.cells);
      expect(slow.dig.steps).toBe(once.steps);
    }
  });

  it('isPerfect 真的抓得到壞的', () => {
    const loop = digAll('dfs', 12, 12, { rng: createRng(1) }).maze;
    const c = loop.cells.findIndex((v, i) => !(v & E) && neighbor(loop, i, E) >= 0);
    open(loop, c, E);
    expect(isPerfect(loop)).toBe(false);
    const cut = digAll('dfs', 12, 12, { rng: createRng(1) }).maze;
    const d = cut.cells.findIndex((v) => (v & S) > 0);
    close(cut, d, S);
    expect(isPerfect(cut)).toBe(false);
  });
});

describe('倒水', () => {
  const m = digAll('wilson', 18, 14, { rng: createRng(3) }).maze;

  it('每格的步數都是上游加一，路線走得通', () => {
    const flow = pour(m, 40);
    for (let c = 0; c < m.cells.length; c++) {
      if (c === 40) continue;
      expect(m.cells[c] & flow.from[c]).toBeTruthy();
      expect(flow.dist[c]).toBe(flow.dist[neighbor(m, c, flow.from[c] as Dir)] + 1);
    }
    const path = route(m, flow, flow.far);
    expect(path[0]).toBe(40);
    expect(path).toHaveLength(flow.reach + 1);
    expect(flow.width.reduce((a, b) => a + b)).toBe(m.cells.length);
  });

  it('最長的路：和每一格都倒一次水的最大值相同', () => {
    let longest = 0;
    for (let c = 0; c < m.cells.length; c++) longest = Math.max(longest, pour(m, c).reach);
    expect(measure(m).longest).toBe(longest);
  });
});

it('方向', () => {
  expect([N, E, S, W].map(opposite)).toEqual([S, W, N, E]);
  for (const d of [N, E, S, W] as const) expect([dx(d) + dx(opposite(d)), dy(d) + dy(opposite(d))]).toEqual([0, 0]);
});
