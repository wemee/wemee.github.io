import { describe, expect, it } from 'vitest';
import { createRng, type Rng } from '@/lib/kit/rng';
import { BURROWS, Chase, exits, tempoFor } from './chase';
import { DIGGER_IDS, digAll } from './diggers';
import { dx, dy, opposite, pour, type Dir } from './maze';
import { createSwipe } from './swipe';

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
