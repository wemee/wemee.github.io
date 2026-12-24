/**
 * 存檔。舊站的兩個 key 照契約留著不動：
 * - `tetrisHighScore`：舊版最高分。規則改了（SRS、落地緩衝、等級算法），而且連 AI 代打的分數都寫在裡面，
 *   所以新成績另外存，舊的只拿來顯示。
 * - `tetrisMuted`：舊的靜音設定。全站現在共用 `wemee:sound`，第一次進來時把「關靜音的人」帶過去。
 */
import { best, createStore, read } from '@/lib/kit/store';
import { LIMITS } from '../TetrisCore';
import type { Difficulty } from './match';

export interface Saved {
  difficulty: Difficulty;
  wins: Record<Difficulty, number>;
  losses: Record<Difficulty, number>;
  solo: { cols: number; rows: number; level: number };
  /** 操作提示看過、也都用過了 */
  learned: boolean;
}

const none = () => ({ rusty: 0, oiled: 0, full: 0 });
export const records = createStore<Saved>({
  key: 'wemee.tetris',
  version: 1,
  fallback: {
    difficulty: 'rusty',
    wins: none(),
    losses: none(),
    solo: { cols: LIMITS.cols.initial, rows: LIMITS.rows.initial, level: LIMITS.level.initial },
    learned: false,
  },
});

const SOLO_BEST = 'wemee.tetris.soloBest';
export const soloBest = (score?: number) => best(SOLO_BEST, score);

/** 舊版最高分，沒玩過是 0 */
export const legacyBest = () => read<number>('tetrisHighScore', 0, (v) => Number.isFinite(v) && v > 0);

/** 舊版關過聲音、而且還沒在新站設定過，就幫他維持關著 */
export function legacyMuted(): boolean {
  try {
    return localStorage.getItem('wemee:sound') === null && localStorage.getItem('tetrisMuted') === '1';
  } catch {
    return false;
  }
}
