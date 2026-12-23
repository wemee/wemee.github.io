// 頁面上講的每一句「穩」「會散」「差多少」，都在這裡用模擬守著。
import { describe, expect, it, vi } from 'vitest';
import { createRng } from '@/lib/kit/rng';
import { demoTape } from './demo';
import { DT, HAIR, HAND_MASS, Night, SPLIT, STEPS, emptyTape, type Hand } from './Night';
import { NBodyCore } from './NBodyCore';
import { digits, likeness, tenfold } from './scale';
import { spectrum } from './spectrum';
import { TARGETS, targetById } from './targets';

// 模擬要跑幾百萬步，機器忙的時候會超過預設的五秒
vi.setConfig({ testTimeout: 120_000 });

const eight = targetById('eight');
const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

/** 真人的手：從外面進來，停在軌道旁邊晃一晃，然後離開 */
function gestures(count: number, hold: number): (Hand | undefined)[][] {
  const rng = createRng(9);
  return Array.from({ length: count }, () => {
    const x = rng.range(-0.9, 0.9);
    const y = rng.range(-0.4, 0.4);
    const phase = rng.range(0, 6);
    const wide = rng.range(0.15, 0.5);
    const fast = rng.range(1, 4);
    const from = Math.sign(x || 1) * 1.8;
    return Array.from({ length: Math.round((hold + 0.6) * 60) }, (_, k) => {
      const s = k / 60;
      const e = Math.min(1, s / 0.6);
      const ease = e * e * (3 - 2 * e);
      return {
        x: from + (x - from) * ease + wide * Math.sin(fast * s + phase) * e,
        y: y * 3 - y * 2 * ease + wide * Math.cos(fast * 1.3 * s) * e,
        mass: HAND_MASS * Math.min(1, s / 0.3),
      };
    });
  });
}

/** 跑到第 seconds 秒（從畫面打開那一刻算） */
function play(night: Night, seconds: number, hands: (Hand | undefined)[] = []): Night {
  for (let k = 0; k < seconds * 60; k++) night.advance(hands[k]);
  return night;
}

describe('積分器', () => {
  it('8 字空轉兩百圈，還是同一個 8', () => {
    const core = new NBodyCore(eight.bodies(), eight.softening);
    const lap = 6.33;
    let wide = 0;
    let tall = 0;
    let worst = 0;
    const steps = Math.round((lap * 200) / DT);
    for (let k = 0; k < steps; k++) {
      core.step(DT);
      if (k % 200) continue;
      worst = Math.max(worst, core.drift());
      // 只看最後五圈的形狀
      if (k < steps - (lap * 5) / DT) continue;
      for (let i = 0; i < 3; i++) {
        wide = Math.max(wide, Math.abs(core.px[i]));
        tall = Math.max(tall, Math.abs(core.py[i]));
      }
    }
    expect(wide).toBeGreaterThan(1.05);
    expect(wide).toBeLessThan(1.11);
    expect(tall).toBeGreaterThan(0.32);
    expect(tall).toBeLessThan(0.38);
    expect(worst).toBeLessThan(1e-6);
  });

  it('步長減半，誤差變四分之一（二階）', () => {
    const error = (dt: number) => {
      const core = new NBodyCore(targetById('moon').bodies(), 0.01);
      let worst = 0;
      for (let t = 0; t < 4; t += dt) {
        core.step(dt);
        worst = Math.max(worst, core.drift());
      }
      return worst;
    };
    expect(error(4e-3) / error(2e-3)).toBeCloseTo(4, 0);
  });

  it('沒有手的時候角動量守恆', () => {
    const core = new NBodyCore(targetById('sand').bodies(), 0.03);
    const before = core.angularMomentum();
    for (let k = 0; k < 20_000; k++) core.step(DT);
    expect(core.angularMomentum()).toBeCloseTo(before, 10);
  });

  it('手拿開以後，總能量的誤差多半在十萬分之一以內', () => {
    const drifts = gestures(60, 2).map((hands) => play(new Night(eight, 1), 12, hands).universes[0].drift());
    expect(drifts.filter((d) => d < 1e-5).length / drifts.length).toBeGreaterThan(0.6);
  });
});

describe('兩個宇宙', () => {
  it('沒人碰的 8 字，兩分鐘都疊得好好的', () => {
    expect(play(new Night(eight, 2), 120).splitTick).toBe(-1);
  });

  it('真人隨手一攪，大多會在十五秒內裂開', () => {
    for (const hold of [1.5, 4]) {
      const splits = gestures(40, hold).map((hands) => play(new Night(eight, 2), 16, hands).splitTick);
      const seen = splits.filter((t) => t >= 0).map((t) => (t - eight.preroll) / 60);
      expect(seen.length / splits.length).toBeGreaterThan(0.75);
      expect(median(seen)).toBeGreaterThan(3);
      expect(median(seen)).toBeLessThan(10);
    }
  });

  it('同一段手勢重播，每一個位元都一樣', () => {
    const hands = gestures(1, 3)[0];
    const live = play(new Night(eight, 2), 14, hands);
    const again = new Night(eight, 2, live.tape);
    while (again.tick < live.tick) again.advance();
    expect(again.history.every((v, k) => Object.is(v, live.history[k]))).toBe(true);
    expect(again.spreads).toEqual(live.spreads);
  });

  it('一百個宇宙的頭尾，就是剛剛那兩個', () => {
    const tape = demoTape(eight.preroll);
    const pair = play(new Night(eight, 2, tape), 9);
    const crowd = play(new Night(eight, 100, tape), 9);
    expect(crowd.universes[0].bodies()).toEqual(pair.universes[0].bodies());
    expect(crowd.universes[99].bodies()).toEqual(pair.universes[1].bodies());
    expect(crowd.universes[1].bodies()).not.toEqual(crowd.universes[0].bodies());
  });

  it('示範：先裂開再甩掉，兩邊甩掉的不是同一顆，一百個宇宙三種結局都有', () => {
    const tape = demoTape(eight.preroll);
    const pair = play(new Night(eight, 2, tape), 16);
    const split = (pair.splitTick - eight.preroll) / 60;
    expect(split).toBeGreaterThan(4);
    expect(split).toBeLessThan(8);
    expect(pair.loseTick).toBeGreaterThan(pair.splitTick + 60);
    expect(pair.fates[0]).toBeGreaterThanOrEqual(0);
    expect(pair.fates[1]).toBeGreaterThanOrEqual(0);
    expect(pair.fates[0]).not.toBe(pair.fates[1]);
    expect(pair.universes[0].drift()).toBeLessThan(1e-4);

    const crowd = play(new Night(eight, 100, tape), 14);
    for (const who of [0, 1, 2]) expect(crowd.fates.filter((f) => f === who).length).toBeGreaterThan(10);
  });

  it('說被甩掉的，真的沒有回來', () => {
    let lost = 0;
    for (const hands of gestures(40, 1.5)) {
      const night = play(new Night(eight, 1), 20, hands);
      const who = night.fates[0];
      if (who < 0) continue;
      lost++;
      const { px, py } = night.universes[0];
      const nearest = () => Math.min(...[0, 1, 2].filter((i) => i !== who).map((i) => Math.hypot(px[who] - px[i], py[who] - py[i])));
      const before = nearest();
      play(night, 40);
      expect(nearest()).toBeGreaterThan(before);
    }
    expect(lost).toBeGreaterThan(5);
  });

  it('跟著伴一起飛走的，不算被甩掉', () => {
    // 1、2 互繞著往左，0 往右飛走：只有 0 是被甩掉的
    const core = new NBodyCore([
      { mass: 1, x: 6, y: 0, vx: 2, vy: 0 },
      { mass: 1, x: -3, y: 0.5, vx: -1.7, vy: 0 },
      { mass: 1, x: -3, y: -0.5, vx: -0.3, vy: 0 },
    ]);
    expect([0, 1, 2].map((i) => core.escaped(i))).toEqual([true, false, false]);
  });

  it('丟進去的星星，每個宇宙收到同一顆，最多八顆', () => {
    const night = new Night(eight, 2);
    for (let k = 0; k < 8; k++) night.throwStar({ mass: 0.2, x: 2 + k * 0.3, y: 1, vx: 0, vy: 0 });
    expect(night.count).toBe(8);
    expect(night.universes.map((u) => u.px[7])).toEqual([night.universes[0].px[7], night.universes[0].px[7]]);
    expect(night.tape.throws).toHaveLength(5);
  });
});

describe('清單上說的話', () => {
  const alone = (id: string, seconds: number) => play(new Night(targetById(id), 2), seconds);

  it('雙星、月亮、兩對雙星：放兩分鐘都不散也不裂', () => {
    for (const id of ['binary', 'moon', 'pairs']) {
      const night = alone(id, 120);
      expect(night.splitTick, id).toBe(-1);
      expect(night.loseTick, id).toBe(-1);
      expect(night.universes[0].drift(), id).toBeLessThan(1e-4);
    }
  });

  it('月亮一直貼著行星', () => {
    const { universes } = alone('moon', 120);
    const { px, py } = universes[0];
    expect(Math.hypot(px[2] - px[1], py[2] - py[1])).toBeLessThan(0.4);
  });

  it('正三角不用碰，十秒內自己裂開，然後散掉', () => {
    const night = alone('triangle', 25);
    expect(night.splitTick / 60).toBeLessThan(10);
    expect(night.loseTick).toBeGreaterThan(0);
  });

  it('三四五最後會甩掉一顆', () => {
    const night = alone('pythagoras', 40);
    expect(night.loseTick).toBeGreaterThan(0);
  });

  it('一把沙亂得最快', () => {
    const since = (id: string) => (alone(id, 30).splitTick - targetById(id).preroll) / 60;
    const sand = since('sand');
    expect(sand).toBeGreaterThan(0);
    for (const id of ['triangle', 'pythagoras']) expect(sand, id).toBeLessThan(since(id));
  });

  it('開場的星星都在取景框附近，編號不重複', () => {
    expect(new Set(TARGETS.map((t) => t.id)).size).toBe(TARGETS.length);
    for (const t of TARGETS) {
      const { px, py } = new Night(t, 1).universes[0];
      expect(Math.max(...px.map(Math.abs)), t.id).toBeLessThan(t.view[0] * 1.35);
      expect(Math.max(...py.map(Math.abs)), t.id).toBeLessThan(t.view[1] * 1.35);
    }
  });
});

describe('讀數與顏色', () => {
  it('8 字放大到 170 公尺寬，開場的差距是 0.08 公釐', () => {
    const { px } = new Night(eight, 1).universes[0];
    expect(px.length).toBe(3);
    const millimetres = HAIR * (170 / 2.16) * 1000;
    expect(millimetres).toBeCloseTo(0.08, 2);
    expect(likeness(HAIR)).toBe('一根頭髮');
    expect(likeness(SPLIT)).toBe('一台小巴');
  });

  it('「已經放大好幾萬倍」', () => {
    expect(SPLIT / HAIR).toBeCloseTo(50_000);
  });

  it('零和數字分開', () => {
    expect(digits(0.000034)).toEqual(['0.000 0', '34']);
    expect(digits(11.109404)).toEqual(['', '11.109 404']);
    expect(digits(0)).toEqual(['0.000 000', '']);
  });

  it('幾秒放大十倍', () => {
    const spreads = Array.from({ length: 301 }, (_, k) => 1e-6 * 10 ** (k / 60));
    expect(tenfold(spreads, 0, 300)).toBeCloseTo(1);
    expect(tenfold(spreads, 0, -1)).toBeNull();
  });

  it('疊在一起是白的：各色加起來，紅綠藍一樣多', () => {
    for (const copies of [2, 100]) {
      const [r, g, b] = [0, 1, 2].map((c) => spectrum(copies).reduce((sum, rgb) => sum + rgb[c], 0));
      expect(g / r).toBeCloseTo(1, 0);
      expect(b / r).toBeCloseTo(1, 0);
    }
  });

  it('一格的步數和步長配得起來：8 字一圈三秒多', () => {
    expect(6.326 / (DT * STEPS * 60)).toBeGreaterThan(3);
    expect(6.326 / (DT * STEPS * 60)).toBeLessThan(3.5);
    expect(emptyTape()).toEqual({ hands: [], throws: [] });
  });
});
