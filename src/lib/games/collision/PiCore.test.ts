import { describe, expect, it } from 'vitest';
import { MAX_LEVEL, PiRun, ratioOf, steelSide, totalHits, trace } from './PiCore';

const PI_DIGITS = '3141592';
const setup = { gap: 0.2, start: 1, speed: 0.5 };

/** 對照組：完全照高中物理一次一次撞，位置和時間都用加減乘除，不用角度 */
function stepByStep(ratio: number) {
  let { gap: small, start: big } = setup;
  let v = 0;
  let V = -setup.speed;
  let t = 0;
  const events: { t: number; small: number; big: number }[] = [];
  for (;;) {
    let wait: number;
    if (V < v) wait = (big - small) / (v - V);
    else if (v < 0) wait = small / -v;
    else return events;
    const wall = V >= v || (v < 0 && small / -v < wait);
    if (wall) wait = small / -v;
    t += wait;
    small += v * wait;
    big += V * wait;
    events.push({ t, small, big });
    if (wall) v = -v;
    else {
      const p = ratio * V + v;
      const rel = v - V;
      V = (p + rel) / (ratio + 1);
      v = V - rel;
    }
  }
}

/** 對照組：有摩擦時，用很小的時間步長硬算到兩塊都停住 */
function bySmallSteps(ratio: number, friction: number, dt = 5e-6) {
  const loss = friction * 9.8 * dt;
  const slow = (u: number) => (Math.abs(u) <= loss ? 0 : u - Math.sign(u) * loss);
  let small = 0.2;
  let big = 1;
  let v = 0;
  let V = -1;
  let hits = 0;
  while (v || V) {
    v = slow(v);
    V = slow(V);
    small += v * dt;
    big += V * dt;
    if (big <= small && V < v) {
      const drift = (ratio * V + v) / (ratio + 1);
      [v, V] = [2 * drift - v, 2 * drift - V];
      hits++;
    }
    if (small <= 0 && v < 0) {
      v = -v;
      hits++;
    }
  }
  return hits;
}

describe('撞幾下', () => {
  it.each([0, 1, 2, 3, 4, 5, 6])('質量比 100^%i：公式、逐次撞、圓周率前幾位三個都一樣', { timeout: 60_000 }, (level) => {
    const expected = Number(PI_DIGITS.slice(0, level + 1));
    expect(totalHits(ratioOf(level))).toBe(expected);
    expect(trace({ ratio: ratioOf(level) }, 4e6).hits).toBe(expected);
  });

  it('只有 100 的次方才會是圓周率的前幾位；其他倍數是 π × √倍數', () => {
    for (const ratio of [2, 3, 4, 10, 50, 200, 256, 1000, 5000]) {
      const hits = totalHits(ratio);
      expect(trace({ ratio }).hits).toBe(hits);
      expect(Math.abs(hits - Math.PI * Math.sqrt(ratio))).toBeLessThan(1.1);
    }
    expect(totalHits(200)).toBe(44);
    expect(totalHits(1000)).toBe(99);
  });

  it('和起點、速度無關', () => {
    for (const [gap, start, speed] of [[0.05, 0.9, 3], [0.6, 0.7, 0.1], [0.3, 5, 40]]) {
      const run = new PiRun({ ratio: 1e4, gap, start, speed });
      for (let i = 0; i < 60 * 400 && !run.done; i++) run.advance(1 / 60);
      expect(run.count).toBe(314);
    }
  });

  it.each([1, 100, 1e4])('質量比 %i：任何時刻的位置和逐次計算的一樣', (ratio) => {
    const events = stepByStep(ratio);
    expect(events).toHaveLength(totalHits(ratio));
    const run = new PiRun({ ratio, ...setup });
    let t = 0;
    for (let i = 0; i < 1200; i++) {
      run.advance(1 / 200, true);
      t += 1 / 200;
      const next = events.findIndex((e) => e.t > t);
      const passed = next < 0 ? events.length : next;
      // 剛好踩在碰撞瞬間的格子允許差一次
      expect(Math.abs(run.count - passed)).toBeLessThanOrEqual(events.some((e) => Math.abs(e.t - t) < 1e-9) ? 1 : 0);
      if (next <= 0) continue;
      const [a, b] = [events[next - 1], events[next]];
      const f = (t - a.t) / (b.t - a.t);
      const pose = run.pose();
      expect(pose.small).toBeCloseTo(a.small + (b.small - a.small) * f, 6);
      expect(pose.big).toBeCloseTo(a.big + (b.big - a.big) * f, 6);
    }
  });
});

describe('播放', () => {
  it.each([0, 1, 2, 3, 4, 5, 6])('100^%i：次數只增不減、不穿牆、動能不變、九秒內演完', { timeout: 60_000 }, (level) => {
    const ratio = ratioOf(level);
    const run = new PiRun({ ratio, ...setup });
    let frames = 0;
    let last = 0;
    while (!run.done) {
      run.advance(1 / 60);
      frames++;
      const { small, big, smallV, bigV } = run.pose();
      expect(run.count).toBeGreaterThanOrEqual(last);
      expect(small).toBeGreaterThanOrEqual(0);
      expect(big).toBeGreaterThanOrEqual(small - 1e-9);
      const energy = (smallV ** 2 / ratio + bigV ** 2) / setup.speed ** 2;
      expect(energy).toBeCloseTo(1, 9);
      last = run.count;
      if (frames > 60 * 20) break;
    }
    expect(run.count).toBe(totalHits(ratio));
    expect(frames / 60).toBeLessThan(10);
  });

  it('撞完之後大的比小的快，永遠追不上', () => {
    for (let level = 0; level <= MAX_LEVEL; level++) {
      const run = new PiRun({ ratio: ratioOf(level), ...setup });
      while (!run.done) run.advance(1 / 60);
      const { smallV, bigV } = run.pose();
      expect(smallV).toBeGreaterThan(-1e-9);
      expect(bigV).toBeGreaterThan(smallV);
    }
  });
});

describe('把前提弄壞', () => {
  it('不夠彈反而撞更多次，然後黏在牆上', () => {
    expect(trace({ ratio: 1e4, bounce: 0.98 }).end).toBe('stuck');
    expect(trace({ ratio: 1e4, bounce: 0.99 }).hits).toBe(363);
    expect(trace({ ratio: 100, bounce: 0.9 }).hits).toBe(37);
  });

  it('摩擦係數趨近 0 時，結果趨近沒有摩擦', () => {
    expect(trace({ ratio: 100, friction: 1e-7 }).hits).toBe(31);
    expect(trace({ ratio: 1e4, friction: 1e-9 }).hits).toBe(314);
  });

  it('有摩擦：算到真的停住才算完，次數和小步長模擬一樣', () => {
    for (const ratio of [1, 100, 200, 1e4]) {
      // 頁面上用比較粗的門檻去收「撞不完」的那種，不能影響到有摩擦的
      const { hits, end } = trace({ ratio, friction: 0.055 }, 6000, 0.012);
      expect(end).toBe('rest');
      expect(hits).toBe(bySmallSteps(ratio, 0.055));
    }
    expect(trace({ ratio: 1e4, friction: 0.055 }, 6000, 0.012).hits).toBe(9);
  });

  it('有摩擦時能量只會變少', () => {
    const { points } = trace({ ratio: 100, friction: 0.01 });
    const energy = points.map(({ x, y }) => x * x + y * y);
    for (let i = 1; i < energy.length; i++) expect(energy[i]).toBeLessThanOrEqual(energy[i - 1] + 1e-12);
  });
});

it('鋼塊邊長：1 公斤 5 公分，10 億噸和台北 101（508 公尺）差不多高', () => {
  const sides = [0, 1, 2, 3, 4, 5, 6].map((n) => steelSide(ratioOf(n)));
  expect(sides[0]).toBeCloseTo(0.0503, 3);
  expect(sides[1]).toBeCloseTo(0.2335, 3);
  expect(sides[2]).toBeCloseTo(1.084, 2);
  expect(sides[4]).toBeCloseTo(23.35, 1);
  expect(sides[6]).toBeCloseTo(503.2, 0);
});
