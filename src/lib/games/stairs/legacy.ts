/**
 * 舊規則的四種玩家，給管理室的監視器用。舊規則（StairsGameCore）和訓練好的模型綁在一起，一行都沒動。
 */
import type { StairsWeightsAgent } from '@/lib/ai/agents/StairsWeightsAgent';
import { StairsGameCore, type Action, type StairsGameState } from '../StairsGameCore';

export type LegacyPlayer = 'model' | 'rules' | 'random' | 'still';
type Act = (state: StairsGameState) => Action;

export function createLegacyPlayer(kind: LegacyPlayer, model: StairsWeightsAgent, random: () => number = Math.random): Act {
  if (kind === 'model') return (state) => model.predict(state);
  if (kind === 'rules') return createRules();
  if (kind === 'still') return () => 'none';
  // 每一步都重抽的話左右會互相抵消，看起來像沒在動
  let action: Action = 'none';
  let left = 0;
  return () => {
    if (left-- <= 0) {
      action = (['left', 'right', 'none'] as const)[Math.floor(random() * 3)];
      left = 6 + Math.floor(random() * 14);
    }
    return action;
  };
}

/** 跑一局，回傳活了幾秒（舊規則一秒 60 步） */
export function legacyRun(kind: LegacyPlayer, model: StairsWeightsAgent, seed: number, random?: () => number): number {
  const core = new StairsGameCore();
  core.setSeed(seed);
  let state = core.reset();
  const act = createLegacyPlayer(kind, model, random);
  let steps = 0;
  while (!state.gameOver && steps < 60 * 120) {
    state = core.step(act(state)).observation;
    steps++;
  }
  return steps / 60;
}

export const median = (values: number[]) => values.slice().sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

/**
 * 舊版的規則 AI（文章 /blog/stairs-rl-success/ 寫到的規則 AI 就是它）：
 * 左、右、不動各往前模擬 90 步，挑分數高的；選定方向就鎖住到離開這一階為止。
 */
function createRules(): Act {
  const STEPS = 90;
  let locked: { action: Action; stair: number } | null = null;
  let last: Action | null = null;

  const standing = (s: StairsGameState): number =>
    s.stairs.findIndex(
      (k) =>
        !k.broken &&
        s.player.x > k.x - 15 &&
        s.player.x < k.x + k.width + 15 &&
        Math.abs(s.player.y + 15 - k.y) < 10,
    );

  const rate = (s: StairsGameState, action: Action, here: number): number => {
    const p = { ...s.player };
    let lowest = p.y;
    let landed = -1;
    let solid = false;
    for (let frame = 0; frame < STEPS; frame++) {
      p.vx = action === 'left' ? -5 : action === 'right' ? 5 : p.vx * 0.8;
      p.x = Math.max(15, Math.min(p.x + p.vx, 385));
      if (!p.onStair) p.vy += 0.3;
      p.y += p.vy - s.scrollSpeed;
      lowest = Math.max(lowest, p.y);
      p.onStair = false;
      s.stairs.forEach((k, i) => {
        if (k.broken) return;
        const drift = k.type === 'moving' && k.moveDir ? k.moveDir * 2 : 0;
        const x = drift ? Math.min(Math.max(k.x + drift * frame, 10), 390 - k.width) : k.x;
        const y = k.y - s.scrollSpeed * frame;
        const bottom = p.y + 15;
        if (p.x <= x - 15 || p.x >= x + k.width + 15 || bottom < y || bottom > y + 12 + Math.max(p.vy, 1) || p.vy < 0) return;
        p.y = y - 15;
        p.vy = 0;
        p.onStair = true;
        p.x += drift;
        landed = i;
        if (k.type !== 'fragile') solid = true;
      });
      if (p.y < -20) return -20000;
      if (p.y > 650) return -5000 + frame * 10;
      if (p.onStair && landed !== here && solid) break;
    }
    let score = (lowest / 600) * 500;
    if (landed >= 0) {
      score += { normal: 300, moving: 200, bounce: 50, fragile: -300 }[s.stairs[landed].type];
      if (landed !== here) score += 500;
    }
    if (action === 'none' && here >= 0 && s.stairs[here].type !== 'fragile' && s.player.y > 300) score += 100;
    if (action === last && action !== 'none') score += 150;
    return score;
  };

  return (state) => {
    const here = standing(state);
    if (locked && state.player.onStair && here === locked.stair) return locked.action;
    locked = null;
    let best: Action = 'left';
    let top = -Infinity;
    for (const action of ['left', 'right', 'none'] as const) {
      const score = rate(state, action, here);
      if (score > top) [best, top] = [action, score];
    }
    last = best;
    if (best !== 'none' && here >= 0 && top > -5000) locked = { action: best, stair: here };
    return best;
  };
}
