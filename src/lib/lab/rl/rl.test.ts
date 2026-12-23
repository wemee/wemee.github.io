import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createRng } from '@/lib/kit/rng';
import { trial } from '../cells/rl/from-scratch/01-worldview';
import { album, SEED, STOPS } from '../cells/rl/from-scratch/02-q-learning';
import { SCORES, STOPS as SAVED } from '../cells/rl/from-scratch/04-stable-baselines3';
import { BONUS, compare } from '../cells/rl/from-scratch/06-reward-shaping';
import { BINS, learnTable, TYPICAL } from './bins';
import { act, catchRate, policyFor, resetCatch, stepCatch, type Eyes } from './catch';
import { Match } from './court';
import { shaping, stepCar, type Car } from './hill';
import { argmax, GOAL, learn, move, outcomes, value, winRate } from './lake';
import { NUMBERS, readNets } from './nets';
import { Net, softmax } from './ppo';
import { probs, reinforce } from './tricks';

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
