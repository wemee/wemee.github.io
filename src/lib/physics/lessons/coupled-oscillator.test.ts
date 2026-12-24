import { describe, expect, it } from 'vitest';
import { Coupled, handover, omegas, pendulums, turned, type Pair } from './coupled-oscillator';
import { Bench, type Mode, type NoLine } from './coupled-oscillator.bench';
import { betWords, lostWords, noLineWords } from './coupled-oscillator.words';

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

  it('晃到一半轉彈簧：收回來用新的彈簧重放，紅線到的時候照樣是全部', () => {
    const springs = [0.6, 1.2, 1.8, 2.4, 3];
    for (const before of springs) for (const after of springs) for (const when of [0.2, 1.5, 4, 9]) {
      const shares: number[] = [];
      const b = new Bench({ line: (times) => times === 1 && shares.push(b.sim.share) });
      b.kc = before;
      b.release();
      play(when, b);
      b.kc = after;
      play(b.handover + 1.5, b);
      expect(shares.length).toBeGreaterThan(0);
      for (const share of shares) {
        expect(share).toBeGreaterThan(0.93);
        expect(betWords('blue', share)).toBe('猜對了，而且是全部：紅的停了，力氣全在藍的身上。');
      }
    }
  });

  it('一直轉就一直等，停下來才重放', () => {
    let released = 0;
    const b = new Bench({ release: () => released++ });
    b.release();
    play(2, b);
    for (const kc of [1.8, 2.4, 3, 2.4]) { b.kc = kc; play(0.3, b); }
    expect(b.running).toBe(false);
    expect(released).toBe(1);
    play(1, b);
    expect(b.running).toBe(true);
    expect(released).toBe(2);
    // 紅線印在新的彈簧該到的地方
    expect(b.marks.at(-1)!.s - b.s).toBeCloseTo(b.left!, 6);
    expect(b.left!).toBeLessThan(b.handover);
  });

  it('按銅牌重演時換彈簧不必重來：兩種拉法本來就跟彈簧多緊沒關係', () => {
    const b = new Bench();
    b.replay('together');
    play(3, b);
    b.kc = 3;
    expect(b.running).toBe(true);
    play(3, b);
    expect(b.left).toBeNull();
    expect(Math.abs(b.sim.share - 0.5)).toBeLessThan(1e-9);
  });

  it('沒有紅線可以等的時候會說為什麼，不會讓人乾等', () => {
    const why = (act: 'bet' | 'find' | 'turn', kc: number, from: Pair) => {
      const log: NoLine[] = [];
      const b = new Bench({ noLine: (w) => log.push(w) });
      b.go(act);
      play(1, b);
      b.kc = kc;
      if (b.running) return log;
      b.grab(0); b.drag(0, from[0]);
      b.grab(1); b.drag(1, from[1]);
      b.release();
      play(3, b);
      return log;
    };
    expect(why('bet', 0, [-1, 0])).toEqual(['untied']);
    expect(why('find', 0, [0.8, 0.8])).toEqual(['untied']);
    expect(why('turn', 0, [0, 0])).toEqual(['untied']);
    expect(why('bet', 1.2, [-1, 0.5])).toEqual(['both']);
    expect(why('bet', 1.2, [0.2, 0])).toEqual(['near']);
    expect(why('bet', 1.2, [0, 0.8])).toEqual([]);
    expect(why('find', 1.2, [0.8, 0.8])).toEqual([]);
    // 晃到一半拆掉彈簧：當下就說，不等重放
    const log: NoLine[] = [];
    const b = new Bench({ noLine: (w) => log.push(w) });
    b.release();
    play(1, b);
    for (const kc of [0.6, 0]) b.kc = kc;
    expect(log).toEqual(['untied']);
    for (const act of ['bet', 'find', 'turn'] as const) expect(noLineWords('untied', act)).toContain('彈簧沒綁');
  });

  it('沒綁的時候轉到 45 度不算本事，綁回去才算', () => {
    let hits = 0;
    const b = new Bench({ aimed: () => hits++ });
    b.go('turn');
    b.kc = 0;
    b.angle = Math.PI / 4;
    play(3, b);
    expect(hits).toBe(0);
    b.kc = 1.2;
    play(1, b);
    expect(hits).toBe(1);
  });

  it('找的時候伸手抓晃動中的球：抓到的留在手指底下，只有另一顆收回去', () => {
    for (const i of [0, 1] as const) {
      const b = new Bench();
      b.go('find');
      play(1, b);
      b.grab(0); b.drag(0, 0.9);
      b.grab(1); b.drag(1, 0.9);
      b.release();
      play(2.3, b);
      const at = b.sim.x[i];
      expect(Math.abs(at - 0.9)).toBeGreaterThan(0.2);
      b.grab(i);
      expect(b.sim.x[i]).toBe(at);
      b.drag(i, at - 0.1);
      play(0.1, b);
      expect(b.sim.x[i]).toBe(at - 0.1);
      play(1, b);
      expect(b.sim.x[i]).toBe(at - 0.1);
      expect(b.sim.x[1 - i]).toBe(0.9);
      expect(b.running).toBe(false);
    }
  });

  it('正在收回去的路上被抓住，也不會跳走', () => {
    const b = new Bench();
    b.release();
    play(2, b);
    b.clamp([-1, 0], true);
    play(0.1, b);
    const at = b.sim.x[0];
    b.grab(0);
    expect(b.sim.x[0]).toBe(at);
    play(1, b);
    expect(b.sim.x).toEqual([at, 0]);
    expect(b.running).toBe(false);
  });

  it('甩得再用力也不會衝出軌道', () => {
    const b = new Bench();
    b.grab(0);
    b.drag(0, 0.5);
    b.drop(0, -99);
    let far = 0;
    for (let n = 0; n < 60 * 20; n++) { b.update(1 / 60); far = Math.max(far, ...b.sim.x.map(Math.abs)); }
    expect(far).toBeLessThan(1.02);
  });

  it('兩個印章不會疊在一起', () => {
    const b = new Bench({ aimed: () => b.stamp('不胖不瘦', true) });
    b.go('turn');
    b.angle = Math.PI / 4;
    for (let n = 0; n < 5; n++) { play(1.5, b); b.clamp([0.9, -0.3], true); }
    play(4, b);
    const at = b.marks.filter((m) => m.kind === 'stamp').map((m) => m.s);
    expect(at.length).toBeGreaterThan(1);
    at.slice(1).forEach((s, n) => expect(s - at[n]).toBeGreaterThan(2.5));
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

describe('吐出來的紙', () => {
  it('押的判語照當下的力氣講，沒有全部過去就不會說全部', () => {
    expect(betWords('blue', 0.42)).toBe('這條線上，紅的有 58% 的力氣，藍的還有 42%。');
    expect(betWords('blue', 0.97)).toContain('猜對了');
    expect(betWords('red', 0.97)).toContain('早就不是它了。紅的停了');
    expect(betWords('half', 0.97)).toContain('不是一人一半');
    // 自己拉藍的來放，話就反過來
    expect(betWords(null, 0.03)).toBe('藍的停了，力氣全在紅的身上。');
  });

  it('差一點點的時候才說差一點點', () => {
    expect(lostWords(0.3, true, [1, 0])).toContain('只拉一顆一定會被偷');
    expect(lostWords(0.28, false, [0.4, 0.3])).toContain('不一樣遠');
    expect(lostWords(0.14, false, [1, -0.86])).toContain('只差一點點');
  });
});
