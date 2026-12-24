/**
 * 樓下那門砲的規則：沒人碰就兩邊自己對打當示範，你一點就輪到你，點幾下打幾發，每一發都落在你點的地方。
 * 彈道是彈道對決的 ArtilleryCore 算的，這裡只管誰、什麼時候、往哪裡打。沒有畫面，duel.test.ts 看著。
 */
import { ArtilleryCore } from '@/lib/games/artillery/ArtilleryCore';
import { COMBAT, PHYSICS } from '@/lib/games/artillery/config';
import type { Side, Vec2 } from '@/lib/games/artillery/types';
import { clamp } from '@/lib/kit/juice';

/** 砲管轉過去要幾秒 */
const TURN = { yours: 0.16, demo: 0.62 };
/** 彈道點一秒記 120 個，照這個速度播。你的那發飛快一點，不用等 */
const PACE = { yours: 120 * 1.9, demo: 120 * 1.15 };
/** 你點了之後，電腦幾秒內不搶 */
export const HANDS_OFF = 5;
/** 示範落地後隔幾秒換對面 */
const REST = 2.4;
const ANGLES = [52, 58, 64, 70, 76, 46, 82, 40, 34, 86, 28];

export interface Aim {
  angle: number;
  power: number;
  /** 會飛過的點，最後一個就是爆炸的地方 */
  points: Vec2[];
  /** 離想打的地方差多少 */
  miss: number;
}

export interface Shot {
  side: Side;
  yours: boolean;
  target: Vec2;
  aim: Aim;
  /** 還在轉砲管是負的秒數；出膛之後是飛到第幾點 */
  at: number;
  from: number;
}

export type DuelEvent =
  | { type: 'mark'; shot: Shot }
  | { type: 'fire'; shot: Shot }
  /** hurt：波及到誰 */
  | { type: 'burst'; shot: Shot; at: Vec2; hurt: Side | null }
  /** 示範被你打斷，砲彈在半空中收掉 */
  | { type: 'cancel'; shot: Shot; at: Vec2 };

/** 要從哪個角度、用多大力，才會剛好經過 target。直接解拋體公式，再用真的彈道確認沒撞到山 */
export function aimAt(core: ArtilleryCore, side: Side, target: Vec2): Aim {
  const facing = core.facingOf(side);
  const ground = target.y >= core.groundAt(target.x) - 1;
  let best: Aim | null = null;
  for (const angle of ANGLES) {
    const from = core.muzzleOf(side, angle);
    const slope = Math.tan((angle * Math.PI) / 180);
    const [dx, up] = [(target.x - from.x) * facing, from.y - target.y];
    if (dx * slope <= up || dx <= 0) continue;
    const speed = Math.sqrt((PHYSICS.gravity * dx * dx * (1 + slope * slope)) / (2 * (dx * slope - up)));
    const power = ((speed - PHYSICS.minSpeed) / (PHYSICS.maxSpeed - PHYSICS.minSpeed)) * 100;
    if (power < 0 || power > 100) continue;
    const { points, impact } = core.simulate(side, angle, power);
    let [near, miss] = [points.length - 1, Infinity];
    // 打地面看落點；打天上看哪一刻離它最近，就在那裡爆
    if (ground && impact) miss = Math.hypot(impact.x - target.x, impact.y - target.y);
    else points.forEach((p, i) => {
      const d = Math.hypot(p.x - target.x, p.y - target.y);
      if (d < miss) [near, miss] = [i, d];
    });
    if (!best || miss < best.miss) best = { angle, power, miss, points: points.slice(0, near + 1) };
    // 前面的角度比較低、飛得快，夠準就用它
    if (miss < 12) break;
  }
  return best ?? { angle: 60, power: 40, miss: Infinity, points: core.simulate(side, 60, 40).points };
}

export class Duel {
  readonly core = new ArtilleryCore({ seed: 11, terrain: 'tea' });
  shots: Shot[] = [];
  events: DuelEvent[] = [];
  /** 再過幾秒電腦才會自己開砲 */
  private quiet = 2.2;
  private turn: Side = 'player';
  /** 砲管現在指哪 */
  readonly angle: Record<Side, number> = { player: 45, enemy: 45 };
  private fired: DuelEvent[] = [];

  constructor(private readonly random = Math.random) {}

  /** 人點了一下（世界座標）。馬上算數：示範收掉，砲管立刻轉過去 */
  tap(at: Vec2): Shot {
    for (const shot of this.shots) if (!shot.yours) this.fired.push({ type: 'cancel', shot, at: this.where(shot) });
    this.shots = this.shots.filter((s) => s.yours);
    this.quiet = HANDS_OFF;
    this.turn = 'enemy';
    return this.order('player', this.reach(at), true);
  }

  /** 點在地底下就算那裡的地面，點到牠身上就是牠；打不到自己背後 */
  private reach({ x, y }: Vec2): Vec2 {
    const { core } = this;
    const foe = core.centerOf('enemy');
    if (Math.hypot(x - foe.x, y - foe.y) < 46) return foe;
    const from = core.pivotOf('player');
    const far = core.getState().width + 200;
    const ground = core.groundAt(clamp(x, from.x + 56, far));
    return y >= ground - 14 ? { x: clamp(x, from.x + 56, far), y: ground } : { x: clamp(x, from.x + 40, far), y };
  }

  private order(side: Side, target: Vec2, yours: boolean): Shot {
    const shot: Shot = { side, yours, target, aim: aimAt(this.core, side, target), at: 0, from: this.angle[side] };
    // 前一發還在轉砲管的話排在它後面，點幾下就打幾發
    const waiting = this.shots.filter((s) => s.side === side && s.at < 0).map((s) => s.at);
    shot.at = Math.min(0, ...waiting) - TURN[yours ? 'yours' : 'demo'];
    this.shots.push(shot);
    this.fired.push({ type: 'mark', shot });
    return shot;
  }

  where({ at, aim }: Shot): Vec2 {
    return aim.points[Math.max(0, Math.min(aim.points.length - 1, Math.floor(at)))];
  }

  step(dt: number) {
    this.events = this.fired;
    this.fired = [];
    for (const shot of this.shots) {
      const kind = shot.yours ? 'yours' : 'demo';
      if (shot.at < 0) {
        // 排在後面的等輪到自己才開始轉
        if (shot.at < -TURN[kind]) shot.from = this.angle[shot.side];
        else this.angle[shot.side] = shot.from + (shot.aim.angle - shot.from) * clamp((shot.at + TURN[kind]) / (TURN[kind] * 0.7), 0, 1);
        shot.at += dt;
        if (shot.at < 0) continue;
        shot.at = 0;
        this.angle[shot.side] = shot.aim.angle;
        this.events.push({ type: 'fire', shot });
      } else shot.at += dt * PACE[kind];
    }
    this.shots = this.shots.filter((shot) => {
      if (shot.at < shot.aim.points.length - 1) return true;
      const at = shot.aim.points[shot.aim.points.length - 1];
      const near = (side: Side) => {
        const c = this.core.centerOf(side);
        return Math.hypot(c.x - at.x, c.y - at.y) < COMBAT.blastRadius;
      };
      this.events.push({ type: 'burst', shot, at, hurt: near('enemy') ? 'enemy' : near('player') ? 'player' : null });
      if (!shot.yours) this.quiet = REST;
      return false;
    });
    if (this.shots.length || (this.quiet -= dt) > 0) return;
    // 沒人點就兩邊自己對打，偶爾打偏
    const foe = this.turn === 'player' ? 'enemy' : 'player';
    const mark = this.core.centerOf(foe);
    if (this.random() < 0.55) {
      mark.x += (this.random() - 0.5) * 220;
      mark.y = this.core.groundAt(mark.x);
    }
    this.order(this.turn, mark, false);
    this.turn = foe;
  }
}
