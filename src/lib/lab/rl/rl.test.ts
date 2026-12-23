import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createRng } from '@/lib/kit/rng';
import { trial } from '../cells/rl/from-scratch/01-worldview';
import lakeCell, { album, SEED, STOPS, stray, verdict as lakeSays } from '../cells/rl/from-scratch/02-q-learning';
import { verdict as tableSays } from '../cells/rl/from-scratch/03-dqn';
import { SCORES, STOPS as SAVED } from '../cells/rl/from-scratch/04-stable-baselines3';
import { BONUS, compare } from '../cells/rl/from-scratch/06-reward-shaping';
import { BINS, learnTable, TYPICAL } from './bins';
import { act, catchRate, policyFor, resetCatch, stepCatch, type Eyes } from './catch';
import { Match } from './court';
import { shaping, stepCar, type Car } from './hill';
import { argmax, GOAL, learn, move, outcomes, value, winRate } from './lake';
import { NUMBERS, readNets } from './nets';
import { Net, softmax } from './ppo';
import { diary, HOOKED, probs, reinforce, remark, TRICKS } from './tricks';

const mean = (xs: number[]) => xs.reduce((a, b) => a + b) / xs.length;

describe('01 平衡桿', () => {
  it('課文那張表：亂按 22、只看角度 42、加上角速度 485', () => {
    expect(mean(trial('random', 500, 1))).toBeCloseTo(22.5, 0);
    expect(mean(trial('angle', 500, 1))).toBeCloseTo(42, -0.5);
    expect(mean(trial('both', 300, 1))).toBeGreaterThan(475);
  });
});

describe('02 冰湖', () => {
  it('地圖和 gymnasium 的 4×4 一樣，撞牆會留在原地', () => {
    expect(move(0, 0)).toBe(0);
    expect(move(0, 2)).toBe(1);
    expect(move(14, 2)).toBe(GOAL);
    expect(outcomes(1, true)).toEqual([0, 1, 2]); // 說往下，可能滑成左、下、右
  });
  it('不打滑：練滿之後，一格的分數是 gamma 的（還差幾步 − 1）次方', () => {
    const { Q } = learn({ episodes: 2000, gamma: 0.95, slippery: false, seed: SEED });
    expect(value(Q, 14)).toBeCloseTo(1, 3);
    expect(value(Q, 0)).toBeCloseTo(0.95 ** 5, 3);
    expect(winRate(Q, false)).toBe(1); // notebook：100/100
    const half = learn({ episodes: 2000, gamma: 0.5, slippery: false, seed: SEED });
    expect(value(half.Q, 0)).toBeCloseTo(0.5 ** 5, 3);
  });
  it('第一次走到終點以前，整張表都是 0；之後先亮終點旁邊那一格', () => {
    const { tables, firstWin, rates } = album({ gamma: 0.95, alpha: 0.8, slippery: false, seed: SEED });
    expect(firstWin).toBe(53);
    expect(tables[STOPS.indexOf(50)].every((q) => q === 0)).toBe(true);
    const lit = [...tables[STOPS.indexOf(53)]].flatMap((q, i) => (q ? [Math.floor(i / 4)] : []));
    expect(lit).toEqual([14]);
    expect(rates.at(-1)).toBe(1);
    expect(argmax(tables.at(-1)!, 14)).toBe(2);
  });
  it('打滑：學習率小比較穩，而且再好也不到 75%', () => {
    const at = (alpha: number) => album({ gamma: 0.95, alpha, slippery: true, seed: SEED }).rates.at(-1)!;
    expect(at(0.1)).toBeGreaterThan(0.68);
    expect(at(0.1)).toBeLessThan(0.75);
    expect(at(0.8)).toBeLessThan(0.4);
  });

  it('把回合數拖回 0：企鵝不能還站在終點或湖中間；表學好了，它就不能還在水裡', () => {
    const { tables } = album({ gamma: 0.95, alpha: 0.8, slippery: false, seed: SEED });
    const [none, done] = [tables[0], tables.at(-1)!];
    expect(stray(none, false, 0, GOAL, GOAL)).toBe(true);
    expect(stray(none, false, 0, 14, GOAL)).toBe(true);
    expect(stray(none, false, 0, 4, 8)).toBe(true);
    expect(stray(none, false, 0, 0, 0)).toBe(false); // 在起點撞牆，本來就該這樣
    expect(stray(done, false, 0, GOAL, GOAL)).toBe(false);
    expect(stray(done, false, 0, 4, 8)).toBe(false);
    expect(stray(done, false, 0, 5, 5)).toBe(true);
    // 只亮了終點旁邊那一格：從起點還走不到，但點那一格讓它從那裡出發，走得到
    const first = tables[STOPS.indexOf(53)];
    expect(stray(first, false, 0, GOAL, GOAL)).toBe(true);
    expect(stray(first, false, 14, GOAL, GOAL)).toBe(false);
  });

  const { gamma: gammas, alpha: alphas } = lakeCell.params;
  const albums = new Map<string, ReturnType<typeof album>>();
  const says = (slip: boolean, alpha: number, gamma: number, ep: number, justGamma = false) => {
    const key = `${slip} ${alpha} ${gamma}`;
    if (!albums.has(key)) albums.set(key, album({ gamma, alpha, slippery: slip, seed: SEED }));
    const { tables, rates, firstWin } = albums.get(key)!;
    const i = STOPS.indexOf(ep);
    return { rate: rates[i], text: lakeSays({ slip, alpha, gamma, ep }, { rate: rates[i], start: value(tables[i], 0), seen: !!firstWin && ep >= firstWin }, justGamma) };
  };
  it('gamma 說成「乘多少」，不說「打幾折」（0.5 折是原價的 5%）；數字就是表裡起點那一格', () => {
    expect(says(false, 0.8, 0.5, 2000, true).text).toBe('每多走一步就乘 0.5，傳到起點剩 0.031。');
    expect(says(false, 0.8, 0.95, 2000, true).text).toBe('每多走一步就乘 0.95，傳到起點剩 0.774。');
    expect(says(false, 0.8, 0.5, 53, true).text).toContain('一次往回傳一格'); // 還沒傳到起點，不能說剩 0.000
    for (const g of gammas.stops) for (const ep of [40, 53, 80, 2000]) expect(says(false, 0.8, g, ep, true).text).not.toMatch(/折/);
  });
  it('打滑時的每一句建議，照著做真的會變好', () => {
    const best = says(true, 0.1, 0.95, 2000);
    expect(best.text).toContain('已經很好了');
    for (const gamma of gammas.stops)
      for (const alpha of alphas.stops)
        for (const ep of [500, 1000, 2000]) {
          const { text, rate } = says(true, alpha, gamma, ep);
          if (text!.includes('已經很好了')) expect(rate).toBeGreaterThan(0.59);
          else if (text!.includes('不到五成')) expect(rate, text!).toBeLessThan(0.5);
          else expect(says(true, 0.1, gamma, 2000).rate, `alpha ${alpha} gamma ${gamma} ep ${ep}`).toBeGreaterThan(Math.max(0.7, rate));
        }
  });
});

describe('03 切格子', () => {
  it('表有 bins⁴ × 2 個數字，切越細走過的比例越低', () => {
    const seen = [4, 8, 16].map((b) => {
      const t = learnTable(b, 1);
      expect(t.Q.length).toBe(b ** 4 * 2);
      return t.seen;
    });
    expect(seen[0]).toBeGreaterThan(seen[1] * 3);
    expect(seen[1]).toBeGreaterThan(seen[2] * 3);
  });
  it('那句話說的「沒走過」和圖上的「走過」加起來剛好 100%', () => {
    for (const bins of [24, 30]) {
      const { seen } = learnTable(bins, 1);
      const said = Number(/([\d.]+)% 沒走過/.exec(tableSays({ who: 'table', bins, seen }))![1]);
      expect(said + Number((seen * 100).toFixed(1)), `${bins} 格`).toBeCloseTo(100, 9);
    }
    expect(tableSays({ who: 'table', bins: 30, seen: learnTable(30, 1).seen })).toContain('1,620,000 個數字，99.9% 沒走過');
  });
  it('每種切法都有一個算好的平均', () => {
    expect(Object.keys(TYPICAL).map(Number)).toEqual(BINS);
  });
});

describe('03、04 存下來的網路', () => {
  const read = (file: string, squash: 'relu' | 'tanh') => {
    const b = readFileSync(`public/lab/data/${file}`);
    return readNets(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer, squash);
  };
  it('4→64→64→2 剛好 4,610 個數字；檔案裡的個數和拉桿的刻度對得上', () => {
    expect((4 + 1) * 64 + (64 + 1) * 64 + (64 + 1) * 2).toBe(NUMBERS);
    expect(read('rl-dqn.bin', 'relu')).toHaveLength(1);
    expect(read('rl-ppo.bin', 'tanh')).toHaveLength(SAVED.length);
    expect(read('rl-sb3-dqn.bin', 'relu')).toHaveLength(SAVED.length);
    expect(SCORES.PPO).toHaveLength(SAVED.length);
    expect(SCORES.DQN).toHaveLength(SAVED.length);
  });
  it('練好的網路：桿子往右倒就往右推', () => {
    for (const net of [read('rl-dqn.bin', 'relu')[0], read('rl-ppo.bin', 'tanh').at(-1)!]) {
      expect(net.act([0, 0, 0.1, 0.8])).toBe(1);
      expect(net.act([0, 0, -0.1, -0.8])).toBe(0);
    }
  });
});

describe('05 策略梯度', () => {
  it('和 −Σ log π(a)·r 的數值微分一樣', () => {
    const theta = [0.3, -0.7, 1.1, 0.2];
    const done = [1, 2, 1];
    const loss = (t: number[]) => -done.reduce((s, a) => s + Math.log(probs(t)[a]), 0) * -1;
    const next = reinforce(theta, done, -1, 0.5);
    theta.forEach((v, i) => {
      const bump = (d: number) => loss(theta.map((x, k) => (k === i ? x + d : x)));
      const grad = (bump(1e-5) - bump(-1e-5)) / 2e-5;
      expect(next[i]).toBeCloseTo(v - 0.5 * grad, 5);
    });
  });
  it('越確定的動作，按「不要」越推不動', () => {
    let theta = [0, 0, 0, 0];
    for (let i = 0; i < 16; i++) theta = reinforce(theta, [1], 1, 0.6);
    const sure = probs(theta)[1];
    const regret = probs(reinforce(theta, [1], -1, 0.6))[1];
    expect(sure).toBeGreaterThan(0.9);
    expect(sure - regret).toBeLessThan(0.015);
    expect(0.25 - probs(reinforce([0, 0, 0, 0], [1], -1, 0.6))[1]).toBeGreaterThan(0.08);
  });

  /** 照一種按法玩到 stop 說停為止，回傳按了幾下和每一句話 */
  const play = (seed: number, taste: (k: number) => 1 | -1, stop: (p: number[]) => boolean, from = [0, 0, 0, 0], book = diary()) => {
    const rng = createRng(seed);
    const said: string[] = [];
    let theta = from;
    while (!stop(probs(theta)) && said.length < 200) {
      const before = probs(theta);
      let u = rng.next();
      const k = Math.max(0, before.findIndex((q) => (u -= q) < 0));
      theta = reinforce(theta, [k], taste(k), 0.6);
      said.push(remark(book, [k], taste(k), before, probs(theta)));
    }
    return { said, theta, book };
  };
  const middle = (xs: number[]) => xs.sort((a, b) => a - b)[xs.length >> 1];
  const seeds = Array.from({ length: 200 }, (_, i) => i + 1);
  const onlySpin = (k: number) => (k === 1 ? 1 : -1);

  it('照邀請句按（只誇一種、其他都不要），十幾下就只會做那一種；全部都誇就到不了', () => {
    const runs = seeds.map((s) => play(s, onlySpin, (p) => p[1] > HOOKED));
    const presses = runs.map((r) => r.said.length).sort((a, b) => a - b);
    expect(presses[seeds.length * 0.1]).toBeGreaterThanOrEqual(10);
    expect(presses[seeds.length * 0.9]).toBeLessThanOrEqual(19);
    for (const r of runs) expect(r.said.at(-1)).toContain(`${r.said.length} 下，它幾乎只會轉圈了`);
    const spoiled = seeds.map((s) => {
      let n = 0;
      return play(s, () => 1, () => n++ >= 14);
    });
    expect(middle(spoiled.map((r) => Math.max(...probs(r.theta))))).toBeLessThan(0.7);
    expect(spoiled.filter((r) => /只誇一種試試/.test(r.said.at(-1)!)).length).toBeGreaterThan(seeds.length * 0.8);
  });
  it('課文說的後悔：前六下只掉三四個百分點，快二十下才掉回一半，救回來會說', () => {
    const drops: number[] = [];
    const cost = seeds.map((s) => {
      const taught = play(s, onlySpin, (p) => p[1] > HOOKED);
      let theta = taught.theta;
      for (let i = 0; i < 6; i++) theta = reinforce(theta, [1], -1, 0.6);
      drops.push(probs(taught.theta)[1] - probs(theta)[1]);
      let n = 0;
      let last = '';
      for (theta = taught.theta; probs(theta)[1] >= 0.5; n++) {
        const before = probs(theta);
        theta = reinforce(theta, [1], -1, 0.6);
        last = remark(taught.book, [1], -1, before, probs(theta));
      }
      expect(last).toBe(`救回來了！教會它${TRICKS[1]}按了 ${taught.said.length} 下，改掉花了 ${n} 下。`);
      return n;
    });
    expect(middle(drops)).toBeGreaterThan(0.03);
    expect(middle(drops)).toBeLessThan(0.045);
    expect(middle(cost)).toBeGreaterThanOrEqual(16);
    expect(middle(cost)).toBeLessThanOrEqual(20);
  });
  it('養成之後誇別的一下，抵得過好幾下「不要」', () => {
    const { theta, book } = play(3, onlySpin, (p) => p[1] > HOOKED);
    const before = probs(theta);
    const praised = probs(reinforce(theta, [0], 1, 0.6));
    const refused = probs(reinforce(theta, [1], -1, 0.6));
    expect(before[1] - praised[1]).toBeGreaterThan(5 * (before[1] - refused[1]));
    expect(remark(book, [0], 1, before, praised)).toContain('一下抵好幾下「不要」');
  });
  it('按「不要」時，其他三個是變多，不是讓位', () => {
    const before = [0.25, 0.25, 0.25, 0.25];
    const after = probs(reinforce([0, 0, 0, 0], [2], -1, 0.6));
    expect(after[0]).toBeGreaterThan(before[0]);
    expect(remark(diary(), [2], -1, before, after)).toBe('趴下的機率 25% → 15%，其他三個一起變多。');
  });
});

describe('06 山坡', () => {
  it('和 gymnasium 同一條軌跡：順著速度踩，122 步到，總分對得上 notebook', () => {
    let s: Car = [-0.47260767, 0];
    const score = { near: 0, diff: 0 };
    for (let n = 1; ; n++) {
      const r = stepCar(s, s[1] >= 0 ? 2 : 0);
      score.near += -1 + shaping(s[0], r.state[0], { bonus: 2, diff: false });
      score.diff += -1 + shaping(s[0], r.state[0], { bonus: 2, diff: true });
      s = r.state;
      if (r.over) {
        expect(n).toBe(122);
        break;
      }
    }
    expect(score.near).toBeCloseTo(-126.6, 1);
    expect(score.diff).toBeCloseTo(-118.8, 1);
  });
  it('「離旗子多近」：1 倍還會進去，1.5 倍以上就停在門口，而且總分真的比較高', () => {
    for (const bonus of BONUS) {
      const { own, climb, stay } = compare({ bonus, diff: false });
      expect(own.reached, `${bonus} 倍`).toBe(bonus <= 1);
      if (bonus >= 1.5) {
        expect(stay.score).toBeGreaterThan(climb.score);
        expect(Math.max(...stay.path.map((p) => p[0]))).toBeLessThan(0.5);
        expect(stay.path.at(-1)![0]).toBeGreaterThan(0.4);
      }
    }
  });
  it('「比上一步近多少」：乘幾倍都會登頂，爬上去的分數永遠比較高', () => {
    for (const bonus of BONUS) {
      const { own, climb, stay } = compare({ bonus, diff: true });
      expect(own.steps).toBe(103);
      expect(climb.score).toBeGreaterThan(stay.score);
    }
  });
});

describe('07 接水果', () => {
  const eyes = (paddle: boolean, x: boolean, y: boolean): Eyes => ({ paddle, x, y });
  it('課文那張表：100、100、82、20', () => {
    const rate = (e: Eyes) => catchRate(policyFor(e), e, 5);
    expect(rate(eyes(true, true, true))).toBeCloseTo(1, 9);
    expect(rate(eyes(true, true, false))).toBeCloseTo(1, 9);
    expect(rate(eyes(false, true, true))).toBeCloseTo(0.82, 9);
    expect(rate(eyes(false, true, false))).toBeCloseTo(0.4, 9);
    for (const p of [true, false]) for (const y of [true, false]) expect(rate(eyes(p, false, y))).toBeCloseTo(0.2, 9);
  });
  it('算出來的成績，和真的玩一萬顆一樣', () => {
    const e = eyes(false, true, true);
    const h = policyFor(e);
    const rng = createRng(3);
    const g = resetCatch(5, rng);
    let hit = 0;
    for (let n = 0; n < 10000; ) {
      const r = stepCatch(g, act(h, e, g), rng);
      if (r) n++;
      if (r > 0) hit++;
    }
    expect(hit / 10000).toBeCloseTo(0.82, 1);
  });
  it('兩個球場用同一個種子，水果永遠一樣', () => {
    const [a, b] = [new Match(5, createRng(8)), new Match(5, createRng(8))];
    for (let i = 0; i < 60; i++) {
      a.step(0);
      b.step(i % 3);
      expect([a.g.x, a.g.y]).toEqual([b.g.x, b.g.y]);
    }
  });
});

describe('08 PPO 的零件', () => {
  it('反向傳播和數值微分一樣', () => {
    const net = new Net([3, 5, 5, 2], createRng(2), 1);
    const x = [0.2, -0.6, 0.9];
    const loss = () => {
      const [a, b] = net.forward(x);
      return a * a + 3 * b;
    };
    const [a] = net.forward(x);
    net.backward([2 * a, 3]);
    const grad = Float32Array.from(net.grad);
    for (const i of [0, 7, 18, 25, 44, net.count - 1]) {
      const was = net.w[i];
      net.w[i] = was + 1e-2;
      const up = loss();
      net.w[i] = was - 1e-2;
      const down = loss();
      net.w[i] = was;
      expect(grad[i]).toBeCloseTo((up - down) / 2e-2, 2);
    }
  });
  it('softmax 加起來是 1，數字很大也不會爆', () => {
    const p = softmax([1000, 1001, 999]);
    expect(p.reduce((s, v) => s + v)).toBeCloseTo(1, 6);
    expect(p[1]).toBeCloseTo(0.665, 2);
  });
});
