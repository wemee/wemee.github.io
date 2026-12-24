import { describe, expect, it } from 'vitest';
import { exactMagnetization, Heating, HEATING, Ising, magnetReach, Quench, SHOWS, SIDE, T_CRITICAL } from './ising';

const N = SIDE * SIDE;
const count = (m: Ising) => m.spins.reduce((s, v) => s + v, 0) / N;
/** 從頭數一遍的能量 */
const energy = (m: Ising) => {
  let e = 0;
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
    const s = m.spins[y * SIDE + x];
    e -= s * (m.spins[y * SIDE + ((x + 1) % SIDE)] + m.spins[((y + 1) % SIDE) * SIDE + x]);
  }
  return e / N;
};

describe('易辛模型', () => {
  it('邊翻邊記的總和與能量，和從頭數一遍完全一樣', () => {
    const m = new Ising(5, 'random');
    m.t = 2.2;
    m.sweep(20);
    m.finger({ x: 60, y: 30, r: 12 });
    m.sweep(10);
    m.finger(null);
    // 角落也翻一根，確認頭尾相接
    m.flip(0, 0);
    m.flip(127, 127);
    m.flip(200, -3);
    expect(m.magnetization).toBe(count(m));
    expect(m.energy).toBeCloseTo(energy(m), 12);
  });

  it('兩根獨立的小磁鐵：接受規則照 e^(−ΔE/T)', () => {
    // 從全部朝上出發，第一次試翻都是 ΔE = 8，翻的比例就是 e^(−8/T)
    const m = new Ising(9, 'up');
    m.t = 4;
    let flips = 0;
    for (let i = 0; i < 60; i++) {
      m.reset('up');
      flips += m.sweep(0.05);
    }
    // 翻過的隔壁門檻會變低，只試 5% 的格子時影響很小
    expect(flips / (60 * Math.round(N * 0.05))).toBeCloseTo(Math.exp(-8 / 4), 1);
  });

  it('燙的時候沒有多數派，冷的時候幾乎全部站同一邊', () => {
    const hot = new Ising(1, 'random');
    hot.t = 3.5;
    hot.sweep(120);
    expect(hot.majority).toBeLessThan(0.55);
    const cold = new Ising(2, 'up');
    cold.t = 1.5;
    cold.sweep(120);
    expect(cold.magnetization).toBeCloseTo(exactMagnetization(1.5), 2);
  });

  it('手指只燙到底下那一塊，放開會癒合', () => {
    const m = new Ising(3, 'up');
    m.t = 1.5;
    m.sweep(60);
    m.finger({ x: 64, y: 64, r: 13 });
    m.sweep(80);
    const inside = (r0: number, r1: number) => {
      let sum = 0;
      let n = 0;
      for (let i = 0; i < N; i++) {
        const d = Math.hypot((i % SIDE) - 64, Math.floor(i / SIDE) - 64);
        if (d >= r0 && d < r1) (sum += m.spins[i]), n++;
      }
      return sum / n;
    };
    expect(Math.abs(inside(0, 11))).toBeLessThan(0.25);
    expect(inside(20, 60)).toBeGreaterThan(0.93);
    m.finger(null);
    m.sweep(480);
    expect(inside(0, 11)).toBeGreaterThan(0.9);
  });

  it('加熱的進度表從頭走到尾，51 點', () => {
    expect(exactMagnetization(T_CRITICAL + 0.01)).toBe(0);
    const m = new Ising(4, 'random');
    const run = new Heating(m);
    expect(m.majority).toBe(1);
    expect(m.t).toBe(HEATING.from);
    run.run(70);
    expect(run.curve.length).toBe(1);
    expect(m.t).toBeCloseTo(1.05);
  });
});

/** 照 paint 說的把整片排好 */
const arrange = (m: Ising, paint: (x: number, y: number) => boolean) => {
  m.reset('up');
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) if (!paint(x, y)) m.flip(x, y);
};

describe('急冷', () => {
  it('兩派各自繞成一圈才叫僵住', () => {
    const m = new Ising(1, 'up');
    expect(m.deadlocked).toBe(false);
    // 直條、橫條、斜條
    for (const paint of [(x: number) => x < 64, (_: number, y: number) => y > 20 && y < 50, (x: number, y: number) => ((x + y) & 127) < 40]) {
      arrange(m, paint);
      expect(m.deadlocked).toBe(true);
    }
    // 一大塊跨過邊界，但沒有繞成一圈
    arrange(m, (x, y) => ((x + 30) & 127) < 110 && ((y + 30) & 127) < 110);
    expect(m.deadlocked).toBe(false);
  });

  it('機器自己演的那幾場都倒得很快，兩色輪流', () => {
    const m = new Ising(1);
    m.t = 1.5;
    SHOWS.forEach((seed, i) => {
      m.reset('random', seed);
      m.sweep(i ? 1100 : 700);
      expect(m.majority, `種子 ${seed}`).toBeGreaterThan(0.972);
      expect(Math.sign(m.magnetization)).toBe(i % 2 ? -1 : 1);
    });
  });

  it('一半一半僵住時，磁鐵按住一次、兩秒，就切斷了，放手自己收完', () => {
    const m = new Ising(6);
    m.t = 1.5;
    arrange(m, (x) => x < 64);
    const quench = new Quench(m);
    let news: ReturnType<Quench['watch']> = null;
    const run = (sweeps: number, until: typeof news) => {
      for (let i = 0; i < sweeps && news !== until; i += 5) {
        m.sweep(5);
        news = quench.watch(5);
      }
      return news;
    };
    expect(run(1200, 'locked')).toBe('locked');
    // 按在奶油色那條的中間，每秒 300 次掃描
    for (let held = 0; held < 2; held += 1 / 30) {
      m.finger({ x: 32, y: 60, r: magnetReach(held), side: -1 });
      m.sweep(10);
      news = quench.watch(10) ?? news;
    }
    m.finger(null);
    expect(news).toBe('freed');
    expect(run(2400, 'won')).toBe('won');
    expect(m.magnetization).toBeLessThan(0);
  });
});
