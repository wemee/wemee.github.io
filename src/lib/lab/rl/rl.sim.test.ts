/** 要訓練、要重算才驗得出來的：npm run test:sim -- src/lib/lab/rl */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createRng, type Rng } from '@/lib/kit/rng';
import { NET_SCORE } from '../cells/rl/from-scratch/03-dqn';
import { SCORES } from '../cells/rl/from-scratch/04-stable-baselines3';
import { BONUS } from '../cells/rl/from-scratch/06-reward-shaping';
import { average, BINS, greedy, learnTable, TYPICAL } from './bins';
import { catchRate, policyFor, type Eyes } from './catch';
import { drive, flatten, solve, unfold } from './hill';
import { readNets, type Squash } from './nets';
import { PLANS } from './plans';
import { Trainee } from './trainee';

describe('存好的數字重算一次', () => {
  it('03：每種切法練 100 次的平均', () => {
    for (const bins of BINS) {
      let sum = 0;
      for (let seed = 1; seed <= 100; seed++) sum += average(greedy(learnTable(bins, seed)), seed + 1000);
      expect(Math.round(sum / 100), `${bins} 格`).toBe(TYPICAL[bins]);
    }
  });

  const nets = (file: string, squash: Squash) => {
    const b = readFileSync(`public/lab/data/${file}`);
    return readNets(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer, squash);
  };
  it('03、04：每個存檔玩 200 回合', () => {
    const score = (net: ReturnType<typeof nets>[number]) => Math.round(average((s) => net.act(s), 7, 200));
    expect(score(nets('rl-dqn.bin', 'relu')[0])).toBe(NET_SCORE);
    expect(nets('rl-ppo.bin', 'tanh').map(score)).toEqual(SCORES.PPO);
    expect(nets('rl-sb3-dqn.bin', 'relu').map(score)).toEqual(SCORES.DQN);
  });

  it('06：plans.ts 就是價值迭代的結果', () => {
    for (const bonus of BONUS) expect(flatten(solve({ bonus, diff: false })) === PLANS[bonus], `${bonus} 倍`).toBe(true);
  });
  it('06：1 倍還會進去，1.03 倍就停在門口', () => {
    const best = (bonus: number) => drive(unfold(flatten(solve({ bonus, diff: false }))), { bonus, diff: false });
    expect(best(1).reached).toBe(true);
    expect(best(1.03).reached).toBe(false);
  });
  it('06：「比上一步近多少」的最佳策略，跟沒有中途獎勵一樣快', () => {
    for (const bonus of [1, 5, 20]) {
      const own = drive(unfold(flatten(solve({ bonus, diff: true }))), { bonus, diff: true });
      expect(own.steps).toBe(103);
    }
  });
});

/** 一格一格改策略，改到沒有更好的為止，換很多個起點重來 */
function climbHabit(eyes: Eyes, rng: Rng, tries: number): number {
  let best = 0;
  for (let t = 0; t < tries; t++) {
    const table = Uint8Array.from({ length: 125 }, () => rng.int(0, 2));
    // 看不到的數字當成 0，讓同一種觀察共用同一個動作
    const spread = () =>
      Uint8Array.from(table, (_, i) => table[(eyes.paddle ? Math.floor(i / 25) : 0) * 25 + (eyes.x ? Math.floor(i / 5) % 5 : 0) * 5 + (eyes.y ? i % 5 : 0)]);
    let rate = catchRate(spread(), eyes, 5);
    for (let better = true; better; ) {
      better = false;
      for (const k of rng.shuffle([...table.keys()])) {
        for (let a = 0; a < 3; a++) {
          const was = table[k];
          table[k] = a;
          const r = catchRate(spread(), eyes, 5);
          if (r > rate + 1e-9) [rate, better] = [r, true];
          else table[k] = was;
        }
      }
    }
    best = Math.max(best, rate);
  }
  return best;
}

describe('07：找不到比 policyFor 更好的打法', () => {
  for (const [name, eyes] of [
    ['看不到自己', { paddle: false, x: true, y: true }],
    ['只知道哪一行', { paddle: false, x: true, y: false }],
    ['不知道哪一行', { paddle: true, x: false, y: true }],
  ] as const)
    it(name, () => {
      expect(climbHabit(eyes, createRng(4), 6)).toBeLessThanOrEqual(catchRate(policyFor(eyes), eyes, 5) + 1e-9);
    });
});

describe('08：瀏覽器裡的 PPO 真的學得會', () => {
  it('四萬步，網頁上最先遇到的兩個種子都接到九成五以上', () => {
    for (const seed of [2, 3]) {
      const pupil = new Trainee(5, seed);
      expect(pupil.rate()).toBeLessThan(0.5);
      while (pupil.steps < 40000) pupil.work();
      expect(pupil.rate(), `種子 ${seed}`).toBeGreaterThan(0.95);
    }
  });

  it('場地越大練越久：課文那張表', () => {
    // 從哪一次更新開始，之後連續三次都全接到
    const solved = (grid: number, seed: number) => {
      const pupil = new Trainee(grid, seed);
      for (let streak = 0; streak < 3; ) {
        while (!pupil.work());
        streak = pupil.rate() > 0.999 ? streak + 1 : 0;
      }
      return pupil.steps - 2 * 2048;
    };
    // 種子 11～14 都跑過，這裡只重跑最快和最慢的
    expect([solved(3, 14), solved(3, 11)]).toEqual([12288, 16384]);
    expect([solved(5, 12), solved(5, 11)]).toEqual([24576, 30720]);
    expect([solved(7, 11), solved(7, 14)]).toEqual([30720, 38912]);
  });
});
