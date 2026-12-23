import { describe, expect, it } from 'vitest';
import { exactMagnetization, Heating, HEATING, Ising, SIDE, T_CRITICAL } from './ising';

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
    m.heat({ x: 60, y: 30, r: 12 });
    m.sweep(10);
    m.heat(null);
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
    m.heat({ x: 64, y: 64, r: 13 });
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
    m.heat(null);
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
