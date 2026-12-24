import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createRng, type Rng } from '@/lib/kit/rng';
import { trial } from '../cells/rl/from-scratch/01-worldview';
import lakeCell, { album, SEED, STOPS, stray, verdict as lakeSays } from '../cells/rl/from-scratch/02-q-learning';
import { verdict as tableSays } from '../cells/rl/from-scratch/03-dqn';
import { SCORES, seatAt, seats, STOPS as SAVED } from '../cells/rl/from-scratch/04-stable-baselines3';
import { BONUS, compare } from '../cells/rl/from-scratch/06-reward-shaping';
import { BINS, learnTable, TYPICAL } from './bins';
import { act, catchRate, policyFor, resetCatch, stepCatch, type Eyes } from './catch';
import { Match } from './court';
import { shaping, stepCar, type Car } from './hill';
import { argmax, GOAL, learn, move, outcomes, value, winRate } from './lake';
import { NUMBERS, readNets } from './nets';
import { carAt, REACH } from './pole';
import { Net, softmax } from './ppo';
import { diary, HOOKED, probs, reinforce, remark, TRICKS, type Press } from './tricks';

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

describe('01、03、04 的鏡頭', () => {
  it('車子開到軌道盡頭再往外倒，桿子也還在畫面裡；中間那一段幾乎照實走', () => {
    for (const [half, u, rate] of [[374, 142, 1], [179, 101, 0.5], [155, 94, 0.5], [115, 65, 0.5]]) {
      for (const x of [-2.7, -2.4, 2.4, 2.7]) expect(Math.abs(carAt(x, u, half, rate)) + REACH * u).toBeLessThan(half);
      expect(carAt(0.2, u, half, rate) / (0.2 * u * rate)).toBeGreaterThan(0.95);
    }
  });
  it('04：二十隻都看得到完整的身體和桿子，多寬的螢幕都一樣', () => {
    for (let w = 300; w <= 1100; w += 20) {
      for (const h of [260, 300, 340, 400]) {
        const { u, fw, spots } = seats(w, h);
        expect(spots).toHaveLength(20);
        expect(Math.min(...spots.map((s) => seatAt(s, -2.7, u))) - REACH * u).toBeGreaterThanOrEqual(0);
        expect(Math.max(...spots.map((s) => seatAt(s, 2.7, u))) + REACH * u).toBeLessThanOrEqual(fw);
      }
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

  type Taste = (k: number) => 1 | -1 | 0;
  /** 動作照機率抽，照一種按法（0 是不按）玩到 stop 說停為止；回傳按過的每一下 */
  const play = (rng: Rng, taste: Taste, stop: (p: number[]) => boolean, { from = [0, 0, 0, 0], book = diary(), most = 60 } = {}) => {
    const said: string[] = [];
    let theta = from;
    while (!stop(probs(theta)) && said.length < most) {
      const before = probs(theta);
      let u = rng.next();
      const done = [Math.max(0, before.findIndex((q) => (u -= q) < 0))];
      const reward = taste(done[0]);
      if (!reward) continue;
      theta = reinforce(theta, done, reward, 0.6);
      said.push(remark(book, { done, reward, lr: 0.6, before, after: probs(theta) }));
    }
    return { said, theta, book };
  };
  const at = (xs: number[], part: number) => xs.sort((a, b) => a - b)[Math.floor(xs.length * part)];
  const middle = (xs: number[]) => at(xs, 0.5);
  const seeds = Array.from({ length: 400 }, (_, i) => i + 1);
  const onlySpin: Taste = (k) => (k === 1 ? 1 : -1);
  const hooked = (p: number[]) => p[1] > HOOKED;

  it('照邀請句按（只誇一種、其他都不要），十幾下就只會做那一種；全部都誇就到不了', () => {
    const runs = seeds.map((s) => play(createRng(s), onlySpin, hooked));
    const presses = runs.map((r) => r.said.length);
    expect(at(presses, 0.1)).toBeGreaterThanOrEqual(10);
    expect(at(presses, 0.9)).toBeLessThanOrEqual(19);
    for (const r of runs) expect(r.said.at(-1)).toContain(`${r.said.length} 下，它幾乎只會轉圈了`);
    const spoiled = seeds.map((s) => play(createRng(s), () => 1, () => false, { most: 15 }));
    expect(middle(spoiled.map((r) => Math.max(...probs(r.theta))))).toBeLessThan(0.7);
    expect(spoiled.filter((r) => /只誇一種試試/.test(r.said.at(-1)!)).length).toBeGreaterThan(seeds.length * 0.8);
  });

  it('課文說的三種後悔：只罰它快二十下、罰它又誇別的十幾下、什麼都罰等於沒按', () => {
    const regret = (taste: Taste, most: number) =>
      seeds.map((s) => {
        const rng = createRng(s);
        const { theta, book, said: taught } = play(rng, onlySpin, hooked);
        const { said, theta: end } = play(rng, taste, (p) => p[1] < 0.5, { from: theta, book, most });
        const saved = probs(end)[1] < 0.5;
        if (saved) expect(said.at(-1)).toBe(`救回來了！教會它轉圈按了 ${taught.length} 下，改掉花了 ${said.length} 下。`);
        return { n: said.length, saved, p: probs(end)[1] };
      });
    const n = (runs: { n: number }[]) => middle(runs.map((r) => r.n));
    expect(n(regret((k) => (k === 1 ? -1 : 0), 60))).toBe(18);
    expect(n(regret((k) => (k === 1 ? -1 : 1), 60))).toBe(13);
    const blunt = regret(() => -1, 20);
    expect(blunt.filter((r) => r.saved).length).toBeLessThan(seeds.length * 0.05);
    expect(middle(blunt.map((r) => r.p))).toBeGreaterThan(HOOKED);
  });
  it('每個動作都給一樣的分數，平均起來一點都不會推', () => {
    const theta = [2.4, -0.3, 0.1, -0.6];
    const p = probs(theta);
    const push = theta.map((_, k) => p.reduce((sum, chance, a) => sum + chance * (reinforce(theta, [a], -1, 0.6)[k] - theta[k]), 0));
    for (const v of push) expect(v).toBeCloseTo(0, 12);
  });
  it('光按「不要」，前六下只掉三四個百分點', () => {
    const drops = seeds.map((s) => {
      const { theta } = play(createRng(s), onlySpin, hooked);
      let now = theta;
      for (let i = 0; i < 6; i++) now = reinforce(now, [1], -1, 0.6);
      return probs(theta)[1] - probs(now)[1];
    });
    expect(middle(drops)).toBeGreaterThan(0.03);
    expect(middle(drops)).toBeLessThan(0.045);
  });

  /** 一句話裡說到的方向和數字，跟真的機率對答案；手機上也不能超過兩行 */
  const lies = (text: string, { done, reward, lr, before, after }: Press): string | undefined => {
    const [, a, way, b] = /從 ([\d.]+)% (?:才)?(升到|掉到) ([\d.]+)%/.exec(text) ?? [];
    if (a && (way === '升到' ? +b <= +a : +b >= +a)) return '方向和數字相反';
    if (/反而/.test(text) !== /反而從 [\d.]+% 升到/.test(text)) return '沒有升卻說反而';
    const others = after.map((p, k) => (done.includes(k) ? null : p - before[k])).filter((d) => d !== null);
    if (/一起讓位/.test(text) && others.some((d) => d >= 0)) return '說讓位，其實有人變多';
    if (/一起變多/.test(text) && others.some((d) => d <= 0)) return '說變多，其實有人變少';
    const [, from, to] = /([\d.]+)% → ([\d.]+)%/.exec(text) ?? [];
    if (from && (reward > 0 ? +to < +from : +to > +from)) return '誇了卻變少，或罰了卻變多';
    const worth = Number(/抵 (\d+) 下/.exec(text)?.[1] ?? 0);
    if (worth) {
      const k = before.indexOf(Math.max(...before));
      let now = before.map(Math.log);
      for (let i = 1; i < worth; i++) now = reinforce(now, [k], -1, lr);
      if (worth < 2 || probs(now)[k] <= after[k] || probs(reinforce(now, [k], -1, lr))[k] > after[k]) return '抵幾下算錯了';
    }
    // 思源黑體粗體：空白 0.25 個字寬、數字 0.58、% 0.95
    if ([...text].reduce((n, c) => n + (c === ' ' ? 0.25 : c === '%' ? 0.95 : c < '\u2000' ? 0.58 : 1), 0) > 34) return '太長，手機上會變三行';
    const last = [...text.matchAll(/([\d.]+)%/g)].at(-1)?.[1];
    if (last && !after.some((p) => Math.abs(p * 100 - +last) <= 0.501)) return '最後那個數字不是現在的機率';
  };
  it('怎麼亂按都一樣：每一句話的方向和數字都是真的', () => {
    const kinds = new Set<string>();
    for (const seed of seeds) {
      const rng = createRng(seed);
      const lr = rng.pick([0.1, 0.2, 0.4, 0.6, 0.6, 0.6, 1, 2]);
      const steps = rng.pick([1, 1, 1, 2, 3, 4]);
      const book = diary();
      let theta = [0, 0, 0, 0];
      let pet = 1;
      let kind = [0.95, 0.05]; // 誇它、誇別的，各有幾成機會
      for (let i = 0; i < 80; i++) {
        if (rng.next() < 0.04) [pet, kind] = [rng.int(0, 3), [rng.next(), rng.next()]];
        const before = probs(theta);
        const done = Array.from({ length: steps }, () => {
          let u = rng.next();
          return Math.max(0, before.findIndex((q) => (u -= q) < 0));
        });
        const reward = rng.next() < kind[done.includes(pet) ? 0 : 1] ? 1 : -1;
        theta = reinforce(theta, done, reward, lr);
        const press = { done, reward, lr, before, after: probs(theta) };
        const text = remark(book, press);
        const lie = lies(text, press);
        if (lie) expect.fail(`${lie}：「${text}」${JSON.stringify(press)}`);
        kinds.add(text.replace(/[\d.]+/g, '#').replace(new RegExp(TRICKS.join('|'), 'g'), '某'));
      }
    }
    // 真的每一種話都說過，不是只測到前面幾句
    for (const part of ['一起讓位', '一起變多', '互相搶', '現在又不要', '幾乎只會', '救回來了', '又誇', '下次誇它', '抵 # 下', '鬆動了', '很難推動', '反而從', '前面就白按了', '一起算'])
      expect([...kinds].some((k) => k.includes(part)), part).toBe(true);
  });

  it('課文說的：養成之後第一次誇別的，抵得過七到十下「不要」', () => {
    const first = (scold: 0 | -1) =>
      middle(
        seeds.map((s) => {
          const rng = createRng(s);
          const { theta, book } = play(rng, onlySpin, hooked);
          let praised = false;
          const { said } = play(rng, (k) => (k === 1 ? scold : ((praised = true), 1)), () => praised, { from: theta, book });
          return Number(/抵 (\d+) 下「不要」/.exec(said.at(-1)!)?.[1] ?? 0);
        }),
      );
    expect(first(-1)).toBeGreaterThanOrEqual(7);
    expect(first(0)).toBeLessThanOrEqual(10);
  });
  it('按「不要」時，其他三個是變多，不是讓位', () => {
    const before = [0.25, 0.25, 0.25, 0.25];
    const after = probs(reinforce([0, 0, 0, 0], [2], -1, 0.6));
    expect(after[0]).toBeGreaterThan(before[0]);
    expect(remark(diary(), { done: [2], reward: -1, lr: 0.6, before, after })).toBe('趴下的機率 25% → 15%，其他三個一起變多。');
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
