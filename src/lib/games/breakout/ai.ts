/**
 * 電腦代打。做法就是文章 /blog/breakout-ai 說的那套：遊戲是確定的，所以不用猜——
 * 先用同一套規則把球飛完，知道會落在哪；再試九種接法，各打一次影子牆，挑收穫最好的。
 */
import { MAX_ANGLE, type Ball, type BreakoutCore } from './core';

const DT = 1 / 60;
/** 用板子的哪裡接：-1 最左、1 最右 */
const OFFSETS = [-0.85, -0.65, -0.45, -0.25, 0, 0.25, 0.45, 0.65, 0.85];

export interface Flight {
  /** 會落在板子高度的哪裡、幾秒後 */
  x: number;
  seconds: number;
  /** 轉折點，畫虛線用 */
  path: { x: number; y: number }[];
  broken: number;
  nails: number;
}

/** 讓球在影子牆裡飛到板子的高度 */
export function foresee(core: BreakoutCore, from: Ball, limit = 5): Flight {
  const ghost = core.fork();
  const ball = { ...from };
  const line = core.field.paddleY - ball.r;
  const start = ghost.left;
  const path = [{ x: ball.x, y: ball.y }];
  let seconds = 0;
  let { vx, vy } = ball;
  while (seconds < limit && !(ball.vy > 0 && ball.y >= line)) {
    ghost.moveBall(ball, DT);
    seconds += DT;
    if (Math.sign(vx) !== Math.sign(ball.vx) || Math.sign(vy) !== Math.sign(ball.vy)) path.push({ x: ball.x, y: ball.y });
    ({ vx, vy } = ball);
  }
  path.push({ x: ball.x, y: ball.y });
  return { x: ball.x, seconds, path, broken: start - ghost.left, nails: ghost.events.filter((e) => e.type === 'nail').length };
}

export interface Plan extends Flight {
  /** 板子中心該去的地方 */
  target: number;
}

export function createAutopilot() {
  let plan: Plan | null = null;
  let age = 0;
  let lastX = NaN;
  let offset = 0;

  return {
    get plan() {
      return plan;
    },
    /** 每一步問一次，回傳板子該去的位置 */
    think(core: BreakoutCore): number | undefined {
      if (core.held || core.state !== 'play') {
        plan = null;
        return core.held ? core.field.w / 2 : undefined;
      }
      // 牆變了才需要重算，其他時候每隔幾步校準一次
      const changed = core.events.some((e) => e.type !== 'bounce' && e.type !== 'land');
      if (plan && !changed && ++age < 8) return plan.target;
      age = 0;
      const reach = core.field.w;
      let first: Flight | null = null;
      for (const ball of core.balls) {
        if (ball.y > core.field.paddleY) continue;
        const flight = foresee(core, ball);
        // 真的球優先，珍珠順路才接
        const cost = flight.seconds + (ball.pearl ? 0.5 + Math.abs(flight.x - core.paddle.x) / reach : 0);
        if (!first || cost < (first as Flight & { cost: number }).cost) first = Object.assign(flight, { cost });
      }
      if (!first) return plan?.target;
      // 快落下了才想怎麼接：在那之前牆還會變，想了也是白想
      if (first.seconds > 0.75) {
        lastX = NaN;
        offset = 0;
      } else if (!(Math.abs(first.x - lastX) < 1) || changed) {
        lastX = first.x;
        offset = bestOffset(core, first.x);
      }
      plan = { ...first, target: first.x - (offset * core.paddle.w) / 2 };
      return plan.target;
    },
  };
}

/** 九種接法各試一次，挑每秒收穫最多的。釘子比普通磚值錢，因為後面會垮一大片 */
function bestOffset(core: BreakoutCore, x: number): number {
  let best = 0;
  let bestScore = -1;
  for (const offset of OFFSETS) {
    const ball: Ball = { x, y: core.field.paddleY - core.field.ballR, vx: 0, vy: 0, r: core.field.ballR, pearl: false, heavy: offset === 0, idle: 0 };
    core.aim(ball, offset * MAX_ANGLE);
    const f = foresee(core, ball);
    const score = (f.broken + f.nails * 4 + 0.1) / (f.seconds + 0.5);
    if (score > bestScore) {
      bestScore = score;
      best = offset;
    }
  }
  return best;
}
