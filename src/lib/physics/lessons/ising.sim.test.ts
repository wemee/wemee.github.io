import { describe, expect, it } from 'vitest';
import { exactMagnetization, Heating, HEATING, Ising, magnetReach, Quench, readGuess, SHOWS, SIDE } from './ising';

describe('慢慢加熱', () => {
  // 舊版從高溫往下掃，來不及長成單一磁區，T=2.0 量到的磁化不到 0.67（該有 0.91）
  it('整條曲線對得上 Onsager 的精確解，懸崖兩邊都對', () => {
    const curves: number[][] = [];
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
      curves.push(run.curve);
    }
    // 照著上一次量到的描一遍，要說他很準
    expect(readGuess(curves[0], curves[1])).toBe('right');
    expect(readGuess(curves[1], curves[0])).toBe('right');
  });
});

describe('急冷到 1.5', () => {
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

  it('兩色都會贏；僵住的三秒左右就認得出來，磁鐵按住一次就解開', () => {
    const tally = { up: 0, down: 0, locked: 0, alone: 0, cut: 0 };
    let latest = 0;
    let slowest = 0;
    /** 按了幾秒切斷、放手後幾秒收完 */
    const cuts: [number, number][] = [];
    const games = 24;
    for (let seed = 1; seed <= games; seed++) {
      const m = new Ising(seed * 7919, 'random');
      m.t = 1.5;
      const quench = new Quench(m);
      let news: ReturnType<Quench['watch']> = null;
      const run = (sweeps: number, ...until: (typeof news)[]) => {
        for (let i = 0; i < sweeps; i += 10) {
          m.sweep(10);
          news = quench.watch(10);
          if (until.includes(news)) return true;
        }
        return false;
      };
      if (!run(6000, 'locked', 'won')) throw new Error(`種子 ${seed} 等了 20 秒，沒有贏也沒有說僵住`);
      if (news === 'won') {
        slowest = Math.max(slowest, quench.sweeps);
        tally[m.magnetization > 0 ? 'up' : 'down']++;
        continue;
      }
      tally.locked++;
      latest = Math.max(latest, quench.sweeps);
      // 說了僵住，再等三秒看它會不會自己解開
      if (run(900, 'freed', 'won')) {
        tally.alone++;
        continue;
      }
      // 隨便按一個地方不放，切斷了就放手，等它自己收完
      const spot = { x: (seed * 37) % SIDE, y: (seed * 53) % SIDE };
      const side = -m.spins[spot.y * SIDE + spot.x];
      let held = 0;
      for (news = null; held < 3 && news !== 'freed' && news !== 'won'; held += 1 / 30) {
        m.finger({ ...spot, r: magnetReach(held), side });
        m.sweep(10);
        news = quench.watch(10);
      }
      m.finger(null);
      const from = quench.sweeps;
      const done = news === 'won' || (news === 'freed' && run(4500, 'won'));
      cuts.push([+held.toFixed(1), done ? +((quench.sweeps - from) / 300).toFixed(1) : -1]);
      tally.cut += +done;
    }
    if (process.env.SHOW) console.log(JSON.stringify({ ...tally, latest, slowest, cuts }));
    expect(tally.up).toBeGreaterThan(1);
    expect(tally.down).toBeGreaterThan(1);
    // 頁面上寫「大約每三場會僵住一場」：跑過 48 場僵了 11 場。這裡場數少，放寬一點
    expect(tally.locked / games).toBeGreaterThan(0.15);
    expect(tally.locked / games).toBeLessThan(0.55);
    expect(tally.alone).toBeLessThanOrEqual(tally.locked * 0.2);
    expect(tally.cut).toBe(tally.locked - tally.alone);
  });
});
