import { describe, expect, it } from 'vitest';
import { exactMagnetization, Heating, HEATING, Ising, magnetReach, Quench, readGuess, SHOWS, SIDE, T_CRITICAL } from './ising';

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

describe('看訪客畫的是哪一種線', () => {
  /** 真的加熱一次量到的，種子 1 */
  const real = [1, 0.999, 0.999, 0.999, 0.999, 0.998, 0.997, 0.997, 0.996, 0.995, 0.993, 0.992, 0.99, 0.988, 0.985, 0.982, 0.978, 0.975, 0.969, 0.964, 0.954, 0.945, 0.934, 0.914, 0.865, 0.855, 0.807, 0.736, 0.618, 0.516, 0.511, 0.525, 0.514, 0.531, 0.508, 0.515, 0.512, 0.52, 0.514, 0.51, 0.505, 0.518, 0.511, 0.508, 0.509, 0.517, 0.508, 0.509, 0.506, 0.506, 0.509];
  const index = (t: number) => ((t - HEATING.from) / (HEATING.to - HEATING.from)) * (HEATING.points - 1);
  /** 照幾個轉折點畫，[溫度, 高度]。shake 是手抖；沒畫到的兩端和 sketch.ts 一樣，沿用最近的高度 */
  const draw = (points: number[][], shake = 0) => {
    const ys = Array.from({ length: HEATING.points }, (_, i) => {
      const b = points.findIndex(([t]) => index(t) >= i);
      if (b <= 0) return points.at(b ? -1 : 0)![1] + shake * Math.sin(i * 2.1);
      const [t0, y0] = points[b - 1];
      const [t1, y1] = points[b];
      return y0 + ((y1 - y0) * (i - index(t0))) / (index(t1) - index(t0)) + shake * Math.sin(i * 2.1);
    });
    return Object.assign(ys, { from: Math.round(index(points[0][0])), to: Math.round(index(points.at(-1)![0])) });
  };
  const read = (points: number[][], shake?: number) => readGuess(draw(points, shake), real);

  it('沒有往下掉的線，不會說形狀對', () => {
    expect(read([[1, 0.97], [3.5, 0.97]])).toBe('steady');
    expect(read([[1, 0.86], [3.5, 0.86]])).toBe('steady');
    expect(read([[1, 0.72], [3.5, 0.72]])).toBe('same');
    expect(read([[1, 0.55], [3.5, 0.55]])).toBe('messy');
    expect(read([[1, 0.97], [3.5, 0.97]], 0.04)).toBe('steady');
    expect(read([[1, 0.55], [3.5, 0.98]])).toBe('up');
    expect(read([[1, 0.5], [2.2, 0.52], [2.3, 0.98], [3.5, 1]])).toBe('up');
    expect(read([[1, 0.98], [2.2, 0.5], [3.5, 0.98]])).toBe('climbs');
    expect(read([[1, 0.55], [2.1, 0.98], [2.4, 0.5], [3.5, 0.5]])).toBe('climbs');
  });

  it('是懸崖就認得出來，起筆低一點、手抖一點都一樣', () => {
    for (const top of [1, 0.97, 0.89, 0.86]) for (const shake of [0, 0.02]) {
      expect(read([[1, top], [1.55, top], [1.65, 0.52], [3.5, 0.51]], shake), `${top} 早`).toBe('early');
      expect(read([[1, top], [2.25, top], [2.4, 0.52], [3.5, 0.51]], shake), `${top} 準`).toBe('right');
      expect(read([[1, top], [2.9, top], [3, 0.52], [3.5, 0.51]], shake), `${top} 晚`).toBe('late');
    }
    // 起筆勾了一下才拉平
    expect(read([[1, 0.82], [1.1, 0.96], [2.9, 0.95], [3, 0.52], [3.5, 0.51]])).toBe('late');
    expect(readGuess(real, real)).toBe('right');
  });

  it('慢慢散、沒掉到底、一開始就不齊，各有各的說法', () => {
    expect(read([[1, 1], [3.5, 0.5]])).toBe('slow');
    expect(read([[1, 0.89], [3.5, 0.55]])).toBe('slow');
    expect(read([[1, 0.98], [1.6, 0.97], [3, 0.55], [3.5, 0.52]])).toBe('slow');
    expect(read([[1, 0.98], [2.2, 0.97], [2.4, 0.78], [3.5, 0.78]])).toBe('shallow');
    expect(read([[1, 0.74], [2.2, 0.74], [2.4, 0.52], [3.5, 0.52]])).toBe('low');
  });

  it('只畫了一段，畫到的都對，就不算他錯', () => {
    expect(read([[1, 0.99], [2.1, 0.97]])).toBe('short');
    expect(read([[2.5, 0.52], [3.5, 0.51]])).toBe('short');
    // 只畫一段，但畫到的是錯的
    expect(read([[1, 0.55], [2.1, 0.55]])).toBe('messy');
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

  it('開場的第一場，700 次掃描就倒完：五秒內看得到', () => {
    const m = new Ising(SHOWS[0]);
    m.sweep(700);
    expect(m.majority).toBeGreaterThan(0.972);
  });

  it('一半一半僵住時，磁鐵按住一次就切斷了，放手自己收完', () => {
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
    // 按在奶油色那條的中間，每秒 300 次掃描，切斷就放手
    let held = 0;
    for (; held < 3 && news !== 'freed'; held += 1 / 30) {
      m.finger({ x: 32, y: 60, r: magnetReach(held), side: -1 });
      m.sweep(10);
      news = quench.watch(10);
    }
    m.finger(null);
    expect(held).toBeLessThan(2.2);
    expect(run(2400, 'won')).toBe('won');
    expect(m.magnetization).toBeLessThan(0);
  });
});
