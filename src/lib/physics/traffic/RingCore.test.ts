/** 幽靈塞車不是演的：這裡守住頁面上說的每一件事。數字變了，頁面文字也要跟著改。 */
import { describe, expect, it, vi } from 'vitest';
import { CARS, KMH, RING, RingCore, cruise } from './RingCore';
import { runSample } from './samples';

// 一次模擬好幾小時的車流，機器忙的時候會超過預設的 5 秒
vi.setConfig({ testTimeout: 30_000 });

const DT = 1 / 60;

function run(core: RingCore, seconds: number, each?: () => void): void {
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    core.step(DT);
    each?.();
  }
}
const spread = (core: RingCore) => {
  const { min, max } = core.snapshot();
  return (max - min) * KMH;
};
/** 踩一腳，等它塞滿 */
function jammed(n = CARS, wait = 120): RingCore {
  const core = new RingCore(n);
  run(core, 5);
  core.tap(0);
  run(core, wait);
  return core;
}
const averageSpeed = (core: RingCore, seconds: number) => {
  let sum = 0;
  let steps = 0;
  run(core, seconds, () => {
    sum += core.snapshot().mean;
    steps++;
  });
  return (sum / steps) * KMH;
};

describe('沒人踩煞車', () => {
  it('22 台車可以一起開 13.8 km/h，等一小時也不會自己塞', () => {
    const core = new RingCore();
    run(core, 3600);
    expect(cruise(CARS) * KMH).toBeCloseTo(13.8, 1);
    expect(spread(core)).toBe(0);
    expect(core.cars.some((c) => c.brakes)).toBe(false);
  });
});

describe('一腳煞車', () => {
  it('先是後面那台亮燈，再來是後面的後面，一台接一台', () => {
    const core = new RingCore();
    const order: number[] = [];
    core.onBrake = (i) => order.push(i);
    run(core, 1);
    core.tap(7);
    run(core, 12);
    expect(order.slice(0, 5)).toEqual([7, 6, 5, 4, 3]);
  });

  it('22 台：半分鐘後有人完全停住，三分鐘後還在，一小時後也還在', () => {
    const core = jammed(CARS, 35);
    expect(core.snapshot().slow).toBeGreaterThanOrEqual(4);
    run(core, 145);
    expect(core.snapshot().min * KMH).toBeLessThan(1);
    run(core, 3600);
    expect(core.snapshot().min * KMH).toBeLessThan(1);
    expect(core.snapshot().slow).toBeGreaterThanOrEqual(8);
  });

  it('17 台會自己散掉，19 台留得住（門檻在 18 台附近）', () => {
    const few = jammed(17, 180);
    expect(spread(few)).toBeLessThan(1.5);
    const many = jammed(19, 600);
    expect(many.snapshot().min * KMH).toBeLessThan(1);
  });

  it('17 台踩一腳會散，連踩五腳就留得住；15 台怎麼連踩都散', () => {
    const kick = (n: number) => {
      const core = new RingCore(n);
      for (let k = 0; k < 5; k++) {
        core.tap(3);
        run(core, 2);
      }
      run(core, 900);
      return core.snapshot().slow;
    };
    expect(kick(17)).toBeGreaterThanOrEqual(3);
    expect(kick(15)).toBe(0);
  });

  it('平均車速從 13.8 掉到 7.9 km/h', () => {
    expect(averageSpeed(jammed(CARS, 240), 300)).toBeCloseTo(7.9, 0);
  });

  it('車往前開，塞車往後退', () => {
    const core = jammed(CARS, 200);
    let moved = 0;
    let last = core.jams()[0].center;
    const odo = core.cars[0].odo;
    run(core, 60, () => {
      const at = core.jams()[0].center;
      let d = at - last;
      if (d > RING / 2) d -= RING;
      if (d < -RING / 2) d += RING;
      moved += d;
      last = at;
    });
    expect(moved).toBeLessThan(-100);
    expect(core.cars[0].odo - odo).toBeGreaterThan(80);
  });

  it('不撞車、不倒退、順序不變', () => {
    for (const n of [14, 22, 26]) {
      const core = new RingCore(n);
      core.tap(3);
      let closest = Infinity;
      let slowest = Infinity;
      run(core, 400, () => {
        core.cars.forEach((c, i) => {
          closest = Math.min(closest, core.gap(i));
          slowest = Math.min(slowest, c.v);
        });
      });
      expect(slowest).toBeGreaterThanOrEqual(0);
      expect(closest).toBeGreaterThan(1.5);
      // 每一段車距加車長，剛好繞一圈
      const lap = core.cars.reduce((sum, _, i) => sum + core.gap(i) + 4.5, 0);
      expect(lap).toBeCloseTo(RING, 6);
    }
  });
});

describe('一台定速的自駕車', () => {
  it('8 km/h：兩分鐘內整圈抹平，不管派的是哪一台', () => {
    for (const car of [0, 5, 11, 17]) {
      const core = jammed();
      core.hold(car, 8 / KMH);
      run(core, 120);
      expect(spread(core)).toBeLessThan(1.5);
    }
  });

  it('開太快沒用：10 km/h 跑二十分鐘還是停停走走', () => {
    const core = jammed();
    core.hold(4, 10 / KMH);
    run(core, 1200);
    expect(core.snapshot().min * KMH).toBeLessThan(3);
  });

  it('抹平之後加速到 13 還是平的，加到 13.5 就塞回來', () => {
    const ironed = () => {
      const core = jammed();
      core.hold(4, 8 / KMH);
      run(core, 150);
      return core;
    };
    const safe = ironed();
    safe.hold(4, 13 / KMH);
    run(safe, 600);
    expect(spread(safe)).toBeLessThan(0.5);
    expect(safe.snapshot().mean * KMH).toBeCloseTo(13, 1);

    const greedy = ironed();
    greedy.hold(4, 13.5 / KMH);
    run(greedy, 300);
    expect(greedy.snapshot().min * KMH).toBeLessThan(3);
  });

  it('收工之後沒有人踩煞車，波自己長回來', () => {
    const core = jammed();
    core.hold(4, 8 / KMH);
    run(core, 200);
    core.hold(4, null);
    run(core, 90);
    expect(core.snapshot().min * KMH).toBeLessThan(1);
  });

  it('只把跟車距離留大沒有用（舊版頁面說有用，是錯的）', () => {
    const core = jammed();
    core.cars[4].headway = 2.5;
    run(core, 1200);
    expect(core.snapshot().min * KMH).toBeLessThan(1);
  });
});

describe('頁面下方的試片', () => {
  it('結果和頁面標的一致', () => {
    expect(runSample(17).verdict).toBe('smooth');
    expect(runSample(22).verdict).toBe('stuck');
    expect(runSample(22, 8).verdict).toBe('smooth');
    expect(runSample(22, 11).verdict).toBe('stuck');
  });

  it('底片的紅色只來自煞車燈', () => {
    const red = (film: { data: Uint8Array }) => film.data.reduce((n, v, i) => n + (i % 4 === 0 && v > 60 ? 1 : 0), 0);
    expect(red(runSample(14).film)).toBeLessThan(400);
    expect(red(runSample(22).film)).toBeGreaterThan(4000);
  });
});
