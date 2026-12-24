/**
 * 打一整年。用的就是機台那顆核心（core.shoot），沒有另外寫一套公式。
 * 一個人：每個週六去打 4 小時，照法定的速度每分鐘 100 發，一年 52 次。
 */
import { createCore, type Core, type Machine } from './core';
import { createRng } from '@/lib/kit/rng';

export const SHOTS_PER_DAY = 100 * 60 * 4;
export const WEEKS = 52;
/** 第一天記得細一點，才看得到起伏 */
export const FIRST_POINTS = 240;
export const WEEK_POINTS = 6;
export const PEOPLE = 101;

export interface Player {
  core: Core;
  /** 淨輸贏（顆） */
  net(): number;
}

export function createPlayer(machine: Machine, seed: number): Player {
  const core = createCore(machine, createRng(seed).next);
  // 錢包沒有底，才不會打到一半停下來；輸贏只看差額
  core.state.balls = core.state.invested = 1e9;
  return { core, net: () => core.state.balls - core.state.invested };
}

/** 打 shots 發，平均分成 points 段，每段記一次輸贏 */
export function play(player: Player, shots: number, points: number, out: Float32Array, at: number) {
  const each = shots / points;
  for (let p = 0; p < points; p++) {
    for (let i = 0; i < each; i++) player.core.shoot();
    out[at + p] = player.net();
  }
}
