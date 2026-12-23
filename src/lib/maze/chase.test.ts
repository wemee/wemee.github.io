import { describe, expect, it, vi } from 'vitest';
import { createRng, type Rng } from '@/lib/kit/rng';
import { BURROWS, Chase, exits, tempoFor } from './chase';
import { DIGGER_IDS, digAll } from './diggers';
import { E, N, S, W, dx, dy, emptyMaze, neighbor, open, opposite, pour, route, type Dir } from './maze';
import { createSwipe } from './swipe';

// 要挖幾千座，機器忙的時候五秒不夠
vi.setConfig({ testTimeout: 60_000 });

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

/** 手怎麼動：按鍵按住幾秒，或是在螢幕上滑幾 px（滑一下 0.12 秒，歪一點、帶弧度） */
type Hand = { hold: number } | { swipe: number };

/**
 * 模擬的人：每到岔路想一下，有時候看錯；走進錯的路，走到底或走幾格才發現，再掉頭。
 * miss 是看錯的機率，pause 是平均想幾秒。手還沒放開之前不能做下一個動作。
 */
function play(level: number, id: (typeof DIGGER_IDS)[number], size: number, rng: Rng, { miss, pause }: { miss: number; pause: number }, hand: Hand = { hold: 0.15 }): Chase {
  const m = digAll(id, size, size, { rng }).maze;
  const goal = size * size - 1;
  const c = new Chase(m, 0, goal, tempoFor(m, 0, goal, level));
  const home = pour(m, goal);
  const swipe = createSwipe((d) => c.steer(d));
  let wait = pause;
  /** 走到第幾步會發現自己走錯；0 是沒走錯 */
  let notice = 0;
  let down: { d: Dir; age: number; tilt: number } | null = null;
  const act = (d: Dir) => {
    if (down && 'hold' in hand) c.release(down.d);
    down = { d, age: 0, tilt: rng.range(-0.35, 0.35) };
    if ('hold' in hand) c.press(d);
    else swipe.start(0, 0);
  };
  const moveHand = (dt: number) => {
    if (!down) return;
    down.age += dt;
    if ('hold' in hand) {
      if (down.age >= hand.hold) (c.release(down.d), (down = null));
      return;
    }
    const t = Math.min(down.age / 0.12, 1);
    const go = hand.swipe * t, off = go * down.tilt * (1 + t * 0.6);
    swipe.move(dx(down.d) * go - dy(down.d) * off, dy(down.d) * go + dx(down.d) * off);
    if (t === 1) down = null;
  };
  act(home.from[0] as Dir);
  for (let i = 0; i < 60 * 200 && (c.state === 'running' || c.state === 'ready'); i++) {
    c.step(1 / 60);
    moveHand(1 / 60);
    if (c.stopped && c.state === 'running') {
      if ((wait -= 1 / 60) > 0 || (down && 'swipe' in hand)) continue;
      wait = rng.range(0, 2 * pause);
      const right = home.from[c.at] as Dir;
      const wrong = exits(m, c.at).filter((d) => d !== right);
      const d = wrong.length > 1 && rng.chance(miss) ? rng.pick(wrong) : right;
      notice = d === right ? 0 : c.steps + rng.int(2, 6);
      act(d);
    } else if (notice && c.steps >= notice && c.heading) {
      notice = 0;
      act(opposite(c.heading));
    }
  }
  return c;
}

describe('平衡（模擬的人各跑 120 次）', () => {
  const rate = (level: number, who: { miss: number; pause: number }) => {
    const rng = createRng(`balance ${level} ${who.miss}`);
    const { id, size } = BURROWS[level];
    let wins = 0;
    for (let i = 0; i < 120; i++) if (play(level, id, size, rng, who).state === 'escaped') wins++;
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

  it('方向都選對、每個岔路想 0.25 秒，不管怎麼按怎麼滑，十關都一步不多地逃出來', () => {
    const hands: Hand[] = [{ hold: 0.07 }, { hold: 0.15 }, { hold: 0.25 }, { swipe: 24 }, { swipe: 60 }, { swipe: 80 }, { swipe: 120 }];
    for (const hand of hands) BURROWS.forEach(({ id, size }, level) => {
      const rng = createRng(`perfect ${id}`);
      for (let i = 0; i < 12; i++) {
        const c = play(level, id, size, rng, { miss: 0, pause: 0.25 }, hand);
        const who = `第 ${level + 1} 關，${JSON.stringify(hand)}`;
        expect(c.state, who).toBe('escaped');
        expect(c.steps, who).toBe(c.flow.dist[c.goal]);
      }
    });
  });

  it('難度和挖法無關：同一關換成別種挖法，普通人的勝率差不多', () => {
    const rates = DIGGER_IDS.map((id) => {
      const rng = createRng(`swap ${id}`);
      let wins = 0;
      for (let i = 0; i < 80; i++) if (play(5, id, 17, rng, normal).state === 'escaped') wins++;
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
