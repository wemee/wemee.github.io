/**
 * 張太太：規則 AI。落地時把「從哪邊下去、踩哪一塊、等多久」各試走一遍，挑結果最好的照著做。
 * 用的是和玩家同一份 advance()，所以她預想的未來是準的；她會失手，是因為手（reaction、aim）跟不上，
 * 不是因為規則對她比較兇。
 */
import { createRng, type Rng } from '@/lib/kit/rng';
import { SHAFT, boardX, type Board } from './building';
import { BODY, FIELD, GLASS, StairwellCore, advance, cloneRunner, scrollSpeed, type Dir, type Runner } from './StairwellCore';

export interface Habits {
  /** 落地後幾步才反應過來 */
  reaction: number;
  /** 瞄準誤差（標準差，單位和樓梯間的寬一樣） */
  aim: number;
  /** 往下看幾排 */
  foresight: number;
  /** 想錯的機率：直接走最近的那一邊，不管下面是什麼 */
  careless: number;
}

/** 張太太住五樓三十年，天天倒垃圾 */
export const MRS_CHANG: Habits = { reaction: 40, aim: 48, foresight: 1, careless: 0.5 };

interface Plan {
  wait: number;
  side: Dir;
  target: Board | null;
}

const HORIZON = 110;
/** 踏板離牆比這近，那一邊就擠不過去 */
const EDGE = 22;

export class Neighbor {
  private plan: Plan = { wait: 0, side: 1, target: null };
  private rng: Rng;
  private onRow = -1;
  private replan = 0;
  private offset = 0;

  constructor(
    private core: StairwellCore,
    private habits: Habits = MRS_CHANG,
    seed = core.building.seed,
  ) {
    this.rng = createRng(seed ^ 0x5bd1e995);
  }

  /** 這一步要往哪邊。每一步叫一次 */
  next(): Dir {
    const { you, t } = this.core;
    const row = you.on ? you.on.row : -1;
    const landed = row !== this.onRow;
    this.onRow = row;
    if ((landed && you.on) || --this.replan <= 0) {
      this.plan = this.think();
      this.offset = this.rng.gauss(0, this.habits.aim);
      if (you.on && landed) this.plan.wait += Math.round(this.habits.reaction * this.rng.range(0.6, 1.4));
      this.replan = you.on ? this.plan.wait + 40 : 24;
    }
    const dir = follow(this.plan, you, t, this.offset);
    if (this.plan.wait > 0) this.plan.wait--;
    return dir;
  }

  private think(): Plan {
    const { core, habits, rng } = this;
    const { you, building } = core;
    const from = Math.floor((you.y - building.row(0)[0].y) / 84 + 0.01) + 1;
    const targets: Board[] = [];
    for (let n = from; n < from + habits.foresight; n++) targets.push(...building.row(Math.max(n, 0)));

    let sides: Dir[] = [0];
    if (you.on) {
      const left = boardX(you.on, core.t);
      const right = left + you.on.width;
      const near: Dir = you.x - left < right - you.x ? -1 : 1;
      // 貼著牆的那一邊下不去，再粗心也看得出來
      const open = ([near, -near] as Dir[]).filter((side) => (side < 0 ? left > EDGE : right < SHAFT - EDGE));
      if (rng.chance(habits.careless)) return { wait: 0, side: open[0], target: targets[0] };
      sides = open;
    }
    const waits = you.on && you.on.kind !== 'box' ? [0, 24, 60] : [0];
    let best: Plan = { wait: 0, side: 1, target: targets[0] };
    let bestScore = -Infinity;
    for (const target of targets) {
      for (const side of sides) {
        for (const wait of waits) {
          const plan = { wait, side, target };
          const score = this.imagine(plan);
          if (score > bestScore) [best, bestScore] = [plan, score];
        }
      }
    }
    return { ...best };
  }

  /** 照計畫走到踩到下一塊為止，給分 */
  private imagine(plan: Plan): number {
    const { core } = this;
    const r = cloneRunner(core.you);
    const start = r.on;
    const hp = r.hp;
    let { cam, t } = core;
    let landed: Board | null = null;
    const p = { ...plan };
    let steps = 0;
    for (; steps < HORIZON && !landed && !r.dead; steps++) {
      t++;
      cam += scrollSpeed(cam, t);
      advance(r, follow(p, r, t - 1, 0), core.building, cam, t, (e) => {
        if (e.type === 'land' && e.board !== start) landed = e.board;
      });
      if (p.wait > 0) p.wait--;
    }
    if (r.dead) return -1000 + steps;
    let score = (r.hp - hp) * 40;
    if (!landed) return score - 200;
    const board = landed as Board;
    // 停在畫面中間偏下最舒服：離玻璃遠，又還看得到下面兩三塊
    const at = (r.y - BODY - cam - GLASS) / FIELD;
    score -= Math.abs(at - 0.5) * 160;
    if (at < 0.12) score -= 80;
    if (board.kind === 'box') score -= 25;
    if (board.kind === 'bed') score -= 15;
    if (board !== plan.target) score -= 10;
    return score;
  }
}

function follow(plan: Plan, r: Runner, t: number, offset: number): Dir {
  if (r.on) {
    const left = boardX(r.on, t);
    if (plan.wait > 0) {
      const middle = left + r.on.width / 2;
      return Math.abs(r.x - middle) < 14 ? 0 : r.x < middle ? 1 : -1;
    }
    return plan.side || 1;
  }
  if (!plan.target) return 0;
  const left = boardX(plan.target, t);
  const goal = left + plan.target.width / 2 + offset;
  // 把煞車距離算進去，不然會在目標上方左右晃
  const ahead = r.x + r.vx * 3;
  return Math.abs(ahead - goal) < 10 ? 0 : ahead < goal ? 1 : -1;
}
