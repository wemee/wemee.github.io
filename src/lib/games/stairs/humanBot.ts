/**
 * 模擬一般人的手，只給平衡測試用（不會進網頁）。
 * 和張太太不同：不會試走未來，只看下一排、眼睛看到的是 delay 步以前的自己、瞄不準、不太會等。
 */
import { createRng } from '@/lib/kit/rng';
import { SHAFT, boardX, type Board } from './building';
import { BODY, GLASS, type Dir, type StairwellCore } from './StairwellCore';

export interface Human {
  /** 反應時間（步，60 步一秒） */
  delay: number;
  aim: number;
  /** 看錯、按錯邊的機率 */
  slip: number;
  /** 站在板子上觀望多久 */
  dither: number;
}

export const FIRST_TIMER: Human = { delay: 20, aim: 44, slip: 0.28, dither: 42 };
export const REGULAR: Human = { delay: 12, aim: 20, slip: 0.06, dither: 16 };

export function createHuman(core: StairwellCore, h: Human, seed: number): () => Dir {
  const rng = createRng(seed);
  const seen: { x: number; vx: number; on: boolean }[] = [];
  let row = -1;
  let wait = 0;
  let side: Dir = 1;
  let goal: Board | null = null;
  let miss = 0;

  return () => {
    const { you, t, cam, building } = core;
    seen.push({ x: you.x, vx: you.vx, on: you.on !== null });
    const past = seen.length > h.delay ? seen.shift()! : seen[0];

    const below = Math.max(0, Math.ceil((you.y - building.row(0)[0].y) / 84));
    // 在床墊上彈的時候，目標是再下一排，不是床墊自己
    const under = you.on ? you.on.row + 1 : you.last?.kind === 'bed' ? Math.max(below, you.last.row + 1) : below;
    if (you.on && you.on.row !== row) {
      row = you.on.row;
      const options = building.row(under);
      goal = options.find((b) => b.kind !== 'cactus') ?? options[0];
      miss = rng.gauss(0, h.aim);
      // 位置越低越敢等
      const height = (you.y - cam - BODY - GLASS) / 600;
      wait = h.delay + Math.max(0, rng.gauss(h.dither, h.dither / 2)) * (height > 0.45 ? 2.2 : 1);
      const left = boardX(you.on, t);
      const middle = left + you.on.width / 2;
      const to = boardX(goal, t) + goal.width / 2;
      side = to < middle ? -1 : 1;
      if (rng.chance(h.slip)) side = -side as Dir;
      // 貼著牆的那一邊下不去，這種事一看就知道
      if (left < 22) side = 1;
      if (left + you.on.width > SHAFT - 22) side = -1;
    }
    if (you.on) {
      if (wait-- > 0) return 0;
      return side;
    }
    if (!goal || goal.row < under) {
      goal = building.row(under)[0];
      miss = rng.gauss(0, h.aim);
    }
    row = -1;
    if (!goal) return 0;
    const to = boardX(goal, t) + goal.width / 2 + miss;
    const at = past.x + past.vx * 4;
    return Math.abs(at - to) < 16 ? 0 : at < to ? 1 : -1;
  };
}
