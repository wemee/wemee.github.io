import { describe, expect, it, vi } from 'vitest';
import { createRng, type Rng } from '@/lib/kit/rng';
import { BURROWS, Chase, exits, tempoFor } from './chase';
import { DIGGER_IDS, digAll } from './diggers';
import { E, N, S, W, emptyMaze, neighbor, open, opposite, pour, route, type Dir } from './maze';

// 要挖幾千座，機器忙的時候五秒不夠
vi.setConfig({ testTimeout: 60_000 });

/** 直的一條路，第 4 格往下岔出一條三格的死路 */
function fork() {
  const m = emptyMaze(8, 4);
  for (let x = 0; x < 7; x++) open(m, x, E);
  for (let y = 0; y < 3; y++) open(m, y * 8 + 4, S);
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

/**
 * 模擬的人：每到岔路想一下，有時候看錯；走進錯的路，走到底或走幾格才發現，再掉頭。
 * miss 是看錯的機率，pause 是平均想幾秒。
 */
function play(level: number, id: (typeof DIGGER_IDS)[number], size: number, rng: Rng, { miss, pause }: { miss: number; pause: number }): boolean {
  const m = digAll(id, size, size, { rng }).maze;
  const goal = size * size - 1;
  const c = new Chase(m, 0, goal, tempoFor(m, 0, goal, level));
  const home = pour(m, goal);
  let wait = pause;
  /** 走到第幾步會發現自己走錯；0 是沒走錯 */
  let notice = 0;
  c.steer(home.from[0] as Dir);
  for (let i = 0; i < 30 * 200 && c.state === 'running'; i++) {
    c.step(1 / 30);
    if (c.stopped) {
      if ((wait -= 1 / 30) > 0) continue;
      wait = rng.range(0, 2 * pause);
      const right = home.from[c.at] as Dir;
      const wrong = exits(m, c.at).filter((d) => d !== right);
      const d = wrong.length > 1 && rng.chance(miss) ? rng.pick(wrong) : right;
      notice = d === right ? 0 : c.steps + rng.int(2, 6);
      c.steer(d);
    } else if (notice && c.steps >= notice && c.heading) {
      notice = 0;
      c.steer(opposite(c.heading));
    }
  }
  return c.state === 'escaped';
}

describe('平衡（模擬的人各跑 120 次）', () => {
  const rate = (level: number, who: { miss: number; pause: number }) => {
    const rng = createRng(`balance ${level} ${who.miss}`);
    const { id, size } = BURROWS[level];
    let wins = 0;
    for (let i = 0; i < 120; i++) if (play(level, id, size, rng, who)) wins++;
    return wins / 120;
  };
  const beginner = { miss: 0.3, pause: 0.45 };
  const normal = { miss: 0.18, pause: 0.25 };
  const sharp = { miss: 0.05, pause: 0.12 };

  it('新手過得了第一關，普通人過得了最後一關，而且越後面越難', () => {
    const table = BURROWS.map((b, i) => ({ 關: i + 1, 挖法: b.id, 新手: rate(i, beginner), 普通: rate(i, normal), 熟手: rate(i, sharp) }));
    if (process.env.SHOW) console.table(table);
    // 失敗可以重跑同一個洞，所以新手第一次就過半已經夠寬
    expect(table[0].新手).toBeGreaterThan(0.45);
    for (const row of table) {
      expect(row.普通, `第 ${row.關} 關`).toBeGreaterThan(0.55);
      expect(row.熟手, `第 ${row.關} 關`).toBeGreaterThan(0.9);
    }
    // 越後面越難
    expect(table[0].普通).toBeGreaterThan(0.9);
    expect(table[9].普通).toBeLessThan(0.9);
    expect(table[8].新手 + table[9].新手).toBeLessThan((table[0].新手 + table[1].新手) / 2);
  });

  it('一路走對、每個岔路想 0.2 秒，十關都一定過得了', () => {
    BURROWS.forEach(({ id, size }, level) => {
      const rng = createRng(`perfect ${id}`);
      for (let i = 0; i < 40; i++) expect(play(level, id, size, rng, { miss: 0, pause: 0.2 }), id).toBe(true);
    });
  });

  it('難度和挖法無關：同一關換成別種挖法，普通人的勝率差不多', () => {
    const rates = DIGGER_IDS.map((id) => {
      const rng = createRng(`swap ${id}`);
      let wins = 0;
      for (let i = 0; i < 80; i++) if (play(5, id, 17, rng, normal)) wins++;
      return wins / 80;
    });
    if (process.env.SHOW) console.log(Object.fromEntries(DIGGER_IDS.map((id, i) => [id, rates[i]])));
    expect(Math.min(...rates)).toBeGreaterThan(0.45);
  });
});

it('開始那一格往哪走都行得通', () => {
  const m = digAll('dfs', 15, 15, { rng: createRng(1) }).maze;
  for (const d of exits(m, 0)) expect(neighbor(m, 0, d)).toBeGreaterThan(0);
});
