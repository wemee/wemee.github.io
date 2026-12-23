import { describe, expect, it } from 'vitest';
import { exactMagnetization, Heating, HEATING, Ising, SIDE } from './ising';

describe('慢慢加熱', () => {
  // 舊版從高溫往下掃，來不及長成單一磁區，T=2.0 量到的磁化不到 0.67（該有 0.91）
  it('整條曲線對得上 Onsager 的精確解，懸崖兩邊都對', () => {
    for (const seed of [1, 2]) {
      const m = new Ising(seed, 'up');
      const run = new Heating(m);
      while (!run.done) run.run(50);
      run.curve.forEach((majority, i) => {
        const t = HEATING.from + ((HEATING.to - HEATING.from) * i) / (HEATING.points - 1);
        const exact = (1 + exactMagnetization(t)) / 2;
        if (t <= 2.2) expect(Math.abs(majority - exact), `T=${t.toFixed(2)}`).toBeLessThan(0.02);
        if (t >= 2.5) expect(majority, `T=${t.toFixed(2)}`).toBeLessThan(0.57);
      });
    }
  });
});

describe('急冷到 1.5', () => {
  it('哪一邊贏說不準，而且有一部分會僵住很久', () => {
    let up = 0;
    let down = 0;
    let stuck = 0;
    for (let seed = 1; seed <= 14; seed++) {
      const m = new Ising(seed * 7919, 'random');
      m.t = 1.5;
      for (let i = 0; i < 150 && m.majority < 0.965; i++) m.sweep(20);
      if (m.majority < 0.965) stuck++;
      else if (m.magnetization > 0) up++;
      else down++;
    }
    expect(up).toBeGreaterThan(0);
    expect(down).toBeGreaterThan(0);
    expect(stuck).toBeGreaterThan(0);
    expect(stuck).toBeLessThan(11);
  });

  // 頁面上叫人「按在窄的那條上不要動，把它燙穿」，這句要是真的
  it('僵成直條之後，按住不放可以燙穿', () => {
    for (const seed of [2, 13]) {
      const m = new Ising(seed, 'random');
      m.t = 1.5;
      m.sweep(3000);
      expect(m.majority).toBeLessThan(0.965);
      const minority = -Math.sign(m.magnetization);
      // 少數派最厚的地方
      let spot = { x: 0, y: 0, r: 36 };
      let most = -Infinity;
      for (let y = 0; y < SIDE; y += 4) for (let x = 0; x < SIDE; x += 4) {
        let sum = 0;
        for (let v = -12; v <= 12; v += 3) for (let u = -12; u <= 12; u += 3) sum += m.spins[((y + v) & (SIDE - 1)) * SIDE + ((x + u) & (SIDE - 1))] * minority;
        if (sum > most) [most, spot] = [sum, { x, y, r: 36 }];
      }
      let presses = 0;
      for (; presses < 6 && m.majority < 0.965; presses++) {
        m.heat(spot);
        m.sweep(300);
        m.heat(null);
        for (let i = 0; i < 60 && m.majority < 0.965; i++) m.sweep(20);
      }
      expect(m.majority, `按了 ${presses} 次`).toBeGreaterThan(0.965);
    }
  });
});
