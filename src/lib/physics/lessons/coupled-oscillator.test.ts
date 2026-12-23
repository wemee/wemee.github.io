import { describe, expect, it } from 'vitest';
import { Coupled, handover, omegas, pendulums, turned, type Pair } from './coupled-oscillator';
import { Bench, type Mode } from './coupled-oscillator.bench';

const p = pendulums(1.2);
const run = (x: Pair, seconds: number, each: (c: Coupled, t: number) => void, dt = 1 / 240) => {
  const c = new Coupled(p);
  c.x = [...x];
  for (let t = 0; t < seconds; t += dt) {
    c.step(dt);
    each(c, t + dt);
  }
  return c;
};

describe('兩個擺', () => {
  it('繩長 38 公分的擺每秒晃 0.81 下，交棒大約七秒', () => {
    expect(omegas(p)[0] / (2 * Math.PI)).toBeCloseTo(0.808, 3);
    expect(handover(p)).toBeGreaterThan(6.5);
    expect(handover(p)).toBeLessThan(7.5);
  });

  it('和牛頓定律硬積分的結果一樣（包括其中一顆被抓著的時候）', () => {
    for (const held of [[false, false], [true, false], [false, true]] as const) {
      const c = new Coupled(p);
      c.x = [0.6, -0.3];
      c.held = [...held];
      const x = [0.6, -0.3];
      const v = [0, 0];
      const pull = () => [0, 1].map((i) => (held[i] ? 0 : (-p.k * x[i] - p.kc * (x[i] - x[1 - i])) / p.m));
      const h = 1e-4;
      for (let n = 0; n < 20_000; n++) {
        let a = pull();
        for (const i of [0, 1]) { v[i] += (a[i] * h) / 2; x[i] += v[i] * h; }
        a = pull();
        for (const i of [0, 1]) v[i] += (a[i] * h) / 2;
      }
      for (let n = 0; n < 480; n++) c.step(1 / 240);
      expect(c.x[0]).toBeCloseTo(x[0], 4);
      expect(c.x[1]).toBeCloseTo(x[1], 4);
    }
  });

  it('只拉一顆：π/Δω 秒後力氣全在另一顆，再過一次又全部回來', () => {
    // 彈簧愈緊，彈簧自己身上那一份愈多，「一人一半」的算法就愈看得出來，所以不是剛好 1
    for (const [kc, all] of [[0.3, 0.98], [1.2, 0.97], [3, 0.94]]) {
      const c = new Coupled(pendulums(kc));
      c.x = [1, 0];
      const T = handover(c.p);
      c.step(T);
      expect(c.share).toBeGreaterThan(all);
      c.step(T);
      expect(c.share).toBeLessThan(1 - all);
    }
  });

  it('一起推、對著推：力氣一人一半，永遠不動；兩種推法各自的力氣也永遠不變', () => {
    for (const x of [[1, 1], [1, -1]] as Pair[]) run(x, 20, (c) => expect(Math.abs(c.share - 0.5)).toBeLessThan(1e-9));
    const [e1, e2] = run([0.9, 0.2], 0, () => {}).modeEnergy();
    run([0.9, 0.2], 20, (c) => {
      const [a, b] = c.modeEnergy();
      const [r, l] = c.energy();
      expect(Math.abs(a - e1) + Math.abs(b - e2)).toBeLessThan(1e-9);
      expect(Math.abs(r + l - e1 - e2)).toBeLessThan(1e-9);
    });
  });

  it('一起走的快慢和彈簧無關，對著走的會變快', () => {
    expect(omegas(pendulums(0))[0]).toBe(omegas(pendulums(3))[0]);
    expect(omegas(pendulums(3))[1]).toBeGreaterThan(omegas(pendulums(1))[1]);
    expect(handover(pendulums(0))).toBe(Infinity);
  });

  it('不管怎麼拉、彈簧多緊，轉到 45 度兩條線就不胖不瘦；別的角度不行', () => {
    /** 一條線最寬和最窄的擺幅差幾成 */
    const wobble = (x: Pair, kc: number, angle: number) => {
      const c = new Coupled(pendulums(kc));
      c.x = [...x];
      const peaks: number[][] = [[], []];
      let a: Pair = turned(c.x, angle);
      let b = a;
      for (let t = 0; t < 3 * handover(c.p); t += 1 / 480) {
        c.step(1 / 480);
        const now = turned(c.x, angle);
        for (const i of [0, 1]) if (Math.abs(b[i]) > Math.abs(a[i]) && Math.abs(b[i]) >= Math.abs(now[i])) peaks[i].push(Math.abs(b[i]));
        [a, b] = [b, now];
      }
      return Math.max(...peaks.map((l) => (Math.max(...l) - Math.min(...l)) / Math.max(...l)));
    };
    for (const x of [[-1, 0], [0.95, 0.3], [0.2, -0.8]] as Pair[]) {
      for (const kc of [0.6, 1.2, 2.4]) {
        expect(wobble(x, kc, Math.PI / 4)).toBeLessThan(1e-3);
        expect(wobble(x, kc, Math.PI / 6)).toBeGreaterThan(0.2);
      }
    }
  });
});

describe('雙筆記錄器', () => {
  const play = (seconds: number, b: Bench) => {
    for (let t = 0; t < seconds; t += 1 / 60) b.update(1 / 60);
  };
  const seek = (from: Pair) => {
    const log: string[] = [];
    const b = new Bench({ found: (m: Mode) => log.push(m), lost: (_, early) => log.push(early ? 'stolen' : 'close'), tooSmall: () => log.push('small') });
    b.go('find');
    play(1, b);
    b.drag(0, from[0]);
    b.drag(1, from[1]);
    b.release();
    play(12, b);
    return log[0];
  };

  it('押的那一題：紅線走到筆尖時，紅的真的停住了', () => {
    let share = 0;
    const b = new Bench({ line: () => (share = b.sim.share) });
    play(1, b);
    expect(b.s).toBe(0);
    b.release();
    play(8, b);
    expect(share).toBeGreaterThan(0.97);
    // 第二條紅線：還回來
    play(7, b);
    expect(share).toBeLessThan(0.03);
  });

  it('只有「一起走」和「對著走」撐得到紅線，手抖差半格也算', () => {
    expect(seek([1, 1])).toBe('together');
    expect(seek([-0.7, -0.66])).toBe('together');
    expect(seek([0.9, -0.93])).toBe('apart');
    expect(seek([1, 0])).toBe('stolen');
    expect(seek([0.4, 1])).toBe('stolen');
    expect(seek([1, 0.8])).toBe('close');
    expect(seek([0.1, 0.1])).toBe('small');
  });

  it('沒綁彈簧就沒有紅線可以等', () => {
    const b = new Bench();
    b.kc = 0;
    expect(b.left).toBeNull();
    play(1, b);
    b.release();
    play(3, b);
    expect(b.sim.share).toBeLessThan(1e-6);
  });

  it('轉到 45 度停住才算對準，轉過頭再回來可以再算一次', () => {
    let hits = 0;
    const b = new Bench({ aimed: () => hits++ });
    b.go('turn');
    play(1, b);
    expect(b.running).toBe(true);
    b.angle = Math.PI / 4;
    play(0.3, b);
    b.angle = 1;
    play(1, b);
    expect(hits).toBe(0);
    b.angle = Math.PI / 4;
    play(2, b);
    expect(hits).toBe(1);
  });

  it('晃到一半伸手抓一顆，另一顆照樣晃', () => {
    const b = new Bench();
    play(1, b);
    b.release();
    play(2, b);
    b.grab(1);
    b.drag(1, 0.5);
    const before = b.sim.x[0];
    play(0.3, b);
    expect(b.sim.x[1]).toBe(0.5);
    expect(b.sim.x[0]).not.toBe(before);
  });
});
