import { describe, expect, it } from 'vitest';
import { createRng } from '@/lib/kit/rng';
import {
  bellRound, FigureEight, HANDOVER, Ising, landPhoton, pushLeft, RingRoad, SLIT, slitIntensity, spreadK, tunnelChance,
} from './models';

describe('首頁預覽跑的是真的物理', () => {
  it('耦合振子：交棒那一刻左邊停住、右邊接手，來回一趟又還給左邊', () => {
    const swing = (from: number) => {
      let left = 0;
      let right = 0;
      for (let t = from - 2.6; t < from + 2.6; t += 0.01) {
        const [a, b] = pushLeft(t);
        left = Math.max(left, Math.abs(a));
        right = Math.max(right, Math.abs(b));
      }
      return [left, right];
    };
    const [left, right] = swing(HANDOVER);
    expect(left).toBeLessThan(0.16);
    expect(right).toBeGreaterThan(0.99);
    expect(swing(HANDOVER * 2)[0]).toBeGreaterThan(0.99);
  });

  it('易辛：低溫從全對齊開始，磁化貼著 Onsager 精確解；高溫散掉', () => {
    const measure = (t: number) => {
      const m = new Ising(72, createRng(7), 'up');
      m.t = t;
      m.sweep(150);
      let sum = 0;
      for (let i = 0; i < 100; i++) {
        m.sweep();
        sum += Math.abs(m.magnetization);
      }
      return sum / 100;
    };
    for (const t of [1.5, 2.0]) {
      const exact = (1 - Math.sinh(2 / t) ** -4) ** (1 / 8);
      expect(measure(t)).toBeCloseTo(exact, 1);
    }
    expect(measure(3.4)).toBeLessThan(0.12);
  });

  it('易辛：累加的磁化和重新數一遍一樣', () => {
    const m = new Ising(40, createRng(3));
    m.t = 2.3;
    m.sweep(50);
    expect(m.magnetization).toBe(m.spins.reduce((s, v) => s + v, 0) / 1600);
  });

  it('測不準：兩邊寬度相乘剛好踩在下限，用數值積分的傅立葉轉換驗證', () => {
    for (const sigma of [0.3, 1, 1.8]) {
      let norm = 0;
      let k2 = 0;
      for (let k = -14; k <= 14; k += 0.05) {
        let re = 0;
        for (let x = -12; x <= 12; x += 0.02) re += Math.exp(-(x ** 2) / (4 * sigma ** 2)) * Math.cos(k * x) * 0.02;
        norm += re ** 2;
        k2 += (k * re) ** 2;
      }
      expect(Math.sqrt(k2 / norm)).toBeCloseTo(spreadK(sigma), 2);
    }
  });

  it('雙狹縫：落點照強度分布，暗紋真的暗，條紋間距是 λL/d', () => {
    const rng = createRng(11);
    const gap = (SLIT.wavelength * SLIT.distance) / SLIT.separation;
    expect(gap * 1000).toBeCloseTo(3.93, 2);
    let bright = 0;
    let dark = 0;
    for (let i = 0; i < 40000; i++) {
      const y = Math.abs(landPhoton(rng));
      if (y < gap * 0.1) bright++;
      if (Math.abs(y - gap / 2) < gap * 0.05) dark++;
    }
    expect(dark / bright).toBeLessThan(0.03);
    expect(slitIntensity(gap / 2, 'watched')).toBeGreaterThan(0.8);
  });

  it('穿隧：和轉移矩陣算的一樣，牆加厚是少好幾倍不是少一半', () => {
    // 獨立解法：直接解四條接合條件（牆內 e^±κx，牆外平面波）
    const solve = (e: number, v: number, w: number) => {
      const k = Math.sqrt(2 * e);
      const q = Math.sqrt(2 * (v - e));
      const c = Math.cosh(q * w);
      const s = Math.sinh(q * w);
      return 1 / (c * c + (((q * q - k * k) / (2 * k * q)) * s) ** 2);
    };
    for (const w of [0.5, 1.4, 2.8]) expect(tunnelChance(2, 3, w)).toBeCloseTo(solve(2, 3, w), 10);
    expect(tunnelChance(2, 3, 1.4) / tunnelChance(2, 3, 2.8)).toBeGreaterThan(40);
  });

  it('貝爾：量子贏 85.4%，單看一邊永遠一半一半', () => {
    const rng = createRng(5);
    const n = 200_000;
    let win = 0;
    let b = 0;
    for (let i = 0; i < n; i++) {
      const r = bellRound(rng);
      win += +r.win;
      b += r.b;
    }
    expect(win / n).toBeCloseTo(0.5 + Math.SQRT2 / 4, 2);
    expect(b / n).toBeCloseTo(0.5, 2);
  });

  it('八字形：跑 100 個時間單位能量不漂，還在八字上', () => {
    const f = new FigureEight();
    const e = f.energy;
    for (let i = 0; i < 100_000; i++) f.step(0.001);
    expect(Math.abs(f.energy - e)).toBeLessThan(1e-5);
    for (let i = 0; i < 12; i += 4) expect(Math.hypot(f.s[i], f.s[i + 1])).toBeLessThan(1.1);
  });

  it('交通：22 台車踩一下煞車，三分鐘後還在塞；15 台會自己消掉；從頭到尾沒人撞車', () => {
    const run = (cars: number) => {
      const road = new RingRoad(cars);
      road.tap();
      let closest = Infinity;
      for (let i = 0; i < 4000; i++) {
        road.step(0.05);
        for (let c = 0; c < cars; c++) {
          const ahead = road.x[(c + 1) % cars];
          closest = Math.min(closest, ((ahead - road.x[c] + 230) % 230) - 4.5);
        }
      }
      return { spread: road.spread, closest };
    };
    const jam = run(22);
    expect(jam.spread).toBeGreaterThan(4);
    expect(jam.closest).toBeGreaterThan(1);
    expect(run(15).spread).toBeLessThan(0.5);
  });
});
