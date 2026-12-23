// 頁面上講的每一句「穩」「會散」「差多少」，都在這裡用模擬守著。
import { describe, expect, it, vi } from 'vitest';
import { createRng } from '@/lib/kit/rng';
import { demoTape } from './demo';
import { DIFFERENT, crowdEnding, detour, pairEnding, parting, tally } from './ending';
import { NAMES, Strays, toScreen, type Box } from './ink';
import { Lookout, type Sky } from './Lookout';
import { DT, HAIR, HAND_MASS, Night, SPLIT, STEPS, emptyTape, foresee, type Hand } from './Night';
import { NBodyCore } from './NBodyCore';
import { digits, likeness, tenfold } from './scale';
import { spectrum } from './spectrum';
import { TARGETS, targetById } from './targets';

// 模擬要跑幾百萬步，機器忙的時候會超過預設的五秒
vi.setConfig({ testTimeout: 240_000 });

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

/**
 * 驗收時真的把天空戳空過的那幾種：直戳、停在中間、跟著軌道掃過去、來回亂晃、賴著不走。
 * 重量照頁面的規則漸入漸出。
 */
function pokes(each: number, seed = 1): (Hand | undefined)[][] {
  const rng = createRng(seed);
  const kinds: (() => [number, number, number][])[] = [
    () => {
      const [x, side] = [rng.range(-0.9, 0.9), rng.chance(0.5) ? 0.95 : -0.95];
      const down = rng.range(0.2, 0.6);
      return [[0, x, side], [down, x, rng.range(-0.3, 0.3)], [down + 0.5, x, side]];
    },
    () => {
      const [x, y, stay] = [rng.range(-0.8, 0.8), rng.range(-0.3, 0.3), rng.range(1, 2.6)];
      return [[0, 1.8, rng.range(-0.8, 0.8)], [0.6, x, y], [0.6 + stay, x + 0.02, y], [0.9 + stay, 1.2, -1.1]];
    },
    () => {
      const time = rng.range(1.5, 3);
      return Array.from({ length: 9 }, (_, k) => [(k / 8) * time, 1.4 - k * 0.35, 0.35 * Math.sin(k * 0.8) + rng.range(-0.1, 0.1)]);
    },
    () => {
      const time = rng.range(2, 9);
      const steps = Math.round(time * 3);
      return Array.from({ length: steps + 1 }, (_, k) => [(k / steps) * time, k ? rng.range(-0.7, 0.7) : 1.6, rng.range(-0.35, 0.35)]);
    },
  ];
  return kinds.flatMap((kind) =>
    Array.from({ length: each }, () => {
      const path = kind();
      const last = path[path.length - 1][0];
      let mass = 0;
      return Array.from({ length: Math.round((last + 0.5) * 60) }, (_, k) => {
        const t = k / 60;
        mass += ((t < last ? HAND_MASS : 0) - mass) * (1 - Math.exp(-(t < last ? 9 : 16) / 60));
        const i = Math.max(1, path.findIndex((p) => p[0] > t));
        const [[t0, x0, y0], [t1, x1, y1]] = t < last ? [path[i - 1], path[i]] : [path[path.length - 2], path[path.length - 1]];
        const f = Math.min(1, (t - t0) / (t1 - t0));
        return mass < 0.004 ? undefined : { x: x0 + (x1 - x0) * f, y: y0 + (y1 - y0) * f, mass };
      });
    }),
  );
}

/** 把手勢錄成 tape，跟頁面上伸過手一樣 */
function record(hands: (Hand | undefined)[]) {
  return play(new Night(eight, 2), hands.length / 60, hands).tape;
}

const SKIES: Record<string, Sky> = {
  桌機: { w: 1280, top: 52, bottom: 670, upright: false, low: false },
  手機: { w: 390, top: 172, bottom: 670, upright: true, low: false },
  橫拿: { w: 844, top: 52, bottom: 334, upright: false, low: true },
};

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

describe('隨便亂戳', () => {
  /** 第 u 個宇宙有幾顆星真的看得到（沒被山擋住、沒出畫面） */
  const inSight = ({ camera, sky }: Lookout, night: Night, u: number, head: number) =>
    Array.from({ length: night.count }, (_, i) => toScreen(camera, night.at(u, i, head))).filter(
      ([x, y]) => x > 4 && x < sky.w - 4 && y > sky.top && y < sky.bottom - 40,
    ).length;

  it('裂開以後，畫面裡一直有兩個宇宙的星星：收工前、收工後的重播都是', () => {
    let shows = 0;
    for (const [n, hands] of pokes(9).entries()) {
      const night = new Night(eight, 2);
      const eyes = Object.entries(SKIES).map(([name, sky]) => {
        const lookout = new Lookout();
        lookout.sky = sky;
        lookout.home(eight);
        return { name: `第 ${n} 種手勢，${name}`, lookout, done: false };
      });
      const check = (name: string, lookout: Lookout, head: number) => {
        for (const u of [0, 1]) if (!inSight(lookout, night, u, head)) expect.fail(`${name}：第 ${head.toFixed(0)} 格看不到宇宙 ${u}`);
      };
      for (let k = 0; k < 60 * 45 && !night.dull && eyes.some((e) => !e.done); k++) {
        night.advance(hands[k]);
        for (const eye of eyes) {
          if (eye.done) continue;
          eye.lookout.follow(1 / 60, night, night.tick, { held: !!hands[k] });
          check(eye.name, eye.lookout, night.tick);
          if (!eye.lookout.curtain(night)) continue;
          eye.done = true;
          shows++;
          const from = night.splitTick - 150;
          eye.lookout.follow(Infinity, night, from);
          for (let head = from; head < night.tick; head += 1.2) {
            eye.lookout.follow(1 / 60, night, head);
            check(`${eye.name}（重播）`, eye.lookout, head);
          }
        }
      }
      // 不是有戲看完收工，就是早早判定沒戲
      if (!night.dull) expect(eyes.every((e) => e.done) || night.splitTick < 0, `第 ${n} 種`).toBe(true);
    }
    expect(shows).toBeGreaterThan(75);
  });

  it('一百個宇宙，隨時看得到一半以上，鏡頭也不會突然跳走', () => {
    // 前四種是大家都甩掉同一顆、往同一邊飛的，以前會整批飛出畫面
    const wild = pokes(24, 8);
    const picked = [1, 5, 9, 71].map((n) => wild[n]).concat(pokes(1, 21));
    let shows = 0;
    for (const [n, hands] of picked.entries()) {
      // 四十個代表就看得出比例，算起來快一倍多
      const crowd = new Night(eight, 40, record(hands));
      const eyes = Object.entries(SKIES).map(([name, sky]) => {
        const lookout = new Lookout();
        // 譜線把手機的地面墊高
        lookout.sky = sky.upright ? { ...sky, bottom: sky.bottom - 70 } : sky;
        lookout.home(eight);
        return { name: `第 ${n} 種手勢，${name}`, lookout, done: false };
      });
      const check = (name: string, lookout: Lookout, head: number) => {
        let seen = 0;
        for (let u = 0; u < crowd.copies; u++) if (inSight(lookout, crowd, u, head)) seen++;
        if (seen < crowd.copies / 2) expect.fail(`${name}：第 ${head.toFixed(0)} 格只看得到 ${seen} 個`);
      };
      while (crowd.tick < eight.preroll + 60 * 45 && !crowd.dull && eyes.some((e) => !e.done)) {
        crowd.advance();
        for (const eye of eyes) {
          if (eye.done) continue;
          const { camera, sky } = eye.lookout;
          const spot = crowd.at(20, 0, crowd.tick);
          const [x, y] = toScreen(camera, spot);
          eye.lookout.follow(1 / 60, crowd, crowd.tick);
          const [nx, ny] = toScreen(camera, spot);
          const inside = x > 0 && x < sky.w && y > sky.top && y < sky.bottom;
          if (inside && Math.hypot(nx - x, ny - y) > sky.w / 4) expect.fail(`${eye.name}：第 ${crowd.tick} 格鏡頭跳走了`);
          check(eye.name, eye.lookout, crowd.tick);
          if (!eye.lookout.curtain(crowd)) continue;
          eye.done = true;
          shows++;
          const from = Math.max(crowd.splitTick - 150, crowd.oldest);
          eye.lookout.follow(Infinity, crowd, from);
          for (let head = from; head < crowd.tick; head += 1.2) {
            eye.lookout.follow(1 / 60, crowd, head);
            check(`${eye.name}（重播）`, eye.lookout, head);
          }
        }
      }
      if (!crowd.dull && crowd.splitTick >= 0) expect(eyes.every((e) => e.done), `第 ${n} 種`).toBe(true);
    }
    expect(shows).toBeGreaterThan(12);
  });

  it('沒戲的不到兩成；判了沒戲，那顆真的好幾秒都沒回來', () => {
    const all = pokes(20, 7);
    let spent = 0;
    for (const hands of all) {
      const night = new Night(eight, 2);
      for (let k = 0; k < 60 * 18 && night.splitTick < 0 && !night.spent; k++) night.advance(hands[k]);
      if (!night.spent) continue;
      spent++;
      const who = night.thrown(0);
      expect(who).toBeGreaterThanOrEqual(0);
      const { px, py } = night.universes[0];
      for (let k = 0; k < 60 * 5; k++) {
        night.advance();
        expect(Math.min(...[0, 1, 2].filter((i) => i !== who).map((i) => Math.hypot(px[i] - px[who], py[i] - py[who])))).toBeGreaterThan(1.5);
      }
    }
    expect(spent / all.length).toBeLessThan(0.2);
  });

  it('收工時說的話都是真的', () => {
    const said = new Set<string>();
    for (const hands of pokes(9, 3)) {
      const night = new Night(eight, 2);
      const lookout = new Lookout();
      lookout.sky = SKIES.桌機;
      lookout.home(eight);
      for (let k = 0; k < 60 * 45 && !lookout.curtain(night) && !(night.dull && night.tick - night.spentTick > 288); k++) {
        night.advance(hands[k]);
        lookout.follow(1 / 60, night, night.tick);
      }
      if (night.splitTick < 0) continue;
      const { main, sub } = pairEnding(night, lookout.parted(night));
      said.add(sub);
      const [a, b] = [0, 1].map((u) => night.thrown(u));
      // 說得出「兩條路」「兩種結局」的，畫面上真的看得到兩條分開的線
      const roads = detour(night) * lookout.camera.scale;
      if (main.includes('沒分成')) expect(roads).toBeLessThan(31);
      else if (!sub.includes('步調錯開')) expect(roads).toBeGreaterThan(29);
      const apart = (i: number) => Math.hypot(night.universes[0].px[i] - night.universes[1].px[i], night.universes[0].py[i] - night.universes[1].py[i]);
      if (sub.includes('不同的地方')) {
        expect(a).toBe(b);
        expect(parting(night, a)).toBeGreaterThanOrEqual(DIFFERENT);
        expect(apart(a)).toBeGreaterThan(1);
      }
      if (sub.includes('剩下那幾顆')) {
        expect(parting(night, a)).toBeLessThan(DIFFERENT);
        expect(Math.max(...[0, 1, 2].filter((i) => i !== a).map(apart))).toBeGreaterThan(SPLIT);
      }
      if (sub.includes('兩種結局')) expect(a).not.toBe(b);
      for (const [u, name] of ['橘', '藍'].entries()) {
        const who = night.thrown(u);
        if (who >= 0 && a !== b) expect(main).toContain(`${name}的${night.fates[u] >= 0 ? '甩掉' : '甩遠'}${NAMES[who]}`);
      }
      if (sub.includes('步調錯開')) {
        // 再跑十秒，兩邊都還是同一對在互繞，甩走的那顆也沒回來攪局
        const [i, j] = [0, 1, 2].filter((k) => k !== a);
        for (let k = 0; k < 600; k++) {
          night.advance();
          for (const { px, py } of night.universes) {
            const away = Math.min(...[i, j].map((n) => Math.hypot(px[n] - px[a], py[n] - py[a])));
            expect(Math.hypot(px[i] - px[j], py[i] - py[j])).toBeLessThan(away);
          }
        }
      }
    }
    expect(said.size).toBeGreaterThan(1);
  });

  it('太乾脆的手勢，先偷跑就知道一百個會一樣', () => {
    const dull = pokes(20, 7).map(record).find((tape) => foresee(eight, tape) === 'spent')!;
    const crowd = new Night(eight, 100, dull);
    while (!crowd.spent) crowd.advance();
    play(crowd, 5);
    expect(Math.max(...tally(crowd, crowd.tick))).toBe(100);
    expect(foresee(eight, demoTape(eight.preroll))).toBe('chaos');
    expect(foresee(eight, emptyTape())).toBe('calm');
  });
});

describe('一百條譜線', () => {
  it('丟過星星的，每一顆從頭就有自己那一排，而且永遠加得到一百', () => {
    const live = new Night(eight, 2);
    live.throwStar({ mass: 0.3, x: 1.4, y: 0.6, vx: -0.4, vy: 0.2 });
    play(live, 1.5);
    live.throwStar({ mass: 0.6, x: -1.3, y: -0.5, vx: 0.5, vy: 0 });
    const crowd = new Night(eight, 100, live.tape);
    expect(crowd.count).toBe(3);
    expect(crowd.cast).toBe(5);
    for (let s = 0; s < 14; s++) {
      play(crowd, 1);
      const counts = tally(crowd, crowd.tick);
      expect(counts).toHaveLength(5);
      expect(counts.reduce((a, b) => a + b)).toBe(100);
    }
    expect(crowdEnding(crowd, true).main).toBe('沒有哪一個算錯。');
  });

  it('示範的那一次：裂開前一百個同進同出，收工時三排都碎了', () => {
    const crowd = new Night(eight, 100, demoTape(eight.preroll));
    while (crowd.splitTick < 0) crowd.advance();
    expect(Math.max(...tally(crowd, crowd.splitTick - 60))).toBe(100);
    play(crowd, 8);
    for (const n of tally(crowd, crowd.tick)) expect(n).toBeGreaterThan(10);
  });
});

describe('飛出畫面的名牌', () => {
  it('不互相疊住、不壓到說明和讀數，也不會一直換樣子', () => {
    const overlap = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    const words: Box = { left: 0, top: 440, right: 520, bottom: 610 };
    const gauge: Box = { left: 1030, top: 76, right: 1260, bottom: 190 };
    const edge: Box = { left: 8, top: 60, right: 1272, bottom: 614 };
    let seen = 0;
    let changes = 0;
    const all = pokes(5, 11);
    for (const hands of all) {
      const night = new Night(eight, 2);
      // 一個照頁面的跟著星星走；另一個釘死不動，星星全飛出去，名牌最擠
      const views = [true, false].map((moving) => {
        const lookout = new Lookout();
        lookout.sky = SKIES.桌機;
        lookout.home(eight);
        return { moving, lookout, strays: new Strays(), before: '' };
      });
      for (let k = 0; k < 60 * 18; k++) {
        night.advance(hands[k]);
        for (const view of views) {
          if (view.moving) view.lookout.follow(1 / 60, night, night.tick);
          const tags = view.strays.tags(view.lookout.camera, night, night.tick, edge, [words, gauge]);
          seen += tags.length;
          for (const [i, tag] of tags.entries()) {
            for (const block of [words, gauge, ...tags.slice(0, i)]) if (overlap(tag, block)) expect.fail(`${tag.who} 疊住了，第 ${night.tick} 格`);
          }
          const now = tags.map((t) => `${t.u}${t.who}`).join();
          if (view.moving) changes += +(now !== view.before);
          view.before = now;
        }
      }
    }
    expect(seen).toBeGreaterThan(3000);
    expect(changes / all.length).toBeLessThan(15);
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
