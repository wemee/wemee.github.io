/** 會自己下樓梯的人：比賽的對手和管理室的監視器都從這裡來 */
import { createRng } from '@/lib/kit/rng';
import { Learner, type Brain } from './learner';
import { Neighbor, type Habits } from './neighbor';
import type { Dir, StairwellCore } from './StairwellCore';

/** 規則 AI 不放水：反應快、瞄得準、不恍神，往下試走 5 排。畫面上叫「主委」 */
export const CHAIRMAN: Habits = { reaction: 0, aim: 0, foresight: 5, careless: 0 };

export type Player = 'model' | 'rules' | 'random' | 'still';

export interface Pilot {
  next(): Dir;
}

export function createPilot(kind: Player, core: StairwellCore, brain: Brain, seed = core.building.seed): Pilot {
  if (kind === 'model') return new Learner(core, brain);
  if (kind === 'rules') return new Neighbor(core, CHAIRMAN);
  if (kind === 'still') return { next: () => 0 };
  // 每一步都重抽的話左右會互相抵消，看起來像沒在動
  const rng = createRng(seed ^ 0x2545f491);
  let dir: Dir = 0;
  let left = 0;
  return {
    next() {
      if (left-- <= 0) {
        dir = rng.int(-1, 1) as Dir;
        left = rng.int(6, 19);
      }
      return dir;
    },
  };
}

export const median = (values: number[]) => values.slice().sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
