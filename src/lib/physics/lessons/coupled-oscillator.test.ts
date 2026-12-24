import { describe, expect, it } from 'vitest';
import { Coupled, handover, omegas, pendulums, turned, type Pair } from './coupled-oscillator';
import { createRng } from '@/lib/kit/rng';
import { Bench, type Mode, type NoLine } from './coupled-oscillator.bench';
import { stageOf, touching } from './coupled-oscillator.draw';
import { backWords, betWords, lostWords, noLineWords } from './coupled-oscillator.words';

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
    expect(why('bet', 1.2, [-1, 0.5])).toEqual([]);
    expect(why('bet', 1.2, [0.9, 0.2])).toEqual(['near']);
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

  /** 像人一樣拉一顆再放：伸手、拖到 x、（甩一下）鬆手 */
  const pull = (b: Bench, i: 0 | 1, x: number, flick = 0) => {
    b.grab(i);
    for (let n = 0, x0 = b.sim.x[i]; n < 12; n++) { b.drag(i, x0 + ((x - x0) * (n + 1)) / 12); b.update(1 / 60); }
    b.drop(i, flick);
  };

  it('押的那題，機器自己演到哪裡都一樣：伸手拉一顆再放，紅線重新印、判語照樣來', () => {
    // 每隔 0.4 秒試一個時機，一路試到兩條紅線都走完以後
    for (let when = 0; when < 18; when += 0.4) for (const [i, x] of [[0, -0.9], [0, 0.6], [1, 0.8]] as const) {
      const shares: number[] = [];
      const b = new Bench({ line: (times) => times === 1 && shares.push(b.sim.share) });
      b.release();
      play(when, b);
      shares.length = 0;
      pull(b, i, x);
      play(1, b);
      expect(b.running).toBe(true);
      expect(b.marks.filter((m) => m.s > b.s)).toHaveLength(1);
      play(b.handover, b);
      expect(shares).toHaveLength(1);
      expect(betWords(null, shares[0])).toBe(i ? '藍的停了，力氣全在紅的身上。' : '紅的停了，力氣全在藍的身上。');
    }
  });

  it('手慢了半拍也抓得到：按在 0.2 秒前看到球的地方，抓到的還是那一顆', () => {
    for (const [w, h] of [[640, 704], [377, 424]]) {
      const st = stageOf(w, h);
      const b = new Bench();
      b.release();
      const seen: Pair[] = [];
      for (let n = 0; n < 60 * 15; n++) {
        b.update(1 / 60);
        seen.push([...b.sim.x]);
        if (n < 60) continue;
        for (const i of [0, 1] as const) {
          const x = seen[n - 12][i] * st.reach;
          expect(touching(st, b, { x: st.pivot[i] + x, y: st.top + Math.sqrt(st.rod ** 2 - x ** 2) })).toBe(i);
        }
      }
      // 兩顆中間、底下的紙都不算：手機要能從那裡捲頁
      for (const p of [{ x: w / 2, y: st.top + st.rod }, { x: st.pivot[0], y: st.nib + 40 }]) expect(touching(st, b, p)).toBeNull();
      b.clamp();
      for (let n = 0; n < 60; n++) b.update(1 / 60);
      expect(touching(st, b, { x: st.pivot[0] + st.reach, y: st.top + st.rod })).toBeNull();
    }
  });

  it('押的那題，第二條紅線下來時判語跟著換：量到的是全部還回來', () => {
    for (const kc of [0.6, 1.2, 1.8, 2.4, 3]) {
      const said: string[] = [];
      const b = new Bench({ line: (times) => said.push(times === 1 ? betWords('blue', b.sim.share) : backWords(b.sim.share)) });
      b.kc = kc;
      b.release();
      play(b.handover * 2 + 1, b);
      expect(said).toEqual(['猜對了，而且是全部：紅的停了，力氣全在藍的身上。', '現在又全部還給紅的了。沒人攔，就一直偷來偷去。']);
    }
    expect(backWords(0.4)).toBe('');
  });

  it('押的那題只拉得動一顆：夾著紅的時去拉藍的，紅的自己回中間', () => {
    const b = new Bench();
    play(1, b);
    pull(b, 1, 0.7);
    play(0.5, b);
    expect(b.from[0]).toBe(0);
    expect(b.from[1]).toBeCloseTo(0.7);
    expect(b.left).not.toBeNull();
  });

  it('甩出去的也有力氣：在中間甩一下，紅線照樣印，時間到照樣全部換邊', () => {
    for (const [x, flick] of [[0.05, 9], [0.2, -4], [-0.5, 3]]) {
      let share = 0;
      const said: NoLine[] = [];
      const b = new Bench({ line: (times) => times === 1 && (share = b.sim.share), noLine: (w) => said.push(w) });
      pull(b, 0, x, flick);
      play(b.handover + 1, b);
      expect(said).toEqual([]);
      expect(share).toBeGreaterThan(0.93);
    }
  });

  it('隨便亂玩也不會乾等：放了手，不是已經有下文，就是紅線正在走下來（看銅牌重演的時候除外）', () => {
    const rng = createRng(8);
    for (let round = 0; round < 80; round++) {
      let waiting = false;
      let brass = false;
      const hear = () => void (waiting = false);
      const b = new Bench({ release: () => (waiting = true), line: hear, found: hear, lost: hear, tooSmall: hear, noLine: hear });
      b.go(rng.pick(['bet', 'find'] as const));
      for (let n = 0; n < 12; n++) {
        const i = rng.int(0, 1) as 0 | 1;
        // 重演到伸手、收回來或重新押為止；中途換彈簧、還沒就位就按放手，都還是在重演
        rng.pick([
          () => { brass = false; pull(b, i, rng.next() * 2 - 1, rng.chance(0.3) ? rng.next() * 12 - 6 : 0); },
          () => { brass = false; pull(b, i, rng.next() * 2 - 1); },
          () => { if (b.running) { brass = false; b.clamp(); } else b.release(); },
          () => { brass = false; b.clamp([-1, 0], true); },
          () => { brass = true; b.replay(rng.pick(['together', 'apart'] as const)); },
          () => { b.kc = rng.pick([0, 0.6, 1.2, 3]); },
        ])();
        play(rng.next() * 5, b);
        if (b.running && waiting && !brass) expect(b.left).not.toBeNull();
      }
      if (!b.running || !waiting || brass) continue;
      play(b.left! + 0.1, b);
      expect(waiting).toBe(false);
    }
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

  it('找的時候兩隻手各抓一顆：各跟各的手指走，先放一隻不影響另一隻', () => {
    const b = new Bench();
    b.go('find');
    for (let t = 0; t < 0.5; t += 1 / 60) b.update(1 / 60);
    b.grab(0);
    b.grab(1);
    for (let n = 1; n <= 8; n++) { b.drag(0, -0.1 * n); b.drag(1, 0.1 * n); b.update(1 / 60); }
    b.drop(0);
    b.drag(1, 0.7);
    expect(b.running).toBe(false);
    expect(b.sim.x[0]).toBeCloseTo(-0.8, 12);
    expect(b.sim.x[1]).toBe(0.7);
    b.drop(1);
    b.release();
    expect(b.from[0]).toBeCloseTo(-0.8, 12);
    expect(b.from[1]).toBe(0.7);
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

  it('印章不會蓋在舊紅線的字上：會壓到的那一行字收掉，剛走到筆尖的那條留著', () => {
    // 第一題的判語一出來就換題，只拉紅的：兩秒半就被偷，印章剛好落在第一題那條紅線上
    const b = new Bench({ lost: () => b.stamp('被偷了', false) });
    b.release();
    while (!b.marks.some((m) => m.kind === 'line' && m.text === '這條，是還回來')) b.update(1 / 60);
    b.go('find');
    for (let t = 0; t < 0.5; t += 1 / 60) b.update(1 / 60);
    b.grab(0); b.drag(0, 0.6);
    b.release();
    while (!b.marks.some((m) => m.kind === 'stamp')) b.update(1 / 60);
    for (const small of [false, true]) {
      const { speed } = stageOf(small ? 390 : 640, small ? 424 : 704);
      // 和 draw.ts 的 marks 同一組數字：字在紅線下面，印章的中心在筆尖下面
      const [text, stamp] = small ? [[3, 21], [27, 66]] : [[5, 28], [39, 109]];
      for (const m of b.marks) {
        if (m.kind !== 'line' || !m.text) continue;
        const y = (b.s - m.s) * speed;
        expect(y + text[1] < stamp[0] || y + text[0] > stamp[1]).toBe(true);
      }
    }
    expect(b.marks.some((m) => m.kind === 'line' && !m.text)).toBe(true);
    // 撐到線的那一刻蓋章，線上的字不能不見
    const c = new Bench({ found: () => c.stamp('誰也偷不到誰', true) });
    c.go('find');
    c.clamp([0.8, 0.8], true);
    while (!c.found.size) c.update(1 / 60);
    expect(c.marks.filter((m) => m.kind === 'line').map((m) => m.text)).toEqual(['撐到這條線']);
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
