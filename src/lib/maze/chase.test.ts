import { describe, expect, it } from 'vitest';
import { createRng } from '@/lib/kit/rng';
import { BURROWS, Chase, exits, tempoFor } from './chase';
import { digAll } from './diggers';
import { E, N, S, W, emptyMaze, neighbor, open, pour, route } from './maze';

// 平衡（模擬的人跑幾千局）在 chase.sim.test.ts

/** 直的一條路，第 4 格往下岔出一條三格的死路 */
function fork() {
  const m = emptyMaze(8, 4);
  for (let x = 0; x < 7; x++) open(m, x, E);
  for (let y = 0; y < 3; y++) open(m, y * 8 + 4, S);
  return m;
}
/** 一條直路，每隔兩格就有一個岔路 */
function ladder() {
  const m = emptyMaze(12, 2);
  for (let x = 0; x < 11; x++) open(m, x, E);
  for (let x = 2; x < 11; x += 2) open(m, x, S);
  return m;
}
const slow = { run: 10, water: 0.1, delay: 100 };
const run = (c: Chase, seconds: number) => {
  for (let i = 0; i < seconds * 60; i++) c.step(1 / 60);
};

describe('操作', () => {
  it('按了會動的方向才開始，水也才開始倒數', () => {
    const c = new Chase(fork(), 0, 7, slow);
    run(c, 1);
    expect(c.time).toBe(0);
    c.steer(S);
    expect(c.state).toBe('ready');
    c.steer(E);
    expect(c.state).toBe('running');
  });
  it('自己沿著路跑，到岔路停下來等', () => {
    const c = new Chase(fork(), 0, 7, slow);
    c.steer(E);
    run(c, 2);
    expect([c.at, c.stopped, c.state]).toEqual([4, true, 'running']);
    c.steer(E);
    run(c, 1);
    expect(c.state).toBe('escaped');
    expect(c.steps).toBe(7);
  });
  it('可以先按好下一個岔路要走的方向', () => {
    const c = new Chase(fork(), 0, 7, slow);
    c.steer(E);
    run(c, 0.1);
    c.steer(S);
    expect(c.planned).toBe(4);
    run(c, 2);
    expect(c.at).toBe(28);
    // 死路底按任何方向都會回頭
    c.steer(W);
    run(c, 0.35);
    expect(c.at).toBe(4);
  });
  it('掉頭馬上生效', () => {
    const c = new Chase(fork(), 0, 7, slow);
    c.steer(E);
    run(c, 0.25);
    const before = c.distance;
    c.steer(W);
    run(c, 0.1);
    expect(c.distance).toBeLessThan(before);
  });
  it('按一下只決定一個岔路：按 0.07～0.28 秒都停在下一個岔路等', () => {
    for (const hold of [0.07, 0.11, 0.15, 0.2, 0.28]) {
      const c = new Chase(ladder(), 0, 11, slow);
      for (const stop of [2, 4, 6]) {
        c.press(E);
        run(c, hold);
        c.release(E);
        run(c, 0.6);
        expect([c.at, c.stopped], `按 ${hold} 秒`).toEqual([stop, true]);
      }
    }
  });
  it('明顯按住不放，就一路往那邊跑；放開就停在下一個岔路', () => {
    const c = new Chase(ladder(), 0, 11, slow);
    c.press(E);
    run(c, 0.7);
    c.release(E);
    run(c, 1);
    expect([c.at, c.stopped]).toEqual([8, true]);
    c.press(E);
    run(c, 1);
    expect(c.state).toBe('escaped');
  });
  it('按住不放不會自己掉頭', () => {
    // 往下走一段再繞上來，岔路口的「下」就是來的那條
    const m = emptyMaze(4, 3);
    for (const [c, d] of [[0, S], [4, S], [8, E], [9, N], [5, N], [5, E]] as const) open(m, c, d);
    const c = new Chase(m, 0, 11, slow);
    c.press(S);
    run(c, 3);
    expect([c.at, c.stopped]).toEqual([5, true]);
  });
  it('直走的時候先按直走，留給下一個岔路用', () => {
    const c = new Chase(fork(), 0, 7, slow);
    c.steer(E);
    run(c, 0.15);
    c.steer(E);
    run(c, 1);
    expect(c.state).toBe('escaped');
  });
  it('牠自己轉過彎才晚按的那一下，不會算到下一個岔路頭上', () => {
    const m = emptyMaze(4, 5);
    for (const [c, d] of [[0, E], [1, S], [5, S], [9, S], [13, S], [9, E]] as const) open(m, c, d);
    const c = new Chase(m, 0, 19, slow);
    c.steer(E);
    run(c, 0.16);
    expect(c.heading).toBe(S);
    c.steer(S);
    run(c, 1);
    expect([c.at, c.stopped]).toEqual([9, true]);
  });
  it('先選好的方向到了岔路剛好是回頭路，就停下來，不會往回跑', () => {
    const m = emptyMaze(4, 4);
    for (const [c, d] of [[4, E], [5, E], [6, S], [10, S], [10, E]] as const) open(m, c, d);
    const c = new Chase(m, 4, 15, slow);
    c.steer(E);
    run(c, 0.05);
    c.steer(N);
    run(c, 1);
    expect([c.at, c.stopped]).toEqual([10, true]);
  });
  it('沿著彎路會自己轉彎', () => {
    const m = emptyMaze(3, 3);
    for (const [c, d] of [[0, E], [1, S], [4, E], [5, S]] as const) open(m, c, d);
    const c = new Chase(m, 0, 8, slow);
    c.steer(E);
    run(c, 1);
    expect(c.state).toBe('escaped');
  });
});

describe('水', () => {
  it('站著不動會被淹', () => {
    const c = new Chase(fork(), 0, 7, { run: 10, water: 5, delay: 1 });
    c.steer(E);
    run(c, 1.7);
    expect(c.state).toBe('running');
    run(c, 0.2);
    expect(c.state).toBe('drowned');
  });
  it('走進死路，水會先過岔路口把你封死', () => {
    const c = new Chase(fork(), 0, 7, { run: 10, water: 5, delay: 0.5 });
    c.steer(E);
    c.steer(S);
    run(c, 1.3); // 在死路底
    expect(c.at).toBe(28);
    expect(c.front).toBeGreaterThanOrEqual(4 - 0.2);
    c.steer(N);
    run(c, 2);
    expect(c.state).toBe('drowned');
  });
  it('水到出口的時間就是最短路', () => {
    const rng = createRng(5);
    for (const { id, size } of BURROWS) {
      const m = digAll(id, size, size, { rng }).maze;
      const goal = size * size - 1;
      const t = tempoFor(m, 0, goal, 5);
      const c = new Chase(m, 0, goal, t);
      c.time = t.delay + c.flow.dist[goal] / t.water;
      expect(c.front).toBeCloseTo(route(m, pour(m, 0), goal).length - 1);
    }
  });
});

it('開始那一格往哪走都行得通', () => {
  const m = digAll('dfs', 15, 15, { rng: createRng(1) }).maze;
  for (const d of exits(m, 0)) expect(neighbor(m, 0, d)).toBeGreaterThan(0);
});
